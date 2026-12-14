// @vitest-environment node
/**
 * Diseño 2027, release 4: POST /api/diseno/promesas/[id]/reconocimientos (R4 contract sections 4 and 5; PRD 8.4).
 * The database function is not called: a fake session answers as the contract says `diseno_reconocimiento_add`
 * answers (a uuid; 55000 not_closed; P0002 for absent, not yours, switched off, not allowed; 22023 for a bad
 * text). Invented people of SCENARIOS.md only: Lucía Mena (contraparte) recognises Marta Ríos's closed promesa.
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

import handler from '../../../pages/api/diseno/promesas/[id]/reconocimientos';
import { RECONOCIMIENTO_BODY_SENTENCE, RECONOCIMIENTO_SENTENCES } from '../../../lib/diseno/reconocimientos/add';

const NOT_FOUND = { error: 'No encontrado' };
const LUCIA = '22222222-2222-4222-8222-222222222222';
const PROMESA = 'bbbbbbbb-0000-4000-8000-000000000001';
const HITO = 'cccccccc-0000-4000-8000-000000000001';
const RECO = 'dddddddd-0000-4000-8000-000000000001';

let rpc: ReturnType<typeof vi.fn>;

function signIn(answer: { data: unknown; error: unknown } | 'throw' = { data: RECO, error: null }) {
  rpc = vi.fn(async () => {
    if (answer === 'throw') throw new Error('network');
    return answer;
  });
  mocks.requireVerifiedCaller.mockResolvedValue({ user: { id: LUCIA }, status: null, body: null });
  mocks.createApiSupabaseClient.mockResolvedValue({ rpc, from: vi.fn(() => { throw new Error('no table writes'); }) });
}

async function post(id: unknown, body: unknown, method = 'POST') {
  const { req, res } = createMocks({ method: method as any, query: { id } as any, body: body as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), headers: res._getHeaders() };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('this route uses no service client');
  });
});

describe('POST /api/diseno/promesas/[id]/reconocimientos', () => {
  it('the contraparte recognises the closed promesa: 200 {reconocimiento_id}, trimmed text, hito null, no-store', async () => {
    signIn();
    const out = await post(PROMESA.toUpperCase(), { texto: '  Gracias por el trabajo del año.  ', hitoKey: null });
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ reconocimiento_id: RECO });
    expect(out.headers['cache-control']).toBe('private, no-store');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('diseno_reconocimiento_add', {
      p_promesa_id: PROMESA,
      p_hito_key: null,
      p_texto: 'Gracias por el trabajo del año.',
    });
  });

  it('an absent hitoKey is the promesa itself; a hito key is sent in lower case', async () => {
    signIn();
    expect((await post(PROMESA, { texto: 'Bien' })).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('diseno_reconocimiento_add', { p_promesa_id: PROMESA, p_hito_key: null, p_texto: 'Bien' });
    expect((await post(PROMESA, { texto: 'Bien', hitoKey: HITO.toUpperCase() })).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('diseno_reconocimiento_add', { p_promesa_id: PROMESA, p_hito_key: HITO, p_texto: 'Bien' });
  });

  it('280 characters (by code point) pass; 281 or an empty text after trimming are 400 with a code', async () => {
    signIn();
    expect((await post(PROMESA, { texto: '🌱'.repeat(280), hitoKey: null })).status).toBe(200);
    expect(await post(PROMESA, { texto: 'a'.repeat(281), hitoKey: null })).toMatchObject({
      status: 400,
      body: { error: RECONOCIMIENTO_SENTENCES.text_too_long, code: 'text_too_long' },
    });
    expect(await post(PROMESA, { texto: '   ', hitoKey: null })).toMatchObject({
      status: 400,
      body: { error: RECONOCIMIENTO_SENTENCES.texto_required, code: 'texto_required' },
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('400 for a body of another form: unknown keys, a bad hito key, a text that is not a string, no object', async () => {
    signIn();
    for (const body of [
      { texto: 'Bien', hitoKey: null, nivel: 3 },
      { texto: 'Bien', hitoKey: 'no-uuid' },
      { texto: 'Bien', hitoKey: 5 },
      { texto: 7 },
      {},
      ['Bien'],
      'Bien',
    ]) {
      expect(await post(PROMESA, body)).toMatchObject({ status: 400, body: { error: RECONOCIMIENTO_BODY_SENTENCE } });
    }
    const nul = await post(PROMESA, { texto: 'Bien\u0000hecho' });
    expect(nul.status).toBe(400);
    expect(nul.body).toEqual({ error: RECONOCIMIENTO_BODY_SENTENCE });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('409 {error, code: not_closed} when the promesa or hito is not closed', async () => {
    signIn({ data: null, error: { code: '55000', message: 'not_closed' } });
    expect(await post(PROMESA, { texto: 'Bien', hitoKey: HITO })).toMatchObject({
      status: 409,
      body: { error: RECONOCIMIENTO_SENTENCES.not_closed, code: 'not_closed' },
    });
  });

  it('404 for P0002 (absent, not yours, switched off, not allowed), alike', async () => {
    signIn({ data: null, error: { code: 'P0002', message: 'not_found' } });
    expect(await post(PROMESA, { texto: 'Bien', hitoKey: null })).toMatchObject({ status: 404, body: NOT_FOUND });
  });

  it('400 with the code for a 22023 refusal; the database text never leaves', async () => {
    signIn({ data: null, error: { code: '22023', message: 'unknown_hito' } });
    expect(await post(PROMESA, { texto: 'Bien', hitoKey: HITO })).toMatchObject({
      status: 400,
      body: { error: RECONOCIMIENTO_SENTENCES.unknown_hito, code: 'unknown_hito' },
    });
    signIn({ data: null, error: { code: '22023', message: 'something inside' } });
    const out = await post(PROMESA, { texto: 'Bien', hitoKey: HITO });
    expect(out.status).toBe(400);
    expect(JSON.stringify(out.body)).not.toContain('something inside');
  });

  it('404 for a malformed id or a person not signed in, before the body and the database', async () => {
    signIn();
    expect(await post('x', { texto: 'Bien' })).toMatchObject({ status: 404, body: NOT_FOUND });
    mocks.requireVerifiedCaller.mockResolvedValue({ user: null, status: 401, body: { error: 'No autorizado' } });
    expect(await post(PROMESA, { texto: 'Bien' })).toMatchObject({ status: 404, body: NOT_FOUND });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('405 for another method, with Allow', async () => {
    signIn();
    const out = await post(PROMESA, undefined, 'GET');
    expect(out.status).toBe(405);
    expect(out.headers.allow).toBe('POST');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('500 for another error, a throw, or an answer that is not a uuid', async () => {
    signIn({ data: null, error: { code: 'XX000', message: 'boom' } });
    expect((await post(PROMESA, { texto: 'Bien' })).status).toBe(500);
    signIn('throw');
    expect((await post(PROMESA, { texto: 'Bien' })).status).toBe(500);
    signIn({ data: { id: RECO }, error: null });
    expect((await post(PROMESA, { texto: 'Bien' })).status).toBe(500);
  });
});
