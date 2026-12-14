import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../../lib/api-auth';
import { parseDisenoId, readDisenoPage } from '../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../lib/diseno/switch';

/**
 * GET /api/diseno/cursos/[id] (Diseño 2027, release 2): one diseño with its legado.
 *
 * The id is checked for its form before anything else. Read only through `diseno_page()` with the caller's own
 * session; 200 with the page when it answers. Everything else is the same 404 `{ error: 'No encontrado' }`:
 * another method, a malformed id, no verified caller, no answer (not a reader of this legado, a school that is
 * off, a role lost, an unknown id), a failed read.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  const disenoId = parseDisenoId(req.query.id);
  if (!disenoId) return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    const result = await readDisenoPage(sessionClient, disenoId);
    if (result.kind !== 'ok') return sendDisenoNotFound(res);
    return res.status(200).json(result.page);
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
