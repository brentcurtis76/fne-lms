/**
 * The public signup form and its confirmation (double opt-in). Server only: the host hands in the service-role
 * client. No sign-in; nothing here trusts who the visitor says they are beyond the mailbox that confirms.
 *
 * Signup (S1-S8): the answer is `PUBLIC_ANSWERS.signupReceived()` for every address, whatever happens behind it:
 *   - new address: a contact (source 'other', basis consent_form with the text's version and time) and a
 *     'pending' membership (joined via 'signup_form', a fresh random confirmation token, `confirmation_sent_at`),
 *     then one confirmation email;
 *   - already subscribed: nothing changes, no email;
 *   - pending: a fresh token and a new email (within the per-address limit), still pending;
 *   - left (unsubscribed): pending again with the new consent version and time, and an email; the contact's own
 *     "left" stamp stays until the person confirms;
 *   - blocked for good or erased (the address's fingerprint is in `email_suppression`, or the contact is
 *     suppressed): nothing stored, nothing sent.
 * Only a missing consent, an address the database would refuse, or the ceiling for everybody get another answer,
 * and none of those depends on the address being known.
 *
 * Confirmation (C1-C5): a GET only reads (`readConfirmation`); only the POST (`confirmSubscription`) confirms.
 */
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanCell, isHiddenChar, isUuid, isValidAddress, normalizeAddress, trimHidden } from './address';
import { listNameKey } from './contacts';
import { isUniqueViolation } from './messages';
import { confirmationStillValid, hoursBefore } from './limits';
import { blockState, confirmationUrl, listUnsubscribeHeaders, PUBLIC_ANSWERS, PublicDatabaseError, readToken, type PublicAnswer } from './public';
import { renderEmail } from './template';
import type { EmailContent, PublicCorreosHost } from './types';

export const MAX_NAME_LENGTH = 100;

/**
 * A visitor's name as it is stored: markup removed (every `<...>` and any stray `<` or `>`), control and hidden
 * characters turned into spaces, runs of spaces made one, at most 100 characters, empty is null. Never stored raw;
 * it is plain text wherever it is shown.
 */
export function cleanVisitorName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const withoutMarkup = value.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, ' ').replace(/\p{Cc}/gu, ' ');
  const visible = Array.from(withoutMarkup)
    .map((char) => (char.length === 1 && isHiddenChar(char.charCodeAt(0)) ? ' ' : char))
    .join('')
    .replace(/ {2,}/g, ' ');
  return cleanCell(Array.from(cleanCell(visible) ?? '').slice(0, MAX_NAME_LENGTH).join(''));
}

/** Whether the consent box was ticked: `true`, or a browser checkbox's own `"on"`. Nothing else counts. */
export function consentGiven(value: unknown): boolean {
  return value === true || value === 'on';
}

export interface SignupInput {
  email?: unknown;
  name?: unknown;
  /** The one box: 18 or older AND accepts the newsletter (the wording file's single box). */
  consent?: unknown;
  /** The trap field, `website` as on the pasantías form. Filled means a bot. */
  website?: unknown;
  /** Optional: a public list's id. Absent means the host's signup list. */
  listId?: unknown;
}

export type SignupOutcome =
  | 'trap'
  | 'consent_missing'
  | 'invalid_address'
  | 'too_many'
  | 'no_list'
  | 'blocked'
  | 'already_subscribed'
  | 'limited'
  | 'created'
  | 'resent'
  | 'rejoined'
  | 'raced';

export interface SignupResult {
  answer: PublicAnswer;
  /** What happened behind the answer. For tests and nothing else: a route never sends it or logs it. */
  outcome: SignupOutcome;
}

const received = (outcome: SignupOutcome): SignupResult => ({ answer: PUBLIC_ANSWERS.signupReceived(), outcome });

async function countSignupsSince(db: SupabaseClient, since: string): Promise<number> {
  const { count, error } = await db
    .from('email_list_members')
    .select('id', { count: 'exact', head: true })
    .eq('joined_via', 'signup_form')
    .gte('created_at', since);
  if (error) throw new PublicDatabaseError('ceiling count');
  return count ?? 0;
}

interface SignupList {
  id: string;
}

async function signupList(db: SupabaseClient, host: PublicCorreosHost, listId: unknown): Promise<SignupList | null> {
  let query = db.from('email_lists').select('id, is_public, archived_at');
  if (listId === undefined || listId === null || listId === '') {
    query = query.eq('name_norm', listNameKey(host.signupListName));
  } else if (isUuid(listId)) {
    query = query.eq('id', listId.toLowerCase());
  } else {
    return null;
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw new PublicDatabaseError('list');
  const list = data as { id: string; is_public: boolean; archived_at: string | null } | null;
  // S4: only a public list that is not archived.
  if (!list || list.is_public !== true || list.archived_at) return null;
  return { id: list.id };
}

interface ContactRow {
  id: string;
  unsubscribe_token: string;
  suppressed_at: string | null;
  anonymized_at: string | null;
}

const CONTACT_COLUMNS = 'id, unsubscribe_token, suppressed_at, anonymized_at';

async function findContact(db: SupabaseClient, normalized: string): Promise<ContactRow | null> {
  const { data, error } = await db.from('email_contacts').select(CONTACT_COLUMNS).eq('email_normalized', normalized).maybeSingle();
  if (error) throw new PublicDatabaseError('contact');
  return (data as ContactRow | null) ?? null;
}

/** Whether any membership of the contact had a confirmation email sent within the per-address window (S6). */
async function recentlySent(db: SupabaseClient, contactId: string, now: Date, hours: number): Promise<boolean> {
  const { count, error } = await db
    .from('email_list_members')
    .select('id', { count: 'exact', head: true })
    .eq('contact_id', contactId)
    .gte('confirmation_sent_at', hoursBefore(now, hours));
  if (error) throw new PublicDatabaseError('per-address count');
  return (count ?? 0) > 0;
}

/** The confirmation email, in the brand's template: a text block, the button, a closing text block. */
export function confirmationContent(host: Pick<PublicCorreosHost, 'wording'>, link: string): EmailContent {
  const words = host.wording.confirmationEmail;
  return {
    subject: words.subject,
    previewLine: words.previewLine,
    blocks: [
      { kind: 'text', body: words.body },
      { kind: 'button', label: words.button, link },
      { kind: 'text', body: words.closing },
    ],
  };
}

async function sendConfirmation(host: PublicCorreosHost, to: string, confirmationToken: string, unsubscribeToken: string): Promise<void> {
  try {
    const rendered = await renderEmail(host.brand, confirmationContent(host, confirmationUrl(host, confirmationToken)));
    const result = await host.sendToVisitor({
      to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: listUnsubscribeHeaders(host, unsubscribeToken),
    });
    if (result.status !== 'sent') host.log(`confirmation email not sent: ${result.status}`);
  } catch {
    // The address and the token are never logged; the answer does not change.
    host.log('confirmation email failed');
  }
}

/** S1-S8. Throws `PublicDatabaseError` on a database failure (the route answers 500, nothing of the request logged). */
export async function signup(db: SupabaseClient, host: PublicCorreosHost, input: SignupInput): Promise<SignupResult> {
  // S5: the trap field. Same answer, nothing read, stored or sent.
  if (typeof input.website === 'string' && trimHidden(input.website).length > 0) return received('trap');
  if (input.website !== undefined && input.website !== null && typeof input.website !== 'string') return received('trap');

  // S2, S8: no consent, nothing stored.
  if (!consentGiven(input.consent)) {
    return { answer: PUBLIC_ANSWERS.consentMissing(host.wording.consentMissing), outcome: 'consent_missing' };
  }
  // S7: release 1's address rules.
  if (!isValidAddress(input.email)) {
    return { answer: PUBLIC_ANSWERS.invalidAddress(host.wording.invalidAddress), outcome: 'invalid_address' };
  }
  const email = trimHidden(input.email);
  const normalized = normalizeAddress(email);
  const name = cleanVisitorName(input.name);
  const now = host.now();
  const at = now.toISOString();

  // S6, layer 3: the ceiling for everybody together (durable, in the database).
  const lastHour = await countSignupsSince(db, hoursBefore(now, 1));
  if (lastHour >= host.limits.signupsPerHour) {
    return { answer: PUBLIC_ANSWERS.tooMany(host.wording.tooManyAttempts), outcome: 'too_many' };
  }
  const lastDay = await countSignupsSince(db, hoursBefore(now, 24));
  if (lastDay >= host.limits.signupsPerDay) {
    return { answer: PUBLIC_ANSWERS.tooMany(host.wording.tooManyAttempts), outcome: 'too_many' };
  }

  // S4: only a public list that is not archived.
  const list = await signupList(db, host, input.listId);
  if (!list) return received('no_list');

  // S3: blocked for good or erased, by the address's fingerprint (survives erasure) or the contact's own mark.
  if ((await blockState(db, { email_normalized: normalized, suppressed_at: null })) !== 'none') return received('blocked');

  let contact = await findContact(db, normalized);
  if (contact && (contact.suppressed_at || contact.anonymized_at)) return received('blocked');

  if (!contact) {
    const { data, error } = await db
      .from('email_contacts')
      .insert({
        email,
        email_normalized: normalized,
        first_name: name,
        source: 'other',
        legal_basis: 'consent_form',
        basis_recorded_at: at,
        consent_notice_version: host.wording.versionId,
      })
      .select(CONTACT_COLUMNS)
      .maybeSingle();
    if (error && !isUniqueViolation(error)) throw new PublicDatabaseError('insert contact');
    // Another request stored the same address a moment ago: use that row.
    contact = (data as ContactRow | null) ?? (await findContact(db, normalized));
    if (!contact) throw new PublicDatabaseError('contact after insert');
    if (contact.suppressed_at || contact.anonymized_at) return received('blocked');
  }

  const { data: memberData, error: memberError } = await db
    .from('email_list_members')
    .select('id, state')
    .eq('list_id', list.id)
    .eq('contact_id', contact.id)
    .maybeSingle();
  if (memberError) throw new PublicDatabaseError('membership');
  const member = memberData as { id: string; state: 'pending' | 'subscribed' | 'unsubscribed' } | null;

  if (member?.state === 'subscribed') return received('already_subscribed');

  // S6, layer 2: no new email to this address within the window, whoever asks. Nothing changes either.
  if (await recentlySent(db, contact.id, now, host.limits.hoursBetweenConfirmations)) return received('limited');

  const token = randomUUID();
  const consent = {
    legal_basis: 'consent_form',
    basis_note: null,
    basis_recorded_at: at,
    consent_notice_version: host.wording.versionId,
  };

  let outcome: SignupOutcome;
  if (!member) {
    const { error } = await db.from('email_list_members').insert({
      list_id: list.id,
      contact_id: contact.id,
      state: 'pending',
      joined_via: 'signup_form',
      ...consent,
      confirmation_token: token,
      confirmation_sent_at: at,
    });
    if (error) {
      // A second request for the same address and list won the unique key: it sends its own email.
      if (isUniqueViolation(error)) return received('raced');
      throw new PublicDatabaseError('insert membership');
    }
    outcome = 'created';
  } else {
    // Pending: a fresh token and time (only the latest link works). Left: pending again, with this consent.
    const { data: updated, error } = await db
      .from('email_list_members')
      .update({
        state: 'pending',
        joined_via: 'signup_form',
        ...consent,
        confirmation_token: token,
        confirmation_sent_at: at,
        confirmed_at: null,
      })
      .eq('id', member.id)
      .eq('state', member.state)
      .select('id');
    if (error) throw new PublicDatabaseError('update membership');
    if (!Array.isArray(updated) || updated.length === 0) return received('raced');
    outcome = member.state === 'pending' ? 'resent' : 'rejoined';
  }

  await sendConfirmation(host, email, token, contact.unsubscribe_token);
  return received(outcome);
}

// ---------------------------------------------------------------------------------------------------------
// Confirmation
// ---------------------------------------------------------------------------------------------------------

interface Confirmation {
  memberId: string;
  contactId: string;
  token: string;
  state: 'ready' | 'confirmed';
}

/**
 * The membership a confirmation token belongs to, or null for every token that does not work: not a uuid, no
 * such token, sent more than the valid days ago, the list archived, the person erased or blocked for good, or
 * the membership no longer pending or confirmed through it (left since: a leave clears the token anyway).
 */
async function findConfirmation(db: SupabaseClient, host: PublicCorreosHost, rawToken: unknown): Promise<Confirmation | null> {
  const token = readToken(rawToken);
  if (!token) return null;
  const { data, error } = await db
    .from('email_list_members')
    .select('id, list_id, contact_id, state, confirmation_sent_at, confirmed_at')
    .eq('confirmation_token', token)
    .maybeSingle();
  if (error) throw new PublicDatabaseError('confirmation');
  const member = data as {
    id: string;
    list_id: string;
    contact_id: string;
    state: string;
    confirmation_sent_at: string | null;
    confirmed_at: string | null;
  } | null;
  if (!member) return null;
  if (!confirmationStillValid(member.confirmation_sent_at, host.now(), host.limits)) return null;

  let state: Confirmation['state'];
  if (member.state === 'pending') state = 'ready';
  else if (member.state === 'subscribed' && member.confirmed_at) state = 'confirmed';
  else return null;

  const { data: listData, error: listError } = await db.from('email_lists').select('id, archived_at').eq('id', member.list_id).maybeSingle();
  if (listError) throw new PublicDatabaseError('confirmation list');
  const list = listData as { archived_at: string | null } | null;
  if (!list || list.archived_at) return null;

  const { data: contactData, error: contactError } = await db
    .from('email_contacts')
    .select('id, email_normalized, suppressed_at, anonymized_at')
    .eq('id', member.contact_id)
    .maybeSingle();
  if (contactError) throw new PublicDatabaseError('confirmation contact');
  const contact = contactData as { id: string; email_normalized: string | null; suppressed_at: string | null; anonymized_at: string | null } | null;
  if (!contact || contact.anonymized_at || !contact.email_normalized) return null;
  if ((await blockState(db, { email_normalized: contact.email_normalized, suppressed_at: contact.suppressed_at })) !== 'none') return null;

  return { memberId: member.id, contactId: contact.id, token, state };
}

/** C2: what the confirmation page shows for a token. Changes nothing, ever. */
export async function readConfirmation(db: SupabaseClient, host: PublicCorreosHost, token: unknown): Promise<PublicAnswer> {
  const found = await findConfirmation(db, host, token);
  if (!found) return PUBLIC_ANSWERS.invalidLink();
  return found.state === 'ready' ? PUBLIC_ANSWERS.confirmReady() : PUBLIC_ANSWERS.confirmDone();
}

/**
 * C1, C3, C4: the button's POST. A pending membership becomes subscribed (subscribed and confirmed now; an old
 * leave date cleared) and the contact's own "left" stamp is cleared: confirming is the person's own act. A second
 * use changes nothing. Every token that does not work gets the one neutral answer.
 */
export async function confirmSubscription(db: SupabaseClient, host: PublicCorreosHost, token: unknown): Promise<PublicAnswer> {
  const found = await findConfirmation(db, host, token);
  if (!found) return PUBLIC_ANSWERS.invalidLink();
  if (found.state === 'confirmed') return PUBLIC_ANSWERS.confirmDone();

  const at = host.now().toISOString();
  const { data, error } = await db
    .from('email_list_members')
    .update({ state: 'subscribed', subscribed_at: at, confirmed_at: at, unsubscribed_at: null, unsubscribed_by: null })
    .eq('id', found.memberId)
    .eq('state', 'pending')
    .eq('confirmation_token', found.token)
    .select('id');
  if (error) throw new PublicDatabaseError('confirm');
  if (!Array.isArray(data) || data.length === 0) {
    // Changed under us (confirmed by a second click, or left): answer from what is stored now.
    return readConfirmation(db, host, found.token);
  }
  const { error: stampError } = await db.from('email_contacts').update({ unsubscribed_at: null }).eq('id', found.contactId);
  if (stampError) throw new PublicDatabaseError('clear stamp');
  return PUBLIC_ANSWERS.confirmDone();
}
