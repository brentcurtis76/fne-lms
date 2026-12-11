import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../../../../lib/api-auth';
import { readLegadosSchool } from '../../../../../lib/diseno/legados';
import { parseSchoolId, sendDisenoNotFound } from '../../../../../lib/diseno/switch';

/**
 * GET /api/diseno/legados/colegio/[schoolId] (Diseño 2027, release 2): «Legados» of one school — every 2026
 * course and school vía with its state, the informe's current version and, for an FNE admin, the earlier and
 * withdrawn versions.
 *
 * The school id is checked for its form first (`parseSchoolId`). Read only through `diseno_legados_school` with
 * the caller's own session (`lib/diseno/legados.ts`); the answer is the function's, with its own keys. Every
 * refusal is the same 404 `{ error: 'No encontrado' }`: another method, a malformed or out-of-range id, nobody
 * verified, and the function's NULL (not a loader, a school that is off, an unknown school). A failed read is a
 * 500, so the page can offer «Reintentar».
 */
const LEGADOS_SCHOOL_FAILED = 'No se pudo cargar la lista de legados.';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);
  const schoolId = parseSchoolId(Array.isArray(req.query.schoolId) ? undefined : req.query.schoolId);
  if (schoolId === null) return sendDisenoNotFound(res);

  let result;
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    result = await readLegadosSchool(sessionClient, schoolId);
  } catch {
    return sendDisenoNotFound(res);
  }
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return res.status(500).json({ error: LEGADOS_SCHOOL_FAILED });
  return res.status(200).json(result.answer);
}
