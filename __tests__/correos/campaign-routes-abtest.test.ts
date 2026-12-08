// @vitest-environment node
/**
 * Release 4 (the A/B test) at the kit and the admin routes (`pages/api/admin/correos/campanas/**`), with the same
 * stand-ins as `campaign-routes.test.ts`: the admin check (`lib/api-auth`), the database client (a recorder) and the
 * provider SDK (a recording fake). Scenario ids from SCENARIOS-correos-r4.md. Invented people; no network.
 *
 *   A3  the server refuses, in plain Spanish and with nothing stored: A/B on with an empty subject B, a share
 *       outside 1..50 or not whole, a wait outside 1..72 or not whole, any A/B change to a campaign that started.
 *       A/B off stores nothing about B.
 *   A5  starting now with an audience too small for A/B: a plain refusal that offers sending without A/B.
 *   A6  the test send and the preview of version B; refused for a campaign without A/B.
 *   C8  the hand pick: the admin's own id, each refusal its own message.
 *   E   the report's `abtest` object passes through unchanged.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { arg, fakeDb, has } from './fake-db';
import { ABTEST_MIN_PEOPLE, CAMPAIGN_MESSAGES, parseCampaignInput, pickWinner } from '../../lib/correos/campaigns';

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
import informe from '../../pages/api/admin/correos/campanas/[id]/informe';
import ganador from '../../pages/api/admin/correos/campanas/[id]/ganador';

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN = { id: '33333333-3333-4333-8333-333333333333', email: 'admin.inventado@example.test' };
const BLOCKS = [{ kind: 'text', title: 'Hola A', body: 'El texto **A** inventado.' }];
const BLOCKS_B = [{ kind: 'text', title: 'Hola B', body: 'El texto **B** inventado.' }];
const DRAFT = { subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: BLOCKS, listIds: [LIST_ID] };
const AB = { abtestOn: true, subjectB: 'Asunto B inventado', previewLineB: 'Línea B', blocksB: BLOCKS_B, abtestShare: 15, abtestWaitHours: 6 };
const ROW = {
  id: CAMPAIGN_ID,
  subject: 'Asunto A inventado',
  preheader: 'Línea A',
  content: { blocks: BLOCKS },
  state: 'draft',
  target_list_ids: [LIST_ID],
  scheduled_at: null,
  send_started_at: null,
  completed_at: null,
  stopped_at: null,
  cancelled_at: null,
  cancel_reason: null,
  created_at: '2026-12-03T12:00:00Z',
  updated_at: '2026-12-03T12:00:00Z',
  abtest_on: false,
  subject_b: null,
  preheader_b: null,
  content_b: null,
  abtest_share: 10,
  abtest_wait_hours: 4,
  abtest_winner: null,
  abtest_decided_how: null,
  abtest_decided_by: null,
  abtest_decided_at: null,
};
const AB_ROW = { ...ROW, abtest_on: true, subject_b: 'Asunto B inventado', preheader_b: 'Línea B', content_b: { blocks: BLOCKS_B }, abtest_share: 15, abtest_wait_hours: 6 };
const Q = { id: CAMPAIGN_ID };

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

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

/** A database that answers the campaign row (`row`, in `state`), the lists, and the given functions. */
function campaignDb(row: Record<string, unknown> = ROW, rpcAnswer: (name: string, args: any) => any = () => ({ error: { message: 'no rpc expected' } }), updateError: unknown = null) {
  const db = fakeDb((record) => {
    const state = row.state as string;
    if (record.table === 'email_campaigns' && has(record, 'update')) {
      if (updateError) return { data: null, error: updateError };
      // The A/B condition of a save that turns A/B on (`or`): the row must be a draft or already have A/B on.
      if (has(record, 'or') && arg(record, 'or') === 'state.eq.draft,abtest_on.is.true' && !(state === 'draft' || row.abtest_on === true)) return { data: [], error: null };
      return { data: state === 'draft' || state === 'scheduled' ? [{ id: CAMPAIGN_ID }] : [], error: null };
    }
    if (record.table === 'email_campaigns' && has(record, 'insert')) return { data: { id: CAMPAIGN_ID }, error: null };
    if (record.table === 'email_campaigns' && has(record, 'maybeSingle')) return { data: row, error: null };
    if (record.table === 'email_lists') return { data: [{ id: LIST_ID, archived_at: null }], error: null };
    return { data: [], error: null };
  }, rpcAnswer);
  // The outbound policy of the test send reads the admin's schools: none. Release 10: a typed address is looked
  // up by e-mail (the host's rule for addresses and the typed rule): no account has it.
  const base = db.client.from;
  db.client.from = (table: string) => {
    if (table === 'profiles') {
      const chain: any = {
        select: () => chain,
        eq: () => ({ maybeSingle: async () => ({ data: { school_id: null }, error: null }) }),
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

describe('A3: writing the A/B part', () => {
  it('A/B on: the create stores subject B, preview line B, body B, share and wait', async () => {
    auth.db = campaignDb();
    const result = await call(campanas, 'POST', { body: { ...DRAFT, ...AB } });
    expect(result.status).toBe(201);
    const insert = auth.db.queries.find((q: any) => q.table === 'email_campaigns' && has(q, 'insert'));
    expect(arg(insert!, 'insert')).toEqual({
      subject: 'Asunto A inventado',
      preheader: 'Línea A',
      content: { blocks: BLOCKS },
      target_list_ids: [LIST_ID],
      abtest_on: true,
      subject_b: 'Asunto B inventado',
      preheader_b: 'Línea B',
      content_b: { blocks: BLOCKS_B },
      abtest_share: 15,
      abtest_wait_hours: 6,
      created_by: ADMIN.id,
    });
  });

  it('A/B on with "same body as A" (blocksB null) and no share or wait: content_b null, 10 and 4', async () => {
    auth.db = campaignDb();
    await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, abtestOn: true, subjectB: 'Asunto B inventado', blocksB: null } });
    const update = auth.db.queries.find((q: any) => has(q, 'update'));
    expect(arg(update!, 'update')).toMatchObject({ abtest_on: true, subject_b: 'Asunto B inventado', preheader_b: '', content_b: null, abtest_share: 10, abtest_wait_hours: 4 });
  });

  it('A/B off stores nothing about B: every B field cleared, share and wait at 10 and 4', async () => {
    auth.db = campaignDb(AB_ROW);
    const result = await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB, abtestOn: false } });
    expect(result.status).toBe(200);
    const update = auth.db.queries.find((q: any) => has(q, 'update'));
    expect(arg(update!, 'update')).toMatchObject({ abtest_on: false, subject_b: null, preheader_b: null, content_b: null, abtest_share: 10, abtest_wait_hours: 4 });
  });

  it('a request without abtestOn writes exactly what release 3 wrote', async () => {
    auth.db = campaignDb();
    await call(campana, 'PATCH', { query: Q, body: DRAFT });
    const update = auth.db.queries.find((q: any) => has(q, 'update'));
    expect(Object.keys(arg(update!, 'update')).sort()).toEqual(['content', 'preheader', 'subject', 'target_list_ids']);
  });

  it.each([
    ['an empty subject B', { subjectB: '   ' }, CAMPAIGN_MESSAGES.abtestSubjectB],
    ['no subject B at all', { subjectB: undefined }, CAMPAIGN_MESSAGES.abtestSubjectB],
    ['a share of 0', { abtestShare: 0 }, CAMPAIGN_MESSAGES.abtestShareInvalid],
    ['a share of 51', { abtestShare: 51 }, CAMPAIGN_MESSAGES.abtestShareInvalid],
    ['a share that is not whole', { abtestShare: 12.5 }, CAMPAIGN_MESSAGES.abtestShareInvalid],
    ['a share that is not a number', { abtestShare: 'diez' }, CAMPAIGN_MESSAGES.abtestShareInvalid],
    ['a wait of 0 hours', { abtestWaitHours: 0 }, CAMPAIGN_MESSAGES.abtestWaitInvalid],
    ['a wait of 73 hours', { abtestWaitHours: 73 }, CAMPAIGN_MESSAGES.abtestWaitInvalid],
    ['a wait that is not whole', { abtestWaitHours: 1.5 }, CAMPAIGN_MESSAGES.abtestWaitInvalid],
    ['an on/off that is not true or false', { abtestOn: 'sí' }, CAMPAIGN_MESSAGES.abtestOnInvalid],
    ['a body B that cannot be drawn', { blocksB: [{ kind: 'button', label: 'Ver', link: '' }] }, 'Versión B: El bloque 1 (botón) necesita un enlace que empiece con https://, http:// o mailto:.'],
  ])('refuses %s, plain Spanish, nothing stored (create and save)', async (_name, change, message) => {
    auth.db = campaignDb();
    for (const [handler, method, query] of [[campanas, 'POST', undefined], [campana, 'PATCH', Q]] as const) {
      const result = await call(handler, method, { body: { ...DRAFT, ...AB, ...change }, query });
      expect(result.status).toBe(422);
      expect(result.json.error).toBe(message);
      expect(result.json.errors).toContain(message);
    }
    expect(auth.db.writes()).toEqual([]);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('the bounds themselves are accepted (share 1 and 50, wait 1 and 72)', () => {
    for (const [share, wait] of [[1, 1], [50, 72]]) {
      const parsed = parseCampaignInput({ ...DRAFT, ...AB, abtestShare: share, abtestWaitHours: wait });
      expect(parsed.ok).toBe(true);
    }
  });

  it('any A/B change to a campaign that has started: 409 with the plain A/B message, nothing changed', async () => {
    for (const state of ['sending', 'sent', 'stopped']) {
      auth.db = campaignDb({ ...ROW, state });
      const result = await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB } });
      expect(result.status).toBe(409);
      expect(result.json.error).toBe('No se puede cambiar el A/B de una campaña que ya empezó.');
    }
    // The same A/B as stored (only the text changed): the release 3 refusal.
    auth.db = campaignDb({ ...AB_ROW, state: 'sending' });
    const same = await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB } });
    expect(same.status).toBe(409);
    expect(same.json.error).toBe(CAMPAIGN_MESSAGES.notEditable);
  });

  it('turning A/B on for a scheduled campaign without it: 409 with its plain sentence; the update carried the condition', async () => {
    auth.db = campaignDb({ ...ROW, state: 'scheduled' });
    const result = await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB } });
    expect(result.status).toBe(409);
    expect(result.json.error).toBe('Esta campaña ya está programada. Para agregar una prueba A/B, cancela primero la programación.');
    expect(result.json.error).toBe(CAMPAIGN_MESSAGES.abtestScheduledNoAdd);
    const update = auth.db.queries.find((q: any) => has(q, 'update'));
    expect(arg(update!, 'or')).toBe('state.eq.draft,abtest_on.is.true');
    expect(arg(update!, 'in', 1)).toEqual(['draft', 'scheduled']);

    // A scheduled campaign that already has A/B on is still saved; so is one saved without A/B.
    auth.db = campaignDb({ ...AB_ROW, state: 'scheduled' });
    expect((await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB, subjectB: 'Otro asunto B inventado' } })).status).toBe(200);
    auth.db = campaignDb({ ...ROW, state: 'scheduled' });
    expect((await call(campana, 'PATCH', { query: Q, body: DRAFT })).status).toBe(200);
    expect(has(auth.db.queries.find((q: any) => has(q, 'update')), 'or')).toBe(false);
  });

  it('the database\'s own guard (abtest_locked) is answered with the same plain message', async () => {
    auth.db = campaignDb(ROW, undefined, { code: '22023', message: 'email_campaigns: abtest_locked' });
    const result = await call(campana, 'PATCH', { query: Q, body: { ...DRAFT, ...AB } });
    expect(result.status).toBe(409);
    expect(result.json.error).toBe(CAMPAIGN_MESSAGES.abtestLocked);
  });

  it('reading one gives the A/B part back as the form writes it', async () => {
    auth.db = campaignDb({ ...AB_ROW, abtest_winner: 'B', abtest_decided_how: 'hand', abtest_decided_by: ADMIN.id, abtest_decided_at: '2026-12-03T16:00:00Z' });
    const result = await call(campana, 'GET', { query: Q });
    expect(result.json.campaign).toMatchObject({
      abtestOn: true,
      subjectB: 'Asunto B inventado',
      previewLineB: 'Línea B',
      blocksB: BLOCKS_B,
      abtestShare: 15,
      abtestWaitHours: 6,
      abtest_on: true,
      abtest_winner: 'B',
      abtest_decided_how: 'hand',
      abtest_decided_by: ADMIN.id,
    });
    auth.db = campaignDb();
    expect((await call(campana, 'GET', { query: Q })).json.campaign).toMatchObject({ abtestOn: false, subjectB: null, blocksB: null, abtestShare: 10, abtestWaitHours: 4 });
  });
});

describe('A5: starting now with an audience too small for A/B', () => {
  it('a plain refusal that says so and offers sending without A/B; nothing is sent', async () => {
    auth.db = campaignDb(AB_ROW, (name) => (name === 'email_campaign_start_confirmed' ? { data: { ok: false, code: 'ab_too_small', people: 1 } } : { error: { message: 'x' } }));
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.abTooSmall, code: 'ab_too_small' });
    expect(result.json.error).toMatch(/demasiado pequeña para una prueba A\/B/);
    expect(result.json.error).toMatch(/sin A\/B/);
    expect(auth.db.rpcs.map((r: any) => r.name)).toEqual(['email_campaign_start_confirmed']);
    expect(auth.db.writes()).toEqual([]);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('an A/B campaign whose stored version B cannot be drawn is never started', async () => {
    auth.db = campaignDb({ ...AB_ROW, content_b: { blocks: [{ kind: 'button', label: 'Ver', link: '' }] } });
    const result = await call(enviar, 'POST', { query: Q, body: { listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(result.json.error).toMatch(/^Versión B: /);
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('Release 5: scheduling an A/B campaign whose audience is too small is refused like the start', () => {
  const AT = '2099-12-01T09:00:00-03:00';
  const SCHEDULED = { data: { ok: true, scheduled_at: '2099-12-01T12:00:00.000Z', people: 2 } };
  /** The count answers `people` (or fails), the schedule succeeds. */
  const answers = (people: number | 'error') => (name: string) => {
    if (name === 'email_campaign_audience_count') return people === 'error' ? { data: null, error: { message: 'x' } } : { data: people, error: null };
    if (name === 'email_campaign_schedule_confirmed') return SCHEDULED;
    return { error: { message: 'no rpc expected' } };
  };
  const rpcNames = () => auth.db.rpcs.map((r: any) => r.name);

  it('the minimum is the database\'s: two people', () => {
    expect(ABTEST_MIN_PEOPLE).toBe(2);
  });

  it('one person: 422 ab_too_small with the start\'s own message; nothing scheduled', async () => {
    auth.db = campaignDb(AB_ROW, answers(1));
    const result = await call(programar, 'POST', { query: Q, body: { at: AT, listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.abTooSmall, code: 'ab_too_small' });
    expect(rpcNames()).toEqual(['email_campaign_audience_count']);
    expect(auth.db.rpcs[0].args.p_list_ids).toEqual([LIST_ID]);
    expect(auth.db.writes()).toEqual([]);
  });

  it('at the minimum (two people): counted, then scheduled', async () => {
    auth.db = campaignDb(AB_ROW, answers(ABTEST_MIN_PEOPLE));
    const result = await call(programar, 'POST', { query: Q, body: { at: AT, listIds: [LIST_ID] } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, scheduled_at: '2099-12-01T12:00:00.000Z', people: 2 });
    expect(rpcNames()).toEqual(['email_campaign_audience_count', 'email_campaign_schedule_confirmed']);
  });

  it('nobody at all is left to the database\'s own «nobody» refusal (not called too small)', async () => {
    auth.db = campaignDb(AB_ROW, (name) =>
      name === 'email_campaign_audience_count' ? { data: 0, error: null } : name === 'email_campaign_schedule_confirmed' ? { data: { ok: false, code: 'nobody' } } : { error: { message: 'x' } }
    );
    const result = await call(programar, 'POST', { query: Q, body: { at: AT, listIds: [LIST_ID] } });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ error: CAMPAIGN_MESSAGES.nobody });
  });

  it('a campaign without a test: no count is asked for, scheduled as before', async () => {
    auth.db = campaignDb(ROW, answers(1));
    const result = await call(programar, 'POST', { query: Q, body: { at: AT, listIds: [LIST_ID] } });
    expect(result.status).toBe(200);
    expect(rpcNames()).toEqual(['email_campaign_schedule_confirmed']);
  });

  it('a count that fails refuses (500), nothing scheduled', async () => {
    auth.db = campaignDb(AB_ROW, answers('error'));
    const result = await call(programar, 'POST', { query: Q, body: { at: AT, listIds: [LIST_ID] } });
    expect(result.status).toBe(500);
    expect(rpcNames()).toEqual(['email_campaign_audience_count']);
    expect(auth.db.writes()).toEqual([]);
  });
});

describe('A6: the test send and the preview of version B', () => {
  /** Release 10: the record of tests answers (a claim granted, the outcome written); nothing else may be called. */
  const testRpc = (name: string) =>
    name === 'email_test_send_claim' ? { data: { ok: true, id: 'entrada-1' } } : name === 'email_test_send_outcome' ? { data: true } : { error: { message: 'no rpc expected' } };
  const TYPED = 'otra.persona@correos-prueba.invalid';

  it('version B: subject B and body B, to the admin\'s own address when no `to` is given', async () => {
    auth.db = campaignDb(AB_ROW, testRpc);
    const result = await call(prueba, 'POST', { query: Q, body: { version: 'B', cc: TYPED } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: ADMIN.email });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const sent = sdkSend.mock.calls[0][0];
    expect(sent.to).toBe(ADMIN.email);
    expect(sent.subject).toBe('[PRUEBA] Asunto B inventado');
    expect(sent.text).toContain('Hola B');
    expect(sent.text).not.toContain('Hola A');
    expect(JSON.stringify(sdkSend.mock.calls)).not.toContain('correos-prueba.invalid');
    expect(auth.db.rpcs.map((r) => r.name)).toEqual(['email_test_send_claim', 'email_test_send_outcome']);
    expect(auth.db.writes()).toEqual([]);
  });

  it('R10 P15: version B to a typed address: the chosen version, to exactly that address', async () => {
    auth.db = campaignDb(AB_ROW, testRpc);
    const result = await call(prueba, 'POST', { query: Q, body: { version: 'B', to: TYPED } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: TYPED });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const sent = sdkSend.mock.calls[0][0];
    expect(sent.to).toBe(TYPED);
    expect(sent.subject).toBe('[PRUEBA] Asunto B inventado');
    expect(sent.text).toContain('Hola B');
    expect(auth.db.rpcs[0].args).toMatchObject({ p_destination: 'typed_address' });
    expect(auth.db.writes()).toEqual([]);
  });

  it('version B with "same body as A": subject B and A\'s body', async () => {
    auth.db = campaignDb({ ...AB_ROW, content_b: null }, testRpc);
    await call(prueba, 'POST', { query: Q, body: { version: 'B' } });
    const sent = sdkSend.mock.calls[0][0];
    expect(sent.subject).toBe('[PRUEBA] Asunto B inventado');
    expect(sent.text).toContain('Hola A');
  });

  it('no version, or A: version A as in release 3', async () => {
    auth.db = campaignDb(AB_ROW, testRpc);
    await call(prueba, 'POST', { query: Q });
    await call(prueba, 'POST', { query: Q, body: { version: 'A' } });
    expect(sdkSend.mock.calls.map((c) => c[0].subject)).toEqual(['[PRUEBA] Asunto A inventado', '[PRUEBA] Asunto A inventado']);
  });

  it('version B of a campaign without A/B: refused in plain Spanish, nothing sent; a version that is not A or B: 422', async () => {
    auth.db = campaignDb(ROW);
    const b = await call(prueba, 'POST', { query: Q, body: { version: 'B' } });
    expect(b.status).toBe(409);
    expect(b.json).toEqual({ error: CAMPAIGN_MESSAGES.testNotAbtest, code: 'not_abtest' });
    const c = await call(prueba, 'POST', { query: Q, body: { version: 'C' } });
    expect(c.status).toBe(422);
    expect(c.json.error).toBe(CAMPAIGN_MESSAGES.versionInvalid);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('the preview takes the same choice: ?version=B draws the saved version B; B without A/B is refused', async () => {
    auth.db = campaignDb(AB_ROW);
    const b = await call(vistaPrevia, 'GET', { query: { ...Q, version: 'B' } });
    expect(b.status).toBe(200);
    expect(b.json.subject).toBe('Asunto B inventado');
    expect(b.json.text).toContain('Hola B');
    const a = await call(vistaPrevia, 'GET', { query: Q });
    expect(a.json.subject).toBe('Asunto A inventado');
    auth.db = campaignDb(ROW);
    const refused = await call(vistaPrevia, 'GET', { query: { ...Q, version: 'B' } });
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe('not_abtest');
    const wrong = await call(vistaPrevia, 'POST', { query: Q, body: { ...DRAFT, version: 'Z' } });
    expect(wrong.status).toBe(422);
    expect(auth.db.writes()).toEqual([]);
  });
});

describe('C8: the hand pick', () => {
  it('POST { version }: the pick function with the admin\'s own profile id (never from the request)', async () => {
    auth.db = campaignDb(AB_ROW, (name) =>
      name === 'email_campaign_abtest_pick' ? { data: { ok: true, winner: 'B', how: 'hand', rest_released: 9600, campaign_state: 'sending' } } : { error: { message: 'x' } }
    );
    const result = await call(ganador, 'POST', { query: Q, body: { version: 'B', adminId: 'otro-admin', p_admin_id: 'otro-admin' } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, winner: 'B', how: 'hand', rest_released: 9600, campaign_state: 'sending' });
    expect(auth.db.rpcs).toHaveLength(1);
    const [{ name, args }] = auth.db.rpcs;
    expect(name).toBe('email_campaign_abtest_pick');
    expect(args).toMatchObject({ p_campaign_id: CAMPAIGN_ID, p_version: 'B', p_admin_id: ADMIN.id });
    expect(typeof args.p_now).toBe('string');
  });

  it.each([
    ['campaign_not_found', 404, CAMPAIGN_MESSAGES.notFound],
    ['not_abtest', 409, CAMPAIGN_MESSAGES.notAbtest],
    ['already_decided', 409, CAMPAIGN_MESSAGES.pickAlreadyDecided],
    ['stopped', 409, CAMPAIGN_MESSAGES.pickStopped],
    ['not_started', 409, CAMPAIGN_MESSAGES.pickNotStarted],
    ['closed', 409, CAMPAIGN_MESSAGES.pickClosed],
  ])('refusal %s: %s with its own plain message', async (code, status, message) => {
    auth.db = campaignDb(AB_ROW, () => ({ data: { ok: false, code, ...(code === 'already_decided' ? { winner: 'A', how: 'clicks' } : {}), ...(code === 'not_started' ? { state: 'draft' } : {}) } }));
    const result = await call(ganador, 'POST', { query: Q, body: { version: 'A' } });
    expect(result.status).toBe(status);
    expect(result.json.error).toBe(message);
    expect(result.json.code).toBe(code);
    if (code === 'already_decided') expect(result.json).toMatchObject({ winner: 'A', how: 'clicks' });
  });

  it('the six refusal messages are all different', () => {
    const messages = [CAMPAIGN_MESSAGES.notFound, CAMPAIGN_MESSAGES.notAbtest, CAMPAIGN_MESSAGES.pickAlreadyDecided, CAMPAIGN_MESSAGES.pickStopped, CAMPAIGN_MESSAGES.pickNotStarted, CAMPAIGN_MESSAGES.pickClosed];
    expect(new Set(messages).size).toBe(6);
  });

  it.each([['C'], ['b'], [undefined], [1]])('a version that is not exactly A or B (%s): 422, nothing called', async (version) => {
    auth.db = campaignDb(AB_ROW);
    const result = await call(ganador, 'POST', { query: Q, body: { version } });
    expect(result.status).toBe(422);
    expect(result.json.error).toBe(CAMPAIGN_MESSAGES.versionInvalid);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('the database\'s argument error (version_invalid) is the same plain 422; another error a 500', async () => {
    const answers = [{ error: { code: '22023', message: 'email_campaign_abtest_pick: version_invalid' } }, { error: { code: '08006', message: 'lost' } }];
    const db = fakeDb(undefined, () => answers.shift() as any);
    const now = new Date('2026-12-03T16:00:00Z');
    expect(await pickWinner(db.client, CAMPAIGN_ID, 'A', ADMIN.id, now)).toMatchObject({ ok: false, status: 422, code: 'version_invalid' });
    expect(await pickWinner(db.client, CAMPAIGN_ID, 'A', ADMIN.id, now)).toMatchObject({ ok: false, status: 500 });
  });

  it('GET is not accepted (405), nothing done', async () => {
    auth.db = campaignDb(AB_ROW);
    const result = await call(ganador, 'GET', { query: Q });
    expect(result.status).toBe(405);
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('E: the report passes the database\'s abtest object on unchanged', () => {
  it('every key of abtest, as the database answered it', async () => {
    const slice = { people: 1200, sent: 1200, delivered: 1190, opened: 400, clicked: 49, bounced: 10, bounced_permanent: 8, complained: 0, unsubscribed: 3, skipped: 0, skipped_by_reason: { erased: 0, blocked: 0, left_all: 0, left_lists: 0, policy: 0 }, failed: 0, unknown: 0, cancelled: 0, waiting: 0, in_flight: 0, went_today_campaign: 0 };
    const report = {
      ok: true,
      campaign_id: CAMPAIGN_ID,
      state: 'sending',
      counts: { people: 12000, sent: 2400 },
      abtest: {
        share: 10,
        wait_hours: 4,
        phase: 'decided',
        decision_due_at: null,
        winner: 'B',
        decided_how: 'clicks',
        decided_at: '2026-12-03T20:00:00Z',
        decided_by: null,
        numbers: { A: { sent: 1200, delivered: 1190, clicked: 35, opened: 380 }, B: { sent: 1200, delivered: 1190, clicked: 49, opened: 400 }, compared: 'clicks' },
        slices: { test_a: slice, test_b: slice, rest: { ...slice, people: 9600 } },
      },
      went_today: 2400,
      daily_limit: 100000,
    };
    auth.db = campaignDb(AB_ROW, () => ({ data: report }));
    const result = await call(informe, 'GET', { query: Q });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ report });
  });
});

describe('E2 (release 4, screens part): the name of who picked by hand, added by the report route', () => {
  beforeEach(asAdminForName);

  function asAdminForName() {
    auth.checkIsAdmin.mockResolvedValue({ user: ADMIN, isAdmin: true, error: null });
  }

  const PICKER = '44444444-4444-4444-8444-444444444444';
  const handReport = (decidedBy: string | null) => ({
    ok: true,
    campaign_id: CAMPAIGN_ID,
    state: 'sending',
    counts: { people: 30, sent: 6 },
    abtest: { share: 10, wait_hours: 4, phase: 'decided', decision_due_at: null, winner: 'B', decided_how: 'hand', decided_at: '2026-12-03T20:00:00Z', decided_by: decidedBy, numbers: null, slices: {} },
    went_today: 6,
    daily_limit: 500,
  });

  function nameDb(report: unknown, profile: { data: unknown; error: unknown }) {
    const db = campaignDb(AB_ROW, () => ({ data: report }));
    const lookups: { columns: string; id: unknown }[] = [];
    const base = db.client.from;
    db.client.from = (table: string) => {
      if (table === 'profiles') {
        return {
          select: (columns: string) => ({
            eq: (_column: string, id: unknown) => ({
              maybeSingle: async () => {
                lookups.push({ columns, id });
                return profile;
              },
            }),
          }),
        };
      }
      return base(table);
    };
    return { db, lookups };
  }

  it('a hand pick: the report unchanged, plus decided_by_name (first and last name); never the address', async () => {
    const report = handReport(PICKER);
    const { db, lookups } = nameDb(report, { data: { first_name: 'Ana', last_name: 'Inventada', name: null }, error: null });
    auth.db = db;
    const result = await call(informe, 'GET', { query: Q });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ report, decided_by_name: 'Ana Inventada' });
    expect(lookups).toEqual([{ columns: 'first_name, last_name, name', id: PICKER }]);
    expect(lookups[0].columns).not.toContain('email');
  });

  it('only the full name known: that; a missing profile, a failed lookup or a name that is an address: null', async () => {
    for (const [profile, expected] of [
      [{ data: { first_name: null, last_name: null, name: 'Ana Inventada' }, error: null }, 'Ana Inventada'],
      [{ data: null, error: null }, null],
      [{ data: null, error: { message: 'falla inventada' } }, null],
      [{ data: { first_name: 'ana@example.test', last_name: null, name: null }, error: null }, null],
    ] as const) {
      const report = handReport(PICKER);
      auth.db = nameDb(report, profile as { data: unknown; error: unknown }).db;
      const result = await call(informe, 'GET', { query: Q });
      expect(result.status).toBe(200);
      expect(result.json).toEqual({ report, decided_by_name: expected });
    }
  });

  it('no hand pick: no lookup and no extra key', async () => {
    const report = { ...handReport(null), abtest: { ...handReport(null).abtest, decided_how: 'clicks' } };
    const { db, lookups } = nameDb(report, { data: { first_name: 'Ana' }, error: null });
    auth.db = db;
    const result = await call(informe, 'GET', { query: Q });
    expect(result.json).toEqual({ report });
    expect(lookups).toHaveLength(0);
  });
});
