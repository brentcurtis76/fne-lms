import { Resend } from 'resend';
import type { OutboundEmailAuthorization } from './outbound-policy';

export interface OutboundEmailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  reply_to?: string;
  headers?: Record<string, string>;
  /** Files sent with the message; `content` is the file's bytes in base64. */
  attachments?: { filename: string; content: string }[];
}

/**
 * THE SENDER CONTRACT — one rule for every outbound message: the consumers that
 * omit `message.from` (meeting summary, notification, invitation/recovery and
 * expense mail) and the ones that pass their own (contact, pasantías).
 *
 * The sender value — `message.from` when given, else `EMAIL_FROM_ADDRESS` —
 * accepts exactly two forms:
 *
 *   Name <address@host.tld>   used verbatim
 *   address@host.tld          a bare address, which gets the Genera display name
 *
 * Unset or empty means `DEFAULT_SENDER`. Anything else is invalid, and so is any
 * value holding a control character (CR/LF included): it could inject headers.
 * An invalid value is never sent and never repaired — `deliverOutboundEmail`
 * answers `not_configured` with detail `invalid_sender` before the transport.
 */
const DEFAULT_SENDER = 'Genera <notificaciones@nuevaeducacion.org>';

const ADDRESS = '[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+';
const BARE_ADDRESS = new RegExp(`^${ADDRESS}$`);
const NAMED_ADDRESS = new RegExp(`^[^<>]*[^\\s<>]\\s*<${ADDRESS}>$`);
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/**
 * The sender to use, or null when the value is invalid. `explicit` is a
 * caller's own `message.from`; without one the value is `EMAIL_FROM_ADDRESS`.
 */
export function resolveSender(explicit?: string): string | null {
  const configured = explicit || process.env.EMAIL_FROM_ADDRESS;
  if (!configured) return DEFAULT_SENDER;
  if (CONTROL_CHARACTER.test(configured)) return null;
  if (BARE_ADDRESS.test(configured)) return `Genera <${configured}>`;
  if (NAMED_ADDRESS.test(configured)) return configured;
  return null;
}

export type EmailTransport = (
  message: OutboundEmailMessage,
  options?: { idempotencyKey?: string }
) => Promise<{
  data?: { id?: string } | null;
  /** `retryAfter` is the provider's raw `Retry-After` header, when it sent one; `deliverOutboundEmail` validates it. */
  error?: { message?: string; statusCode?: number | null; retryAfter?: string | null } | null;
}>;

/** The longest wait a `Retry-After` can ask for here: a day, the ambiguity window of the outbox lifecycles. */
export const MAX_RETRY_AFTER_SECONDS = 86400;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RETRY_AFTER_DATE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

/**
 * The instant an IMF-fixdate names, or undefined when its fields are not a real date and time: `Date.parse` would
 * roll 30 Feb into March or 24:00 into the next day, so every field must survive the round trip, the weekday included.
 */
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
 * Seconds to wait from a `Retry-After` value (RFC 9110 §10.2.3): delay-seconds or an IMF-fixdate HTTP-date, a past
 * date counting as 0. Anything else, a negative, fractional, non-finite or control-character value or an impossible
 * date or time included, is undefined. Longer waits are clamped to `MAX_RETRY_AFTER_SECONDS`.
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

export type ProviderDelivery =
  | { status: 'provider_accepted'; providerMessageId?: string }
  /** A definite refusal. `conflict` marks HTTP 409: the provider already holds this idempotency key. */
  | { status: 'provider_rejected'; detail?: string; conflict?: true }
  /** `retryAfterSeconds`: a keyed 429 or 5xx carried a valid `Retry-After` (see `parseRetryAfter`). */
  | { status: 'transport_error'; detail?: string; retryAfterSeconds?: number }
  | { status: 'not_configured'; detail?: string }
  | { status: 'suppressed_qa' }
  | { status: 'refused'; detail?: string };

function resendTransport(apiKey: string): EmailTransport {
  const resend = new Resend(apiKey);
  return async (message, options) => {
    if (!options?.idempotencyKey) return resend.emails.send(message);

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': options.idempotencyKey,
      },
      body: JSON.stringify(message),
    });
    const body = (await response.json().catch(() => null)) as {
      id?: string;
      message?: string;
    } | null;
    if (!response.ok) {
      if (response.status === 429 || response.status >= 500) {
        // Ambiguous: the provider text is not kept, only the status and its Retry-After.
        return {
          data: null,
          error: { message: 'transient provider failure', statusCode: response.status, retryAfter: response.headers.get('retry-after') },
        };
      }
      return {
        data: null,
        error: { message: body?.message ?? 'provider rejected request', statusCode: response.status },
      };
    }
    return { data: { id: body?.id }, error: null };
  };
}

/** Resend's batch address: one call carries at most 100 messages. */
export const RESEND_BATCH_URL = 'https://api.resend.com/emails/batch';

/** The raw answer of one batch call: Resend answered (any status), or it did not (transport error, timeout). */
export type ResendBatchAnswer =
  | { kind: 'answered'; status: number; retryAfter: string | null; body: unknown }
  | { kind: 'no_answer' };

/**
 * Correos release 3: ONE Resend batch call under ONE idempotency key, sent the way `resendTransport` sends one
 * keyed email (a raw `fetch`: the installed SDK's batch call has no idempotency option). It lives here because
 * this is the only module allowed to call the provider. It decides nothing: who may be mailed is decided per
 * address by the caller before it (the Correos engine with GENERA's outbound rule, `lib/correos-host/host.ts`),
 * the sender is the caller's, and the caller maps the answer. Never throws.
 */
export async function postResendBatch(params: {
  apiKey: string;
  messages: OutboundEmailMessage[];
  idempotencyKey: string;
  timeoutMs: number;
  /** Tests only: a recording fake in place of the network. */
  fetchImpl?: typeof fetch;
}): Promise<ResendBatchAnswer> {
  const doFetch = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const response = await doFetch(RESEND_BATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': params.idempotencyKey,
      },
      body: JSON.stringify(params.messages),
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

/** False when `deliverOutboundEmail` would answer `not_configured` for the canonical sender. */
export function isDeliveryConfigured(transport?: EmailTransport): boolean {
  return resolveSender() !== null && Boolean(transport || process.env.RESEND_API_KEY);
}

/** The only module allowed to call the real outbound email provider. */
export async function deliverOutboundEmail(params: {
  authorization: OutboundEmailAuthorization;
  /** Omit `from` to send as the canonical sender; a given one obeys the same rule (see `resolveSender`). */
  message: Omit<OutboundEmailMessage, 'from'> & { from?: string };
  idempotencyKey?: string;
  transport?: EmailTransport;
  /**
   * Opt-in. An error value is then `provider_rejected` only when it carries a 4xx status other than 429: the provider
   * answered and refused. Anything else is `transport_error`, including a value with no status at all, which is what
   * the Resend SDK resolves (it never throws) when the request itself failed. Without it the mapping below is unchanged.
   */
  definiteRefusalOnly?: true;
}): Promise<ProviderDelivery> {
  if (params.authorization.kind === 'suppressed_qa') return { status: 'suppressed_qa' };
  if (params.authorization.kind === 'refuse') {
    return { status: 'refused', detail: params.authorization.reason };
  }

  const from = resolveSender(params.message.from);
  if (!from) return { status: 'not_configured', detail: 'invalid_sender' };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey && !params.transport) return { status: 'not_configured' };

  try {
    const transport = params.transport ?? resendTransport(apiKey as string);
    const { data, error } = await transport({ ...params.message, from }, {
      idempotencyKey: params.idempotencyKey,
    });
    if (error) {
      // Only a keyed or opted-in send reads the status: an unkeyed one keeps the plain refusal it always had.
      const status = params.idempotencyKey || params.definiteRefusalOnly ? error.statusCode : undefined;
      const definiteRefusal =
        typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 500 && status !== 429;
      // 429 and 5xx leave it open whether the message was taken, like a call that threw.
      if (
        status === 429 ||
        (typeof status === 'number' && status >= 500) ||
        (params.definiteRefusalOnly && !definiteRefusal)
      ) {
        const retryAfterSeconds = parseRetryAfter(error.retryAfter);
        return {
          status: 'transport_error',
          detail: error.message,
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        };
      }
      return {
        status: 'provider_rejected',
        detail: error.message,
        ...(params.idempotencyKey && status === 409 ? { conflict: true as const } : {}),
      };
    }
    return {
      status: 'provider_accepted',
      ...(typeof data?.id === 'string' ? { providerMessageId: data.id } : {}),
    };
  } catch (error) {
    return {
      status: 'transport_error',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
