/**
 * A people source (release 6): where an admin route finds people to bring into Correos, and the one route built
 * on it. The host app fulfils `PeopleSource` once per source (its own tables, its own rule of who may be mailed,
 * its own filters and words); `peopleRoute` turns it into the GET and POST handlers whose wire shapes are in
 * `people-wire.ts`. Server only. Nothing here knows the host app: names, filters, labels, the source name and the
 * ceiling arrive from the host as data.
 *
 * The rules every source keeps:
 *   - The check of who may be mailed is made at the moment of adding, for each group, by `checkGroup`; the same
 *     check decides who a collect step returns. Three outcomes per person: may be mailed (in `may`), may not
 *     (absent from `may`), or could not be checked (`{ ok: false }`, which stops the whole group: nothing written).
 *   - "Everyone who matches" is resolved by the server in steps keyed by the person's id (a uuid), each step one
 *     read of at most `COLLECT_STEP` people whose id is after the highest id the previous step read (`next`). The
 *     database may return fewer rows than asked, so a short read does not end a collecting: it ends with `done`
 *     on a step whose read returns nobody, or when a step is refused (over the ceiling) or fails (a read or the
 *     check). The ceiling counts the people a collecting GIVES (who may be added), never everyone found: each step
 *     is told how many ids the earlier steps gave (`given`) and refuses once that number would pass the ceiling.
 *     That bounds how many ids a collecting gives, not how many steps it takes (a source with no ceiling, or whose
 *     people may not be mailed, gives nothing to count): the steps run out because `readMatching` returns only ids
 *     after `after`, in id order, so each step reads further on.
 *   - Every failure says whether anything may have been written (`written`): only a failure of the add itself
 *     leaves that unknown.
 *   - Every `.in(...)` list holds at most `IN_CHUNK` ids (request URLs stay small) and at most `PARALLEL_READS`
 *     reads run at once.
 *   - The reason is never filled in: `parseReason` refuses an add without basis and note, as before.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid, readIds, readPage, searchTerm } from './address';
import { addContacts, type AddCounts, type ContactRowInput, type ContactSource } from './contacts';
import { CONTACT_MESSAGES } from './messages';
import { parseReason, type LegalBasis } from './reason';
import {
  PEOPLE_FILTER_PREFIX,
  PEOPLE_GIVEN_PARAM,
  PEOPLE_WRITTEN,
  type PeopleCollectAnswer,
  type PeopleErrorAnswer,
  type PeopleErrorCode,
  type PeopleFilterOption,
  type PeopleFilterWire,
  type PeopleGroupAnswer,
  type PeopleLimits,
  type PeoplePageAnswer,
  type PeopleSetupAnswer,
} from './people-wire';

/** The most ids in one `.in(...)` list (36 characters each: about 3.7 KB of URL). */
export const IN_CHUNK = 100;
/** The most reads one request runs at once. */
export const PARALLEL_READS = 4;
/** The most rows asked of one read (the database may return fewer; that never ends a loop by itself). */
export const READ_PAGE = 1000;
/** People read by one collect step (each checked in the same step). */
export const COLLECT_STEP = 500;
/** Lists one add may name, as before. */
export const MAX_LISTS_PER_REQUEST = 50;
/** Defaults a host may take: a group well inside one server call and far under the add function's 20,000 rows. */
export const PEOPLE_DEFAULTS = Object.freeze({ groupSize: 250, confirmAbove: 200 });

// ---------------------------------------------------------------------------------------------------------
// The contract a host fulfils
// ---------------------------------------------------------------------------------------------------------

/** Validated filter values: only declared keys, only declared option values. A key left out means "all". */
export type FilterValues = Readonly<Record<string, string>>;

export interface PeopleFilterSpec {
  /** The key (`f.<key>` on the wire). */
  key: string;
  /** The label beside the filter, in the screen's language. */
  label: string;
  /** Every value the filter accepts, with its label. `{ ok: false }` when they cannot be read. */
  loadOptions(db: SupabaseClient): Promise<{ ok: true; options: PeopleFilterOption[] } | { ok: false }>;
}

/** What a group check gives: the people who may be mailed, each as the row to add. Absent = may not. */
export type GroupCheck = { ok: true; may: Map<string, ContactRowInput> } | { ok: false };

export interface PeopleSource<Item extends { id: string }> {
  /** The source name every person is recorded under (`email_contacts.source`). */
  source: ContactSource;
  /** The POST body field holding the group's ids (for example `user_ids`). */
  idsField: string;
  /** The filters, in the order the screen shows them; any number, none allowed. */
  filters: readonly PeopleFilterSpec[];
  /**
   * Which reasons the admin may give, and where the consent's time and notice version come from: `fromRecord`
   * false = the request (one reason for the whole add); true = each person's own record (each row must carry
   * `basis_recorded_at` and `consent_notice_version`, or that person is left out).
   */
  reason: { allowed?: readonly LegalBasis[]; fromRecord: boolean };
  /** Group size, ceiling (null = none) and the number above which the screen asks once more. */
  limits: PeopleLimits;
  /** The source's own words. */
  messages: {
    /** Reading the people failed. */
    readFailed: string;
  };
  /** One page (25) for a search and filters: the people who may be mailed, the number hidden, the number found. */
  listPage(
    db: SupabaseClient,
    args: { term: string; page: number; filters: FilterValues }
  ): Promise<{ ok: true; items: Item[]; hidden: number; total: number; pageSize: number } | { ok: false }>;
  /**
   * The ids of the people matching a search and filters whose id is after `after` (all when null), in id order,
   * at most `limit` (fewer is fine). With `count`, also how many match in all. No may-be-mailed check here: the
   * route checks what this returns with `checkGroup`.
   */
  readMatching(
    db: SupabaseClient,
    args: { term: string; filters: FilterValues; after: string | null; limit: number; count: boolean }
  ): Promise<{ ok: true; ids: string[]; found: number | null } | { ok: false }>;
  /** The check, for a group at once (at most `limits.groupSize`, or a collect step's `COLLECT_STEP`). */
  checkGroup(db: SupabaseClient, ids: string[]): Promise<GroupCheck>;
}

// ---------------------------------------------------------------------------------------------------------
// Helpers for hosts: bounded reads
// ---------------------------------------------------------------------------------------------------------

export function chunk<T>(items: readonly T[], size: number = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

/** `fn` over `items`, at most `limit` at once; results in the order of `items`. */
export async function mapBounded<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

type Read = PromiseLike<{ data: unknown; error: unknown }>;

/**
 * Every row whose key is one of `ids`. The ids go in chunks of `IN_CHUNK`, at most `PARALLEL_READS` at once; each
 * chunk is read in key order, again after the last key read, until a read returns nothing (when `unique`, the key
 * is the table's own unique key and the loop also ends once every id of the chunk came back). `build(part, after)`
 * must filter `.in(key, part)`, order by the key ascending, add `.gt(key, after)` when `after` is not null and ask
 * for at most `READ_PAGE` rows. Any read error: `{ ok: false }`.
 */
export async function readRowsByIds<Row>(
  ids: readonly string[],
  build: (part: string[], after: string | null) => Read,
  keyOf: (row: Row) => string,
  unique: boolean
): Promise<{ ok: true; rows: Row[] } | { ok: false }> {
  const parts = await mapBounded(chunk(ids), PARALLEL_READS, async (part) => {
    const rows: Row[] = [];
    const seen = new Set<string>();
    let after: string | null = null;
    // A bound on the loop itself: a chunk of 100 keys never needs more reads than this unless the database
    // misbehaves, and then the answer is "could not be checked", never a partial list.
    for (let round = 0; round < 10_000; round += 1) {
      const { data, error } = await build(part, after);
      if (error || !Array.isArray(data)) return null;
      if (data.length === 0) return rows;
      for (const row of data as Row[]) {
        rows.push(row);
        seen.add(keyOf(row));
      }
      const last = keyOf((data as Row[])[data.length - 1]);
      if (after !== null && !(last > after)) return null;
      after = last;
      if (unique && part.every((id) => seen.has(id))) return rows;
    }
    return null;
  });
  if (parts.some((part) => part === null)) return { ok: false };
  return { ok: true, rows: (parts as Row[][]).flat() };
}

// ---------------------------------------------------------------------------------------------------------
// The route
// ---------------------------------------------------------------------------------------------------------

/** The parts of a request the route reads (a Next.js API request fits). */
export interface PeopleRequest {
  query: Partial<Record<string, string | string[]>>;
  body?: unknown;
}

/** The part of a response the route uses (a Next.js API response fits). */
export interface PeopleResponse {
  status(code: number): { json(body: unknown): unknown };
}

export interface PeopleContext {
  db: SupabaseClient;
  adminId: string;
}

export const PEOPLE_MESSAGES = {
  idsRequired: (max: number) => `Elige entre 1 y ${max} personas por grupo.`,
  badRequest: 'La petición no es válida.',
  badFilter: 'Ese filtro no existe o su valor no es una de sus opciones.',
  overCeiling: (ceiling: number) =>
    `Hay más de ${ceiling} personas que se pueden agregar y el máximo por vez es ${ceiling}. Acota la búsqueda con los filtros.`,
  checkFailed:
    'No pudimos comprobar a quién se puede escribir. De este grupo no se agregó a nadie. Inténtalo de nuevo en un momento.',
  optionsFailed: 'No se pudieron leer las opciones de los filtros. Inténtalo de nuevo en un momento.',
} as const;

/**
 * The database's refusals of an add that are known to have written nothing: `email_add_contacts` raises them
 * before it writes a row, and the call is one transaction. Every other failure of the add stays `add_failed`
 * ("not known"), the safer reading.
 */
const ADD_REFUSED_WHOLE: readonly string[] = ['list_not_found_or_archived', 'source_invalid'];

function fail(res: PeopleResponse, status: number, code: PeopleErrorCode, error: string, extra: Partial<PeopleErrorAnswer> = {}) {
  const body: PeopleErrorAnswer = { error, code, written: PEOPLE_WRITTEN[code], ...extra };
  return res.status(status).json(body);
}

function single(value: string | string[] | undefined): string | undefined | null {
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : null;
}

/** A whole number written in digits only (no sign, no point, no spaces), as a safe integer; null otherwise. */
function readCount(value: string): number | null {
  if (!/^\d{1,15}$/.test(value)) return null;
  const count = Number(value);
  return Number.isSafeInteger(count) ? count : null;
}

/**
 * The filter values of a request: every `f.<key>` must be a declared key with ONE non-empty value that is one of
 * the key's options. Options are read only for the keys the request names.
 */
export async function readFilterValues(
  db: SupabaseClient,
  query: PeopleRequest['query'],
  specs: readonly PeopleFilterSpec[]
): Promise<{ ok: true; values: FilterValues } | { ok: false; status: number; code: PeopleErrorCode; message: string }> {
  const asked: Array<[PeopleFilterSpec, string]> = [];
  for (const name of Object.keys(query)) {
    if (!name.startsWith(PEOPLE_FILTER_PREFIX)) continue;
    const spec = specs.find((candidate) => candidate.key === name.slice(PEOPLE_FILTER_PREFIX.length));
    const value = single(query[name]);
    if (!spec || typeof value !== 'string' || value === '') {
      return { ok: false, status: 400, code: 'bad_filter', message: PEOPLE_MESSAGES.badFilter };
    }
    asked.push([spec, value]);
  }
  const values: Record<string, string> = {};
  for (const [spec, value] of asked) {
    const loaded = await spec.loadOptions(db);
    if (loaded.ok === false) return { ok: false, status: 500, code: 'read_failed', message: PEOPLE_MESSAGES.optionsFailed };
    if (!loaded.options.some((option) => option.value === value)) {
      return { ok: false, status: 400, code: 'bad_filter', message: PEOPLE_MESSAGES.badFilter };
    }
    values[spec.key] = value;
  }
  return { ok: true, values };
}

const ZERO_COUNTS: AddCounts = Object.freeze({
  total: 0, accepted: 0, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: 0, memberships_created: 0,
});

function carriesOwnConsent(row: ContactRowInput): boolean {
  return typeof row.basis_recorded_at === 'string' && row.basis_recorded_at !== '' &&
    typeof row.consent_notice_version === 'string' && row.consent_notice_version !== '';
}

/** The GET and POST handlers of a people source's admin route. Wrap them in the host's admin check. */
export function peopleRoute<Item extends { id: string }>(source: PeopleSource<Item>) {
  async function setup(res: PeopleResponse, db: SupabaseClient) {
    const filters: PeopleFilterWire[] = [];
    for (const spec of source.filters) {
      const loaded = await spec.loadOptions(db);
      if (loaded.ok === false) return fail(res, 500, 'read_failed', PEOPLE_MESSAGES.optionsFailed);
      filters.push({ key: spec.key, label: spec.label, options: loaded.options });
    }
    const body: PeopleSetupAnswer = { filters, limits: { ...source.limits } };
    return res.status(200).json(body);
  }

  async function collectStep(req: PeopleRequest, res: PeopleResponse, db: SupabaseClient, term: string, filters: FilterValues) {
    const rawAfter = single(req.query.after);
    const rawGiven = single(req.query[PEOPLE_GIVEN_PARAM]);
    // `after` and `given` travel together (every step but the first) or not at all (the first).
    if (rawAfter === null || rawGiven === null || (rawAfter === undefined) !== (rawGiven === undefined)) {
      return fail(res, 400, 'bad_request', PEOPLE_MESSAGES.badRequest);
    }
    if (rawAfter !== undefined && !isUuid(rawAfter)) return fail(res, 400, 'bad_request', PEOPLE_MESSAGES.badRequest);
    const given = rawGiven === undefined ? 0 : readCount(rawGiven);
    if (given === null) return fail(res, 400, 'bad_request', PEOPLE_MESSAGES.badRequest);
    const after = rawAfter === undefined ? null : rawAfter.toLowerCase();
    const first = after === null;
    const { ceiling } = source.limits;
    // Already past the ceiling (only a screen that went on after a refusal can ask this): refused before reading.
    if (ceiling !== null && given > ceiling) {
      return fail(res, 422, 'over_ceiling', PEOPLE_MESSAGES.overCeiling(ceiling), { found: given, ceiling });
    }
    const read = await source.readMatching(db, { term, filters, after, limit: COLLECT_STEP, count: first });
    if (read.ok === false) return fail(res, 500, 'read_failed', source.messages.readFailed);
    // "Found" counts everyone matching, mailable or not: it is shown, and never refuses by itself.
    if (first && read.found === null) return fail(res, 500, 'read_failed', source.messages.readFailed);
    const readIdsInStep = [...new Set(read.ids.map((id) => id.toLowerCase()))];
    if (readIdsInStep.length === 0) {
      const body: PeopleCollectAnswer = { ids: [], next: null, done: true, found: first ? read.found : null, read: 0 };
      return res.status(200).json(body);
    }
    const checked = await source.checkGroup(db, readIdsInStep);
    if (checked.ok === false) return fail(res, 503, 'check_failed', PEOPLE_MESSAGES.checkFailed);
    // The cursor moves on past everyone read, mailable or not.
    const next = readIdsInStep.reduce((max, id) => (id > max ? id : max), readIdsInStep[0]);
    const ids = readIdsInStep.filter((id) => checked.may.has(id));
    // The ceiling counts the people who may be added: exactly the ceiling is allowed, one more is refused.
    if (ceiling !== null && given + ids.length > ceiling) {
      return fail(res, 422, 'over_ceiling', PEOPLE_MESSAGES.overCeiling(ceiling), { found: given + ids.length, ceiling });
    }
    const body: PeopleCollectAnswer = {
      ids,
      next,
      done: false,
      found: first ? read.found : null,
      read: readIdsInStep.length,
    };
    return res.status(200).json(body);
  }

  return {
    async GET(req: PeopleRequest, res: PeopleResponse, { db }: PeopleContext) {
      const view = single(req.query.view);
      if (view === 'setup') return setup(res, db);
      if (view !== undefined && view !== 'collect') return fail(res, 400, 'bad_request', PEOPLE_MESSAGES.badRequest);

      const filters = await readFilterValues(db, req.query, source.filters);
      if (filters.ok === false) return fail(res, filters.status, filters.code, filters.message);
      const term = searchTerm(req.query.q);
      if (view === 'collect') return collectStep(req, res, db, term, filters.values);

      const page = readPage(req.query.page);
      const result = await source.listPage(db, { term, page, filters: filters.values });
      if (result.ok === false) return fail(res, 500, 'read_failed', source.messages.readFailed);
      const body: PeoplePageAnswer<Item> = { items: result.items, hidden: result.hidden, total: result.total, page, pageSize: result.pageSize };
      return res.status(200).json(body);
    },

    async POST(req: PeopleRequest, res: PeopleResponse, { db, adminId }: PeopleContext) {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const reason = parseReason(body, { allowed: source.reason.allowed, versionFromRequest: !source.reason.fromRecord });
      if (reason.ok === false) return fail(res, 400, 'bad_request', reason.message);

      const listIds = readIds(body.list_ids, MAX_LISTS_PER_REQUEST);
      if (!listIds) return fail(res, 400, 'bad_request', CONTACT_MESSAGES.listsRequired);
      const ids = readIds(body[source.idsField], source.limits.groupSize);
      if (!ids) return fail(res, 400, 'bad_request', PEOPLE_MESSAGES.idsRequired(source.limits.groupSize));

      const checked = await source.checkGroup(db, ids);
      if (checked.ok === false) return fail(res, 503, 'check_failed', PEOPLE_MESSAGES.checkFailed);

      const rows: ContactRowInput[] = [];
      for (const id of ids) {
        const row = checked.may.get(id);
        if (!row) continue;
        if (source.reason.fromRecord && !carriesOwnConsent(row)) continue;
        rows.push(row);
      }
      const leftOut = ids.length - rows.length;
      if (rows.length === 0) {
        const answer: PeopleGroupAnswer = { counts: { ...ZERO_COUNTS }, left_out: leftOut, asked: ids.length };
        return res.status(200).json(answer);
      }

      const added = await addContacts(db, {
        rows,
        listIds,
        source: source.source,
        reason: reason.reason,
        // Rows of a source whose people carry their own consent bring their own time, which wins.
        recordedAt: new Date().toISOString(),
        actor: adminId,
      });
      if (added.ok === false) {
        const refusedWhole = added.code !== undefined && ADD_REFUSED_WHOLE.includes(added.code);
        return fail(res, added.status, refusedWhole ? 'add_refused' : 'add_failed', added.message);
      }
      const answer: PeopleGroupAnswer = { counts: added.counts, left_out: leftOut, asked: ids.length };
      return res.status(200).json(answer);
    },
  };
}
