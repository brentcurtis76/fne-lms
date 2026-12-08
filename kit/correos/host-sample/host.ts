/**
 * The sample host's side of the Correos kit: builds the `CorreosHost` for one API request. Server only.
 *
 * - Who is asking (`identify`): the verified signed-in Supabase user, then `public.correos_is_admin(uid)`
 *   (`auth.ts`). Anything else, a failed lookup included, is refused.
 * - The site's base address: `CORREOS_SITE_URL` (an `http:` or `https:` address; the path, if any, is dropped).
 *   Unset or invalid: the request fails. The request's `Host` header is never used: a visitor controls it, and the
 *   links in every email are drawn from this address.
 * - Mail goes through Resend's HTTP API with `RESEND_API_KEY`, from the brand file's sender with its reply-to:
 *   * one message (the admin's test send, a visitor's confirmation): one call to `/emails`;
 *   * one campaign group (`sendCampaignGroup`): ONE call to Resend's batch address with `Idempotency-Key` = the
 *     group's key; how each answer maps to accepted / conflict / try later / refused is written above the function.
 *   With the test outbox active (`outbox.ts`), every message is written to the outbox file instead and the mail
 *   service is never called. With the outbox asked for but refused (production flags): not configured, and the
 *   mail service is never called either (fail closed). Without a key and without the outbox: not configured.
 * - The admin's test email (`sendSingle`): to the admin's own account address, or (release 10) to ONE address the
 *   admin typed, authorised by the sample's own neutral rule for that case (`typed-test.ts`: exactly one plain
 *   address as a string, and not refused by `refusedAddresses`; a failure refuses). Any other destination kind is
 *   refused, never sent to the admin instead. The kit itself checks the address first, leaves out blocked and
 *   unsubscribed addresses and holds the ceiling of 20 tests per admin per hour; the sample keeps no security record
 *   of its own (`recordTestSend` is left out).
 * - May these addresses be mailed (`refusedAddresses`): the sample host has no rule of its own and answers that
 *   every address may be mailed (the kit itself still leaves out blocked, erased and unsubscribed people). Put
 *   your app's own rule there if it has one (a fail-closed one: a failed lookup refuses).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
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
import { isCorreosAdmin, signedInUser } from './auth';
import { sampleBrand } from './brand';
import { siteBaseUrl } from './page-brand';
import { boletinPublicWording } from './boletin-wording';
import { captureOutboundEmail, linksIn, mailDelivery } from './outbox';
import { singleDestination } from './typed-test';

export interface SampleHostOptions {
  /** Tests only: the `fetch` every mail call uses (a recording fake; never the network in a test). */
  fetchImpl?: typeof fetch;
  /** Tests only: a fixed clock. */
  now?: () => Date;
}

// ---------------------------------------------------------------------------------------------------------
// The site's address and who is asking
// ---------------------------------------------------------------------------------------------------------

// The site's base address (`siteBaseUrl`, from `CORREOS_SITE_URL`) lives in `page-brand.ts` since release 8's fix
// round 1, so the editor pages can read the brand without importing this file; it is re-exported here unchanged.
export { siteBaseUrl };

/** Who is asking: an admin (with id and address) or a refusal. Every Correos admin route calls this first. */
export async function identify(req: NextApiRequest, res: NextApiResponse): Promise<AdminIdentity> {
  const user = await signedInUser({ req, res });
  if (!user) return { kind: 'refused', reason: 'not_signed_in' };
  if (!(await isCorreosAdmin(user.id))) return { kind: 'refused', reason: 'not_admin' };
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  return { kind: 'admin', adminId: user.id, email };
}

// ---------------------------------------------------------------------------------------------------------
// The sender and one single message
// ---------------------------------------------------------------------------------------------------------

const ADDRESS = '[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+';
const BARE_ADDRESS = new RegExp(`^${ADDRESS}$`);
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/** The brand file's sender as `Name <address>` (or the bare address), or null when it is not a valid address. */
export function campaignSender(brand: Brand): string | null {
  const name = brand.sender.name.replace(/[<>"\r\n]/g, '').trim();
  const address = brand.sender.address.trim();
  if (CONTROL_CHARACTER.test(name) || CONTROL_CHARACTER.test(address) || !BARE_ADDRESS.test(address)) return null;
  return name ? `${name} <${address}>` : address;
}

/** Resend's address for one message. */
export const RESEND_EMAIL_URL = 'https://api.resend.com/emails';
/** Resend's batch address (one call per group of at most 100 messages). */
export const RESEND_BATCH_URL = 'https://api.resend.com/emails/batch';

/** The longest one call to the mail service may take before it counts as "try later" (the timer route's limit is 60 s). */
export const CAMPAIGN_SEND_TIMEOUT_MS = 15_000;

type Answer = { kind: 'answered'; status: number; retryAfter: string | null; body: unknown } | { kind: 'no_answer' };

/** One POST to Resend. Never throws: a transport error or the timeout is `no_answer`. */
async function postResend(
  url: string,
  apiKey: string,
  payload: unknown,
  idempotencyKey: string | undefined,
  fetchImpl: typeof fetch | undefined
): Promise<Answer> {
  const doFetch = fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CAMPAIGN_SEND_TIMEOUT_MS);
  try {
    const response = await doFetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    return { kind: 'answered', status: response.status, retryAfter: response.headers.get('retry-after'), body };
  } catch {
    return { kind: 'no_answer' };
  } finally {
    clearTimeout(timer);
  }
}

/** The longest wait a `Retry-After` may ask for here: a day. */
export const MAX_RETRY_AFTER_SECONDS = 86400;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RETRY_AFTER_DATE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

/** The instant an IMF-fixdate names, or undefined when its fields are not a real date and time. */
function retryAfterDate(value: string): number | undefined {
  const match = RETRY_AFTER_DATE.exec(value);
  if (!match) return undefined;
  const [, weekday, day, month, year, hour, minute, second] = match;
  const fields = [Number(year), MONTHS.indexOf(month), Number(day), Number(hour), Number(minute), Number(second)];
  const date = new Date(Date.UTC(fields[0], fields[1], fields[2], fields[3], fields[4], fields[5]));
  const actual = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()];
  if (WEEKDAYS[date.getUTCDay()] !== weekday || actual.some((field, i) => field !== fields[i])) return undefined;
  return date.getTime();
}

/**
 * Seconds to wait from a `Retry-After` value: delay-seconds or an IMF-fixdate (a past date counts as 0). Anything
 * else is undefined. Longer waits are clamped to `MAX_RETRY_AFTER_SECONDS`.
 */
export function parseRetryAfter(value: unknown, now = Date.now()): number | undefined {
  if (typeof value !== 'string') return undefined;
  let seconds: number;
  if (/^\d+$/.test(value)) seconds = Number(value);
  else {
    const at = retryAfterDate(value);
    if (at === undefined) return undefined;
    seconds = Math.max(0, Math.ceil((at - now) / 1000));
  }
  return Number.isFinite(seconds) ? Math.min(seconds, MAX_RETRY_AFTER_SECONDS) : undefined;
}

interface OneMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

/**
 * One message to one address, from the brand's sender with its reply-to. The outbox when active (never the
 * network), else one call to Resend. 2xx is sent; a 4xx other than 429 is a definite refusal; 429, 5xx, a
 * transport error or the timeout leave it open and are reported as `transport_error`. Never throws.
 */
async function sendOne(brand: Brand, message: OneMessage, options: SampleHostOptions): Promise<SingleSendResult> {
  try {
    const from = campaignSender(brand);
    if (!from) return { status: 'not_configured' };

    const delivery = mailDelivery();
    // The outbox asked for in production: nothing goes out, the mail service is never called.
    if (delivery.kind === 'refused') return { status: 'not_configured' };
    if (delivery.kind === 'outbox') {
      const written = captureOutboundEmail({
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        links: linksIn(message.html),
        ...(message.headers ? { headers: { ...message.headers } } : {}),
      });
      return written ? { status: 'sent' } : { status: 'refused', reason: 'outbox_failed' };
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return { status: 'not_configured' };

    const answer = await postResend(
      RESEND_EMAIL_URL,
      apiKey,
      {
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(brand.replyTo ? { reply_to: brand.replyTo } : {}),
        ...(message.headers ? { headers: { ...message.headers } } : {}),
      },
      undefined,
      options.fetchImpl
    );
    if (answer.kind === 'no_answer') return { status: 'refused', reason: 'transport_error' };
    if (answer.status >= 200 && answer.status < 300) return { status: 'sent' };
    if (answer.status === 429 || answer.status >= 500) return { status: 'refused', reason: 'transport_error' };
    return { status: 'refused', reason: 'provider_rejected' };
  } catch {
    return { status: 'refused', reason: 'send_failed' };
  }
}

/**
 * The admin's test send, under the brand: to the signed-in admin's own address, or to one typed address the sample's
 * own rule allows (`typed-test.ts`). Any other destination is refused. Never throws.
 */
export async function sendSingle(brand: Brand, message: SingleMessage, options: SampleHostOptions = {}): Promise<SingleSendResult> {
  const destination = await singleDestination(message, noRefusedAddresses);
  // Told apart by `in`, not by `ok`: the installer's tsconfig (INSTALL.md 2.4, `strict: false`) does not narrow a
  // union on a boolean field.
  if ('reason' in destination) return { status: 'refused', reason: destination.reason };
  return sendOne(brand, { to: destination.address, subject: message.subject, html: message.html, text: message.text }, options);
}

/** One message to a visitor (the confirmation email), with its headers when given. Never throws. */
export async function sendToVisitor(brand: Brand, message: VisitorMessage, options: SampleHostOptions = {}): Promise<SingleSendResult> {
  return sendOne(brand, message, options);
}

// ---------------------------------------------------------------------------------------------------------
// Campaign mail
// ---------------------------------------------------------------------------------------------------------

/** Whether `sendCampaignGroup` can send at all: a valid sender, and the outbox or a Resend key (never a refused outbox). */
export function campaignSenderReady(brand: Brand): boolean {
  if (!campaignSender(brand)) return false;
  const delivery = mailDelivery();
  if (delivery.kind === 'refused') return false;
  return delivery.kind === 'outbox' || Boolean(process.env.RESEND_API_KEY);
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
  options: SampleHostOptions = {}
): Promise<CampaignGroupResult> {
  try {
    const from = campaignSender(brand);
    if (!from) return { status: 'not_configured' };
    if (messages.length === 0) return { status: 'accepted', ids: [] };

    const delivery = mailDelivery();
    // The outbox asked for in production: nothing goes out, the mail service is never called.
    if (delivery.kind === 'refused') return { status: 'not_configured' };
    if (delivery.kind === 'outbox') {
      // The test outbox: every message recorded, invented ids, never the network.
      for (const message of messages) {
        const written = captureOutboundEmail({
          to: message.to,
          subject: message.subject,
          html: message.html,
          text: message.text,
          links: linksIn(message.html),
          headers: { ...message.headers },
          tags: message.tags,
          idempotencyKey,
        });
        // Nothing went out, and the file could not take it: try again later under the same key.
        if (!written) return { status: 'try_later' };
      }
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

    const answer = await postResend(RESEND_BATCH_URL, apiKey, payload, idempotencyKey, options.fetchImpl);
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

/** The sample host's outbound rule: it has none, so no address is refused. */
export async function noRefusedAddresses(addresses: string[]): Promise<string[]> {
  void addresses;
  return [];
}

/** The campaign side of the host: brand, links, the group sender, the outbound rule, the clock. The timer uses it alone. */
export function buildCampaignHost(req: NextApiRequest, options: SampleHostOptions = {}): CampaignHost {
  void req;
  const baseUrl = siteBaseUrl();
  const brand = sampleBrand(baseUrl);
  return {
    brand,
    baseUrl,
    paths: BOLETIN_PATHS,
    campaignSender: {
      ready: () => campaignSenderReady(brand),
      sendGroup: (messages, key) => sendCampaignGroup(brand, messages, key, options),
      timeoutMs: CAMPAIGN_SEND_TIMEOUT_MS,
    },
    refusedAddresses: noRefusedAddresses,
    now: options.now ?? (() => new Date()),
  };
}

/** The `CorreosHost` for this request. Throws only when the base address cannot be resolved. */
export function buildCorreosHost(req: NextApiRequest, res: NextApiResponse, options: SampleHostOptions = {}): CorreosHost {
  const campaign = buildCampaignHost(req, options);
  return {
    ...campaign,
    identify: () => identify(req, res),
    sendSingle: (message) => sendSingle(campaign.brand, message, options),
    // Release 10: sendSingle holds the sample's own rule for a typed test address (sampleTypedTestRule).
    typedTestAddresses: true,
  };
}

// ---------------------------------------------------------------------------------------------------------
// The public side
// ---------------------------------------------------------------------------------------------------------

/** The public newsletter addresses: two pages and the one-click endpoint (all copied with the kit). */
export const BOLETIN_PATHS: Readonly<PublicPaths> = Object.freeze({
  confirmPage: '/boletin/confirmar',
  preferencesPage: '/boletin/preferencias',
  oneClick: '/api/boletin/baja',
});

/**
 * Where the campaign links live, for the webhook to tell a click on the unsubscribe or preferences link. Null when
 * the base address cannot be resolved (every click is then an ordinary click).
 */
export function campaignLinkHost(req: NextApiRequest): { baseUrl: string; paths: PublicPaths } | null {
  void req;
  try {
    return { baseUrl: siteBaseUrl(), paths: BOLETIN_PATHS };
  } catch {
    return null;
  }
}

/** The list the public form joins (seeded public by the kit's migration 0006). */
export const BOLETIN_LIST_NAME = 'Boletín general';

export type PublicHostOptions = SampleHostOptions;

/** The kit's public host for this request (no sign-in). Throws only when the base address cannot be resolved. */
export function buildPublicCorreosHost(req: NextApiRequest, name: string, options: PublicHostOptions = {}): PublicCorreosHost {
  void req;
  const baseUrl = siteBaseUrl();
  const brand = sampleBrand(baseUrl);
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
