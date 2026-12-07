/**
 * THE SAMPLE'S PEOPLE FILE: everything the kit's screen «add the users of your platform»
 * (`pages/admin/correos/usuarios.tsx`) and its route (`pages/api/admin/correos/usuarios.ts`) take from the host.
 * Replace it with your own: the contract is `lib/correos/people-screen.ts` (`PeopleHost`) and
 * `lib/correos/people-source.ts` (`PeopleSource`). Server only (it uses the service-role client it is given).
 *
 * SAMPLE DATA SOURCE, TO REPLACE. The sample's people are the app's own sign-in accounts (Supabase auth users),
 * read through the service-role client's admin API (`auth.admin.listUsers`): every Supabase app has them, and they
 * need no table of their own. The whole account list is read at every request and searched and filtered in memory,
 * which suits a sample of some thousands of accounts. A real app with more people reads its own user table, with
 * the search, the filters and the id order in the query itself.
 *
 *   - Who is offered, and who may be mailed (the check, made again at the moment of adding, for each group): an
 *     account with a valid address that is CONFIRMED, not suspended (`banned_until` absent or past) and not
 *     deleted. Anyone else is not offered (counted as "not offered" on the page) and, if ticked earlier, is LEFT
 *     OUT of the add and counted. The check could not be made (the account list could not be read): `{ ok: false }`,
 *     and the route stops that group with nothing written.
 *   - Two filters, «Ciudad» and «Plan», read from the account's `app_metadata` (`ciudad`, `plan`), which only the
 *     app (the service role) can set, never the person. Their options are fixed below. Any number of filters works,
 *     none too.
 *   - Source name `host_users` (`email_contacts.source`): the kit's migration 0014 registers it in
 *     `public.correos_host_sources()`, so a new installation accepts it without a statement typed by hand. A name of
 *     your own must be registered the same way (see the kit's database README).
 *   - The reason: chosen by the admin for every add (any of the three bases, with its note); nothing here fills it
 *     in or asserts consent. Name and address are copied as they are now.
 *
 * Every person the browser tests create for this source is invented, with an address under `example.com`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanCell, isValidAddress, trimHidden } from '../correos/address';
import { PAGE_SIZE, type ContactRowInput } from '../correos/contacts';
import { NOUNS } from '../correos/labels';
import type { PeopleHost } from '../correos/people-screen';
import { PEOPLE_DEFAULTS, type FilterValues, type GroupCheck, type PeopleFilterSpec, type PeopleSource } from '../correos/people-source';
import type { PeopleFilterOption } from '../correos/people-wire';

// The source name this file records people under, added to the kit's contact sources (`ContactSource`).
declare module '../correos/contacts' {
  interface CorreosHostSources {
    host_users: true;
  }
}

/** One person as the screen lists them. */
export interface SampleUser {
  id: string;
  name: string | null;
  email: string;
}

/** The most people one add may cover (the sample's choice; leave `ceiling` null for none). */
export const SAMPLE_CEILING = 5_000;

/** The filter keys (`f.ciudad`, `f.plan` on the wire) and their fixed options. */
export const SAMPLE_FILTER_KEYS = { city: 'ciudad', plan: 'plan' } as const;
export const SAMPLE_CITIES: readonly PeopleFilterOption[] = Object.freeze([
  { value: 'arica', label: 'Arica' },
  { value: 'temuco', label: 'Temuco' },
  { value: 'valparaiso', label: 'Valparaíso' },
]);
export const SAMPLE_PLANS: readonly PeopleFilterOption[] = Object.freeze([
  { value: 'basico', label: 'Básico' },
  { value: 'completo', label: 'Completo' },
]);

/** Accounts read per call of the admin API (the loop goes on until a call returns nobody). */
const ACCOUNTS_PER_CALL = 1000;
/** A bound on that loop: a million accounts. Past it the answer is "could not be read", never a partial list. */
const MAX_CALLS = 1000;

interface Account {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  banned_until?: string;
  deleted_at?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

/** Every account, each once. Any failure: `{ ok: false }`. */
async function readAccounts(db: SupabaseClient): Promise<{ ok: true; accounts: Account[] } | { ok: false }> {
  try {
    const byId = new Map<string, Account>();
    for (let page = 1; page <= MAX_CALLS; page += 1) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: ACCOUNTS_PER_CALL });
      if (error || !data || !Array.isArray(data.users)) return { ok: false };
      if (data.users.length === 0) return { ok: true, accounts: [...byId.values()] };
      for (const user of data.users as Account[]) {
        if (typeof user.id === 'string' && user.id !== '') byId.set(user.id.toLowerCase(), user);
      }
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

const text = (value: unknown): string | null => (typeof value === 'string' ? cleanCell(value) : null);

function toUser(account: Account): SampleUser {
  return { id: account.id.toLowerCase(), name: text(account.user_metadata?.full_name), email: trimHidden(account.email ?? '') };
}

/** The rule: a valid, confirmed address; not suspended (a date that cannot be read counts as suspended); not deleted. */
function mayBeMailed(account: Account, now: number): boolean {
  if (!isValidAddress(account.email)) return false;
  if (typeof account.email_confirmed_at !== 'string' || account.email_confirmed_at === '') return false;
  if (account.deleted_at) return false;
  if (account.banned_until && !(Date.parse(account.banned_until) <= now)) return false;
  return true;
}

function toRow(user: SampleUser): ContactRowInput {
  return { email: user.email, first_name: user.name, last_name: null };
}

/** The accounts a search and the filters match, mailable or not (the check comes after). */
function matching(accounts: readonly Account[], term: string, filters: FilterValues): Account[] {
  const wanted = term.toLocaleLowerCase('es');
  const city = filters[SAMPLE_FILTER_KEYS.city];
  const plan = filters[SAMPLE_FILTER_KEYS.plan];
  return accounts.filter((account) => {
    if (city !== undefined && account.app_metadata?.ciudad !== city) return false;
    if (plan !== undefined && account.app_metadata?.plan !== plan) return false;
    if (!wanted) return true;
    const user = toUser(account);
    return user.email.toLocaleLowerCase('es').includes(wanted) || (user.name ?? '').toLocaleLowerCase('es').includes(wanted);
  });
}

const FILTERS: readonly PeopleFilterSpec[] = Object.freeze([
  { key: SAMPLE_FILTER_KEYS.city, label: 'Ciudad', loadOptions: async () => ({ ok: true as const, options: [...SAMPLE_CITIES] }) },
  { key: SAMPLE_FILTER_KEYS.plan, label: 'Plan', loadOptions: async () => ({ ok: true as const, options: [...SAMPLE_PLANS] }) },
]);

/** The check, for a group at once: those who may be mailed, each as the row to add. */
async function checkSampleGroup(db: SupabaseClient, ids: readonly string[]): Promise<GroupCheck> {
  const read = await readAccounts(db);
  if (read.ok === false) return { ok: false };
  const now = Date.now();
  const byId = new Map(read.accounts.map((account) => [account.id.toLowerCase(), account]));
  const may = new Map<string, ContactRowInput>();
  for (const id of ids) {
    const account = byId.get(id.toLowerCase());
    if (account && mayBeMailed(account, now)) may.set(id, toRow(toUser(account)));
  }
  return { ok: true, may };
}

const SOURCE: PeopleSource<SampleUser> = {
  source: 'host_users',
  idsField: 'user_ids',
  filters: FILTERS,
  reason: { fromRecord: false },
  limits: { groupSize: PEOPLE_DEFAULTS.groupSize, ceiling: SAMPLE_CEILING, confirmAbove: PEOPLE_DEFAULTS.confirmAbove },
  messages: { readFailed: 'No se pudo leer la lista de usuarios. Inténtalo de nuevo en un momento.' },
  async listPage(db, { term, page, filters }) {
    const read = await readAccounts(db);
    if (read.ok === false) return { ok: false };
    const now = Date.now();
    const found = matching(read.accounts, term, filters).sort(
      (a, b) => (a.email ?? '').localeCompare(b.email ?? '') || a.id.localeCompare(b.id)
    );
    const onPage = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const items = onPage.filter((account) => mayBeMailed(account, now)).map(toUser);
    return { ok: true, items, hidden: onPage.length - items.length, total: found.length, pageSize: PAGE_SIZE };
  },
  async readMatching(db, { term, filters, after, limit, count }) {
    const read = await readAccounts(db);
    if (read.ok === false) return { ok: false };
    const found = matching(read.accounts, term, filters);
    const ids = found
      .map((account) => account.id.toLowerCase())
      .filter((id) => after === null || id > after)
      .sort()
      .slice(0, limit);
    return { ok: true, ids, found: count ? found.length : null };
  },
  checkGroup: checkSampleGroup,
};

export const PEOPLE: PeopleHost<SampleUser> = {
  source: SOURCE,
  screen: {
    pageTitle: 'Agregar usuarios de la aplicación',
    title: 'Usuarios de la aplicación',
    description:
      'Agrega a personas que tienen una cuenta en la aplicación con su correo confirmado. Se copian su nombre y su correo tal como están hoy.',
    searchLabel: 'Buscar usuarios por correo o nombre',
    emptyDescription: 'Solo aparecen cuentas con un correo válido y confirmado.',
    hiddenReason: 'no tienen un correo válido y confirmado, o su cuenta está suspendida',
    noun: NOUNS.usuario,
    columns: [
      { header: 'Nombre', fields: ['name'], fallback: 'email', primary: true },
      { header: 'Correo', fields: ['email'], address: true },
    ],
  },
};
