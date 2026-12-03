// @vitest-environment node
/**
 * R1-R5 at the route: the campaign branch of `pages/api/webhooks/resend.ts` (Correos release 3). Signed with the
 * real svix library, as `resend.test.ts` does (that file must keep passing: R5; its only change is a fake campaign lookup that finds no row, added to its client). The database
 * client is a recorder. Invented ids and addresses only.
 */
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { Webhook } from 'svix';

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
const EMAIL_ID = 're_sintetico_campana_1';
const RECIPIENT = 'persona.rebote@example.test';
const CAMPAIGN_FN = 'email_campaign_webhook_event';
const TAG_OBJECT = { correos: 'campana', correos_campana: '00000001-0000-4000-8000-000000000001' };
const TAG_LIST = [{ name: 'correos', value: 'campana' }, { name: 'correos_campana', value: '00000001-0000-4000-8000-000000000001' }];

/** A lookup of campaign send rows by Resend id that answers `rows` (or an error). */
function sendRows(rows: unknown[] | { error: unknown }) {
  from.mockImplementation(() => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      limit: async () => (Array.isArray(rows) ? { data: rows, error: null } : { data: null, error: rows.error }),
    };
    return chain;
  });
}

async function signed(payload: string, options: { svixId?: string; secret?: string; tamper?: (s: string) => string } = {}) {
  const webhook = new Webhook(options.secret ?? SECRET);
  const timestamp = new Date();
  const svixId = options.svixId ?? 'msg_sintetico_campana_1';
  const request = new PassThrough() as any;
  request.method = 'POST';
  request.headers = {
    'svix-id': svixId,
    'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
    'svix-signature': webhook.sign(svixId, timestamp, payload),
  };
  const { res } = createMocks();
  const pending = handler(request, res as never);
  request.end(options.tamper ? options.tamper(payload) : payload);
  await pending;
  return res;
}

function event(type: string, extra: Record<string, unknown> = {}, tags: unknown = TAG_OBJECT) {
  return JSON.stringify({
    type,
    created_at: '2026-11-25T15:00:05.000Z',
    data: { email_id: EMAIL_ID, to: [RECIPIENT], subject: 'Asunto privado inventado', created_at: '2026-11-25T14:59:00.000Z', ...(tags ? { tags } : {}), ...extra },
  });
}

const logged = () =>
  JSON.stringify([
    ...(console.error as unknown as { mock: { calls: unknown[] } }).mock.calls,
    ...(console.warn as unknown as { mock: { calls: unknown[] } }).mock.calls,
  ]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_WEBHOOK_SECRET', SECRET);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  rpc.mockResolvedValue({ data: { ok: true, outcome: 'applied', send_id: 's', blocked: false }, error: null });
  sendRows([]);
  mockCreateServiceRoleClient.mockReturnValue({ rpc, from });
});

afterEach(() => vi.unstubAllEnvs());

describe('R1: a tagged event of campaign mail goes ONLY to the campaign function', () => {
  it.each(['delivered', 'opened', 'clicked', 'bounced', 'complained'])('email.%s', async (type) => {
    const res = await signed(event(`email.${type}`));
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls).toHaveLength(1);
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe(CAMPAIGN_FN);
    expect(args).toMatchObject({
      p_svix_id: 'msg_sintetico_campana_1',
      p_type: type,
      p_resend_email_id: EMAIL_ID,
      p_occurred_at: '2026-11-25T15:00:05.000Z',
    });
    expect(typeof args.p_now).toBe('string');
    // Nothing of the recipient or the message reaches the database.
    const written = JSON.stringify(rpc.mock.calls);
    for (const priv of [RECIPIENT, 'example.test', 'Asunto']) expect(written).not.toContain(priv);
  });

  it('tags as a list of name and value are read too', async () => {
    const res = await signed(event('email.delivered', {}, TAG_LIST));
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([CAMPAIGN_FN]);
  });

  it.each([
    ['Permanent', true, { bounce_type: 'Permanent', bounce_subtype: 'General' }],
    ['Transient', false, { bounce_type: 'Transient', bounce_subtype: 'General' }],
    ['Undetermined', null, { bounce_type: 'Undetermined', bounce_subtype: 'General' }],
  ])('a bounce of type %s: permanent = %s; the detail holds the codes only', async (bounceType, permanent, detail) => {
    await signed(event('email.bounced', { bounce: { type: bounceType, subType: 'General', message: `550 ${RECIPIENT} unknown` } }));
    const args = rpc.mock.calls[0][1];
    expect(args.p_permanent).toBe(permanent);
    expect(args.p_detail).toEqual(detail);
  });

  it('a bounce without its type: permanent not stated (null, which the database treats as permanent)', async () => {
    await signed(event('email.bounced'));
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_permanent: null, p_detail: {} });
  });

  it('a delivered, opened or clicked event carries no detail and no permanence', async () => {
    await signed(event('email.clicked', { click: { link: 'https://example.test/privado', ipAddress: '203.0.113.5', userAgent: 'Inventado/1.0' } }));
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_detail: {}, p_permanent: null });
    expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/203\.0\.113|Inventado|privado/);
  });

  it('a tagged campaign event of another type is acknowledged and goes nowhere (not down the old branches)', async () => {
    const res = await signed(event('email.delivery_delayed'));
    expect(res._getStatusCode()).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('R2, R3: repeats and early events are acknowledged', () => {
  it.each([
    ['applied', { ok: true, outcome: 'applied', send_id: 's', blocked: true }],
    ['kept (the id is not saved yet: R3)', { ok: true, outcome: 'kept' }],
    ['repeat (the svix id was seen before: R2)', { ok: true, outcome: 'repeat' }],
  ])('%s: 200', async (_name, answer) => {
    rpc.mockResolvedValueOnce({ data: answer, error: null });
    const res = await signed(event('email.delivered'));
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ ok: true });
  });

  it('the same svix id twice: both calls carry that svix id (the database decides it is a repeat)', async () => {
    rpc.mockResolvedValueOnce({ data: { ok: true, outcome: 'applied' }, error: null }).mockResolvedValueOnce({ data: { ok: true, outcome: 'repeat' }, error: null });
    await signed(event('email.opened'), { svixId: 'msg_repetido' });
    await signed(event('email.opened'), { svixId: 'msg_repetido' });
    expect(rpc.mock.calls.map(([, args]) => args.p_svix_id)).toEqual(['msg_repetido', 'msg_repetido']);
  });

  it.each([
    ['a database error', { data: null, error: { code: '08006', message: `lost ${RECIPIENT}` } }],
    ['an answer that is not ok', { data: { ok: false }, error: null }],
  ])('%s: 500 so that Resend tries again; nothing private logged', async (_name, answer) => {
    rpc.mockResolvedValueOnce(answer);
    const res = await signed(event('email.delivered'));
    expect(res._getStatusCode()).toBe(500);
    expect(logged()).not.toContain(RECIPIENT);
    expect(logged()).not.toContain(EMAIL_ID);
  });

  it('the function throws: 500', async () => {
    rpc.mockRejectedValueOnce(new Error('timeout'));
    expect((await signed(event('email.delivered')))._getStatusCode()).toBe(500);
  });
});

describe('R4: forged or foreign events', () => {
  it('a wrong signature is refused and nothing is read or stored', async () => {
    const res = await signed(event('email.bounced'), { secret: 'whsec_C2FVsBQIhrscChlQIMV+b5sSYspob7oD' });
    expect(res._getStatusCode()).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it('a tampered body is refused', async () => {
    const res = await signed(event('email.delivered'), { tamper: (s) => s.replace('delivered', 'complained') });
    expect(res._getStatusCode()).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('without the tag and with no campaign row holding the id: the existing branches, exactly as before', async () => {
    sendRows([]);
    rpc.mockResolvedValue({ data: 'pending', error: null });
    const res = await signed(event('email.bounced', {}, null));
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls).toEqual([
      ['record_password_recovery_delivery', { p_provider_message_id: EMAIL_ID, p_outcome: 'bounced' }],
      ['record_notification_email_bounce', { p_provider_message_id: EMAIL_ID }],
    ]);
  });

  it('without the tag but a campaign row holds the id: campaign mail, the campaign function only', async () => {
    sendRows([{ id: 'send-1' }]);
    const res = await signed(event('email.delivered', {}, null));
    expect(res._getStatusCode()).toBe(200);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([CAMPAIGN_FN]);
  });

  it('without the tag and the lookup answers an error: 500 (Resend tries again), nothing written', async () => {
    sendRows({ error: { code: '08006' } });
    const res = await signed(event('email.delivered', {}, null));
    expect(res._getStatusCode()).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(['delivered', 'bounced'])('without the tag and the lookup throws (email.%s): 500 (Resend tries again), nothing written', async (type) => {
    from.mockImplementation(() => {
      throw new Error('connection lost');
    });
    const res = await signed(event(`email.${type}`, {}, null));
    expect(res._getStatusCode()).toBe(500);
    expect(from).toHaveBeenCalledWith('email_campaign_sends');
    expect(rpc).not.toHaveBeenCalled();
    expect(logged()).not.toContain(EMAIL_ID);
  });

  it('without the tag and the lookup rejects while it is awaited: 500, nothing written', async () => {
    from.mockImplementation(() => {
      const chain: any = { select: () => chain, eq: () => chain, limit: async () => { throw new Error('timeout'); } };
      return chain;
    });
    const res = await signed(event('email.bounced', {}, null));
    expect(res._getStatusCode()).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a tag with another value is not the campaign tag', async () => {
    sendRows([]);
    rpc.mockResolvedValue({ data: 'noop', error: null });
    await signed(event('email.delivered', {}, { correos: 'otra-cosa' }));
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['record_password_recovery_delivery']);
  });

  it('an event of another resource never looks for campaign rows', async () => {
    const res = await signed(JSON.stringify({ type: 'contact.created', data: { id: 'x', email: RECIPIENT } }));
    expect(res._getStatusCode()).toBe(200);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
