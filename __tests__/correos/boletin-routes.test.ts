// @vitest-environment node
/**
 * Release 2, GENERA's side: the public routes `/api/boletin/*` through GENERA's real public host, outbound policy,
 * `deliverOutboundEmail` and local outbox. The only stand-ins: the service-role client (the kit's memory database)
 * and the provider SDK (a fake that records what it was asked to send). Invented people; no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { memoryDb, seedBlock, seedContact, seedLists, seedMember, type MemoryDb } from '../../lib/correos/__tests__/memory-db';

const { sdkSend, state } = vi.hoisted(() => ({
  sdkSend: vi.fn(),
  state: { client: null as any },
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sdkSend };
  },
}));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  createServiceRoleClient: () => state.client,
}));

import suscribir from '../../pages/api/boletin/suscribir';
import confirmar from '../../pages/api/boletin/confirmar';
import baja from '../../pages/api/boletin/baja';
import preferencias from '../../pages/api/boletin/preferencias';
import { buildPublicCorreosHost, BOLETIN_PATHS, sendToVisitor } from '../../lib/correos-host/host';
import { generaBrand } from '../../lib/correos-host/brand';
import { BOLETIN_PRIVACY_REPLY_MAILBOX, BOLETIN_WORDING, BOLETIN_WORDING_VERSION } from '../../lib/correos-host/boletin-wording';

const SITE = 'https://genera.example.test';
const ADDRESS = 'visitante.prueba@example.test';
const SENDER = 'Fundación Nueva Educación <novedades@boletin.nuevaeducacion.org>';

let db: MemoryDb;
let lists: ReturnType<typeof seedLists>;
let outbox: string;
let consoleLines: string[];
let ipCounter = 0;

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

async function call(handler: Handler, options: { method: string; url?: string; query?: Record<string, unknown>; body?: unknown; contentType?: string; ip?: string }) {
  ipCounter += 1;
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: options.method as any,
    url: options.url ?? '/api/boletin',
    query: options.query as any,
    headers: { 'content-type': options.contentType ?? 'application/json', 'x-forwarded-for': options.ip ?? `203.0.113.${ipCounter % 250}` },
    body: options.body as any,
  });
  await handler(req, res);
  const raw = res._getData();
  return {
    status: res._getStatusCode(),
    raw: typeof raw === 'string' ? raw : JSON.stringify(raw),
    json: (() => {
      try {
        return res._getJSONData();
      } catch {
        return null;
      }
    })(),
    headers: res._getHeaders(),
    location: res._getRedirectUrl(),
  };
}

const signupBody = (email = ADDRESS, extra: Record<string, unknown> = {}) => ({ email, consent: true, website: '', ...extra });

function outboxLines(): any[] {
  if (!fs.existsSync(outbox)) return [];
  return fs.readFileSync(outbox, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function confirmationToken(): string {
  return db.tables.email_list_members[db.tables.email_list_members.length - 1].confirmation_token;
}

beforeEach(() => {
  vi.clearAllMocks();
  db = memoryDb(new Date());
  lists = seedLists(db);
  state.client = db.client;
  outbox = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'boletin-outbox-')), 'outbox.jsonl');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', SITE);
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', outbox);
  sdkSend.mockResolvedValue({ data: { id: 'mensaje-falso-1' }, error: null });
  consoleLines = [];
  for (const level of ['log', 'warn', 'error', 'info'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '));
    });
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** C4 and the rest: no token and no address in any server log line the code writes. */
function expectCleanLogs(...secrets: string[]) {
  for (const line of consoleLines) for (const secret of secrets) expect(line).not.toContain(secret);
}

describe('S: POST /api/boletin/suscribir', () => {
  it('S1: a new address: pending membership, one email from the campaign sender carrying the link; no-store, no-referrer', async () => {
    const result = await call(suscribir, { method: 'POST', body: signupBody() });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, state: 'received' });
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.headers['referrer-policy']).toBe('no-referrer');

    expect(db.tables.email_list_members).toHaveLength(1);
    expect(db.tables.email_list_members[0]).toMatchObject({ list_id: lists.general.id, state: 'pending', joined_via: 'signup_form', consent_notice_version: BOLETIN_WORDING_VERSION });

    expect(sdkSend).toHaveBeenCalledTimes(1);
    const message = sdkSend.mock.calls[0][0];
    expect(message.from).toBe(SENDER);
    expect(message.to).toBe(ADDRESS);
    expect(message.subject).toBe(BOLETIN_WORDING.confirmationEmail.subject);
    expect(message.html).toContain(`${SITE}/boletin/confirmar?t=${confirmationToken()}`);
    expect(message.text).toContain(`${SITE}/boletin/confirmar?t=${confirmationToken()}`);
    expect(message.headers['List-Unsubscribe']).toBe(`<${SITE}/api/boletin/baja?t=${db.tables.email_contacts[0].unsubscribe_token}>`);
    expect(message.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    // The legal footer «razón social · dirección postal» shows the real values (approved 26 Nov 2026).
    expect(message.html).toContain('Fundación Instituto Relacional · Carlos Silva Vildósola 10448, La Reina, Santiago');
    expect(message.text).toContain('Fundación Instituto Relacional · Carlos Silva Vildósola 10448, La Reina, Santiago');
    expect(`${message.html}${message.text}`).not.toMatch(/provisional|\[razón social\]|\[dirección postal\]/i);
    // Replies go to the approved mailbox, not to the newsletter subdomain the email comes from.
    expect(message.reply_to).toBe(BOLETIN_PRIVACY_REPLY_MAILBOX);
    expectCleanLogs(ADDRESS, confirmationToken());
  });

  it('S1: the local outbox records the headers, the text and every link, so a spec can follow the link', async () => {
    await call(suscribir, { method: 'POST', body: signupBody() });
    const lines = outboxLines();
    expect(lines).toHaveLength(1);
    expect(lines[0].to).toBe(ADDRESS);
    expect(lines[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(lines[0].text).toContain('/boletin/confirmar?t=');
    expect(lines[0].links).toContain(`${SITE}/boletin/confirmar?t=${confirmationToken()}`);
  });

  it('S2: without the box the server refuses the request made directly: no contact, no membership, no email', async () => {
    const result = await call(suscribir, { method: 'POST', body: { email: ADDRESS, website: '' } });
    expect(result.status).toBe(400);
    expect(result.json).toEqual({ ok: false, error: 'consent_missing', message: BOLETIN_WORDING.form.errors.consentMissing });
    expect(db.tables.email_contacts).toEqual([]);
    expect(db.tables.email_list_members).toEqual([]);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('S3: new, subscribed, blocked, a failed send and the trap field: byte-identical status and body', async () => {
    const subscribed = seedContact(db, 'suscrita@example.test');
    seedMember(db, lists.general.id, subscribed.id, 'subscribed', { confirmed_at: new Date().toISOString() });
    seedBlock(db, 'bloqueada@correos-prueba.invalid', 'complaint');
    const raws = new Set<string>();
    for (const body of [signupBody('nueva@example.test'), signupBody('suscrita@example.test'), signupBody('bloqueada@correos-prueba.invalid'), signupBody('trampa@example.test', { website: 'https://spam.example.test' })]) {
      const result = await call(suscribir, { method: 'POST', body });
      raws.add(`${result.status} ${result.raw}`);
    }
    sdkSend.mockResolvedValue({ data: null, error: { message: 'rechazado', statusCode: 422 } });
    raws.add(`${(await call(suscribir, { method: 'POST', body: signupBody('rechazo@example.test') })).status} ${(await call(suscribir, { method: 'POST', body: signupBody('rechazo2@example.test') })).raw}`);
    expect([...raws]).toEqual(['200 {"ok":true,"state":"received"}']);
    expectCleanLogs('nueva@example.test', 'rechazo@example.test', 'rechazo2@example.test');
  });

  it('S4: a request naming Directivos adds nobody to it', async () => {
    const result = await call(suscribir, { method: 'POST', body: signupBody(ADDRESS, { listId: lists.directivos.id }) });
    expect(result.json).toEqual({ ok: true, state: 'received' });
    expect(db.tables.email_list_members).toEqual([]);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('S5: the trap field (`website`, as the pasantías form): the same answer, nothing stored or sent', async () => {
    const result = await call(suscribir, { method: 'POST', body: signupBody(ADDRESS, { website: 'x' }) });
    expect(result.status).toBe(200);
    expect(result.raw).toBe('{"ok":true,"state":"received"}');
    expect(db.writes).toEqual([]);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('S6: more than 5 a minute from one origin are refused with a plain message that names no address', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await call(suscribir, { method: 'POST', body: signupBody(`origen${index}@example.test`), ip: '198.51.100.77' });
      statuses.push(result.status);
      if (result.status === 429) expect(result.raw).not.toContain('example.test');
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect((await call(suscribir, { method: 'POST', body: signupBody('otro-origen@example.test'), ip: '198.51.100.78' })).status).toBe(200);
  });

  it('S7: a bad address is refused and never echoed', async () => {
    const result = await call(suscribir, { method: 'POST', body: signupBody('<script>alert(1)</script>@x') });
    expect(result.status).toBe(400);
    expect(result.raw).not.toContain('script');
    expect(db.writes).toEqual([]);
  });

  it('S8: the wording file has one box that says 18 or older; the server stores nothing without it', async () => {
    expect(BOLETIN_WORDING.form.consentBox).toMatch(/mayor de 18 años/);
    expect(BOLETIN_WORDING_VERSION).toBe('boletin-2026-11-a');
    const result = await call(suscribir, { method: 'POST', body: { email: ADDRESS, consent: false } });
    expect(result.status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it('only POST: anything else 405, nothing done', async () => {
    const result = await call(suscribir, { method: 'GET' });
    expect(result.status).toBe(405);
    expect(result.headers.allow).toBe('POST');
    expect(db.writes).toEqual([]);
  });

  it('a database failure answers 500 with a plain body and logs nothing of the request', async () => {
    db.failOn.add('email_contacts');
    const result = await call(suscribir, { method: 'POST', body: signupBody() });
    expect(result.status).toBe(500);
    expect(result.json).toMatchObject({ ok: false, error: 'failed' });
    expectCleanLogs(ADDRESS);
    expect(consoleLines.some((line) => line.includes('[boletin/suscribir] failed'))).toBe(true);
  });
});

describe('C: /api/boletin/confirmar', () => {
  it('C1, C2: the GET shows and changes nothing; the POST confirms', async () => {
    await call(suscribir, { method: 'POST', body: signupBody() });
    const token = confirmationToken();
    const before = db.snapshot();
    const shown = await call(confirmar, { method: 'GET', query: { t: token } });
    expect(shown.json).toEqual({ ok: true, state: 'ready' });
    expect(shown.headers['referrer-policy']).toBe('no-referrer');
    expect(db.snapshot()).toBe(before);

    const done = await call(confirmar, { method: 'POST', body: { token } });
    expect(done.json).toEqual({ ok: true, state: 'confirmed' });
    expect(db.tables.email_list_members[0].state).toBe('subscribed');
    expectCleanLogs(token, ADDRESS);
  });

  it('C3: a second use changes no row', async () => {
    await call(suscribir, { method: 'POST', body: signupBody() });
    const token = confirmationToken();
    await call(confirmar, { method: 'POST', body: { token } });
    const after = db.snapshot();
    expect((await call(confirmar, { method: 'POST', body: { token } })).json).toEqual({ ok: true, state: 'confirmed' });
    expect(db.snapshot()).toBe(after);
  });

  it('C4: made-up, cut and absent tokens: identical status and body, by GET and by POST', async () => {
    await call(suscribir, { method: 'POST', body: signupBody() });
    const token = confirmationToken();
    const before = db.snapshot();
    const raws = new Set<string>();
    for (const candidate of ['3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', token.slice(0, 18), undefined]) {
      const get = await call(confirmar, { method: 'GET', query: candidate === undefined ? {} : { t: candidate } });
      const post = await call(confirmar, { method: 'POST', body: { token: candidate } });
      raws.add(`${get.status} ${get.raw}`);
      raws.add(`${post.status} ${post.raw}`);
    }
    expect([...raws]).toEqual(['200 {"ok":false,"state":"invalid"}']);
    expect(db.snapshot()).toBe(before);
    expectCleanLogs(token);
  });
});

describe('U: /api/boletin/baja (one-click)', () => {
  function subscriber() {
    const contact = seedContact(db, ADDRESS);
    seedMember(db, lists.general.id, contact.id, 'subscribed', { confirmed_at: new Date().toISOString() });
    seedMember(db, lists.directivos.id, contact.id, 'subscribed');
    return contact;
  }

  it('U2: the POST with the one-click body, no cookie and no sign-in: 200, off every list, own choice', async () => {
    const contact = subscriber();
    const result = await call(baja, {
      method: 'POST',
      query: { t: contact.unsubscribe_token },
      contentType: 'application/x-www-form-urlencoded',
      body: { 'List-Unsubscribe': 'One-Click' },
    });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true });
    expect(db.tables.email_list_members.map((m) => [m.state, m.unsubscribed_by])).toEqual([
      ['unsubscribed', 'person'],
      ['unsubscribed', 'person'],
    ]);
    expect(db.tables.email_contacts[0].unsubscribed_at).not.toBeNull();
    expectCleanLogs(contact.unsubscribe_token, ADDRESS);
  });

  it('U3: a GET unsubscribes nobody and leads to the preferences page', async () => {
    const contact = subscriber();
    const before = db.snapshot();
    const result = await call(baja, { method: 'GET', query: { t: contact.unsubscribe_token } });
    expect(result.status).toBe(303);
    expect(result.location).toBe(`${BOLETIN_PATHS.preferencesPage}?t=${contact.unsubscribe_token}`);
    expect(db.snapshot()).toBe(before);
    const forged = await call(baja, { method: 'GET', query: { t: '<script>' } });
    expect(forged.location).toBe(BOLETIN_PATHS.preferencesPage);
  });

  it('U4: a made-up or cut token: nothing changes, the same status and body as a valid one', async () => {
    const contact = subscriber();
    const before = db.snapshot();
    const raws = new Set<string>();
    for (const t of ['3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', String(contact.unsubscribe_token).slice(0, 12)]) {
      const result = await call(baja, { method: 'POST', query: { t }, contentType: 'application/x-www-form-urlencoded', body: { 'List-Unsubscribe': 'One-Click' } });
      raws.add(`${result.status} ${result.raw}`);
    }
    expect(db.snapshot()).toBe(before);
    const valid = await call(baja, { method: 'POST', query: { t: contact.unsubscribe_token }, contentType: 'application/x-www-form-urlencoded', body: { 'List-Unsubscribe': 'One-Click' } });
    raws.add(`${valid.status} ${valid.raw}`);
    expect([...raws]).toEqual(['200 {"ok":true}']);
  });

  it('U5: twice: 200 both times, the first dates stay', async () => {
    const contact = subscriber();
    const post = () => call(baja, { method: 'POST', query: { t: contact.unsubscribe_token }, contentType: 'application/x-www-form-urlencoded', body: { 'List-Unsubscribe': 'One-Click' } });
    expect((await post()).status).toBe(200);
    const after = db.snapshot();
    db.clock.now = new Date(db.clock.now.getTime() + 60 * 60 * 1000);
    expect((await post()).status).toBe(200);
    expect(db.snapshot()).toBe(after);
  });

  it('U2: a body that is not the one-click body changes nothing', async () => {
    const contact = subscriber();
    const before = db.snapshot();
    const result = await call(baja, { method: 'POST', query: { t: contact.unsubscribe_token }, body: { 'List-Unsubscribe': 'One-Click' } });
    expect(result.status).toBe(400);
    expect(db.snapshot()).toBe(before);
  });
});

describe('P: /api/boletin/preferencias', () => {
  it('P1-P4: read, save, leave everything, and the same link works again', async () => {
    const contact = seedContact(db, ADDRESS);
    seedMember(db, lists.general.id, contact.id, 'subscribed', { confirmed_at: new Date().toISOString() });
    const t = contact.unsubscribe_token;

    const read = await call(preferencias, { method: 'GET', query: { t } });
    expect(read.json).toMatchObject({ ok: true, state: 'ok', address: 'v***@example.test', blocked: false, left: false });
    expect(read.raw).not.toContain(ADDRESS);
    expect(read.headers['cache-control']).toBe('no-store');

    const saved = await call(preferencias, { method: 'POST', body: { token: t, action: 'save', choices: [{ listId: lists.talleres.id, subscribed: true }] } });
    expect(saved.json).toMatchObject({ ok: true, saved: true });
    expect(db.tables.email_list_members.find((m) => m.list_id === lists.talleres.id)).toMatchObject({ state: 'subscribed', consent_notice_version: BOLETIN_WORDING_VERSION });

    const left = await call(preferencias, { method: 'POST', body: { token: t, action: 'leave_all' } });
    expect(left.json).toMatchObject({ ok: true, left: true });
    expect(db.tables.email_list_members.every((m) => m.state === 'unsubscribed')).toBe(true);

    const back = await call(preferencias, { method: 'POST', body: { token: t, action: 'save', choices: [{ listId: lists.general.id, subscribed: true }] } });
    expect(back.json).toMatchObject({ ok: true, left: false });
    expectCleanLogs(t, ADDRESS);
  });

  it('P6: a forged token: the neutral answer; an unknown action: 400; nothing changes', async () => {
    const contact = seedContact(db, ADDRESS);
    seedMember(db, lists.general.id, contact.id, 'subscribed');
    const before = db.snapshot();
    const forged = await call(preferencias, { method: 'GET', query: { t: '3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00' } });
    const forgedWrite = await call(preferencias, { method: 'POST', body: { token: '3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', action: 'leave_all' } });
    expect(forged.raw).toBe('{"ok":false,"state":"invalid"}');
    expect(forgedWrite.raw).toBe(forged.raw);
    expect((await call(preferencias, { method: 'POST', body: { token: contact.unsubscribe_token, action: 'borrar' } })).status).toBe(400);
    expect(db.snapshot()).toBe(before);
  });
});

describe('K: the host and the kit', () => {
  it('K1: the site address, the sender and the wording version come from GENERA (host and brand files)', () => {
    const { req } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST' });
    const host = buildPublicCorreosHost(req, 'prueba');
    expect(host.baseUrl).toBe(SITE);
    expect(host.brand.sender).toEqual(generaBrand(SITE).sender);
    expect(host.wording.versionId).toBe(BOLETIN_WORDING_VERSION);
    expect(host.paths).toEqual({ confirmPage: '/boletin/confirmar', preferencesPage: '/boletin/preferencias', oneClick: '/api/boletin/baja' });
    expect(host.limits).toEqual({ hoursBetweenConfirmations: 8, signupsPerHour: 60, signupsPerDay: 300, confirmationValidDays: 30 });
  });

  it('K2: the visitor adapter goes through deliverOutboundEmail with the brand sender and reply-to; a refusal is a result', async () => {
    const brand = { ...generaBrand(SITE), replyTo: 'respuestas@example.test' };
    const message = { to: ADDRESS, subject: 'Asunto', html: '<p><a href="https://example.test/a?b=1&amp;c=2">x</a></p>', text: 'x' };
    expect(await sendToVisitor(brand, message)).toEqual({ status: 'sent' });
    expect(sdkSend.mock.calls[0][0]).toMatchObject({ from: SENDER, to: ADDRESS, reply_to: 'respuestas@example.test' });
    expect(outboxLines()[0].links).toEqual(['https://example.test/a?b=1&c=2']);

    // A brand without a reply address sends none: today's behaviour exactly.
    sdkSend.mockClear();
    const { replyTo: _none, ...noReplyBrand } = brand;
    expect(await sendToVisitor(noReplyBrand, message)).toEqual({ status: 'sent' });
    expect(sdkSend.mock.calls[0][0]).toMatchObject({ from: SENDER, to: ADDRESS });
    expect(sdkSend.mock.calls[0][0]).not.toHaveProperty('reply_to');

    sdkSend.mockClear();
    const badSender = { ...brand, sender: { name: 'X', address: 'no es una dirección' } };
    expect(await sendToVisitor(badSender, message)).toEqual({ status: 'not_configured' });
    expect(sdkSend).not.toHaveBeenCalled();

    sdkSend.mockResolvedValue({ data: null, error: { message: 'rechazado' } });
    expect((await sendToVisitor(brand, message)).status).toBe('refused');
  });

  it('K2: no new environment variable or secret in the new GENERA files', () => {
    const files = [
      'lib/correos-host/boletin-wording.ts',
      'lib/correos-host/public-route.ts',
      'pages/api/boletin/suscribir.ts',
      'pages/api/boletin/confirmar.ts',
      'pages/api/boletin/baja.ts',
      'pages/api/boletin/preferencias.ts',
    ];
    for (const file of files) expect(fs.readFileSync(path.join(process.cwd(), file), 'utf8')).not.toMatch(/process\s*\.\s*env/);
  });
});
