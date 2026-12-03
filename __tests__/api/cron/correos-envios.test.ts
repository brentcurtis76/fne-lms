// @vitest-environment node
/**
 * W5 and K2 for the per-minute route `/api/cron/correos-envios` (Correos release 3): only `CRON_SECRET` (or the
 * existing cron key) runs it; wrong or missing: 401, nothing read or sent. Without a Resend key and without the
 * local outbox it claims nothing. With the local outbox (the only way a message "goes out" in a test) one group
 * runs end to end through GENERA's real host. Invented people; no network.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const { mockCreateServiceRoleClient } = vi.hoisted(() => ({ mockCreateServiceRoleClient: vi.fn() }));

vi.mock('../../../lib/api-auth', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

import handler, { config } from '../../../pages/api/cron/correos-envios';

const BEARER = { authorization: 'Bearer synthetic-cron-secret' };
const CAMPAIGN = '00000001-0000-4000-8000-000000000001';
const ROWS = [
  { send_id: '00000005-0000-4000-8000-000000000001', contact_id: 'c1', address: 'persona.1@example.test', unsubscribe_token: '00000007-0000-4000-8000-000000000001' },
  { send_id: '00000005-0000-4000-8000-000000000002', contact_id: 'c2', address: 'persona.2@example.test', unsubscribe_token: '00000007-0000-4000-8000-000000000002' },
];
const KEY = 'correos-0000000000000000000000000000beef';

/** A client that answers one group, then nothing pending; records every call. */
function fakeClient() {
  const rpcs: { name: string; args: any }[] = [];
  const tables: string[] = [];
  let claims = 0;
  const rpc = vi.fn(async (name: string, args: any) => {
    rpcs.push({ name, args });
    if (name === 'email_campaign_claim') {
      claims += 1;
      return claims === 1
        ? { data: { outcome: 'group', retry: false, batch_key: KEY, campaign_id: CAMPAIGN, rows: ROWS, skipped: 0, closed_unknown: 0, daily_limit: 500, went_today: 2 }, error: null }
        : { data: { outcome: 'nothing_pending', skipped: 0, closed_unknown: 0, daily_limit: 500, went_today: 2 }, error: null };
    }
    if (name === 'email_campaign_note') return { data: { ok: true, outcome: args.p_outcome, changed: (args.p_rows ?? []).length }, error: null };
    return { data: null, error: { message: 'unexpected' } };
  });
  const from = vi.fn((table: string) => {
    tables.push(table);
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: () => chain,
      in: async () => ({ data: [], error: null }),
      ilike: () => ({ limit: async () => ({ data: [], error: null }) }),
      maybeSingle: async () => ({
        data: { id: CAMPAIGN, subject: 'Asunto inventado', preheader: 'Línea', content: { blocks: [{ kind: 'text', body: 'Hola' }] } },
        error: null,
      }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return chain;
  });
  return { client: { rpc, from }, rpcs, tables };
}

async function invoke(method = 'GET', headers: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: method as any, headers });
  await handler(req as never, res as never);
  return res;
}

let outboxDir: string | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CRON_SECRET', 'synthetic-cron-secret');
  vi.stubEnv('CRON_API_KEY', 'synthetic-cron-api-key');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.example.test');
  vi.stubEnv('RESEND_API_KEY', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('VERCEL_ENV', '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (outboxDir) rmSync(outboxDir, { recursive: true, force: true });
  outboxDir = null;
});

describe('/api/cron/correos-envios', () => {
  it.each([
    ['no credentials', {}],
    ['a wrong bearer secret', { authorization: 'Bearer wrong' }],
    ['a wrong cron key', { 'x-cron-key': 'wrong' }],
  ])('W5: answers 401 to %s and runs nothing', async (_name, headers) => {
    const res = await invoke('GET', headers as Record<string, string>);
    expect(res._getStatusCode()).toBe(401);
    expect(res._getJSONData()).toEqual({ error: 'No autorizado' });
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('W5: without CRON_SECRET set, even an empty bearer is refused', async () => {
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('CRON_API_KEY', '');
    const res = await invoke('GET', { authorization: 'Bearer ' });
    expect(res._getStatusCode()).toBe(401);
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('answers 405 to a method cron callers do not use', async () => {
    const res = await invoke('PUT', BEARER);
    expect(res._getStatusCode()).toBe(405);
    expect(res.getHeader('Allow')).toBe('GET, POST');
    expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
  });

  it('is scheduled every minute in vercel.json, once, with a 60-second limit', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
    expect(vercel.crons.filter((cron: { path: string }) => cron.path === '/api/cron/correos-envios')).toEqual([{ path: '/api/cron/correos-envios', schedule: '* * * * *' }]);
    expect(config).toEqual({ maxDuration: 60 });
  });

  it('K2: no Resend key and no outbox: 200, not configured, nothing read, claimed or sent', async () => {
    const db = fakeClient();
    mockCreateServiceRoleClient.mockReturnValue(db.client);
    const res = await invoke('POST', BEARER);
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toMatchObject({ ok: true, configured: false, ended: 'not_configured', groups: 0, calls: 0 });
    // Release 4: the only call is the A/B decision (taken in the database; it sends nothing).
    expect(db.rpcs.map((r) => r.name)).toEqual(['email_campaign_abtest_decide']);
    expect(db.tables).toEqual([]);
  });

  it('with the local outbox: one group through GENERA\'s host, recorded with both headers, the tag and the key; the answer holds counts only', async () => {
    outboxDir = mkdtempSync(path.join(tmpdir(), 'correos-cron-'));
    const file = path.join(outboxDir, 'outbox.jsonl');
    vi.stubEnv('E2E_MAIL_OUTBOX', file);
    const db = fakeClient();
    mockCreateServiceRoleClient.mockReturnValue(db.client);

    const res = await invoke('GET', BEARER);
    expect(res._getStatusCode()).toBe(200);
    const body = res._getJSONData();
    expect(body).toMatchObject({ ok: true, configured: true, groups: 1, calls: 1, accepted: 2, ended: 'nothing_pending' });
    expect(JSON.stringify(body)).not.toMatch(/@|correos-0000|00000007-/);

    const recorded = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(recorded.map((m) => m.to)).toEqual(['persona.1@example.test', 'persona.2@example.test']);
    for (const [index, message] of recorded.entries()) {
      const row = ROWS[index];
      expect(message.headers).toEqual({
        'List-Unsubscribe': `<https://genera.example.test/api/boletin/baja?t=${row.unsubscribe_token}&s=${row.send_id}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      });
      expect(message.tags).toEqual([{ name: 'correos', value: 'campana' }, { name: 'correos_campana', value: CAMPAIGN }]);
      expect(message.idempotencyKey).toBe(KEY);
      expect(message.links).toContain(`https://genera.example.test/boletin/preferencias?t=${row.unsubscribe_token}&s=${row.send_id}`);
    }
    const accepted = db.rpcs.find((r) => r.name === 'email_campaign_note');
    expect(accepted?.args).toMatchObject({ p_batch_key: KEY, p_outcome: 'accepted' });
    expect(accepted?.args.p_rows).toEqual([
      { send_id: ROWS[0].send_id, resend_email_id: `outbox-${KEY}-0` },
      { send_id: ROWS[1].send_id, resend_email_id: `outbox-${KEY}-1` },
    ]);
    // The log line holds counts only.
    const lines = JSON.stringify((console.info as any).mock.calls);
    expect(lines).not.toMatch(/@|correos-0000|00000007-/);
  });

  it('a failure answers 500 and logs no error text', async () => {
    mockCreateServiceRoleClient.mockImplementation(() => {
      throw new Error('detalle-interno-que-no-debe-salir');
    });
    vi.stubEnv('E2E_MAIL_OUTBOX', '/tmp/no-se-usa.jsonl');
    const res = await invoke('GET', BEARER);
    expect(res._getStatusCode()).toBe(500);
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain('detalle-interno');
  });
});
