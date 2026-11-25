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
