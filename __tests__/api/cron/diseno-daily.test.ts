// @vitest-environment node
/**
 * Diseño 2027, release 1: the hourly job (pages/api/cron/diseno-daily.ts). The cron secret is required; then
 * diseno_sweep(200) until 0, the dispatcher, and one diseno_job_log row. Fakes only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const mocks = vi.hoisted(() => ({
  createServiceRoleClient: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({ createServiceRoleClient: mocks.createServiceRoleClient }));
vi.mock('../../../lib/diseno/notices/dispatch', () => ({
  dispatchDisenoNotices: mocks.dispatch,
  newDispatchOwner: (origin: string) => `prueba:${origin}`,
}));

import handler, { config } from '../../../pages/api/cron/diseno-daily';

const SECRET = 'secreto-de-prueba-inventado';
const ENV = { CRON_SECRET: process.env.CRON_SECRET, CRON_API_KEY: process.env.CRON_API_KEY };

function client(sweeps: Array<number | { error: unknown }>, discard: Array<{ id: string; object_name: string }> = []) {
  const queue = [...sweeps];
  const bucket = {
    list: vi.fn(async () => ({ data: [], error: null })),
    remove: vi.fn(async (names: string[]) => ({ data: names.map((name) => ({ name })), error: null })),
  };
  return {
    rpc: vi.fn(async (fn: string) => {
      if (fn === 'diseno_sweep') {
        const next = queue.shift() ?? 0;
        return typeof next === 'number' ? { data: next, error: null } : { data: null, error: next.error };
      }
      if (fn === 'diseno_job_log') return { data: null, error: null };
      if (fn === 'diseno_uploads_to_discard') return { data: discard, error: null };
      if (fn === 'diseno_upload_discarded') return { data: true, error: null };
      return { data: null, error: { code: 'PGRST202' } };
    }),
    bucket,
    storage: { from: vi.fn(() => bucket) },
  };
}

async function call(method: string, headers: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: method as any, headers });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = SECRET;
  delete process.env.CRON_API_KEY;
  mocks.dispatch.mockResolvedValue({ claimed: 2, processed: 2, bellsCreated: 2, emailsSent: 2, errors: 0 });
});

afterEach(() => {
  for (const [key, value] of Object.entries(ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('GET /api/cron/diseno-daily', () => {
  it('declares a 60-second limit, below the ledger\'s 300-second lease', () => {
    expect(config).toEqual({ maxDuration: 60 });
  });

  it.each([
    ['no header', {}],
    ['a wrong secret', { authorization: 'Bearer otro-secreto' }],
    ['the bare secret without Bearer', { authorization: SECRET }],
  ])('needs its secret: %s is 401 and nothing is read or written', async (_label, headers) => {
    const answer = await call('GET', headers as Record<string, string>);
    expect(answer.status).toBe(401);
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('with no secret configured, even a matching-looking request is 401', async () => {
    delete process.env.CRON_SECRET;
    expect((await call('GET', { authorization: 'Bearer undefined' })).status).toBe(401);
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('answers 405 to another method', async () => {
    expect((await call('PUT', { authorization: `Bearer ${SECRET}` })).status).toBe(405);
  });

  it('sweeps with 200 until 0, dispatches once, and logs one hourly row', async () => {
    const db = client([3, 1, 0]);
    mocks.createServiceRoleClient.mockReturnValue(db);
    const answer = await call('GET', { authorization: `Bearer ${SECRET}` });
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ ok: true, outcome: 'ok', swept: 4, sweepCalls: 3, claimed: 2, emailsSent: 2 });

    const sweeps = db.rpc.mock.calls.filter(([fn]) => fn === 'diseno_sweep');
    expect(sweeps).toHaveLength(3);
    for (const [, args] of sweeps) expect(args).toEqual({ p_limit: 200 });

    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    const [dispatchClient, options] = mocks.dispatch.mock.calls[0];
    expect(dispatchClient).toBe(db);
    expect(options.owner).toBe('prueba:hourly');
    expect(options.budgetMs).toBeGreaterThan(0);
    expect(options.budgetMs).toBeLessThanOrEqual(50_000);

    const logs = db.rpc.mock.calls.filter(([fn]) => fn === 'diseno_job_log');
    expect(logs).toHaveLength(1);
    expect(logs[0][1]).toMatchObject({ p_job: 'hourly', p_outcome: 'ok' });
    expect(typeof logs[0][1].p_started_at).toBe('string');
    expect(logs[0][1].p_counts).toMatchObject({ swept: 4, claimed: 2 });
  });

  it('release 2: the discard step runs between the dispatch and the log, and its counts are logged', async () => {
    const upload = '0b000000-0000-4000-8000-000000000001';
    const db = client([0], [{ id: upload, object_name: `501/${upload}.pdf` }]);
    mocks.dispatch.mockImplementation(async () => {
      db.rpc.mock.calls.push(['(dispatch)', {}]);
      return { claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 };
    });
    mocks.createServiceRoleClient.mockReturnValue(db);
    const answer = await call('GET', { authorization: `Bearer ${SECRET}` });
    expect(answer.body).toMatchObject({ outcome: 'ok', discardClaimed: 1, discarded: 1, piecesRemoved: 0 });
    const order = db.rpc.mock.calls.map(([fn]) => fn);
    expect(order.indexOf('(dispatch)')).toBeLessThan(order.indexOf('diseno_uploads_to_discard'));
    expect(order.indexOf('diseno_upload_discarded')).toBeLessThan(order.indexOf('diseno_job_log'));
    expect(db.rpc).toHaveBeenCalledWith('diseno_uploads_to_discard', { p_limit: 50 });
    expect(db.bucket.remove).toHaveBeenCalledWith([`501/${upload}.pdf`]);
    const log = db.rpc.mock.calls.find(([fn]) => fn === 'diseno_job_log');
    expect(log?.[1].p_counts).toMatchObject({ discardClaimed: 1, discarded: 1, piecesRemoved: 0 });
    // The dispatcher leaves time for the discard step.
    expect(mocks.dispatch.mock.calls[0][1].budgetMs).toBeLessThanOrEqual(42_000);
  });

  it('a failed sweep still dispatches and logs the run as failed', async () => {
    const db = client([{ error: { code: '57014' } }]);
    mocks.createServiceRoleClient.mockReturnValue(db);
    const answer = await call('POST', { authorization: `Bearer ${SECRET}` });
    expect(answer.body).toMatchObject({ ok: false, outcome: 'failed' });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    const log = db.rpc.mock.calls.find(([fn]) => fn === 'diseno_job_log');
    expect(log?.[1]).toMatchObject({ p_outcome: 'failed' });
  });

  it('dispatch errors make the run partial', async () => {
    mocks.dispatch.mockResolvedValue({ claimed: 1, processed: 1, bellsCreated: 0, emailsSent: 0, errors: 1 });
    const db = client([0]);
    mocks.createServiceRoleClient.mockReturnValue(db);
    const answer = await call('GET', { authorization: `Bearer ${SECRET}` });
    expect(answer.body).toMatchObject({ outcome: 'partial' });
  });

  it('accepts the x-cron-key header when CRON_API_KEY is set', async () => {
    process.env.CRON_API_KEY = 'clave-inventada';
    mocks.createServiceRoleClient.mockReturnValue(client([0]));
    expect((await call('GET', { 'x-cron-key': 'clave-inventada' })).status).toBe(200);
  });
});
