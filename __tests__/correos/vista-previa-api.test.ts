// @vitest-environment node
/**
 * L6 and L7: `/api/admin/correos/vista-previa`, through GENERA's real host, outbound policy and
 * `deliverOutboundEmail`. The only stand-ins: the admin check (`lib/api-auth`), the database client, and the
 * provider SDK (a fake that records what it was asked to send). Invented people; no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';

const { sdkSend, auth } = vi.hoisted(() => ({
  sdkSend: vi.fn(),
  auth: {
    checkIsAdmin: vi.fn(),
    getForcedPasswordChangeVerdict: vi.fn(),
    client: null as any,
  },
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sdkSend };
  },
}));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: auth.checkIsAdmin,
  getForcedPasswordChangeVerdict: auth.getForcedPasswordChangeVerdict,
  createServiceRoleClient: () => auth.client,
}));

import handler from '../../pages/api/admin/correos/vista-previa';
import { BOLETIN_PRIVACY_REPLY_MAILBOX } from '../../lib/correos-host/boletin-wording';

const ADMIN = { id: 'admin-sintetico-1', email: 'admin.sintetico@example.test' };
const DOCENTE = { id: 'docente-sintetico-1', email: 'docente.sintetica@example.test' };
const OTHER = 'otra.persona@correos-prueba.invalid';

interface TenantOptions {
  profileSchoolId?: number | null;
  roleSchoolIds?: number[];
  schools?: any[];
  failProfile?: boolean;
  /** Release 10: accounts found by e-mail (the typed rule and the host's rule for addresses). */
  accounts?: { id: string; email: string; schoolId?: number | null; roleSchoolIds?: number[] }[];
  /** Release 10: rows of the two blocked-address reads, or an error. */
  contacts?: Record<string, unknown>[] | 'error';
  suppression?: Record<string, unknown>[] | 'error';
  /** Fix 1 (F2): the contacts read by pattern; no rows when absent. */
  legacy?: Record<string, unknown>[] | 'error';
  /** Release 10: the claim's answer (default: granted). */
  claim?: () => { data?: unknown; error?: unknown };
}

/**
 * A database stand-in: the outbound policy (the user's schools and each school's tenant kind; accounts by e-mail),
 * the two blocked-address reads, and the two functions of the record of tests (recorded in `rpcs`).
 */
function tenantClient(options: TenantOptions = {}) {
  const { profileSchoolId = null, roleSchoolIds = [], schools = [], failProfile = false, accounts = [] } = options;
  const rpcs: { name: string; args: Record<string, unknown> }[] = [];
  const reads: { table: string; eq?: unknown[] }[] = [];
  const accountOf = (id: string) => accounts.find((account) => account.id === id);
  return {
    rpcs,
    reads,
    async rpc(name: string, args: Record<string, unknown>) {
      rpcs.push({ name, args });
      if (name === 'email_test_send_claim') {
        const answer = options.claim ? options.claim() : { data: { ok: true, id: `entrada-${rpcs.length}` } };
        return { data: answer.data ?? null, error: answer.error ?? null };
      }
      if (name === 'email_test_send_outcome') return { data: true, error: null };
      return { data: null, error: { message: 'unexpected function' } };
    },
    from(table: string) {
      if (table === 'profiles') {
        const state: { id?: string; pattern?: string; in?: string[] } = {};
        const byEmail = () => {
          const wanted = state.pattern !== undefined ? [state.pattern.replace(/\\([\\%_])/g, '$1').toLowerCase()] : (state.in ?? []);
          return accounts.filter((account) => wanted.some((w) => w === account.email || w === account.email.toLowerCase())).map((a) => ({ id: a.id, email: a.email }));
        };
        const chain: any = {
          select: () => chain,
          eq: (_column: string, id: string) => {
            state.id = id;
            return chain;
          },
          ilike: (_column: string, pattern: string) => {
            state.pattern = pattern;
            return chain;
          },
          in: (_column: string, values: string[]) => {
            state.in = values;
            return chain;
          },
          limit: async () => ({ data: byEmail(), error: null }),
          then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve({ data: byEmail(), error: null }).then(resolve, reject),
          maybeSingle: async () => {
            if (failProfile) return { data: null, error: { message: 'lookup failed' } };
            const account = state.id ? accountOf(state.id) : undefined;
            return { data: { school_id: account ? account.schoolId ?? null : profileSchoolId }, error: null };
          },
        };
        return chain;
      }
      if (table === 'user_roles') {
        const state: { id?: string } = {};
        const chain: any = {
          select: () => chain,
          eq: (column: string, value: string) => {
            if (column === 'user_id') state.id = value;
            return chain;
          },
          not: async () => {
            const account = state.id ? accountOf(state.id) : undefined;
            return { data: (account ? account.roleSchoolIds ?? [] : roleSchoolIds).map((school_id) => ({ school_id })), error: null };
          },
        };
        return chain;
      }
      if (table === 'schools') {
        return {
          select: () => ({
            eq: (_column: string, id: number) => ({
              maybeSingle: async () => ({ data: schools.find((school) => school.id === id) ?? null, error: null }),
            }),
          }),
        };
      }
      if (table === 'email_contacts' || table === 'email_suppression') {
        const read: { table: string; eq?: unknown[]; ilike?: unknown[] } = { table };
        reads.push(read);
        const chain: any = {
          select: () => chain,
          eq: (...args: unknown[]) => {
            read.eq = args;
            return chain;
          },
          // Fix 1 (F2): the read of contacts by pattern, for rows stored with hidden characters around the address.
          ilike: (...args: unknown[]) => {
            read.ilike = args;
            return chain;
          },
          limit: async () => {
            const rows = read.ilike ? options.legacy : table === 'email_contacts' ? options.contacts : options.suppression;
            return rows === 'error' ? { data: null, error: { message: 'x' } } : { data: rows ?? [], error: null };
          },
        };
        return chain;
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

function signedInAs(user: { id: string; email: string } | null, isAdmin: boolean) {
  auth.checkIsAdmin.mockResolvedValue({ user, isAdmin, error: null });
}

async function call(method: string, body?: unknown) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: method as any,
    url: '/api/admin/correos/vista-previa',
    headers: { 'content-type': 'application/json' },
    body: body as any,
  });
  await handler(req, res);
  const raw = res._getData();
  return { status: res._getStatusCode(), raw: typeof raw === 'string' ? raw : JSON.stringify(raw), json: res._getJSONData?.() };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.example.test');
  vi.stubEnv('RESEND_API_KEY', 're_sintetica_falsa');
  vi.stubEnv('EMAIL_FROM_ADDRESS', '');
  vi.stubEnv('E2E_MAIL_OUTBOX', '');
  auth.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  auth.client = tenantClient();
  sdkSend.mockResolvedValue({ data: { id: 'mensaje-falso-1' }, error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A refusal must hold no email content. */
function expectNoEmailContent(raw: string) {
  expect(raw).not.toMatch(/<html|<!DOCTYPE|Novedades de este mes|fne-logo|PRUEBA/i);
}

describe('L6: who gets in', () => {
  it('a visitor gets 401 and no email content', async () => {
    signedInAs(null, false);
    for (const method of ['GET', 'POST']) {
      const result = await call(method);
      expect(result.status).toBe(401);
      expectNoEmailContent(result.raw);
    }
  });

  it('a non-admin gets 403 and no email content', async () => {
    signedInAs(DOCENTE, false);
    for (const method of ['GET', 'POST']) {
      const result = await call(method);
      expect(result.status).toBe(403);
      expectNoEmailContent(result.raw);
    }
  });

  it('an admin who must change their password first gets 403', async () => {
    signedInAs(ADMIN, true);
    auth.getForcedPasswordChangeVerdict.mockResolvedValue('must_change');
    const result = await call('GET');
    expect(result.status).toBe(403);
    expectNoEmailContent(result.raw);
  });

  it('an admin gets the sample in GENERA brand', async () => {
    signedInAs(ADMIN, true);
    const result = await call('GET');
    expect(result.status).toBe(200);
    expect(result.json.subject).toBe('Novedades de este mes');
    expect(result.json.html).toContain('https://genera.example.test/logos/correos-logo-gold.png');
    expect(result.json.html).toContain('#fdb933');
    expect(result.json.html).toContain('Fundación Nueva Educación');
    expect(result.json.html).toContain('https://genera.example.test/images/collaborative-photo.png');
    expect(result.json.text).toContain('Ver las actividades');
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('any other method gets 405 and sends nothing', async () => {
    signedInAs(ADMIN, true);
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const result = await call(method);
      expect(result.status).toBe(405);
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });
});

describe('L7: send a test (release 10: to the own address, or to ONE typed address)', () => {
  it("without `to`: exactly one message to the admin's own address, subject [PRUEBA], today's sender; counted and recorded", async () => {
    signedInAs(ADMIN, true);
    const result = await call('POST');
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: ADMIN.email });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const message = sdkSend.mock.calls[0][0];
    expect(message.to).toBe(ADMIN.email);
    expect(message.subject.startsWith('[PRUEBA] ')).toBe(true);
    // Today's sender (resolveSender's default), not the brand's campaign sender.
    expect(message.from).toBe('Genera <notificaciones@nuevaeducacion.org>');
    expect(message.from).not.toContain('boletin');
    // Replies go to the brand file's approved mailbox.
    expect(message.reply_to).toBe(BOLETIN_PRIVACY_REPLY_MAILBOX);
    expect(message.html).toContain('correos-logo-gold.png');
    expect(typeof message.text).toBe('string');
    expect(message).not.toHaveProperty('cc');
    expect(message).not.toHaveProperty('bcc');
    // R10 P8/P9: the test to the own address is counted and recorded (no address in the record).
    expect(auth.client.rpcs).toEqual([
      { name: 'email_test_send_claim', args: { p_admin_id: ADMIN.id, p_campaign_id: null, p_destination: 'own_account' } },
      { name: 'email_test_send_outcome', args: { p_id: 'entrada-1', p_outcome: 'sent' } },
    ]);
  });

  it('asks the outbound policy first (a failed lookup refuses and sends nothing)', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({ failProfile: true });
    const result = await call('POST');
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'user_lookup_failed' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('P2: a typed address gets exactly one message, to exactly that address; recorded as a typed test', async () => {
    signedInAs(ADMIN, true);
    const result = await call('POST', { to: `  ${OTHER}  ` });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ status: 'sent', to: OTHER });
    expect(sdkSend).toHaveBeenCalledTimes(1);
    const message = sdkSend.mock.calls[0][0];
    expect(message.to).toBe(OTHER);
    expect(message.subject.startsWith('[PRUEBA] ')).toBe(true);
    expect(message.from).toBe('Genera <notificaciones@nuevaeducacion.org>');
    expect(JSON.stringify(message)).not.toContain(ADMIN.email);
    expect(auth.client.rpcs.map((r: any) => [r.name, r.args.p_destination ?? r.args.p_outcome])).toEqual([
      ['email_test_send_claim', 'typed_address'],
      ['email_test_send_outcome', 'sent'],
    ]);
    expect(JSON.stringify(auth.client.rpcs)).not.toContain('correos-prueba.invalid');
  });

  it('P4: nothing else in the body or the query adds a recipient; `to` is honoured, every other field ignored', async () => {
    signedInAs(ADMIN, true);
    const SECOND = 'segunda.persona@correos-prueba.invalid';
    const extras = { email: SECOND, recipient: SECOND, recipients: [SECOND], cc: SECOND, bcc: [SECOND], address: SECOND, reply_to: SECOND };
    // With `to`: one message, to `to` only.
    expect((await call('POST', { to: OTHER, ...extras })).status).toBe(200);
    // Without `to`: one message, to the admin only (the other fields are never read).
    expect((await call('POST', extras)).status).toBe(200);
    expect(sdkSend).toHaveBeenCalledTimes(2);
    expect(sdkSend.mock.calls[0][0].to).toBe(OTHER);
    expect(sdkSend.mock.calls[1][0].to).toBe(ADMIN.email);
    for (const [message] of sdkSend.mock.calls) {
      expect(message).not.toHaveProperty('cc');
      expect(message).not.toHaveProperty('bcc');
      expect(JSON.stringify(message)).not.toContain(SECOND);
    }
  });

  it('P4: a `to` in the query string is never read', async () => {
    signedInAs(ADMIN, true);
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'POST',
      url: `/api/admin/correos/vista-previa?to=${encodeURIComponent(OTHER)}`,
      query: { to: OTHER },
      headers: { 'content-type': 'application/json' },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(sdkSend.mock.calls[0][0].to).toBe(ADMIN.email);
  });

  it('P4: a list, an array, an object, a display-name form, a line break or an empty `to` is refused (422), nothing sent or counted', async () => {
    signedInAs(ADMIN, true);
    for (const to of [
      [OTHER],
      [OTHER, 'segunda@correos-prueba.invalid'],
      { address: OTHER },
      `${OTHER}, segunda@correos-prueba.invalid`,
      `${OTHER};segunda@correos-prueba.invalid`,
      `Otra Persona <${OTHER}>`,
      `${OTHER}\r\nBcc: segunda@correos-prueba.invalid`,
      '',
      '   ',
      null,
      `${'a'.repeat(260)}@correos-prueba.invalid`,
    ]) {
      const result = await call('POST', { to });
      expect(result.status, JSON.stringify(to)).toBe(422);
      expect(result.json).toEqual({ status: 'not_sent', reason: 'address_invalid' });
    }
    expect(sdkSend).not.toHaveBeenCalled();
    expect(auth.client.rpcs).toEqual([]);
  });

  it('fix 1 (F1): a hidden character at the start, in the middle or at the end, or a trailing dot: address_invalid; nothing sent, read or counted', async () => {
    signedInAs(ADMIN, true);
    const values: string[] = [`${OTHER}.`];
    for (const hidden of ['\u200b', '\u00a0', '\u2060', '\ufeff', '\u202e']) {
      values.push(`${hidden}${OTHER}`, OTHER.replace('@', `${hidden}@`), `${OTHER}${hidden}`);
    }
    for (const to of values) {
      auth.client = tenantClient();
      const result = await call('POST', { to });
      expect(result.status, JSON.stringify(to)).toBe(422);
      expect(result.json).toEqual({ status: 'not_sent', reason: 'address_invalid' });
      expect(auth.client.rpcs).toEqual([]);
      expect(auth.client.reads).toEqual([]);
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('fix 1 (F2): a contact stored with hidden characters around the address, unsubscribed, still blocks; nothing sent or counted', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({
      legacy: [{ email_normalized: `\u00a0${OTHER.toUpperCase()}\u00a0`, suppressed_at: null, unsubscribed_at: '2026-11-01T10:00:00Z', anonymized_at: null }],
    });
    const result = await call('POST', { to: OTHER });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'address_blocked' });
    expect(auth.client.rpcs).toEqual([]);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('P5: an address Correos holds as blocked or unsubscribed (any capitals) is refused with one reason; nothing sent or counted', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({ contacts: [{ suppressed_at: null, unsubscribed_at: '2026-11-01T10:00:00Z', anonymized_at: null }] });
    const result = await call('POST', { to: ` ${OTHER.toUpperCase()} ` });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'address_blocked' });
    expect(auth.client.reads.find((r: any) => r.table === 'email_contacts').eq).toEqual(['email_normalized', OTHER]);
    auth.client = tenantClient({ suppression: [{ email_hash: 'x' }] });
    expect((await call('POST', { to: OTHER })).json).toEqual({ status: 'not_sent', reason: 'address_blocked' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('P6: a blocked-address lookup that fails refuses; nothing sent or counted', async () => {
    signedInAs(ADMIN, true);
    for (const options of [{ contacts: 'error' as const }, { suppression: 'error' as const }]) {
      auth.client = tenantClient(options);
      const result = await call('POST', { to: OTHER });
      expect(result.status).toBe(422);
      expect(result.json).toEqual({ status: 'not_sent', reason: 'address_check_failed' });
      expect(auth.client.rpcs).toEqual([]);
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it("P7: a typed address of a QA-school account is refused by the host's own rule; nothing sent or counted", async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({
      accounts: [{ id: 'cuenta-qa-1', email: OTHER, roleSchoolIds: [257] }],
      schools: [{ id: 257, tenant_kind: 'qa', internal_zoom_testing_enabled: false }],
    });
    const result = await call('POST', { to: OTHER });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'host_refused' });
    expect(sdkSend).not.toHaveBeenCalled();
    expect(auth.client.rpcs).toEqual([]);
  });

  it('P8: over the ceiling: 429 with the wait, nothing sent', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({ claim: () => ({ data: { ok: false, code: 'over_ceiling', limit: 20, retry_after_seconds: 754 } }) });
    for (const body of [{ to: OTHER }, undefined]) {
      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: 'POST',
        url: '/api/admin/correos/vista-previa',
        headers: { 'content-type': 'application/json' },
        body: body as any,
      });
      await handler(req, res);
      expect(res._getStatusCode()).toBe(429);
      expect(res._getJSONData()).toEqual({ status: 'not_sent', reason: 'over_ceiling', retryAfterSeconds: 754 });
      expect(res.getHeader('Retry-After')).toBe('754');
    }
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('P8: a claim that cannot be made refuses (fail closed), nothing sent', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({ claim: () => ({ error: { message: 'x' } }) });
    const result = await call('POST', { to: OTHER });
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'ceiling_check_failed' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('a visitor and a non-admin send nothing', async () => {
    signedInAs(null, false);
    expect((await call('POST', { to: OTHER })).status).toBe(401);
    signedInAs(DOCENTE, false);
    expect((await call('POST', { to: OTHER })).status).toBe(403);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('an admin tied to a QA school sends nothing (suppressed, not a real send)', async () => {
    signedInAs(ADMIN, true);
    auth.client = tenantClient({
      profileSchoolId: null,
      roleSchoolIds: [257],
      schools: [{ id: 257, tenant_kind: 'qa', internal_zoom_testing_enabled: false }],
    });
    const result = await call('POST');
    expect(result.status).toBe(422);
    expect(result.json).toEqual({ status: 'not_sent', reason: 'suppressed_qa' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('reports "not configured" and sends nothing when the mail service is not configured', async () => {
    signedInAs(ADMIN, true);
    vi.stubEnv('RESEND_API_KEY', '');
    const result = await call('POST');
    expect(result.status).toBe(503);
    expect(result.json).toEqual({ status: 'not_configured' });
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('reports "not configured" and sends nothing when the sender is invalid', async () => {
    signedInAs(ADMIN, true);
    vi.stubEnv('EMAIL_FROM_ADDRESS', 'no es un remitente');
    const result = await call('POST');
    expect(result.status).toBe(503);
    expect(sdkSend).not.toHaveBeenCalled();
  });

  it('a provider refusal is reported as not sent', async () => {
    signedInAs(ADMIN, true);
    sdkSend.mockResolvedValue({ data: null, error: { message: 'rechazado', statusCode: 422 } });
    const result = await call('POST');
    expect(result.status).toBe(422);
    expect(result.json.status).toBe('not_sent');
    expect(sdkSend).toHaveBeenCalledTimes(1);
  });
});
