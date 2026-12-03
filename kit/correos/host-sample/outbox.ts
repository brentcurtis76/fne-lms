/**
 * The test-only mail outbox of the sample host. Server only.
 *
 * When it is active, every message the host would send (a confirmation, a test send, a campaign group) is
 * appended as one JSON line to a file INSTEAD of being sent: the mail service is never called. Browser tests read
 * the file to open the links that were actually written.
 *
 * IT IS ACTIVE ONLY WHEN BOTH HOLD:
 *   1. `E2E_MAIL_OUTBOX` names a file (nothing in the kit sets it; only a test run does), and
 *   2. the app does not run in production: `NODE_ENV` is not `production`, `VERCEL_ENV` is not `production`, and
 *      `VERCEL` is not `1` (any hosted deployment on that platform refuses it, preview included).
 * So a test run must use the development server (`next dev`): a production build started with `next start`
 * runs with `NODE_ENV=production` and refuses the outbox.
 *
 * WHEN IT IS ASKED FOR BUT REFUSED, NOTHING IS SENT (fail closed). `E2E_MAIL_OUTBOX` set in production means a
 * test setting leaked into a real deployment, or a test run is pointed at production flags; neither may fall
 * through to the real mail service. `mailDelivery()` then answers `refused`, the host answers «not configured» for
 * every message (the engine claims no campaign group), and one line is logged per attempt.
 */
import { appendFileSync } from 'node:fs';

export interface CapturedMessage {
  to: string;
  subject: string;
  html: string;
  headers?: Record<string, string>;
  text?: string;
  /** Every link address of the HTML, in order (see `linksIn`). */
  links?: string[];
  /** The provider tags of a campaign message (no address in them). */
  tags?: { name: string; value: string }[];
  /** The idempotency key the message was sent under (a campaign group's key). */
  idempotencyKey?: string;
}

/** Whether this process runs in production by any of the three signals. */
function runsInProduction(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production' || process.env.VERCEL === '1';
}

/**
 * How the host may deliver mail right now. Evaluated on every call, never cached.
 *   outbox    the outbox is asked for and allowed: write to `path`, never the network;
 *   refused   the outbox is asked for but this process runs in production: send NOTHING;
 *   provider  the outbox is not asked for: the mail service, if a key is set.
 */
export type MailDelivery = { kind: 'outbox'; path: string } | { kind: 'refused' } | { kind: 'provider' };

export function mailDelivery(): MailDelivery {
  const path = process.env.E2E_MAIL_OUTBOX;
  if (!path) return { kind: 'provider' };
  if (runsInProduction()) {
    console.error('[correos-outbox] E2E_MAIL_OUTBOX is set in production; refused, and no mail is sent at all');
    return { kind: 'refused' };
  }
  return { kind: 'outbox', path };
}

/** The outbox file when capture is active, else null (refused or not asked for). */
export function outboxPath(): string | null {
  const delivery = mailDelivery();
  return delivery.kind === 'outbox' ? delivery.path : null;
}

/**
 * The `href` of every link in an HTML message, in order, with the HTML escapes of an attribute undone (`&amp;`
 * becomes `&`), so a test can open the address exactly as a reader's click would.
 */
export function linksIn(html: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)) {
    found.push(
      match[1]
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
    );
  }
  return found;
}

/**
 * Appends one message to the outbox. True when it was written; false when the outbox is not active or the write
 * failed (the caller then treats the message as not sent). Never throws.
 */
export function captureOutboundEmail(message: CapturedMessage): boolean {
  const path = outboxPath();
  if (!path) return false;
  try {
    appendFileSync(
      path,
      `${JSON.stringify({
        to: message.to,
        subject: message.subject,
        html: message.html,
        ...(message.headers ? { headers: { ...message.headers } } : {}),
        ...(typeof message.text === 'string' ? { text: message.text } : {}),
        ...(message.links ? { links: [...message.links] } : {}),
        ...(message.tags ? { tags: message.tags.map((tag) => ({ name: tag.name, value: tag.value })) } : {}),
        ...(typeof message.idempotencyKey === 'string' ? { idempotencyKey: message.idempotencyKey } : {}),
      })}\n`,
      'utf8'
    );
    return true;
  } catch {
    console.error('[correos-outbox] could not append to the outbox');
    return false;
  }
}
