import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../lib/api-auth';
import { isHomeEmpty } from '../../../lib/diseno/reader';
import { readDisenoHomeFull } from '../../../lib/diseno/inicio/reader';
import { sendDisenoNotFound } from '../../../lib/diseno/switch';

/**
 * GET /api/diseno/inicio (Diseño 2027, release 2, widened in release 3): the caller's home,
 * `{ misCursos, miInforme, misCursosMas, dondeColaboro, esperan }` (`DisenoHomeFull`, `lib/diseno/inicio/shapes`).
 *
 * Read only through `diseno_home()` and `diseno_home_more()` with the caller's own session. A verified caller whose
 * home holds something (a course a cargo, an informe, a diseño where they collaborate, something waiting for them)
 * gets 200 with it. Everything else is the same 404 `{ error: 'No encontrado' }`: another method, no verified
 * caller, an empty home (nothing of theirs, a school that is off, a role lost), a failed read of either function.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    const result = await readDisenoHomeFull(sessionClient);
    if (result.kind !== 'ok' || isHomeEmpty(result.home)) return sendDisenoNotFound(res);
    return res.status(200).json(result.home);
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
