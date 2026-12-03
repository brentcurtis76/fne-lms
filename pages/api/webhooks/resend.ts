/**
 * Resend delivery evidence for password-recovery messages, and bounces of
 * notification emails (N3-06).
 *
 * Provider API acceptance is not delivery. Only a signature-verified
 * `email.delivered` or `email.bounced` webhook may advance the durable outbox
 * and write the corresponding audit outcome. The raw body is verified before
 * parsing, and no recipient, subject, or message body is logged or persisted.
 *
 * A verified bounce also goes to the notification outbox, which suppresses the
 * address it recorded for the row that carries the provider id. Only the id
 * leaves this route: the event's own recipient is never read, so an id no row
 * carries suppresses nothing, and a delivered event never lifts a suppression.
 *
 * Correos release 3, campaign mail: after the signature check, an event is
 * campaign mail when it carries the campaign tag (`data.tags`, an object or a
 * list of name and value), or, without the tag, when a campaign send row holds
 * its Resend id. Campaign mail goes ONLY to `email_campaign_webhook_event` (the
 * svix id, the bare type, the Resend id, the event's time, a detail without any
 * address, for a bounce whether it is permanent): applied, kept and repeat
 * answer 200, an error 500 so that Resend tries again. Everything else goes
 * down the branches above exactly as before.
 *
 * Correos release 4: a click on the campaign's own unsubscribe or preferences
 * link (Resend's `data.click.link`, compared by origin and path with the
 * addresses the engine draws) reaches the database as `{ link: 'unsubscribe' }`
 * or `{ link: 'preferences' }` only; the address itself is never passed on.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Webhook } from 'svix';
import { createServiceRoleClient } from '../../../lib/correos-host/server';
import { campaignEventType, hasCampaignTag, recordCampaignEvent, resendEmailId, type ResendWebhookEvent } from '../../../lib/correos/webhook';
import { campaignLinkHost } from '../../../lib/correos-host/host';

export const config = { api: { bodyParser: false } };
export const MAX_RESEND_WEBHOOK_BYTES = 256 * 1024;

const TOO_LARGE = Symbol('too_large');

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function readRawBody(
  req: NextApiRequest,
  limit: number
): Promise<Buffer | typeof TOO_LARGE> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;

    const cleanup = () => {
      req.off?.('data', onData);
      req.off?.('end', onEnd);
      req.off?.('error', onError);
    };
    const onData = (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
      size += buffer.length;
      if (size > limit) {
        settled = true;
        cleanup();
        req.pause?.();
        resolve(TOO_LARGE);
        return;
      }
      chunks.push(buffer);
    };
    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks));
    };
    const onError = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

/** Flush the 413 before tearing down an upload whose request body is unfinished. */
function discardRequestAfterResponse(req: NextApiRequest, res: NextApiResponse): void {
  let discarded = false;
  const discard = () => {
    if (discarded) return;
    discarded = true;
    req.destroy?.();
  };

  if (typeof res.on !== 'function') {
    discard();
    return;
  }
  res.on('finish', discard);
  res.on('close', discard);
}

interface ResendEvent {
  type?: unknown;
  created_at?: unknown;
  data?: { email_id?: unknown; tags?: unknown; bounce?: { type?: unknown; subType?: unknown } | null };
}

/**
 * Whether a verified event is campaign mail: the campaign tag, or (without it) a campaign send row that holds
 * its Resend id. A lookup that cannot answer, whether it answers an error or throws, is 'failed' (500, Resend
 * tries again): an event that may be campaign mail is never acknowledged down the older branches unread.
 */
async function isCampaignMail(admin: SupabaseClient, event: ResendEvent): Promise<boolean | 'failed'> {
  if (hasCampaignTag(event?.data?.tags)) return true;
  const emailId = resendEmailId(event as ResendWebhookEvent);
  if (!campaignEventType(event?.type) || !emailId) return false;
  let lookup: { data: unknown; error: unknown };
  try {
    lookup = await admin.from('email_campaign_sends').select('id').eq('resend_email_id', emailId).limit(1);
  } catch {
    console.error('[resend-webhook] campaign lookup threw');
    return 'failed';
  }
  if (lookup.error) return 'failed';
  return Array.isArray(lookup.data) && lookup.data.length > 0;
}

type DurableVerdict = 'recorded' | 'pending' | 'ignored' | 'failed';

/** The verdict of one durable write. `applied` is the answer of its function that means a row changed. */
async function durable(
  store: 'recovery' | 'notification',
  write: PromiseLike<{ data: unknown; error: unknown }>,
  applied: string
): Promise<DurableVerdict> {
  try {
    const { data, error } = await write;
    if (error) {
      console.error('[resend-webhook] durable write failed', {
        store,
        code: (error as { code?: string }).code ?? null,
      });
      return 'failed';
    }
    if (data === applied) return 'recorded';
    if (data === 'pending') return 'pending';
    return 'ignored';
  } catch {
    console.error('[resend-webhook] durable write threw', { store });
    return 'failed';
  }
}

/**
 * Persist one signature-verified event durably, whatever the ordering.
 *
 *   'recorded' — a matched outbox row changed state (audit row written in SQL),
 *                or a notification address was suppressed
 *   'pending'  — no outbox row carries this provider id YET; the evidence is
 *                stored and reconciled transactionally when acceptance commits
 *   'ignored'  — not a delivery/bounce event, or precedence refused the
 *                transition (idempotent duplicate; delivered after bounce)
 *   'failed'   — the DATABASE could not take the evidence. The route answers
 *                500 so the provider retries: a webhook we could not persist
 *                must never be acknowledged.
 *
 * A bounce is offered to both outboxes, recovery first: the id says nothing
 * about which one sent the message, and each ignores an id it does not hold.
 * Both writes are idempotent, so a retry after one of them failed is safe.
 */
export async function applyVerifiedResendEvent(
  admin: Pick<SupabaseClient, 'rpc'>,
  event: ResendEvent
): Promise<DurableVerdict> {
  const outcome =
    event.type === 'email.delivered'
      ? 'delivered'
      : event.type === 'email.bounced'
        ? 'bounced'
        : null;
  const emailId = event.data?.email_id;
  if (!outcome || typeof emailId !== 'string' || emailId.length === 0) return 'ignored';

  const verdicts = [
    await durable(
      'recovery',
      admin.rpc('record_password_recovery_delivery', { p_provider_message_id: emailId, p_outcome: outcome }),
      'applied'
    ),
  ];
  if (outcome === 'bounced') {
    verdicts.push(
      await durable(
        'notification',
        admin.rpc('record_notification_email_bounce', { p_provider_message_id: emailId }),
        'suppressed'
      )
    );
  }

  for (const verdict of ['failed', 'recorded', 'pending'] as const) {
    if (verdicts.includes(verdict)) return verdict;
  }
  return 'ignored';
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return res.status(404).json({ error: 'No encontrado' });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const rawBody = await readRawBody(req, MAX_RESEND_WEBHOOK_BYTES);
    if (rawBody === TOO_LARGE) {
      res.setHeader('Connection', 'close');
      discardRequestAfterResponse(req, res);
      return res.status(413).json({ error: 'Solicitud demasiado grande' });
    }

    let event: ResendEvent;
    try {
      event = new Webhook(secret).verify(rawBody, {
        'svix-id': header(req.headers['svix-id']) ?? '',
        'svix-timestamp': header(req.headers['svix-timestamp']) ?? '',
        'svix-signature': header(req.headers['svix-signature']) ?? '',
      }) as ResendEvent;
    } catch {
      console.warn('[resend-webhook] signature rejected');
      return res.status(401).json({ error: 'No autorizado' });
    }

    const admin = createServiceRoleClient();
    const campaign = await isCampaignMail(admin, event);
    if (campaign === 'failed') return res.status(500).json({ error: 'Error interno del servidor' });
    if (campaign) {
      // A click on the campaign's own unsubscribe or preferences link is passed as that kind only (release 4).
      const verdict = await recordCampaignEvent(admin, header(req.headers['svix-id']) ?? '', event as ResendWebhookEvent, new Date(), campaignLinkHost(req));
      if (verdict === 'failed') {
        console.error('[resend-webhook] campaign event not recorded');
        return res.status(500).json({ error: 'Error interno del servidor' });
      }
      return res.status(200).json({ ok: true });
    }

    const result = await applyVerifiedResendEvent(admin, event);
    if (result === 'failed') return res.status(500).json({ error: 'Error interno del servidor' });
    return res.status(200).json({ ok: true });
  } catch {
    console.error('[resend-webhook] request failed');
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
