/**
 * GENERA's rule for "which platform users may be brought into Correos", as a people source (release 6). Server
 * only.
 *
 * A user is offered, and accepted, only when ALL of these hold:
 *   - they have at least one ACTIVE `user_roles` row (any role: that is what "staff" means here; pupils are not
 *     users of the platform, so they never appear);
 *   - their profile has a valid address;
 *   - the outbound policy allows mail to them (`authorizeUsersEmailGroup`, the group form of
 *     `authorizeUserEmail`, same verdict per person), so nobody tied to a QA school (`schools.tenant_kind = 'qa'`).
 *
 * The listing, the collecting of "everyone" and the add route all use this same rule, through `checkStaffGroup`.
 * The add route checks every id of a group again: a user who fails is LEFT OUT and counted, the rest are added. When
 * the check cannot be made (a read fails) the whole group stops and nothing is written. Name and address are
 * copied as they are now (a later change to the account does not reach the contact).
 *
 * Filters «Colegio» and «Rol» (decided by Brent): with both chosen, both must fit the SAME active `user_roles` row;
 * with one chosen, any active role that fits; a user whose role has no school appears only when «Colegio» is on
 * "all". Done with `.eq('user_roles.<column>', …)` on the `!inner` embed: PostgREST applies every filter on an
 * embedded resource inside that embed's one subquery, so all of them hold for the same row, and `!inner` keeps a
 * profile only when at least one such row exists. No database change.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { authorizeUsersEmailGroup } from '../email/outbound-policy';
import { ROLE_LABEL_BY_TYPE } from '../signups';
import { cleanCell, containsAny, isValidAddress, trimHidden } from '../correos/address';
import { PAGE_SIZE, type ContactRowInput } from '../correos/contacts';
import {
  PEOPLE_DEFAULTS,
  READ_PAGE,
  readRowsByIds,
  type FilterValues,
  type GroupCheck,
  type PeopleFilterSpec,
  type PeopleSource,
} from '../correos/people-source';
import type { PeopleFilterOption } from '../correos/people-wire';

// GENERA records platform users under `profiles` (its own database accepts that name).
declare module '../correos/contacts' {
  interface CorreosHostSources {
    profiles: true;
  }
}

export interface StaffCandidate {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
}

const STAFF_SELECT = 'id, first_name, last_name, name, email, user_roles!user_roles_user_id_fkey!inner(id)';
const SEARCH_COLUMNS = ['email', 'first_name', 'last_name', 'name'] as const;

/** The most people one add from the platform may cover. The lead lowers it to what the size proof passes. */
export const STAFF_CEILING = 50_000;

/** The filter keys (as on the wire: `f.colegio`, `f.rol`). */
export const STAFF_FILTER_KEYS = { school: 'colegio', role: 'rol' } as const;

interface ProfileRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  name: string | null;
  email: string | null;
  user_roles?: unknown[];
}

function toCandidate(row: ProfileRow): StaffCandidate {
  const first = cleanCell(row.first_name);
  const last = cleanCell(row.last_name);
  // Only the full name is known: it goes in as the first name, unchanged.
  const fallback = !first && !last ? cleanCell(row.name) : null;
  return { id: row.id, first_name: first ?? fallback, last_name: last, email: trimHidden(row.email ?? '') };
}

// ---------------------------------------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------------------------------------

/** Every school that is not a test school (`tenant_kind` not `qa`), by name; read page by page to the end. */
async function schoolOptions(db: SupabaseClient): Promise<{ ok: true; options: PeopleFilterOption[] } | { ok: false }> {
  const options: PeopleFilterOption[] = [];
  for (let from = 0; from < 1_000_000; ) {
    const { data, error } = await db
      .from('schools')
      .select('id, name, tenant_kind')
      .neq('tenant_kind', 'qa')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + READ_PAGE - 1);
    if (error || !Array.isArray(data)) return { ok: false };
    if (data.length === 0) return { ok: true, options };
    for (const row of data as { id: unknown; name: unknown; tenant_kind: unknown }[]) {
      const id = Number(row.id);
      // A row that is not plainly a non-test school is not offered.
      if (!Number.isSafeInteger(id) || id <= 0 || row.tenant_kind === 'qa' || typeof row.tenant_kind !== 'string') continue;
      options.push({ value: String(id), label: cleanCell(typeof row.name === 'string' ? row.name : null) ?? `Colegio ${id}` });
    }
    from += data.length;
  }
  return { ok: false };
}

async function roleOptions(): Promise<{ ok: true; options: PeopleFilterOption[] }> {
  return { ok: true, options: Object.entries(ROLE_LABEL_BY_TYPE).map(([value, label]) => ({ value, label })) };
}

export const STAFF_FILTERS: readonly PeopleFilterSpec[] = Object.freeze([
  { key: STAFF_FILTER_KEYS.school, label: 'Colegio', loadOptions: schoolOptions },
  { key: STAFF_FILTER_KEYS.role, label: 'Rol', loadOptions: roleOptions },
]);

/** The base query: active roles (narrowed by the filters, on the same row), an address present, the search. */
function staffQuery(db: SupabaseClient, select: string, options: { count?: 'exact' }, term: string, filters: FilterValues) {
  let query = db.from('profiles').select(select, options).eq('user_roles.is_active', true).not('email', 'is', null);
  const school = filters[STAFF_FILTER_KEYS.school];
  if (school !== undefined) query = query.eq('user_roles.school_id', Number(school));
  const role = filters[STAFF_FILTER_KEYS.role];
  if (role !== undefined) query = query.eq('user_roles.role_type', role);
  if (term) query = query.or(containsAny(SEARCH_COLUMNS, term));
  return query;
}

// ---------------------------------------------------------------------------------------------------------
// The check, for a group at once
// ---------------------------------------------------------------------------------------------------------

/** The profiles of these ids that have an active role (all of them read, in id order). */
async function readStaffProfiles(db: SupabaseClient, ids: readonly string[]) {
  return readRowsByIds<ProfileRow>(
    ids,
    (part, after) => {
      let query = db.from('profiles').select(STAFF_SELECT).in('id', part).eq('user_roles.is_active', true).order('id', { ascending: true });
      if (after !== null) query = query.gt('id', after);
      return query.limit(READ_PAGE);
    },
    (row) => row.id,
    true
  );
}

/**
 * The rule, for many people at once: those who may be mailed, each as the row to add. Unknown, without an active
 * role, without a valid address or refused by the outbound policy: absent. Any failed read: `{ ok: false }`.
 */
export async function checkStaffGroup(db: SupabaseClient, ids: readonly string[]): Promise<GroupCheck> {
  try {
    const read = await readStaffProfiles(db, ids);
    if (read.ok === false) return { ok: false };
    const wanted = new Set(ids);
    const candidates = new Map<string, ProfileRow>();
    for (const row of read.rows) {
      if (!wanted.has(row.id)) continue;
      if (!Array.isArray(row.user_roles) || row.user_roles.length === 0) continue;
      if (!isValidAddress(row.email)) continue;
      candidates.set(row.id, row);
    }
    const policy = await authorizeUsersEmailGroup(db, [...candidates.keys()]);
    if (policy.ok === false) return { ok: false };
    const may = new Map<string, ContactRowInput>();
    for (const [id, row] of candidates) {
      if (policy.decisions.get(id)?.kind !== 'allow') continue;
      const person = toCandidate(row);
      may.set(id, { email: person.email, first_name: person.first_name, last_name: person.last_name });
    }
    return { ok: true, may };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------------------------------------------------
// The source
// ---------------------------------------------------------------------------------------------------------

/**
 * One page (25) of staff users matching the search and filters. Users the rule leaves out are dropped from the
 * page and counted in `hidden`; they are never offered. A failed check fails the page (nobody is hidden because
 * the database did not answer).
 */
export async function listStaff(
  db: SupabaseClient,
  term: string,
  page: number,
  filters: FilterValues = {}
): Promise<{ ok: true; items: StaffCandidate[]; hidden: number; total: number; page: number; pageSize: number } | { ok: false }> {
  const from = (page - 1) * PAGE_SIZE;
  const { data, error, count } = await staffQuery(db, STAFF_SELECT, { count: 'exact' }, term, filters)
    .order('last_name', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  if (error) return { ok: false };

  const rows = (data ?? []) as unknown as ProfileRow[];
  const checked = await checkStaffGroup(db, rows.map((row) => row.id));
  if (checked.ok === false) return { ok: false };
  const items = rows.filter((row) => checked.may.has(row.id)).map(toCandidate);
  return { ok: true, items, hidden: rows.length - items.length, total: count ?? rows.length, page, pageSize: PAGE_SIZE };
}

async function readMatchingStaff(
  db: SupabaseClient,
  args: { term: string; filters: FilterValues; after: string | null; limit: number; count: boolean }
): Promise<{ ok: true; ids: string[]; found: number | null } | { ok: false }> {
  let query = staffQuery(db, 'id, user_roles!user_roles_user_id_fkey!inner(id)', args.count ? { count: 'exact' } : {}, args.term, args.filters)
    .order('id', { ascending: true });
  if (args.after !== null) query = query.gt('id', args.after);
  const { data, error, count } = await query.limit(args.limit);
  if (error || !Array.isArray(data)) return { ok: false };
  return { ok: true, ids: (data as unknown as { id: string }[]).map((row) => row.id), found: args.count ? (count ?? null) : null };
}

export const STAFF_SOURCE: PeopleSource<StaffCandidate> = {
  source: 'profiles',
  idsField: 'user_ids',
  filters: STAFF_FILTERS,
  reason: { fromRecord: false },
  limits: { groupSize: PEOPLE_DEFAULTS.groupSize, ceiling: STAFF_CEILING, confirmAbove: PEOPLE_DEFAULTS.confirmAbove },
  messages: { readFailed: 'No se pudo leer la lista de usuarios. Inténtalo de nuevo en un momento.' },
  async listPage(db, { term, page, filters }) {
    const result = await listStaff(db, term, page, filters);
    if (result.ok === false) return { ok: false };
    return { ok: true, items: result.items, hidden: result.hidden, total: result.total, pageSize: result.pageSize };
  },
  readMatching: readMatchingStaff,
  checkGroup: checkStaffGroup,
};

/**
 * Release 4: the name of the admin who picked an A/B winner by hand, for the campaign's report and progress
 * (`decided_by` is a profile id). First and last name, else the full name; null when the profile is missing, has
 * no name, the name looks like an address, or the lookup fails. Never an address.
 */
export async function adminDisplayName(db: SupabaseClient, profileId: string): Promise<string | null> {
  try {
    const { data, error } = await db.from('profiles').select('first_name, last_name, name').eq('id', profileId).maybeSingle();
    if (error || !data) return null;
    const row = data as Pick<ProfileRow, 'first_name' | 'last_name' | 'name'>;
    const joined = [cleanCell(row.first_name), cleanCell(row.last_name)].filter(Boolean).join(' ') || cleanCell(row.name);
    if (!joined || joined.includes('@')) return null;
    return joined;
  } catch {
    return null;
  }
}
