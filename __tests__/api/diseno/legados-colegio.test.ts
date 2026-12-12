// @vitest-environment node
/**
 * Diseño 2027, release 2: GET /api/diseno/legados/colegio/[schoolId] — «Legados» of one school (S3, S3b, S6a,
 * S19a, S11a, S20). Read only through `diseno_legados_school` with the caller's own session; the answer is the
 * function's, with its own keys. Every refusal is the same 404 body. The invented people of SCENARIOS.md.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { PEOPLE, SCHOOL_A, SCHOOL_B, type PersonKey } from './fakeWorld';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
}));

import handler from '../../../pages/api/diseno/legados/colegio/[schoolId]';
import { shapeLegadosSchool } from '../../../lib/diseno/legados';

const V1 = '11111111-0000-4000-8000-000000000001';
const V2 = '11111111-0000-4000-8000-000000000002';
const INFORME_5A = '22222222-0000-4000-8000-000000000001';
const KEY_5A = '33333333-0000-4000-8000-000000000001';
const KEY_6B = '33333333-0000-4000-8000-000000000002';
const CY_1C = '44444444-0000-4000-8000-000000000003';

/** What the function answers for school A, for an admin (earlier versions) or a consultor (none). */
function answerFor(admin: boolean) {
  return {
    school_id: SCHOOL_A,
    year: 2026,
    subjects: [
      {
        subject_kind: 'course',
        legacy_course_key: KEY_5A,
        course_year_id: null,
        area: null,
        subject_label: '5° Básico A',
        loadable: true,
        informe_id: INFORME_5A,
        state: 'entregado',
        delivered_to: ['Marta Ríos'],
        current: {
          version_id: V2,
          version_no: 2,
          title: 'Informe del 5° A · 2026',
          authors: ['Nora Vidal'],
          written_on: '2026-12-02',
          covers_whole_course: false,
          vias: ['evaluacion'],
          loaded_by_name: 'Nora Vidal',
          loaded_at: '2026-12-04T13:30:00+00:00',
        },
        earlier: admin
          ? [
              {
                version_id: V1,
                version_no: 1,
                title: 'Informe del 5° A · 2026',
                loaded_by_name: 'Sofía Bravo',
                loaded_at: '2026-12-03T13:30:00+00:00',
                withdrawn_at: null,
                withdrawn_by_name: null,
                withdraw_reason: null,
              },
            ]
          : null,
      },
      {
        subject_kind: 'course',
        legacy_course_key: KEY_6B,
        course_year_id: null,
        area: null,
        subject_label: '6° Básico B',
        loadable: true,
        informe_id: null,
        state: 'sin_legado',
        delivered_to: [],
        current: null,
        earlier: null,
      },
      {
        subject_kind: 'course',
        legacy_course_key: null,
        course_year_id: CY_1C,
        area: null,
        subject_label: '1 BASICO C',
        loadable: false,
        informe_id: null,
        state: 'sin_legado',
        delivered_to: [],
        current: null,
        earlier: null,
      },
      {
        subject_kind: 'via',
        legacy_course_key: null,
        course_year_id: null,
        area: 'liderazgo',
        subject_label: 'Liderazgo',
        loadable: true,
        informe_id: null,
        state: 'sin_legado',
        delivered_to: [],
        current: null,
        earlier: null,
      },
    ],
  };
}

/** The function as the database answers it: only an admin, or a consultor assigned to the school, of a school that is on. */
function sessionFor(who: PersonKey, options: { on?: number[]; extra?: Record<string, unknown>; error?: unknown; throws?: boolean } = {}) {
  const on = options.on ?? [SCHOOL_A];
  const person = PEOPLE[who];
  const admin = person.roles.some((r) => r.role_type === 'admin');
  return {
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (options.throws) throw new Error('sin conexión');
      if (fn !== 'diseno_legados_school') return { data: null, error: { code: 'PGRST202' } };
      if (options.error) return { data: null, error: options.error };
      const schoolId = Number(args?.p_school_id);
      const loader = admin || person.assigned.includes(schoolId);
      if (!on.includes(schoolId) || !loader || schoolId !== SCHOOL_A) return { data: null, error: null };
      return { data: { ...answerFor(admin), ...(options.extra ?? {}) }, error: null };
    }),
    from: vi.fn(() => {
      throw new Error('the route reads no table');
    }),
  };
}

let session: ReturnType<typeof sessionFor> | null;

function signIn(who: PersonKey | null, options: Parameters<typeof sessionFor>[1] = {}) {
  session = who ? sessionFor(who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: PEOPLE[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

async function get(schoolId: unknown, method = 'GET') {
  const { req, res } = createMocks({ method: method as any, query: { schoolId } as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the route uses no service client');
  });
});

describe('who gets «Legados» of a school', () => {
  it('Nora (admin): the function’s answer, earlier versions included, asked with her own session', async () => {
    signIn('nora');
    const answer = await get(String(SCHOOL_A));
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual(answerFor(true));
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_legados_school', { p_school_id: SCHOOL_A });
    expect(answer.headers['cache-control']).toBe('private, no-store');
  });

  it('Sofía (consultor assigned to school A): the current versions only, as the function answers', async () => {
    signIn('sofia');
    const answer = await get(String(SCHOOL_A));
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual(answerFor(false));
    for (const s of answer.body.subjects) expect(s.earlier).toBeNull();
  });

  it('S6a: the course that opens in 2027 is in the list as «Sin legado» and cannot be loaded', async () => {
    signIn('sofia');
    const answer = await get(String(SCHOOL_A));
    const c1 = answer.body.subjects.find((s: any) => s.course_year_id === CY_1C);
    expect(c1).toMatchObject({ state: 'sin_legado', loadable: false, current: null });
  });

  it('passes only the function’s known keys: a key it might add later is dropped', async () => {
    signIn('nora', { extra: { storage_object_name: 'x/y.pdf', upload_id: V1 } });
    const answer = await get(String(SCHOOL_A));
    expect(answer.status).toBe(200);
    expect(Object.keys(answer.body).sort()).toEqual(['school_id', 'subjects', 'year']);
    expect(JSON.stringify(answer.body)).not.toMatch(/storage|upload|\.pdf/);
  });

  const refusals: Array<[string, () => void, unknown]> = [
    ['signed out', () => signIn(null), String(SCHOOL_A)],
    ['Ana (equipo directivo, not a loader)', () => signIn('ana'), String(SCHOOL_A)],
    ['Marta (docente)', () => signIn('marta'), String(SCHOOL_A)],
    ['Hugo (docente of school B)', () => signIn('hugo'), String(SCHOOL_A)],
    ['Mario (consultor of school B only)', () => signIn('mario'), String(SCHOOL_A)],
    ['Nora, school A switched off', () => signIn('nora', { on: [] }), String(SCHOOL_A)],
    ['Nora, school B (off)', () => signIn('nora'), String(SCHOOL_B)],
    ['Nora, a school that does not exist', () => signIn('nora'), '999'],
  ];
  for (const [label, setUp, schoolId] of refusals) {
    it(`${label}: the one 404 body`, async () => {
      setUp();
      const answer = await get(schoolId);
      expect({ status: answer.status, body: answer.body }).toEqual(NOT_FOUND);
    });
  }

  it.each([['abc'], ['0'], ['-1'], ['1.5'], ['2147483648'], ['99999999999999999'], [''], [[String(SCHOOL_A), '2']]])(
    'a malformed or out-of-range id (%j): 404, nothing asked',
    async (schoolId) => {
      signIn('nora');
      const answer = await get(schoolId);
      expect({ status: answer.status, body: answer.body }).toEqual(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session!.rpc).not.toHaveBeenCalled();
    }
  );

  it.each([['POST'], ['PUT'], ['DELETE']])('%s: 404, nothing asked', async (method) => {
    signIn('nora');
    const answer = await get(String(SCHOOL_A), method);
    expect({ status: answer.status, body: answer.body }).toEqual(NOT_FOUND);
    expect(session!.rpc).not.toHaveBeenCalled();
  });

  it('a session that cannot be read: 404', async () => {
    signIn('nora');
    mocks.createApiSupabaseClient.mockRejectedValue(new Error('cookie rota'));
    expect(await get(String(SCHOOL_A))).toMatchObject(NOT_FOUND);
  });

  it('a failed read: 500 with a sentence, never the database text', async () => {
    signIn('nora', { error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    const answer = await get(String(SCHOOL_A));
    expect(answer.status).toBe(500);
    expect(answer.body).toEqual({ error: 'No se pudo cargar la lista de legados.' });
    signIn('nora', { throws: true });
    expect((await get(String(SCHOOL_A))).status).toBe(500);
  });
});

describe('shapeLegadosSchool', () => {
  it('keeps the function’s keys and types, and drops what it does not know', () => {
    const shaped = shapeLegadosSchool(
      {
        school_id: SCHOOL_A,
        year: 2026,
        extra: 1,
        subjects: [
          { ...answerFor(true).subjects[0], secret: 'x', current: { ...answerFor(true).subjects[0].current, object: 'y' } },
          { subject_kind: 'otro', subject_label: 'x' },
          'basura',
        ],
      },
      SCHOOL_A
    );
    expect(shaped).toEqual({ school_id: SCHOOL_A, year: 2026, subjects: [answerFor(true).subjects[0]] });
  });

  it('fills what is missing with safe values', () => {
    expect(shapeLegadosSchool({ subjects: [{ subject_kind: 'via', area: 'proposito', state: 'raro' }] }, SCHOOL_A)).toEqual({
      school_id: SCHOOL_A,
      year: 2026,
      subjects: [
        {
          subject_kind: 'via',
          legacy_course_key: null,
          course_year_id: null,
          area: 'proposito',
          subject_label: '-',
          loadable: false,
          informe_id: null,
          state: 'sin_legado',
          delivered_to: [],
          current: null,
          earlier: null,
        },
      ],
    });
    expect(shapeLegadosSchool(null, SCHOOL_A)).toBeNull();
    expect(shapeLegadosSchool([1], SCHOOL_A)).toBeNull();
  });
});
