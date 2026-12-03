// @vitest-environment node
/**
 * GENERA's two campaign adapters (release 3), with a recording fake in place of the network and a database
 * stand-in for the outbound policy. Invented people and an invented key; nothing reaches Resend.
 *
 *   sendCampaignGroup: ONE raw POST to Resend's batch address with the group's Idempotency-Key, from the brand
 *     file's campaign sender (S10); every answer mapped (accepted, refused, conflict, try later, not configured);
 *     with E2E_MAIL_OUTBOX it records and never calls the network.
 *   generaRefusedAddresses (S4): an account tied to a QA school is refused, an address without an account is
 *     allowed, a failed lookup refuses every address it could not judge.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { campaignSenderReady, generaRefusedAddresses, RESEND_BATCH_URL, sendCampaignGroup } from '../../lib/correos-host/host';
import { generaBrand } from '../../lib/correos-host/brand';
import type { CampaignMessage } from '../../lib/correos';

const BRAND = generaBrand('https://genera.example.test');
const KEY = 'correos-0123456789abcdef0123456789abcdef';

const message = (n: number): CampaignMessage => ({
  to: `persona.${n}@example.test`,
  subject: 'Asunto inventado',
  html: `<p>Hola <a href="https://genera.example.test/api/boletin/baja?t=x&amp;s=${n}">baja</a></p>`,
  text: 'Hola',
  headers: { 'List-Unsubscribe': `<https://genera.example.test/api/boletin/baja?t=x&s=${n}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  tags: [{ name: 'correos', value: 'campana' }],
});

function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer();
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

let outboxDir: string | null = null;

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa_no_real');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('VERCEL_ENV', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (outboxDir) rmSync(outboxDir, { recursive: true, force: true });
  outboxDir = null;
});

describe('sendCampaignGroup (S10, S11)', () => {
  it('one POST to the batch address with the key, the brand file\'s campaign sender, both headers and the tags', async () => {
    const { calls, fetchImpl } = fakeFetch(() => json({ data: [{ id: 're_1' }, { id: 're_2' }] }));
    const result = await sendCampaignGroup(BRAND, [message(1), message(2)], KEY, { batchFetch: fetchImpl });
    expect(result).toEqual({ status: 'accepted', ids: ['re_1', 're_2'] });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(RESEND_BATCH_URL);
    expect(calls[0].init.method).toBe('POST');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe(KEY);
    expect(headers.Authorization).toBe('Bearer re_sintetica_falsa_no_real');
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({
      from: 'Fundación Nueva Educación <novedades@boletin.nuevaeducacion.org>',
      to: 'persona.1@example.test',
      subject: 'Asunto inventado',
      headers: message(1).headers,
      tags: [{ name: 'correos', value: 'campana' }],
    });
    expect(body[0].html).toBe(message(1).html);
  });

  it('the same messages and key give byte-for-byte the same request body', async () => {
    const { calls, fetchImpl } = fakeFetch(() => json({ data: [{ id: 'a' }] }));
    await sendCampaignGroup(BRAND, [message(1)], KEY, { batchFetch: fetchImpl });
    await sendCampaignGroup(BRAND, [message(1)], KEY, { batchFetch: fetchImpl });
    expect(calls[0].init.body).toBe(calls[1].init.body);
  });

  it.each([
    ['409', () => json({ name: 'invalid_idempotent_request' }, 409), { status: 'conflict' }],
    ['429 with Retry-After', () => json({ name: 'rate_limit_exceeded' }, 429, { 'retry-after': '2' }), { status: 'try_later', retryAfterSeconds: 2 }],
    ['429 without Retry-After', () => json({}, 429), { status: 'try_later' }],
    ['500', () => json({}, 500), { status: 'try_later' }],
    ['401 (key not accepted: nothing went out, the group is kept)', () => json({ name: 'missing_api_key' }, 401), { status: 'try_later' }],
    ['403 (domain not verified: the group is kept)', () => json({ name: 'invalid_from_address' }, 403), { status: 'try_later' }],
    ['422 (definitely refused, the short name only)', () => json({ name: 'validation_error', message: 'persona.1@example.test is invalid' }, 422), { status: 'refused', code: 'validation_error' }],
    ['200 without ids (the engine notes unknown)', () => new Response('not json', { status: 200 }), { status: 'accepted', ids: [] }],
  ])('%s', async (_name, answer, expected) => {
    const { fetchImpl } = fakeFetch(answer as () => Response);
    const result = await sendCampaignGroup(BRAND, [message(1)], KEY, { batchFetch: fetchImpl });
    expect(result).toEqual(expected);
    expect(JSON.stringify(result)).not.toContain('@');
  });

  it('a transport error is "try later"', async () => {
    const fetchImpl = (async () => {
      throw new Error('socket hang up for persona.1@example.test');
    }) as unknown as typeof fetch;
    expect(await sendCampaignGroup(BRAND, [message(1)], KEY, { batchFetch: fetchImpl })).toEqual({ status: 'try_later' });
  });

  it('no key and no outbox: not configured, and the network is never called', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const { calls, fetchImpl } = fakeFetch(() => json({}));
    expect(campaignSenderReady(BRAND)).toBe(false);
    expect(await sendCampaignGroup(BRAND, [message(1)], KEY, { batchFetch: fetchImpl })).toEqual({ status: 'not_configured' });
    expect(calls).toEqual([]);
  });

  it('an invalid campaign sender: not configured', async () => {
    const broken = { ...BRAND, sender: { name: 'X', address: 'no es una dirección' } };
    expect(campaignSenderReady(broken)).toBe(false);
    expect(await sendCampaignGroup(broken, [message(1)], KEY, { batchFetch: fakeFetch(() => json({})).fetchImpl })).toEqual({ status: 'not_configured' });
  });

  it('with E2E_MAIL_OUTBOX: every message recorded with headers, tags and key; invented ids; the network never called', async () => {
    outboxDir = mkdtempSync(path.join(tmpdir(), 'correos-outbox-'));
    const file = path.join(outboxDir, 'outbox.jsonl');
    vi.stubEnv('E2E_MAIL_OUTBOX', file);
    vi.stubEnv('RESEND_API_KEY', '');
    const { calls, fetchImpl } = fakeFetch(() => json({}));
    expect(campaignSenderReady(BRAND)).toBe(true);
    const result = await sendCampaignGroup(BRAND, [message(1), message(2)], KEY, { batchFetch: fetchImpl });
    expect(result).toEqual({ status: 'accepted', ids: [`outbox-${KEY}-0`, `outbox-${KEY}-1`] });
    expect(calls).toEqual([]);
    const recorded = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(recorded).toHaveLength(2);
    expect(recorded[0]).toMatchObject({ to: 'persona.1@example.test', headers: message(1).headers, tags: message(1).tags, idempotencyKey: KEY });
    expect(recorded[0].links).toEqual(['https://genera.example.test/api/boletin/baja?t=x&s=1']);
  });
});

/** A database stand-in for the outbound policy: accounts by address, each user's schools, each school's kind. */
function policyDb(
  options: { accounts?: { id: string; email: string; school?: number }[]; schools?: any[]; failIn?: boolean; failIlike?: string[]; throwFor?: string[]; slow?: boolean } = {}
) {
  const { accounts = [], schools = [], failIn = false, failIlike = [], throwFor = [], slow = false } = options;
  const asked: string[] = [];
  /** Account checks running at the same moment (each takes a few milliseconds when `slow`), and the most seen. */
  const load = { now: 0, most: 0 };
  const client = {
    from(table: string) {
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async (_column: string, values: string[]) => {
              asked.push('in');
              return failIn ? { data: null, error: { message: 'down' } } : { data: accounts.filter((a) => values.includes(a.email)).map(({ id, email }) => ({ id, email })), error: null };
            },
            ilike: (_column: string, pattern: string) => ({
              limit: async () => {
                asked.push(`ilike:${pattern}`);
                if (failIlike.includes(pattern)) return { data: null, error: { message: 'down' } };
                const plain = pattern.replace(/\\(.)/g, '$1').toLowerCase();
                return { data: accounts.filter((a) => a.email.toLowerCase() === plain).map(({ id, email }) => ({ id, email })), error: null };
              },
            }),
            eq: (_column: string, id: string) => ({
              maybeSingle: async () => {
                load.now += 1;
                load.most = Math.max(load.most, load.now);
                try {
                  if (slow) await new Promise((resolve) => setTimeout(resolve, 3));
                  if (throwFor.includes(id)) throw new Error('connection lost');
                  return { data: { school_id: accounts.find((a) => a.id === id)?.school ?? null }, error: null };
                } finally {
                  load.now -= 1;
                }
              },
            }),
          }),
        };
      }
      if (table === 'user_roles') {
        const chain: any = { select: () => chain, eq: () => chain, not: async () => ({ data: [], error: null }) };
        return chain;
      }
      if (table === 'schools') {
        return { select: () => ({ eq: (_c: string, id: number) => ({ maybeSingle: async () => ({ data: schools.find((s) => s.id === id) ?? null, error: null }) }) }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { client: client as any, asked, load };
}

describe('generaRefusedAddresses (S4)', () => {
  const QA = { id: 257, tenant_kind: 'qa', internal_zoom_testing_enabled: false };
  const CLIENT = { id: 12, tenant_kind: 'client', internal_zoom_testing_enabled: false };

  it('an address of an account tied to a QA school is refused; an account of a client school and an address without account are allowed', async () => {
    const { client } = policyDb({
      accounts: [
        { id: 'u-qa', email: 'docente.qa@example.test', school: 257 },
        { id: 'u-cl', email: 'docente.cliente@example.test', school: 12 },
      ],
      schools: [QA, CLIENT],
    });
    const refused = await generaRefusedAddresses(client, ['docente.qa@example.test', 'docente.cliente@example.test', 'publico@correos-prueba.invalid']);
    expect(refused).toEqual(['docente.qa@example.test']);
  });

  it('the account is found in any letter case', async () => {
    const { client } = policyDb({ accounts: [{ id: 'u-qa', email: 'Docente.QA@Example.test', school: 257 }], schools: [QA] });
    expect(await generaRefusedAddresses(client, ['docente.qa@example.test'])).toEqual(['docente.qa@example.test']);
  });

  it('a failed account lookup refuses every address', async () => {
    const { client } = policyDb({ failIn: true });
    const addresses = ['a@example.test', 'b@example.test'];
    expect(await generaRefusedAddresses(client, addresses)).toEqual(addresses);
  });

  it('a failed lookup for one address refuses that address only', async () => {
    const { client } = policyDb({ failIlike: ['b@example.test'] });
    expect(await generaRefusedAddresses(client, ['a@example.test', 'b@example.test'])).toEqual(['b@example.test']);
  });

  it('an account whose school cannot be judged is refused', async () => {
    const { client } = policyDb({ accounts: [{ id: 'u-x', email: 'x@example.test', school: 99 }], schools: [] });
    expect(await generaRefusedAddresses(client, ['x@example.test'])).toEqual(['x@example.test']);
  });

  it('a group of 100 accounts is judged at most 10 at a time, with the same answer: a refusal or a check that throws skips that person', async () => {
    const accounts = Array.from({ length: 100 }, (_, n) => ({ id: `u-${n}`, email: `docente.${n}@example.test`, school: n % 7 === 0 ? 257 : 12 }));
    const { client, load } = policyDb({ accounts, schools: [QA, CLIENT], throwFor: ['u-5', 'u-50'], slow: true });
    const refused = await generaRefusedAddresses(client, accounts.map((a) => a.email));
    const expected = accounts.filter((a, n) => n % 7 === 0 || n === 5 || n === 50).map((a) => a.email);
    expect(refused).toEqual(expected);
    expect(load.most).toBeGreaterThan(1);
    expect(load.most).toBeLessThanOrEqual(10);
  });

  it('wildcards in an address are matched literally', async () => {
    const { client, asked } = policyDb();
    await generaRefusedAddresses(client, ['a_b%c@example.test']);
    expect(asked).toContain('ilike:a\\_b\\%c@example.test');
  });
});
