/**
 * W3: "Enviarme una prueba" of THIS campaign's saved content.
 *
 *   POST  { version?: 'A' | 'B', to?: string } (release 4, A6: version A when absent; release 10: `to` is ONE typed
 *         address, absent = the signed-in admin's own address). Nothing else of the body or the query is read, and
 *         nothing can add a second recipient. -> 200 { status: 'sent', to } with the address the test went to.
 *         Exactly one message through the single-message path (`sendTestEmail`: subject "[PRUEBA] ...", version B
 *         with subject B; the address checked, a blocked or unsubscribed one refused, the host's own rule, the
 *         ceiling of 20 tests per admin per hour, the test recorded in `email_test_sends`). No send row, no state
 *         change, not counted against the daily limit.
 *         Refusals, each { error, code } (error: a Spanish sentence; code: stable):
 *           404 unknown campaign (no code)
 *           422 version_invalid | content_invalid | missing_recipient | address_invalid | address_blocked
 *               | typed_address_unsupported
 *           409 not_abtest (version B of a campaign without A/B)
 *           429 over_ceiling, plus retryAfterSeconds and a Retry-After header
 *           503 not_configured
 *           502 not_sent (could not be sent: the mail service or the host refused, or a check could not be made)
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
    // Only `version` and `to` are read from the body; `to` is passed on only when the body holds it.
    const typed = Object.prototype.hasOwnProperty.call(body, 'to') ? { to: body.to } : {};
    const result = await testSendCampaign(db, host, { kind: 'admin', adminId, email: adminEmail }, req.query.id, body.version ?? 'A', typed);
    if (result.ok === false) {
      if (result.code === 'over_ceiling') {
        const wait = result.retryAfterSeconds ?? 3600;
        res.setHeader('Retry-After', String(wait));
        return res.status(429).json({ error: result.message, code: result.code, retryAfterSeconds: wait });
      }
      if (result.code) return res.status(result.status).json({ error: result.message, code: result.code });
      return sendFailure(res, result);
    }
    return res.status(200).json({ status: 'sent', to: result.to });
  },
});
