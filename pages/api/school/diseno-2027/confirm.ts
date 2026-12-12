import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { groundRequestDeadline, runGroundAct, sendBadRequest } from '@/lib/diseno/ground/act';
import { isUuid } from '@/lib/diseno/ground/shapes';

/**
 * POST /api/school/diseno-2027/confirm { school_id, school_year_id }: «Confirmar asignación 2027». Calls
 * `diseno_confirm_year(p_school_year_id)` with the caller's session. In release 1 nobody is told anything.
 *
 * Release 2: the confirmation may write notices of events 1 and 2 for every person a cargo of the year; after a
 * successful confirmation they are sent once, best effort, before the answer (`runGroundAct` with
 * `sendNotices`), and the answer leaves within 55 seconds of the request's start (`deadline`); the answer itself
 * does not change.
 */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First, before the guard: the answer must leave by this time, whatever the guard and the act take.
  const deadline = groundRequestDeadline();
  const caller = await openGroundRoute(req, res, { methods: ['POST'], write: true });
  if (!caller) return;
  const { school_year_id: schoolYearId } = (req.body ?? {}) as Record<string, unknown>;
  if (!isUuid(schoolYearId)) return sendBadRequest(res);
  return runGroundAct(res, caller.session, 'diseno_confirm_year', { p_school_year_id: schoolYearId }, { sendNotices: true, deadline });
}
