import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../lib/api-auth';
import { readDisenoHasAnything } from '../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../lib/diseno/switch';

/**
 * GET /api/diseno/menu (Diseño 2027, release 2): whether the menu shows «Diseño 2027» to the caller.
 *
 * 200 `{ show: true }` only when `diseno_home_has_anything()`, asked with the caller's own session, answers true.
 * Every other case is the same 404 `{ error: 'No encontrado' }`: another method, no verified caller, a "no" (for a
 * person with nothing and for a person of a school that is off alike), a failed read.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    if (!(await readDisenoHasAnything(sessionClient))) return sendDisenoNotFound(res);
    return res.status(200).json({ show: true });
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
