import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveSchoolProviderDisposition } from '../simulation/tenant-policy';
import { isQaSimulationSchoolId } from '../simulation/constants';
import { parseSchoolTenantControls, SCHOOL_TENANT_CONTROLS_SELECT } from '../types/tenant-kind';

export type OutboundEmailAuthorization =
  | {
      kind: 'allow';
      /**
       * `admin_typed_test` (Correos release 10): ONE test message to ONE address an admin typed. Only
       * `authorizeAdminTypedTestEmail` gives it, and only the Correos test path calls that.
       */
      scope: 'public' | 'client' | 'operator' | 'unscoped_user' | 'admin_typed_test';
      schoolId?: number;
    }
  | { kind: 'suppressed_qa'; schoolId: number; reason: 'qa_tenant' }
  | {
      kind: 'refuse';
      reason: 'invalid_school' | 'school_lookup_failed' | 'qa_school_not_allowlisted' | 'user_lookup_failed' | 'invalid_recipient';
    };

/** Public website messages are unambiguously outside any tenant. */
export const PUBLIC_OUTBOUND_EMAIL: OutboundEmailAuthorization = Object.freeze({
  kind: 'allow',
  scope: 'public',
});

export async function authorizeSchoolEmail(
  client: SupabaseClient,
  schoolId: unknown
): Promise<OutboundEmailAuthorization> {
  const decision = await resolveSchoolProviderDisposition(client, schoolId);
  if (decision.kind === 'suppressed_qa') {
    return { kind: 'suppressed_qa', schoolId: decision.schoolId, reason: 'qa_tenant' };
  }
  if (decision.kind === 'refuse') {
    const reason = decision.reason === 'invalid_school_id'
      ? 'invalid_school'
      : decision.reason;
    return { kind: 'refuse', reason };
  }
  return {
    kind: 'allow',
    scope: decision.tenantKind,
    schoolId: decision.schoolId,
  };
}

/**
 * Resolve every school attached to a user. A QA association wins over any
 * sendable association so multi-role users cannot leak mail through a client role.
 */
export async function authorizeUserEmail(
  client: SupabaseClient,
  userId: string
): Promise<OutboundEmailAuthorization> {
  if (!userId) return { kind: 'refuse', reason: 'user_lookup_failed' };

  const [{ data: profile, error: profileError }, { data: roles, error: rolesError }] =
    await Promise.all([
      client.from('profiles').select('school_id').eq('id', userId).maybeSingle(),
      client
        .from('user_roles')
        .select('school_id')
        .eq('user_id', userId)
        .eq('is_active', true)
        .not('school_id', 'is', null),
    ]);

  if (profileError || rolesError || (roles !== null && !Array.isArray(roles))) {
    return { kind: 'refuse', reason: 'user_lookup_failed' };
  }

  const ids = new Set<number>();
  const profileSchoolId = Number(profile?.school_id);
  if (Number.isSafeInteger(profileSchoolId) && profileSchoolId > 0) ids.add(profileSchoolId);
  for (const role of roles ?? []) {
    const roleSchoolId = Number(role?.school_id);
    if (Number.isSafeInteger(roleSchoolId) && roleSchoolId > 0) ids.add(roleSchoolId);
  }

  if (ids.size === 0) return { kind: 'allow', scope: 'unscoped_user' };

  let allowed: OutboundEmailAuthorization | null = null;
  for (const schoolId of ids) {
    const decision = await authorizeSchoolEmail(client, schoolId);
    if (decision.kind === 'suppressed_qa') return decision;
    if (decision.kind === 'refuse') return decision;
    allowed = decision;
  }
  return allowed ?? { kind: 'refuse', reason: 'user_lookup_failed' };
}

// ---------------------------------------------------------------------------------------------------------
// One test message to one address an admin typed (Correos release 10)
// ---------------------------------------------------------------------------------------------------------

/** The longest address the typed-test rule judges (the database's own limit for an address). */
const TYPED_TEST_MAX_ADDRESS = 254;
/**
 * Accounts read for one typed address at most (an address is one account; more is a data fault, judged all). A read
 * that comes back with this many rows may have cut an account off, so it refuses (`user_lookup_failed`).
 */
const TYPED_TEST_ACCOUNT_READ = 20;
// eslint-disable-next-line no-control-regex
const TYPED_TEST_FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\s"()[\]\\:;,<>]/;

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * The rule of its own for a Correos test email to an address an admin typed: ONE message to ONE address, never a
 * list. It takes exactly one string and nothing else (an array, a list in one string, a display-name form, a line
 * break or a control character is `invalid_recipient`). It does not pretend the address is the admin's and is not
 * the visitor rule: when the address belongs to a platform account (any letter case), it is judged as that
 * account (`authorizeUserEmail`: tied to a QA school is suppressed, a school or user that cannot be read refuses);
 * a failed account lookup refuses, and so does one that comes back full (`TYPED_TEST_ACCOUNT_READ` rows). Otherwise, and when every account found is allowed, the answer is the scope
 * `admin_typed_test`.
 *
 * Callers: only the Correos host's single-message path, for a destination of kind `typed_test`
 * (`lib/correos-host/host.ts`). A list send, a campaign send or any other path must never call it; a repository
 * test holds that.
 */
export async function authorizeAdminTypedTestEmail(
  client: SupabaseClient,
  address: unknown
): Promise<OutboundEmailAuthorization> {
  if (typeof address !== 'string') return { kind: 'refuse', reason: 'invalid_recipient' };
  const trimmed = address.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > TYPED_TEST_MAX_ADDRESS ||
    TYPED_TEST_FORBIDDEN.test(address.replace(/^ +| +$/g, '')) ||
    trimmed.indexOf('@') <= 0 ||
    trimmed.indexOf('@') !== trimmed.lastIndexOf('@')
  ) {
    return { kind: 'refuse', reason: 'invalid_recipient' };
  }

  let accounts: string[];
  try {
    const { data, error } = await client
      .from('profiles')
      .select('id, email')
      .ilike('email', escapeLikePattern(trimmed))
      .limit(TYPED_TEST_ACCOUNT_READ);
    if (error || !Array.isArray(data)) return { kind: 'refuse', reason: 'user_lookup_failed' };
    // A full read may have left an account of a QA school unread: never allow on it.
    if (data.length >= TYPED_TEST_ACCOUNT_READ) return { kind: 'refuse', reason: 'user_lookup_failed' };
    const lower = trimmed.toLowerCase();
    accounts = [
      ...new Set(
        (data as { id?: unknown; email?: unknown }[])
          .filter((row) => typeof row?.email === 'string' && row.email.trim().toLowerCase() === lower)
          .map((row) => (typeof row.id === 'string' ? row.id : ''))
      ),
    ];
  } catch {
    return { kind: 'refuse', reason: 'user_lookup_failed' };
  }

  for (const userId of accounts) {
    if (!userId) return { kind: 'refuse', reason: 'user_lookup_failed' };
    let decision: OutboundEmailAuthorization;
    try {
      decision = await authorizeUserEmail(client, userId);
    } catch {
      return { kind: 'refuse', reason: 'user_lookup_failed' };
    }
    if (decision.kind !== 'allow') return decision;
  }
  return { kind: 'allow', scope: 'admin_typed_test' };
}

// ---------------------------------------------------------------------------------------------------------
// The group form of authorizeUserEmail (Correos release 6)
// ---------------------------------------------------------------------------------------------------------

/** Ids per `.in(...)` list (request URLs stay small). */
export const USER_GROUP_IN_CHUNK = 100;
const GROUP_READ_PAGE = 1000;
const GROUP_PARALLEL = 4;

export type UsersEmailGroupResult =
  | { ok: true; decisions: Map<string, OutboundEmailAuthorization> }
  | { ok: false };

async function boundedAll<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(GROUP_PARALLEL, items.length) }, worker));
  return out;
}

/**
 * Every row whose key is in `keys`, read in chunks, each chunk in key order until a read returns nothing (or,
 * for a unique key, until every key of the chunk came back). Never trusts the database to return as many rows as
 * asked. null on any read error.
 */
async function readAllByKeys<K extends string | number, Row extends Record<string, unknown>>(
  keys: readonly K[],
  keyColumn: string,
  unique: boolean,
  build: (part: K[], after: K | null) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<Row[] | null> {
  const parts: K[][] = [];
  for (let index = 0; index < keys.length; index += USER_GROUP_IN_CHUNK) parts.push(keys.slice(index, index + USER_GROUP_IN_CHUNK));
  const results = await boundedAll(parts, async (part) => {
    const rows: Row[] = [];
    const seen = new Set<unknown>();
    let after: K | null = null;
    for (let round = 0; round < 10_000; round += 1) {
      const { data, error } = await build(part, after);
      if (error || !Array.isArray(data)) return null;
      if (data.length === 0) return rows;
      for (const row of data as Row[]) {
        rows.push(row);
        seen.add(row[keyColumn]);
      }
      const last = (data as Row[])[data.length - 1][keyColumn] as K;
      if (after !== null && !(last > after)) return null;
      after = last;
      if (unique && part.every((key) => seen.has(key))) return rows;
    }
    return null;
  });
  if (results.some((rows) => rows === null)) return null;
  return (results as Row[][]).flat();
}

/** The same verdict `authorizeSchoolEmail` gives, from a row already read (or none). */
function schoolDecisionFromRow(row: unknown, schoolId: number): OutboundEmailAuthorization {
  const lookup = parseSchoolTenantControls(row, schoolId);
  if (lookup.status !== 'found') return { kind: 'refuse', reason: 'school_lookup_failed' };
  if (lookup.school.tenant_kind === 'qa') {
    if (!isQaSimulationSchoolId(schoolId)) return { kind: 'refuse', reason: 'qa_school_not_allowlisted' };
    return { kind: 'suppressed_qa', schoolId, reason: 'qa_tenant' };
  }
  return { kind: 'allow', scope: lookup.school.tenant_kind, schoolId };
}

/**
 * `authorizeUserEmail` for many users at once, with the SAME verdict for each user (the profile's school and every
 * active role's school; a QA association, a refused or an unknown school wins over any sendable one; no school at
 * all is `unscoped_user`). It differs in one way only, on purpose: when a read fails, the answer is `{ ok: false }`
 * for the whole group ("could not be checked"), never a per-user refusal, so a caller cannot mistake a database
 * that did not answer for a person who may not be mailed. Reads: profiles, active roles and schools, each in
 * chunks of `USER_GROUP_IN_CHUNK` ids, at most four at once. `authorizeUserEmail` itself is unchanged.
 */
export async function authorizeUsersEmailGroup(
  client: SupabaseClient,
  userIds: readonly string[]
): Promise<UsersEmailGroupResult> {
  const decisions = new Map<string, OutboundEmailAuthorization>();
  const ids: string[] = [];
  for (const id of new Set(userIds)) {
    if (typeof id === 'string' && id.length > 0) ids.push(id);
    else decisions.set(id, { kind: 'refuse', reason: 'user_lookup_failed' });
  }
  if (ids.length === 0) return { ok: true, decisions };

  try {
    const [profiles, roles] = await Promise.all([
      readAllByKeys<string, { id: string; school_id: unknown }>(ids, 'id', true, (part, after) => {
        let query = client.from('profiles').select('id, school_id').in('id', part).order('id', { ascending: true });
        if (after !== null) query = query.gt('id', after);
        return query.limit(GROUP_READ_PAGE);
      }),
      readAllByKeys<string, { id: string; user_id: string; school_id: unknown }>(ids, 'id', false, (part, after) => {
        let query = client
          .from('user_roles')
          .select('id, user_id, school_id')
          .in('user_id', part)
          .eq('is_active', true)
          .not('school_id', 'is', null)
          .order('id', { ascending: true });
        if (after !== null) query = query.gt('id', after);
        return query.limit(GROUP_READ_PAGE);
      }),
    ]);
    if (!profiles || !roles) return { ok: false };

    // The school ids of each user, in the order authorizeUserEmail meets them: the profile's first, then the roles'.
    const schoolsByUser = new Map<string, Set<number>>(ids.map((id) => [id, new Set<number>()]));
    for (const profile of profiles) {
      const profileSchoolId = Number(profile?.school_id);
      const set = schoolsByUser.get(profile.id);
      if (set && Number.isSafeInteger(profileSchoolId) && profileSchoolId > 0) set.add(profileSchoolId);
    }
    for (const role of roles) {
      const roleSchoolId = Number(role?.school_id);
      const set = schoolsByUser.get(role.user_id);
      if (set && Number.isSafeInteger(roleSchoolId) && roleSchoolId > 0) set.add(roleSchoolId);
    }

    const schoolIds = [...new Set([...schoolsByUser.values()].flatMap((set) => [...set]))];
    const schoolRows = await readAllByKeys<number, Record<string, unknown>>(schoolIds, 'id', true, (part, after) => {
      let query = client.from('schools').select(SCHOOL_TENANT_CONTROLS_SELECT).in('id', part).order('id', { ascending: true });
      if (after !== null) query = query.gt('id', after);
      return query.limit(GROUP_READ_PAGE);
    });
    if (!schoolRows) return { ok: false };
    const rowsBySchool = new Map<number, Record<string, unknown>[]>();
    for (const row of schoolRows) {
      const key = row.id as number;
      rowsBySchool.set(key, [...(rowsBySchool.get(key) ?? []), row]);
    }
    const schoolDecisions = new Map<number, OutboundEmailAuthorization>();
    for (const schoolId of schoolIds) {
      const found = rowsBySchool.get(schoolId) ?? [];
      // More than one row for one id is what a single-row read reports as an error: refused, as there.
      schoolDecisions.set(
        schoolId,
        found.length > 1 ? { kind: 'refuse', reason: 'school_lookup_failed' } : schoolDecisionFromRow(found[0] ?? null, schoolId)
      );
    }

    for (const id of ids) {
      const schools = schoolsByUser.get(id) ?? new Set<number>();
      if (schools.size === 0) {
        decisions.set(id, { kind: 'allow', scope: 'unscoped_user' });
        continue;
      }
      let decided: OutboundEmailAuthorization | null = null;
      let allowed: OutboundEmailAuthorization | null = null;
      for (const schoolId of schools) {
        const decision = schoolDecisions.get(schoolId) ?? { kind: 'refuse', reason: 'school_lookup_failed' };
        if (decision.kind === 'suppressed_qa' || decision.kind === 'refuse') {
          decided = decision;
          break;
        }
        allowed = decision;
      }
      decisions.set(id, decided ?? allowed ?? { kind: 'refuse', reason: 'user_lookup_failed' });
    }
    return { ok: true, decisions };
  } catch {
    return { ok: false };
  }
}

/**
 * Resolve a legacy tenant-less recipient list without silently treating an
 * invalid school id as client traffic. Any QA association suppresses the whole
 * batch; any failed user lookup refuses it before the provider is constructed.
 */
export async function authorizeRecipientUsersEmail(
  client: SupabaseClient,
  userIds: string[]
): Promise<OutboundEmailAuthorization> {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.some((id) => typeof id !== 'string' || id.length === 0)) {
    return { kind: 'refuse', reason: 'user_lookup_failed' };
  }
  if (uniqueIds.length === 0) return { kind: 'allow', scope: 'unscoped_user' };

  const decisions = await Promise.all(uniqueIds.map((id) => authorizeUserEmail(client, id)));
  const qaDecision = decisions.find((decision) => decision.kind === 'suppressed_qa');
  if (qaDecision?.kind === 'suppressed_qa') return qaDecision;
  const refusal = decisions.find((decision) => decision.kind === 'refuse');
  if (refusal?.kind === 'refuse') return refusal;
  return decisions[0] ?? { kind: 'allow', scope: 'unscoped_user' };
}
