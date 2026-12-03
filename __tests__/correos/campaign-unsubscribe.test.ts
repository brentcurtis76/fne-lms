// @vitest-environment node
/**
 * R1 (our unsubscribe endpoint stamps unsubscribes) and K2 for release 3.
 *
 *   - `/api/boletin/baja?t=<token>&s=<send id>`: with a real token and a well-formed send id the person leaves as
 *     in release 2 AND `email_campaign_note_unsubscribe` is called; a missing, malformed or foreign send id
 *     changes nothing about the answer or the leave (release 2's "same answer" rule). Release 2's own tests in
 *     `boletin-routes.test.ts` are not edited.
 *   - K2: the release-3 files read no environment variable beyond the ones that already existed.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { memoryDb, seedContact, seedLists, seedMember, type MemoryDb } from '../../lib/correos/__tests__/memory-db';

const { state } = vi.hoisted(() => ({ state: { client: null as any } }));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  createServiceRoleClient: () => state.client,
}));

import baja from '../../pages/api/boletin/baja';
import preferencias from '../../pages/api/boletin/preferencias';
import { getServerSideProps as preferenciasProps } from '../../pages/boletin/preferencias';

const ADDRESS = 'persona.baja@example.test';
const SEND_ID = '00000005-0000-4000-8000-000000000042';

let db: MemoryDb;
let rpcs: { name: string; args: any }[];
let rpcAnswer: () => Promise<{ data: unknown; error: unknown }>;

beforeEach(() => {
  db = memoryDb();
  rpcs = [];
  rpcAnswer = async () => ({ data: { ok: true, stamped: true }, error: null });
  state.client = {
    ...db.client,
    from: db.client.from.bind(db.client),
    rpc: async (name: string, args: any) => {
      rpcs.push({ name, args });
      return rpcAnswer();
    },
  };
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function post(query: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: 'POST',
    url: '/api/boletin/baja',
    query: query as any,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: { 'List-Unsubscribe': 'One-Click' } as any,
  });
  await baja(req, res);
  return { status: res._getStatusCode(), raw: res._getData() };
}

function subscriber() {
  const lists = seedLists(db);
  const contact = seedContact(db, ADDRESS);
  seedMember(db, lists.general.id, contact.id, 'subscribed', { confirmed_at: new Date().toISOString() });
  return contact;
}

describe('R1: the one-click link of a campaign email stamps its send row', () => {
  it('a real token with the send id: the person leaves, and the send row is stamped (token passed for the check)', async () => {
    const contact = subscriber();
    const result = await post({ t: contact.unsubscribe_token, s: SEND_ID });
    expect(result.status).toBe(200);
    expect(result.raw).toBe(JSON.stringify({ ok: true }));
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(rpcs).toEqual([
      { name: 'email_campaign_note_unsubscribe', args: { p_send_id: SEND_ID, p_unsubscribe_token: contact.unsubscribe_token, p_now: expect.any(String) } },
    ]);
  });

  it.each([
    ['no send id', {}],
    ['a malformed send id', { s: 'no-es-un-id' }],
    ['a list of values', { s: ['x', 'y'] }],
  ])('%s: the same answer and the same leave, no stamp', async (_name, extra) => {
    const contact = subscriber();
    const result = await post({ t: contact.unsubscribe_token, ...extra });
    expect(result.status).toBe(200);
    expect(result.raw).toBe(JSON.stringify({ ok: true }));
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(rpcs).toEqual([]);
  });

  it('a foreign send id (the function answers not found) or a failing stamp: the same answer', async () => {
    const contact = subscriber();
    rpcAnswer = async () => ({ data: { ok: false, code: 'not_found' }, error: null });
    expect(await post({ t: contact.unsubscribe_token, s: SEND_ID })).toEqual({ status: 200, raw: JSON.stringify({ ok: true }) });
    rpcAnswer = async () => {
      throw new Error('down');
    };
    expect(await post({ t: contact.unsubscribe_token, s: SEND_ID })).toEqual({ status: 200, raw: JSON.stringify({ ok: true }) });
  });

  it('a made-up token with a send id: nothing changes, nothing stamped, the same answer', async () => {
    subscriber();
    const before = db.snapshot();
    const result = await post({ t: '3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', s: SEND_ID });
    expect(result).toEqual({ status: 200, raw: JSON.stringify({ ok: true }) });
    expect(db.snapshot()).toBe(before);
    expect(rpcs).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------
// The browser way: the footer link (GET of /api/boletin/baja, or the preferences link) and «Darme de baja de todo».
// ---------------------------------------------------------------------------------------------------------

const OTHER_SEND_ID = '00000005-0000-4000-8000-000000000043';
const OTHER_TOKEN = '3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a01';

/**
 * A model of `email_campaign_note_unsubscribe`: it stamps a send row once, and only when the token is that row's
 * person's token (else not found). The campaign's count of unsubscribes is the number of stamped rows.
 */
function campaignSends(rows: { id: string; token: string }[]) {
  const sends = rows.map((row) => ({ ...row, unsubscribed_at: null as string | null }));
  rpcAnswer = async () => {
    const { p_send_id, p_unsubscribe_token, p_now } = rpcs[rpcs.length - 1].args;
    const send = sends.find((row) => row.id === p_send_id && row.token === p_unsubscribe_token);
    if (!send) return { data: { ok: false, code: 'not_found' }, error: null };
    const stamped = send.unsubscribed_at === null;
    if (stamped) send.unsubscribed_at = p_now;
    return { data: { ok: true, stamped }, error: null };
  };
  return { counted: () => sends.filter((row) => row.unsubscribed_at !== null).length };
}

async function call(handler: typeof baja, options: { method: string; query?: Record<string, unknown>; body?: unknown }) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: options.method as any,
    url: '/api/boletin',
    query: options.query as any,
    headers: { 'content-type': 'application/json' },
    body: options.body as any,
  });
  await handler(req, res);
  return { status: res._getStatusCode(), location: res._getRedirectUrl(), json: (() => { try { return res._getJSONData(); } catch { return null; } })() };
}

const leaveAll = (token: string, extra: Record<string, unknown> = {}) => call(preferencias, { method: 'POST', body: { token, action: 'leave_all', ...extra } });

describe('R1, the browser way: the send id travels to the preferences page and «Darme de baja de todo» stamps it', () => {
  it('the GET of the one-click link carries a well-formed send id on to the preferences page; a malformed one is dropped', async () => {
    const contact = subscriber();
    const t = contact.unsubscribe_token;
    expect((await call(baja, { method: 'GET', query: { t, s: SEND_ID.toUpperCase() } })).location).toBe(`/boletin/preferencias?t=${t}&s=${SEND_ID}`);
    expect((await call(baja, { method: 'GET', query: { t, s: 'no-es-un-id&x=1' } })).location).toBe(`/boletin/preferencias?t=${t}`);
    expect((await call(baja, { method: 'GET', query: { t } })).location).toBe(`/boletin/preferencias?t=${t}`);
    // Without a working token shape, nothing travels.
    expect((await call(baja, { method: 'GET', query: { t: '<script>', s: SEND_ID } })).location).toBe('/boletin/preferencias');
    // The GET changes nothing.
    expect(db.tables.email_list_members[0].state).toBe('subscribed');
    expect(rpcs).toEqual([]);
  });

  it('the preferences page hands the send id to its own code as given (the route decides), and nothing when there is none', async () => {
    const res = { setHeader: () => undefined };
    expect(await preferenciasProps({ query: { t: 'tok', s: SEND_ID }, res } as any)).toEqual({ props: { token: 'tok', sendId: SEND_ID } });
    expect(await preferenciasProps({ query: { t: 'tok' }, res } as any)).toEqual({ props: { token: 'tok' } });
  });

  it('with the send id: unsubscribed from everything and counted once, also when the button is pressed twice', async () => {
    const contact = subscriber();
    const sends = campaignSends([{ id: SEND_ID, token: contact.unsubscribe_token }]);
    const first = await leaveAll(contact.unsubscribe_token, { sendId: SEND_ID });
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ ok: true, state: 'ok', left: true, saved: true });
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(sends.counted()).toBe(1);
    const second = await leaveAll(contact.unsubscribe_token, { sendId: SEND_ID });
    expect(second.json).toMatchObject({ ok: true, left: true });
    expect(sends.counted()).toBe(1);
    expect(rpcs.map((r) => r.args)).toEqual([
      { p_send_id: SEND_ID, p_unsubscribe_token: contact.unsubscribe_token, p_now: expect.any(String) },
      { p_send_id: SEND_ID, p_unsubscribe_token: contact.unsubscribe_token, p_now: expect.any(String) },
    ]);
  });

  it('a send id of another person: unsubscribed all the same, the answer unchanged, nothing counted', async () => {
    const contact = subscriber();
    const sends = campaignSends([{ id: OTHER_SEND_ID, token: OTHER_TOKEN }]);
    const result = await leaveAll(contact.unsubscribe_token, { sendId: OTHER_SEND_ID });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ ok: true, state: 'ok', left: true, saved: true });
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(sends.counted()).toBe(0);
  });

  it.each([
    ['no send id', {}],
    ['a malformed send id', { sendId: 'no-es-un-id' }],
    ['a send id that is not text', { sendId: { id: SEND_ID } }],
  ])('%s: the leave and the answer exactly as before, nothing stamped', async (_name, extra) => {
    const contact = subscriber();
    const result = await leaveAll(contact.unsubscribe_token, extra);
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ ok: true, state: 'ok', left: true, saved: true });
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(rpcs).toEqual([]);
  });

  it('a failing stamp does not change the leave or the answer', async () => {
    const contact = subscriber();
    rpcAnswer = async () => {
      throw new Error('down');
    };
    const result = await leaveAll(contact.unsubscribe_token, { sendId: SEND_ID });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ ok: true, left: true });
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
  });

  it('a made-up token with a send id: the neutral answer, nothing changed, nothing stamped', async () => {
    subscriber();
    const before = db.snapshot();
    const result = await leaveAll('3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', { sendId: SEND_ID });
    expect(result.json).toEqual({ ok: false, state: 'invalid' });
    expect(db.snapshot()).toBe(before);
    expect(rpcs).toEqual([]);
  });

  it('leaving single lists with «Guardar cambios» counts nothing (the one-click path counts only leaving everything)', async () => {
    const contact = subscriber();
    const sends = campaignSends([{ id: SEND_ID, token: contact.unsubscribe_token }]);
    const listId = db.tables.email_list_members[0].list_id;
    const result = await call(preferencias, {
      method: 'POST',
      body: { token: contact.unsubscribe_token, action: 'save', choices: [{ listId, subscribed: false }], sendId: SEND_ID },
    });
    expect(result.status).toBe(200);
    expect(db.tables.email_list_members[0].state).toBe('unsubscribed');
    expect(sends.counted()).toBe(0);
    expect(rpcs).toEqual([]);
  });
});

describe('K2: no new environment variable or secret', () => {
  const FILES = [
    'lib/correos/engine.ts',
    'lib/correos/campaign-message.ts',
    'lib/correos/campaign-tag.ts',
    'lib/correos/campaigns.ts',
    'lib/correos/webhook.ts',
    'lib/correos-host/host.ts',
    'pages/api/cron/correos-envios.ts',
    'pages/api/webhooks/resend.ts',
    'pages/api/boletin/baja.ts',
  ];
  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  }
  const ALLOWED = new Set(['RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET']);

  it('the release-3 files read only RESEND_API_KEY and RESEND_WEBHOOK_SECRET (CRON_SECRET through the existing cron guard)', () => {
    const files = [...FILES, ...walk('pages/api/admin/correos/campanas'), 'pages/api/admin/correos/ajustes.ts'];
    const read = new Set<string>();
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/process\.env\.([A-Z0-9_]+)|process\.env\[['"]([A-Z0-9_]+)['"]\]/g)) read.add(match[1] ?? match[2]);
    }
    expect([...read].filter((name) => !ALLOWED.has(name))).toEqual([]);
  });
});
