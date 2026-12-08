/**
 * "Enviar ahora": the draft starts now; who gets it is fixed at this moment (the database's rule). The timer
 * sends it group by group within the daily limit.
 *
 *   POST  { listIds: the stored lists the admin confirmed } -> 200 { ok: true, people, already } (already: it
 *         had started before; nothing changed). It starts only if the campaign's stored lists are still exactly
 *         that set (order does not matter), checked in the same database call that starts it.
 *         Refused with a plain message: 400 no confirmed selection in the request; 409 { code: 'lists_changed' }
 *         the stored lists are not the confirmed ones (nothing changed); 422 no list, nobody, no subject or
 *         content that cannot be drawn; 409 not startable (cancelled, stopped, sent) or scheduled for later;
 *         404 unknown.
 *         Release 4: an A/B campaign whose audience is too small to give each version one person:
 *         422 { error, code: 'ab_too_small' } (the screen offers to send without A/B); nothing is sent.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { startCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas/[id]/enviar', {
  async POST(req, res, { db }) {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await startCampaign(db, req.query.id, body.listIds, new Date(), buildCorreosHost(req, res).brand);
    if (result.ok === false) {
      // The screen reads the campaign again on this answer, so it says which refusal it is.
      if (result.code === 'lists_changed') return res.status(409).json({ error: result.message, code: result.code });
      if (result.code === 'ab_too_small') return res.status(422).json({ error: result.message, code: result.code });
      return sendFailure(res, result);
    }
    return res.status(200).json({ ok: true, people: result.people, already: result.already });
  },
});
