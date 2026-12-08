// @vitest-environment node
/**
 * Correos release 10 (scenarios R10 P7, P10): the outbound rule of its own for ONE test message to ONE address an
 * admin typed (`authorizeAdminTypedTestEmail`, scope `admin_typed_test`), and GENERA's single-message path choosing
 * the rule from the destination's kind. Invented people and addresses; a fake transport; no network.
 *
 *   - the rule takes exactly one string; a list, an array, a display-name form or a line break is refused unread;
 *   - an address of a GENERA account is judged as that account (QA school suppressed, failed lookups refuse);
 *   - no other rule ever answers `admin_typed_test`, and nothing but the host's single-message path calls the rule:
 *     the campaign path (outbound rule for a group, the group sender) cannot obtain it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';

const { auth, typedRule } = vi.hoisted(() => ({
  auth: { client: null as any },
  typedRule: { calls: [] as unknown[] },
}));

vi.mock('../../../lib/api-auth', () => ({
  checkIsAdmin: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  createServiceRoleClient: () => auth.client,
}));

// The real rule, wrapped so a test can see every call to it.
vi.mock('../../../lib/email/outbound-policy', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/email/outbound-policy')>('../../../lib/email/outbound-policy');
  return {
    ...actual,
    authorizeAdminTypedTestEmail: async (...args: Parameters<typeof actual.authorizeAdminTypedTestEmail>) => {
      typedRule.calls.push(args[1]);
      return actual.authorizeAdminTypedTestEmail(...args);
    },
  };
});

import {
  authorizeAdminTypedTestEmail,
  authorizeRecipientUsersEmail,
  authorizeSchoolEmail,
  authorizeUserEmail,
  authorizeUsersEmailGroup,
  PUBLIC_OUTBOUND_EMAIL,
} from '../../../lib/email/outbound-policy';
import { buildCampaignHost, buildCorreosHost, generaRefusedAddresses } from '../../../lib/correos-host/host';

const TYPED = 'persona.tecleada@example.test';
const CLIENT_SCHOOL = { id: 11, tenant_kind: 'client', internal_zoom_testing_enabled: false };
const QA_SCHOOL = { id: 257, tenant_kind: 'qa', internal_zoom_testing_enabled: false };

interface Account {
  id: string;
  email: string;
  schoolId?: number | null;
  roleSchoolIds?: number[];
}

/**
 * A database stand-in: `profiles` by e-mail (ilike, recorded) and by id, active roles, and schools. Options make a
 * read fail. It answers both the single-user rule and the group rule's chains.
 */
function policyDb(accounts: Account[], schools: any[] = [CLIENT_SCHOOL, QA_SCHOOL], fail: { byEmail?: boolean; roles?: boolean; throwByEmail?: boolean } = {}) {
  const patterns: string[] = [];
  const client = {
    from(table: string) {
      if (table === 'profiles') {
        const state: { pattern?: string; id?: string; in?: string[] } = {};
        const chain: any = {
          select: () => chain,
          ilike: (_column: string, pattern: string) => {
            if (fail.throwByEmail) throw new Error('boom');
            state.pattern = pattern;
            patterns.push(pattern);
            return chain;
          },
          in: (_c: string, values: string[]) => {
            state.in = values;
            return chain;
          },
          eq: (_column: string, id: string) => {
            state.id = id;
            return chain;
          },
          order: () => chain,
          gt: () => chain,
          limit: async (count?: number) => {
            if (state.pattern !== undefined) {
              if (fail.byEmail) return { data: null, error: { message: 'x' } };
              // ilike with the escapes removed, any letter case; at most `count` rows, as the database answers.
              const plain = state.pattern.replace(/\\([\\%_])/g, '$1').toLowerCase();
              const found = accounts.filter((a) => a.email.toLowerCase() === plain).map((a) => ({ id: a.id, email: a.email }));
              return { data: typeof count === 'number' ? found.slice(0, count) : found, error: null };
            }
            return { data: accounts.filter((a) => state.in?.includes(a.id)).map((a) => ({ id: a.id, school_id: a.schoolId ?? null })), error: null };
          },
          maybeSingle: async () => {
            const account = accounts.find((a) => a.id === state.id);
            return { data: account ? { school_id: account.schoolId ?? null } : null, error: null };
          },
        };
        return chain;
      }
      if (table === 'user_roles') {
        const state: { id?: string; in?: string[] } = {};
        const chain: any = {
          select: () => chain,
          eq: (column: string, value: string) => {
            if (column === 'user_id') state.id = value;
            return chain;
          },
          in: (_c: string, values: string[]) => {
            state.in = values;
            return chain;
          },
          order: () => chain,
          gt: () => chain,
          limit: async () => {
            if (fail.roles) return { data: null, error: { message: 'x' } };
            const rows = accounts
              .filter((a) => state.in?.includes(a.id))
              .flatMap((a) => (a.roleSchoolIds ?? []).map((school_id, i) => ({ id: `${a.id}-${i}`, user_id: a.id, school_id })));
            return { data: rows, error: null };
          },
          // The single-user rule awaits the chain after `not`; the group rule goes on to order and limit.
          not: () => chain,
          then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
            if (fail.roles) return Promise.resolve({ data: null, error: { message: 'x' } }).then(resolve, reject);
            const account = accounts.find((a) => a.id === state.id);
            return Promise.resolve({ data: (account?.roleSchoolIds ?? []).map((school_id) => ({ school_id })), error: null }).then(resolve, reject);
          },
        };
        return chain;
      }
      if (table === 'schools') {
        const state: { id?: number; in?: number[] } = {};
        const chain: any = {
          select: () => chain,
          eq: (_c: string, id: number) => {
            state.id = id;
            return chain;
          },
          in: (_c: string, values: number[]) => {
            state.in = values;
            return chain;
          },
          order: () => chain,
          gt: () => chain,
          limit: async () => ({ data: schools.filter((s) => state.in?.includes(s.id)), error: null }),
          maybeSingle: async () => ({ data: schools.find((s) => s.id === state.id) ?? null, error: null }),
        };
        return chain;
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { client: client as any, patterns };
}

beforeEach(() => {
  typedRule.calls = [];
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.example.test');
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa_no_real');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('VERCEL_ENV', '');
  auth.client = policyDb([]).client;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('authorizeAdminTypedTestEmail: the rule of its own', () => {
  it('an address with no account: allowed under the scope admin_typed_test (not the visitor rule, not the admin\'s)', async () => {
    const decision = await authorizeAdminTypedTestEmail(policyDb([]).client, TYPED);
    expect(decision).toEqual({ kind: 'allow', scope: 'admin_typed_test' });
    expect(decision).not.toEqual(PUBLIC_OUTBOUND_EMAIL);
  });

  it('an address of an account of a client school: judged as that account, allowed as a typed test', async () => {
    const db = policyDb([{ id: 'u-cliente', email: 'Persona.Tecleada@Example.test', schoolId: 11 }]);
    await expect(authorizeAdminTypedTestEmail(db.client, TYPED)).resolves.toEqual({ kind: 'allow', scope: 'admin_typed_test' });
  });

  it('P7: an address of an account tied to a QA school (by profile or by role, any letter case) is suppressed', async () => {
    for (const account of [
      { id: 'u-qa', email: TYPED, schoolId: 257 },
      { id: 'u-qa', email: TYPED.toUpperCase(), schoolId: 11, roleSchoolIds: [257] },
    ]) {
      await expect(authorizeAdminTypedTestEmail(policyDb([account]).client, ` ${TYPED} `)).resolves.toEqual({
        kind: 'suppressed_qa',
        schoolId: 257,
        reason: 'qa_tenant',
      });
    }
  });

  it('P7: two accounts with the address, one of them QA: suppressed', async () => {
    const db = policyDb([
      { id: 'u-1', email: TYPED, schoolId: 11 },
      { id: 'u-2', email: TYPED, schoolId: 257 },
    ]);
    await expect(authorizeAdminTypedTestEmail(db.client, TYPED)).resolves.toMatchObject({ kind: 'suppressed_qa' });
  });

  it('P7: a lookup that fails (accounts by address, roles, a throw, an unknown school) refuses', async () => {
    await expect(authorizeAdminTypedTestEmail(policyDb([], undefined, { byEmail: true }).client, TYPED)).resolves.toEqual({ kind: 'refuse', reason: 'user_lookup_failed' });
    await expect(authorizeAdminTypedTestEmail(policyDb([], undefined, { throwByEmail: true }).client, TYPED)).resolves.toEqual({ kind: 'refuse', reason: 'user_lookup_failed' });
    await expect(
      authorizeAdminTypedTestEmail(policyDb([{ id: 'u-1', email: TYPED, schoolId: 11 }], undefined, { roles: true }).client, TYPED)
    ).resolves.toEqual({ kind: 'refuse', reason: 'user_lookup_failed' });
    await expect(authorizeAdminTypedTestEmail(policyDb([{ id: 'u-1', email: TYPED, schoolId: 999 }]).client, TYPED)).resolves.toMatchObject({ kind: 'refuse' });
  });

  it('P7 (fix 1, F3): a read of accounts that comes back full refuses, never allows (an account may be cut off)', async () => {
    // profiles.email is not unique: 21 accounts share the address in different capitals; the one of the QA school is
    // the 21st, beyond the 20 rows read.
    const capitals = (index: number) => TYPED.split('').map((c, i) => ((index >> i % 5) & 1 ? c.toUpperCase() : c)).join('');
    const many: Account[] = Array.from({ length: 20 }, (_, index) => ({ id: `u-${index}`, email: capitals(index), schoolId: 11 }));
    many.push({ id: 'u-qa', email: TYPED.toUpperCase(), schoolId: 257 });
    await expect(authorizeAdminTypedTestEmail(policyDb(many).client, TYPED)).resolves.toEqual({ kind: 'refuse', reason: 'user_lookup_failed' });
    // Exactly 20 ordinary rows is a full read too: refused.
    await expect(authorizeAdminTypedTestEmail(policyDb(many.slice(0, 20)).client, TYPED)).resolves.toEqual({
      kind: 'refuse',
      reason: 'user_lookup_failed',
    });
  });

  it('P7 (fix 1, F3): 19 rows of which the last belongs to the QA school are refused; 19 ordinary rows are allowed', async () => {
    const ordinary: Account[] = Array.from({ length: 19 }, (_, index) => ({ id: `u-${index}`, email: index % 2 ? TYPED.toUpperCase() : TYPED, schoolId: 11 }));
    await expect(authorizeAdminTypedTestEmail(policyDb(ordinary).client, TYPED)).resolves.toEqual({ kind: 'allow', scope: 'admin_typed_test' });
    const lastIsQa = [...ordinary.slice(0, 18), { id: 'u-qa', email: TYPED, schoolId: 257 }];
    await expect(authorizeAdminTypedTestEmail(policyDb(lastIsQa).client, TYPED)).resolves.toMatchObject({ kind: 'suppressed_qa' });
  });

  it('looks the address up as one exact pattern (LIKE wildcards escaped), never as a list', async () => {
    const db = policyDb([]);
    await authorizeAdminTypedTestEmail(db.client, 'per_sona%x@example.test');
    expect(db.patterns).toEqual(['per\\_sona\\%x@example.test']);
  });

  it('one string only: an array, a list, a display-name form, a line break or a control character is refused unread', async () => {
    for (const value of [
      [TYPED],
      [TYPED, 'otra@example.test'],
      { address: TYPED },
      null,
      undefined,
      42,
      '',
      '   ',
      `${TYPED},otra@example.test`,
      `${TYPED};otra@example.test`,
      `${TYPED} otra@example.test`,
      `Persona <${TYPED}>`,
      `${TYPED}\n`,
      `${TYPED}\r\nBcc: otra@example.test`,
      'persona\u0000@example.test',
      'persona@@example.test',
      '@example.test',
      `${'a'.repeat(250)}@example.test`,
    ]) {
      const db = policyDb([]);
      await expect(authorizeAdminTypedTestEmail(db.client, value), JSON.stringify(value)).resolves.toEqual({ kind: 'refuse', reason: 'invalid_recipient' });
      expect(db.patterns).toEqual([]);
    }
  });
});

describe('P10: no other rule answers admin_typed_test', () => {
  it('the per-user, group, recipient-list, school and public rules never give the typed-test scope', async () => {
    const accounts: Account[] = [
      { id: 'u-sin', email: 'sin.colegio@example.test' },
      { id: 'u-cliente', email: 'cliente@example.test', schoolId: 11 },
    ];
    const db = policyDb(accounts).client;
    const decisions = [
      PUBLIC_OUTBOUND_EMAIL,
      await authorizeUserEmail(db, 'u-sin'),
      await authorizeUserEmail(db, 'u-cliente'),
      await authorizeRecipientUsersEmail(db, ['u-sin', 'u-cliente']),
      await authorizeSchoolEmail(db, 11),
    ];
    const group = await authorizeUsersEmailGroup(db, ['u-sin', 'u-cliente']);
    expect(group.ok).toBe(true);
    if (group.ok) decisions.push(...group.decisions.values());
    for (const decision of decisions) {
      expect(decision.kind).toBe('allow');
      expect((decision as { scope?: string }).scope).not.toBe('admin_typed_test');
    }
  });

  it('in the code, the rule is called only by the host\'s single-message path, and the scope is named only by the policy', () => {
    const roots = ['lib', 'pages', 'components'].map((dir) => path.join(process.cwd(), dir));
    const files = (root: string): string[] =>
      fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
        const absolute = path.join(root, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(absolute);
        return /\.(?:ts|tsx|js|jsx|mjs)$/.test(entry.name) ? [absolute] : [];
      });
    const all = roots.flatMap(files);
    const relative = (file: string) => path.relative(process.cwd(), file).split(path.sep).join('/');
    const callers = all.filter((file) => /authorizeAdminTypedTestEmail/.test(fs.readFileSync(file, 'utf8'))).map(relative).sort();
    expect(callers).toEqual(['lib/correos-host/host.ts', 'lib/email/outbound-policy.ts']);
    const scopeNamed = all.filter((file) => /admin_typed_test/.test(fs.readFileSync(file, 'utf8'))).map(relative).sort();
    expect(scopeNamed).toEqual(['lib/email/outbound-policy.ts']);

    // Inside the host, the rule is used in sendSingle and nowhere else (not in the campaign or visitor paths).
    const host = fs.readFileSync(path.join(process.cwd(), 'lib/correos-host/host.ts'), 'utf8');
    const start = host.indexOf('async function sendSingle(');
    const end = host.indexOf('\nfunction toSendResult(', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const uses = [...host.matchAll(/authorizeAdminTypedTestEmail\(/g)].map((m) => m.index ?? -1);
    expect(uses.length).toBe(1);
    expect(uses[0]).toBeGreaterThan(start);
    expect(uses[0]).toBeLessThan(end);
  });

  it('the campaign path (its outbound rule for a group and its group sender) never calls the typed rule', async () => {
    auth.client = policyDb([{ id: 'u-cliente', email: TYPED, schoolId: 11 }]).client;
    const { req } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST', url: '/api/correos/cron' });
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ data: [{ id: 'm-1' }] }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const campaign = buildCampaignHost(req, { batchFetch: fetchImpl, policyDb: auth.client });
    expect(campaign).not.toHaveProperty('sendSingle');
    await campaign.refusedAddresses([TYPED, 'otra@example.test']);
    await generaRefusedAddresses(auth.client, [TYPED]);
    await campaign.campaignSender.sendGroup(
      [{ to: TYPED, subject: 'Asunto', html: '<p>Hola</p>', text: 'Hola', headers: {}, tags: [{ name: 'correos', value: 'campana' }] }],
      'correos-0123456789abcdef0123456789abcdef'
    );
    expect(typedRule.calls).toEqual([]);
  });
});

describe('GENERA\'s sendSingle chooses the rule from the destination\'s kind', () => {
  function host(transport = vi.fn(async () => ({ data: { id: 'mensaje-falso' }, error: null }))) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST', url: '/api/admin/correos/vista-previa' });
    return { host: buildCorreosHost(req, res, { transport: transport as any }), transport };
  }
  const message = { subject: '[PRUEBA] Asunto', html: '<p>Hola</p>', text: 'Hola' };

  it('declares that it holds a rule for a typed test address', () => {
    expect(host().host.typedTestAddresses).toBe(true);
  });

  it('a typed test goes through the typed rule only, to exactly that one address', async () => {
    const { host: h, transport } = host();
    await expect(h.sendSingle({ ...message, to: { kind: 'typed_test', address: TYPED, adminId: 'admin-1' } })).resolves.toEqual({ status: 'sent' });
    expect(typedRule.calls).toEqual([TYPED]);
    expect(transport).toHaveBeenCalledTimes(1);
    const sent = (transport.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(sent.to).toBe(TYPED);
    expect(sent).not.toHaveProperty('cc');
    expect(sent).not.toHaveProperty('bcc');
  });

  it('the own address keeps the per-user rule and never calls the typed rule', async () => {
    const { host: h, transport } = host();
    await expect(h.sendSingle({ ...message, to: { kind: 'own_account', address: 'admin@example.test', userId: 'u-admin' } })).resolves.toEqual({ status: 'sent' });
    expect(typedRule.calls).toEqual([]);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('P7: a typed address of a QA-school account is suppressed, nothing handed to the provider', async () => {
    auth.client = policyDb([{ id: 'u-qa', email: TYPED, roleSchoolIds: [257] }]).client;
    const { host: h, transport } = host();
    await expect(h.sendSingle({ ...message, to: { kind: 'typed_test', address: TYPED, adminId: 'admin-1' } })).resolves.toEqual({
      status: 'refused',
      reason: 'suppressed_qa',
    });
    expect(transport).not.toHaveBeenCalled();
  });

  it('a typed address that is a list, or a destination of no known kind, is refused and never sent', async () => {
    const { host: h, transport } = host();
    await expect(h.sendSingle({ ...message, to: { kind: 'typed_test', address: `${TYPED},otra@example.test`, adminId: 'admin-1' } })).resolves.toEqual({
      status: 'refused',
      reason: 'invalid_recipient',
    });
    await expect(h.sendSingle({ ...message, to: { kind: 'typed_test', address: [TYPED] as any, adminId: 'admin-1' } })).resolves.toMatchObject({ status: 'refused' });
    await expect(h.sendSingle({ ...message, to: { address: TYPED, userId: 'admin-1' } as any })).resolves.toEqual({ status: 'refused', reason: 'destination_unknown' });
    await expect(h.sendSingle({ ...message, to: { kind: 'list', address: TYPED } as any })).resolves.toEqual({ status: 'refused', reason: 'destination_unknown' });
    expect(transport).not.toHaveBeenCalled();
  });
});
