// @vitest-environment node
/**
 * Release 5 (send-back 1): the kit's SAMPLE host (`kit/correos/host-sample/host.ts`) fails closed when the test
 * outbox is asked for in production: nothing is sent, the answer is «not configured», and the mail service (here a
 * recording fake `fetch`) is never called.
 *
 * The sample host is written for its place in a built kit (`lib/correos-host/`), so its two value imports of the
 * core (`../correos/limits`, `../correos/engine`) do not resolve inside this repository; they are mapped to
 * GENERA's own `lib/correos/` modules here (the kit copies exactly those files). Nothing touches the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { campaignSenderReady, sendCampaignGroup, sendToVisitor } from '../../kit/correos/host-sample/host';
import { sampleBrand } from '../../kit/correos/host-sample/brand';

vi.mock('../correos/limits', async () => await import('../../lib/correos/limits'));
vi.mock('../correos/engine', async () => await import('../../lib/correos/engine'));

const NAMES = ['E2E_MAIL_OUTBOX', 'NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'RESEND_API_KEY'] as const;
const env = process.env as Record<string, string | undefined>;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const name of NAMES) saved[name] = env[name];
  for (const name of NAMES) delete env[name];
  env.NODE_ENV = 'test';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete env[name];
    else env[name] = saved[name];
  }
  vi.restoreAllMocks();
});

const brand = sampleBrand('http://localhost:3000');
const visitorMessage = { to: 'persona@example.org', subject: 'Confirma', html: '<p>Hola</p>', text: 'Hola' };
const campaignMessages = [
  {
    to: 'persona@example.org',
    subject: 'Boletín',
    html: '<p>Hola</p>',
    text: 'Hola',
    headers: { 'List-Unsubscribe': '<https://example.org/baja>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    tags: [{ name: 'correos_send', value: 'x1' }],
  },
];

function recordingFetch() {
  return vi.fn(async () => new Response(JSON.stringify({ id: 'r1', data: [{ id: 'r1' }] }), { status: 200, headers: { 'content-type': 'application/json' } }));
}

describe('the sample host with a Resend key and the outbox asked for in production', () => {
  for (const signal of [{ NODE_ENV: 'production' }, { VERCEL_ENV: 'production' }, { VERCEL: '1' }] as Record<string, string>[]) {
    it(`under ${Object.keys(signal)[0]}=${Object.values(signal)[0]}: nothing is sent, the mail service is never called`, async () => {
      Object.assign(env, signal);
      env.E2E_MAIL_OUTBOX = '/tmp/correos-never-written.jsonl';
      env.RESEND_API_KEY = 're_dummy_never_used';
      const fetchImpl = recordingFetch();
      expect(await sendToVisitor(brand, visitorMessage, { fetchImpl })).toEqual({ status: 'not_configured' });
      expect(await sendCampaignGroup(brand, campaignMessages, 'clave-1', { fetchImpl })).toEqual({ status: 'not_configured' });
      expect(campaignSenderReady(brand)).toBe(false);
      expect(fetchImpl).not.toHaveBeenCalled();
    });
  }
});

describe('the control: the same fake is called when no outbox is asked for', () => {
  it('a key and no outbox: one call per message, one per group', async () => {
    env.RESEND_API_KEY = 're_dummy_never_used';
    const fetchImpl = recordingFetch();
    expect(await sendToVisitor(brand, visitorMessage, { fetchImpl })).toEqual({ status: 'sent' });
    expect((await sendCampaignGroup(brand, campaignMessages, 'clave-1', { fetchImpl })).status).toBe('accepted');
    expect(campaignSenderReady(brand)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('an empty key (what the browser tests pass) and no outbox: not configured, never called', async () => {
    env.RESEND_API_KEY = '';
    const fetchImpl = recordingFetch();
    expect(await sendToVisitor(brand, visitorMessage, { fetchImpl })).toEqual({ status: 'not_configured' });
    expect(campaignSenderReady(brand)).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
