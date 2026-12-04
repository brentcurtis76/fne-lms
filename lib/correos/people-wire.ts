/**
 * The wire contract of a people source's admin route (release 6): what the screen sends and what it gets back.
 * One route per source (for example the platform's users, or the leads who ticked a newsletter box); every such
 * route is built by `peopleRoute` (`people-source.ts`) and answers exactly these shapes. The screen works from
 * this file only.
 *
 *   GET  ?view=setup                            -> PeopleSetupAnswer   (filters with their options, limits)
 *   GET  ?q=&page=&f.<key>=<value>              -> PeoplePageAnswer    (one page of 25; the default view)
 *   GET  ?view=collect&q=&f.<key>=&after=       -> PeopleCollectAnswer (one step of "everyone who matches")
 *   POST PeopleGroupRequest                     -> PeopleGroupAnswer   (one group added)
 *   any  failure                                -> PeopleErrorAnswer   (status and `code` below)
 *
 * Statuses of a failure, and what the screen does with each:
 *   400 `bad_request`  the request is ill-formed (no reason or note, no list, ids missing / not ids / too many,
 *                      an `after` that is not an id, an unknown `view`). Nothing was read or written.
 *   400 `bad_filter`   a filter key the source does not declare, or a value that is not one of its options, or a
 *                      repeated or empty filter value. Nothing was read from the people.
 *   422 `over_ceiling` the first collect step found more people than the source's ceiling. `found` and `ceiling`
 *                      are given; the screen asks to narrow with the filters. Nothing was collected.
 *   503 `check_failed` the check of who may be mailed could not be made (the database did not answer). For a
 *                      POST: NOTHING of the group was written and nobody of it is "left out"; the same group may
 *                      be sent again. For a collect step: the same step (same `after`) may be asked again.
 *   500 `read_failed`  a read of people or of filter options failed. Nothing was written.
 *   4xx/5xx `add_failed` the database refused or failed the add itself (for example a list archived meanwhile);
 *                      `error` is a plain message. The database function writes all of a group or none of it.
 *   401 / 403 / 405    from the admin wrapper around the route, as for every admin route (body `{ error }`).
 */
import type { AddCounts } from './contacts';

/** The prefix of a filter's query key: filter `colegio` travels as `f.colegio=<value>`. */
export const PEOPLE_FILTER_PREFIX = 'f.';

// ---------------------------------------------------------------------------------------------------------
// GET ?view=setup
// ---------------------------------------------------------------------------------------------------------

/** One choice of a filter. */
export interface PeopleFilterOption {
  /** What travels in `f.<key>=<value>`. Always a string. */
  value: string;
  /** What the screen shows (the host's own words, already in the screen's language). */
  label: string;
}

/** A filter the source declares. The "all" choice is the screen's own: it sends no `f.<key>` at all. */
export interface PeopleFilterWire {
  /** The key, as in `f.<key>`. */
  key: string;
  /** The label shown beside the filter. */
  label: string;
  /** Every value the server accepts for this key, in the order to show them. */
  options: PeopleFilterOption[];
}

/** The numbers the screen needs to plan an add. */
export interface PeopleLimits {
  /** The most ids one POST takes; the screen sends its ticked people in groups of at most this many. */
  groupSize: number;
  /**
   * The most people one add may cover in all. More ticked than this: the screen says so and does not start.
   * A first collect step that finds more than this is refused (422 `over_ceiling`). null = no ceiling.
   */
  ceiling: number | null;
  /** Above this many ticked people the screen asks for one more yes before adding. */
  confirmAbove: number;
}

export interface PeopleSetupAnswer {
  /** The source's filters, in the order to show them. Empty for a source without filters. */
  filters: PeopleFilterWire[];
  limits: PeopleLimits;
}

// ---------------------------------------------------------------------------------------------------------
// GET ?q=&page=&f.<key>=<value>   (the default view; the same answer as before release 6, plus filters)
// ---------------------------------------------------------------------------------------------------------

export interface PeoplePageAnswer<Item> {
  /** The people of this page who MAY be mailed, as the source shows them (each has an `id`). */
  items: Item[];
  /** How many people of this page were read but may not be mailed (never shown, only counted). */
  hidden: number;
  /** How many people match the search and filters, before the may-be-mailed check: an upper bound ("found"). */
  total: number;
  /** The page asked for (1-based). */
  page: number;
  /** People per page (25). */
  pageSize: number;
}

// ---------------------------------------------------------------------------------------------------------
// GET ?view=collect&q=&f.<key>=<value>&after=<id>   (one step of "everyone who matches")
// ---------------------------------------------------------------------------------------------------------

/**
 * One step. The screen starts without `after`, then sends the `next` of each answer as `after`, with the SAME
 * `q` and filters, until `done`. A step may return no ids and still not be done (everyone it read may not be
 * mailed): the screen goes on.
 */
export interface PeopleCollectAnswer {
  /** Ids of the people of this step who MAY be mailed (checked now, by the same rule as a POST). */
  ids: string[];
  /** The `after` for the next step; null when done. */
  next: string | null;
  /** True only after a read that found nobody more: collecting is complete. */
  done: boolean;
  /** First step only: how many people match the search and filters (an upper bound, "found"). null later. */
  found: number | null;
  /** How many people this step read (before the check); for a progress line. */
  read: number;
}

// ---------------------------------------------------------------------------------------------------------
// POST   (one group)
// ---------------------------------------------------------------------------------------------------------

/**
 * The body of a POST. The ids travel under the source's own field name (`user_ids` for the platform's users,
 * `lead_ids` for leads): `[idsField]: string[]`. The reason is never filled in by the screen: the admin chooses
 * it every time; a source whose people carry their own consent takes only the basis and the note.
 */
export interface PeopleGroupRequestBase {
  /** The lists to add the group to (1..50 ids). */
  list_ids: string[];
  /** The legal basis the admin chose (no default exists). */
  legal_basis: string;
  /** The admin's note about the permission (required). */
  basis_note: string;
  /** Only with `consent_form` on a source whose reason comes from the request. */
  consent_notice_version?: string;
}

export type PeopleGroupRequest<IdsField extends string = string> = PeopleGroupRequestBase & { [K in IdsField]: string[] };

export interface PeopleGroupAnswer {
  /**
   * What the database did with the people who may be mailed, exactly as for any add: `total` = accepted +
   * duplicate + blocked + left + invalid. All zero when nobody of the group may be mailed.
   */
  counts: AddCounts;
  /**
   * People of the group LEFT OUT: unknown ids, people the source does not offer, or who may no longer be mailed.
   * Beside `counts`, not inside it: `counts.total + left_out = asked`.
   */
  left_out: number;
  /** How many distinct ids the group had. */
  asked: number;
}

// ---------------------------------------------------------------------------------------------------------
// Failures
// ---------------------------------------------------------------------------------------------------------

export type PeopleErrorCode = 'bad_request' | 'bad_filter' | 'over_ceiling' | 'check_failed' | 'read_failed' | 'add_failed';

export interface PeopleErrorAnswer {
  /** A plain message for the screen. */
  error: string;
  /** Which failure (see the table at the top of this file). */
  code: PeopleErrorCode;
  /** `over_ceiling` only: how many people were found. */
  found?: number;
  /** `over_ceiling` only: the ceiling. */
  ceiling?: number;
}
