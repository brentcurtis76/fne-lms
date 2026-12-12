import { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '@/lib/api-auth';

const INVALID_PROGRAM = 'Datos del programa no válidos';
/** price is numeric(10,2): at most eight digits before the decimal mark. */
const MAX_PRICE = 99999999;
/** display_order is a PostgreSQL integer. */
const MIN_ORDER = -2147483648;
const MAX_ORDER = 2147483647;

/** A document link must be an http or https address. */
function isWebAddress(text: string): boolean {
  try {
    const url = new URL(text);
    return /^https?:\/\//i.test(text) && (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

type ProgramFields = {
  name?: string;
  description?: string | null;
  price?: number;
  pdf_url?: string | null;
  display_order?: number;
};

/**
 * GES-2.14 — the only fields POST and PUT may write: name (trimmed, not empty),
 * description (text or null), price (a whole number of pesos, not negative),
 * pdf_url (text or null) and display_order (a whole number). Anything else in
 * the body is ignored. A bad value refuses the whole write with one sentence
 * naming the field. When creating, name and price are required.
 */
function programFields(
  body: unknown,
  { creating }: { creating: boolean }
): { fields: ProgramFields } | { details: string } {
  const src = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const sent = (key: string) => Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined;
  const fields: ProgramFields = {};

  if (sent('name')) {
    const name = typeof src.name === 'string' ? src.name.trim() : '';
    if (!name) return { details: 'El nombre del programa no puede quedar vacío.' };
    fields.name = name;
  } else if (creating) {
    return { details: 'El nombre del programa es obligatorio.' };
  }

  if (sent('description')) {
    if (src.description !== null && typeof src.description !== 'string') {
      return { details: 'La descripción del programa debe ser un texto.' };
    }
    fields.description = src.description as string | null;
  }

  if (sent('price')) {
    const price = src.price;
    if (typeof price !== 'number' || !Number.isInteger(price) || price < 0) {
      return { details: 'El precio debe ser un número entero de pesos, sin decimales, igual o mayor que cero.' };
    }
    if (price > MAX_PRICE) {
      return { details: 'El precio no puede superar $99.999.999.' };
    }
    fields.price = price;
  } else if (creating) {
    return { details: 'El precio del programa es obligatorio.' };
  }

  if (sent('pdf_url')) {
    if (src.pdf_url !== null && typeof src.pdf_url !== 'string') {
      return { details: 'El enlace al documento del programa debe ser un texto.' };
    }
    const link = src.pdf_url === null ? '' : (src.pdf_url as string).trim();
    if (link !== '' && !isWebAddress(link)) {
      return { details: 'El enlace al documento del programa debe ser una dirección que empiece con http:// o https://.' };
    }
    fields.pdf_url = link === '' ? null : link;
  }

  // An order sent as null counts as not sent (POST then uses 999, as before).
  if (sent('display_order') && src.display_order !== null) {
    const order = src.display_order;
    if (typeof order !== 'number' || !Number.isInteger(order)) {
      return { details: 'El orden del programa debe ser un número entero.' };
    }
    if (order < MIN_ORDER || order > MAX_ORDER) {
      return { details: 'El orden del programa está fuera del rango permitido.' };
    }
    fields.display_order = order;
  }

  return { fields };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const supabase = await createApiSupabaseClient(req, res);

  switch (req.method) {
    case 'GET':
      return handleGet(supabase, req, res);
    case 'POST':
      return handleCreate(supabase, req, res);
    case 'PUT':
      return handleUpdate(supabase, req, res);
    case 'DELETE':
      return handleDelete(supabase, req, res);
    default:
      return res.status(405).json({ error: 'Método no permitido' });
  }
}

async function handleGet(supabase: any, req: NextApiRequest, res: NextApiResponse) {
  try {
    const { data: programs, error } = await supabase
      .from('pasantias_programs')
      .select('*')
      .eq('is_active', true)
      .order('display_order');

    if (error) {
      console.error('Error fetching programs:', error);
      return res.status(500).json({ 
        error: 'Error al obtener los programas',
        details: error.message 
      });
    }

    return res.status(200).json({ programs });

  } catch (error) {
    console.error('Error in get programs:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

async function handleCreate(supabase: any, req: NextApiRequest, res: NextApiResponse) {
  try {
    // Check authentication
    // Identity comes from the auth server; the cookie's stored `user` is
    // client-controlled (SM-B015).
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) {
      return res.status(caller.status).json(caller.body);
    }

    // Check if user is admin
    const { data: userRole } = await supabase
      .from('user_roles')
      .select('role_type')
      .eq('user_id', caller.user.id)
      .eq('is_active', true)
      .eq('role_type', 'admin')
      .single();

    if (!userRole) {
      return res.status(403).json({ error: 'Solo los administradores pueden crear programas' });
    }

    const checked = programFields(req.body, { creating: true });
    if ('details' in checked) {
      return res.status(400).json({ error: INVALID_PROGRAM, details: checked.details });
    }

    const { data: program, error } = await supabase
      .from('pasantias_programs')
      .insert({
        ...checked.fields,
        display_order: checked.fields.display_order ?? 999
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating program:', error);
      return res.status(500).json({ 
        error: 'Error al crear el programa',
        details: error.message 
      });
    }

    return res.status(200).json({ 
      success: true,
      program 
    });

  } catch (error) {
    console.error('Error creating program:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

async function handleUpdate(supabase: any, req: NextApiRequest, res: NextApiResponse) {
  try {
    // Check authentication
    // Identity comes from the auth server; the cookie's stored `user` is
    // client-controlled (SM-B015).
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) {
      return res.status(caller.status).json(caller.body);
    }

    // Check if user is admin
    const { data: userRole } = await supabase
      .from('user_roles')
      .select('role_type')
      .eq('user_id', caller.user.id)
      .eq('is_active', true)
      .eq('role_type', 'admin')
      .single();

    if (!userRole) {
      return res.status(403).json({ error: 'Solo los administradores pueden editar programas' });
    }

    const { id } = req.body ?? {};

    if (!id) {
      return res.status(400).json({ error: 'ID del programa es requerido' });
    }

    const checked = programFields(req.body, { creating: false });
    if ('details' in checked) {
      return res.status(400).json({ error: INVALID_PROGRAM, details: checked.details });
    }
    if (Object.keys(checked.fields).length === 0) {
      return res.status(400).json({ error: INVALID_PROGRAM, details: 'No se indicó ningún dato del programa para cambiar.' });
    }

    const { data: program, error } = await supabase
      .from('pasantias_programs')
      .update(checked.fields)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating program:', error);
      return res.status(500).json({ 
        error: 'Error al actualizar el programa',
        details: error.message 
      });
    }

    return res.status(200).json({ 
      success: true,
      program 
    });

  } catch (error) {
    console.error('Error updating program:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

async function handleDelete(supabase: any, req: NextApiRequest, res: NextApiResponse) {
  try {
    // Check authentication
    // Identity comes from the auth server; the cookie's stored `user` is
    // client-controlled (SM-B015).
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) {
      return res.status(caller.status).json(caller.body);
    }

    // Check if user is admin
    const { data: userRole } = await supabase
      .from('user_roles')
      .select('role_type')
      .eq('user_id', caller.user.id)
      .eq('is_active', true)
      .eq('role_type', 'admin')
      .single();

    if (!userRole) {
      return res.status(403).json({ error: 'Solo los administradores pueden eliminar programas' });
    }

    const { id } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'ID del programa es requerido' });
    }

    // Soft delete by setting is_active to false
    const { error } = await supabase
      .from('pasantias_programs')
      .update({ is_active: false })
      .eq('id', id);

    if (error) {
      console.error('Error deleting program:', error);
      return res.status(500).json({ 
        error: 'Error al eliminar el programa',
        details: error.message 
      });
    }

    return res.status(200).json({ 
      success: true,
      message: 'Programa eliminado correctamente'
    });

  } catch (error) {
    console.error('Error deleting program:', error);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}