// @vitest-environment node
/**
 * Diseño 2027, release 1: GET /api/school/diseno-2027/status?school_id=N. 200 { on: true } only when the school
 * is on and the caller is tied to it (diseno_school_is_on with the caller's session); every other case is the
 * same 404. Invented people and ids; fakes only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
}));

import handler from '../../../pages/api/school/diseno-2027/status';

const SCHOOL_A = 501; // «Colegio Los Aromos», on
const SCHOOL_B = 502; // «Escuela El Maitén», off

/** diseno_school_is_on as the database would answer for this caller. */
function sessionFor(onFor: number[]) {
  return {
    rpc: vi.fn(async (fn: string, args: { p_school_id: number }) => {
      if (fn !== 'diseno_school_is_on') return { data: null, error: { code: 'PGRST202' } };
      return { data: onFor.includes(args.p_school_id), error: null };
    }),
  };
}

async function call(method: string, query: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: method as any, query });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData?.() ?? null };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireVerifiedCaller.mockResolvedValue({ user: { id: 'persona-inventada-ana' }, status: null, body: null });
});

describe('GET /api/school/diseno-2027/status', () => {
  it('answers 200 { on: true } for a tied caller of a school that is on', async () => {
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    const answer = await call('GET', { school_id: String(SCHOOL_A) });
    expect(answer).toEqual({ status: 200, body: { on: true } });
    expect(session.rpc).toHaveBeenCalledWith('diseno_school_is_on', { p_school_id: SCHOOL_A });
  });

  it('answers 404 for a school that is off', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
    expect(await call('GET', { school_id: String(SCHOOL_B) })).toEqual({ status: 404, body: { error: 'No encontrado' } });
  });

  it('answers 404 for a caller not tied to the school (the database answers false)', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([]));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual({ status: 404, body: { error: 'No encontrado' } });
  });

  it('answers 404 to a signed-out request, asking nothing of the database', async () => {
    mocks.requireVerifiedCaller.mockResolvedValue({ user: null, status: 401, body: { error: 'No autorizado' } });
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ school_id: 'abc' }], [{ school_id: '0' }], [{ school_id: '-5' }], [{ school_id: '1.5' }]])(
    'answers 404 to a bad id %j',
    async (query) => {
      const session = sessionFor([SCHOOL_A]);
      mocks.createApiSupabaseClient.mockResolvedValue(session);
      expect(await call('GET', query as Record<string, string>)).toEqual({ status: 404, body: { error: 'No encontrado' } });
      expect(session.rpc).not.toHaveBeenCalled();
    }
  );

  it.each(['POST', 'PUT', 'DELETE'])('answers 404 to %s', async (method) => {
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call(method, { school_id: String(SCHOOL_A) })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('answers 404 when the lookup fails or throws', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue({ rpc: vi.fn(async () => ({ data: null, error: { code: '57014' } })) });
    expect((await call('GET', { school_id: String(SCHOOL_A) })).status).toBe(404);
    mocks.createApiSupabaseClient.mockRejectedValue(new Error('Failed to initialize database connection'));
    expect((await call('GET', { school_id: String(SCHOOL_A) })).status).toBe(404);
  });
});
