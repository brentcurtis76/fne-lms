/**
 * Release GC3, part B: the invented data of «Plan de Migración» (`pages/school/migration-plan/index.tsx`) for its
 * four tests. Every school, grade and person is invented.
 */
import type { Answer, Scenario } from './gc3bFakes';

export const USER_ID = 'directivo-inventado-gc3b';
export const SCHOOL_ID = 990201;
export const OTHER_SCHOOL_ID = 990202;

export const GRADES = [
  { id: 1, name: 'Medio Menor', sort_order: 1, is_always_gt: true },
  { id: 7, name: 'Tercero Básico', sort_order: 7, is_always_gt: false },
  { id: 9, name: 'Quinto Básico', sort_order: 9, is_always_gt: false },
];

/** A saved plan: grade 7 GI in years 1-2, grade 9 GI in years 1-4; year 5 all GT. */
export const SAVED_ENTRIES = [1, 2, 3, 4, 5].flatMap((year) => [
  { year_number: year, grade_id: 1, generation_type: 'GT' },
  { year_number: year, grade_id: 7, generation_type: year <= 2 ? 'GI' : 'GT' },
  { year_number: year, grade_id: 9, generation_type: year <= 4 ? 'GI' : 'GT' },
]);

/** A saved plan whose year 5 still has a GI grade (the «Advertencia»). */
export const YEAR5_GI_ENTRIES = SAVED_ENTRIES.map((e) =>
  e.year_number === 5 && e.grade_id === 9 ? { ...e, generation_type: 'GI' } : e
);

export const SCHOOLS = [
  { id: SCHOOL_ID, name: 'Escuela Inventada del Plan' },
  { id: OTHER_SCHOOL_ID, name: 'Colegio Ficticio del Plan' },
];

export const COMPLETION = {
  status: {
    migration_plan: {
      is_completed: true,
      completed_at: '2026-03-02T12:00:00.000Z',
      completed_by_name: 'Persona Inventada',
      last_updated_at: '2026-04-05T12:00:00.000Z',
      last_updated_by_name: 'Otra Persona Inventada',
    },
  },
};

export interface PlanOptions {
  roles?: Array<{ role_type: string; school_id: number | null }>;
  query?: Record<string, string>;
  session?: any;
  plan?: Answer;
  entries?: unknown[];
  transformationYear?: number | null;
  grades?: unknown[];
  completion?: Answer;
  schools?: Answer;
  put?: Answer;
  history?: Answer;
}

export const DIRECTIVO = [{ role_type: 'equipo_directivo', school_id: SCHOOL_ID }];
export const ADMIN = [{ role_type: 'admin', school_id: null }];
export const CONSULTOR = [{ role_type: 'consultor', school_id: SCHOOL_ID }];
export const DOCENTE = [{ role_type: 'docente', school_id: SCHOOL_ID }];

export const planSession = () => ({ access_token: 'synthetic-token-plan', user: { id: USER_ID, email: 'directivo@example.invalid' } });

export function planScenario(o: PlanOptions = {}): Scenario {
  const roles = o.roles ?? DIRECTIVO;
  return {
    session: o.session === undefined ? planSession() : o.session,
    pathname: '/school/migration-plan',
    query: o.query ?? {},
    table: (table, ops) => {
      if (table === 'profiles') return { data: { avatar_url: 'https://example.invalid/avatar-plan.png' } };
      if (table === 'user_roles') return { data: roles };
      if (table === 'schools') {
        const id = ops.find((op) => op[0] === 'eq')?.[2];
        const school = SCHOOLS.find((s) => s.id === id);
        return { data: school ? { name: school.name } : null };
      }
      return { data: null };
    },
    fetch: (key) => {
      if (key.startsWith('GET /api/school/migration-plan?')) {
        return (
          o.plan ?? {
            body: {
              grades: o.grades ?? GRADES,
              entries: o.entries ?? SAVED_ENTRIES,
              transformation_year: o.transformationYear === undefined ? 2 : o.transformationYear,
            },
          }
        );
      }
      if (key === 'PUT /api/school/migration-plan') return o.put ?? { body: { entries: SAVED_ENTRIES } };
      if (key.startsWith('GET /api/school/completion-status?')) return o.completion ?? { body: COMPLETION };
      if (key === 'GET /api/school/transversal-context/schools?scope=assigned') return o.schools ?? { body: { schools: SCHOOLS } };
      if (key.startsWith('GET /api/school/change-history?')) {
        return o.history ?? {
          body: {
            history: [
              {
                id: 'h1',
                school_id: SCHOOL_ID,
                feature: 'migration_plan',
                action: 'update',
                changed_fields: ['2-7'],
                previous_state: { '2-7': 'GT' },
                new_state: { '2-7': 'GI' },
                user_id: USER_ID,
                user_name: 'Persona Inventada',
                created_at: '2026-04-05T12:00:00.000Z',
              },
            ],
            total: 1,
          },
        };
      }
      return { status: 404, body: { error: `unexpected ${key}` } };
    },
  };
}
