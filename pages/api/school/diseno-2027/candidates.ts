import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { GENERAL_SENTENCE } from '@/lib/diseno/ground/errors';
import { profileName, type CandidatesAnswer, type PersonRef } from '@/lib/diseno/ground/shapes';
import { TEACHING_ELIGIBLE_ROLES } from '@/utils/roleUtils';

/**
 * GET /api/school/diseno-2027/candidates?school_id=N (writers only): who may be chosen in the 2027 tab.
 * `courses`: the school's people with an active role a course accepts (`TEACHING_ELIGIBLE_ROLES`);
 * `vias`: its people with an active equipo directivo role (the school vías' rule). Id and name only.
 * Read with the service client after the door's checks; the database checks the person again on assigning.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const caller = await openGroundRoute(req, res, { methods: ['GET'], write: true });
  if (!caller) return;
  try {
    const service = caller.service();
    const { data: roles, error } = await service
      .from('user_roles')
      .select('user_id, role_type')
      .eq('school_id', caller.schoolId)
      .eq('is_active', true)
      .in('role_type', [...TEACHING_ELIGIBLE_ROLES]);
    if (error) return res.status(500).json({ error: GENERAL_SENTENCE });

    const courseIds = new Set<string>();
    const viaIds = new Set<string>();
    for (const r of (roles ?? []) as any[]) {
      if (typeof r.user_id !== 'string' || !TEACHING_ELIGIBLE_ROLES.includes(r.role_type)) continue;
      courseIds.add(r.user_id);
      if (r.role_type === 'equipo_directivo') viaIds.add(r.user_id);
    }

    const names = new Map<string, string>();
    if (courseIds.size > 0) {
      const { data: profiles, error: pError } = await service
        .from('profiles')
        .select('id, name, first_name, last_name')
        .in('id', [...courseIds]);
      if (pError) return res.status(500).json({ error: GENERAL_SENTENCE });
      for (const p of (profiles ?? []) as any[]) names.set(p.id, profileName(p));
    }
    const list = (ids: Set<string>): PersonRef[] =>
      [...ids]
        .map((id) => ({ id, name: names.get(id) ?? 'Sin nombre' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));

    const answer: CandidatesAnswer = { courses: list(courseIds), vias: list(viaIds) };
    return res.status(200).json(answer);
  } catch {
    return res.status(500).json({ error: GENERAL_SENTENCE });
  }
}
