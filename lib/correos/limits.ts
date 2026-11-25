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
