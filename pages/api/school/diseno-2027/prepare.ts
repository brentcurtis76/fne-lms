import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { runGroundAct } from '@/lib/diseno/ground/act';
import { GENERAL_SENTENCE } from '@/lib/diseno/ground/errors';

/**
 * POST /api/school/diseno-2027/prepare { school_id }: «Preparar 2027». Calls
 * `diseno_prepare_year(p_school_id, p_year)` with the caller's session, `p_year` being `diseno_design_year()`.
 * Called again it returns the same year and writes nothing (the function's own rule).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const caller = await openGroundRoute(req, res, { methods: ['POST'], write: true });
  if (!caller) return;
  try {
    const { data: designYear, error } = await caller.session.rpc('diseno_design_year');
    if (error || typeof designYear !== 'number') {
      return res.status(500).json({ error: GENERAL_SENTENCE });
    }
    return runGroundAct(res, caller.session, 'diseno_prepare_year', { p_school_id: caller.schoolId, p_year: designYear });
  } catch {
    return res.status(500).json({ error: GENERAL_SENTENCE });
  }
}
