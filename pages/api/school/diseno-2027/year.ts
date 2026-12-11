import type { NextApiRequest, NextApiResponse } from 'next';
import { openGroundRoute } from '@/lib/diseno/ground/guard';
import { GENERAL_SENTENCE } from '@/lib/diseno/ground/errors';
import {
  legadosByCourse,
  profileName,
  sortCourses,
  type CourseRow,
  type Disposition,
  type PersonRef,
  type ViaRow,
  type YearAnswer,
} from '@/lib/diseno/ground/shapes';
import { loadViaRules, viasWithTarget } from '@/lib/services/assessment-builder/viaRules';
import { AREA_LABELS, type TransformationArea } from '@/types/assessment-builder';

/**
 * GET /api/school/diseno-2027/year?school_id=N: the school's 2027 version for the 2027 tab of «Contexto
 * Transversal».
 *
 * After the door (`lib/diseno/ground/guard`), the 2027 rows (the year, its courses, its active assignments)
 * are read with the CALLER's session, so the row rules decide. The 2026 side (whether a 2026 context exists,
 * the one active docente of each copied course, the 2026 responsible of each school vía) and the names are
 * read with the service client, only after the checks. Before «Preparar 2027» the answer has `year: null`.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const caller = await openGroundRoute(req, res, { methods: ['GET'], write: false });
  if (!caller) return;
  const { schoolId, session, canWrite } = caller;

  try {
    const { data: designYear, error: yearError } = await session.rpc('diseno_design_year');
    if (yearError || typeof designYear !== 'number') {
      return res.status(500).json({ error: GENERAL_SENTENCE });
    }

    const service = caller.service();
    const { data: ctxRows, error: ctxError } = await service
      .from('school_transversal_context')
      .select('id')
      .eq('school_id', schoolId)
      .limit(1);
    if (ctxError) return res.status(500).json({ error: GENERAL_SENTENCE });
    const has2026Context = Array.isArray(ctxRows) && ctxRows.length > 0;

    const { data: yearRow, error: rowError } = await session
      .from('diseno_school_year')
      .select('id, year, status, programme_stage, stage_confirmed, confirmed_at, copied_from')
      .eq('school_id', schoolId)
      .eq('year', designYear)
      .maybeSingle();
    if (rowError) return res.status(500).json({ error: GENERAL_SENTENCE });

    if (!yearRow) {
      const empty: YearAnswer = { designYear, has2026Context, canWrite, year: null, courses: [], vias: [] };
      return res.status(200).json(empty);
    }

    const [coursesRead, assignmentsRead, legadosRead] = await Promise.all([
      session
        .from('diseno_course_year')
        .select('id, grade_level, course_name, disposition, legacy_course_key, legacy_course_id, previous_course_year_id')
        .eq('school_year_id', yearRow.id),
      session
        .from('diseno_assignment')
        .select('id, course_year_id, area, person_id, person_name')
        .eq('school_year_id', yearRow.id)
        .eq('is_active', true),
      // Release 2: per course, whether its legado is loaded and to whom it was delivered (names only), with the
      // caller's session. A failed read leaves the rows without it; the rest of the answer is unchanged.
      (async () => {
        try {
          const answer = await session.rpc('diseno_contexto_legados', { p_school_id: schoolId, p_year: designYear });
          return answer.error ? null : legadosByCourse(answer.data);
        } catch {
          return null;
        }
      })(),
    ]);
    if (coursesRead.error || assignmentsRead.error) return res.status(500).json({ error: GENERAL_SENTENCE });
    const courseRows = (coursesRead.data ?? []) as any[];
    const assignmentRows = (assignmentsRead.data ?? []) as any[];

    // 2026, read live by today's queries (data design 3.5), after the checks.
    const legacyIds = courseRows.map((c) => c.legacy_course_id).filter((id): id is string => typeof id === 'string');
    const docentesByCourse = new Map<string, string[]>();
    if (legacyIds.length > 0) {
      const { data: docentes, error } = await service
        .from('school_course_docente_assignments')
        .select('course_structure_id, docente_id')
        .in('course_structure_id', legacyIds)
        .eq('is_active', true);
      if (error) return res.status(500).json({ error: GENERAL_SENTENCE });
      for (const d of (docentes ?? []) as any[]) {
        const list = docentesByCourse.get(d.course_structure_id) ?? [];
        list.push(d.docente_id);
        docentesByCourse.set(d.course_structure_id, list);
      }
    }

    const rules = await loadViaRules(service);
    if (rules.kind === 'error') return res.status(500).json({ error: GENERAL_SENTENCE });
    const areas = viasWithTarget(rules.rules, 'school_responsible');
    const responsibleByArea = new Map<string, string>();
    if (areas.length > 0) {
      const { data: responsibles, error } = await service
        .from('school_via_responsibles')
        .select('area, user_id')
        .eq('school_id', schoolId)
        .eq('is_active', true);
      if (error) return res.status(500).json({ error: GENERAL_SENTENCE });
      for (const r of (responsibles ?? []) as any[]) responsibleByArea.set(r.area, r.user_id);
    }

    // One active docente is the person offered; none or several (a conflict today's page shows) is nobody.
    const person2026Ids = new Set<string>();
    for (const list of docentesByCourse.values()) if (list.length === 1) person2026Ids.add(list[0]);
    for (const id of responsibleByArea.values()) person2026Ids.add(id);
    const names = new Map<string, string>();
    if (person2026Ids.size > 0) {
      const { data: profiles, error } = await service
        .from('profiles')
        .select('id, name, first_name, last_name')
        .in('id', [...person2026Ids]);
      if (error) return res.status(500).json({ error: GENERAL_SENTENCE });
      for (const p of (profiles ?? []) as any[]) names.set(p.id, profileName(p));
    }
    const ref = (id: string | undefined): PersonRef | null => (id ? { id, name: names.get(id) ?? 'Sin nombre' } : null);
    const assignmentOf = (a: any) =>
      a ? { id: a.id as string, personId: (a.person_id ?? null) as string | null, personName: String(a.person_name ?? '') } : null;

    const courses: CourseRow[] = sortCourses(
      courseRows.map((c) => {
        const list = c.legacy_course_id ? docentesByCourse.get(c.legacy_course_id) ?? [] : [];
        return {
          id: c.id,
          gradeLevel: c.grade_level,
          courseName: c.course_name,
          disposition: c.disposition as Disposition,
          linked: Boolean(c.legacy_course_key || c.previous_course_year_id),
          person2026: list.length === 1 ? ref(list[0]) : null,
          assignment: assignmentOf(assignmentRows.find((a) => a.course_year_id === c.id)),
          ...(legadosRead?.has(c.id) ? { legado: legadosRead.get(c.id) } : {}),
        };
      })
    );

    const vias: ViaRow[] = areas.map((area) => ({
      area,
      label: AREA_LABELS[area as TransformationArea] ?? area,
      person2026: ref(responsibleByArea.get(area)),
      assignment: assignmentOf(assignmentRows.find((a) => a.area === area)),
    }));

    const stage2026 = Number((yearRow.copied_from as any)?.implementation_year_2026);
    const answer: YearAnswer = {
      designYear,
      has2026Context,
      canWrite,
      year: {
        id: yearRow.id,
        year: yearRow.year,
        status: yearRow.status === 'confirmed' ? 'confirmed' : 'preparing',
        programmeStage: yearRow.programme_stage,
        stageConfirmed: yearRow.stage_confirmed === true,
        stage2026: Number.isInteger(stage2026) ? stage2026 : null,
        confirmedAt: yearRow.confirmed_at ?? null,
      },
      courses,
      vias,
    };
    return res.status(200).json(answer);
  } catch {
    return res.status(500).json({ error: GENERAL_SENTENCE });
  }
}
