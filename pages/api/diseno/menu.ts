import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../lib/api-auth';
import { readDisenoMenu } from '../../../lib/diseno/inicio/reader';
import type { DisenoMenuAnswer } from '../../../lib/diseno/inicio/shapes';
import { sendDisenoNotFound } from '../../../lib/diseno/switch';

/**
 * GET /api/diseno/menu (Diseño 2027, release 2, widened in release 3): which menu entries the caller gets.
 *
 * One call, `diseno_menu()`, asked with the caller's own session. 200 `{ show, comunidad, colegio }` (each exactly
 * true or false; `show` is «Diseño 2027», which the database answers as `diseno_home_has_anything()`) when at least
 * one of the three is true. Every other case is the same 404 `{ error: 'No encontrado' }`: another method, no
 * verified caller, three times no (for a person with nothing and for a person of a school that is off alike), a
 * failed read.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    const entries = await readDisenoMenu(sessionClient);
    if (!entries || !(entries.diseno || entries.comunidad || entries.colegio)) return sendDisenoNotFound(res);
    const body: DisenoMenuAnswer = { show: entries.diseno, comunidad: entries.comunidad, colegio: entries.colegio };
    return res.status(200).json(body);
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
