/**
 * The cases of the «Contexto Transversal» tests of release GC3, part A: each a scenario for the fakes
 * (`gc3aFakes.tsx`) and the steps a person takes, found by what both views keep (test ids, roles and
 * today's words), so the same case drives today's view and the new one. Every name here is invented.
 */
import { fireEvent, screen } from '@testing-library/react';
import {
  ADMIN,
  CONSULTOR,
  CONTEXT,
  COURSE_FREE,
  COURSE_LOCKED,
  COURSE_OTHER,
  DIRECTIVO,
  DOCENTE,
  OTHER_SCHOOL_ID,
  SCHOOL_ID,
  VIAS,
  release,
  settle,
  tick,
  type Scenario,
} from './gc3aFakes';

export interface Step {
  label: string;
  run: () => Promise<void>;
}

export interface Script {
  name: string;
  scenario: Scenario;
  steps: Step[];
}

const click = async (el: Element) => {
  fireEvent.click(el);
  await settle();
};

const byTestId = (id: string) => screen.getByTestId(id);
const historyButton = (name: RegExp) => screen.getByRole('button', { name });
const CT_HISTORY = /Historial — Contexto Estructural/;
const CR_HISTORY = /Historial — Preguntas de Contexto/;

const step = (label: string, run: () => Promise<void>): Step => ({ label, run });

const AT_SCHOOL = { school_id: String(SCHOOL_ID) };

export const SCRIPTS: Script[] = [
  { name: 'loading: the session never answers', scenario: { session: 'pending', roles: DIRECTIVO }, steps: [] },
  { name: 'signed out: to the sign-in page', scenario: { session: null, roles: [] }, steps: [] },
  { name: 'denied: no active role', scenario: { session: 'u-sin-rol', roles: [] }, steps: [] },
  { name: 'denied: a docente', scenario: { session: 'u-docente', roles: DOCENTE }, steps: [] },
  {
    name: 'a directivo asking for another school goes to the panel',
    scenario: { session: 'u-directivo', roles: DIRECTIVO, query: { school_id: String(OTHER_SCHOOL_ID) } },
    steps: [],
  },
  {
    name: 'admin picker: choose a school',
    scenario: { session: 'u-admin', roles: ADMIN },
    steps: [step('choose the first school', async () => {
      fireEvent.change(screen.getByRole('combobox'), { target: { value: String(SCHOOL_ID) } });
      await settle();
    })],
  },
  {
    name: 'consultor picker with no school',
    scenario: { session: 'u-consultor', roles: CONSULTOR, fetch: { 'GET /api/school/transversal-context/schools': { body: { schools: [] } } } },
    steps: [],
  },
  {
    name: 'admin picker while the schools load',
    scenario: { session: 'u-admin', roles: ADMIN, fetch: { 'GET /api/school/transversal-context/schools': { hold: 'schools', body: { schools: [] } } } },
    steps: [step('the schools arrive', () => release('schools'))],
  },
  {
    name: 'directivo: the whole screen, the two histories',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/change-history?school_id=42&feature=context_responses': 'reject' },
    },
    steps: [
      step('open the structural history', () => click(historyButton(CT_HISTORY))),
      step('ask for more', () => click(screen.getByRole('button', { name: 'Ver más' }))),
      step('open the questions history (its read fails)', () => click(historyButton(CR_HISTORY))),
      step('close the structural history', () => click(historyButton(CT_HISTORY))),
    ],
  },
  {
    name: 'history: loading, then nothing recorded',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/change-history': { hold: 'history', body: { history: [], total: 0 } } },
    },
    steps: [
      step('open the structural history', () => click(historyButton(CT_HISTORY))),
      step('its read answers nothing', () => release('history')),
    ],
  },
  {
    name: 'consultor reading a school',
    scenario: { session: 'u-consultor', roles: CONSULTOR, query: AT_SCHOOL, fetch: { 'GET /api/school/transversal-context/via-responsibles': { body: { ...VIAS, canWrite: false } } } },
    steps: [],
  },
  {
    name: 'admin at a school without context',
    scenario: {
      session: 'u-admin',
      roles: ADMIN,
      query: AT_SCHOOL,
      fetch: {
        'GET /api/school/transversal-context?': { body: { context: null, courseStructure: [] } },
        'GET /api/school/completion-status': { body: { status: {} } },
      },
    },
    steps: [],
  },
  {
    name: 'directivo at a school without context',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context?': { body: { context: null, courseStructure: [] } } },
    },
    steps: [],
  },
  {
    name: 'consultor at a school without context',
    scenario: {
      session: 'u-consultor',
      roles: CONSULTOR,
      query: AT_SCHOOL,
      fetch: { 'GET /api/school/transversal-context?': { body: { context: null, courseStructure: [] } } },
    },
    steps: [],
  },
  {
    name: 'an incomplete context',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'GET /api/school/transversal-context?': {
          body: {
            context: { ...CONTEXT, period_system: null, courses_per_level: {}, implementation_year_2026: 5, programa_inicia_completed: false, grade_levels: [] },
            courseStructure: [],
          },
        },
        'GET /api/school/transversal-context/via-responsibles': { body: { vias: [], candidates: [], canWrite: true } },
      },
    },
    steps: [],
  },
  {
    name: 'a context failing to load',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context?': { status: 500, body: {} }, 'GET /api/school/transversal-context/questions': { status: 500, body: {} } },
    },
    steps: [],
  },
  {
    name: 'assign: success with warnings, then dismissed',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/assign-docente': {
          body: { success: true, message: 'Docente asignado', warnings: ['Falta un instrumento', 'Otra advertencia'] },
        },
      },
    },
    steps: [
      step('open «Asignar» on a free course', () => click(byTestId(`open-assign-docente-${COURSE_FREE}`))),
      step('choose a docente', async () => {
        fireEvent.change(byTestId('assign-docente-select'), { target: { value: 'd-cuatro' } });
        await settle();
      }),
      step('submit', () => click(byTestId('assign-docente-submit'))),
      step('dismiss the warnings', () => click(byTestId('assign-docente-warnings-dismiss'))),
    ],
  },
  {
    name: 'assign: success without warnings',
    scenario: { session: 'u-directivo', roles: DIRECTIVO },
    steps: [
      step('open «Asignar»', () => click(byTestId(`open-assign-docente-${COURSE_OTHER}`))),
      step('choose and submit', async () => {
        fireEvent.change(byTestId('assign-docente-select'), { target: { value: 'd-cinco' } });
        await settle();
        await click(byTestId('assign-docente-submit'));
      }),
    ],
  },
  {
    name: 'assign: refused, then cancelled',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/assign-docente': {
          status: 422,
          body: { error: 'No hay instrumentos publicados', assessments: { warnings: ['Revise los instrumentos'] } },
        },
      },
    },
    steps: [
      step('open «Asignar»', () => click(byTestId(`open-assign-docente-${COURSE_OTHER}`))),
      step('choose and submit', async () => {
        fireEvent.change(byTestId('assign-docente-select'), { target: { value: 'd-uno' } });
        await settle();
        await click(byTestId('assign-docente-submit'));
      }),
      step('cancel', () => click(byTestId('assign-docente-cancel'))),
    ],
  },
  {
    name: 'assign: a stale list (409), while sending, then closed by its X',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/assign-docente': { hold: 'assign', status: 409, body: { error: 'El curso ya tiene docente', assignment: { mutated: false } } },
      },
    },
    steps: [
      step('open «Asignar»', () => click(byTestId(`open-assign-docente-${COURSE_FREE}`))),
      step('choose and submit', async () => {
        fireEvent.change(byTestId('assign-docente-select'), { target: { value: 'd-uno' } });
        await settle();
        await click(byTestId('assign-docente-submit'));
      }),
      step('the answer arrives', () => release('assign')),
      step('close by the X', () => click(byTestId('assign-docente-close'))),
    ],
  },
  {
    name: 'assign: the roster loading, then empty',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/docentes': { hold: 'docentes', body: { docentes: [] } } },
    },
    steps: [
      step('open «Asignar»', () => click(byTestId(`open-assign-docente-${COURSE_FREE}`))),
      step('the roster arrives empty', () => release('docentes')),
    ],
  },
  {
    name: 'assign: the roster fails',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/docentes': { status: 500, body: { error: 'Error inventado' } } },
    },
    steps: [step('open «Asignar»', () => click(byTestId(`open-assign-docente-${COURSE_FREE}`)))],
  },
  {
    name: 'replace: the reason asked, then done and dismissed',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/replace-docente': [
          { status: 409, body: { code: 'reason_required', error: 'El registro ya comenzó; indique el motivo' } },
          { body: { success: true, message: 'Docente cambiado' } },
        ],
      },
    },
    steps: [
      step('open «Cambiar docente»', () => click(byTestId(`open-replace-docente-${COURSE_LOCKED}`))),
      step('choose and submit', async () => {
        fireEvent.change(byTestId('replace-docente-select'), { target: { value: 'd-cuatro' } });
        await settle();
        await click(byTestId('replace-docente-submit'));
      }),
      step('write the reason', async () => {
        fireEvent.change(byTestId('replace-docente-reason'), { target: { value: 'Licencia médica inventada' } });
        await settle();
      }),
      step('submit again', () => click(byTestId('replace-docente-submit'))),
      step('dismiss the notice', () => click(byTestId('replace-docente-success-dismiss'))),
    ],
  },
  {
    name: 'replace: a stale list (409) while sending, then cancelled',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/replace-docente': { hold: 'replace', status: 409, body: { code: 'no_active_assignment', message: 'Sin docente activo' } },
      },
    },
    steps: [
      step('open «Cambiar docente»', () => click(byTestId(`open-replace-docente-${COURSE_LOCKED}`))),
      step('choose and submit', async () => {
        fireEvent.change(byTestId('replace-docente-select'), { target: { value: 'd-cinco' } });
        await settle();
        await click(byTestId('replace-docente-submit'));
      }),
      step('the answer arrives', () => release('replace')),
      step('cancel', () => click(byTestId('replace-docente-cancel'))),
    ],
  },
  {
    name: 'replace: no other docente, closed by its X',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/docentes': { body: { docentes: [{ id: 'd-uno', name: 'Docente Inventada Uno', email: null }] } } },
    },
    steps: [
      step('open «Cambiar docente»', () => click(byTestId(`open-replace-docente-${COURSE_LOCKED}`))),
      step('close by the X', () => click(byTestId('replace-docente-close'))),
    ],
  },
  {
    name: 'resend the registros of a locked course',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'POST /api/school/transversal-context/assign-docente': { hold: 'resend', body: { success: true, message: 'Registros al día' } } },
    },
    steps: [
      step('press «Reenviar registros»', () => click(byTestId(`resend-registros-${COURSE_LOCKED}`))),
      step('the answer arrives', () => release('resend')),
    ],
  },
  {
    name: 'admin at a school goes back to the picker',
    scenario: { session: 'u-admin', roles: ADMIN, query: AT_SCHOOL },
    steps: [step('press «Volver a Selección de Escuelas»', () => click(screen.getByRole('button', { name: /Volver a Selección de Escuelas/ })))],
  },
  {
    name: 'vías: the read fails',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/via-responsibles': { status: 500, body: { error: 'Lectura inventada fallida' } } },
    },
    steps: [],
  },
  {
    name: 'vías: assign refused, cancelled, then a resend and its notice closed',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: {
        'POST /api/school/transversal-context/via-responsibles': [
          { status: 409, body: { error: 'Ya comenzaron registros', templates: ['PRO Uno'] } },
          { body: { mode: 'resent', details: [] } },
        ],
      },
    },
    steps: [
      step('open «Asignar» of a vía', () => click(byTestId('via-assign-liderazgo'))),
      step('choose and confirm', async () => {
        fireEvent.change(byTestId('via-modal-select'), { target: { value: 'p-luis' } });
        await settle();
        await click(byTestId('via-modal-confirm'));
      }),
      step('cancel', async () => {
        await click(screen.getByRole('button', { name: 'Cancelar' }));
        await tick();
      }),
      step('resend', () => click(byTestId('via-resend-proposito'))),
      step('close the notice', () => click(screen.getByRole('button', { name: 'Cerrar' }))),
    ],
  },
  {
    name: 'vías: replace with nobody else',
    scenario: {
      session: 'u-directivo',
      roles: DIRECTIVO,
      fetch: { 'GET /api/school/transversal-context/via-responsibles': { body: { ...VIAS, candidates: [VIAS.candidates[0]] } } },
    },
    steps: [
      step('open «Reemplazar»', () => click(byTestId('via-replace-proposito'))),
      step('close by the X', async () => {
        await click(byTestId('via-modal-close'));
        await tick();
      }),
    ],
  },
];

