import type { NextApiRequest, NextApiResponse } from 'next';
import { requireVerifiedCaller } from '../../../../lib/api-auth';
import { openGroundRoute } from '../../../../lib/diseno/ground/guard';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';

/**
 * GET /api/school/diseno-2027/status?school_id=N (Diseño 2027, release 1).
 *
 * 200 `{ on: true }` only to a caller who would pass the ground door (`lib/diseno/ground/guard`) as a READER of
 * that school, so the tabs «2026» | «2027» appear only for someone the 2027 routes will answer:
 *   - a verified caller (`requireVerifiedCaller`: verified with the auth server, past the forced-password gate);
 *   - the school switched on and the caller tied to it (`diseno_school_is_on`, asked with the caller's session);
 *   - their reach on the school (`hasDirectivoPermissionForSchool`): admin, the school's equipo directivo, or a
 *     consultor with a current assignment to it.
 * Every other case is the same 404 `{ error: 'No encontrado' }`: another method, a bad id, no verified caller,
 * a school that is off or not the caller's, a person without that reach (a docente, a consultor without a
 * current assignment), a failed lookup. Every answer carries `Cache-Control: private, no-store`.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  if (parseSchoolId(req.query.school_id) === null) return sendDisenoNotFound(res);

  try {
    const verified = await requireVerifiedCaller(req, res);
    if (!verified.user) return sendDisenoNotFound(res);
    // The door sends the 404 itself when it refuses.
    const reader = await openGroundRoute(req, res, { methods: ['GET'], write: false });
    if (!reader) return;
    if (reader.userId !== verified.user.id) return sendDisenoNotFound(res);
    return res.status(200).json({ on: true });
  } catch {
    if (!res.headersSent) return sendDisenoNotFound(res);
  }
}
