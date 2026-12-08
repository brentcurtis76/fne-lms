/**
 * The public form's numbers, in one place. The host passes them in (`PublicCorreosHost.limits`).
 *
 * - One address gets a new confirmation email at most once every 8 hours, whoever asks: at most 3 in 24 hours.
 *   Counted from the membership's `confirmation_sent_at` (durable, so it holds across server instances).
 *   The claim is one conditional write (compare-and-set): only the request whose write stored the stamp sends.
 * - Everybody together: from 60 confirmation emails claimed by the public form in the last hour, or 300 in the last
 *   24 hours, on (new signups, resends and returns alike), the form stores and sends nothing and answers "too many
 *   attempts". Counted in the database from `confirmation_sent_at` (durable).
 * - A confirmation link is valid 30 days from its `confirmation_sent_at`.
 *
 * The per-origin limit (requests from one network address) is the host's own best-effort limiter, not here.
 *
 * Release 8: the size of a drawn email against Gmail's clipping (`measureEmailHtml`, at the end).
 */
import type { SignupLimits } from './types';

export const SIGNUP_LIMITS: Readonly<SignupLimits> = Object.freeze({
  hoursBetweenConfirmations: 8,
  signupsPerHour: 60,
  signupsPerDay: 300,
  confirmationValidDays: 30,
});

const HOUR_MS = 60 * 60 * 1000;

export function hoursBefore(now: Date, hours: number): string {
  return new Date(now.getTime() - hours * HOUR_MS).toISOString();
}

/** Whether a confirmation sent at `sentAt` is still valid at `now`. A missing or unreadable time is not. */
export function confirmationStillValid(sentAt: unknown, now: Date, limits: SignupLimits): boolean {
  if (typeof sentAt !== 'string') return false;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent)) return false;
  return now.getTime() - sent <= limits.confirmationValidDays * 24 * HOUR_MS && sent <= now.getTime() + 5 * 60 * 1000;
}

// ---------------------------------------------------------------------------------------------------------
// The size of a drawn email (release 8): Gmail clips long emails
// ---------------------------------------------------------------------------------------------------------

/**
 * The warning line of the size limit: Gmail hides the end of an email whose HTML is too long behind a link
 * («Ver todo el mensaje»), and the unsubscribe and preferences links sit at that end. Nothing is refused for it.
 */
export const GMAIL_CLIP_BYTES = 90 * 1024; // 92,160 bytes

/*
 * Why 90 KB: Gmail clips at about 102 KB of HTML (102,400 bytes is the number usually measured; Google does not
 * publish it, and it may count the message as it arrives, after the transfer encoding and the provider's own
 * additions). 90 KB is the line the plan names (section 2.4). On top of the allowance below it keeps about 10 KB
 * of margin for what cannot be measured here: the quoted-printable encoding of long lines, and the provider.
 */

/**
 * What is added to the drawn HTML per recipient at send time, worked out from the code and the provider:
 *
 * - The kit's own per-recipient links (`campaign-message.ts`, `campaignLinks`): the unsubscribe and preferences
 *   links carry the person's token and the send id. Both are uuids, written lowercase (36 characters each), and the
 *   preview draws the same links with two placeholder uuids of the same length (`PREVIEW_TOKEN`,
 *   `PREVIEW_SEND_ID`), so the preview's HTML already holds these links at their full sent length: 0 bytes.
 *   `engine.ts` adds nothing else to the body (`campaignMessage` returns the drawn HTML unchanged; the headers are
 *   not part of the HTML).
 * - The provider's open tracking (switched on for campaigns, see the release 3 review request) adds one hidden
 *   1×1 image with a tracking address: about 200 bytes (an estimate from the form of such addresses: a tracking
 *   domain, a message id and a signature; it could not be measured on a real send here). `SEND_ALLOWANCE_BYTES`
 *   rounds that up to 512, with margin for a longer tracking domain.
 * - The provider's click tracking rewrites every http(s) link into a redirect address that holds the original
 *   address (percent-encoded: each `/`, `:`, `?`, `&` and `=` grows from 1 to 3 characters), a message id of
 *   about 60 characters and a signature of about 45, and a number: a tracking prefix of 30 to 40 characters + `/1/` +
 *   60 + `/` + 45 + `=388` + about 15 for the percent-encoding is about 160 to 170 more bytes per link in its
 *   longest realistic form (the same estimate). `SEND_ALLOWANCE_PER_LINK_BYTES` rounds that up to 200 per link. The two footer links are links too, so they count.
 */
export const SEND_ALLOWANCE_BYTES = 512;

/** What the editor and the summary before sending show when `tooLarge` (scenario E7). */
export const GMAIL_CLIP_MESSAGES = Object.freeze({
  title: 'Gmail mostrará este correo cortado',
  help: 'Gmail esconde el final de los correos largos detrás de un enlace; acorta el texto o quita algunos bloques.',
});
export const SEND_ALLOWANCE_PER_LINK_BYTES = 200;

export interface EmailSize {
  /** The HTML's size in UTF-8 bytes plus the send-time allowance. */
  bytes: number;
  /** Whether that passes `GMAIL_CLIP_BYTES` (Gmail will show the email cut). A warning, never a refusal. */
  tooLarge: boolean;
}

/** The size of a text in UTF-8 bytes (not characters: «ñ» is 2 bytes, an emoji 4). */
export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** The http(s) links of a drawn email (each one is rewritten by click tracking at send time). */
export function trackedLinkCount(html: string): number {
  return (html.match(/\shref\s*=\s*["']?https?:/gi) ?? []).length;
}

/** E7: the size of a drawn email's HTML as it will reach a person, and whether Gmail will clip it. */
export function measureEmailHtml(html: string): EmailSize {
  const bytes = utf8Bytes(html) + SEND_ALLOWANCE_BYTES + trackedLinkCount(html) * SEND_ALLOWANCE_PER_LINK_BYTES;
  return { bytes, tooLarge: bytes > GMAIL_CLIP_BYTES };
}
