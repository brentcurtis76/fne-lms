import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { runGroundAct, sendBadRequest } from '@/lib/diseno/ground/act';
import { isUuid } from '@/lib/diseno/ground/shapes';

/**
 * POST /api/school/diseno-2027/stage { school_id, school_year_id, stage }: «Confirmar etapa». Calls
 * `diseno_confirm_stage(p_school_year_id, p_stage)` with the caller's session.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const caller = await openGroundRoute(req, res, { methods: ['POST'], write: true });
  if (!caller) return;
  const { school_year_id: schoolYearId, stage } = (req.body ?? {}) as Record<string, unknown>;
  if (!isUuid(schoolYearId) || typeof stage !== 'number' || !Number.isInteger(stage)) {
    return sendBadRequest(res);
  }
  return runGroundAct(res, caller.session, 'diseno_confirm_stage', { p_school_year_id: schoolYearId, p_stage: stage });
}
