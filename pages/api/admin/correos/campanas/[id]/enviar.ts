/**
 * "Enviar ahora": the draft starts now; who gets it is fixed at this moment (the database's rule). The timer
 * sends it group by group within the daily limit.
 *
 *   POST  -> 200 { ok: true, people, already } (already: it had started before; nothing changed).
 *         Refused with a plain message: 422 no list, nobody, no subject or content that cannot be drawn;
 *         409 not startable (cancelled, stopped, sent) or scheduled for later; 404 unknown.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { startCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]/enviar', {
  async POST(req, res, { db }) {
    const result = await startCampaign(db, req.query.id, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ ok: true, people: result.people, already: result.already });
  },
});
