import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { runGroundAct, sendBadRequest } from '@/lib/diseno/ground/act';
import { DISPOSITIONS, isUuid, type Disposition } from '@/lib/diseno/ground/shapes';

/**
 * The courses of the 2027 version, with the caller's session:
 * - POST  { school_id, school_year_id, grade_level } → `diseno_course_open(p_school_year_id, p_grade_level)`
 *   («Agregar curso»: the database names the course and picks its letter);
 * - PATCH { school_id, course_year_id, disposition } → `diseno_course_set_disposition(p_course_year_id,
 *   p_disposition)` (a course that closes, or no longer closes).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const caller = await openGroundRoute(req, res, { methods: ['POST', 'PATCH'], write: true });
  if (!caller) return;
  const body = (req.body ?? {}) as Record<string, unknown>;

  if ((req.method ?? '').toUpperCase() === 'POST') {
    const { school_year_id: schoolYearId, grade_level: gradeLevel } = body;
    if (!isUuid(schoolYearId) || typeof gradeLevel !== 'string' || !/^[a-z0-9_]{1,40}$/.test(gradeLevel)) {
      return sendBadRequest(res);
    }
    return runGroundAct(res, caller.session, 'diseno_course_open', { p_school_year_id: schoolYearId, p_grade_level: gradeLevel });
  }

  const { course_year_id: courseYearId, disposition } = body;
  if (!isUuid(courseYearId) || !DISPOSITIONS.includes(disposition as Disposition)) {
    return sendBadRequest(res);
  }
  return runGroundAct(res, caller.session, 'diseno_course_set_disposition', {
    p_course_year_id: courseYearId,
    p_disposition: disposition,
  });
}
