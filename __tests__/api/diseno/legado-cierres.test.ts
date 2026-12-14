// @vitest-environment node
/**
 * Diseño 2027, release 4: GET /api/diseno/cursos/[id]/cierres (R4 contract sections 4 and 5; PRD 8.5 last point;
 * scenario S17's server half: a closed promesa of 2027 appears in the legado of the 5° A when the 2028 diseño is
 * prepared). The database function is not called: a fake session answers as the contract says
 * `diseno_legado_cierres` answers. Invented people of SCENARIOS.md only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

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

import handler from '../../../pages/api/diseno/cursos/[id]/cierres';
import { CIERRES_FAILED_SENTENCE } from '../../../lib/diseno/legado/sentences';

const NOT_FOUND = { error: 'No encontrado' };
const MARTA = '11111111-1111-4111-8111-111111111111';
const D_2028 = 'aaaaaaaa-0000-4000-8000-000000002028';
const D_2027 = 'aaaaaaaa-0000-4000-8000-000000002027';

/** A closing of 2027 with the contract's keys, plus keys the contract does not name (which must never leave). */
function cumplida(extra: Record<string, unknown> = {}) {
  return {
    state: 'cumplida',
    via_name: 'Vía de la convivencia',
    proceso_name: 'Acompañamiento',
    practica_name: 'Asambleas de curso',
    realizador_name: 'Marta Ríos',
    nivel_partida: 1,
    nivel_prometido: 3,
    nivel_alcanzado: 3,
    evidence_links: [{ url: 'https://ejemplo.cl/acta', label: 'Acta' }],
    material_legado: [{ url: 'https://ejemplo.cl/guia', label: 'Guía de asambleas' }],
    que_funciono: 'Las asambleas semanales.',
    que_no_funciono: 'El horario del viernes.',
    que_recomiendo: 'Empezar en marzo.',
    revoke_reason: null,
    closed_at: '2027-11-30T15:00:00Z',
    ...extra,
  };
}

const ANSWER_2027 = {
  diseno_id: D_2027,
  year: 2027,
  cierres: [
    cumplida({ registro: { nivel: 2 }, score: 87, answer_text: 'secreto', nivel_registro: 2 }),
    {
      state: 'revocada',
      via_name: null,
      proceso_name: null,
      practica_name: 'Tutorías entre pares',
      realizador_name: 'Marta Ríos',
      nivel_partida: 0,
      nivel_prometido: 2,
      nivel_alcanzado: null,
      evidence_links: null,
      material_legado: null,
      que_funciono: null,
      que_no_funciono: null,
      que_recomiendo: null,
      revoke_reason: 'Cambió la persona a cargo del curso',
      closed_at: '2027-06-10T12:00:00Z',
    },
  ],
};

let rpc: ReturnType<typeof vi.fn>;

function signIn(answer: { data: unknown; error: unknown } | 'throw' | null) {
  rpc = vi.fn(async () => {
    if (answer === 'throw') throw new Error('network');
    return answer ?? { data: null, error: null };
  });
  mocks.requireVerifiedCaller.mockResolvedValue({ user: { id: MARTA }, status: null, body: null });
  mocks.createApiSupabaseClient.mockResolvedValue({ rpc, from: vi.fn(() => { throw new Error('no table reads'); }) });
}

async function run(id: unknown, method = 'GET') {
  const { req, res } = createMocks({ method: method as any, query: { id } as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('this route uses no service client');
  });
});

describe('GET /api/diseno/cursos/[id]/cierres', () => {
  it('S17: a legado reader of the 2028 diseño reads how the 2027 promesas closed, by the diseño id, with no-store', async () => {
    signIn({ data: ANSWER_2027, error: null });
    const out = await run(D_2028.toUpperCase());
    expect(out.status).toBe(200);
    expect(out.headers['cache-control']).toBe('private, no-store');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('diseno_legado_cierres', { p_diseno_id: D_2028 });
    expect(out.body.diseno_id).toBe(D_2027);
    expect(out.body.year).toBe(2027);
    expect(out.body.cierres).toHaveLength(2);
    expect(out.body.cierres[0]).toEqual(cumplida());
    expect(out.body.cierres[1].revoke_reason).toBe('Cambió la persona a cargo del curso');
    expect(out.body.cierres[1].evidence_links).toEqual([]);
  });

  it('keeps only the contract keys: no registro, score, answer or other level leaves the server', async () => {
    signIn({ data: { ...ANSWER_2027, registros: [{ nivel: 2 }], extra: 'x' }, error: null });
    const out = await run(D_2028);
    expect(Object.keys(out.body).sort()).toEqual(['cierres', 'diseno_id', 'year']);
    const text = JSON.stringify(out.body);
    for (const word of ['registro', 'score', 'answer_text', 'secreto', 'nivel_registro', 'extra']) {
      expect(text).not.toContain(word);
    }
  });

  it('404 when the function answers null (not a legado reader, school off, no earlier year, absent)', async () => {
    signIn({ data: null, error: null });
    expect(await run(D_2028)).toMatchObject({ status: 404, body: NOT_FOUND });
  });

  it('404 for a P0002 refusal, alike', async () => {
    signIn({ data: null, error: { code: 'P0002', message: 'not_found' } });
    expect(await run(D_2028)).toMatchObject({ status: 404, body: NOT_FOUND });
  });

  it('404 for a malformed id or a person not signed in, and the database is not called', async () => {
    signIn({ data: ANSWER_2027, error: null });
    expect(await run('not-a-uuid')).toMatchObject({ status: 404, body: NOT_FOUND });
    mocks.requireVerifiedCaller.mockResolvedValue({ user: null, status: 401, body: { error: 'No autorizado' } });
    expect(await run(D_2028)).toMatchObject({ status: 404, body: NOT_FOUND });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('405 for another method, with Allow', async () => {
    signIn({ data: ANSWER_2027, error: null });
    const out = await run(D_2028, 'POST');
    expect(out.status).toBe(405);
    expect(out.headers.allow).toBe('GET');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('500 with a sentence for another error, a throw or an answer of another form; never the database text', async () => {
    signIn({ data: null, error: { code: 'XX000', message: 'boom inside' } });
    expect(await run(D_2028)).toEqual(expect.objectContaining({ status: 500, body: { error: CIERRES_FAILED_SENTENCE } }));
    signIn('throw');
    expect((await run(D_2028)).status).toBe(500);
    signIn({ data: { diseno_id: 'nope', year: 2027, cierres: [] }, error: null });
    expect((await run(D_2028)).status).toBe(500);
  });
});
