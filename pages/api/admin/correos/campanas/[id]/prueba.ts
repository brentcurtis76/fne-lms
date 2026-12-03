/**
 * W3: "Enviarme una prueba" of THIS campaign's saved content.
 *
 *   POST  { version?: 'A' | 'B' } (release 4, A6; A when absent). Nothing else of the body is read: no recipient
 *         can be given. -> 200 { status: 'sent', to } with the signed-in admin's own address.
 *         Exactly one message through the single-message path (release 1's `sendTestEmail`, subject
 *         "[PRUEBA] ...", version B with subject B). No send row, no state change, not counted against the daily limit.
 *         Refusals: 404 unknown campaign; 422 content that cannot be drawn or no own address, or a version that
 *         is not A or B; 409 { code: 'not_abtest' } version B of a campaign without A/B; 503 mail not configured
 *         here; 502 not sent.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { testSendCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas/[id]/prueba', {
  async POST(req, res, { db, adminId, adminEmail }) {
    const host = buildCorreosHost(req, res);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const result = await testSendCampaign(db, host, { kind: 'admin', adminId, email: adminEmail }, req.query.id, body.version ?? 'A');
    if (result.ok === false) {
      if (result.code === 'not_abtest' || result.code === 'version_invalid') return res.status(result.status).json({ error: result.message, code: result.code });
      return sendFailure(res, result);
    }
    return res.status(200).json({ status: 'sent', to: result.to });
  },
});
