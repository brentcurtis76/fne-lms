import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../../lib/api-auth';
import { isDisenoOnForCaller, parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';

/**
 * GET /api/school/diseno-2027/status?school_id=N (Diseño 2027, release 1).
 *
 * 200 `{ on: true }` when the school is switched on AND the caller is tied to it (`diseno_school_is_on`, asked
 * with the caller's own session). Every other case is the same 404 `{ error: 'No encontrado' }`: another method,
 * no verified caller, a bad id, a school that is off, a school that is not the caller's, a failed lookup.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);

  const schoolId = parseSchoolId(req.query.school_id);
  if (schoolId === null) return sendDisenoNotFound(res);

  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    if (!(await isDisenoOnForCaller(sessionClient, schoolId))) return sendDisenoNotFound(res);
    return res.status(200).json({ on: true });
  } catch {
    return sendDisenoNotFound(res);
  }
}
