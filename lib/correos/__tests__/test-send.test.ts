// @vitest-environment node
// The kit's test email with a fake host and a fake database (invented people, no network). Release 10: to the
// admin's own address or to ONE typed address, with every safeguard on the server (scenarios R10 P2 to P10, C3).
import { describe, expect, it, vi } from 'vitest';
import { addressFingerprint } from '../contacts';
import { sampleContent } from '../sample';
import { sendTestEmail, TEST_SUBJECT_PREFIX, type TestSendRequest } from '../test-send';
import type { AdminIdentity, CorreosHost, SingleSendResult } from '../types';
import { validateContent } from '../validate';
import { AURORA } from './fixtures';

const ADMIN: AdminIdentity = { kind: 'admin', adminId: 'admin-1', email: 'admin.prueba@example.test' };
const OTHER_ADMIN: AdminIdentity = { kind: 'admin', adminId: 'admin-2', email: 'otra.admin@example.test' };
const TYPED = 'persona.prueba@example.test';
const OWN: TestSendRequest = { campaignId: null };
const typed = (to: unknown, campaignId: string | null = null): TestSendRequest => ({ to, campaignId });

type Answer = { data?: unknown; error?: unknown };

interface DbOptions {
  contacts?: Record<string, unknown>[] | (() => Answer);
  suppression?: Record<string, unknown>[] | (() => Answer);
  /** The read of contacts by pattern (fix 1, F2: rows stored with hidden characters around); no rows when absent. */
  legacy?: Record<string, unknown>[] | (() => Answer);
  claim?: (args: Record<string, unknown>) => Answer;
  outcome?: (args: Record<string, unknown>) => Answer;
}

/**
 * A database stand-in: the two blocked-address reads (any chain, answered at the end) and the two functions of the
 * record of tests. By default nobody is blocked and every claim is granted. Every call is recorded.
 */
function fakeDb(options: DbOptions = {}) {
  const reads: { table: string; ops: { method: string; args: unknown[] }[] }[] = [];
  const rpcs: { name: string; args: Record<string, unknown> }[] = [];
  let next = 0;
  const answerFor = (table: string, byPattern = false): Answer => {
    const source = byPattern
      ? options.legacy
      : table === 'email_contacts'
        ? options.contacts
        : table === 'email_suppression'
          ? options.suppression
          : undefined;
    if (typeof source === 'function') return source();
    if (table !== 'email_contacts' && table !== 'email_suppression') return { data: null, error: { message: 'unexpected table' } };
    return { data: source ?? [], error: null };
  };
  const client = {
    from(table: string) {
      const record = { table, ops: [] as { method: string; args: unknown[] }[] };
      reads.push(record);
      const chain: any = new Proxy(
        {},
        {
          get(_t, prop: string) {
            if (prop === 'then') {
              return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
                Promise.resolve()
                  .then(() => {
                    const a = answerFor(table, record.ops.some((o) => o.method === 'ilike'));
                    return { data: a.data ?? null, error: a.error ?? null };
                  })
                  .then(resolve, reject);
            }
            return (...args: unknown[]) => {
              record.ops.push({ method: prop, args });
              return chain;
            };
          },
        }
      );
      return chain;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      rpcs.push({ name, args });
      if (name === 'email_test_send_claim') {
        const a = options.claim ? options.claim(args) : { data: { ok: true, id: `entrada-${(next += 1)}` } };
        return { data: a.data ?? null, error: a.error ?? null };
      }
      if (name === 'email_test_send_outcome') {
        const a = options.outcome ? options.outcome(args) : { data: true };
        return { data: a.data ?? null, error: a.error ?? null };
      }
      return { data: null, error: { message: 'unexpected function' } };
    },
  };
  return { client: client as any, reads, rpcs, claims: () => rpcs.filter((r) => r.name === 'email_test_send_claim'), outcomes: () => rpcs.filter((r) => r.name === 'email_test_send_outcome') };
}

/** The ceiling as the database function keeps it: 20 per admin in any sixty minutes, on a clock the test moves. */
function ceilingDb() {
  let now = Date.parse('2026-12-08T12:00:00Z');
  const entries: { admin: string; at: number }[] = [];
  const db = fakeDb({
    claim: (args) => {
      const admin = String(args.p_admin_id);
      const counted = entries.filter((e) => e.admin === admin && e.at > now - 3600_000).sort((a, b) => b.at - a.at);
      if (counted.length >= 20) {
        const edge = counted[19].at;
        return { data: { ok: false, code: 'over_ceiling', limit: 20, retry_after_seconds: Math.max(1, Math.ceil((edge + 3600_000 - now) / 1000)) } };
      }
      entries.push({ admin, at: now });
      return { data: { ok: true, id: `entrada-${entries.length}` } };
    },
  });
  return { ...db, advance: (ms: number) => (now += ms), entries };
}

function fakeHost(result: SingleSendResult = { status: 'sent' }, extra: Partial<CorreosHost> = {}) {
  const sendSingle = vi.fn(async () => result);
  const refusedAddresses = vi.fn(async () => [] as string[]);
  const host = {
    brand: AURORA,
    baseUrl: 'https://aurora.example.test',
    identify: async () => ADMIN,
    sendSingle,
    refusedAddresses,
    typedTestAddresses: true,
    ...extra,
  } as unknown as CorreosHost;
  return { host, sendSingle, refusedAddresses };
}

const content = sampleContent({ baseUrl: 'https://aurora.example.test', pictureUrl: 'https://aurora.example.test/f.png' });

describe('sendTestEmail: to the admin\'s own address', () => {
  it('the sample is a valid email with one text, one picture and one button', () => {
    expect(validateContent(content)).toEqual([]);
    expect(content.blocks.map((b) => b.kind)).toEqual(['text', 'picture', 'button']);
  });

  it('sends exactly one message to the admin, subject prefixed, counted and recorded', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb();
    await expect(sendTestEmail(db.client, host, ADMIN, content, OWN)).resolves.toEqual({ status: 'sent', to: 'admin.prueba@example.test' });
    expect(sendSingle).toHaveBeenCalledTimes(1);
    const message = sendSingle.mock.calls[0][0];
    expect(message.to).toEqual({ kind: 'own_account', address: 'admin.prueba@example.test', userId: 'admin-1' });
    expect(message.subject).toBe(`${TEST_SUBJECT_PREFIX}Novedades de este mes`);
    expect(message.subject.startsWith('[PRUEBA] ')).toBe(true);
    expect(message.html).toContain(AURORA.logo.url);
    expect(message.text).toContain('Ver las actividades');
    expect(db.claims()).toEqual([{ name: 'email_test_send_claim', args: { p_admin_id: 'admin-1', p_campaign_id: null, p_destination: 'own_account' } }]);
    expect(db.outcomes()).toEqual([{ name: 'email_test_send_outcome', args: { p_id: 'entrada-1', p_outcome: 'sent' } }]);
  });

  it('takes the destination only from the request\'s `to`, and a message carries ONE destination, never a list', async () => {
    // Five parameters (deliberately grown from three in release 10): the database, the host, the identity the host
    // established, the content, and the request ({ to?, campaignId }). `to` is the only way an address comes in.
    expect(sendTestEmail.length).toBe(5);
    const { host, sendSingle } = fakeHost();
    await sendTestEmail(fakeDb().client, host, ADMIN, content, { campaignId: null, cc: TYPED, bcc: [TYPED], recipients: [TYPED] } as TestSendRequest);
    const message = sendSingle.mock.calls[0][0];
    expect(message.to.address).toBe('admin.prueba@example.test');
    expect(typeof message.to.address).toBe('string');
    expect(Object.keys(message).sort()).toEqual(['html', 'subject', 'text', 'to']);
    expect(JSON.stringify(sendSingle.mock.calls)).not.toContain(TYPED);
  });

  it('also checks the admin\'s own address against Correos\' blocked list (stricter reading)', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb({ contacts: [{ suppressed_at: null, unsubscribed_at: '2026-11-01T10:00:00Z', anonymized_at: null }] });
    await expect(sendTestEmail(db.client, host, ADMIN, content, OWN)).resolves.toEqual({ status: 'address_blocked' });
    expect(sendSingle).not.toHaveBeenCalled();
    expect(db.claims()).toEqual([]);
  });

  it('an admin without an address of their own: nothing sent, nothing claimed', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb();
    await expect(sendTestEmail(db.client, host, { kind: 'admin', adminId: 'admin-1', email: '  ' }, content, OWN)).resolves.toEqual({
      status: 'not_sent',
      reason: 'missing_recipient',
    });
    expect(sendSingle).not.toHaveBeenCalled();
    expect(db.rpcs).toEqual([]);
  });
});

describe('P3: admins only', () => {
  it('sends nothing, reads nothing and claims nothing for a visitor or a non-admin', async () => {
    for (const reason of ['not_signed_in', 'not_admin'] as const) {
      const { host, sendSingle } = fakeHost();
      const db = fakeDb();
      await expect(sendTestEmail(db.client, host, { kind: 'refused', reason }, content, typed(TYPED))).resolves.toEqual({ status: 'refused', reason });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.reads).toEqual([]);
      expect(db.rpcs).toEqual([]);
    }
  });
});

describe('P2: a typed address', () => {
  it('sends exactly one message to exactly that address, marked as a typed test; counted with the campaign', async () => {
    const { host, sendSingle, refusedAddresses } = fakeHost();
    const db = fakeDb();
    const campaignId = '11111111-1111-4111-8111-111111111111';
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(`  ${TYPED} `, campaignId))).resolves.toEqual({ status: 'sent', to: TYPED });
    expect(sendSingle).toHaveBeenCalledTimes(1);
    const message = sendSingle.mock.calls[0][0];
    expect(message.to).toEqual({ kind: 'typed_test', address: TYPED, adminId: 'admin-1' });
    expect(message.subject).toBe('[PRUEBA] Novedades de este mes');
    expect(refusedAddresses).toHaveBeenCalledWith([TYPED]);
    expect(db.claims()[0].args).toEqual({ p_admin_id: 'admin-1', p_campaign_id: campaignId, p_destination: 'typed_address' });
    expect(db.outcomes()[0].args).toEqual({ p_id: 'entrada-1', p_outcome: 'sent' });
  });

  it('the admin\'s own address typed (other capitals, spaces) goes the own-address way, and still counts', async () => {
    const { host, sendSingle, refusedAddresses } = fakeHost();
    const db = fakeDb();
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(' Admin.Prueba@Example.TEST '))).resolves.toEqual({
      status: 'sent',
      to: 'admin.prueba@example.test',
    });
    expect(sendSingle.mock.calls[0][0].to).toEqual({ kind: 'own_account', address: 'admin.prueba@example.test', userId: 'admin-1' });
    expect(refusedAddresses).not.toHaveBeenCalled();
    expect(db.claims()[0].args.p_destination).toBe('own_account');
  });

  it('a host without a rule for typed addresses: refused, never sent to the admin instead, nothing claimed', async () => {
    for (const flag of [undefined, false]) {
      const { host, sendSingle } = fakeHost({ status: 'sent' }, { typedTestAddresses: flag as any });
      const db = fakeDb();
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'typed_address_unsupported' });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.rpcs).toEqual([]);
    }
  });
});

describe('P4: exactly one address, checked on the server', () => {
  const refused: [string, unknown][] = [
    ['empty', ''],
    ['only spaces', '   '],
    ['two addresses, comma', `${TYPED}, segunda@example.test`],
    ['two addresses, semicolon', `${TYPED};segunda@example.test`],
    ['two addresses, space', `${TYPED} segunda@example.test`],
    ['a line break at the end', `${TYPED}\n`],
    ['a header after a line break', `${TYPED}\r\nBcc: segunda@example.test`],
    ['a tab inside', 'persona\t.prueba@example.test'],
    ['a display-name form', `Persona Prueba <${TYPED}>`],
    ['a quoted name', `"Persona" ${TYPED}`],
    ['a header character', `persona:prueba@example.test`],
    ['malformed, no domain dot', 'persona@example'],
    ['malformed, no @', 'persona.example.test'],
    ['two @', 'persona@prueba@example.test'],
    ['longer than the limit', `${'a'.repeat(250)}@example.test`],
    ['a very long value', `${'a'.repeat(5000)}@example.test`],
    ['an array', [TYPED]],
    ['an array of two', [TYPED, 'segunda@example.test']],
    ['an object', { address: TYPED }],
    ['null', null],
    ['a number', 42],
    ['true', true],
    ['a trailing dot (fix 1, F1)', `${TYPED}.`],
    ['an empty label in the domain (fix 1, F1)', 'persona.prueba@example..test'],
    ['a zero-width space at the end (fix 1, F1)', `${TYPED}\u200b`],
    ['a no-break space at the start (fix 1, F1)', `\u00a0${TYPED}`],
    ['a word joiner in the middle (fix 1, F1)', 'persona.prueba\u2060@example.test'],
    ['a byte-order mark at the end (fix 1, F1)', `${TYPED}\ufeff`],
    ['a right-to-left override at the start (fix 1, F1)', `\u202e${TYPED}`],
  ];
  for (const [name, value] of refused) {
    it(`refuses ${name}: nothing read, claimed or sent`, async () => {
      const { host, sendSingle } = fakeHost();
      const db = fakeDb();
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(value))).resolves.toEqual({ status: 'address_invalid' });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.reads).toEqual([]);
      expect(db.rpcs).toEqual([]);
    });
  }
});

describe('P5 and P6: blocked, unsubscribed, erased or anonymised; a failed lookup', () => {
  const marks = [
    { name: 'unsubscribed', contacts: [{ suppressed_at: null, unsubscribed_at: '2026-11-01T10:00:00Z', anonymized_at: null }] },
    { name: 'suppressed (bounce, complaint, manual, failed)', contacts: [{ suppressed_at: '2026-11-01T10:00:00Z', unsubscribed_at: null, anonymized_at: null }] },
    { name: 'anonymised', contacts: [{ suppressed_at: null, unsubscribed_at: null, anonymized_at: '2026-11-01T10:00:00Z' }] },
    { name: 'on the block list', suppression: [{ email_hash: addressFingerprint(TYPED) }] },
    { name: 'erased (block list with an erasure mark)', suppression: [{ email_hash: addressFingerprint(TYPED), erased_at: '2026-11-01T10:00:00Z' }] },
  ];
  for (const mark of marks) {
    it(`${mark.name}: one answer for every reason, nothing claimed or sent`, async () => {
      const { host, sendSingle } = fakeHost();
      const db = fakeDb({ contacts: mark.contacts, suppression: mark.suppression });
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'address_blocked' });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.rpcs).toEqual([]);
    });
  }

  it('reads by the normalised address and its fingerprint: other capitals and spaces are the same address', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb({ suppression: [{ email_hash: addressFingerprint(TYPED) }] });
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed('  Persona.PRUEBA@Example.test  '))).resolves.toEqual({ status: 'address_blocked' });
    expect(sendSingle).not.toHaveBeenCalled();
    const contacts = db.reads.find((r) => r.table === 'email_contacts');
    const suppression = db.reads.find((r) => r.table === 'email_suppression');
    expect(contacts?.ops.find((o) => o.method === 'eq')?.args).toEqual(['email_normalized', TYPED]);
    expect(suppression?.ops.find((o) => o.method === 'eq')?.args).toEqual(['email_hash', addressFingerprint(TYPED)]);
  });

  it('a contact with no mark is not blocked', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb({ contacts: [{ suppressed_at: null, unsubscribed_at: null, anonymized_at: null }] });
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'sent', to: TYPED });
    expect(sendSingle).toHaveBeenCalledTimes(1);
  });

  const failures: [string, DbOptions][] = [
    ['the contacts read fails', { contacts: () => ({ data: null, error: { message: 'x' } }) }],
    ['the block list read fails', { suppression: () => ({ data: null, error: { message: 'x' } }) }],
    ['the contacts read answers something that is not a list', { contacts: () => ({ data: { suppressed_at: null }, error: null }) }],
    ['the block list read answers nothing', { suppression: () => ({ data: null, error: null }) }],
    [
      'a read throws',
      {
        contacts: () => {
          throw new Error('boom');
        },
      },
    ],
  ];
  for (const [name, options] of failures) {
    it(`${name}: refused, nothing claimed or sent`, async () => {
      const { host, sendSingle } = fakeHost();
      const db = fakeDb(options);
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'not_sent', reason: 'address_check_failed' });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.rpcs).toEqual([]);
    });
  }
});

describe('P7: the host\'s own rule still applies to a typed address', () => {
  it('an address the host refuses: refused, nothing claimed or sent', async () => {
    const { host, sendSingle } = fakeHost({ status: 'sent' }, { refusedAddresses: async (addresses: string[]) => addresses } as any);
    const db = fakeDb();
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'not_sent', reason: 'host_refused' });
    expect(sendSingle).not.toHaveBeenCalled();
    expect(db.rpcs).toEqual([]);
  });

  it('a rule that throws or answers nonsense refuses', async () => {
    const throwing = async () => {
      throw new Error('lookup failed');
    };
    for (const rule of [throwing, async () => null, async () => 'x']) {
      const { host, sendSingle } = fakeHost({ status: 'sent' }, { refusedAddresses: rule } as any);
      await expect(sendTestEmail(fakeDb().client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'not_sent', reason: 'host_refused' });
      expect(sendSingle).not.toHaveBeenCalled();
    }
  });

  it('the host\'s refusal at send time (a QA account) is reported as not sent, and recorded as refused', async () => {
    const { host } = fakeHost({ status: 'refused', reason: 'suppressed_qa' });
    const db = fakeDb();
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'not_sent', reason: 'suppressed_qa' });
    expect(db.outcomes()[0].args.p_outcome).toBe('refused');
  });
});

describe('P8: the ceiling of 20 per admin per hour, in the database', () => {
  it('twenty go out; the 21st is refused with the wait and nothing is sent; another admin is not affected', async () => {
    const db = ceilingDb();
    const { host, sendSingle } = fakeHost();
    for (let i = 0; i < 20; i += 1) {
      // Own and typed addresses count together.
      const request = i % 2 === 0 ? OWN : typed(TYPED);
      expect((await sendTestEmail(db.client, host, ADMIN, content, request)).status).toBe('sent');
      db.advance(60_000);
    }
    expect(sendSingle).toHaveBeenCalledTimes(20);
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'over_ceiling', retryAfterSeconds: 2400 });
    await expect(sendTestEmail(db.client, host, ADMIN, content, OWN)).resolves.toEqual({ status: 'over_ceiling', retryAfterSeconds: 2400 });
    expect(sendSingle).toHaveBeenCalledTimes(20);
    expect((await sendTestEmail(db.client, host, OTHER_ADMIN, content, OWN)).status).toBe('sent');
    // When the oldest leaves the window, one more goes.
    db.advance(2400_000);
    expect((await sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).status).toBe('sent');
    expect((await sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).status).toBe('over_ceiling');
  });

  it('a refusal before the claim (bad address, blocked) leaves no entry', async () => {
    const db = ceilingDb();
    const { host } = fakeHost();
    await sendTestEmail(db.client, host, ADMIN, content, typed('no es una dirección'));
    await sendTestEmail(db.client, host, { kind: 'refused', reason: 'not_admin' }, content, OWN);
    expect(db.entries).toEqual([]);
  });

  const broken: [string, DbOptions['claim']][] = [
    ['the claim fails', () => ({ data: null, error: { message: 'x' } })],
    ['the claim answers nothing', () => ({ data: null, error: null })],
    ['the claim answers ok without an id', () => ({ data: { ok: true } })],
    ['the claim answers an unknown refusal', () => ({ data: { ok: false, code: 'otro' } })],
    [
      'the claim throws',
      () => {
        throw new Error('boom');
      },
    ],
  ];
  for (const [name, claim] of broken) {
    it(`${name}: refused (fail closed), nothing sent`, async () => {
      const { host, sendSingle } = fakeHost();
      const db = fakeDb({ claim });
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'not_sent', reason: 'ceiling_check_failed' });
      expect(sendSingle).not.toHaveBeenCalled();
      expect(db.outcomes()).toEqual([]);
    });
  }

  it('an over-ceiling answer without a usable wait still refuses, with an hour', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb({ claim: () => ({ data: { ok: false, code: 'over_ceiling', retry_after_seconds: 'x' } }) });
    await expect(sendTestEmail(db.client, host, ADMIN, content, OWN)).resolves.toEqual({ status: 'over_ceiling', retryAfterSeconds: 3600 });
    expect(sendSingle).not.toHaveBeenCalled();
  });
});

describe('P9 and C3: the record of tests', () => {
  const cases: [string, SingleSendResult | 'throw', string, unknown][] = [
    ['sent', { status: 'sent' }, 'sent', { status: 'sent', to: TYPED }],
    ['refused by the host', { status: 'refused', reason: 'user_lookup_failed' }, 'refused', { status: 'not_sent', reason: 'user_lookup_failed' }],
    ['not configured', { status: 'not_configured' }, 'not_configured', { status: 'not_configured' }],
    ['the host throws', 'throw', 'failed', { status: 'not_sent', reason: 'send_failed' }],
  ];
  for (const [name, answer, outcome, expected] of cases) {
    it(`${name}: the outcome "${outcome}" is written once, with no address`, async () => {
      const { host } = fakeHost(answer === 'throw' ? { status: 'sent' } : answer);
      if (answer === 'throw') {
        host.sendSingle = async () => {
          throw new Error(`boom ${TYPED}`);
        };
      }
      const recordTestSend = vi.fn(async () => undefined);
      (host as any).recordTestSend = recordTestSend;
      const db = fakeDb();
      await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual(expected);
      expect(db.outcomes()).toEqual([{ name: 'email_test_send_outcome', args: { p_id: 'entrada-1', p_outcome: outcome } }]);
      expect(recordTestSend).toHaveBeenCalledWith({ adminId: 'admin-1', campaignId: null, destination: 'typed_address', outcome });
      // Nothing written to the database or to the host's record holds the address.
      expect(JSON.stringify(db.rpcs)).not.toContain('persona.prueba');
      expect(JSON.stringify(recordTestSend.mock.calls)).not.toContain('persona.prueba');
    });
  }

  it('a failure to write the outcome or the host\'s record does not change the result', async () => {
    const { host } = fakeHost();
    (host as any).recordTestSend = async () => {
      throw new Error('record failed');
    };
    const db = fakeDb({ outcome: () => ({ error: { message: 'x' } }) });
    await expect(sendTestEmail(db.client, host, ADMIN, content, typed(TYPED))).resolves.toEqual({ status: 'sent', to: TYPED });
  });

  it('logs nothing (no address in any log line)', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    try {
      const { host } = fakeHost({ status: 'refused', reason: 'provider_rejected' });
      await sendTestEmail(fakeDb().client, host, ADMIN, content, typed(TYPED));
      await sendTestEmail(fakeDb({ contacts: () => ({ error: { message: 'x' } }) }).client, host, ADMIN, content, typed(TYPED));
      await sendTestEmail(fakeDb({ claim: () => ({ error: { message: 'x' } }) }).client, host, ADMIN, content, typed(TYPED));
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('content and the host\'s answers', () => {
  it('sends nothing and claims nothing for invalid content', async () => {
    const { host, sendSingle } = fakeHost();
    const db = fakeDb();
    const result = await sendTestEmail(db.client, host, ADMIN, { ...content, blocks: [] }, typed(TYPED));
    expect(result.status).toBe('invalid');
    expect(sendSingle).not.toHaveBeenCalled();
    expect(db.rpcs).toEqual([]);
  });

  it('reports the host refusing, not being configured, or throwing', async () => {
    await expect(sendTestEmail(fakeDb().client, fakeHost({ status: 'refused', reason: 'suppressed_qa' }).host, ADMIN, content, OWN)).resolves.toEqual({
      status: 'not_sent',
      reason: 'suppressed_qa',
    });
    await expect(sendTestEmail(fakeDb().client, fakeHost({ status: 'not_configured' }).host, ADMIN, content, OWN)).resolves.toEqual({
      status: 'not_configured',
    });
    const { host } = fakeHost();
    host.sendSingle = async () => {
      throw new Error('boom');
    };
    await expect(sendTestEmail(fakeDb().client, host, ADMIN, content, OWN)).resolves.toEqual({ status: 'not_sent', reason: 'send_failed' });
  });
});
