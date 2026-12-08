/**
 * Release 10: the one address an admin types for a test email, read and checked on the server.
 *
 * `readTestAddress` takes the request's value as it came and answers exactly one plain address or null. It never
 * splits, guesses or repairs: a list, a display-name form, a line break or anything that is not one string is
 * refused whole. `testAddressBlocked` answers whether Correos holds that address as blocked, unsubscribed, erased or
 * anonymised; any error is "error", which the caller treats as a refusal.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isValidAddress, normalizeAddress } from './address';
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

/**
 * The one address of a test, or null. Refused (null): anything that is not a string; a value longer than the server
 * reads; any control character or line break anywhere; after trimming the spaces at both ends: empty, longer than
 * `MAX_TEST_ADDRESS_LENGTH`, holding a space, a quote, a bracket, a colon, a comma, a semicolon or `<`/`>` (so no
 * list and no `Name <a@b>` form), more than one `@`, or not the shape the database accepts (`isValidAddress`).
 * The answer is the address as typed, without the spaces around it (its letter case kept).
 */
export function readTestAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.length > MAX_TEST_ADDRESS_INPUT) return null;
  if (CONTROL_OR_LINE_BREAK.test(value)) return null;
  const address = value.trim();
  if (address.length === 0 || Array.from(address).length > MAX_TEST_ADDRESS_LENGTH) return null;
  if (NOT_IN_A_PLAIN_ADDRESS.test(address)) return null;
  if (address.indexOf('@') !== address.lastIndexOf('@')) return null;
  if (!isValidAddress(address)) return null;
  return address;
}

/** Whether two addresses are the same for Correos (the database's comparison: trimmed, lower case). */
export function sameAddress(a: string, b: string): boolean {
  return normalizeAddress(a) === normalizeAddress(b);
}

/**
 * Whether Correos holds this one address as blocked, unsubscribed, erased or anonymised:
 *   'blocked'  a contact with that address is suppressed, unsubscribed or anonymised, or the block list holds the
 *              address's fingerprint (bounce, complaint, manual, failed, suppressed, or an erasure mark);
 *   'none'     neither table holds it so;
 *   'error'    either read failed, answered something unexpected, or threw. The caller refuses.
 * One answer for every reason: the caller never learns which one applies. Reads only; logs nothing.
 */
export async function testAddressBlocked(db: SupabaseClient, address: string): Promise<'blocked' | 'none' | 'error'> {
  try {
    const [contacts, suppression] = await Promise.all([
      db
        .from('email_contacts')
        .select('suppressed_at, unsubscribed_at, anonymized_at')
        .eq('email_normalized', normalizeAddress(address))
        .limit(2),
      db.from('email_suppression').select('email_hash').eq('email_hash', addressFingerprint(address)).limit(1),
    ]);
    if (!contacts || !suppression || contacts.error || suppression.error) return 'error';
    if (!Array.isArray(contacts.data) || !Array.isArray(suppression.data)) return 'error';
    if (suppression.data.length > 0) return 'blocked';
    for (const row of contacts.data as { suppressed_at?: unknown; unsubscribed_at?: unknown; anonymized_at?: unknown }[]) {
      if (!row || typeof row !== 'object') return 'error';
      if (row.suppressed_at || row.unsubscribed_at || row.anonymized_at) return 'blocked';
    }
    return 'none';
  } catch {
    return 'error';
  }
}
