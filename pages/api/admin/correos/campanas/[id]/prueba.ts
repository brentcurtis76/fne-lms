/**
 * W3: "Enviarme una prueba" of THIS campaign's saved content.
 *
 *   POST  (the body is never read: no recipient can be given) -> 200 { status: 'sent', to } with the signed-in
 *         admin's own address. Exactly one message through the single-message path (release 1's `sendTestEmail`,
 *         subject "[PRUEBA] ..."). No send row, no state change, not counted against the daily limit.
 *         Refusals: 404 unknown campaign; 422 content that cannot be drawn or no own address; 503 mail not
 *         configured here; 502 not sent.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { testSendCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas/[id]/prueba', {
  async POST(req, res, { db, adminId, adminEmail }) {
    const host = buildCorreosHost(req, res);
    const result = await testSendCampaign(db, host, { kind: 'admin', adminId, email: adminEmail }, req.query.id);
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ status: 'sent', to: result.to });
  },
});
