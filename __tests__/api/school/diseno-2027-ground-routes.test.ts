// @vitest-environment node
/**
 * «Diseño 2027», release 1: the routes of `pages/api/school/diseno-2027/` (the 2027 tab of «Contexto
 * Transversal»).
 *
 * Every route first asks the switch with the caller's session; off, not tied or signed out answer 404 and
 * nothing else is called. A reader (consultor) on a write route gets the same 404. A writer reaches the exact
 * database function with the exact arguments, through the caller's session. Every refusal code of the
 * functions becomes its own Spanish sentence, and the database's text never reaches the answer.
 * Every person, school and id here is invented (SCENARIOS.md: Ana directiva, Sofía consultora, Nora admin).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const h = vi.hoisted(() => ({
  getApiUser: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  hasDirectivoPermissionForSchool: vi.fn(),
  isDisenoOnForCaller: vi.fn(),
  dispatchDisenoNotices: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  getApiUser: h.getApiUser,
  createApiSupabaseClient: h.createApiSupabaseClient,
  createServiceRoleClient: h.createServiceRoleClient,
}));
vi.mock('@/lib/permissions/directivo', async () => {
  const actual = await vi.importActual<any>('@/lib/permissions/directivo');
  return { ...actual, hasDirectivoPermissionForSchool: h.hasDirectivoPermissionForSchool };
});
// Release 2: assign and confirm send what their act wrote; the dispatcher itself is tested in __tests__/lib/diseno.
vi.mock('@/lib/diseno/notices/dispatch', () => ({
  dispatchDisenoNotices: h.dispatchDisenoNotices,
  newDispatchOwner: (origin: string) => `prueba:${origin}`,
}));
vi.mock('@/lib/diseno/switch', async () => {
  const actual = await vi.importActual<any>('@/lib/diseno/switch');
  return { ...actual, isDisenoOnForCaller: h.isDisenoOnForCaller };
});

import yearRoute from '@/pages/api/school/diseno-2027/year';
import prepareRoute from '@/pages/api/school/diseno-2027/prepare';
import stageRoute from '@/pages/api/school/diseno-2027/stage';
import coursesRoute from '@/pages/api/school/diseno-2027/courses';
import assignRoute from '@/pages/api/school/diseno-2027/assign';
import confirmRoute from '@/pages/api/school/diseno-2027/confirm';
import candidatesRoute from '@/pages/api/school/diseno-2027/candidates';
import { INVALID_SENTENCES, STATE_SENTENCES, GENERAL_SENTENCE } from '@/lib/diseno/ground/errors';

const SCHOOL = 7;
const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const SOFIA = 'aaaaaaaa-0000-4000-8000-000000000002';
const NORA = 'aaaaaaaa-0000-4000-8000-000000000003';
const MARTA = 'aaaaaaaa-0000-4000-8000-000000000004';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const ELENA = 'aaaaaaaa-0000-4000-8000-000000000006';
const PABLO = 'aaaaaaaa-0000-4000-8000-000000000007';
const YEAR_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const C5A = 'cccccccc-0000-4000-8000-000000000001';
const C6B = 'cccccccc-0000-4000-8000-000000000002';
const C1C = 'cccccccc-0000-4000-8000-000000000003';
const L5A = 'dddddddd-0000-4000-8000-000000000001';
const L6B = 'dddddddd-0000-4000-8000-000000000002';

const PERMISSION = {
  ana: { hasPermission: true, schoolId: SCHOOL, isAdmin: false, via: 'equipo_directivo' },
  sofia: { hasPermission: true, schoolId: SCHOOL, isAdmin: false, via: 'consultor' },
  nora: { hasPermission: true, schoolId: SCHOOL, isAdmin: true, via: 'admin' },
  marta: { hasPermission: false, schoolId: null, isAdmin: false, via: null },
};

/** A Supabase stand-in: `from(table)` answers the rows given for that table, and records each query. */
function fakeClient(tables: Record<string, unknown>, rpc: (fn: string, args?: unknown) => { data: unknown; error: unknown }) {
  const queries: { table: string; ops: unknown[][] }[] = [];
  const client = {
    queries,
    rpc: vi.fn(async (fn: string, args?: unknown) => rpc(fn, args)),
    from: vi.fn((table: string) => {
      const ops: unknown[][] = [];
      queries.push({ table, ops });
      const answer = () => {
        const rows = tables[table];
        if (rows instanceof Error) return { data: null, error: { message: 'roto' } };
        return { data: rows ?? [], error: null };
      };
      const q: any = {};
      for (const m of ['select', 'eq', 'in', 'limit', 'order']) {
        q[m] = (...args: unknown[]) => {
          ops.push([m, ...args]);
          return q;
        };
      }
      q.maybeSingle = async () => {
        ops.push(['maybeSingle']);
        const { data, error } = answer();
        return { data: Array.isArray(data) ? data[0] ?? null : data, error };
      };
      q.then = (res: any, rej: any) => Promise.resolve(answer()).then(res, rej);
      return q;
    }),
  };
  return client;
}

let session: ReturnType<typeof fakeClient>;
let service: ReturnType<typeof fakeClient>;
let rpcAnswer: (fn: string, args?: unknown) => { data: unknown; error: unknown };

function as(who: keyof typeof PERMISSION | 'nobody') {
  if (who === 'nobody') {
    h.getApiUser.mockResolvedValue({ user: null, error: new Error('sin sesión') });
    return;
  }
  const id = { ana: ANA, sofia: SOFIA, nora: NORA, marta: MARTA }[who];
  h.getApiUser.mockResolvedValue({ user: { id }, error: null });
  h.hasDirectivoPermissionForSchool.mockResolvedValue(PERMISSION[who]);
}

async function call(route: any, method: string, opts: { query?: any; body?: any } = {}) {
  const { req, res } = createMocks({ method: method as any, query: opts.query ?? {}, body: opts.body ?? {} });
  await route(req as any, res as any);
  const raw = res._getData();
  return { status: res._getStatusCode(), json: raw ? JSON.parse(raw) : undefined };
}

const SESSION_TABLES = {
  diseno_school_year: [
    {
      id: YEAR_ID,
      year: 2027,
      status: 'preparing',
      programme_stage: 3,
      stage_confirmed: false,
      confirmed_at: null,
      copied_from: { implementation_year_2026: 2, total_students: 500 },
    },
  ],
  diseno_course_year: [
    { id: C6B, grade_level: '6_basico', course_name: '6 BASICO B', disposition: 'continues', legacy_course_key: L6B, legacy_course_id: L6B, previous_course_year_id: null },
    { id: C5A, grade_level: '5_basico', course_name: '5 BASICO A', disposition: 'continues', legacy_course_key: L5A, legacy_course_id: L5A, previous_course_year_id: null },
    { id: C1C, grade_level: '1_basico', course_name: '1 BASICO C', disposition: 'opens', legacy_course_key: null, legacy_course_id: null, previous_course_year_id: null },
  ],
  diseno_assignment: [{ id: 'asg-1', course_year_id: C5A, area: null, person_id: MARTA, person_name: 'Marta Ríos' }],
};

const SERVICE_TABLES = {
  school_transversal_context: [{ id: 'ctx-1' }],
  school_course_docente_assignments: [
    { course_structure_id: L5A, docente_id: TOMAS },
    { course_structure_id: L6B, docente_id: ELENA },
  ],
  ab_via_assignment_rules: [
    { area: 'personalizacion', target: 'course_docente' },
    { area: 'liderazgo', target: 'school_responsible' },
  ],
  school_via_responsibles: [{ area: 'liderazgo', user_id: ANA }],
  profiles: [
    { id: TOMAS, name: null, first_name: 'Tomás', last_name: 'Vera' },
    { id: ELENA, name: 'Elena Paz', first_name: null, last_name: null },
    { id: ANA, name: null, first_name: 'Ana', last_name: 'Fuentes' },
  ],
  user_roles: [
    { user_id: MARTA, role_type: 'docente' },
    { user_id: ANA, role_type: 'equipo_directivo' },
    { user_id: PABLO, role_type: 'equipo_directivo' },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: 'nuevo-id', error: null });
  session = fakeClient(SESSION_TABLES, (fn, args) => rpcAnswer(fn, args));
  service = fakeClient(SERVICE_TABLES, () => ({ data: null, error: null }));
  h.createApiSupabaseClient.mockResolvedValue(session);
  h.createServiceRoleClient.mockReturnValue(service);
  h.isDisenoOnForCaller.mockResolvedValue(true);
  h.dispatchDisenoNotices.mockResolvedValue({ claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 });
  as('ana');
});

const WRITE_CALLS: { name: string; route: any; method: string; body: any; fn: string; args: any }[] = [
  {
    name: 'prepare',
    route: prepareRoute,
    method: 'POST',
    body: { school_id: SCHOOL },
    fn: 'diseno_prepare_year',
    args: { p_school_id: SCHOOL, p_year: 2027 },
  },
  {
    name: 'stage',
    route: stageRoute,
    method: 'POST',
    body: { school_id: SCHOOL, school_year_id: YEAR_ID, stage: 3 },
    fn: 'diseno_confirm_stage',
    args: { p_school_year_id: YEAR_ID, p_stage: 3 },
  },
  {
    name: 'courses POST',
    route: coursesRoute,
    method: 'POST',
    body: { school_id: SCHOOL, school_year_id: YEAR_ID, grade_level: '1_basico' },
    fn: 'diseno_course_open',
    args: { p_school_year_id: YEAR_ID, p_grade_level: '1_basico' },
  },
  {
    name: 'courses PATCH',
    route: coursesRoute,
    method: 'PATCH',
    body: { school_id: SCHOOL, course_year_id: C6B, disposition: 'closes' },
    fn: 'diseno_course_set_disposition',
    args: { p_course_year_id: C6B, p_disposition: 'closes' },
  },
  {
    name: 'assign course',
    route: assignRoute,
    method: 'POST',
    body: { school_id: SCHOOL, school_year_id: YEAR_ID, course_year_id: C5A, person_id: MARTA },
    fn: 'diseno_assign',
    args: { p_school_year_id: YEAR_ID, p_course_year_id: C5A, p_area: null, p_person_id: MARTA },
  },
  {
    name: 'assign vía',
    route: assignRoute,
    method: 'POST',
    body: { school_id: SCHOOL, school_year_id: YEAR_ID, area: 'liderazgo', person_id: ANA },
    fn: 'diseno_assign',
    args: { p_school_year_id: YEAR_ID, p_course_year_id: null, p_area: 'liderazgo', p_person_id: ANA },
  },
  {
    name: 'confirm',
    route: confirmRoute,
    method: 'POST',
    body: { school_id: SCHOOL, school_year_id: YEAR_ID },
    fn: 'diseno_confirm_year',
    args: { p_school_year_id: YEAR_ID },
  },
];

const ALL_ROUTES: { name: string; route: any; method: string; body?: any; query?: any }[] = [
  { name: 'year', route: yearRoute, method: 'GET', query: { school_id: String(SCHOOL) } },
  { name: 'candidates', route: candidatesRoute, method: 'GET', query: { school_id: String(SCHOOL) } },
  ...WRITE_CALLS.map((w) => ({ name: w.name, route: w.route, method: w.method, body: w.body })),
];

const ACTS = ['diseno_prepare_year', 'diseno_confirm_stage', 'diseno_course_open', 'diseno_course_set_disposition', 'diseno_assign', 'diseno_confirm_year'];
const actCalls = () => session.rpc.mock.calls.filter(([fn]) => ACTS.includes(fn as string));

describe('the door: off, not tied, signed out', () => {
  for (const r of ALL_ROUTES) {
    it(`${r.name}: off or not tied → 404, nothing else is asked`, async () => {
      h.isDisenoOnForCaller.mockResolvedValue(false);
      const out = await call(r.route, r.method, { query: r.query, body: r.body });
      expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
      expect(h.isDisenoOnForCaller).toHaveBeenCalledWith(session, SCHOOL);
      expect(h.getApiUser).not.toHaveBeenCalled();
      expect(h.hasDirectivoPermissionForSchool).not.toHaveBeenCalled();
      expect(h.createServiceRoleClient).not.toHaveBeenCalled();
      expect(session.rpc).not.toHaveBeenCalled();
      expect(session.from).not.toHaveBeenCalled();
    });

    it(`${r.name}: signed out → 404, no act`, async () => {
      as('nobody');
      const out = await call(r.route, r.method, { query: r.query, body: r.body });
      expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
      expect(actCalls()).toEqual([]);
      expect(session.from).not.toHaveBeenCalled();
    });

    it(`${r.name}: a person without reach on the school (Marta) → 404, no act`, async () => {
      as('marta');
      const out = await call(r.route, r.method, { query: r.query, body: r.body });
      expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
      expect(actCalls()).toEqual([]);
      expect(session.from).not.toHaveBeenCalled();
    });
  }

  it('a school id that is not one → 404 before the switch is asked', async () => {
    const out = await call(yearRoute, 'GET', { query: { school_id: 'abc' } });
    expect(out.status).toBe(404);
    expect(h.isDisenoOnForCaller).not.toHaveBeenCalled();
  });

  it('a school id beyond the 32-bit integer range → the same 404, nothing else is called', async () => {
    const out = await call(yearRoute, 'GET', { query: { school_id: '2147483648' } });
    expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
    expect(h.isDisenoOnForCaller).not.toHaveBeenCalled();
    expect(h.getApiUser).not.toHaveBeenCalled();
    expect(h.hasDirectivoPermissionForSchool).not.toHaveBeenCalled();
    expect(h.createServiceRoleClient).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
    expect(session.from).not.toHaveBeenCalled();
  });

  it('a method a route does not serve → the same 404', async () => {
    const out = await call(confirmRoute, 'GET', { query: { school_id: String(SCHOOL) } });
    expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
    expect(actCalls()).toEqual([]);
  });
});

describe('writes', () => {
  for (const w of WRITE_CALLS) {
    it(`${w.name}: Sofía (consultora) → 404, no act`, async () => {
      as('sofia');
      const out = await call(w.route, w.method, { body: w.body });
      expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
      expect(actCalls()).toEqual([]);
    });

    for (const who of ['ana', 'nora'] as const) {
      it(`${w.name}: ${who} → exactly ${w.fn} with the caller's session`, async () => {
        as(who);
        const out = await call(w.route, w.method, { body: w.body });
        expect(out.status).toBe(200);
        expect(actCalls()).toEqual([[w.fn, w.args]]);
        expect(service.rpc).not.toHaveBeenCalled();
      });
    }
  }

  it('ids in bodies are checked as uuids: no act for a bad one', async () => {
    const bad = [
      { route: stageRoute, method: 'POST', body: { school_id: SCHOOL, school_year_id: 'x', stage: 3 } },
      { route: coursesRoute, method: 'PATCH', body: { school_id: SCHOOL, course_year_id: '1; drop', disposition: 'closes' } },
      { route: assignRoute, method: 'POST', body: { school_id: SCHOOL, school_year_id: YEAR_ID, course_year_id: C5A, person_id: 'nadie' } },
      { route: assignRoute, method: 'POST', body: { school_id: SCHOOL, school_year_id: YEAR_ID, course_year_id: C5A, area: 'liderazgo', person_id: MARTA } },
      { route: assignRoute, method: 'POST', body: { school_id: SCHOOL, school_year_id: YEAR_ID, person_id: MARTA } },
      { route: confirmRoute, method: 'POST', body: { school_id: SCHOOL, school_year_id: 42 } },
      { route: coursesRoute, method: 'PATCH', body: { school_id: SCHOOL, course_year_id: C5A, disposition: 'vuela' } },
    ];
    for (const b of bad) {
      // eslint-disable-next-line no-await-in-loop
      const out = await call(b.route, b.method, { body: b.body });
      expect(out.status).toBe(400);
    }
    expect(actCalls()).toEqual([]);
  });
});

describe('refusals of the database become Spanish sentences', () => {
  const cases: [string, string, number, string | null][] = [
    ...Object.entries(INVALID_SENTENCES).map(([m, s]) => ['22023', m, 400, s] as [string, string, number, string]),
    ...Object.entries(STATE_SENTENCES).map(([m, s]) => ['55000', m, 409, s] as [string, string, number, string]),
    ['22023', 'algo_nuevo', 400, null],
    ['55000', 'otro_estado', 409, null],
    ['42501', 'permission denied for table secreta', 500, null],
  ];
  for (const [code, message, status, sentence] of cases) {
    it(`${code} ${message} → ${status}`, async () => {
      rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: null, error: { code, message, details: 'texto interno' } });
      const out = await call(confirmRoute, 'POST', { body: { school_id: SCHOOL, school_year_id: YEAR_ID } });
      expect(out.status).toBe(status);
      expect(out.json.error).toBe(sentence ?? GENERAL_SENTENCE);
      expect(JSON.stringify(out.json)).not.toContain('texto interno');
      if (sentence) expect(out.json.code).toBe(message);
      else {
        expect(out.json.code).toBeUndefined();
        expect(JSON.stringify(out.json)).not.toContain(message);
      }
    });
  }

  it('P0002 not_found → 404 { error: "No encontrado" }', async () => {
    rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: null, error: { code: 'P0002', message: 'not_found' } });
    const out = await call(prepareRoute, 'POST', { body: { school_id: SCHOOL } });
    expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
  });

  it('a school without a 2026 context: prepare answers the no_context code', async () => {
    rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: null, error: { code: '22023', message: 'no_context' } });
    const out = await call(prepareRoute, 'POST', { body: { school_id: SCHOOL } });
    expect(out).toEqual({ status: 400, json: { error: INVALID_SENTENCES.no_context, code: 'no_context' } });
  });
});

describe('year', () => {
  const read = () => call(yearRoute, 'GET', { query: { school_id: String(SCHOOL) } });

  it('Ana (directiva) reads the 2027 version with her session and may write', async () => {
    const out = await read();
    expect(out.status).toBe(200);
    expect(out.json.canWrite).toBe(true);
    expect(out.json.year).toEqual({
      id: YEAR_ID,
      year: 2027,
      status: 'preparing',
      programmeStage: 3,
      stageConfirmed: false,
      stage2026: 2,
      confirmedAt: null,
    });
    // The 2027 rows through the session (row rules), never through the service client.
    const sessionTables = session.queries.map((q) => q.table);
    expect(sessionTables).toEqual(['diseno_school_year', 'diseno_course_year', 'diseno_assignment']);
    expect(service.queries.map((q) => q.table)).not.toContain('diseno_school_year');
    expect(service.queries.map((q) => q.table)).not.toContain('diseno_assignment');
    // Courses in grade order, the 2026 person of each, the 2027 assignment.
    expect(out.json.courses).toEqual([
      { id: C1C, gradeLevel: '1_basico', courseName: '1 BASICO C', disposition: 'opens', linked: false, person2026: null, assignment: null },
      {
        id: C5A,
        gradeLevel: '5_basico',
        courseName: '5 BASICO A',
        disposition: 'continues',
        linked: true,
        person2026: { id: TOMAS, name: 'Tomás Vera' },
        assignment: { id: 'asg-1', personId: MARTA, personName: 'Marta Ríos' },
      },
      {
        id: C6B,
        gradeLevel: '6_basico',
        courseName: '6 BASICO B',
        disposition: 'continues',
        linked: true,
        person2026: { id: ELENA, name: 'Elena Paz' },
        assignment: null,
      },
    ]);
    expect(out.json.vias).toEqual([
      { area: 'liderazgo', label: 'Liderazgo', person2026: { id: ANA, name: 'Ana Fuentes' }, assignment: null },
    ]);
    expect(JSON.stringify(out.json)).not.toContain('total_students');
    expect(actCalls()).toEqual([]);
  });

  it('Sofía (consultora) reads the same and may not write', async () => {
    as('sofia');
    const out = await read();
    expect(out.status).toBe(200);
    expect(out.json.canWrite).toBe(false);
    expect(out.json.courses).toHaveLength(3);
  });

  it('Nora (admin) reads and may write', async () => {
    as('nora');
    const out = await read();
    expect(out.status).toBe(200);
    expect(out.json.canWrite).toBe(true);
  });

  it('before «Preparar 2027»: year null, and whether 2026 has a context', async () => {
    session = fakeClient({ ...SESSION_TABLES, diseno_school_year: [] }, (fn, args) => rpcAnswer(fn, args));
    h.createApiSupabaseClient.mockResolvedValue(session);
    const out = await read();
    expect(out.json).toEqual({ designYear: 2027, has2026Context: true, canWrite: true, year: null, courses: [], vias: [] });

    service = fakeClient({ ...SERVICE_TABLES, school_transversal_context: [] }, () => ({ data: null, error: null }));
    h.createServiceRoleClient.mockReturnValue(service);
    const none = await read();
    expect(none.json.has2026Context).toBe(false);
  });

  it('a course with two active docentes in 2026 offers nobody', async () => {
    service = fakeClient(
      {
        ...SERVICE_TABLES,
        school_course_docente_assignments: [
          { course_structure_id: L5A, docente_id: TOMAS },
          { course_structure_id: L5A, docente_id: ELENA },
        ],
      },
      () => ({ data: null, error: null })
    );
    h.createServiceRoleClient.mockReturnValue(service);
    const out = await read();
    expect(out.json.courses.find((c: any) => c.id === C5A).person2026).toBeNull();
  });

  it('a failed read answers the general sentence, never the database text', async () => {
    session = fakeClient({ ...SESSION_TABLES, diseno_course_year: new Error('x') }, (fn, args) => rpcAnswer(fn, args));
    h.createApiSupabaseClient.mockResolvedValue(session);
    const out = await read();
    expect(out).toEqual({ status: 500, json: { error: GENERAL_SENTENCE } });
  });
});

describe('candidates', () => {
  const read = () => call(candidatesRoute, 'GET', { query: { school_id: String(SCHOOL) } });

  it('only the school’s active people: anyone a course accepts, and the equipo directivo for the vías', async () => {
    const out = await read();
    expect(out.status).toBe(200);
    const roles = service.queries.find((q) => q.table === 'user_roles')!;
    expect(roles.ops).toEqual([
      ['select', 'user_id, role_type'],
      ['eq', 'school_id', SCHOOL],
      ['eq', 'is_active', true],
      ['in', 'role_type', ['docente', 'admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad']],
    ]);
    expect(out.json.courses.map((p: any) => p.id).sort()).toEqual([ANA, MARTA, PABLO].sort());
    expect(out.json.vias.map((p: any) => p.id).sort()).toEqual([ANA, PABLO].sort());
    for (const p of [...out.json.courses, ...out.json.vias]) expect(Object.keys(p).sort()).toEqual(['id', 'name']);
  });

  it('Sofía (consultora) gets 404', async () => {
    as('sofia');
    const out = await read();
    expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
    expect(service.queries.map((q) => q.table)).not.toContain('user_roles');
  });
});

describe('release 2: assign and confirm send what their act wrote', () => {
  const SENDING = WRITE_CALLS.filter((w) => w.fn === 'diseno_assign' || w.fn === 'diseno_confirm_year');
  const NOT_SENDING = WRITE_CALLS.filter((w) => !SENDING.includes(w));

  for (const w of SENDING) {
    it(`${w.name}: after a successful act, one dispatcher run with the service client (25 rows, 20 s), then the same answer`, async () => {
      const order: string[] = [];
      session.rpc.mockImplementation(async (fn: string, args?: unknown) => {
        order.push(fn);
        return rpcAnswer(fn, args);
      });
      h.dispatchDisenoNotices.mockImplementation(async () => {
        order.push('dispatch');
        return { claimed: 1, processed: 1, bellsCreated: 1, emailsSent: 1, errors: 0 };
      });
      const out = await call(w.route, w.method, { body: w.body });
      expect(out).toEqual({ status: 200, json: { ok: true, id: 'nuevo-id' } });
      expect(h.dispatchDisenoNotices).toHaveBeenCalledTimes(1);
      expect(h.dispatchDisenoNotices).toHaveBeenCalledWith(service, { owner: 'prueba:ground', limit: 25, budgetMs: 20_000 });
      expect(order.indexOf('dispatch')).toBeGreaterThan(order.indexOf(w.fn));
      expect(actCalls()).toEqual([[w.fn, w.args]]);
    });

    it(`${w.name}: a refusal sends nothing and answers as before`, async () => {
      rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: null, error: { code: '22023', message: 'no_context' } });
      const before = await call(w.route, w.method, { body: w.body });
      expect(before).toEqual({ status: 400, json: { error: INVALID_SENTENCES.no_context, code: 'no_context' } });
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
    });

    it(`${w.name}: a thrown act sends nothing (500 as before)`, async () => {
      rpcAnswer = (fn) => {
        if (fn === 'diseno_design_year') return { data: 2027, error: null };
        throw new Error('caída');
      };
      const out = await call(w.route, w.method, { body: w.body });
      expect(out).toEqual({ status: 500, json: { error: GENERAL_SENTENCE } });
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
    });

    it(`${w.name}: a failing dispatcher or service client never changes the answer`, async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      h.dispatchDisenoNotices.mockRejectedValueOnce(new Error('sin red'));
      expect(await call(w.route, w.method, { body: w.body })).toEqual({ status: 200, json: { ok: true, id: 'nuevo-id' } });
      // The service client fails only when asked for after the act (the door's own use of it is unchanged).
      h.createServiceRoleClient.mockImplementation(() => {
        if (actCalls().length > 1) throw new Error('sin clave');
        return service;
      });
      expect(await call(w.route, w.method, { body: w.body })).toEqual({ status: 200, json: { ok: true, id: 'nuevo-id' } });
      expect(log.mock.calls.flat().join(' ')).not.toMatch(/sin red|sin clave|aaaaaaaa|bbbbbbbb|cccccccc/);
      log.mockRestore();
    });
  }

  for (const w of NOT_SENDING) {
    it(`${w.name}: sends nothing (unchanged)`, async () => {
      const out = await call(w.route, w.method, { body: w.body });
      expect(out.status).toBe(200);
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
    });
  }

  it('assign and confirm allow 60 seconds', async () => {
    const assign = await import('@/pages/api/school/diseno-2027/assign');
    const confirm = await import('@/pages/api/school/diseno-2027/confirm');
    expect(assign.config).toEqual({ maxDuration: 60 });
    expect(confirm.config).toEqual({ maxDuration: 60 });
  });
});

describe('send-backs 1 and 2: the answer of assign and confirm waits for the sending at most 25 s, and never past 55 s of the request', () => {
  const SENDING = WRITE_CALLS.filter((w) => w.fn === 'diseno_assign' || w.fn === 'diseno_confirm_year');
  const SAVED = { status: 200, json: { ok: true, id: 'nuevo-id' } };

  /** Starts a call and reports whether it has answered, under fake timers. */
  function start(w: (typeof WRITE_CALLS)[number]) {
    const state: { done: boolean; out?: Awaited<ReturnType<typeof call>> } = { done: false };
    const promise = call(w.route, w.method, { body: w.body }).then((out) => {
      state.done = true;
      state.out = out;
      return out;
    });
    return { state, promise };
  }

  let log: ReturnType<typeof vi.spyOn>;
  /** Every `setTimeout` made while the clock is fake (its delay and the id it gave), and every id cleared. */
  const timersStarted: { delay: unknown; id: unknown }[] = [];
  const timersCleared: unknown[] = [];
  /** The fake functions this block wrapped, to put back exactly before the clock is made real again. */
  let wrapped: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout } | null = null;
  beforeEach(() => {
    // Only the clock the deadline uses is faked (timers and `Date.now`); the rest keeps its real scheduling.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    // The runner may schedule its own short timers while the clock is fake, so `vi.getTimerCount()` is not a
    // clean measure: the deadline timers are followed by id instead.
    own.clear();
    timersStarted.length = 0;
    timersCleared.length = 0;
    // The fake timers are wrapped by hand, not with `vi.spyOn`: a spy remembers the fake function as its
    // original, and the runner restores every spy once more after the file has ended, which would put the dead
    // fake clock back on the global for the files that run after this one.
    const fakeSet = globalThis.setTimeout;
    const fakeClear = globalThis.clearTimeout;
    wrapped = { setTimeout: fakeSet, clearTimeout: fakeClear };
    globalThis.setTimeout = function (this: unknown, ...args: Parameters<typeof setTimeout>) {
      const id = (fakeSet as (...a: unknown[]) => unknown).apply(this, args);
      timersStarted.push({ delay: args[1], id });
      return id;
    } as typeof setTimeout;
    globalThis.clearTimeout = function (this: unknown, ...args: Parameters<typeof clearTimeout>) {
      timersCleared.push(args[0]);
      return (fakeClear as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof clearTimeout;
    log = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    try {
      if (wrapped) {
        globalThis.setTimeout = wrapped.setTimeout;
        globalThis.clearTimeout = wrapped.clearTimeout;
        wrapped = null;
      }
    } finally {
      vi.useRealTimers();
      log?.mockRestore();
    }
  });

  /** Timers this test makes itself (slow guards, a slow act, a slow sending): not deadline timers. */
  const own = new Set<unknown>();
  function later(ms: number): Promise<void> {
    return new Promise((resolve) => {
      own.add(setTimeout(resolve, ms));
    });
  }

  /** The deadline timers started (with their delays), and those of them never cleared. */
  function deadlines() {
    const started = timersStarted
      .filter((t) => typeof t.delay === 'number' && t.delay >= 1_000 && !own.has(t.id));
    const cleared = new Set(timersCleared);
    return { started: started.length, pending: started.filter((t) => !cleared.has(t.id)).length };
  }
  const deadlineDelays = () => timersStarted
    .filter((t) => typeof t.delay === 'number' && t.delay >= 1_000 && !own.has(t.id))
    .map((t) => t.delay);

  /** The guard's first step and the act take `guardMs` and `actMs` of fake time. */
  function slow(w: (typeof WRITE_CALLS)[number], guardMs: number, actMs: number) {
    h.getApiUser.mockImplementation(async () => {
      await later(guardMs);
      return { user: { id: ANA }, error: null };
    });
    session.rpc.mockImplementation(async (fn: string, args?: unknown) => {
      if (fn === w.fn) await later(actMs);
      return rpcAnswer(fn, args);
    });
  }

  it('the constants: 25 s for the sending, 55 s for the whole request (the proof is in the timed cases below)', async () => {
    const act = await import('@/lib/diseno/ground/act');
    expect(act.GROUND_DISPATCH_DEADLINE_MS).toBe(25_000);
    expect(act.GROUND_DISPATCH_DEADLINE_MS).toBeGreaterThan(act.GROUND_DISPATCH_BUDGET_MS);
    expect(act.GROUND_REQUEST_DEADLINE_MS).toBe(55_000);
  });

  it('without a request deadline (a caller that passes none) the wait is the 25 seconds of before, whatever the act took', async () => {
    const { runGroundAct } = await import('@/lib/diseno/ground/act');
    h.dispatchDisenoNotices.mockImplementation(() => new Promise(() => {}));
    session.rpc.mockImplementation(async (fn: string, args?: unknown) => {
      await later(40_000);
      return rpcAnswer(fn, args);
    });
    const { res } = createMocks({ method: 'POST' });
    let done = false;
    const run = runGroundAct(res as any, session as any, 'diseno_confirm_year', { p_school_year_id: YEAR_ID }, { sendNotices: true }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(40_000 + 24_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    await run;
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData())).toEqual({ ok: true, id: 'nuevo-id' });
    expect(deadlineDelays()).toEqual([25_000]);
    expect(deadlines()).toEqual({ started: 1, pending: 0 });
  });

  for (const w of SENDING) {
    it(`${w.name}: a sending that never settles: the saved answer at the deadline, not before and not never`, async () => {
      h.dispatchDisenoNotices.mockImplementation(() => new Promise(() => {}));
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.dispatchDisenoNotices).toHaveBeenCalledTimes(1);
      expect(actCalls()).toEqual([[w.fn, w.args]]);
      await vi.advanceTimersByTimeAsync(24_999);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.done).toBe(true);
      expect(await promise).toEqual(SAVED);
      expect(deadlines()).toEqual({ started: 1, pending: 0 });
      expect(log.mock.calls).toEqual([['[diseno-ground] step failed', { step: 'dispatch' }]]);
    });

    it(`${w.name}: a sending that rejects after the deadline: no unhandled rejection, no second log line`, async () => {
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);
      try {
        let rejectLate: (error: Error) => void = () => {};
        h.dispatchDisenoNotices.mockImplementation(() => new Promise((_resolve, reject) => {
          rejectLate = reject;
        }));
        const { state, promise } = start(w);
        await vi.advanceTimersByTimeAsync(25_000);
        expect(state.done).toBe(true);
        expect(await promise).toEqual(SAVED);
        rejectLate(new Error('tarde'));
        await vi.advanceTimersByTimeAsync(0);
        // Node reports an unhandled rejection once the microtasks of the turn are done: let real turns pass
        // (`setImmediate` is not faked here).
        for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setImmediate(resolve));
        expect(unhandled).not.toHaveBeenCalled();
        expect(log.mock.calls).toEqual([['[diseno-ground] step failed', { step: 'dispatch' }]]);
        expect(log.mock.calls.flat().join(' ')).not.toMatch(/tarde/);
      } finally {
        process.off('unhandledRejection', unhandled);
      }
    });

    it(`${w.name}: a sending that ends first is answered at once, and no timer is left`, async () => {
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(0);
      expect(state.done).toBe(true);
      expect(await promise).toEqual(SAVED);
      expect(deadlines()).toEqual({ started: 1, pending: 0 });
      expect(log).not.toHaveBeenCalled();
    });

    it(`${w.name}: a sending that ends after 10 seconds is answered then, and no timer is left`, async () => {
      h.dispatchDisenoNotices.mockImplementation(
        () => later(10_000).then(() => ({ claimed: 1, processed: 1, bellsCreated: 1, emailsSent: 1, errors: 0 }))
      );
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(9_999);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.done).toBe(true);
      expect(await promise).toEqual(SAVED);
      expect(deadlines()).toEqual({ started: 1, pending: 0 });
      expect(log).not.toHaveBeenCalled();
    });

    it(`${w.name}: a sending that rejects before the deadline: the saved answer at once, one log line, no timer left`, async () => {
      h.dispatchDisenoNotices.mockRejectedValueOnce(new Error('sin red'));
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(0);
      expect(state.done).toBe(true);
      expect(await promise).toEqual(SAVED);
      expect(deadlines()).toEqual({ started: 1, pending: 0 });
      expect(log.mock.calls).toEqual([['[diseno-ground] step failed', { step: 'dispatch' }]]);
    });

    it(`${w.name}: guards and act take 40 s and the sending never settles: the saved answer leaves at 55 s, before the cut at 60`, async () => {
      h.dispatchDisenoNotices.mockImplementation(() => new Promise(() => {}));
      slow(w, 15_000, 25_000);
      const t0 = Date.now();
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(40_000);
      expect(h.dispatchDisenoNotices).toHaveBeenCalledTimes(1);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(14_999);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.done).toBe(true);
      expect(Date.now() - t0).toBe(55_000);
      expect(Date.now() - t0).toBeLessThan(60_000);
      expect(await promise).toEqual(SAVED);
      expect(actCalls()).toEqual([[w.fn, w.args]]);
      // The wait was what remained of the request's 55 seconds, not the full 25.
      expect(deadlineDelays()).toEqual([15_000]);
      expect(deadlines()).toEqual({ started: 1, pending: 0 });
      expect(log.mock.calls).toEqual([['[diseno-ground] step failed', { step: 'dispatch' }]]);
    });

    it(`${w.name}: guards and act use the whole 55 s: the saved answer at once, the sending not started`, async () => {
      slow(w, 20_000, 35_000);
      const t0 = Date.now();
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(54_999);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.done).toBe(true);
      expect(Date.now() - t0).toBe(55_000);
      expect(await promise).toEqual(SAVED);
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
      expect(deadlines()).toEqual({ started: 0, pending: 0 });
      expect(log.mock.calls).toEqual([['[diseno-ground] step failed', { step: 'dispatch' }]]);
    });

    it(`${w.name}: guards and act overrun the 55 s: the saved answer at once when the act returns, nothing sent`, async () => {
      slow(w, 20_000, 38_000);
      const t0 = Date.now();
      const { state, promise } = start(w);
      await vi.advanceTimersByTimeAsync(57_999);
      expect(state.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.done).toBe(true);
      expect(Date.now() - t0).toBe(58_000);
      expect(await promise).toEqual(SAVED);
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
      expect(deadlines()).toEqual({ started: 0, pending: 0 });
    });

    it(`${w.name}: a refused or thrown act starts no sending and no timer`, async () => {
      rpcAnswer = (fn) => (fn === 'diseno_design_year' ? { data: 2027, error: null } : { data: null, error: { code: '22023', message: 'no_context' } });
      const refused = start(w);
      await vi.advanceTimersByTimeAsync(0);
      expect(refused.state.out?.status).toBe(400);
      rpcAnswer = (fn) => {
        if (fn === 'diseno_design_year') return { data: 2027, error: null };
        throw new Error('caída');
      };
      const thrown = start(w);
      await vi.advanceTimersByTimeAsync(0);
      expect(thrown.state.out?.status).toBe(500);
      expect(h.dispatchDisenoNotices).not.toHaveBeenCalled();
      expect(deadlines()).toEqual({ started: 0, pending: 0 });
    });
  }
});

// The runner runs every test file in one process (`threads: false`), and after each file it calls
// `vi.restoreAllMocks()` on every spy ever made. The timed block above must leave the real clock for the files
// that run after it; this check replays that last step of the runner and then asks for the real clock.
afterAll(async () => {
  // A clock still fake here is itself a leak: it is made real so the rest of the run can go on, then reported.
  const leftFake = vi.isFakeTimers();
  vi.useRealTimers();
  expect(leftFake).toBe(false);
  vi.restoreAllMocks();
  expect('clock' in globalThis.setTimeout).toBe(false);
  expect('clock' in globalThis.clearTimeout).toBe(false);
  expect('clock' in globalThis.Date).toBe(false);
  let fired = false;
  await new Promise<void>((resolve) => {
    globalThis.setTimeout(() => {
      fired = true;
      resolve();
    }, 1);
  });
  expect(fired).toBe(true);
});
