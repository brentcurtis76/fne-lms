import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../lib/api-auth';
import { runCampaignEngine } from '../../../lib/correos/engine';
import { buildCampaignHost } from '../../../lib/correos-host/host';
import { authorizeCronRequest, isAllowedCronMethod } from '../../../lib/zoom/cron-auth';

/**
 * Correos campaign sending (release 3), scheduled every minute in vercel.json. Modelled on
 * `notification-emails.ts`: GET or POST only (else 405), the `CRON_SECRET` guard (else 401, nothing read or
 * sent), no error text logged.
 *
 * One bounded run of the kit's engine (`lib/correos/engine.ts`): it starts the scheduled campaigns that are due,
 * then sends group by group for at most about 40 seconds or 30 groups. When campaign mail cannot be sent here
 * (no Resend key and no local outbox, or no valid sender) the engine claims nothing. The answer and the log line
 * hold counts only: no address, no token, no key.
 */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!isAllowedCronMethod(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  if (!authorizeCronRequest(req).ok) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  try {
    // The engine never starts a call to the mail service that, with its note, could end past this route's limit.
    const summary = await runCampaignEngine(createServiceRoleClient(), buildCampaignHost(req), { runLimitMs: config.maxDuration * 1000 });
    const troubled = ['try_later', 'no_time_to_send', 'note_failed', 'claim_failed', 'content_failed', 'render_failed'].includes(summary.ended);
    // Release 4: an A/B decision, a failed decide call, a start refused as too small for A/B, a retried group of a
    // stopped campaign are logged too (campaign ids and counts only).
    const abtest = summary.decided.length > 0 || summary.decideFailed || summary.abTooSmall.length > 0 || summary.stoppedRetries > 0;
    if (summary.groups > 0 || summary.started > 0 || summary.cancelledDue > 0 || summary.startFailures > 0 || troubled || abtest) {
      console.info('[correos-envios] run', JSON.stringify(summary));
    }
    return res.status(200).json({ ok: true, ...summary });
  } catch {
    // The exception text is not logged: it can carry a credential or an identifier.
    console.error('[correos-envios] run failed');
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
