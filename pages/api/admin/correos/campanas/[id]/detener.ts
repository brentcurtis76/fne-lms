/**
 * S8 "Detener el resto": a campaign that is going out stops for good. Every person still waiting is closed as not
 * sent; the group the timer has in hand keeps its fate. It cannot be started again. (The screen asks first.)
 *
 *   POST  -> 200 { ok: true, already, cancelled, in_flight }. Refused: 409 not sending; 404 unknown.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { stopCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]/detener', {
  async POST(req, res, { db }) {
    const result = await stopCampaign(db, req.query.id, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ ok: true, already: result.already, cancelled: result.cancelled, in_flight: result.in_flight });
  },
});
