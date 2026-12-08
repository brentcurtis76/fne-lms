/**
 * GENERA's side of the Correos kit: builds the `CorreosHost` for one API request. Server only.
 *
 * - Who is asking: `checkIsAdmin` (the verified user, then the admin role), plus the forced-password rule.
 * - The base address: `getAppBaseUrl`.
 * - One single message: today's path, exactly as `sendNotificationEmail` (lib/email/notifications.ts) does
 *   it: today's sender (`resolveSender()`), the outbound policy for the recipient user first
 *   (`authorizeUserEmail`, so anyone tied to a QA school is suppressed and a failed lookup refuses), the local
 *   E2E outbox only for authorized mail, then `deliverOutboundEmail` with the brand file's reply-to when it has one.
 *   Release 10: the destination says what it is. `own_account` keeps exactly that per-user rule. `typed_test` (one
 *   address an admin typed for a test) is authorised by its own rule, `authorizeAdminTypedTestEmail` (one message,
 *   one address, never a list; an address of a GENERA account is judged as that account, so a QA-school account
 *   is suppressed and a failed lookup refuses). Any other kind is refused. This is the only caller of that rule.
 * - Release 2, one message to a visitor (`buildPublicCorreosHost`): the public outbound policy
 *   (`PUBLIC_OUTBOUND_EMAIL`, as the contact and pasantías forms), from the brand file's campaign sender with the
 *   brand file's reply-to, the local E2E outbox (headers, text and links too), then `deliverOutboundEmail`.
 *   `lib/email/provider.ts` is unchanged.
 * - Release 3, campaign mail (`campaignHostParts`, used by `buildCorreosHost` and by the timer's
 *   `buildCampaignHost`):
 *   * sending one group (`sendCampaignGroup`): from the brand file's campaign sender with its reply-to, ONE raw
 *     `fetch` to Resend's batch address with `Idempotency-Key` = the group's key, exactly the way
 *     `lib/email/provider.ts` sends one email with a key (the installed SDK's batch call has no idempotency
 *     option). The call itself is `postResendBatch` in `lib/email/provider.ts`, the only module the repository
 *     lets call the provider (`__tests__/lib/email/qa-outbound-boundary.test.ts`); it was added there, nothing
 *     existing in that file changed. With `E2E_MAIL_OUTBOX` active it records every message (headers, tags and key too), answers
 *     accepted with invented ids and never calls the network. Without a key and without the outbox: not
 *     configured.
 *   * may these addresses be mailed (`generaRefusedAddresses`): an address that belongs to a GENERA account is
 *     judged as that user (`authorizeUserEmail`: tied to a QA school is refused); an address without an account
 *     is public mail and allowed; a failed lookup refuses every address it could not judge.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkIsAdmin, createServiceRoleClient, getForcedPasswordChangeVerdict } from '../api-auth';
import {
  authorizeAdminTypedTestEmail,
  authorizeUserEmail,
  PUBLIC_OUTBOUND_EMAIL,
  type OutboundEmailAuthorization,
} from '../email/outbound-policy';
import { captureOutboundEmail, linksIn, outboxPath } from '../email/outbox';
import {
  deliverOutboundEmail,
  parseRetryAfter,
  postResendBatch,
  resolveSender,
  RESEND_BATCH_URL,
  type EmailTransport,
  type ProviderDelivery,
} from '../email/provider';
import { getAppBaseUrl } from '../utils/app-url';
import { SIGNUP_LIMITS } from '../correos/limits';
import { shortCode } from '../correos/engine';
import type {
  AdminIdentity,
  Brand,
  CampaignGroupResult,
  CampaignHost,
  CampaignMessage,
  CorreosHost,
  PublicCorreosHost,
  PublicPaths,
  SingleMessage,
  SingleSendResult,
  VisitorMessage,
} from '../correos';
import { generaBrand } from './brand';
import { boletinPublicWording } from './boletin-wording';

export interface GeneraHostOptions {
  /** Tests only: a fake transport. Without it, `deliverOutboundEmail` uses the real provider when configured. */
  transport?: EmailTransport;
  /** Tests only: the `fetch` the campaign batch call uses (a recording fake; never the network in a test). */
  batchFetch?: typeof fetch;
  /** Tests only: the database client the outbound rule reads (else the service-role client). */
  policyDb?: SupabaseClient;
  /** Tests only: a fixed clock. */
  now?: () => Date;
}

/** Who is asking: an admin (with id and address) or a refusal. Every Correos route calls this first. */
export async function identify(req: NextApiRequest, res: NextApiResponse): Promise<AdminIdentity> {
  const { isAdmin, user, error } = await checkIsAdmin(req, res);
  if (!user) return { kind: 'refused', reason: 'not_signed_in' };
  if (!isAdmin || error) return { kind: 'refused', reason: 'not_admin' };
  try {
    // Defence in depth: an admin who must change their password first gets nothing here either.
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), user.id);
    if (verdict !== 'allowed') return { kind: 'refused', reason: 'not_admin' };
  } catch {
    return { kind: 'refused', reason: 'not_admin' };
  }
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  return { kind: 'admin', adminId: user.id, email };
}

async function sendSingle(message: SingleMessage, options: GeneraHostOptions, replyTo?: string): Promise<SingleSendResult> {
  // An invalid sender can never be delivered: stop before anything else.
  if (resolveSender() === null) return { status: 'not_configured' };

  const destination = message.to;
  let authorization: OutboundEmailAuthorization;
  try {
    if (destination?.kind === 'own_account') {
      authorization = await authorizeUserEmail(createServiceRoleClient() as SupabaseClient, destination.userId);
    } else if (destination?.kind === 'typed_test') {
      authorization = await authorizeAdminTypedTestEmail(createServiceRoleClient() as SupabaseClient, destination.address);
    } else {
      // A destination of no known kind is never sent, and never treated as the admin's own address.
      return { status: 'refused', reason: 'destination_unknown' };
    }
  } catch {
    authorization = { kind: 'refuse', reason: 'user_lookup_failed' };
  }

  const to = destination.address;
  // Exactly one address, as a string: anything else is never handed to the provider.
  if (typeof to !== 'string' || to.length === 0) return { status: 'refused', reason: 'invalid_recipient' };
  // The local E2E outbox mirrors only authorized mail; the sender was validated above.
  if (authorization.kind === 'allow') captureOutboundEmail({ to, subject: message.subject, html: message.html });

  const result = await deliverOutboundEmail({
    authorization,
    message: { to, subject: message.subject, html: message.html, text: message.text, ...(replyTo ? { reply_to: replyTo } : {}) },
    transport: options.transport,
  });
  return toSendResult(result);
}

function toSendResult(result: ProviderDelivery): SingleSendResult {
  switch (result.status) {
    case 'provider_accepted':
      return { status: 'sent' };
    case 'not_configured':
      return { status: 'not_configured' };
    case 'suppressed_qa':
      return { status: 'refused', reason: 'suppressed_qa' };
    case 'refused':
      return { status: 'refused', reason: result.detail ?? 'refused' };
    default:
      return { status: 'refused', reason: result.status };
  }
}

/** The `CorreosHost` for this request. Throws only when the base address cannot be resolved. */
export function buildCorreosHost(req: NextApiRequest, res: NextApiResponse, options: GeneraHostOptions = {}): CorreosHost {
  const campaign = buildCampaignHost(req, options);
  return {
    ...campaign,
    identify: () => identify(req, res),
    sendSingle: (message) => sendSingle(message, options, campaign.brand.replyTo),
    // Release 10: sendSingle holds a rule of its own for a typed test address (above). GENERA keeps no security
    // record of its own for a test (`recordTestSend` left out): Correos' record of tests is kept either way.
    typedTestAddresses: true,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Release 3: campaign mail
// ---------------------------------------------------------------------------------------------------------

/** Resend's batch address (one call per group of at most 100 messages); the call itself is `postResendBatch`. */
export { RESEND_BATCH_URL };

/** The longest one batch call may take before it counts as "try later" (the timer route's limit is 60 s). */
export const CAMPAIGN_SEND_TIMEOUT_MS = 15_000;

/** Whether `sendCampaignGroup` can send at all: a valid campaign sender, and the outbox or a Resend key. */
export function campaignSenderReady(brand: Brand): boolean {
  if (!campaignSender(brand)) return false;
  return outboxPath() !== null || Boolean(process.env.RESEND_API_KEY);
}

/**
 * One group, one call, one key. Never throws. The answer holds no address and no provider text: a definite
 * refusal carries Resend's short error name only.
 *
 *   2xx            accepted, with the ids in the order sent (an answer without them is accepted with no ids,
 *                  which the engine notes as unknown)
 *   409            conflict (the key is held for another payload, or the first call is still running)
 *   429, 5xx       try later, with the seconds of a valid Retry-After
 *   401, 403       try later: the key or the sending domain is not accepted right now, nothing went out, and the
 *                  group must not be burnt for a configuration problem (it stays for a later run, same key)
 *   other 4xx      definitely refused
 *   no answer      try later (a transport error or the timeout: it is open whether anything went out)
 */
export async function sendCampaignGroup(
  brand: Brand,
  messages: CampaignMessage[],
  idempotencyKey: string,
  options: GeneraHostOptions = {}
): Promise<CampaignGroupResult> {
  try {
    const from = campaignSender(brand);
    if (!from) return { status: 'not_configured' };
    if (messages.length === 0) return { status: 'accepted', ids: [] };

    if (outboxPath() !== null) {
      // The local E2E outbox: every message recorded, invented ids, never the network.
      messages.forEach((message) =>
        captureOutboundEmail({
          to: message.to,
          subject: message.subject,
          html: message.html,
          text: message.text,
          links: linksIn(message.html),
          headers: { ...message.headers },
          tags: message.tags,
          idempotencyKey,
        })
      );
      return { status: 'accepted', ids: messages.map((_, index) => `outbox-${idempotencyKey}-${index}`) };
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return { status: 'not_configured' };

    const payload = messages.map((message) => ({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(brand.replyTo ? { reply_to: brand.replyTo } : {}),
      headers: { ...message.headers },
      tags: message.tags.map((tag) => ({ name: tag.name, value: tag.value })),
    }));

    const answer = await postResendBatch({
      apiKey,
      messages: payload,
      idempotencyKey,
      timeoutMs: CAMPAIGN_SEND_TIMEOUT_MS,
      fetchImpl: options.batchFetch,
    });
    if (answer.kind === 'no_answer') return { status: 'try_later' };

    const status = answer.status;
    const body = (answer.body && typeof answer.body === 'object' ? answer.body : null) as { data?: unknown; name?: unknown } | null;
    if (status >= 200 && status < 300) {
      const list = Array.isArray(body?.data) ? (body?.data as unknown[]) : [];
      const ids = list.map((entry) => (entry && typeof (entry as { id?: unknown }).id === 'string' ? (entry as { id: string }).id : ''));
      return { status: 'accepted', ids };
    }
    if (status === 409) return { status: 'conflict' };
    if (status === 429 || status >= 500 || status === 401 || status === 403) {
      const retryAfterSeconds = parseRetryAfter(answer.retryAfter);
      return { status: 'try_later', ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) };
    }
    return { status: 'refused', code: shortCode(typeof body?.name === 'string' ? body.name : `http_${status}`) };
  } catch {
    return { status: 'try_later' };
  }
}

const POLICY_LOOKUPS_AT_ONCE = 10;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * GENERA's outbound rule for the addresses of one group: the ones that may NOT be mailed, as given. An address
 * of a GENERA account (any letter case) is judged as that user; an account tied to a QA school, or one whose
 * schools cannot be read, is refused. An address with no account is public mail and allowed. A failed lookup
 * refuses every address it could not judge.
 */
export async function generaRefusedAddresses(db: SupabaseClient, addresses: string[]): Promise<string[]> {
  const given = [...new Set(addresses.filter((address) => typeof address === 'string'))];
  if (given.length === 0) return [];
  const lower = (address: string) => address.trim().toLowerCase();
  const refused = new Set<string>();
  const usersOf = new Map<string, Set<string>>();
  const addUser = (email: unknown, id: unknown) => {
    if (typeof email !== 'string' || typeof id !== 'string') return;
    const key = lower(email);
    if (!usersOf.has(key)) usersOf.set(key, new Set());
    usersOf.get(key)?.add(id);
  };

  // Exact matches first (as given and in lower case), then each remaining address in any letter case.
  try {
    const candidates = [...new Set([...given.map((address) => address.trim()), ...given.map(lower)])];
    const { data, error } = await db.from('profiles').select('id, email').in('email', candidates);
    if (error) return given;
    for (const row of (data ?? []) as { id: unknown; email: unknown }[]) addUser(row.email, row.id);
  } catch {
    return given;
  }
  const remaining = given.filter((address) => !usersOf.has(lower(address)));
  for (let index = 0; index < remaining.length; index += POLICY_LOOKUPS_AT_ONCE) {
    await Promise.all(
      remaining.slice(index, index + POLICY_LOOKUPS_AT_ONCE).map(async (address) => {
        try {
          const { data, error } = await db.from('profiles').select('id, email').ilike('email', escapeLike(address.trim())).limit(20);
          if (error) {
            refused.add(address);
            return;
          }
          for (const row of (data ?? []) as { id: unknown; email: unknown }[]) {
            if (typeof row.email === 'string' && lower(row.email) === lower(address)) addUser(row.email, row.id);
          }
        } catch {
          refused.add(address);
        }
      })
    );
  }

  // Every account found is judged as that user, at most POLICY_LOOKUPS_AT_ONCE at a time; one refusal (or a
  // check that fails) refuses the address.
  const toJudge = [
    ...new Set(given.filter((address) => !refused.has(address)).flatMap((address) => [...(usersOf.get(lower(address)) ?? [])])),
  ];
  const verdicts = new Map<string, boolean>();
  for (let index = 0; index < toJudge.length; index += POLICY_LOOKUPS_AT_ONCE) {
    await Promise.all(
      toJudge.slice(index, index + POLICY_LOOKUPS_AT_ONCE).map(async (userId) => {
        let allowed = false;
        try {
          allowed = (await authorizeUserEmail(db, userId)).kind === 'allow';
        } catch {
          allowed = false;
        }
        verdicts.set(userId, allowed);
      })
    );
  }
  for (const address of given) {
    if (refused.has(address)) continue;
    for (const userId of usersOf.get(lower(address)) ?? []) {
      if (verdicts.get(userId) !== true) refused.add(address);
    }
  }
  return given.filter((address) => refused.has(address));
}

/**
 * The campaign side of the host for one request: brand, links, the group sender, the outbound rule, the clock.
 * The timer route uses it alone (it has no signed-in person). Throws only when the base address cannot be
 * resolved.
 */
export function buildCampaignHost(req: NextApiRequest, options: GeneraHostOptions = {}): CampaignHost {
  const baseUrl = getAppBaseUrl(req);
  const brand = generaBrand(baseUrl);
  return {
    brand,
    baseUrl,
    paths: BOLETIN_PATHS,
    campaignSender: {
      ready: () => campaignSenderReady(brand),
      sendGroup: (messages, key) => sendCampaignGroup(brand, messages, key, options),
      timeoutMs: CAMPAIGN_SEND_TIMEOUT_MS,
    },
    refusedAddresses: (addresses) => generaRefusedAddresses(options.policyDb ?? (createServiceRoleClient() as SupabaseClient), addresses),
    now: options.now ?? (() => new Date()),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Release 2: the public side
// ---------------------------------------------------------------------------------------------------------

/** GENERA's public newsletter addresses. The pages are the next part's; the one-click endpoint is an API route. */
export const BOLETIN_PATHS: Readonly<PublicPaths> = Object.freeze({
  confirmPage: '/boletin/confirmar',
  preferencesPage: '/boletin/preferencias',
  oneClick: '/api/boletin/baja',
});

/**
 * Release 4: where GENERA's campaign links live, for the webhook to tell a click on the unsubscribe or
 * preferences link (`clickedLinkKind` in the kit). The same base address and paths the engine draws the links
 * with. When the base address cannot be resolved: null (every click is then an ordinary click).
 */
export function campaignLinkHost(req: NextApiRequest): { baseUrl: string; paths: PublicPaths } | null {
  try {
    return { baseUrl: getAppBaseUrl(req), paths: BOLETIN_PATHS };
  } catch {
    return null;
  }
}

/** The list the public form joins (seeded public by migration 20261124200300). */
export const BOLETIN_LIST_NAME = 'Boletín general';

/** The brand file's campaign sender in the one named form `resolveSender` accepts, or null when it cannot be. */
export function campaignSender(brand: Brand): string | null {
  const name = brand.sender.name.replace(/[<>"\r\n]/g, '').trim();
  const address = brand.sender.address.trim();
  return resolveSender(name ? `${name} <${address}>` : address);
}

/**
 * One message to a visitor: the public outbound policy (a refusal is a result, never an exception), the brand's
 * campaign sender and reply-to, the local E2E outbox (with the headers, the text and every link), then delivery.
 * Never throws. Logs nothing of the message.
 */
export async function sendToVisitor(brand: Brand, message: VisitorMessage, options: GeneraHostOptions = {}): Promise<SingleSendResult> {
  try {
    const from = campaignSender(brand);
    if (!from) return { status: 'not_configured' };
    const authorization: OutboundEmailAuthorization = PUBLIC_OUTBOUND_EMAIL;
    // The local E2E outbox mirrors only authorized mail, as `sendSingle` does.
    if (authorization.kind === 'allow') {
      captureOutboundEmail({
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        links: linksIn(message.html),
        ...(message.headers ? { headers: message.headers } : {}),
      });
    }

    const result = await deliverOutboundEmail({
      authorization,
      message: {
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(brand.replyTo ? { reply_to: brand.replyTo } : {}),
        ...(message.headers ? { headers: { ...message.headers } } : {}),
      },
      transport: options.transport,
    });
    return toSendResult(result);
  } catch {
    return { status: 'refused', reason: 'send_failed' };
  }
}

export interface PublicHostOptions extends GeneraHostOptions {
  /** Tests only: a fixed clock. */
  now?: () => Date;
}

/** The kit's public host for this request (no sign-in). Throws only when the base address cannot be resolved. */
export function buildPublicCorreosHost(req: NextApiRequest, name: string, options: PublicHostOptions = {}): PublicCorreosHost {
  const baseUrl = getAppBaseUrl(req);
  const brand = generaBrand(baseUrl);
  return {
    brand,
    baseUrl,
    paths: BOLETIN_PATHS,
    wording: boletinPublicWording(),
    limits: SIGNUP_LIMITS,
    signupListName: BOLETIN_LIST_NAME,
    sendToVisitor: (message) => sendToVisitor(brand, message, options),
    // Only the kit's fixed event texts reach the log: never an address, a name or a token.
    log: (event) => console.warn(`[boletin/${name}] ${event}`),
    now: options.now ?? (() => new Date()),
  };
}
