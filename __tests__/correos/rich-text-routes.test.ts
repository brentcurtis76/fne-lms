// @vitest-environment node
/**
 * Release 8, part 8b: rich text through GENERA's campaign routes. The routes hand the host's brand to the checks,
 * so a colour key is judged against GENERA's palette on the sheet. Same stand-ins as campaign-routes.test.ts: the
 * admin check, a recording database, a recording provider SDK. Invented people; no network.
 *
 *   T5  saving (create and save), the unsaved preview, the test send, starting and scheduling refuse a bad rich
 *       body with nothing written, sent or started.
 *   T7  saving keeps a rich body whole (nothing allowed dropped).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { arg, fakeDb, has } from './fake-db';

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
import campana from '../../pages/api/admin/correos/campanas/[id]/index';
import vistaPrevia from '../../pages/api/admin/correos/campanas/[id]/vista-previa';
import prueba from '../../pages/api/admin/correos/campanas/[id]/prueba';
import enviar from '../../pages/api/admin/correos/campanas/[id]/enviar';
import programar from '../../pages/api/admin/correos/campanas/[id]/programar';

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN = { id: 'admin-inventado-1', email: 'admin.inventado@example.test' };
const Q = { id: CAMPAIGN_ID };

const run = (text: string, marks: Record<string, unknown> = {}) => ({ type: 'text', text, ...marks });
/** Every formatting, with GENERA palette keys readable on its white sheet (azul, ocre). */
const RICH = {
  format: 'rich',
  version: 1,
  nodes: [
    { type: 'heading', level: 2, align: 'center', content: [run('Título')] },
    { type: 'heading', level: 3, content: [run('Subtítulo '), run('ocre', { color: 'ocre' })] },
    {
      type: 'paragraph',
      align: 'left',
      content: [
        run('n', { bold: true }),
        run('c', { italic: true }),
        run('s', { size: 'small' }),
        run('l', { size: 'large', color: 'azul' }),
        { type: 'break' },
        run('enlace', { link: 'https://genera.example.test/x' }),
        run('correo', { link: 'mailto:alguien@example.test' }),
      ],
    },
    { type: 'list', items: [[run('uno')], [run('dos', { bold: true })]] },
  ],
};
const GOOD_BLOCKS = [
  { kind: 'text', title: 'Hola', body: RICH },
  { kind: 'text', body: 'Un texto **viejo**.' },
];
/** Gold on white does not read; "rojo" is not a palette key. */
const BAD_BODIES: Array<[string, unknown, string]> = [
  ['an unreadable colour (gold on the white sheet)', { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { color: 'dorado' })] }] }, 'El bloque 1 (texto) usa el color «Dorado», que no se lee sobre su fondo (contraste menor que 4,5 a 1).'],
  ['a colour value', { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { color: '#ff0000' })] }] }, 'El bloque 1 (texto) usa un color que no está en la lista de colores de la marca.'],
  ['an unknown mark', { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { underline: true })] }] }, 'El bloque 1 (texto) tiene un formato de letra que no se reconoce.'],
  ['a javascript: link', { ...RICH, nodes: [{ type: 'paragraph', content: [run('x', { link: 'javascript:alert(1)' })] }] }, 'El bloque 1 (texto) tiene un enlace que no empieza con https://, http:// o mailto:.'],
  ['an unknown node', { ...RICH, nodes: [{ type: 'html', html: '<script>alert(1)</script>' }] }, 'El bloque 1 (texto) tiene una parte que no se reconoce.'],
];

const ROW = {
  id: CAMPAIGN_ID,
  subject: 'Asunto inventado',
  preheader: 'Línea inventada',
  content: { blocks: GOOD_BLOCKS },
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
  return { status: res._getStatusCode(), json };
}

function campaignDb(blocks: unknown[] = GOOD_BLOCKS) {
  const db = fakeDb(
    (record) => {
      if (record.table === 'email_campaigns' && has(record, 'update')) return { data: [{ id: CAMPAIGN_ID }], error: null };
      if (record.table === 'email_campaigns' && has(record, 'insert')) return { data: { id: CAMPAIGN_ID }, error: null };
      if (record.table === 'email_campaigns' && has(record, 'maybeSingle')) return { data: { ...ROW, content: { blocks } }, error: null };
      if (record.table === 'email_lists') return { data: [{ id: LIST_ID, archived_at: null }], error: null };
      return { data: [], error: null };
    },
    () => ({ data: { ok: true, started: true, people: 5, scheduled_at: '2099-01-01T12:00:00Z' }, error: null })
  );
  // The outbound policy reads the admin's schools: none.
  const base = db.client.from;
  db.client.from = (table: string) => {
    if (table === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { school_id: null }, error: null }) }) }) };
    if (table === 'user_roles') {
      const chain: any = { select: () => chain, eq: () => chain, not: async () => ({ data: [], error: null }) };
      return chain;
    }
    return base(table);
  };
  return db;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.example.test');
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa_no_real');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  auth.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  auth.checkIsAdmin.mockResolvedValue({ user: ADMIN, isAdmin: true, error: null });
  sdkSend.mockResolvedValue({ data: { id: 'mensaje-falso-1' }, error: null });
});

describe('saving keeps a rich body whole', () => {
  it('create: the stored blocks are exactly the rich body sent (and the old string beside it)', async () => {
    auth.db = campaignDb();
    const result = await call(campanas, 'POST', { body: { subject: 'Asunto', previewLine: '', blocks: GOOD_BLOCKS, listIds: [LIST_ID] } });
    expect(result.status).toBe(201);
    const insert = auth.db.queries.find((q: any) => q.table === 'email_campaigns' && has(q, 'insert'));
    expect(arg(insert!, 'insert').content).toEqual({ blocks: GOOD_BLOCKS });
  });

  it('save: the same, and version B keeps its own rich body', async () => {
    auth.db = campaignDb();
    const body = {
      subject: 'Asunto',
      previewLine: '',
      blocks: GOOD_BLOCKS,
      listIds: [LIST_ID],
      abtestOn: true,
      subjectB: 'Asunto B',
      previewLineB: '',
      blocksB: [{ kind: 'text', body: RICH }],
      abtestShare: 10,
      abtestWaitHours: 4,
    };
    const result = await call(campana, 'PATCH', { query: Q, body });
    expect(result.status).toBe(200);
    const update = auth.db.queries.find((q: any) => q.table === 'email_campaigns' && has(q, 'update'));
    const written = arg(update!, 'update');
    expect(written.content).toEqual({ blocks: GOOD_BLOCKS });
    expect(written.content_b).toEqual({ blocks: [{ kind: 'text', body: RICH }] });
  });

  it('the unsaved preview draws it, in GENERA colours, storing nothing', async () => {
    auth.db = campaignDb();
    const result = await call(vistaPrevia, 'POST', { query: Q, body: { subject: 'Asunto', previewLine: '', blocks: GOOD_BLOCKS } });
    expect(result.status).toBe(200);
    expect(result.json.html).toContain('<span style="color:#8a5200">ocre</span>');
    expect(result.json.text).toContain('enlace (https://genera.example.test/x)');
    expect(auth.db.writes()).toEqual([]);
  });
});

describe('a bad rich body is refused on save, preview, test, start and schedule', () => {
  it.each(BAD_BODIES)('%s', async (_name, bad, message) => {
    const blocks = [{ kind: 'text', body: bad }];
    const draft = { subject: 'Asunto', previewLine: '', blocks, listIds: [LIST_ID] };

    for (const [handler, method, query] of [[campanas, 'POST', undefined], [campana, 'PATCH', Q], [vistaPrevia, 'POST', Q]] as const) {
      auth.db = campaignDb();
      const result = await call(handler, method, { body: draft, query });
      expect(result.status).toBe(422);
      expect(result.json.error).toBe(message);
      expect(auth.db.writes()).toEqual([]);
    }

    // Stored before the check existed (or written around it): the test send, start and schedule refuse it.
    auth.db = campaignDb(blocks);
    const tested = await call(prueba, 'POST', { query: Q });
    expect(tested.status).toBe(422);
    expect(tested.json.error).toBe(message);
    expect(sdkSend).not.toHaveBeenCalled();

    for (const [handler, body] of [[enviar, { listIds: [LIST_ID] }], [programar, { at: '2099-01-01T09:00:00-03:00', listIds: [LIST_ID] }]] as const) {
      auth.db = campaignDb(blocks);
      const result = await call(handler, 'POST', { query: Q, body });
      expect(result.status).toBe(422);
      expect(result.json.error).toBe(message);
      expect(auth.db.rpcs).toEqual([]);
      expect(auth.db.writes()).toEqual([]);
    }
  });

  it('a good stored rich body starts (the check passes with the brand)', async () => {
    auth.db = campaignDb();
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(200);
  });
});
