/**
 * Release GC3, part B: the invented data of «Cuestionario Transversal» (`pages/school/transversal-context/edit.tsx`)
 * for its four tests: every widget kind, every kind of generic question, a skipped unknown widget and an inactive
 * question. Every school, question and person is invented.
 */
import type { Answer, Scenario } from './gc3bFakes';

export const USER_ID = 'directivo-inventado-gc3b-edit';
export const SCHOOL_ID = 990301;
export const OTHER_SCHOOL_ID = 990302;

const q = (id: string, widget_type: string, question_text: string, extra: Record<string, unknown> = {}) => ({
  id,
  question_key: id,
  question_text,
  widget_type,
  question_type: 'text',
  is_active: true,
  is_required: false,
  help_text: null,
  placeholder: null,
  options: null,
  ...extra,
});

export const QUESTIONS = [
  q('q-students', 'total_students', 'Total de estudiantes', { is_required: true, help_text: 'Cuente a todos los estudiantes.' }),
  q('q-levels', 'grade_levels', 'Niveles que imparte', { is_required: true }),
  q('q-courses', 'courses_per_level', 'Cursos por nivel', { help_text: 'Entre 1 y 10.' }),
  q('q-year', 'implementation_year', 'Año de implementación', { is_required: true }),
  q('q-inicia', 'programa_inicia', 'Programa Inicia'),
  q('q-period', 'period_system', 'Sistema de períodos', { is_required: true }),
  q('q-text', 'generic', 'Nombre del proyecto', { is_required: true, question_type: 'text', placeholder: 'Escriba aquí', help_text: 'Una línea.' }),
  q('q-area', 'generic', 'Descripción del proyecto', { question_type: 'textarea' }),
  q('q-num', 'generic', 'Número de salas', { question_type: 'number' }),
  q('q-scale', 'generic', 'Clima escolar', { question_type: 'scale' }),
  q('q-bool', 'generic', '¿Tiene biblioteca?', { question_type: 'boolean' }),
  q('q-select', 'generic', 'Jornada', { question_type: 'select', options: ['Completa', 'Parcial'] }),
  q('q-multi', 'generic', 'Talleres', { question_type: 'multiselect', options: ['Música', 'Ajedrez', 'Huerto'] }),
  q('q-unknown', 'deferred_widget', 'Pregunta diferida'),
  q('q-inactive', 'generic', 'Pregunta inactiva', { is_active: false }),
];

export const SAVED_CONTEXT = {
  id: 'ctx-inventado',
  school_id: SCHOOL_ID,
  total_students: 320,
  grade_levels: ['3_basico', 'kinder'],
  courses_per_level: { '3_basico': 2, kinder: 1 },
  implementation_year_2026: 2,
  period_system: 'semestral',
  programa_inicia_completed: true,
  programa_inicia_hours: 40,
  programa_inicia_year: 2024,
};

export const DIRECTIVO = [{ role_type: 'equipo_directivo', school_id: SCHOOL_ID }];
export const ADMIN = [{ role_type: 'admin', school_id: null }];
export const CONSULTOR = [{ role_type: 'consultor', school_id: SCHOOL_ID }];

export const SCHOOLS: Record<number, string> = {
  [SCHOOL_ID]: 'Escuela Inventada del Cuestionario',
  [OTHER_SCHOOL_ID]: 'Colegio Ficticio del Cuestionario',
};

export interface EditOptions {
  roles?: Array<{ role_type: string; school_id: number | null }>;
  query?: Record<string, string>;
  session?: any;
  context?: unknown;
  contextAnswer?: Answer;
  questions?: Answer;
  responses?: unknown[];
  post?: Answer;
  customPost?: Answer;
}

export const editSession = () => ({ access_token: 'synthetic-token-edit', user: { id: USER_ID, email: 'directivo-edit@example.invalid' } });

export function editScenario(o: EditOptions = {}): Scenario {
  const roles = o.roles ?? DIRECTIVO;
  return {
    session: o.session === undefined ? editSession() : o.session,
    pathname: '/school/transversal-context/edit',
    query: o.query ?? {},
    table: (table, ops) => {
      if (table === 'profiles') return { data: { avatar_url: 'https://example.invalid/avatar-edit.png' } };
      if (table === 'user_roles') return { data: roles };
      if (table === 'schools') {
        const id = ops.find((op) => op[0] === 'eq')?.[2] as number;
        return { data: SCHOOLS[id] ? { name: SCHOOLS[id] } : null };
      }
      return { data: null };
    },
    fetch: (key) => {
      if (key === 'GET /api/school/transversal-context/questions') return o.questions ?? { body: { questions: QUESTIONS } };
      if (key.startsWith('GET /api/school/transversal-context/custom-responses?')) {
        return { body: { responses: o.responses ?? [] } };
      }
      if (key.startsWith('GET /api/school/transversal-context?')) {
        return o.contextAnswer ?? { body: { success: true, context: o.context === undefined ? null : o.context, courseStructure: [] } };
      }
      if (key === 'POST /api/school/transversal-context') {
        return (
          o.post ?? {
            body: {
              success: true,
              message: 'Contexto inventado guardado',
              warning: 'Aviso inventado del año',
              coursesGenerated: 3,
              coursesDeleted: 1,
            },
          }
        );
      }
      if (key === 'POST /api/school/transversal-context/custom-responses') return o.customPost ?? { body: { success: true } };
      if (key.startsWith('GET /api/school/change-history?')) return { body: { history: [], total: 0 } };
      return { status: 404, body: { error: `unexpected ${key}` } };
    },
  };
}
