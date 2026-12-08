/**
 * Correos, release 1: the sample email in the host's brand.
 *
 *   GET   the rendered sample (subject, HTML, text), for an admin.
 *   POST  "send a test": one message, subject "[PRUEBA] …". Release 10: the JSON body may hold `to`, ONE address
 *         as a string; without it the test goes to the signed-in admin's own address. Nothing else of the body or
 *         the query is read, and nothing can add a second recipient (`sendTestEmail` checks the address, refuses a
 *         blocked or unsubscribed one, applies the host's own rule and the ceiling of 20 tests per admin per hour,
 *         and records the test).
 *           200 { status: 'sent', to }
 *           422 { status: 'not_sent', reason: 'address_invalid' | 'address_blocked' | 'typed_address_unsupported'
 *                 | 'invalid_content' | 'missing_recipient' | 'address_check_failed' | 'host_refused'
 *                 | 'ceiling_check_failed' | 'send_failed' | <the host's refusal, e.g. 'suppressed_qa'> }
 *           429 { status: 'not_sent', reason: 'over_ceiling', retryAfterSeconds } with a Retry-After header
 *           503 { status: 'not_configured' }
 *
 * A visitor gets 401, a non-admin 403, any other method 405; a refusal carries no email content.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { renderEmail, sampleContent, sendTestEmail } from '../../../../lib/correos';
import { samplePictureUrl } from '../../../../lib/correos-host/brand';
import { createServiceRoleClient } from '../../../../lib/correos-host/server';
import { buildCorreosHost } from '../../../../lib/correos-host/host';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  let host;
  try {
    host = buildCorreosHost(req, res);
  } catch (error) {
    console.error('[correos/vista-previa] host unavailable:', error instanceof Error ? error.message : error);
    return res.status(500).json({ error: 'No se pudo preparar la vista previa' });
  }

  const identity = await host.identify();
  if (identity.kind !== 'admin') {
    return identity.reason === 'not_signed_in'
      ? res.status(401).json({ error: 'Debes iniciar sesión' })
      : res.status(403).json({ error: 'Solo administradores' });
  }

  const content = sampleContent({ baseUrl: host.baseUrl, pictureUrl: samplePictureUrl(host.baseUrl) });

  try {
    if (req.method === 'GET') {
      const rendered = await renderEmail(host.brand, content);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(rendered);
    }

    // Only `to` is read from the body, and only from a JSON object; the query is never read.
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const typed = Object.prototype.hasOwnProperty.call(body, 'to') ? { to: body.to } : {};
    const result = await sendTestEmail(createServiceRoleClient(), host, identity, content, { ...typed, campaignId: null });
    switch (result.status) {
      case 'sent':
        return res.status(200).json({ status: 'sent', to: result.to });
      case 'not_configured':
        return res.status(503).json({ status: 'not_configured' });
      case 'not_sent':
        return res.status(422).json({ status: 'not_sent', reason: result.reason });
      case 'invalid':
        return res.status(422).json({ status: 'not_sent', reason: 'invalid_content' });
      case 'address_invalid':
      case 'address_blocked':
      case 'typed_address_unsupported':
        return res.status(422).json({ status: 'not_sent', reason: result.status });
      case 'over_ceiling':
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        return res.status(429).json({ status: 'not_sent', reason: 'over_ceiling', retryAfterSeconds: result.retryAfterSeconds });
      default:
        return res.status(403).json({ error: 'Solo administradores' });
    }
  } catch (error) {
    console.error('[correos/vista-previa] failed:', error instanceof Error ? error.message : error);
    return res.status(500).json({ error: 'No se pudo completar la acción' });
  }
}
