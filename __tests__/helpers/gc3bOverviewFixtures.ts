/**
 * Release GC3, part B: the invented data of «Resumen Respuestas» (`pages/admin/context-questions/overview.tsx`)
 * for its four tests. Every school, question and answer is invented.
 */
import type { Scenario } from './gc3bFakes';

export const ADMIN_ID = 'admin-inventado-gc3b';

export const SCHOOLS = [
  { id: 990101, name: 'Escuela Inventada Norte' },
  { id: 990102, name: 'Colegio Ficticio Sur' },
  { id: 990103, name: 'Liceo de Prueba Oriente' },
];

export const QUESTIONS = [
  { id: 'q-bool', question_text: '¿Tiene biblioteca?', question_type: 'boolean' },
  { id: 'q-num', question_text: 'Número de salas', question_type: 'number' },
  { id: 'q-scale', question_text: 'Escala de clima', question_type: 'scale' },
  { id: 'q-select', question_text: 'Jornada', question_type: 'select' },
  { id: 'q-multi', question_text: 'Talleres que ofrece la escuela durante el año', question_type: 'multiselect' },
  { id: 'q-text', question_text: 'Comentario', question_type: 'text' },
  { id: 'q-area', question_text: 'Descripción', question_type: 'textarea' },
];

export const OVERVIEW = {
  schools: SCHOOLS,
  structuralContextBySchool: {
    990101: {
      total_students: 1234,
      grade_levels: ['kinder', '1_basico'],
      implementation_year_2026: 2,
      period_system: 'semestral',
    },
    990102: {
      total_students: 87,
      grade_levels: ['1_basico', '2_basico', '3_basico', '4_basico', '5_basico'],
      implementation_year_2026: null,
      period_system: null,
    },
  },
  customResponsesBySchool: {
    990101: [
      { question_id: 'q-bool', response: true, question: QUESTIONS[0] },
      { question_id: 'q-num', response: 12, question: QUESTIONS[1] },
      { question_id: 'q-scale', response: 4, question: QUESTIONS[2] },
      { question_id: 'q-select', response: 'Completa', question: QUESTIONS[3] },
      { question_id: 'q-multi', response: ['Música', 'Ajedrez'], question: QUESTIONS[4] },
      { question_id: 'q-text', response: 'Breve', question: QUESTIONS[5] },
      {
        question_id: 'q-area',
        response: 'Una descripción inventada que es bastante larga para pasar de cincuenta caracteres.',
        question: QUESTIONS[6],
      },
    ],
    990102: [
      { question_id: 'q-bool', response: 'no', question: QUESTIONS[0] },
      { question_id: 'q-multi', response: [], question: QUESTIONS[4] },
      { question_id: 'q-text', response: '', question: QUESTIONS[5] },
    ],
  },
  questions: QUESTIONS,
};

export const session = (opts: { metadataAdmin?: boolean; token?: boolean } = {}) => ({
  access_token: opts.token === false ? undefined : 'synthetic-token-gc3b',
  user: {
    id: ADMIN_ID,
    email: 'admin-inventado@example.invalid',
    user_metadata: opts.metadataAdmin ? { roles: ['admin'] } : {},
  },
});

/** An admin (by the role table) whose overview answers `body`. */
export function overviewScenario(over: Partial<Scenario> & { roles?: string[]; overview?: unknown; status?: number } = {}): Scenario {
  const { roles = ['admin'], overview = OVERVIEW, status = 200, ...rest } = over;
  return {
    session: session(),
    pathname: '/admin/context-questions/overview',
    table: (table) => {
      if (table === 'profiles') return { data: { avatar_url: 'https://example.invalid/avatar-gc3b.png' } };
      if (table === 'user_roles') return { data: roles.map((role_type) => ({ role_type })) };
      return { data: null };
    },
    fetch: (key) => (key === 'GET /api/admin/context-questions/overview' ? { status, body: overview } : { status: 404, body: {} }),
    ...rest,
  };
}
