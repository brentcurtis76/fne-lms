import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../lib/api-auth';
import { isHomeEmpty, readDisenoHome } from '../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../lib/diseno/switch';

/**
 * GET /api/diseno/inicio (Diseño 2027, release 2): the caller's home, `{ misCursos, miInforme }`.
 *
 * Read only through `diseno_home()` with the caller's own session. A verified caller whose home holds something
 * gets 200 with it. Everything else is the same 404 `{ error: 'No encontrado' }`: another method, no verified
 * caller, an empty home (nothing of theirs, a school that is off, a role lost), a failed read.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    const result = await readDisenoHome(sessionClient);
    if (result.kind !== 'ok' || isHomeEmpty(result.home)) return sendDisenoNotFound(res);
    return res.status(200).json(result.home);
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
