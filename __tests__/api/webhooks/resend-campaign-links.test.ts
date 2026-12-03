// @vitest-environment node
/**
 * C4 at the webhook (Correos release 4): a click on the campaign's own unsubscribe or preferences link reaches
 * `email_campaign_webhook_event` as `p_detail: { link: 'unsubscribe' | 'preferences' }` (so the database does not
 * count it); any other link, or one that cannot be classified, as an ordinary click (`{}`). The link itself (it
 * holds the person's token) never reaches the database. Signed with the real svix library, as
 * `resend-campaign.test.ts` does. Invented ids, tokens and addresses only.
 */
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { Webhook } from 'svix';
import { clickedLinkKind } from '../../../lib/correos/webhook';

const { mockCreateServiceRoleClient, rpc, from } = vi.hoisted(() => ({
  mockCreateServiceRoleClient: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock('../../../lib/api-auth', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

import handler from '../../../pages/api/webhooks/resend';

const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const SITE = 'https://genera.example.test';
const TOKEN = '00000007-0000-4000-8000-0000000000aa';
const SEND = '00000005-0000-4000-8000-0000000000bb';
const TAGS = { correos: 'campana', correos_campana: '00000001-0000-4000-8000-000000000001' };

async function click(link: unknown, svixId = 'msg_sintetico_clic_1') {
  const payload = JSON.stringify({
    type: 'email.clicked',
    created_at: '2026-12-03T15:00:05.000Z',
    data: {
      email_id: 're_sintetico_clic_1',
      to: ['persona.clic@example.test'],
      tags: TAGS,
      ...(link === undefined ? {} : { click: { link, ipAddress: '203.0.113.9', userAgent: 'Inventado/1.0', timestamp: '2026-12-03T15:00:04.000Z' } }),
    },
  });
  const webhook = new Webhook(SECRET);
  const timestamp = new Date();
  const request = new PassThrough() as any;
  request.method = 'POST';
  request.headers = {
    host: 'otro-sitio.example.test',
    'svix-id': svixId,
    'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
    'svix-signature': webhook.sign(svixId, timestamp, payload),
  };
  const { res } = createMocks();
  const pending = handler(request, res as never);
  request.end(payload);
  await pending;
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', SITE);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  rpc.mockResolvedValue({ data: { ok: true, outcome: 'applied', send_id: 's', blocked: false }, error: null });
  from.mockImplementation(() => {
    throw new Error('a tagged event needs no lookup');
  });
  mockCreateServiceRoleClient.mockReturnValue({ rpc, from });
});

afterEach(() => vi.unstubAllEnvs());

const ONE_CLICK = `${SITE}/api/boletin/baja?t=${TOKEN}&s=${SEND}`;
const PREFERENCES = `${SITE}/boletin/preferencias?t=${TOKEN}&s=${SEND}`;

describe('C4 at the webhook: the kind of the clicked link, never the link', () => {
  it.each([
    ['the unsubscribe link as drawn', ONE_CLICK, 'unsubscribe'],
    ['the unsubscribe link with a trailing slash, the query in another order and tracking parameters', `${SITE}/api/boletin/baja/?s=${SEND}&utm_source=x&t=${TOKEN}`, 'unsubscribe'],
    ['the unsubscribe link without its query', `${SITE}/api/boletin/baja`, 'unsubscribe'],
    ['the unsubscribe link with the host in capitals and the default port', `HTTPS://GENERA.EXAMPLE.TEST:443/api/boletin/baja?t=${TOKEN}`, 'unsubscribe'],
    ['the preferences link as drawn', PREFERENCES, 'preferences'],
    ['the preferences link with a trailing slash and a fragment', `${SITE}/boletin/preferencias/?t=${TOKEN}&s=${SEND}#arriba`, 'preferences'],
  ])('%s: { link: %s }, counted by nobody', async (_name, link, kind) => {
    const res = await click(link);
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls).toHaveLength(1);
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe('email_campaign_webhook_event');
    expect(args).toMatchObject({ p_type: 'clicked', p_detail: { link: kind }, p_permanent: null });
    const written = JSON.stringify(rpc.mock.calls);
    for (const secret of [TOKEN, SEND, 'boletin/', '203.0.113', 'Inventado', 'example.test']) expect(written).not.toContain(secret);
  });

  it.each([
    ['another link of the campaign\'s body', `${SITE}/noticias/una-nota-inventada`],
    ['a link on another site with the same path', `https://otro-sitio.example.test/api/boletin/baja?t=${TOKEN}`],
    ['the same path over http instead of https', `http://genera.example.test/api/boletin/baja?t=${TOKEN}`],
    ['a longer path that starts like the unsubscribe path', `${SITE}/api/boletin/baja-otra?t=${TOKEN}`],
    ['the confirmation page (not a link of a campaign email)', `${SITE}/boletin/confirmar?t=${TOKEN}`],
  ])('%s: an ordinary click ({}), it counts', async (_name, link) => {
    await click(link);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_type: 'clicked', p_detail: {} });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(TOKEN);
  });

  it.each([
    ['no click object', undefined],
    ['a link that is not text', 12345],
    ['a link that is not an address', 'no es una dirección'],
    ['an empty link', ''],
    ['a link of another scheme', 'mailto:persona.clic@example.test'],
  ])('an unclassifiable link (%s): an ordinary click ({}), 200', async (_name, link) => {
    const res = await click(link);
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_type: 'clicked', p_detail: {} });
  });

  it('an open or a delivery carries no link detail even if a click object came with it', async () => {
    const payload = (type: string) =>
      JSON.stringify({ type, created_at: '2026-12-03T15:00:05.000Z', data: { email_id: 're_sintetico_clic_2', tags: TAGS, click: { link: ONE_CLICK } } });
    for (const [i, type] of ['email.opened', 'email.delivered'].entries()) {
      const webhook = new Webhook(SECRET);
      const timestamp = new Date();
      const svixId = `msg_sintetico_otro_${i}`;
      const request = new PassThrough() as any;
      request.method = 'POST';
      request.headers = { 'svix-id': svixId, 'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)), 'svix-signature': webhook.sign(svixId, timestamp, payload(type)) };
      const { res } = createMocks();
      const pending = handler(request, res as never);
      request.end(payload(type));
      await pending;
    }
    expect(rpc.mock.calls.map(([, args]) => args.p_detail)).toEqual([{}, {}]);
  });
});

describe('clickedLinkKind (the kit), with a base address that has its own path', () => {
  const host = { baseUrl: 'https://colegio.example.test/sitio/', paths: { oneClick: '/api/boletin/baja', preferencesPage: '/boletin/preferencias' } };
  it('compares origin and the full path, tolerant of a trailing slash; the query is not read', () => {
    expect(clickedLinkKind('https://colegio.example.test/sitio/api/boletin/baja?t=x', host)).toBe('unsubscribe');
    expect(clickedLinkKind('https://colegio.example.test/sitio/boletin/preferencias/', host)).toBe('preferences');
    expect(clickedLinkKind('https://colegio.example.test/api/boletin/baja?t=x', host)).toBeNull();
    expect(clickedLinkKind('https://colegio.example.test/sitio/api/boletin/baja', null)).toBeNull();
    expect(clickedLinkKind('https://colegio.example.test/sitio/api/boletin/baja', { ...host, baseUrl: 'no es una dirección' })).toBeNull();
  });
});
