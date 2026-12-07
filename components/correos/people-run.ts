/**
 * The plain pieces of the people picker's work (release 6): the query of a search with its filters, the groups an
 * add is sent in, the sum of the groups' answers, and what a group that did not come back well means. No screen
 * here, so each piece can be tested alone. Everything follows `lib/correos/people-wire.ts`.
 */
import type { AddCounts } from '../../lib/correos/contacts';
import { PEOPLE_FILTER_PREFIX, type PeopleGroupAnswer, type PeopleSetupAnswer } from '../../lib/correos/people-wire';
import { failureText, type ApiAnswer } from './api';

/** The value of each filter the admin chose; a key that is missing (or empty) is «Todos» and is not sent. */
export type FilterChoice = Record<string, string>;

/** Ids are compared in one form: a collect step answers them in lower case. */
export function sameId(id: string): string {
  return id.toLowerCase();
}

/** `q` and `f.<key>=<value>` for a search and its filters, in a stable order. */
export function searchParams(query: string, filters: FilterChoice): URLSearchParams {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  for (const key of Object.keys(filters).sort()) {
    const value = filters[key];
    if (value) params.set(`${PEOPLE_FILTER_PREFIX}${key}`, value);
  }
  return params;
}

/** The ids cut into groups of at most `size` (at least 1), in their order. */
export function splitIntoGroups(ids: readonly string[], size: number): string[][] {
  const step = Math.max(1, Math.floor(size));
  const groups: string[][] = [];
  for (let from = 0; from < ids.length; from += step) groups.push(ids.slice(from, from + step));
  return groups;
}

/** The sum of the groups answered so far. `asked` = `counts.total` + `leftOut` when every answer adds up. */
export interface AddTotals {
  counts: AddCounts;
  leftOut: number;
  asked: number;
}

export const NO_TOTALS: AddTotals = Object.freeze({
  counts: Object.freeze({ total: 0, accepted: 0, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: 0, memberships_created: 0 }),
  leftOut: 0,
  asked: 0,
}) as AddTotals;

const COUNT_KEYS: (keyof AddCounts)[] = ['total', 'accepted', 'duplicate', 'blocked', 'left', 'invalid', 'contacts_created', 'memberships_created'];

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/**
 * A group's 200 answer, trusted only when it is the answer for THIS group (`size` = the number of ids sent in it)
 * and its numbers hold together: every number a safe non-negative whole number, `asked === size`,
 * `counts.total + left_out === asked`, and accepted + duplicate + blocked + left + invalid === `counts.total`.
 * Anything else is not trusted as a count: the group stops as "not known".
 */
export function isGroupAnswer(body: unknown, size: number): body is PeopleGroupAnswer {
  if (!body || typeof body !== 'object') return false;
  const answer = body as Partial<PeopleGroupAnswer>;
  if (!isCount(answer.left_out) || !isCount(answer.asked) || !answer.counts || typeof answer.counts !== 'object') return false;
  const counts = answer.counts as Partial<Record<keyof AddCounts, unknown>>;
  if (!COUNT_KEYS.every((key) => isCount(counts[key]))) return false;
  const sure = counts as AddCounts;
  if (answer.asked !== size || sure.total + answer.left_out !== answer.asked) return false;
  return sure.accepted + sure.duplicate + sure.blocked + sure.left + sure.invalid === sure.total;
}

export function addGroup(totals: AddTotals, answer: PeopleGroupAnswer): AddTotals {
  const counts = { ...totals.counts };
  for (const key of COUNT_KEYS) counts[key] += answer.counts[key];
  return { counts, leftOut: totals.leftOut + answer.left_out, asked: totals.asked + answer.asked };
}

/**
 * Why a group stopped. `answered`: the route answered with an error that says nothing was written
 * (`written: 'nothing'`: it failed before the add was attempted, or the database refused it whole), so the same
 * group may be sent again and it is counted as not added. `lost`: anything else (no connection, the time ran out, a gateway page instead of the
 * route's answer, a failure of the add itself, an error without `written`, a 200 whose numbers do not hold
 * together): what happened to the group is not known, it is counted neither as added nor as not added, and no
 * number is made up for it.
 */
export type GroupStop = { kind: 'answered'; message: string; size: number } | { kind: 'lost'; size: number };

export function stopFor(answer: ApiAnswer, size: number): GroupStop {
  const body = answer.body && typeof answer.body === 'object' ? (answer.body as { error?: unknown; written?: unknown }) : null;
  const nothingWritten = body !== null && body.written === 'nothing' && typeof body.error === 'string' && body.error !== '';
  if (answer.status >= 400 && answer.status <= 599 && nothingWritten) {
    return { kind: 'answered', message: failureText(answer), size };
  }
  return { kind: 'lost', size };
}

/** The setup answer as the wire promises it (filters with options, a group size of at least one). */
export function isSetupAnswer(body: unknown): body is PeopleSetupAnswer {
  if (!body || typeof body !== 'object') return false;
  const setup = body as Partial<PeopleSetupAnswer>;
  if (!Array.isArray(setup.filters) || !setup.limits || typeof setup.limits !== 'object') return false;
  const { groupSize, ceiling, confirmAbove } = setup.limits;
  if (typeof groupSize !== 'number' || !(groupSize >= 1)) return false;
  if (typeof confirmAbove !== 'number' || !(confirmAbove >= 0)) return false;
  if (ceiling !== null && (typeof ceiling !== 'number' || !(ceiling >= 0))) return false;
  return setup.filters.every(
    (filter) =>
      filter &&
      typeof filter.key === 'string' &&
      filter.key !== '' &&
      typeof filter.label === 'string' &&
      Array.isArray(filter.options) &&
      filter.options.every((option) => option && typeof option.value === 'string' && typeof option.label === 'string')
  );
}

/** «1 persona», «12 personas»; «1 lista», «2 listas». */
export const peopleWord = (count: number) => (count === 1 ? 'persona' : 'personas');
export const listWord = (count: number) => (count === 1 ? 'lista' : 'listas');
