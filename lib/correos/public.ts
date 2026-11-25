/**
 * The public side's shared pieces: every answer a public route gives (built here, in ONE place, so that answers
 * meant to be identical cannot drift), the links and the RFC 8058 headers, and the lookups by token.
 *
 * Server only for the lookups (they are handed the service-role client by the host).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { addressFingerprint } from './contacts';
import { isUuid } from './address';
import type { PublicCorreosHost, PublicPaths } from './types';

// ---------------------------------------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------------------------------------

/** One answer of a public route: a status and a JSON body. A route sends exactly this. */
export interface PublicAnswer {
  status: number;
  body: Record<string, unknown>;
}

export const PUBLIC_ANSWERS = {
  /**
   * The signup form's answer for every address (new, pending, subscribed, left, blocked, erased), for the trap
   * field, and whether or not the email went out (S3, S5).
   */
  signupReceived: (): PublicAnswer => ({ status: 200, body: { ok: true, state: 'received' } }),
  /** The consent box was not ticked (S2, S8). Nothing stored. */
  consentMissing: (message: string): PublicAnswer => ({ status: 400, body: { ok: false, error: 'consent_missing', message } }),
  /** The address is not one the database takes (S7). Nothing stored. */
  invalidAddress: (message: string): PublicAnswer => ({ status: 400, body: { ok: false, error: 'invalid_address', message } }),
  /** The ceiling for everybody together was reached (S6). Says nothing about any address. */
  tooMany: (message: string): PublicAnswer => ({ status: 429, body: { ok: false, error: 'too_many', message } }),
  /**
   * Every link that does not work: made up, cut short, expired, of an erased or blocked person, already used for
   * something else (C4, P5, P6). One status and one body for all of them.
   */
  invalidLink: (): PublicAnswer => ({ status: 200, body: { ok: false, state: 'invalid' } }),
  /** A confirmation link that can be confirmed (GET of C2: nothing changed yet). */
  confirmReady: (): PublicAnswer => ({ status: 200, body: { ok: true, state: 'ready' } }),
  /** Confirmed, now or before (C1, C3). */
  confirmDone: (): PublicAnswer => ({ status: 200, body: { ok: true, state: 'confirmed' } }),
  /** The one-click POST, for any token, valid or not (U2, U4, U5). */
  oneClickDone: (): PublicAnswer => ({ status: 200, body: { ok: true } }),
  /** A request whose shape is wrong (not a one-click body, unreadable choices). Says nothing about any token. */
  badRequest: (): PublicAnswer => ({ status: 400, body: { ok: false, error: 'bad_request' } }),
};

// ---------------------------------------------------------------------------------------------------------
// Links and headers
// ---------------------------------------------------------------------------------------------------------

type LinkHost = { baseUrl: string; paths: PublicPaths };

function join(baseUrl: string, path: string, token: string): string {
  if (!isUuid(token)) throw new Error('A token must be a uuid.');
  return `${baseUrl.replace(/\/+$/, '')}${path}?t=${token.toLowerCase()}`;
}

/** The confirmation page for a membership's confirmation token. */
export function confirmationUrl(host: LinkHost, confirmationToken: string): string {
  return join(host.baseUrl, host.paths.confirmPage, confirmationToken);
}

/** The preferences page for a contact's `unsubscribe_token`. */
export function preferencesUrl(host: LinkHost, unsubscribeToken: string): string {
  return join(host.baseUrl, host.paths.preferencesPage, unsubscribeToken);
}

/** The one-click endpoint for a contact's `unsubscribe_token`. */
export function oneClickUrl(host: LinkHost, unsubscribeToken: string): string {
  return join(host.baseUrl, host.paths.oneClick, unsubscribeToken);
}

export const ONE_CLICK_VALUE = 'List-Unsubscribe=One-Click';

/** U1: the two RFC 8058 headers for one contact, from that contact's `unsubscribe_token`. */
export function listUnsubscribeHeaders(host: LinkHost, unsubscribeToken: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${oneClickUrl(host, unsubscribeToken)}>`,
    'List-Unsubscribe-Post': ONE_CLICK_VALUE,
  };
}

/** A multipart body holding the one-click field and nothing else. */
const ONE_CLICK_MULTIPART =
  /^--[^\r\n]+\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n(?:[^\r\n]+\r\n)*\r\nOne-Click\r\n--[^\r\n]+--(?:\r\n)?$/i;

/** RFC 8058: the body is `List-Unsubscribe=One-Click`, urlencoded (parsed or raw) or multipart, and nothing else. */
export function isOneClickBody(contentType: unknown, body: unknown): boolean {
  const type = String(contentType ?? '').toLowerCase();
  if (type.startsWith('application/x-www-form-urlencoded')) {
    if (typeof body === 'string') return body.trim() === ONE_CLICK_VALUE;
    return (
      typeof body === 'object' && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 &&
      (body as Record<string, unknown>)['List-Unsubscribe'] === 'One-Click'
    );
  }
  if (type.startsWith('multipart/form-data')) {
    return typeof body === 'string' && body.length <= 1024 && ONE_CLICK_MULTIPART.test(body);
  }
  return false;
}

/** The address as the preferences page may show it (the link can be forwarded): `a***@example.test`. */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@');
  if (at < 1) return '***';
  const first = Array.from(address.slice(0, at))[0];
  return `${first}***${address.slice(at)}`;
}

/** A token from a query or a body: a uuid in lower case, or null (made up, cut short, anything else). */
export function readToken(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return isUuid(raw) ? raw.toLowerCase() : null;
}

// ---------------------------------------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------------------------------------

export interface PublicContact {
  id: string;
  email: string;
  email_normalized: string;
  unsubscribe_token: string;
  unsubscribed_at: string | null;
  suppressed_at: string | null;
}

export const PUBLIC_CONTACT_COLUMNS = 'id, email, email_normalized, unsubscribe_token, unsubscribed_at, suppressed_at, anonymized_at';

/** Thrown for a database failure; the route answers 500 with nothing of the request in the log. */
export class PublicDatabaseError extends Error {
  constructor(step: string) {
    super(`database step failed: ${step}`);
    this.name = 'PublicDatabaseError';
  }
}

/**
 * How far a contact is blocked:
 *   'erased'  the address's block holds an erasure mark (every token then behaves like a forged one);
 *   'blocked' blocked for good (bounce, complaint, manual, failed, suppressed): may leave lists, never join;
 *   'none'.
 */
export async function blockState(db: SupabaseClient, contact: { email_normalized: string; suppressed_at: string | null }): Promise<'erased' | 'blocked' | 'none'> {
  const { data, error } = await db
    .from('email_suppression')
    .select('email_hash, erased_at')
    .eq('email_hash', addressFingerprint(contact.email_normalized))
    .maybeSingle();
  if (error) throw new PublicDatabaseError('suppression');
  const row = data as { erased_at?: string | null } | null;
  if (row?.erased_at) return 'erased';
  if (row || contact.suppressed_at) return 'blocked';
  return 'none';
}

/** The contact behind a preferences/unsubscribe token, or null when the token is not one (forged, erased). */
export async function contactByToken(
  db: SupabaseClient,
  token: string | null
): Promise<{ contact: PublicContact; blocked: boolean } | null> {
  if (!token) return null;
  const { data, error } = await db
    .from('email_contacts')
    .select(PUBLIC_CONTACT_COLUMNS)
    .eq('unsubscribe_token', token)
    .is('anonymized_at', null)
    .maybeSingle();
  if (error) throw new PublicDatabaseError('contact by token');
  const row = data as (PublicContact & { anonymized_at: string | null }) | null;
  if (!row || row.anonymized_at || !row.email_normalized) return null;
  const block = await blockState(db, row);
  if (block === 'erased') return null;
  return { contact: row, blocked: block === 'blocked' };
}

/**
 * Leaving everything (U2, P3): every membership of the person that is not already unsubscribed becomes
 * unsubscribed now, by the person; and the contact's own `unsubscribed_at` is stamped (when not stamped already),
 * so that no admin and no import brings them back (release 1's rule). Dates of an earlier leave stay (U5).
 */
export async function leaveEverything(db: SupabaseClient, contactId: string, now: Date): Promise<void> {
  const at = now.toISOString();
  const { error } = await db
    .from('email_list_members')
    .update({ state: 'unsubscribed', unsubscribed_at: at, unsubscribed_by: 'person', confirmation_token: null })
    .eq('contact_id', contactId)
    .in('state', ['pending', 'subscribed']);
  if (error) throw new PublicDatabaseError('leave memberships');
  const { error: stampError } = await db
    .from('email_contacts')
    .update({ unsubscribed_at: at })
    .eq('id', contactId)
    .is('unsubscribed_at', null);
  if (stampError) throw new PublicDatabaseError('stamp contact');
}

/**
 * Release 3: after a person found by their token has left everything through a campaign email, the send row of
 * that email (`s`, untrusted) is stamped as unsubscribed. Only a well-formed send id is passed on, and
 * `email_campaign_note_unsubscribe` itself stamps only a row of the token's own person, once. A missing,
 * malformed or foreign send id stamps nothing; nothing here throws (the stamp is for the report only).
 */
export async function noteCampaignUnsubscribe(db: SupabaseClient, contact: Pick<PublicContact, 'unsubscribe_token'>, sendId: unknown, now: Date): Promise<void> {
  const send = readToken(sendId);
  if (!send) return;
  try {
    await db.rpc('email_campaign_note_unsubscribe', {
      p_send_id: send,
      p_unsubscribe_token: contact.unsubscribe_token,
      p_now: now.toISOString(),
    });
  } catch {
    // The stamp is for the report only; the person has left either way.
  }
}

/**
 * The one-click POST (U2, U4, U5): the same answer for every token; a real one leaves everything.
 *
 * Release 3: a campaign email's link also carries its send id (`s`). With a real token and a well-formed send
 * id, the send row is stamped as unsubscribed (`noteCampaignUnsubscribe`). A missing, malformed or foreign send
 * id changes nothing: the same answer, the same leave; a failure of the stamp alone does not change the answer
 * either (the person has left already).
 */
export async function oneClickUnsubscribe(
  db: SupabaseClient,
  host: Pick<PublicCorreosHost, 'now'>,
  token: unknown,
  sendId?: unknown
): Promise<PublicAnswer> {
  const found = await contactByToken(db, readToken(token));
  if (found) {
    const now = host.now();
    await leaveEverything(db, found.contact.id, now);
    await noteCampaignUnsubscribe(db, found.contact, sendId, now);
  }
  return PUBLIC_ANSWERS.oneClickDone();
}
