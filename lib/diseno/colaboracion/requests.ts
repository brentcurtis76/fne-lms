/**
 * «Diseño 2027», collaborators and comments (release 3, PRD 8.7): the forms of what a request sends, read before
 * any database call. Each reader answers the request's values (ids in lower case, a comment's text trimmed) or a
 * sentence for the 400. Only the FORM is read here; whether a person may be added, whether a part exists, whether
 * a reply belongs to the thread are the database's to say.
 *
 * Server only.
 */
import { isUuid } from '../informes/caller';
import { hasNul, isCleanString } from '../shared/nul';
import {
  ADD_BODY_SENTENCE,
  BODY_REQUIRED_SENTENCE,
  BODY_TOO_LONG_SENTENCE,
  COMMENT_BODY_MAX,
  COMMENT_FORM_SENTENCE,
  SEARCH_SENTENCE,
} from './errors';
import { COMMENT_PARTS, type CommentPart } from './shapes';

export type Parsed<T> = { ok: true; value: T } | { ok: false; sentence: string };

const isRow = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The most people one add request may name (the database's own bound for one call). */
export const ADD_MAX_PEOPLE = 100;

/** `{ personIds: string[] }`: 1 to 100 uuids, none repeated (in any case). */
export function parseAddBody(raw: unknown): Parsed<string[]> {
  const list = isRow(raw) ? raw.personIds : undefined;
  if (!Array.isArray(list) || list.length < 1 || list.length > ADD_MAX_PEOPLE || !list.every(isUuid)) {
    return { ok: false, sentence: ADD_BODY_SENTENCE };
  }
  const ids = list.map((v) => v.toLowerCase());
  if (new Set(ids).size !== ids.length) return { ok: false, sentence: ADD_BODY_SENTENCE };
  return { ok: true, value: ids };
}

/**
 * A comment's text: trimmed; empty, or longer than the database keeps (counted in characters, as the database's
 * `char_length` counts them), is refused with the database's own sentence for it. A text holding a NUL character
 * (U+0000) is refused as a value that is not a text (`lib/diseno/shared/nul.ts`).
 */
export function parseCommentText(raw: unknown): Parsed<string> {
  const body = isCleanString(raw) ? raw.trim() : '';
  if (body === '') return { ok: false, sentence: BODY_REQUIRED_SENTENCE };
  if (Array.from(body).length > COMMENT_BODY_MAX) return { ok: false, sentence: BODY_TOO_LONG_SENTENCE };
  return { ok: true, value: body };
}

/** An optional id of a body: absent or null is null; a uuid is itself in lower case; anything else is refused. */
function optionalId(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return isUuid(value) ? value.toLowerCase() : undefined;
}

export interface WriteRequest {
  promesaId: string | null;
  part: CommentPart | null;
  partKey: string | null;
  body: string;
  replyTo: string | null;
}

/** `{ promesaId?, part?, partKey?, body, replyTo? }` of a new comment. */
export function parseWriteBody(raw: unknown): Parsed<WriteRequest> {
  if (!isRow(raw)) return { ok: false, sentence: BODY_REQUIRED_SENTENCE };
  const promesaId = optionalId(raw.promesaId);
  const partKey = optionalId(raw.partKey);
  const replyTo = optionalId(raw.replyTo);
  const part =
    raw.part === undefined || raw.part === null ? null : (COMMENT_PARTS.find((p) => p === raw.part) ?? undefined);
  if (promesaId === undefined || partKey === undefined || replyTo === undefined || part === undefined) {
    return { ok: false, sentence: COMMENT_FORM_SENTENCE };
  }
  const body = parseCommentText(raw.body);
  if (body.ok === false) return body;
  return { ok: true, value: { promesaId, part, partKey, body: body.value, replyTo } };
}

/** `{ body }` of an edit. */
export function parseEditBody(raw: unknown): Parsed<string> {
  return parseCommentText(isRow(raw) ? raw.body : undefined);
}

/** The least a search must hold, after trimming, before the database is asked. */
export const SEARCH_MIN_CHARACTERS = 2;

/**
 * `?q=` of the search: absent is an empty search; one text is trimmed; more than one value is refused. A search
 * shorter than two characters answers an empty list without asking the database (`short: true`). A text holding a
 * NUL character (U+0000) is refused as more than one value is (`lib/diseno/shared/nul.ts`).
 */
export function parseSearchQuery(raw: string | string[] | undefined): Parsed<{ query: string; short: boolean }> {
  if (Array.isArray(raw) || (raw !== undefined && hasNul(raw))) return { ok: false, sentence: SEARCH_SENTENCE };
  const query = (raw ?? '').trim();
  return { ok: true, value: { query, short: Array.from(query).length < SEARCH_MIN_CHARACTERS } };
}
