/**
 * GENERA's side of the Correos kit: builds the `CorreosHost` for one API request. Server only.
 *
 * - Who is asking: `checkIsAdmin` (the verified user, then the admin role), plus the forced-password rule.
 * - The base address: `getAppBaseUrl`.
 * - One single message: today's path, exactly as `sendNotificationEmail` (lib/email/notifications.ts) does
 *   it: today's sender (`resolveSender()`), the outbound policy for the recipient user first
 *   (`authorizeUserEmail`, so anyone tied to a QA school is suppressed and a failed lookup refuses), the local
 *   E2E outbox only for authorized mail, then `deliverOutboundEmail` with the brand file's reply-to when it has one.
 * - Release 2, one message to a visitor (`buildPublicCorreosHost`): the public outbound policy
 *   (`PUBLIC_OUTBOUND_EMAIL`, as the contact and pasantías forms), from the brand file's campaign sender with the
 *   brand file's reply-to, the local E2E outbox (headers, text and links too), then `deliverOutboundEmail`.
 *   `lib/email/provider.ts` is unchanged.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkIsAdmin, createServiceRoleClient, getForcedPasswordChangeVerdict } from '../api-auth';
import { authorizeUserEmail, PUBLIC_OUTBOUND_EMAIL, type OutboundEmailAuthorization } from '../email/outbound-policy';
import { captureOutboundEmail, linksIn } from '../email/outbox';
import { deliverOutboundEmail, resolveSender, type EmailTransport, type ProviderDelivery } from '../email/provider';
import { getAppBaseUrl } from '../utils/app-url';
import { SIGNUP_LIMITS } from '../correos/limits';
import type { AdminIdentity, Brand, CorreosHost, PublicCorreosHost, PublicPaths, SingleMessage, SingleSendResult, VisitorMessage } from '../correos';
import { generaBrand } from './brand';
import { boletinPublicWording } from './boletin-wording';

export interface GeneraHostOptions {
  /** Tests only: a fake transport. Without it, `deliverOutboundEmail` uses the real provider when configured. */
  transport?: EmailTransport;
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

  let authorization: OutboundEmailAuthorization;
  try {
    authorization = await authorizeUserEmail(createServiceRoleClient() as SupabaseClient, message.to.userId);
  } catch {
    authorization = { kind: 'refuse', reason: 'user_lookup_failed' };
  }

  const to = message.to.address;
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
  const baseUrl = getAppBaseUrl(req);
  const brand = generaBrand(baseUrl);
  return {
    brand,
    baseUrl,
    identify: () => identify(req, res),
    sendSingle: (message) => sendSingle(message, options, brand.replyTo),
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
