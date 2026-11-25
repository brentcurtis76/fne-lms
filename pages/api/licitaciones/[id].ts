import { NextApiRequest, NextApiResponse } from 'next';
import {
  getApiUser,
  createServiceRoleClient,
  getForcedPasswordChangeVerdict,
  sendForcedPasswordChangeResponse,
  createApiSupabaseClient,
  sendAuthError,
  sendApiResponse,
  logApiRequest,
  handleMethodNotAllowed,
} from '@/lib/api-auth';
import { getUserRoles } from '@/utils/roleUtils';
import { UpdateTimelineSchema } from '@/types/licitaciones';
import { getLicitacionDetail, updateTimelineDates } from '@/lib/licitacionService';
import { uuidSchema } from '@/lib/validation/schemas';
import {
  CAMPOS_SIEMPRE_EDITABLES,
  MENSAJE_ADJUDICADA,
  MENSAJE_NO_ELIMINAR,
  puedeEditarDatos,
  puedeEliminarLicitacion,
} from '@/lib/licitaciones/estados';
import { esLicitacionHistorica } from '@/lib/licitaciones/lecturas';

/**
 * The client fields a non-admin may see: exactly what the detail page prints
 * (the publication text and the Cliente block). Only admins read `clientes`
 * directly; for anyone else the route reads these with the service role, after
 * the tender itself was read with the caller's own session.
 */
const PRINTED_CLIENTE_FIELDS = 'nombre_legal, nombre_fantasia, rut, nombre_representante, comuna';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  logApiRequest(req, 'licitaciones-detail');

  const { id } = req.query;

  const idParse = uuidSchema.safeParse(id);
  if (!idParse.success) {
    return sendAuthError(res, 'ID de licitacion invalido', 400);
  }
  const licitacionId = idParse.data;

  switch (req.method) {
    case 'GET':
      return await handleGet(req, res, licitacionId);
    case 'PATCH':
      return await handlePatch(req, res, licitacionId);
    case 'DELETE':
      return await handleDelete(req, res, licitacionId);
    default:
      return handleMethodNotAllowed(res, ['GET', 'PATCH', 'DELETE']);
  }
}

async function handleGet(req: NextApiRequest, res: NextApiResponse, licitacionId: string) {
  const { user, error: authError } = await getApiUser(req, res);
  if (authError || !user) {
    return sendAuthError(res, 'No autorizado', 401);
  }

  try {
    const serviceClient = createServiceRoleClient();
    const userRoles = await getUserRoles(serviceClient, user.id);
    const roleTypes = userRoles.map(r => r.role_type);
    const isAdmin = roleTypes.includes('admin');
    const isEncargado = roleTypes.includes('encargado_licitacion');

    if (!isAdmin && !isEncargado) {
      return sendAuthError(res, 'No tiene permisos para acceder a licitaciones', 403);
    }

    // Use user-scoped client so RLS filters for encargados
    const supabaseClient = await createApiSupabaseClient(req, res);
    const detail = await getLicitacionDetail(supabaseClient, licitacionId);

    // Reaching here means the caller's own session could read this tender.
    if (!isAdmin) {
      let cliente = null;
      if (detail.cliente_id) {
        const { data: printed } = await serviceClient
          .from('clientes')
          .select(PRINTED_CLIENTE_FIELDS)
          .eq('id', detail.cliente_id)
          .single();
        cliente = printed ?? null;
      }
      return sendApiResponse(res, {
        licitacion: { ...detail, cliente: cliente as unknown as typeof detail.cliente },
      });
    }

    return sendApiResponse(res, { licitacion: detail });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado';
    if (message === 'Licitacion no encontrada') {
      return sendAuthError(res, 'Licitacion no encontrada', 404);
    }
    return sendAuthError(res, 'Error al obtener licitacion', 500, message);
  }
}

async function handlePatch(req: NextApiRequest, res: NextApiResponse, licitacionId: string) {
  const { user, error: authError } = await getApiUser(req, res);
  if (authError || !user) {
    return sendAuthError(res, 'No autorizado', 401);
  }

  try {
    const serviceClient = createServiceRoleClient();
    if (sendForcedPasswordChangeResponse(res, await getForcedPasswordChangeVerdict(serviceClient, user.id))) return;
    const userRoles = await getUserRoles(serviceClient, user.id);
    const roleTypes = userRoles.map(r => r.role_type);
    const isAdmin = roleTypes.includes('admin');
    const isEncargado = roleTypes.includes('encargado_licitacion');

    if (!isAdmin && !isEncargado) {
      return sendAuthError(res, 'No tiene permisos para modificar licitaciones', 403);
    }

    // Admin can update timeline dates
    if (req.body && req.body.timeline) {
      if (!isAdmin) {
        return sendAuthError(res, 'Solo administradores pueden ajustar las fechas del cronograma', 403);
      }

      const parseResult = UpdateTimelineSchema.safeParse(req.body.timeline);
      if (!parseResult.success) {
        const errors = parseResult.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('; ');
        return sendAuthError(res, `Fechas invalidas: ${errors}`, 400);
      }

      const updated = await updateTimelineDates(
        serviceClient,
        licitacionId,
        parseResult.data,
        user.id
      );
      return sendApiResponse(res, { licitacion: updated });
    }

    // Build explicit allowlisted update object — never pass raw req.body to .update()
    const updatePayload: Record<string, unknown> = {};

    if (isAdmin) {
      // Admin can update any of these fields
      const adminAllowed = [
        'nombre_licitacion', 'email_licitacion', 'monto_minimo', 'monto_maximo',
        'tipo_moneda', 'duracion_minima', 'duracion_maxima', 'participantes_estimados',
        'modalidad_preferida', 'notas', 'publicacion_imagen_url',
      ];
      for (const key of adminAllowed) {
        if (key in (req.body || {})) {
          updatePayload[key] = req.body[key];
        }
      }
    } else if (isEncargado) {
      // Encargado can only update publicacion_imagen_url
      if ('publicacion_imagen_url' in (req.body || {})) {
        updatePayload.publicacion_imagen_url = req.body.publicacion_imagen_url ?? null;
      }
    }

    if (Object.keys(updatePayload).length === 0) {
      return sendAuthError(res, 'Sin campos válidos para actualizar', 400);
    }

    // Encargados have no direct write rule on licitaciones: check their school here,
    // then write the one allowed field with the service client. Admins keep their own session.
    // Only a confirmed, active role row counts (never one from the fallback cache).
    const confirmedEncargadoRoles = userRoles.filter(
      r => r.role_type === 'encargado_licitacion' && r.is_active === true && !r.from_cache
    );
    const isConfirmedEncargado = confirmedEncargadoRoles.length > 0;
    let writeClient = serviceClient;
    if (!isAdmin) {
      if (!isConfirmedEncargado) {
        return sendAuthError(res, 'No tiene permisos para esta licitacion', 403);
      }
      const { data: licitacion, error: licitError } = await serviceClient
        .from('licitaciones')
        .select('school_id')
        .eq('id', licitacionId)
        .single();

      if (licitError || !licitacion) {
        return sendAuthError(res, 'Licitacion no encontrada', 404);
      }

      // Any of the person's confirmed encargado roles may match the tender's school.
      const hasSchoolRole = confirmedEncargadoRoles.some(
        r => r.school_id != null && Number(r.school_id) === licitacion.school_id
      );
      if (!hasSchoolRole) {
        return sendAuthError(res, 'No tiene permisos para esta licitacion', 403);
      }
    } else {
      // Admin: user-scoped client so RLS enforces access
      writeClient = await createApiSupabaseClient(req, res);

      // Once awarded, the tender's own data stays as it is; notes and the
      // publication image stay editable (the timeline branch is above).
      const cambiaDatos = Object.keys(updatePayload).some(k => !CAMPOS_SIEMPRE_EDITABLES.includes(k));
      if (cambiaDatos) {
        // A protected change needs a successful read of the state first.
        const { data: actual, error: readError } = await writeClient
          .from('licitaciones')
          .select('estado')
          .eq('id', licitacionId)
          .single();
        if (readError && (readError as { code?: string }).code !== 'PGRST116') {
          return sendAuthError(res, 'Error al actualizar licitacion', 500, readError.message);
        }
        if (!actual) {
          return sendAuthError(res, 'Licitacion no encontrada', 404);
        }
        if (!puedeEditarDatos((actual as { estado?: string }).estado)) {
          return sendAuthError(res, MENSAJE_ADJUDICADA, 409);
        }
      }
    }

    const { data: updated, error: updateError } = await writeClient
      .from('licitaciones')
      .update(updatePayload)
      .eq('id', licitacionId)
      .select('*')
      .single();

    if (updateError || !updated) {
      throw new Error(updateError?.message || 'Error al actualizar licitacion');
    }

    return sendApiResponse(res, { licitacion: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado';
    return sendAuthError(res, 'Error al actualizar licitacion', 500, message);
  }
}

async function handleDelete(req: NextApiRequest, res: NextApiResponse, licitacionId: string) {
  const { user, error: authError } = await getApiUser(req, res);
  if (authError || !user) {
    return sendAuthError(res, 'No autorizado', 401);
  }

  try {
    const serviceClient = createServiceRoleClient();
    const userRoles = await getUserRoles(serviceClient, user.id);
    const roleTypes = userRoles.map(r => r.role_type);
    const isAdmin = roleTypes.includes('admin');

    if (!isAdmin) {
      return sendAuthError(res, 'Solo administradores pueden eliminar licitaciones', 403);
    }

    // Verify licitacion exists
    const { data: licitacion, error: licitError } = await serviceClient
      .from('licitaciones')
      .select('id, numero_licitacion, estado')
      .eq('id', licitacionId)
      .single();

    if (licitError || !licitacion) {
      return sendAuthError(res, 'Licitacion no encontrada', 404);
    }

    // An awarded or closed tender stays, historical records included (Brent, 20 Nov 2026).
    // Checked before anything (files, rows) is removed.
    const esHistorica = licitacion.estado === 'cerrada'
      && await esLicitacionHistorica(serviceClient, licitacionId);
    if (!puedeEliminarLicitacion(licitacion.estado, esHistorica)) {
      return sendAuthError(res, MENSAJE_NO_ELIMINAR, 409);
    }

    // Fetch all document storage paths before deletion
    const { data: documentos } = await serviceClient
      .from('licitacion_documentos')
      .select('storage_path')
      .eq('licitacion_id', licitacionId);

    // Delete files from Supabase Storage
    const storagePaths = (documentos || [])
      .map(d => d.storage_path)
      .filter((p): p is string => !!p);

    if (storagePaths.length > 0) {
      await serviceClient.storage.from('licitaciones').remove(storagePaths);
    }

    // Delete the licitacion — CASCADE handles all child tables
    const { error: deleteError } = await serviceClient
      .from('licitaciones')
      .delete()
      .eq('id', licitacionId);

    if (deleteError) {
      return sendAuthError(res, 'Error al eliminar licitacion', 500, deleteError.message);
    }

    return sendApiResponse(res, { success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado';
    return sendAuthError(res, 'Error al eliminar licitacion', 500, message);
  }
}
