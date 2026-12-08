/**
 * Release 10: the one address an admin types for a test email, read and checked on the server.
 *
 * `readTestAddress` takes the request's value as it came and answers exactly one plain address or null. It never
 * splits, guesses or repairs: a list, a display-name form, a line break or anything that is not one string is
 * refused whole. `testAddressBlocked` answers whether Correos holds that address as blocked, unsubscribed, erased or
 * anonymised; any error is "error", which the caller treats as a refusal.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isHiddenChar, isValidAddress, normalizeAddress } from './address';
import { addressFingerprint } from './contacts';

/** The longest address a test takes (the database's own limit for an address, in characters). */
export const MAX_TEST_ADDRESS_LENGTH = 254;

/** The longest raw value the server reads at all, spaces included; anything longer is refused unread. */
const MAX_TEST_ADDRESS_INPUT = 320;

// Control characters anywhere (line breaks and tabs too, also at the ends), and the Unicode line separators.
// eslint-disable-next-line no-control-regex
const CONTROL_OR_LINE_BREAK = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
// Characters of a display-name, a quoted or a commented form, a route or a list: never in a typed test address.
const NOT_IN_A_PLAIN_ADDRESS = /[\s"()[\]\\:;,<>]/;
// Only ordinary spaces (U+0020) are trimmed from the ends; every other hidden character refuses the address.
const ORDINARY_SPACES_AT_THE_ENDS = /^ +| +$/g;

/** Whether the value holds one of the database's hidden characters (`isHiddenChar`, the kit's one set) anywhere. */
function holdsHiddenChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (isHiddenChar(value.charCodeAt(index))) return true;
  }
  return false;
}

/** Whether the part after the `@` has an empty label: a dot at its start or end, or two dots in a row. */
function domainHasEmptyLabel(address: string): boolean {
  const domain = address.slice(address.indexOf('@') + 1);
  return domain.split('.').some((label) => label.length === 0);
}

/**
 * The one address of a test, or null. Refused (null): anything that is not a string; a value longer than the server
 * reads; any control character or line break anywhere; after trimming the ordinary spaces (U+0020) at both ends:
 * empty, longer than `MAX_TEST_ADDRESS_LENGTH`, holding any hidden character of the database's set anywhere
 * (invisible, formatting, zero-width, bidirectional control or Unicode space: `isHiddenChar`), holding a space, a
 * quote, a bracket, a colon, a comma, a semicolon or `<`/`>` (so no list and no `Name <a@b>` form), more than one
 * `@`, a domain with an empty label (`a@b.c.`, `a@b..c`, `a@.b.c`), or not the shape the database accepts
 * (`isValidAddress`). The answer is the address as typed, without the ordinary spaces around it (its letter case
 * kept), and it is the ONE string every later step uses: nothing in it is normalised away later (release 10 fix 1).
 */
export function readTestAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.length > MAX_TEST_ADDRESS_INPUT) return null;
  if (CONTROL_OR_LINE_BREAK.test(value)) return null;
  const address = value.replace(ORDINARY_SPACES_AT_THE_ENDS, '');
  if (address.length === 0 || Array.from(address).length > MAX_TEST_ADDRESS_LENGTH) return null;
  if (holdsHiddenChar(address)) return null;
  if (NOT_IN_A_PLAIN_ADDRESS.test(address)) return null;
  if (address.indexOf('@') !== address.lastIndexOf('@')) return null;
  if (domainHasEmptyLabel(address)) return null;
  if (!isValidAddress(address)) return null;
  // Belt and braces: the kit's normalisation must have nothing to take away but letter case.
  if (normalizeAddress(address) !== address.toLowerCase()) return null;
  return address;
}

/** Whether two addresses are the same for Correos (the database's comparison: trimmed, lower case). */
export function sameAddress(a: string, b: string): boolean {
  return normalizeAddress(a) === normalizeAddress(b);
}

/** Rows read by exact address at most: `email_normalized` is unique, so a second row is already unexpected. */
const EXACT_CONTACT_READ = 2;
/** Rows read by pattern at most, for contacts stored with hidden characters around their address (see below). */
export const LEGACY_CONTACT_READ = 50;

/**
 * The address as a literal for a LIKE pattern read through PostgREST: `\`, `%` and `_` are escaped with a backslash
 * (PostgreSQL's default escape), and `*`, which PostgREST reads as `%`, becomes `_` (one character, so the pattern
 * only widens by that; the comparison in code decides).
 */
function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`).replace(/\*/g, '_');
}

type ContactMarks = { email_normalized?: unknown; suppressed_at?: unknown; unsubscribed_at?: unknown; anonymized_at?: unknown };

/** A read's rows, or null when it failed, answered something that is not a list of rows, or came back full. */
function rowsOf(read: unknown, limit: number): ContactMarks[] | null {
  if (!read || typeof read !== 'object') return null;
  const { data, error } = read as { data?: unknown; error?: unknown };
  if (error || !Array.isArray(data)) return null;
  if (data.length >= limit) return null;
  if (data.some((row) => !row || typeof row !== 'object')) return null;
  return data as ContactMarks[];
}

const marked = (row: ContactMarks) => Boolean(row.suppressed_at || row.unsubscribed_at || row.anonymized_at);

/**
 * Whether Correos holds this one address as blocked, unsubscribed, erased or anonymised:
 *   'blocked'  a contact with that address is suppressed, unsubscribed or anonymised, or the block list holds the
 *              address's fingerprint (bounce, complaint, manual, failed, suppressed, or an erasure mark);
 *   'none'     neither table holds it so;
 *   'error'    a read failed, answered something unexpected, came back full (a match may have been cut off), or
 *              threw. The caller refuses.
 * Contacts stored before the hidden-character rule may hold their address with hidden characters around it (the
 * table's rule trims with SQL `btrim`, which leaves them). `email_add_contacts` finds such a row by
 * `lower(btrim(email_normalized, email_hidden_chars()))`; a second, bounded read by pattern finds the candidates
 * here, and the kit's full normalisation (`normalizeAddress`, the same trim and lower case) decides in code. A
 * legacy row so found is judged by its marks like any other.
 * One answer for every reason: the caller never learns which one applies. Reads only; logs nothing.
 */
export async function testAddressBlocked(db: SupabaseClient, address: string): Promise<'blocked' | 'none' | 'error'> {
  try {
    const target = normalizeAddress(address);
    const [exact, legacy, suppression] = await Promise.all([
      db
        .from('email_contacts')
        .select('suppressed_at, unsubscribed_at, anonymized_at')
        .eq('email_normalized', target)
        .limit(EXACT_CONTACT_READ),
      db
        .from('email_contacts')
        .select('email_normalized, suppressed_at, unsubscribed_at, anonymized_at')
        .ilike('email_normalized', `%${likeLiteral(target)}%`)
        .limit(LEGACY_CONTACT_READ),
      db.from('email_suppression').select('email_hash').eq('email_hash', addressFingerprint(address)).limit(1),
    ]);
    const exactRows = rowsOf(exact, EXACT_CONTACT_READ);
    const legacyRows = rowsOf(legacy, LEGACY_CONTACT_READ);
    if (exactRows === null || legacyRows === null) return 'error';
    if (!suppression || suppression.error || !Array.isArray(suppression.data)) return 'error';
    if (suppression.data.length > 0) return 'blocked';
    if (exactRows.some(marked)) return 'blocked';
    for (const row of legacyRows) {
      if (typeof row.email_normalized !== 'string') return 'error';
      if (normalizeAddress(row.email_normalized) === target && marked(row)) return 'blocked';
    }
    return 'none';
  } catch {
    return 'error';
  }
}
