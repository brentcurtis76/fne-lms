/**
 * The host's people file (release 7): what the kit's screen «add the users of your platform»
 * (`pages/admin/correos/usuarios.tsx`) and its route (`pages/api/admin/correos/usuarios.ts`) take from the host. The
 * host writes ONE file, `lib/correos-host/people.ts`, exporting `PEOPLE: PeopleHost<YourRow>`:
 *
 *   - `source`: the people source (`people-source.ts`): where the people come from, the filters, the check of who
 *     may be mailed with its three outcomes, the source name, the reasons, the limits and the ceiling;
 *   - `screen`: every word on the screen that is the host's own, and the columns of the table.
 *
 * The words travel to the page as server-side props, so they must be plain data (strings, arrays, plain objects;
 * nothing `undefined`): the page never imports the host file into the browser bundle. Nothing here knows the host app.
 */
import type { Noun } from './labels';
import type { PeopleSource } from './people-source';

/** One column of the table. Plain data: the cell is the row's text, never a function. */
export interface PeopleScreenColumn<Field extends string = string> {
  /** The column's heading (also the cell's label where the table stacks on a phone). */
  header: string;
  /** The row's fields shown in the cell, joined by one space; empty ones are skipped. */
  fields: readonly Field[];
  /** The field shown when every one of `fields` is empty (leave it out for none). */
  fallback?: Field;
  /** The row's main column: drawn in bold, and its text names the row (the tick box's label). */
  primary?: boolean;
  /** The cell is an email address (drawn so that a long one wraps). */
  address?: boolean;
}

/** The host's own words on the screen. Everything else on it (the picker, the result) is the kit's. */
export interface PeopleScreenWords<Field extends string = string> {
  /** The window's title. */
  pageTitle: string;
  /** The heading, the last breadcrumb, and what the tab says (keep the tab's label in `import-sources.ts` the same). */
  title: string;
  /** The sentence under the heading: who is offered. */
  description: string;
  /** The search box's label and placeholder. */
  searchLabel: string;
  /** The sentence shown when nobody matches the search and filters. */
  emptyDescription: string;
  /**
   * Why some people of a page are not offered, completing «En esta página hay N personas que no se ofrecen: …».
   * Without a final period; it is added.
   */
  hiddenReason: string;
  /** The word for one person and for many, in the page counts and the result. */
  noun: Noun;
  /** The table's columns, in order. At least one. */
  columns: readonly PeopleScreenColumn<Field>[];
}

/** What the host's people file exports as `PEOPLE`. */
export interface PeopleHost<Item extends { id: string }> {
  source: PeopleSource<Item>;
  screen: PeopleScreenWords<Extract<keyof Item, string>>;
}

/** The text of one cell: the fields that hold text, joined by one space; else the fallback's text; else empty. */
export function columnText(row: Readonly<Record<string, unknown>>, column: PeopleScreenColumn): string {
  const joined = column.fields
    .map((field) => row[field])
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .join(' ');
  if (joined) return joined;
  const fallback = column.fallback === undefined ? undefined : row[column.fallback];
  return typeof fallback === 'string' ? fallback : '';
}

/** The text that names a row: its primary column's (else the first column's). */
export function rowName(row: Readonly<Record<string, unknown>>, columns: readonly PeopleScreenColumn[]): string {
  const main = columns.find((column) => column.primary) ?? columns[0];
  return main ? columnText(row, main) : '';
}
