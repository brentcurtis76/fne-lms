// @vitest-environment node
/**
 * Diseño 2027, release 1: the notice dispatcher (lib/diseno/notices/dispatch.ts) against an in-memory ledger that
 * follows the committed functions of 20261211100100_diseno_notice_ledger.sql (verdicts send / defer / final /
 * stop; every email answer final; a sealed email never called again). Invented people; fakes only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createInAppNotification: vi.fn(),
  getNotificationPreference: vi.fn(),
  resolveEmailChannel: vi.fn(),
  authorizeUserEmail: vi.fn(),
  deliverOutboundEmail: vi.fn(),
  resolveSender: vi.fn(),
  captureOutboundEmail: vi.fn(),
}));

vi.mock('../../../lib/notificationService', () => ({
  default: {
    generateIdempotencyKey: (eventType: string, occurrence: string, userId: string) => `notif-${eventType}|${occurrence}|${userId}`,
    getNotificationPreference: mocks.getNotificationPreference,
    resolveEmailChannel: mocks.resolveEmailChannel,
    createInAppNotification: mocks.createInAppNotification,
  },
}));
vi.mock('../../../lib/email/outbound-policy', () => ({ authorizeUserEmail: mocks.authorizeUserEmail }));
// `isDeliveryConfigured` and `outboxPath` are the real ones, read from the (stubbed) environment.
vi.mock('../../../lib/email/provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/email/provider')>();
  return {
    isDeliveryConfigured: actual.isDeliveryConfigured,
    deliverOutboundEmail: mocks.deliverOutboundEmail,
    resolveSender: mocks.resolveSender,
  };
});
vi.mock('../../../lib/email/outbox', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/email/outbox')>();
  return { outboxPath: actual.outboxPath, captureOutboundEmail: mocks.captureOutboundEmail };
});
vi.mock('../../../lib/email/notifications', () => ({
  platformPath: (path: string) => path,
  buildNotificationEmail: ({ title, description, url }: { title: string; description: string; url: string }) => ({
    subject: title,
    html: `<h1>${title}</h1><p>${description}</p><a href="${url}">Ver en Genera</a>`,
  }),
}));
vi.mock('../../../lib/utils/app-url', () => ({ getAppBaseUrl: () => 'https://genera.ejemplo.test' }));

import { DISENO_KNOWN_EVENT_TYPES, dispatchDisenoNotices } from '../../../lib/diseno/notices/dispatch';
import { DISENO_ACTIVADO_TITLE } from '../../../lib/diseno/notices/render';

const ANA = 'inventada-ana-fuentes';
const PABLO = 'inventada-pablo-rey';
const LUIS = 'inventada-luis-mora';

interface LedgerRow {
  id: string;
  event_type: string;
  occurrence: string;
  recipient_id: string;
  channel: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'deferred' | 'closed';
  lease_owner: string | null;
  /** Fake knobs: what diseno_notice_check answers now, and whether the lease has under 120 s left. */
  check: string;
  shortLease: boolean;
  last_verdict: string | null;
  title: string | null;
  description: string | null;
  related_url: string | null;
  idempotency_key: string | null;
  bell_status: string;
  email_status: string;
  email_attempts: number;
  email_snapshot: Record<string, string> | null;
  email_code: string | null;
}

function ledgerRow(id: string, recipient: string, over: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id,
    event_type: 'diseno_activado',
    occurrence: 'switch_on:501:2027',
    recipient_id: recipient,
    channel: 'notice_email',
    payload: { school_name: 'Colegio Los Aromos', path: '/school/transversal-context' },
    status: 'pending',
    lease_owner: null,
    check: 'send',
    shortLease: false,
    last_verdict: null,
    title: null,
    description: null,
    related_url: null,
    idempotency_key: null,
    bell_status: 'pending',
    email_status: 'pending',
    email_attempts: 0,
    email_snapshot: null,
    email_code: null,
    ...over,
  };
}

/** The ledger functions, as the committed migration writes them (time limits left out). */
function fakeLedger(rows: LedgerRow[], failing: Record<string, number> = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const calls: Array<{ fn: string; args: Record<string, any> }> = [];
  const leased = (r: LedgerRow | undefined, owner: string) => !!r && r.lease_owner === owner;
  // A released row is due again later (5 minutes or an hour), so never again within the same run.
  const releasedBy = new Map<string, Set<string>>();

  const fns: Record<string, (a: Record<string, any>) => unknown> = {
    diseno_notice_claim: (a) => {
      const due = rows
        .filter((r) => r.status !== 'closed' && r.lease_owner === null && !releasedBy.get(r.id)?.has(a.p_owner))
        .filter((r) => (a.p_event_types as string[]).includes(r.event_type))
        .slice(0, a.p_limit);
      for (const r of due) r.lease_owner = a.p_owner;
      return due.map((r) => ({
        id: r.id, event_no: 23, event_type: r.event_type, occurrence: r.occurrence, recipient_id: r.recipient_id,
        channel: r.channel, payload: r.payload, title: r.title, description: r.description, related_url: r.related_url,
        idempotency_key: r.idempotency_key, bell_status: r.bell_status, email_status: r.email_status,
      }));
    },
    diseno_notice_freeze: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner)) return [];
      if (r!.idempotency_key === null) {
        Object.assign(r!, { title: a.p_title, description: a.p_description, related_url: a.p_related_url, idempotency_key: a.p_idempotency_key });
      }
      return [{ title: r!.title, description: r!.description, related_url: r!.related_url, idempotency_key: r!.idempotency_key }];
    },
    diseno_notice_bell_begin: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner) || r!.shortLease || !r!.idempotency_key) return 'stop';
      if (r!.bell_status !== 'pending') return 'final';
      r!.last_verdict = r!.check;
      if (r!.check.startsWith('defer:')) return 'defer';
      if (r!.check !== 'send') {
        r!.bell_status = 'dropped';
        return 'final';
      }
      if (a.p_gate === 'skipped_pref') {
        r!.bell_status = 'skipped_pref';
        return 'final';
      }
      return 'send';
    },
    diseno_notice_bell_done: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner) || r!.bell_status !== 'pending') return false;
      if (a.p_result === 'created') r!.bell_status = 'created';
      if (a.p_result === 'duplicate') r!.bell_status = 'duplicate';
      return true;
    },
    diseno_notice_email_begin: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner) || r!.shortLease || !r!.idempotency_key) return { verdict: 'stop', message: null };
      if (!['pending', 'sealed'].includes(r!.email_status)) return { verdict: 'final', message: null };
      if (r!.email_status === 'sealed') {
        Object.assign(r!, { email_status: 'unknown', email_code: 'outcome_not_recorded', email_snapshot: null });
        return { verdict: 'final', message: null };
      }
      r!.last_verdict = r!.check;
      if (r!.check.startsWith('defer:')) return { verdict: 'defer', message: null };
      if (r!.check !== 'send') {
        r!.email_status = 'dropped';
        return { verdict: 'final', message: null };
      }
      if (a.p_gate !== 'ok') {
        const [status, code] = String(a.p_gate).split(':');
        Object.assign(r!, { email_status: status, email_code: code });
        return { verdict: 'final', message: null };
      }
      const m = a.p_message;
      if (!m || Object.keys(m).sort().join() !== 'from,html,subject,to') throw Object.assign(new Error('bad_message'), { code: '22023' });
      Object.assign(r!, { email_status: 'sealed', email_snapshot: { ...m }, email_attempts: 1 });
      return { verdict: 'send', message: { ...r!.email_snapshot } };
    },
    diseno_notice_email_done: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner) || r!.email_status !== 'sealed') return false;
      const map: Record<string, string> = {
        provider_accepted: 'accepted', provider_rejected: 'rejected', provider_conflict: 'unknown', transport_error: 'unknown',
      };
      Object.assign(r!, { email_status: map[a.p_outcome] ?? 'cancelled_after_ambiguous', email_code: a.p_code ?? a.p_outcome, email_snapshot: null });
      return true;
    },
    diseno_notice_release: (a) => {
      const r = byId.get(a.p_id);
      if (!leased(r, a.p_owner)) return 'not_owner';
      r!.lease_owner = null;
      releasedBy.set(r!.id, new Set([...(releasedBy.get(r!.id) ?? []), a.p_owner]));
      if (r!.bell_status !== 'pending' && !['pending', 'sealed'].includes(r!.email_status)) {
        r!.status = 'closed';
        return 'closed';
      }
      // A later run sees it at once in this fake.
      r!.status = r!.last_verdict?.startsWith('defer:') ? 'deferred' : 'pending';
      return r!.status;
    },
  };

  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, any>) => {
      calls.push({ fn, args });
      if ((failing[fn] ?? 0) > 0) {
        failing[fn] -= 1;
        return { data: null, error: { code: '08006', message: 'connection failure' } };
      }
      const impl = fns[fn];
      if (!impl) return { data: null, error: { code: 'PGRST202' } };
      try {
        return { data: impl(args), error: null };
      } catch (error) {
        return { data: null, error };
      }
    }),
    from: vi.fn((table: string) => {
      if (table !== 'profiles') throw new Error(`unexpected table ${table}`);
      const builder: any = {
        select: () => builder,
        eq: (_c: string, id: string) => {
          builder.id = id;
          return builder;
        },
        maybeSingle: async () => ({ data: { email: `${builder.id}@correo.ejemplo.test` }, error: null }),
      };
      return builder;
    }),
  };
  return { client: client as any, calls, rows };
}

const run = (client: any, owner = 'prueba:run-1') => dispatchDisenoNotices(client, { owner, limit: 50, budgetMs: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'clave-inventada-de-prueba');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('VERCEL_ENV', '');
  mocks.getNotificationPreference.mockResolvedValue({ email_enabled: true, in_app_enabled: true });
  mocks.resolveEmailChannel.mockResolvedValue(true);
  mocks.authorizeUserEmail.mockResolvedValue({ kind: 'allow', scope: 'client', schoolId: 501 });
  mocks.resolveSender.mockReturnValue('Genera <avisos@ejemplo.test>');
  mocks.createInAppNotification.mockImplementation(async (_c: unknown, data: { idempotency_key: string }) => ({ id: `bell-${data.idempotency_key.length}` }));
  mocks.deliverOutboundEmail.mockResolvedValue({ status: 'provider_accepted', providerMessageId: 'msg-inventado-1' });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('dispatchDisenoNotices: the happy path', () => {
  it('claims only the event types it words and leaves rows of other types alone', async () => {
    const other = ledgerRow('n-otro', ANA, { event_type: 'diseno_evento_de_otra_entrega', occurrence: 'x' });
    const ledger = fakeLedger([ledgerRow('n-ana', ANA), other]);
    await run(ledger.client);
    const claims = ledger.calls.filter((c) => c.fn === 'diseno_notice_claim');
    expect(claims.length).toBeGreaterThan(0);
    for (const claim of claims) expect(claim.args.p_event_types).toEqual([...DISENO_KNOWN_EVENT_TYPES]);
    expect(DISENO_KNOWN_EVENT_TYPES).toEqual([
      'diseno_activado',
      'diseno_legado_entregado',
      'diseno_sin_legado',
      'diseno_informe_version',
      'diseno_informe_disponible',
      // Release 3 (part N): events 4, 5, 6, 7, 8, 9, 10, 11, 17 and 21.
      'diseno_colaborador',
      'diseno_comentario',
      'diseno_promesa_propuesta',
      'diseno_condicion_pedida',
      'diseno_condicion_respondida',
      'diseno_promesa_devuelta',
      'diseno_promesa_hecha',
      'diseno_recordatorios',
      'diseno_promesa_revocada',
      'diseno_contraparte',
      // Release 4 (part N): events 13, 14, 15, 16, 19, 20 and 22.
      'diseno_hito',
      'diseno_avance',
      'diseno_condicion_alerta',
      'diseno_renegociacion',
      'diseno_cumplimiento',
      'diseno_reclamo',
      'diseno_cambio_a_cargo',
    ]);
    expect(ledger.calls.some((c) => c.args.p_id === 'n-otro')).toBe(false);
    expect(other).toMatchObject({ status: 'pending', bell_status: 'pending', email_status: 'pending', lease_owner: null });
  });

  it('one bell and one provider call per person, with the frozen words and key; every row released and closed', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA), ledgerRow('n-pablo', PABLO)]);
    const summary = await run(ledger.client);

    expect(summary).toMatchObject({ claimed: 2, processed: 2, bellsCreated: 2, emailsSent: 2, errors: 0 });
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(2);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(2);

    const [, bell] = mocks.createInAppNotification.mock.calls[0];
    expect(bell).toEqual({
      user_id: ANA,
      title: DISENO_ACTIVADO_TITLE,
      description:
        'Diseño 2027 está activo en Colegio Los Aromos: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.',
      category: 'assignments',
      related_url: '/school/transversal-context',
      importance: 'normal',
      idempotency_key: `notif-diseno_activado|diseno:switch_on:501:2027|${ANA}`,
    });

    const [email] = mocks.deliverOutboundEmail.mock.calls[0];
    expect(email.idempotencyKey).toBe(`notif-diseno_activado|diseno:switch_on:501:2027|${ANA}`);
    expect(email.message).toEqual({
      from: 'Genera <avisos@ejemplo.test>',
      to: `${ANA}@correo.ejemplo.test`,
      subject: DISENO_ACTIVADO_TITLE,
      html: expect.stringContaining('https://genera.ejemplo.test/school/transversal-context'),
    });
    expect(JSON.stringify(email.message)).not.toMatch(/nivel|puntaje/i);

    for (const row of ledger.rows) {
      expect(row).toMatchObject({ status: 'closed', bell_status: 'created', email_status: 'accepted', lease_owner: null });
    }
    expect(ledger.calls.filter((c) => c.fn === 'diseno_notice_release')).toHaveLength(2);
  });

  it('a second run sends nothing more', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    await run(ledger.client, 'prueba:run-2');
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(1);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
  });
});

describe('dispatchDisenoNotices: never a second email', () => {
  it.each([
    ['a 409', () => Promise.resolve({ status: 'provider_rejected', detail: 'key in use', conflict: true }), 'unknown'],
    ['a transport error', () => Promise.resolve({ status: 'transport_error', detail: 'socket hang up' }), 'unknown'],
    ['a throw', () => Promise.reject(new Error('boom')), 'unknown'],
    ['a definite refusal', () => Promise.resolve({ status: 'provider_rejected', detail: 'invalid to' }), 'rejected'],
  ])('%s: one provider call, and none in a second run', async (_label, answer, final) => {
    mocks.deliverOutboundEmail.mockImplementation(answer);
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    await run(ledger.client, 'prueba:run-2');
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ email_status: final, email_snapshot: null, status: 'closed' });
    const done = ledger.calls.find((c) => c.fn === 'diseno_notice_email_done');
    expect(done?.args.p_outcome).toBe(_label === 'a 409' ? 'provider_conflict' : _label === 'a definite refusal' ? 'provider_rejected' : 'transport_error');
    // The provider's own words are never written to the ledger.
    expect(JSON.stringify(done?.args)).not.toMatch(/key in use|socket|invalid to|boom/);
  });

  it('the answer was never recorded (the run stopped after the call): the next run records unknown with no call', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)], { diseno_notice_email_done: 1 });
    await run(ledger.client);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0].email_status).toBe('sealed');
    await run(ledger.client, 'prueba:run-2');
    await run(ledger.client, 'prueba:run-3');
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ email_status: 'unknown', email_code: 'outcome_not_recorded', status: 'closed' });
    const second = ledger.calls.filter((c) => c.fn === 'diseno_notice_email_begin').at(-1);
    expect(second?.args.p_message).toBeNull();
  });
});

describe('dispatchDisenoNotices: defer, stop and final do nothing outward', () => {
  it('defer (school off): no bell, no email, the row waits as deferred', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA, { check: 'defer:off' })]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ status: 'deferred', bell_status: 'pending', email_status: 'pending', lease_owner: null });
  });

  it('stop (lease too short): nothing outward, the email is not even begun, the row is released', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA, { shortLease: true })]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.calls.some((c) => c.fn === 'diseno_notice_email_begin')).toBe(false);
    expect(ledger.calls.filter((c) => c.fn === 'diseno_notice_release')).toHaveLength(1);
    expect(ledger.rows[0].lease_owner).toBeNull();
  });

  it('final (entitlement lost): no bell, no email', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA, { check: 'lost:school_directivo' })]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ bell_status: 'dropped', email_status: 'dropped', status: 'closed' });
  });

  it('final for a channel already done: a created bell is not made again', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA, { bell_status: 'created' })]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
  });

  it('the preferences: in-app off skips the bell, email off skips the email, without any call', async () => {
    mocks.getNotificationPreference.mockResolvedValue({ email_enabled: false, in_app_enabled: false });
    mocks.resolveEmailChannel.mockResolvedValue(false);
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ bell_status: 'skipped_pref', email_status: 'skipped_pref', email_code: 'email_off', status: 'closed' });
  });

  it('a refused tenant: the email ends refused, never sealed', async () => {
    mocks.authorizeUserEmail.mockResolvedValue({ kind: 'refuse', reason: 'qa_school_not_allowlisted' });
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ email_status: 'refused', email_code: 'qa_school_not_allowlisted', email_attempts: 0 });
  });

  it('a bell-only row never emails', async () => {
    const ledger = fakeLedger([ledgerRow('n-ana', ANA, { channel: 'notice', email_status: 'not_applicable' })]);
    await run(ledger.client);
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(1);
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
  });
});

describe('dispatchDisenoNotices: errors', () => {
  it('a bell error does not stop the email, and the bell stays pending for a later run', async () => {
    mocks.createInAppNotification.mockRejectedValueOnce(Object.assign(new Error('db'), { code: '57014' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    const summary = await run(ledger.client);
    expect(summary.errors).toBe(1);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ bell_status: 'pending', email_status: 'accepted', status: 'pending' });
    await run(ledger.client, 'prueba:run-2');
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(2);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0].status).toBe('closed');
    log.mockRestore();
  });

  it('a duplicate bell (the platform already has the key) is recorded as such', async () => {
    mocks.createInAppNotification.mockResolvedValue(null);
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    expect(ledger.rows[0].bell_status).toBe('duplicate');
  });

  it('a failed claim ends the run without throwing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)], { diseno_notice_claim: 1 });
    await expect(run(ledger.client)).resolves.toMatchObject({ claimed: 0, errors: 1 });
    expect(log.mock.calls.every((call) => !JSON.stringify(call).includes(ANA))).toBe(true);
    log.mockRestore();
  });

  it('time runs out after a claim of several rows: every row not yet worked is released, with no bell and no email', async () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    // The budget is spent while the first claimed row is being worked (during its one provider call).
    mocks.deliverOutboundEmail.mockImplementation(async () => {
      now += 60_000;
      return { status: 'provider_accepted', providerMessageId: 'msg-inventado-1' };
    });
    const ledger = fakeLedger([ledgerRow('n-ana', ANA), ledgerRow('n-pablo', PABLO), ledgerRow('n-luis', LUIS)]);
    try {
      const summary = await dispatchDisenoNotices(ledger.client, { owner: 'prueba:sin-tiempo', limit: 10, budgetMs: 30_000 });
      expect(summary).toMatchObject({ claimed: 3, processed: 1, bellsCreated: 1, emailsSent: 1, errors: 0 });
    } finally {
      clock.mockRestore();
    }

    // One claim, of all three; no second claim once time is out.
    const claims = ledger.calls.filter((c) => c.fn === 'diseno_notice_claim');
    expect(claims).toHaveLength(1);

    // The first row was worked to the end.
    expect(ledger.rows[0]).toMatchObject({ status: 'closed', bell_status: 'created', email_status: 'accepted', lease_owner: null });
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(1);
    expect(mocks.createInAppNotification.mock.calls[0][1].user_id).toBe(ANA);
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(mocks.deliverOutboundEmail.mock.calls[0][0].message.to).toBe(`${ANA}@correo.ejemplo.test`);

    // The others: released, nothing else asked for them, nothing outward, still due for a later run.
    for (const row of ledger.rows.slice(1)) {
      const forRow = ledger.calls.filter((c) => c.args.p_id === row.id).map((c) => c.fn);
      expect(forRow).toEqual(['diseno_notice_release']);
      expect(row).toMatchObject({
        status: 'pending',
        lease_owner: null,
        idempotency_key: null,
        bell_status: 'pending',
        email_status: 'pending',
        email_attempts: 0,
        email_snapshot: null,
      });
    }
    expect(mocks.captureOutboundEmail).toHaveBeenCalledTimes(1);
  });
});

/** Switching the school on again, as `diseno_notice_enqueue(..., p_reactivate => true)` does to an existing row. */
function reactivate(row: LedgerRow) {
  const bellBack = ['skipped_pref', 'dropped', 'expired'].includes(row.bell_status);
  const emailBack = row.email_attempts === 0 && ['skipped_pref', 'refused', 'dropped', 'expired'].includes(row.email_status);
  if (row.status === 'closed' && !bellBack && !emailBack) return;
  if (bellBack) row.bell_status = 'pending';
  if (emailBack) Object.assign(row, { email_status: 'pending', email_code: null });
  row.status = 'pending';
}

describe('dispatchDisenoNotices: delivery not configured', () => {
  it('no provider key: no seal and no provider call; the email is left refused with no attempt, and comes back', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);

    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(mocks.captureOutboundEmail).not.toHaveBeenCalled();
    const begin = ledger.calls.find((c) => c.fn === 'diseno_notice_email_begin');
    expect(begin?.args).toMatchObject({ p_gate: 'refused:not_configured', p_message: null });
    expect(ledger.calls.some((c) => c.fn === 'diseno_notice_email_done')).toBe(false);
    // Not closed for good: never sealed, no attempt, not cancelled; the bell went out as usual.
    expect(ledger.rows[0]).toMatchObject({
      bell_status: 'created',
      email_status: 'refused',
      email_code: 'not_configured',
      email_attempts: 0,
      email_snapshot: null,
      lease_owner: null,
    });

    // A later run while the key is still missing calls nothing either.
    await run(ledger.client, 'prueba:run-2');
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();

    // The key is configured and the school is switched on again: exactly one provider call, and no second bell.
    vi.stubEnv('RESEND_API_KEY', 'clave-inventada-de-prueba');
    reactivate(ledger.rows[0]);
    expect(ledger.rows[0]).toMatchObject({ status: 'pending', email_status: 'pending' });
    await run(ledger.client, 'prueba:run-3');
    await run(ledger.client, 'prueba:run-4');
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(mocks.createInAppNotification).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ status: 'closed', email_status: 'accepted', email_attempts: 1 });
  });

  it('an invalid sender is refused the same way, before any seal', async () => {
    mocks.resolveSender.mockReturnValue(null);
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ email_status: 'refused', email_code: 'not_configured', email_attempts: 0 });
  });

  it('the test stack outbox (no key, E2E_MAIL_OUTBOX set) keeps its path: sealed, captured once, one deliver call', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('E2E_MAIL_OUTBOX', '/tmp/salida-inventada.jsonl');
    mocks.deliverOutboundEmail.mockResolvedValue({ status: 'not_configured' });
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    await run(ledger.client, 'prueba:run-2');
    expect(mocks.captureOutboundEmail).toHaveBeenCalledTimes(1);
    expect(mocks.captureOutboundEmail.mock.calls[0][0]).toMatchObject({ to: `${ANA}@correo.ejemplo.test`, subject: DISENO_ACTIVADO_TITLE });
    expect(mocks.deliverOutboundEmail).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ email_status: 'cancelled_after_ambiguous', email_attempts: 1 });
  });

  it('the outbox is ignored on a Vercel deployment: no key there means refused, not sealed', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('E2E_MAIL_OUTBOX', '/tmp/salida-inventada.jsonl');
    vi.stubEnv('VERCEL', '1');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ledger = fakeLedger([ledgerRow('n-ana', ANA)]);
    await run(ledger.client);
    log.mockRestore();
    expect(mocks.captureOutboundEmail).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    expect(ledger.rows[0]).toMatchObject({ email_status: 'refused', email_code: 'not_configured', email_attempts: 0 });
  });
});

describe('dispatchDisenoNotices: the events of release 2 (1, 2, 3, 24)', () => {
  const SCHOOL = 'Colegio Los Aromos';
  const DISENO = '11111111-2222-4333-8444-555555555555';
  const r2Rows = () => [
    ledgerRow('n-e1', ANA, {
      event_type: 'diseno_legado_entregado',
      occurrence: 'delivery:d-1',
      payload: { subject_label: '6° A', year: 2027, school_name: SCHOOL, informe_subject_label: '5° A', informe_year: 2026, from_names: ['Tomás Fuentes'], path: `/diseno/${DISENO}` },
    }),
    ledgerRow('n-e2', PABLO, {
      event_type: 'diseno_sin_legado',
      occurrence: `nolegado:${DISENO}`,
      channel: 'notice',
      email_status: 'not_applicable',
      payload: { subject_label: '6° A', year: 2027, school_name: SCHOOL, a_cargo_name: 'Ana Fuentes', path: '/diseno/legados' },
    }),
    ledgerRow('n-e3', LUIS, {
      event_type: 'diseno_informe_version',
      occurrence: 'informe:i-1:v2',
      payload: { subject_label: '5° A', year: 2026, version_no: 2, school_name: SCHOOL, path: '/diseno' },
    }),
    ledgerRow('n-e24', LUIS, {
      event_type: 'diseno_informe_disponible',
      occurrence: 'informe:i-1',
      payload: { subject_label: '5° A', year: 2026, school_name: SCHOOL, path: '/diseno' },
    }),
  ];

  it('claims, words and delivers each: a bell for every row, an email only where the row has one', async () => {
    const ledger = fakeLedger(r2Rows());
    const summary = await run(ledger.client);
    expect(summary).toMatchObject({ claimed: 4, processed: 4, bellsCreated: 4, emailsSent: 3, errors: 0 });

    const bells = mocks.createInAppNotification.mock.calls.map(([, bell]) => bell);
    expect(bells.map((b) => [b.user_id, b.title, b.related_url])).toEqual([
      [ANA, 'Recibiste el legado del 6° A', `/diseno/${DISENO}?vista=legado`],
      [PABLO, 'El 6° A espera su legado', '/diseno/legados'],
      [LUIS, 'Tu informe 2026 del 5° A tiene una versión nueva', '/diseno'],
      [LUIS, 'Tu informe 2026 del 5° A está disponible', '/diseno'],
    ]);
    for (const bell of bells) expect(bell.category).toBe('assignments');

    const emails = mocks.deliverOutboundEmail.mock.calls.map(([e]) => e.message);
    expect(emails.map((m) => m.to)).toEqual([`${ANA}@correo.ejemplo.test`, `${LUIS}@correo.ejemplo.test`, `${LUIS}@correo.ejemplo.test`]);
    expect(emails[0].subject).toBe('Recibiste el legado del 6° A');
    expect(emails[0].html).toContain(`https://genera.ejemplo.test/diseno/${DISENO}?vista=legado"`);
    expect(emails[2].html).toContain('https://genera.ejemplo.test/diseno"');
    // The bell-only row never reaches the email gate.
    expect(ledger.rows.find((r) => r.id === 'n-e2')).toMatchObject({ bell_status: 'created', email_status: 'not_applicable', email_attempts: 0 });
    expect(ledger.calls.some((c) => c.fn === 'diseno_notice_email_begin' && c.args.p_id === 'n-e2')).toBe(false);
    const words = JSON.stringify([bells.map((b) => [b.title, b.description]), emails.map((m) => [m.subject, m.html])]);
    expect(words).not.toMatch(/nivel|puntaje|undefined|versión 2|v2/i);
  });

  it('a school that is off: the ledger defers the row and nothing goes out', async () => {
    const ledger = fakeLedger(r2Rows().map((r) => ({ ...r, check: 'defer:off' })));
    await run(ledger.client);
    expect(mocks.createInAppNotification).not.toHaveBeenCalled();
    expect(mocks.deliverOutboundEmail).not.toHaveBeenCalled();
    for (const row of ledger.rows) expect(row.status).toBe('deferred');
  });
});
