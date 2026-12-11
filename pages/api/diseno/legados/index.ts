import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApiSupabaseClient, createServiceRoleClient, requireVerifiedCaller } from '../../../../lib/api-auth';
import { checkLegadosAccess, readLegadosList, type LegadosAccess } from '../../../../lib/diseno/legados';
import { sendDisenoNotFound } from '../../../../lib/diseno/switch';

/**
 * GET /api/diseno/legados (Diseño 2027, release 1): the list of «Legados».
 *
 * The page's rule (`lib/diseno/legados.ts`): an FNE admin gets every school and `canSwitch: true`; a consultor
 * gets the assigned schools that are switched on and `canSwitch: false`. Everybody else, and every other method,
 * gets 404 `{ error: 'No encontrado' }`. A failed read for an admitted person is 500, so the page can offer
 * «Reintentar».
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);

  let sessionClient: SupabaseClient;
  let serviceClient: SupabaseClient;
  let access: LegadosAccess;
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    sessionClient = await createApiSupabaseClient(req, res);
    serviceClient = createServiceRoleClient();
    access = await checkLegadosAccess({ userId: caller.user.id, sessionClient, serviceClient });
  } catch {
    return sendDisenoNotFound(res);
  }
  if (access.kind === 'none') return sendDisenoNotFound(res);

  try {
    const result = await readLegadosList({ access, sessionClient, serviceClient });
    if (result.kind !== 'ok') return res.status(500).json({ error: 'No se pudo cargar la lista de colegios.' });
    return res.status(200).json(result.list);
  } catch {
    return res.status(500).json({ error: 'No se pudo cargar la lista de colegios.' });
  }
}
