// @vitest-environment node
/**
 * The campaign admin routes of release 3 (`pages/api/admin/correos/campanas/**`, `ajustes`), with the admin check
 * (`lib/api-auth`), the database client (a recorder) and the provider SDK (a recording fake) as the only
 * stand-ins. Invented people; no network.
 *
 *   W5  every route and method: a visitor 401, a non-admin 403, an admin held by the forced password change 403;
 *       nothing read or written; other methods 405.
 *   W1  content checked on the server (plain Spanish); a started campaign cannot be changed.
 *   W3  the test send: one message through the single-message path, to the admin's own address or (release 10)
 *       to ONE typed address; counted and recorded through the two functions of the record of tests and nothing
 *       else; no send row, no state change.
 *   W4  the number: the database's count; no list refused; sending with no list or nobody refused plainly.
 *       Send and schedule carry the confirmed lists and go only if the stored lists are that same set.
 *   R6  the report is passed through unchanged.
 */
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { arg, fakeDb, has, type FakeDb } from './fake-db';
import { CAMPAIGN_MESSAGES } from '../../lib/correos/campaigns';

const { auth, sdkSend } = vi.hoisted(() => ({
  auth: { checkIsAdmin: vi.fn(), getForcedPasswordChangeVerdict: vi.fn(), db: null as any },
  sdkSend: vi.fn(),
}));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: auth.checkIsAdmin,
  getForcedPasswordChangeVerdict: auth.getForcedPasswordChangeVerdict,
  createServiceRoleClient: () => auth.db.client,
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sdkSend };
  },
}));

import campanas from '../../pages/api/admin/correos/campanas/index';
import destinatarios from '../../pages/api/admin/correos/campanas/destinatarios';
import campana from '../../pages/api/admin/correos/campanas/[id]/index';
import vistaPrevia from '../../pages/api/admin/correos/campanas/[id]/vista-previa';
import prueba from '../../pages/api/admin/correos/campanas/[id]/prueba';
import enviar from '../../pages/api/admin/correos/campanas/[id]/enviar';
import programar from '../../pages/api/admin/correos/campanas/[id]/programar';
import cancelar from '../../pages/api/admin/correos/campanas/[id]/cancelar';
import detener from '../../pages/api/admin/correos/campanas/[id]/detener';
import informe from '../../pages/api/admin/correos/campanas/[id]/informe';
import imagen from '../../pages/api/admin/correos/campanas/[id]/imagen';
import ajustes from '../../pages/api/admin/correos/ajustes';

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN = { id: 'admin-inventado-1', email: 'admin.inventado@example.test' };
const BLOCKS = [
  { kind: 'text', title: 'Hola', body: 'Un texto **inventado**.' },
  { kind: 'picture', url: 'https://genera.example.test/foto.png', description: 'Una foto inventada' },
  { kind: 'button', label: 'Ver', link: 'https://genera.example.test/ver' },
];
const DRAFT = { subject: 'Asunto inventado', previewLine: 'Línea inventada', blocks: BLOCKS, listIds: [LIST_ID] };
const ROW = {
  id: CAMPAIGN_ID,
  subject: 'Asunto inventado',
  preheader: 'Línea inventada',
  content: { blocks: BLOCKS },
  state: 'draft',
  target_list_ids: [LIST_ID],
  scheduled_at: null,
  send_started_at: null,
  completed_at: null,
  stopped_at: null,
  cancelled_at: null,
  cancel_reason: null,
  created_at: '2026-11-25T12:00:00Z',
  updated_at: '2026-11-25T12:00:00Z',
};

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;
interface RouteCase {
  name: string;
  handler: Handler;
  query?: Record<string, string>;
  accepts: Record<string, unknown>;
  refuses: string[];
}

const Q = { id: CAMPAIGN_ID };
const ROUTES: RouteCase[] = [
  { name: 'campanas', handler: campanas, accepts: { GET: undefined, POST: DRAFT }, refuses: ['PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/destinatarios', handler: destinatarios, accepts: { POST: { listIds: [LIST_ID] } }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]', handler: campana, query: Q, accepts: { GET: undefined, PATCH: DRAFT }, refuses: ['POST', 'PUT', 'DELETE'] },
  { name: 'campanas/[id]/vista-previa', handler: vistaPrevia, query: Q, accepts: { GET: undefined, POST: DRAFT }, refuses: ['PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/prueba', handler: prueba, query: Q, accepts: { POST: {} }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/enviar', handler: enviar, query: Q, accepts: { POST: {} }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/programar', handler: programar, query: Q, accepts: { POST: { at: '2026-12-01T09:00:00-03:00' } }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/cancelar', handler: cancelar, query: Q, accepts: { POST: {} }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/detener', handler: detener, query: Q, accepts: { POST: {} }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/informe', handler: informe, query: Q, accepts: { GET: undefined }, refuses: ['POST', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'campanas/[id]/imagen', handler: imagen, query: Q, accepts: { POST: {} }, refuses: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { name: 'ajustes', handler: ajustes, accepts: { GET: undefined, PATCH: { daily_limit: 300 } }, refuses: ['POST', 'PUT', 'DELETE'] },
];

async function call(handler: Handler, method: string, options: { query?: Record<string, string>; body?: unknown } = {}) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: method as any,
    url: '/api/admin/correos/x',
    query: options.query ?? {},
    headers: { 'content-type': 'application/json' },
    body: options.body as any,
  });
  await handler(req, res);
  const raw = res._getData();
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res._getStatusCode(), raw: text, json };
}

const untouched = (db: FakeDb) => {
  expect(db.queries).toEqual([]);
  expect(db.rpcs).toEqual([]);
};

const PEOPLE = {
  visitor: { user: null, isAdmin: false, status: 401 },
  docente: { user: { id: 'docente-inventada-1', email: 'docente.inventada@example.test' }, isAdmin: false, status: 403 },
  consultor: { user: { id: 'consultor-inventado-1', email: 'consultor.inventado@example.test' }, isAdmin: false, status: 403 },
};

function asAdmin() {
  auth.checkIsAdmin.mockResolvedValue({ user: ADMIN, isAdmin: true, error: null });
}

/** A database that answers the campaign row (in `state`), the lists, and the given functions. */
function campaignDb(state = 'draft', rpcAnswer: (name: string, args: any) => any = () => ({ data: null, error: { message: 'no rpc expected' } }), extra: Partial<typeof ROW> = {}) {
  return fakeDb((record) => {
    if (record.table === 'email_campaigns' && has(record, 'update')) return { data: state === 'draft' || state === 'scheduled' ? [{ id: CAMPAIGN_ID }] : [], error: null };
    if (record.table === 'email_campaigns' && has(record, 'insert')) return { data: { id: CAMPAIGN_ID }, error: null };
    if (record.table === 'email_campaigns' && has(record, 'maybeSingle')) return { data: { ...ROW, state, ...extra }, error: null };
    if (record.table === 'email_campaigns') return { data: [{ ...ROW, state }], error: null, count: 1 };
    if (record.table === 'email_lists') return { data: [{ id: LIST_ID, archived_at: null }], error: null };
    if (record.table === 'email_settings') return { data: { daily_limit: 500 }, error: null };
    return { data: [], error: null };
  }, rpcAnswer);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.example.test');
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa_no_real');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  auth.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  auth.db = fakeDb(
    () => {
      throw new Error('the database must not be read');
    },
    () => {
      throw new Error('no database function may be called');
    }
  );
  sdkSend.mockResolvedValue({ data: { id: 'mensaje-falso-1' }, error: null });
});

describe('W5: every campaign route checks "is admin" first, for every method it accepts', () => {
  for (const route of ROUTES) {
    for (const [method, body] of Object.entries(route.accepts)) {
      for (const [who, person] of Object.entries(PEOPLE)) {
        it(`${route.name} ${method}: a ${who} gets ${person.status}, nothing read or written, nothing sent`, async () => {
          auth.checkIsAdmin.mockResolvedValue({ user: person.user, isAdmin: person.isAdmin, error: null });
          const result = await call(route.handler, method, { query: route.query, body });
          expect(result.status).toBe(person.status);
          untouched(auth.db);
          expect(sdkSend).not.toHaveBeenCalled();
          expect(result.raw).not.toMatch(/@example\.test|Asunto|html|counts|campaign/i);
        });
      }
      it(`${route.name} ${method}: an admin who must change their password first gets 403`, async () => {
        asAdmin();
        auth.getForcedPasswordChangeVerdict.mockResolvedValue('must_change');
        const result = await call(route.handler, method, { query: route.query, body });
        expect(result.status).toBe(403);
        untouched(auth.db);
      });
    }
    for (const method of route.refuses) {
      it(`${route.name} ${method}: 405, nothing done`, async () => {
        asAdmin();
        const result = await call(route.handler, method, { query: route.query, body: {} });
        expect(result.status).toBe(405);
        expect(auth.checkIsAdmin).not.toHaveBeenCalled();
        untouched(auth.db);
      });
    }
  }
});

describe('W1: writing a draft', () => {
  beforeEach(asAdmin);

  it('creates a draft with the content and the chosen lists', async () => {
    auth.db = campaignDb();
    const result = await call(campanas, 'POST', { body: DRAFT });
    expect(result.status).toBe(201);
    expect(result.json).toEqual({ id: CAMPAIGN_ID });
    const insert = auth.db.queries.find((q) => q.table === 'email_campaigns' && has(q, 'insert'));
    expect(arg(insert!, 'insert')).toEqual({
      subject: 'Asunto inventado',
      preheader: 'Línea inventada',
      content: { blocks: BLOCKS },
      target_list_ids: [LIST_ID],
      created_by: ADMIN.id,
    });
  });

  it.each([
    ['an empty subject', { ...DRAFT, subject: '  ' }, 'El correo necesita un asunto.'],
    ['a picture without a description', { ...DRAFT, blocks: [{ kind: 'picture', url: 'https://genera.example.test/f.png', description: '' }] }, 'El bloque 1 (imagen) necesita una descripción de la imagen.'],
    ['a button without a link', { ...DRAFT, blocks: [{ kind: 'button', label: 'Ver', link: '' }] }, 'El bloque 1 (botón) necesita un enlace que empiece con https://, http:// o mailto:.'],
    ['a list that is not an id', { ...DRAFT, listIds: ['no-es-un-id'] }, 'Elige entre una y 50 listas válidas.'],
  ])('refuses %s with a plain Spanish message, nothing written', async (_name, body, message) => {
    auth.db = campaignDb();
    for (const [handler, method, query] of [[campanas, 'POST', undefined], [campana, 'PATCH', Q]] as const) {
      const result = await call(handler, method, { body, query });
      expect(result.status).toBe(422);
      expect(result.json.error).toBe(message);
      expect(result.json.errors).toContain(message);
    }
    expect(auth.db.writes()).toEqual([]);
  });

  it('saves a draft with ONE conditional update (only while draft or scheduled)', async () => {
    auth.db = campaignDb('draft');
    const result = await call(campana, 'PATCH', { query: Q, body: DRAFT });
    expect(result.status).toBe(200);
    const update = auth.db.queries.find((q) => has(q, 'update'));
    expect(arg(update!, 'in', 0)).toBe('state');
    expect(arg(update!, 'in', 1)).toEqual(['draft', 'scheduled']);
  });

  it('a campaign that has started cannot be changed: 409, plain message', async () => {
    auth.db = campaignDb('sending');
    const result = await call(campana, 'PATCH', { query: Q, body: DRAFT });
    expect(result.status).toBe(409);
    expect(result.json.error).toBe('Esta campaña ya empezó a enviarse (o terminó) y ya no se puede cambiar.');
  });

  it('reading one gives the same content back', async () => {
    auth.db = campaignDb();
    const result = await call(campana, 'GET', { query: Q });
    expect(result.status).toBe(200);
    expect(result.json.campaign).toMatchObject({ id: CAMPAIGN_ID, subject: DRAFT.subject, previewLine: DRAFT.previewLine, blocks: BLOCKS, target_list_ids: [LIST_ID], editable: true });
  });

  it('an unknown or malformed id: 404', async () => {
    auth.db = campaignDb();
    expect((await call(campana, 'GET', { query: { id: 'x' } })).status).toBe(404);
  });
});

describe('W2: the preview', () => {
  beforeEach(asAdmin);
  it('draws the saved campaign in the real template, with placeholder links', async () => {
    auth.db = campaignDb();
    const result = await call(vistaPrevia, 'GET', { query: Q });
    expect(result.status).toBe(200);
    expect(result.json.subject).toBe('Asunto inventado');
    expect(result.json.html).toContain('https://genera.example.test/api/boletin/baja?t=00000000-0000-4000-8000-000000000000&amp;s=00000000-0000-4000-8000-000000000001');
    expect(result.json.html).toContain('https://genera.example.test/logos/correos-logo-gold.png');
  });

  it('draws unsaved content (POST) without storing anything', async () => {
    auth.db = campaignDb();
    const result = await call(vistaPrevia, 'POST', { query: Q, body: { ...DRAFT, subject: 'Otro asunto' } });
    expect(result.status).toBe(200);
    expect(result.json.subject).toBe('Otro asunto');
    expect(auth.db.writes()).toEqual([]);
  });
});

describe('W3: the test send (release 10: to the own address, or to ONE typed address)', () => {
  beforeEach(asAdmin);
  const TYPED = 'otra.persona@correos-prueba.invalid';

  /** The record of tests: a claim granted (or the given answer) and the outcome written. */
  const testRpc = (claim: { data?: unknown; error?: unknown } = { data: { ok: true, id: 'entrada-1' } }) => (name: string) =>
    name === 'email_test_send_claim' ? claim : name === 'email_test_send_outcome' ? { data: true } : { data: null, error: { message: 'no rpc expected' } };

  /** The campaign row, the record of tests, and the outbound policy of the own address (no schools). */
  function testDb(claim?: { data?: unknown; error?: unknown }) {
    const db = campaignDb('draft', testRpc(claim));
    const base = db.client.from;
    db.client.from = (table: string) => {
      if (table === 'profiles') {
        const chain: any = {
          select: () => chain,
          eq: () => ({ maybeSingle: async () => ({ data: { school_id: null }, error: null }) }),
          // The typed rule and the host's rule for addresses look the address up: no account has it.
          ilike: () => chain,
          in: () => chain,
          limit: async () => ({ data: [], error: null }),
          then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
        };
        return chain;
      }
      if (table === 'user_roles') {
        const chain: any = { select: () => chain, eq: () => chain, not: async () => ({ data: [], error: null }) };
        return chain;
      }
      return base(table);
    };
    return db;
  }

  it("without `to`: exactly one message, to the admin's own address; counted and recorded with the campaign; no send row, no state change", async () => {
    auth.db = testDb();
    const result = await call(prueba, 'POST', { query: Q, body: { cc: TYPED, bcc: [TYPED], recipients: [TYPED], email: TYPED } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: ADMIN.email });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const sent = sdkSend.mock.calls[0][0];
    expect(sent.to).toBe(ADMIN.email);
    expect(sent.subject).toBe('[PRUEBA] Asunto inventado');
    expect(JSON.stringify(sdkSend.mock.calls)).not.toContain('correos-prueba.invalid');
    expect(auth.db.rpcs).toEqual([
      { name: 'email_test_send_claim', args: { p_admin_id: ADMIN.id, p_campaign_id: CAMPAIGN_ID, p_destination: 'own_account' } },
      { name: 'email_test_send_outcome', args: { p_id: 'entrada-1', p_outcome: 'sent' } },
    ]);
    expect(auth.db.writes()).toEqual([]);
    expect(auth.db.queries.every((q) => q.table !== 'email_campaign_sends')).toBe(true);
  });

  it('with `to`: exactly one message to exactly that address; recorded as typed; no send row, no state change, no list member', async () => {
    auth.db = testDb();
    const result = await call(prueba, 'POST', { query: { ...Q, to: 'tercera@correos-prueba.invalid' }, body: { to: TYPED, cc: ADMIN.email } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: TYPED });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const sent = sdkSend.mock.calls[0][0];
    expect(sent.to).toBe(TYPED);
    expect(sent).not.toHaveProperty('cc');
    expect(sent).not.toHaveProperty('bcc');
    expect(sent.subject).toBe('[PRUEBA] Asunto inventado');
    expect(JSON.stringify(sdkSend.mock.calls)).not.toContain('tercera@');
    expect(auth.db.rpcs.map((r) => r.name)).toEqual(['email_test_send_claim', 'email_test_send_outcome']);
    expect(auth.db.rpcs[0].args).toEqual({ p_admin_id: ADMIN.id, p_campaign_id: CAMPAIGN_ID, p_destination: 'typed_address' });
    expect(JSON.stringify(auth.db.rpcs)).not.toContain('correos-prueba.invalid');
    expect(auth.db.writes()).toEqual([]);
    expect(auth.db.queries.every((q) => !['email_campaign_sends', 'email_list_members'].includes(q.table))).toBe(true);
  });

  it('a `to` that is not exactly one address: 422 address_invalid in plain Spanish, nothing sent or counted', async () => {
    for (const to of [[TYPED], `${TYPED}, ${ADMIN.email}`, `Nombre <${TYPED}>`, '', { address: TYPED }]) {
      auth.db = testDb();
      const result = await call(prueba, 'POST', { query: Q, body: { to } });
      expect(result.status).toBe(422);
      expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.testAddressInvalid, code: 'address_invalid' });
      expect(auth.db.rpcs).toEqual([]);
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('fix 1 (F1): a hidden character at the start, in the middle or at the end, or a trailing dot: 422 address_invalid, nothing sent or counted', async () => {
    const values: string[] = [`${TYPED}.`];
    for (const hidden of ['\u200b', '\u00a0', '\u2060', '\ufeff', '\u202e']) {
      values.push(`${hidden}${TYPED}`, TYPED.replace('@', `${hidden}@`), `${TYPED}${hidden}`);
    }
    for (const to of values) {
      auth.db = testDb();
      const result = await call(prueba, 'POST', { query: Q, body: { to } });
      expect(result.status, JSON.stringify(to)).toBe(422);
      expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.testAddressInvalid, code: 'address_invalid' });
      expect(auth.db.rpcs).toEqual([]);
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('a blocked or unsubscribed address: 422 address_blocked, nothing sent or counted', async () => {
    auth.db = testDb();
    const base = auth.db.client.from;
    auth.db.client.from = (table: string) => {
      if (table === 'email_suppression') {
        const chain: any = { select: () => chain, eq: () => chain, limit: async () => ({ data: [{ email_hash: 'x' }], error: null }) };
        return chain;
      }
      return base(table);
    };
    const result = await call(prueba, 'POST', { query: Q, body: { to: TYPED } });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.testAddressBlocked, code: 'address_blocked' });
    expect(sdkSend).not.toHaveBeenCalled();
    expect(auth.db.rpcs).toEqual([]);
  });

  it('over the ceiling: 429 over_ceiling with the wait, nothing sent', async () => {
    auth.db = testDb({ data: { ok: false, code: 'over_ceiling', limit: 20, retry_after_seconds: 1200 } });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'POST',
      url: '/api/admin/correos/x',
      query: Q,
      headers: { 'content-type': 'application/json' },
      body: { to: TYPED } as any,
    });
    await prueba(req, res);
    expect(res._getStatusCode()).toBe(429);
    expect(JSON.parse(res._getData())).toEqual({ error: CAMPAIGN_MESSAGES.testOverCeiling, code: 'over_ceiling', retryAfterSeconds: 1200 });
    expect(res.getHeader('Retry-After')).toBe('1200');
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('a claim that cannot be made: 502 not_sent (fail closed), nothing sent', async () => {
    auth.db = testDb({ error: { message: 'x' } });
    const result = await call(prueba, 'POST', { query: Q, body: { to: TYPED } });
    expect(result.status).toBe(502);
    expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.testNotSent, code: 'not_sent' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('not configured here: 503, nothing sent', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    auth.db = testDb();
    const result = await call(prueba, 'POST', { query: Q });
    expect(result.status).toBe(503);
    expect(sdkSend).not.toHaveBeenCalled();
  });
});

describe('W4: lists and the number; sending refused with no list or nobody', () => {
  beforeEach(asAdmin);

  it('the number is the database\'s count for those lists', async () => {
    auth.db = campaignDb('draft', (name) => (name === 'email_campaign_audience_count' ? { data: 7 } : { error: { message: 'x' } }));
    const result = await call(destinatarios, 'POST', { body: { listIds: [LIST_ID, LIST_ID.toUpperCase()] } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ people: 7 });
    expect(auth.db.rpcs).toHaveLength(1);
    expect(auth.db.rpcs[0].args.p_list_ids).toEqual([LIST_ID]);
  });

  it('no list: 422, no count asked', async () => {
    auth.db = campaignDb();
    const result = await call(destinatarios, 'POST', { body: { listIds: [] } });
    expect(result.status).toBe(422);
    expect(auth.db.rpcs).toEqual([]);
  });

  it.each([
    ['nobody', 'Con las listas elegidas no hay nadie a quien escribir ahora. No se envió nada.'],
    ['no_lists', 'Elige al menos una lista antes de enviar.'],
  ])('send now refused (%s): 422 with a plain message', async (code, message) => {
    auth.db = campaignDb('draft', (name) => (name === 'email_campaign_start_confirmed' ? { data: { ok: false, code } } : { error: { message: 'x' } }));
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(result.json.error).toBe(message);
  });

  it('send now: the start function with the confirmed lists, and its number', async () => {
    auth.db = campaignDb('draft', (name) => (name === 'email_campaign_start_confirmed' ? { data: { ok: true, started: true, people: 12 } } : { error: { message: 'x' } }));
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID.toUpperCase(), LIST_ID] } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, people: 12, already: false });
    expect(auth.db.rpcs.map((r) => r.name)).toEqual(['email_campaign_start_confirmed']);
    expect(auth.db.rpcs[0].args.p_expected_list_ids).toEqual([LIST_ID]);
  });

  it('send now on a campaign that had started before: already, as before', async () => {
    auth.db = campaignDb('sending', (name) =>
      name === 'email_campaign_start_confirmed' ? { data: { ok: true, started: false, already_started: true, people: 12 } } : { error: { message: 'x' } }
    );
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, people: 12, already: true });
  });

  it('stored content that cannot be drawn is never started', async () => {
    auth.db = campaignDb('draft', () => ({ error: { message: 'no rpc expected' } }), { content: { blocks: [{ kind: 'button', label: 'Ver', link: '' }] } as any });
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('send and schedule go only for the lists the admin confirmed', () => {
  beforeEach(asAdmin);

  const LIST_B = '22222222-2222-4222-8222-222222222223';
  const LIST_C = '22222222-2222-4222-8222-222222222224';

  // A campaign row the database functions read and change, as the database does: the comparison and the change
  // happen in the one call, and a set that differs changes nothing.
  function confirmedDb(storedLists: string[]) {
    const row = { state: 'draft', target_list_ids: [...storedLists], scheduled_at: null as string | null, send_started_at: null as string | null };
    const sameSet = (a: string[], b: string[]) => a.every((id) => b.includes(id)) && b.every((id) => a.includes(id));
    const db = campaignDb(
      'draft',
      (name, args) => {
        if (name !== 'email_campaign_start_confirmed' && name !== 'email_campaign_schedule_confirmed') return { error: { message: 'no rpc expected' } };
        if (!sameSet(row.target_list_ids, args.p_expected_list_ids)) return { data: { ok: false, code: 'lists_changed' } };
        if (name === 'email_campaign_start_confirmed') {
          row.state = 'sending';
          row.send_started_at = args.p_now;
          return { data: { ok: true, started: true, people: 5 } };
        }
        row.state = 'scheduled';
        row.scheduled_at = args.p_at;
        return { data: { ok: true, state: 'scheduled', scheduled_at: args.p_at, people: 5 } };
      },
      { target_list_ids: row.target_list_ids }
    );
    return { db, row };
  }

  const SEND = { name: 'send now', handler: enviar, body: (listIds: unknown) => ({ listIds }) };
  const PLAN = { name: 'schedule', handler: programar, body: (listIds: unknown) => ({ at: '2099-01-01T09:00:00-03:00', listIds }) };

  for (const route of [SEND, PLAN]) {
    it(`${route.name}: the stored lists are the confirmed ones, so it goes`, async () => {
      const { db, row } = confirmedDb([LIST_ID, LIST_B]);
      auth.db = db;
      const result = await call(route.handler, 'POST', { query: Q, body: route.body([LIST_ID, LIST_B]) });
      expect(result.status).toBe(200);
      expect(row.state).toBe(route === SEND ? 'sending' : 'scheduled');
    });

    it(`${route.name}: the same set in another order is accepted`, async () => {
      const { db, row } = confirmedDb([LIST_ID, LIST_B]);
      auth.db = db;
      const result = await call(route.handler, 'POST', { query: Q, body: route.body([LIST_B, LIST_ID]) });
      expect(result.status).toBe(200);
      expect(row.state).toBe(route === SEND ? 'sending' : 'scheduled');
    });

    it(`${route.name}: the stored lists changed: 409 with a plain message, nothing changed`, async () => {
      const { db, row } = confirmedDb([LIST_ID, LIST_C]);
      const before = structuredClone(row);
      auth.db = db;
      const result = await call(route.handler, 'POST', { query: Q, body: route.body([LIST_ID, LIST_B]) });
      expect(result.status).toBe(409);
      expect(result.json).toEqual({ error: 'Las listas de esta campaña cambiaron. Revísalas y vuelve a confirmar.', code: 'lists_changed' });
      expect(row).toEqual(before);
      expect(db.writes()).toEqual([]);
    });

    it(`${route.name}: a subset or a superset of the stored lists is refused too`, async () => {
      for (const sent of [[LIST_ID], [LIST_ID, LIST_B, LIST_C]]) {
        const { db, row } = confirmedDb([LIST_ID, LIST_B]);
        const before = structuredClone(row);
        auth.db = db;
        const result = await call(route.handler, 'POST', { query: Q, body: route.body(sent) });
        expect(result.status).toBe(409);
        expect(row).toEqual(before);
      }
    });

    it.each([
      ['missing', undefined],
      ['empty', []],
      ['not a list', LIST_ID],
      ['not ids', ['lista-a']],
    ])(`${route.name}: a request without the confirmed selection (%s) is refused (400), nothing read or changed`, async (_label, listIds) => {
      const { db, row } = confirmedDb([LIST_ID]);
      const before = structuredClone(row);
      auth.db = db;
      const result = await call(route.handler, 'POST', { query: Q, body: listIds === undefined ? (route === SEND ? {} : { at: '2099-01-01T09:00:00-03:00' }) : route.body(listIds) });
      expect(result.status).toBe(400);
      expect(result.json.error).toBe('Falta la selección de listas que confirmaste. Vuelve a cargar la página y confirma las listas otra vez.');
      expect(db.rpcs).toEqual([]);
      expect(db.writes()).toEqual([]);
      expect(row).toEqual(before);
    });
  }

  it('send now with no body at all is refused (400), never started without the check', async () => {
    const { db } = confirmedDb([LIST_ID]);
    auth.db = db;
    const result = await call(enviar, 'POST', { query: Q });
    expect(result.status).toBe(400);
    expect(db.rpcs).toEqual([]);
  });
});

describe('scheduling, cancelling, stopping, the report, the daily limit', () => {
  beforeEach(asAdmin);

  it('schedule: an unreadable time is refused before anything else', async () => {
    auth.db = campaignDb();
    const result = await call(programar, 'POST', { query: Q, body: { at: 'mañana', listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('schedule: the function with the time; a past time refused plainly', async () => {
    auth.db = campaignDb('draft', (name, args) =>
      name === 'email_campaign_schedule_confirmed' ? { data: args.p_at < args.p_now ? { ok: false, code: 'time_not_in_future' } : { ok: true, scheduled_at: args.p_at, people: 3 } } : { error: {} }
    );
    const later = await call(programar, 'POST', { query: Q, body: { at: '2099-01-01T09:00:00-03:00', listIds: [LIST_ID] } });
    expect(later.status).toBe(200);
    expect(later.json).toEqual({ ok: true, scheduled_at: '2099-01-01T12:00:00.000Z', people: 3 });
    expect(auth.db.rpcs[0].args.p_expected_list_ids).toEqual([LIST_ID]);
    const past = await call(programar, 'POST', { query: Q, body: { at: '2020-01-01T09:00:00Z', listIds: [LIST_ID] } });
    expect(past.status).toBe(422);
    expect(past.json.error).toBe('Elige una fecha y hora que todavía no hayan pasado.');
  });

  it('cancel and stop answer the functions; a refusal is plain', async () => {
    auth.db = campaignDb('draft', (name) =>
      name === 'email_campaign_cancel' ? { data: { ok: false, code: 'not_scheduled' } } : { data: { ok: true, state: 'stopped', already: false, cancelled: 40, in_flight: 100 } }
    );
    const cancel = await call(cancelar, 'POST', { query: Q });
    expect(cancel.status).toBe(409);
    expect(cancel.json.error).toBe('Solo se puede cancelar una campaña programada que todavía no empieza.');
    const stop = await call(detener, 'POST', { query: Q });
    expect(stop.status).toBe(200);
    expect(stop.json).toEqual({ ok: true, already: false, cancelled: 40, in_flight: 100 });
  });

  it('R6: the report is passed through with nothing recomputed', async () => {
    const report = { ok: true, campaign_id: CAMPAIGN_ID, state: 'sending', counts: { people: 10, sent: 4, waiting: 6, opened: 1 }, went_today: 4, daily_limit: 500 };
    auth.db = campaignDb('sending', () => ({ data: report }));
    const result = await call(informe, 'GET', { query: Q });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ report });
  });

  it('the daily limit: read, change, and a value that is not a positive whole number refused', async () => {
    auth.db = campaignDb('draft', (name, args) => (name === 'email_settings_set_daily_limit' ? { data: { ok: true, daily_limit: args.p_daily_limit } } : { error: {} }));
    expect((await call(ajustes, 'GET')).json).toEqual({ daily_limit: 500 });
    expect((await call(ajustes, 'PATCH', { body: { daily_limit: 250 } })).json).toEqual({ daily_limit: 250 });
    for (const bad of [0, -1, 2.5, 'mucho', null]) {
      const result = await call(ajustes, 'PATCH', { body: { daily_limit: bad } });
      expect(result.status).toBe(422);
    }
    expect(auth.db.rpcs).toHaveLength(1);
  });
});

describe('the picture upload', () => {
  beforeEach(asAdmin);

  function multipart(content: Buffer, filename: string) {
    const boundary = '----correosPrueba';
    const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`);
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
    return { body: Buffer.concat([head, content, tail]), type: `multipart/form-data; boundary=${boundary}` };
  }

  async function upload(content: Buffer, filename = 'foto.png') {
    const { body, type } = multipart(content, filename);
    const request = new PassThrough() as any;
    request.method = 'POST';
    request.url = `/api/admin/correos/campanas/${CAMPAIGN_ID}/imagen`;
    request.query = { id: CAMPAIGN_ID };
    request.headers = { 'content-type': type, 'content-length': String(body.length) };
    request.cookies = {};
    const { res } = createMocks();
    const pending = imagen(request, res as never);
    request.end(body);
    await pending;
    return res;
  }

  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a8f50000000049454e44ae426082', 'hex');

  function withStorage() {
    const uploads: { path: string; type: string }[] = [];
    auth.db = campaignDb();
    auth.db.client.storage = {
      from: (bucket: string) => ({
        upload: async (path: string, _buffer: Buffer, options: { contentType: string }) => {
          uploads.push({ path: `${bucket}/${path}`, type: options.contentType });
          return { data: { path }, error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage.example.test/${bucket}/${path}` } }),
      }),
    };
    return uploads;
  }

  it('a real PNG is stored under a random name in the picture store', async () => {
    const uploads = withStorage();
    const res = await upload(PNG, 'mi-foto-original.png');
    expect(res._getStatusCode()).toBe(201);
    expect(uploads).toHaveLength(1);
    expect(uploads[0].type).toBe('image/png');
    expect(uploads[0].path).toMatch(new RegExp(`^email-campaign-images/campanas/${CAMPAIGN_ID}/[0-9a-f-]{36}\\.png$`));
    expect(uploads[0].path).not.toContain('mi-foto-original');
    expect(JSON.parse(res._getData()).url).toBe(`https://storage.example.test/${uploads[0].path}`);
  });

  it('a file that only claims to be a picture (by its name and type) is refused', async () => {
    const uploads = withStorage();
    const res = await upload(Buffer.from('<svg onload="alert(1)"></svg>'), 'foto.png');
    expect(res._getStatusCode()).toBe(422);
    expect(uploads).toEqual([]);
  });

  it('a campaign that has started takes no pictures', async () => {
    const uploads = withStorage();
    auth.db = campaignDb('sending');
    auth.db.client.storage = { from: () => ({ upload: async () => uploads.push({ path: 'x', type: 'x' }) }) };
    const res = await upload(PNG);
    expect(res._getStatusCode()).toBe(409);
    expect(uploads).toEqual([]);
  });
});
