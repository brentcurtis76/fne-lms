/**
 * Cancel a scheduled campaign that has not started (final: it never sends).
 *
 *   POST  -> 200 { ok: true, already }. Refused: 409 not scheduled (a draft, or it started); 404 unknown.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { cancelCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]/cancelar', {
  async POST(req, res, { db }) {
    const result = await cancelCampaign(db, req.query.id, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ ok: true, already: result.already });
  },
});
