import { NextApiRequest, NextApiResponse } from 'next';
import { createClient } from '@supabase/supabase-js';
import { createApiSupabaseClient, createServiceRoleClient, getApiUser, getForcedPasswordChangeVerdict, loggableError, requireVerifiedCaller } from '../../../lib/api-auth';
import { cleanQuoteDate, defaultValidUntil } from '../../../lib/quotes/valid-until';
import { EDITABLE_GROUP_FIELDS } from '../../../lib/quotes/group-fields';

const EDITABLE_QUOTE_FIELDS = [
  'client_name', 'client_email', 'client_phone', 'client_institution',
  'arrival_date', 'departure_date', 'flight_price', 'flight_notes',
  'room_type', 'single_room_price', 'double_room_price', 'num_pasantes',
  'selected_programs', 'apply_early_bird_discount', 'early_bird_payment_date',
  'viaticos_type', 'viaticos_amount', 'viaticos_total', 'viaticos_display_amount',
  'notes', 'internal_notes', 'status', 'valid_until', 'use_groups',
  'grand_total', 'total_per_person',
] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const supabase = await createApiSupabaseClient(req, res);
  const { id } = req.query;

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ error: 'ID de cotización inválido' });
  }

  switch (req.method) {
    case 'GET':
      return handleGet(supabase, id, req, res);
    case 'PUT':
      return handleUpdate(supabase, id, req, res);
    case 'DELETE':
      return handleDelete(supabase, id, req, res);
    default:
      return res.status(405).json({ error: 'Método no permitido' });
  }
}

// What the public quote page (pages/quote/[id].tsx, QuotePublicView) shows of
// a quote. Everyone without full view (a visitor, or a signed-in person who is
// not an admin nor the quote's own consultor / community manager) gets only
// these fields; internal notes, attribution and cost internals stay out.
const PUBLIC_QUOTE_FIELDS = [
  'id', 'quote_number', 'status', 'created_at', 'valid_until',
  'client_name', 'client_email', 'client_phone', 'client_institution',
  'arrival_date', 'departure_date', 'nights', 'num_pasantes', 'room_type',
  'flight_price', 'flight_notes', 'accommodation_total', 'total_per_person', 'grand_total',
  'apply_early_bird_discount', 'discount_amount', 'viaticos_type', 'viaticos_display_amount', 'notes',
] as const;

const PUBLIC_PROGRAM_FIELDS = ['id', 'name', 'description', 'price', 'pdf_url'] as const;

function pick(row: Record<string, unknown>, fields: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const field of fields) out[field] = row[field];
  return out;
}

async function handleGet(_supabase: any, id: string, req: NextApiRequest, res: NextApiResponse) {
  try {
    // The quote tables are closed to visitors (migration
    // 20261116175000): the route reads with full rights and decides itself
    // what each caller gets.
    const serviceSupabase = createServiceRoleClient();

    // Get the quote with program details
    const { data: quote, error } = await serviceSupabase
      .from('pasantias_quotes')
      .select(`
        *,
        created_by:profiles!pasantias_quotes_created_by_fkey(
          id,
          first_name,
          last_name,
          email
        )
      `)
      .eq('id', id)
      .single();

    if (error || !quote) {
      return res.status(404).json({ error: 'Cotización no encontrada' });
    }

    // Who is asking: staff with full view are an active admin, or an active
    // consultor / community manager who made the quote (the PUT rule).
    // A visitor simply has no user. A signed-in person who must change their
    // password, or whose status cannot be confirmed, gets the visitor's view
    // (no 403/503 here: the public link must keep working).
    let fullView = false;
    const { user } = await getApiUser(req, res);
    if (user && (await getForcedPasswordChangeVerdict(serviceSupabase, user.id)) === 'allowed') {
      const { data: userRoles } = await serviceSupabase
        .from('user_roles')
        .select('role_type')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .in('role_type', ['admin', 'consultor', 'community_manager']);

      if (userRoles && userRoles.length > 0) {
        const isAdmin = userRoles.some((r: any) => r.role_type === 'admin');
        fullView = isAdmin || quote.created_by?.id === user.id;
      }
    }

    // Get program details for selected programs. A quote that is no longer a
    // draft shows the prices it was sent with (pasantias_quote_prices, frozen
    // by the database when it was first sent or when a programme was added),
    // only for the programmes it still has selected; a draft shows today's
    // active catalogue.
    let programs: any[] = [];
    if (quote.selected_programs && quote.selected_programs.length > 0 && quote.status !== 'draft') {
      const { data: frozenData } = await serviceSupabase
        .from('pasantias_quote_prices')
        .select('program_id, name, description, price, pdf_url, display_order')
        .eq('quote_id', id)
        .in('program_id', quote.selected_programs)
        .order('display_order');

      programs = (frozenData || []).map((row: any) => ({
        id: row.program_id,
        name: row.name,
        description: row.description,
        price: row.price,
        pdf_url: row.pdf_url,
        display_order: row.display_order,
      }));
    } else if (quote.selected_programs && quote.selected_programs.length > 0) {
      const { data: programData } = await serviceSupabase
        .from('pasantias_programs')
        .select('*')
        .in('id', quote.selected_programs)
        .eq('is_active', true)
        .order('display_order');
      
      programs = programData || [];
    }

    // Mark as viewed the first time a visitor (nobody signed in: the school's
    // public link) opens it; nobody signed in changes it. The filters keep two
    // visits at the same moment from both rewriting it.
    if (!user && quote.status === 'sent' && !quote.viewed_at) {
      await serviceSupabase
        .from('pasantias_quotes')
        .update({ 
          viewed_at: new Date().toISOString(),
          status: 'viewed'
        })
        .eq('id', id)
        .eq('status', 'sent')
        .is('viewed_at', null);
    }

    if (!fullView) {
      return res.status(200).json({
        quote: {
          ...pick(quote, PUBLIC_QUOTE_FIELDS),
          programs: programs.map((program) => pick(program, PUBLIC_PROGRAM_FIELDS)),
          groups: []
        }
      });
    }

    // Get travel groups if using groups system
    let groups = [];
    if (quote.use_groups) {
      const { data: groupsData } = await serviceSupabase
        .from('pasantias_quote_groups')
        .select('*')
        .eq('quote_id', id)
        .order('arrival_date', { ascending: true });
      
      groups = groupsData || [];
    }

    // For the editor only (never the visitor's view): the frozen rows of
    // programmes taken off this sent quote at an earlier save, so a programme
    // put back is shown, and can be chosen, at the price the database counts.
    let frozenPrograms: any[] = [];
    if (quote.status !== 'draft') {
      const selected: string[] = quote.selected_programs || [];
      const { data: frozenData } = await serviceSupabase
        .from('pasantias_quote_prices')
        .select('program_id, name, description, price, pdf_url, display_order')
        .eq('quote_id', id)
        .order('display_order');

      frozenPrograms = (frozenData || [])
        .filter((row: any) => !selected.includes(row.program_id))
        .map((row: any) => ({
          id: row.program_id,
          name: row.name,
          description: row.description,
          price: row.price,
          pdf_url: row.pdf_url,
          display_order: row.display_order,
        }));
    }

    return res.status(200).json({
      quote: {
        ...quote,
        programs,
        frozen_programs: frozenPrograms,
        groups
      }
    });

  } catch (error) {
    console.error('Error fetching quote:', error);
    return res.status(500).json({ 
      error: 'Error al obtener la cotización',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

async function handleUpdate(supabase: any, id: string, req: NextApiRequest, res: NextApiResponse) {
  try {
    console.log('[UPDATE] Starting quote update for ID:', id);
    
    // Identity comes from the auth server; the cookie's stored `user` is
    // client-controlled (SM-B015).
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) {
      return res.status(caller.status).json(caller.body);
    }
    const userId = caller.user.id;
    console.log('[UPDATE] User ID:', userId);

    // Create service role client to bypass RLS
    const serviceSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Check if user has permission using service role to bypass RLS
    const { data: userRoles, error: rolesError } = await serviceSupabase
      .from('user_roles')
      .select('role_type')
      .eq('user_id', userId)
      .eq('is_active', true)
      .in('role_type', ['admin', 'consultor', 'community_manager']);

    console.log('[UPDATE] User roles:', userRoles);
    console.log('[UPDATE] Roles error:', rolesError);

    if (!userRoles || userRoles.length === 0) {
      console.log('[UPDATE] No valid roles found');
      return res.status(403).json({ error: 'No tienes permisos para editar cotizaciones' });
    }

    // Check if the quote exists and user can access it using service role
    const { data: existingQuote, error: checkError } = await serviceSupabase
      .from('pasantias_quotes')
      .select('id, created_by, status, valid_until, use_groups')
      .eq('id', id)
      .single();
    
    if (checkError || !existingQuote) {
      console.error('[UPDATE] Quote not found:', checkError);
      return res.status(404).json({ 
        error: 'Cotización no encontrada'
      });
    }
    
    // Check if user owns the quote or is admin
    const isAdmin = userRoles.some((r: any) => r.role_type === 'admin');
    if (!isAdmin && existingQuote.created_by !== userId) {
      console.error('[UPDATE] User does not own quote and is not admin');
      return res.status(403).json({ 
        error: 'Solo puedes editar tus propias cotizaciones'
      });
    }

    // Status: the editor keeps the current one or publishes the quote
    // ('sent'). 'viewed' is written only by the public GET above; accepted /
    // rejected / expired are never set by hand.
    if (
      req.body?.status !== undefined &&
      req.body.status !== existingQuote.status &&
      req.body.status !== 'sent'
    ) {
      return res.status(400).json({ error: 'Estado de cotización no permitido' });
    }

    // Only the fields the quote editor sends (components/quotes/QuoteFormV2):
    // identity, numbering, attribution and lifecycle timestamps
    // (quote_number, created_by, viewed_at, accepted_at, ...) are never
    // taken from the request.
    const updateData: Record<string, unknown> = {};
    for (const field of EDITABLE_QUOTE_FIELDS) {
      if (req.body && Object.prototype.hasOwnProperty.call(req.body, field)) {
        updateData[field] = req.body[field];
      }
    }
    // The two dates are a real date or nothing; a quote that is sent after
    // this save and has no «válido hasta» is valid for 30 days from today in
    // Chile.
    for (const field of ['valid_until', 'early_bird_payment_date'] as const) {
      if (Object.prototype.hasOwnProperty.call(updateData, field)) {
        updateData[field] = cleanQuoteDate(updateData[field]);
      }
    }
    const statusAfter = Object.prototype.hasOwnProperty.call(updateData, 'status')
      ? updateData.status
      : existingQuote.status;
    const validUntilAfter = Object.prototype.hasOwnProperty.call(updateData, 'valid_until')
      ? updateData.valid_until
      : existingQuote.valid_until;
    if (statusAfter === 'sent' && (validUntilAfter === null || validUntilAfter === undefined)) {
      updateData.valid_until = defaultValidUntil(new Date());
    }
    updateData.updated_by = userId;
    updateData.totals_rule = 2;
    updateData.updated_at = new Date().toISOString();

    // A group-mode quote's travel groups and its own fields are saved together
    // by one database function (update listed, add new, remove unlisted).
    const useGroupsAfter = Object.prototype.hasOwnProperty.call(updateData, 'use_groups')
      ? updateData.use_groups
      : existingQuote.use_groups;
    let quote: unknown;
    if (Array.isArray(req.body?.groups) && useGroupsAfter === true) {
      const { error: saveError } = await serviceSupabase.rpc('save_quote_with_groups', {
        p_quote_id: id,
        p_fields: updateData,
        p_groups: (req.body.groups as unknown[]).map(reduceGroup),
      });
      if (saveError) {
        console.error('[UPDATE] Error saving groups:', loggableError(saveError));
        const message = String(saveError.message);
        if (Object.prototype.hasOwnProperty.call(GROUP_SAVE_ERRORS, message)) {
          const answer = GROUP_SAVE_ERRORS[message];
          return res.status(answer.status).json(answer.body);
        }
        return res.status(500).json({ error: 'Error al guardar los grupos de viaje' });
      }
      const { data: saved, error: readError } = await serviceSupabase
        .from('pasantias_quotes')
        .select()
        .eq('id', id)
        .single();
      if (readError) {
        console.error('[UPDATE] Error reading the saved quote:', loggableError(readError));
      }
      quote = saved ?? null;
    } else {
      console.log('[UPDATE] Updating with data keys:', Object.keys(updateData));

      // Update the quote using service role to bypass RLS
      const { data: updated, error } = await serviceSupabase
        .from('pasantias_quotes')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('[UPDATE] Error updating quote:', error);
        console.error('[UPDATE] Error details:', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint
        });
        return res.status(500).json({ 
          error: 'Error al actualizar la cotización',
          details: error.message 
        });
      }
      
      if (!updated) {
        console.error('[UPDATE] No quote was updated');
        return res.status(404).json({ 
          error: 'No se pudo actualizar la cotización'
        });
      }
      quote = updated;
    }
    
    console.log('[UPDATE] Quote updated successfully');

    // Log activity using service role
    await serviceSupabase
      .from('activity_logs')
      .insert({
        user_id: userId,
        action: 'update_quote',
        resource_type: 'pasantias_quote',
        resource_id: id,
        details: {
          changes: Object.keys(updateData).filter((k) => k !== 'updated_by' && k !== 'updated_at')
        }
      });

    return res.status(200).json({ 
      success: true,
      quote 
    });

  } catch (error) {
    console.error('Error updating quote:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

// The answers to the refusals of public.save_quote_with_groups, by message.
const GROUP_SAVE_ERRORS: Record<string, { status: number; body: { error: string } }> = {
  groups_empty: { status: 400, body: { error: 'Debe incluir al menos un grupo de viaje' } },
  group_foreign: { status: 400, body: { error: 'Un grupo de viaje no pertenece a esta cotización' } },
  group_duplicate: { status: 400, body: { error: 'Un grupo de viaje no pertenece a esta cotización' } },
  group_malformed: { status: 400, body: { error: 'Los grupos de viaje no son válidos' } },
  quote_not_found: { status: 404, body: { error: 'Cotización no encontrada' } },
};

// A listed group reduced to its id (when it has one) and the editable
// columns it carries; anything that is not an object is passed on as it is,
// so the database function refuses it.
function reduceGroup(group: unknown): unknown {
  if (!group || typeof group !== 'object' || Array.isArray(group)) return group;
  const source = group as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (source.id !== undefined && source.id !== null) out.id = source.id;
  for (const field of EDITABLE_GROUP_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      out[field] = source[field];
    }
  }
  return out;
}

async function handleDelete(supabase: any, id: string, req: NextApiRequest, res: NextApiResponse) {
  try {
    // Identity comes from the auth server; the cookie's stored `user` is
    // client-controlled (SM-B015).
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) {
      return res.status(caller.status).json(caller.body);
    }
    const userId = caller.user.id;

    // Create service role client to bypass RLS
    const serviceSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Check if user can delete quotes using service role
    const { data: userRole } = await serviceSupabase
      .from('user_roles')
      .select('role_type')
      .eq('user_id', userId)
      .eq('is_active', true)
      .in('role_type', ['admin', 'consultor', 'community_manager']);

    if (!userRole || userRole.length === 0) {
      return res.status(403).json({ error: 'No tienes permisos para eliminar cotizaciones' });
    }
    
    // Check if the user owns the quote or is an admin using service role
    const isAdmin = userRole.some((r: any) => r.role_type === 'admin');
    if (!isAdmin) {
      const { data: quote } = await serviceSupabase
        .from('pasantias_quotes')
        .select('created_by')
        .eq('id', id)
        .single();
        
      if (!quote || quote.created_by !== userId) {
        return res.status(403).json({ error: 'Solo puedes eliminar tus propias cotizaciones' });
      }
    }

    // Delete using service role to bypass RLS
    const { error } = await serviceSupabase
      .from('pasantias_quotes')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting quote:', error);
      return res.status(500).json({ 
        error: 'Error al eliminar la cotización',
        details: error.message 
      });
    }

    // Log activity using service role
    await serviceSupabase
      .from('activity_logs')
      .insert({
        user_id: userId,
        action: 'delete_quote',
        resource_type: 'pasantias_quote',
        resource_id: id
      });

    return res.status(200).json({ 
      success: true,
      message: 'Cotización eliminada correctamente'
    });

  } catch (error) {
    console.error('Error deleting quote:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}