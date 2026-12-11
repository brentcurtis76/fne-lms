// @vitest-environment node
/**
 * «Diseño 2027», release 2: the legado of each course on GET /api/school/diseno-2027/year (the 2027 tab of
 * «Contexto Transversal»). It comes from `diseno_contexto_legados` with the CALLER's session, rides on the year
 * answer, and carries names only. When it cannot be read the rows carry no legado and the rest of the answer is
 * unchanged. Every person, school and id here is invented (SCENARIOS.md).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const h = vi.hoisted(() => ({
  getApiUser: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  hasDirectivoPermissionForSchool: vi.fn(),
  isDisenoOnForCaller: vi.fn(),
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
vi.mock('@/lib/diseno/switch', async () => {
  const actual = await vi.importActual<any>('@/lib/diseno/switch');
  return { ...actual, isDisenoOnForCaller: h.isDisenoOnForCaller };
});

import yearRoute from '@/pages/api/school/diseno-2027/year';
import { legadosByCourse } from '@/lib/diseno/ground/shapes';

const SCHOOL = 7;
const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const YEAR_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const C5A = 'cccccccc-0000-4000-8000-000000000001';
const C1C = 'cccccccc-0000-4000-8000-000000000003';
const L5A = 'dddddddd-0000-4000-8000-000000000001';

function fakeClient(tables: Record<string, unknown>, rpc: (fn: string, args?: unknown) => unknown) {
  return {
    rpc: vi.fn(async (fn: string, args?: unknown) => rpc(fn, args)),
    from: vi.fn((table: string) => {
      const q: any = {};
      for (const m of ['select', 'eq', 'in', 'limit', 'order']) q[m] = () => q;
      const answer = () => ({ data: tables[table] ?? [], error: null });
      q.maybeSingle = async () => {
        const rows = tables[table] as unknown[] | undefined;
        return { data: rows?.[0] ?? null, error: null };
      };
      q.then = (res: any, rej: any) => Promise.resolve(answer()).then(res, rej);
      return q;
    }),
  };
}

const SESSION_TABLES = {
  diseno_school_year: [
    { id: YEAR_ID, year: 2027, status: 'preparing', programme_stage: 3, stage_confirmed: false, confirmed_at: null, copied_from: {} },
  ],
  diseno_course_year: [
    { id: C5A, grade_level: '5_basico', course_name: '5 BASICO A', disposition: 'continues', legacy_course_key: L5A, legacy_course_id: L5A, previous_course_year_id: null },
    { id: C1C, grade_level: '1_basico', course_name: '1 BASICO C', disposition: 'opens', legacy_course_key: null, legacy_course_id: null, previous_course_year_id: null },
  ],
  diseno_assignment: [],
};

const SERVICE_TABLES = {
  school_transversal_context: [{ id: 'ctx-1' }],
  school_course_docente_assignments: [{ course_structure_id: L5A, docente_id: TOMAS }],
  ab_via_assignment_rules: [{ area: 'liderazgo', target: 'school_responsible' }],
  school_via_responsibles: [],
  profiles: [{ id: TOMAS, name: 'Tomás Vera', first_name: null, last_name: null }],
};

let legadosAnswer: () => unknown;
let session: ReturnType<typeof fakeClient>;
let service: ReturnType<typeof fakeClient>;

beforeEach(() => {
  vi.clearAllMocks();
  legadosAnswer = () => ({
    data: [
      { course_year_id: C1C, course_name: '1 BASICO C', grade_level: '1_basico', disposition: 'opens', legado_cargado: false, entregado_a: [] },
      { course_year_id: C5A, course_name: '5 BASICO A', grade_level: '5_basico', disposition: 'continues', legado_cargado: true, entregado_a: ['Marta Ríos'] },
    ],
    error: null,
  });
  session = fakeClient(SESSION_TABLES, (fn) => {
    if (fn === 'diseno_design_year') return { data: 2027, error: null };
    if (fn === 'diseno_contexto_legados') return legadosAnswer();
    return { data: null, error: { code: 'PGRST202' } };
  });
  service = fakeClient(SERVICE_TABLES, () => ({ data: null, error: null }));
  h.createApiSupabaseClient.mockResolvedValue(session);
  h.createServiceRoleClient.mockReturnValue(service);
  h.isDisenoOnForCaller.mockResolvedValue(true);
  h.getApiUser.mockResolvedValue({ user: { id: ANA }, error: null });
  h.hasDirectivoPermissionForSchool.mockResolvedValue({ hasPermission: true, schoolId: SCHOOL, isAdmin: false, via: 'equipo_directivo' });
});

async function read() {
  const { req, res } = createMocks({ method: 'GET', query: { school_id: String(SCHOOL) } });
  await yearRoute(req as any, res as any);
  return { status: res._getStatusCode(), json: JSON.parse(res._getData()) };
}

describe('the legado of each course on the year answer', () => {
  it('asks diseno_contexto_legados with the caller’s session for the school and the design year', async () => {
    const out = await read();
    expect(out.status).toBe(200);
    expect(session.rpc).toHaveBeenCalledWith('diseno_contexto_legados', { p_school_id: SCHOOL, p_year: 2027 });
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_contexto_legados', expect.anything());
  });

  it('each course row carries «cargado» and the names it was delivered to, nothing else', async () => {
    const out = await read();
    const byId = Object.fromEntries(out.json.courses.map((c: any) => [c.id, c]));
    expect(byId[C5A].legado).toEqual({ cargado: true, entregadoA: ['Marta Ríos'] });
    expect(byId[C1C].legado).toEqual({ cargado: false, entregadoA: [] });
    expect(Object.keys(byId[C5A]).sort()).toEqual(
      ['assignment', 'courseName', 'disposition', 'gradeLevel', 'id', 'legado', 'linked', 'person2026'].sort()
    );
    expect(JSON.stringify(out.json)).not.toMatch(/grade_level|course_year_id|legado_cargado/);
  });

  it.each([
    ['an error', () => ({ data: null, error: { code: '57014', message: 'roto' } })],
    ['NULL (not an overseer)', () => ({ data: null, error: null })],
    ['a throw', () => {
      throw new Error('sin conexión');
    }],
  ])('%s: 200, the rows carry no legado, the rest is unchanged', async (_label, answer) => {
    const withLegado = await read();
    legadosAnswer = answer as () => unknown;
    const without = await read();
    expect(without.status).toBe(200);
    for (const c of without.json.courses) expect(c).not.toHaveProperty('legado');
    const strip = (rows: any[]) => rows.map(({ legado: _legado, ...rest }) => rest);
    expect(strip(without.json.courses)).toEqual(strip(withLegado.json.courses));
    expect(without.json.vias).toEqual(withLegado.json.vias);
    expect(without.json.year).toEqual(withLegado.json.year);
  });

  it('before «Preparar 2027» the function is not asked', async () => {
    session = fakeClient({ ...SESSION_TABLES, diseno_school_year: [] }, (fn) =>
      fn === 'diseno_design_year' ? { data: 2027, error: null } : legadosAnswer()
    );
    h.createApiSupabaseClient.mockResolvedValue(session);
    const out = await read();
    expect(out.json.year).toBeNull();
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_contexto_legados', expect.anything());
  });

  it('switched off or not tied: 404 and the function is not asked', async () => {
    h.isDisenoOnForCaller.mockResolvedValue(false);
    const out = await read();
    expect(out).toEqual({ status: 404, json: { error: 'No encontrado' } });
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('legadosByCourse', () => {
  it('keeps only the course id, the flag and the names', () => {
    const map = legadosByCourse([
      { course_year_id: C5A, legado_cargado: true, entregado_a: ['Marta Ríos', 7, null], course_name: 'x' },
      { course_year_id: 3, legado_cargado: true },
      null,
    ]);
    expect(map).not.toBeNull();
    expect([...map!.entries()]).toEqual([[C5A, { cargado: true, entregadoA: ['Marta Ríos'] }]]);
  });

  it('anything but a list is null', () => {
    expect(legadosByCourse(null)).toBeNull();
    expect(legadosByCourse({ course_year_id: C5A })).toBeNull();
    expect(legadosByCourse('x')).toBeNull();
  });
});
