// @vitest-environment node
/**
 * Release 8, part 8d1 (E2, E3, E5, E7, E8): `POST /api/admin/correos/campanas/vista-previa-viva`, the editor's
 * live email for an email that may not be saved. Through GENERA's real host and brand; the stand-ins are the
 * admin check (`lib/api-auth`) and a database client whose every method is a mock that must never be called.
 * Invented content and people; no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { fakeDb } from './fake-db';

const { auth } = vi.hoisted(() => ({
  auth: { checkIsAdmin: vi.fn(), getForcedPasswordChangeVerdict: vi.fn(), db: null as any },
}));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: auth.checkIsAdmin,
  getForcedPasswordChangeVerdict: auth.getForcedPasswordChangeVerdict,
  createServiceRoleClient: () => auth.db,
}));

import viva, { config } from '../../pages/api/admin/correos/campanas/vista-previa-viva';
import campanas from '../../pages/api/admin/correos/campanas/index';
import vistaPrevia from '../../pages/api/admin/correos/campanas/[id]/vista-previa';
import { LIVE_PREVIEW_LIMIT } from '../../lib/correos-host/admin-route';
import { GMAIL_CLIP_BYTES, measureEmailHtml } from '../../lib/correos';

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

const BASE = 'https://genera.example.test';
const ADMIN = { id: 'admin-inventado-1', email: 'admin.inventado@example.test' };
const DOCENTE = { id: 'docente-inventada-1', email: 'docente.inventada@example.test' };

/** A database client whose every entry point is a mock: the live preview must call none of them. */
function untouchableDb() {
  const fail = () => {
    throw new Error('the live preview must not touch the database');
  };
  return { from: vi.fn(fail), rpc: vi.fn(fail), schema: vi.fn(fail), storage: { from: vi.fn(fail) } };
}

function expectDbUntouched() {
  expect(auth.db.from).not.toHaveBeenCalled();
  expect(auth.db.rpc).not.toHaveBeenCalled();
  expect(auth.db.schema).not.toHaveBeenCalled();
  expect(auth.db.storage.from).not.toHaveBeenCalled();
}

async function call(handler: Handler, method: string, body?: unknown, options: { address?: string; query?: Record<string, string> } = {}) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: method as any,
    url: '/api/admin/correos/campanas/vista-previa-viva',
    query: options.query ?? {},
    headers: { 'content-type': 'application/json', 'x-forwarded-for': options.address ?? '198.51.100.10' },
    body: body as any,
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
  return { status: res._getStatusCode(), json, raw: text, headers: res._getHeaders() };
}

function signedInAs(user: { id: string; email: string } | null, isAdmin: boolean) {
  auth.checkIsAdmin.mockResolvedValue({ user, isAdmin, error: null });
}

const run = (text: string, marks: Record<string, unknown> = {}) => ({ type: 'text', text, ...marks });
const RICH = {
  format: 'rich',
  version: 1,
  nodes: [
    { type: 'heading', level: 2, align: 'center', content: [run('Título vivo')] },
    { type: 'paragraph', content: [run('negrita', { bold: true }), run(' y '), run('ocre', { color: 'ocre' }), run(' con '), run('enlace', { link: `${BASE}/x` })] },
    { type: 'list', items: [[run('uno')], [run('dos')]] },
  ],
};

const VALID: Array<[string, unknown[]]> = [
  [
    'the old kinds',
    [
      { kind: 'text', title: 'Hola', body: 'Un texto **viejo** con [enlace](https://genera.example.test/viejo).' },
      { kind: 'picture', url: `${BASE}/foto.png`, description: 'Una foto inventada', link: `${BASE}/foto` },
      { kind: 'button', label: 'Inscribirse', link: `${BASE}/inscripcion` },
    ],
  ],
  ['a rich body', [{ kind: 'text', title: 'Rico', body: RICH }]],
  ['a header picture', [{ kind: 'header-picture', url: `${BASE}/cabecera.png`, description: 'Patio inventado' }]],
  [
    'two columns',
    [
      {
        kind: 'columns',
        left: { picture: { url: `${BASE}/izq.png`, description: 'Izquierda' }, text: 'Texto izquierdo.' },
        right: { text: RICH, button: { label: 'Ver', link: `${BASE}/ver` } },
        background: 'papel',
      },
    ],
  ],
  ['a divider', [{ kind: 'text', body: 'Antes.' }, { kind: 'divider' }, { kind: 'text', body: 'Después.' }]],
  ['a spacer', [{ kind: 'text', body: 'Antes.' }, { kind: 'spacer', height: 'large' }]],
  ['a highlighted box', [{ kind: 'highlight', body: 'Importante: **mañana** no hay clases.', background: 'azul' }]],
];

const INVALID: Array<[string, Record<string, unknown>]> = [
  ['an empty subject', { subject: '   ', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] }],
  ['a javascript: link', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { link: 'javascript:alert(1)' })] }] } }] }],
  ['a javascript: button', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'button', label: 'Clic', link: 'javascript:alert(1)' }] }],
  ['an unknown kind', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'html', html: '<script>alert(1)</script>' }] }],
  ['an unreadable colour (gold on the white sheet)', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { color: 'dorado' })] }] } }] }],
  ['a subject too long', { subject: 'A'.repeat(500), previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] }],
];

let logs: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', BASE);
  auth.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  auth.db = untouchableDb();
  signedInAs(ADMIN, true);
  logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name));
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const spy of logs) spy.mockRestore();
});

describe('E8: who gets in', () => {
  it('a visitor gets 401, a docente 403, with the same bodies as the other Correos routes; nothing touched', async () => {
    signedInAs(null, false);
    const visitor = await call(viva, 'POST', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] });
    expect(visitor.status).toBe(401);
    expect(visitor.json).toEqual({ error: 'Debes iniciar sesión' });

    signedInAs(DOCENTE, false);
    const docente = await call(viva, 'POST', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] });
    expect(docente.status).toBe(403);
    expect(docente.json).toEqual({ error: 'Solo administradores' });

    // The same bodies as the saved preview route gives them.
    signedInAs(null, false);
    expect((await call(vistaPrevia, 'POST', {}, { query: { id: 'x' } })).json).toEqual(visitor.json);
    signedInAs(DOCENTE, false);
    expect((await call(vistaPrevia, 'POST', {}, { query: { id: 'x' } })).json).toEqual(docente.json);
    expectDbUntouched();
  });

  it('GET (and every other method) is 405', async () => {
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
      const result = await call(viva, method);
      expect(result.status).toBe(405);
      expect(result.headers.allow).toBe('POST');
    }
    expectDbUntouched();
  });
});

describe('E2, E3: a new email is drawn, nothing is stored', () => {
  it.each(VALID)('%s: 200 with html, text, bytes and tooLarge false; the database is never called', async (_name, blocks) => {
    const result = await call(viva, 'POST', { subject: '  Asunto vivo  ', previewLine: 'Línea viva', blocks });
    expect(result.status).toBe(200);
    expect(Object.keys(result.json).sort()).toEqual(['bytes', 'html', 'subject', 'text', 'tooLarge']);
    expect(result.json.subject).toBe('Asunto vivo');
    expect(result.json.html).toContain('<html');
    expect(result.json.html).toContain(`${BASE}/logos/correos-logo-gold.png`);
    // The person's own links, with the placeholder token and send id (the same length as a real person's).
    expect(result.json.html).toContain(`${BASE}/api/boletin/baja?t=00000000-0000-4000-8000-000000000000&amp;s=00000000-0000-4000-8000-000000000001`);
    expect(typeof result.json.text).toBe('string');
    expect(result.json.text.length).toBeGreaterThan(0);
    expect(result.json.bytes).toBe(measureEmailHtml(result.json.html).bytes);
    expect(result.json.tooLarge).toBe(false);
    expect(result.headers['cache-control']).toBe('no-store');
    expectDbUntouched();
    // Nothing of the content is logged.
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });

  it('the rich body is drawn in GENERA colours', async () => {
    const result = await call(viva, 'POST', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: RICH }] });
    expect(result.json.html).toContain('<span style="color:#8a5200">ocre</span>');
    expect(result.json.text).toContain(`enlace (${BASE}/x)`);
  });

  it('it names no campaign: an id in the query or the body changes nothing, and no other field is read', async () => {
    const content = { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] };
    const plain = await call(viva, 'POST', content);
    const extra = await call(viva, 'POST', { ...content, id: '11111111-1111-4111-8111-111111111111', listIds: ['nada'], abtestOn: 'quizás' }, { query: { id: 'x' } });
    expect(extra.status).toBe(200);
    expect(extra.json).toEqual(plain.json);
    expectDbUntouched();
  });

  it('a large email answers tooLarge true and is still drawn (a warning, not a refusal)', async () => {
    const long = 'Un párrafo largo de prueba, con letras como ñ y á. '.repeat(380); // about 19,000 characters
    const blocks = Array.from({ length: 6 }, () => ({ kind: 'text', body: long }));
    const result = await call(viva, 'POST', { subject: 'Asunto', previewLine: '', blocks });
    expect(result.status).toBe(200);
    expect(result.json.bytes).toBeGreaterThan(GMAIL_CLIP_BYTES);
    expect(result.json.tooLarge).toBe(true);
    expect(result.json.html.length).toBeGreaterThan(0);
  });

  it('the body limit is 1 MB, the same as saving (Next refuses a larger body with 413 before the route runs)', () => {
    expect(config).toEqual({ api: { bodyParser: { sizeLimit: '1mb' } } });
  });
});

describe('E5, C3: what saving refuses, the live preview refuses, with the same errors', () => {
  it.each(INVALID)('%s: 422 { error, errors } as saving gives them; nothing drawn, nothing touched', async (_name, body) => {
    const live = await call(viva, 'POST', body);
    expect(live.status).toBe(422);
    expect(live.raw).not.toMatch(/<html|<!DOCTYPE/i);
    expect(Object.keys(live.json).sort()).toEqual(['error', 'errors']);
    expect(live.json.errors.length).toBeGreaterThan(0);
    expect(live.json.error).toBe(live.json.errors[0]);
    expectDbUntouched();

    // Saving the same three fields (the create route, through its own recording database).
    const saveDb = fakeDb();
    auth.db = saveDb.client;
    const saved = await call(campanas, 'POST', body);
    expect(saved.status).toBe(422);
    expect(live.json).toEqual(saved.json);
    expect(saveDb.writes()).toEqual([]);
  });
});

describe('E8: the limit, per signed-in admin', () => {
  const content = { subject: 'Asunto', previewLine: '', blocks: [] }; // refused fast (422); the limit counts it all the same

  it(`the ${LIVE_PREVIEW_LIMIT.limit + 1}st call in the window is 429 with Retry-After; another admin at the same address is not refused`, async () => {
    expect(LIVE_PREVIEW_LIMIT).toEqual({ limit: 120, windowMs: 60_000 });
    const address = '198.51.100.21';
    signedInAs({ id: 'admin-limite-1', email: 'admin.limite1@example.test' }, true);
    for (let i = 0; i < LIVE_PREVIEW_LIMIT.limit; i += 1) {
      const allowed = await call(viva, 'POST', content, { address });
      expect(allowed.status).toBe(422);
    }
    const refused = await call(viva, 'POST', content, { address });
    expect(refused.status).toBe(429);
    const retryAfter = Number(refused.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(refused.raw).not.toMatch(/<html/i);
    expectDbUntouched();

    signedInAs({ id: 'admin-limite-2', email: 'admin.limite2@example.test' }, true);
    const other = await call(viva, 'POST', { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }] }, { address });
    expect(other.status).toBe(200);
  });

  it('refused visitors and non-admins use up no admin allowance', async () => {
    const address = '198.51.100.22';
    signedInAs(DOCENTE, false);
    for (let i = 0; i < LIVE_PREVIEW_LIMIT.limit + 10; i += 1) expect((await call(viva, 'POST', content, { address })).status).toBe(403);
    signedInAs(null, false);
    for (let i = 0; i < 10; i += 1) expect((await call(viva, 'POST', content, { address })).status).toBe(401);

    signedInAs({ id: 'admin-limite-3', email: 'admin.limite3@example.test' }, true);
    for (let i = 0; i < LIVE_PREVIEW_LIMIT.limit; i += 1) expect((await call(viva, 'POST', content, { address })).status).toBe(422);
    expect((await call(viva, 'POST', content, { address })).status).toBe(429);
  });

  it('a route that asks for no limit is unchanged: no limiter headers, never 429', async () => {
    const saveDb = fakeDb();
    auth.db = saveDb.client;
    const address = '198.51.100.23';
    signedInAs({ id: 'admin-limite-4', email: 'admin.limite4@example.test' }, true);
    for (let i = 0; i < LIVE_PREVIEW_LIMIT.limit + 5; i += 1) {
      const result = await call(campanas, 'POST', { subject: '', previewLine: '', blocks: [] }, { address });
      expect(result.status).toBe(422);
      expect(result.headers['x-ratelimit-limit']).toBeUndefined();
    }
  });
});

describe('E7: the saved preview route gives the same two fields, GET and POST', () => {
  const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
  const ROW = {
    id: CAMPAIGN_ID,
    subject: 'Asunto guardado',
    preheader: 'Línea guardada',
    content: { blocks: [{ kind: 'text', body: 'Hola guardado.' }] },
    state: 'draft',
    target_list_ids: [],
    scheduled_at: null,
    send_started_at: null,
    completed_at: null,
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    created_at: '2026-11-25T12:00:00Z',
    updated_at: '2026-11-25T12:00:00Z',
  };

  it('GET (saved) and POST (not saved) answer { subject, html, text, bytes, tooLarge }', async () => {
    const db = fakeDb((record) => (record.table === 'email_campaigns' ? { data: ROW, error: null } : { data: [], error: null }));
    auth.db = db.client;
    const got = await call(vistaPrevia, 'GET', undefined, { query: { id: CAMPAIGN_ID } });
    expect(got.status).toBe(200);
    expect(Object.keys(got.json).sort()).toEqual(['bytes', 'html', 'subject', 'text', 'tooLarge']);
    expect(got.json).toMatchObject({ subject: 'Asunto guardado', bytes: measureEmailHtml(got.json.html).bytes, tooLarge: false });

    const posted = await call(vistaPrevia, 'POST', { subject: 'Otro asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola.' }] }, { query: { id: CAMPAIGN_ID } });
    expect(posted.status).toBe(200);
    expect(Object.keys(posted.json).sort()).toEqual(['bytes', 'html', 'subject', 'text', 'tooLarge']);
    expect(posted.json).toMatchObject({ subject: 'Otro asunto', bytes: measureEmailHtml(posted.json.html).bytes, tooLarge: false });
    // The saved preview asks for no limit.
    expect(posted.headers['x-ratelimit-limit']).toBeUndefined();
    expect(db.writes()).toEqual([]);
  });
});
