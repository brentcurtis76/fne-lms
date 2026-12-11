import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { groundRequestDeadline, runGroundAct, sendBadRequest } from '@/lib/diseno/ground/act';
import { isUuid } from '@/lib/diseno/ground/shapes';

/**
 * POST /api/school/diseno-2027/assign { school_id, school_year_id, course_year_id | area, person_id }: the
 * person a cargo of a course in 2027, or the responsible of a school vía. Calls
 * `diseno_assign(p_school_year_id, p_course_year_id, p_area, p_person_id)` with the caller's session. It never
 * touches today's docente assignments.
 *
 * Release 2: after a successful assignment the notices it wrote (in a confirmed year, event 1 or 2) are sent
 * once, best effort, before the answer (`runGroundAct` with `sendNotices`), and the answer leaves within 55 seconds of
 * the request's start (`deadline`); the answer itself does not change.
 */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First, before the guard: the answer must leave by this time, whatever the guard and the act take.
  const deadline = groundRequestDeadline();
  const caller = await openGroundRoute(req, res, { methods: ['POST'], write: true });
  if (!caller) return;
  const { school_year_id: schoolYearId, course_year_id: courseYearId, area, person_id: personId } = (req.body ??
    {}) as Record<string, unknown>;
  const hasCourse = courseYearId !== undefined && courseYearId !== null;
  const hasArea = area !== undefined && area !== null;
  if (
    !isUuid(schoolYearId) ||
    !isUuid(personId) ||
    hasCourse === hasArea ||
    (hasCourse && !isUuid(courseYearId)) ||
    (hasArea && (typeof area !== 'string' || !/^[a-z_]{1,50}$/.test(area)))
  ) {
    return sendBadRequest(res);
  }
  return runGroundAct(res, caller.session, 'diseno_assign', {
    p_school_year_id: schoolYearId,
    p_course_year_id: hasCourse ? courseYearId : null,
    p_area: hasArea ? area : null,
    p_person_id: personId,
  }, { sendNotices: true, deadline });
}
