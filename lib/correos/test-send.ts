/**
 * "Send a test": one message, subject prefixed "[PRUEBA] ", to the signed-in admin's own address or (release 10) to
 * ONE address the admin typed.
 *
 * The server decides, in this order, and stops at the first refusal (nothing is sent, nothing is written):
 *   1. admins only (the identity the host itself established for the request);
 *   2. the destination: `request.to` absent means the admin's own account address. Present, it must be exactly one
 *      plain address as a string (`readTestAddress`: no list, no display-name form, no line break or control or
 *      header character, at most 254 characters); anything else is `address_invalid`. A typed address equal (after
 *      normalising) to the admin's own goes the own-address way, and still counts and is still recorded. A typed
 *      address needs a host with a rule of its own for it (`typedTestAddresses`); without one: refused, never sent
 *      to the admin instead;
 *   3. the content is valid (and is drawn);
 *   4. Correos does not hold the address as blocked, unsubscribed, erased or anonymised (`testAddressBlocked`); a
 *      failed lookup refuses. Checked for the admin's own address too;
 *   5. typed only: the host's own outbound rule for addresses (`refusedAddresses`) does not refuse it; a throw refuses;
 *   6. the ceiling: one entry claimed in Correos' record of tests (`email_test_send_claim`: 20 per admin in any sixty
 *      minutes, counted in the database for both kinds of destination and every place a test is sent from). Over the
 *      ceiling: refused with the wait. A claim that fails refuses (fail closed);
 *   7. exactly one message through `host.sendSingle`, its destination marked as own account or typed test;
 *   8. the outcome is written to the entry (`email_test_send_outcome`), and given to the host's own record if it
 *      keeps one. Neither can change the result any more.
 * No address is logged, stored in the record, or kept in an error; the record holds who, when, which campaign, the
 * kind of destination and the outcome.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { renderEmail } from './template';
import { readTestAddress, sameAddress, testAddressBlocked } from './test-address';
import type { AdminIdentity, CorreosHost, EmailContent, SingleDestination, SingleSendResult, TestSendRecord } from './types';
import { validateContent } from './validate';

export const TEST_SUBJECT_PREFIX = '[PRUEBA] ';

/** What the route passes besides the identity and the content. `to` is the request's value exactly as it came. */
export interface TestSendRequest {
  /** Absent (undefined): the admin's own address. Anything else must be one plain address as a string. */
  to?: unknown;
  /** The campaign whose test this is, or null for the sample. Recorded, never used to choose who is mailed. */
  campaignId: string | null;
}

export type TestSendResult =
  | { status: 'sent'; to: string }
  | { status: 'refused'; reason: 'not_signed_in' | 'not_admin' }
  | { status: 'invalid'; errors: string[] }
  /** The typed value is not exactly one valid address. */
  | { status: 'address_invalid' }
  /** Correos holds the address as blocked, unsubscribed, erased or anonymised (one answer for every reason). */
  | { status: 'address_blocked' }
  /** The host has no rule for a typed test address: only the admin's own address can be tested here. */
  | { status: 'typed_address_unsupported' }
  /** 20 tests in the last sixty minutes: wait this many seconds (at least 1). */
  | { status: 'over_ceiling'; retryAfterSeconds: number }
  | { status: 'not_sent'; reason: string }
  | { status: 'not_configured' };

type Outcome = TestSendRecord['outcome'];

function outcomeOf(result: SingleSendResult | null): Outcome {
  if (!result) return 'failed';
  if (result.status === 'sent') return 'sent';
  if (result.status === 'not_configured') return 'not_configured';
  return 'refused';
}

/** The claim under the ceiling: the entry's id, the wait when over it, or null when it could not be claimed. */
async function claim(
  db: SupabaseClient,
  adminId: string,
  campaignId: string | null,
  destination: TestSendRecord['destination']
): Promise<{ id: string } | { retryAfterSeconds: number } | null> {
  try {
    const { data, error } = await db.rpc('email_test_send_claim', {
      p_admin_id: adminId,
      p_campaign_id: campaignId,
      p_destination: destination,
    });
    if (error || !data || typeof data !== 'object') return null;
    const answer = data as { ok?: unknown; id?: unknown; code?: unknown; retry_after_seconds?: unknown };
    if (answer.ok === true && typeof answer.id === 'string' && answer.id.length > 0) return { id: answer.id };
    if (answer.ok === false && answer.code === 'over_ceiling') {
      const seconds = Number(answer.retry_after_seconds);
      return { retryAfterSeconds: Number.isFinite(seconds) && seconds >= 1 ? Math.ceil(seconds) : 3600 };
    }
    return null;
  } catch {
    return null;
  }
}

/** Writes the outcome to the entry. The message has already gone (or not): a failure here changes nothing. */
async function writeOutcome(db: SupabaseClient, id: string, outcome: Outcome): Promise<void> {
  try {
    await db.rpc('email_test_send_outcome', { p_id: id, p_outcome: outcome });
  } catch {
    // Nothing to do: the entry stays "claimed" and still counts for the ceiling.
  }
}

export async function sendTestEmail(
  db: SupabaseClient,
  host: CorreosHost,
  identity: AdminIdentity,
  content: EmailContent,
  request: TestSendRequest
): Promise<TestSendResult> {
  // 1. Admins only.
  if (identity.kind !== 'admin') return { status: 'refused', reason: identity.reason };
  const adminId = typeof identity.adminId === 'string' ? identity.adminId : '';
  const ownAddress = typeof identity.email === 'string' ? identity.email.trim() : '';
  if (!adminId) return { status: 'not_sent', reason: 'missing_recipient' };

  // 2. The destination: exactly one address.
  const typedValue = request && Object.prototype.hasOwnProperty.call(request, 'to') ? request.to : undefined;
  let destination: SingleDestination;
  if (typedValue === undefined) {
    if (!ownAddress) return { status: 'not_sent', reason: 'missing_recipient' };
    destination = { kind: 'own_account', address: ownAddress, userId: adminId };
  } else {
    const typed = readTestAddress(typedValue);
    if (typed === null) return { status: 'address_invalid' };
    if (ownAddress && sameAddress(typed, ownAddress)) {
      destination = { kind: 'own_account', address: ownAddress, userId: adminId };
    } else {
      if (host.typedTestAddresses !== true) return { status: 'typed_address_unsupported' };
      destination = { kind: 'typed_test', address: typed, adminId };
    }
  }
  const recordKind: TestSendRecord['destination'] = destination.kind === 'typed_test' ? 'typed_address' : 'own_account';
  const campaignId = typeof request?.campaignId === 'string' && request.campaignId ? request.campaignId : null;

  // 3. The content.
  const errors = validateContent(content, host.brand);
  if (errors.length) return { status: 'invalid', errors };
  const rendered = await renderEmail(host.brand, content);

  // 4. Blocked, unsubscribed, erased or anonymised: one answer; a failed lookup refuses.
  const blocked = await testAddressBlocked(db, destination.address);
  if (blocked === 'error') return { status: 'not_sent', reason: 'address_check_failed' };
  if (blocked === 'blocked') return { status: 'address_blocked' };

  // 5. The host's own outbound rule for a typed address; a throw refuses.
  if (destination.kind === 'typed_test') {
    let refused: string[];
    try {
      refused = await host.refusedAddresses([destination.address]);
    } catch {
      return { status: 'not_sent', reason: 'host_refused' };
    }
    if (!Array.isArray(refused) || refused.length > 0) return { status: 'not_sent', reason: 'host_refused' };
  }

  // 6. The ceiling, in the database; fail closed.
  const claimed = await claim(db, adminId, campaignId, recordKind);
  if (claimed === null) return { status: 'not_sent', reason: 'ceiling_check_failed' };
  if ('retryAfterSeconds' in claimed) return { status: 'over_ceiling', retryAfterSeconds: claimed.retryAfterSeconds };

  // 7. Exactly one message.
  let result: SingleSendResult | null = null;
  try {
    result = await host.sendSingle({
      to: destination,
      subject: `${TEST_SUBJECT_PREFIX}${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
    });
  } catch {
    result = null;
  }

  // 8. The outcome: the record of tests, then the host's own record when it keeps one.
  const outcome = outcomeOf(result);
  await writeOutcome(db, claimed.id, outcome);
  if (typeof host.recordTestSend === 'function') {
    try {
      await host.recordTestSend({ adminId, campaignId, destination: recordKind, outcome });
    } catch {
      // The host's record is its own; the result does not change.
    }
  }

  if (!result) return { status: 'not_sent', reason: 'send_failed' };
  if (result.status === 'sent') return { status: 'sent', to: destination.address };
  if (result.status === 'not_configured') return { status: 'not_configured' };
  return { status: 'not_sent', reason: result.reason };
}
