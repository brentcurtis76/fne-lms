/**
 * Resend's webhook for campaign mail: delivered, bounced, opened, clicked, complained and the rest of the
 * campaign events, written to `email_campaign_webhook_event` by the kit (`recordCampaignEvent`).
 *
 * Settings: `RESEND_WEBHOOK_SECRET` (the signing secret Resend shows for this endpoint). Unset: 404, nothing read.
 *
 *   - POST only (else 405). The raw body, at most 256 KiB (else 413), is verified with Resend's signature (svix)
 *     BEFORE it is parsed: an unsigned or wrongly signed call gets 401 and nothing is read.
 *   - A verified event is campaign mail when it carries the kit's campaign tag, or, without the tag, when a campaign
 *     send row holds its Resend id. A lookup that cannot answer is 500 (Resend tries again).
 *   - Campaign mail goes to the kit: applied, kept and repeat answer 200; a failure 500 so that Resend tries again.
 *     A click on the campaign's own unsubscribe or preferences link reaches the database as that kind only; the
 *     address itself is never passed on.
 *   - Any other verified event (mail your app sends by other means) is acknowledged with 200 and nothing else. If
 *     your app already has a Resend webhook, merge the campaign branch into it instead of adding this file.
 *
 * Nothing of the event (no address, no subject) is logged.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Webhook } from 'svix';
import { createServiceRoleClient } from '../../../lib/correos-host/server';
import { campaignEventType, hasCampaignTag, recordCampaignEvent, resendEmailId, type ResendWebhookEvent } from '../../../lib/correos/webhook';
import { campaignLinkHost } from '../../../lib/correos-host/host';

export const config = { api: { bodyParser: false } };
export const MAX_RESEND_WEBHOOK_BYTES = 256 * 1024;

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The raw body, or null when it is larger than `limit` (the rest is not read). */
function readRawBody(req: NextApiRequest, limit: number): Promise<Buffer | null> {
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
        resolve(null);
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

/** Whether a verified event is campaign mail; 'failed' when the lookup cannot answer. */
async function isCampaignMail(admin: SupabaseClient, event: ResendWebhookEvent): Promise<boolean | 'failed'> {
  if (hasCampaignTag(event?.data?.tags)) return true;
  const emailId = resendEmailId(event);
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

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return res.status(404).json({ error: 'No encontrado' });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const rawBody = await readRawBody(req, MAX_RESEND_WEBHOOK_BYTES);
    if (rawBody === null) {
      res.setHeader('Connection', 'close');
      discardRequestAfterResponse(req, res);
      return res.status(413).json({ error: 'Solicitud demasiado grande' });
    }

    let event: ResendWebhookEvent;
    try {
      event = new Webhook(secret).verify(rawBody, {
        'svix-id': header(req.headers['svix-id']) ?? '',
        'svix-timestamp': header(req.headers['svix-timestamp']) ?? '',
        'svix-signature': header(req.headers['svix-signature']) ?? '',
      }) as ResendWebhookEvent;
    } catch {
      console.warn('[resend-webhook] signature rejected');
      return res.status(401).json({ error: 'No autorizado' });
    }

    const admin = createServiceRoleClient();
    const campaign = await isCampaignMail(admin, event);
    if (campaign === 'failed') return res.status(500).json({ error: 'Error interno del servidor' });
    if (!campaign) return res.status(200).json({ ok: true });

    const verdict = await recordCampaignEvent(admin, header(req.headers['svix-id']) ?? '', event, new Date(), campaignLinkHost(req));
    if (verdict === 'failed') {
      console.error('[resend-webhook] campaign event not recorded');
      return res.status(500).json({ error: 'Error interno del servidor' });
    }
    return res.status(200).json({ ok: true });
  } catch {
    console.error('[resend-webhook] request failed');
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
