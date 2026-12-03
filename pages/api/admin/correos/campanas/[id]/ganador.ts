/**
 * Release 4 (C8): the hand pick of an A/B campaign's winner, before the automatic decision. Stored by the database
 * as "picked by hand" with the admin's profile id and the time; the rest starts going out at the next timer run.
 *
 *   POST  { version: 'A' | 'B' } -> 200 { ok: true, winner, how: 'hand', rest_released, campaign_state }.
 *         Refused with a plain message and its code (nothing changed): 422 version_invalid (not A or B);
 *         404 campaign_not_found; 409 not_abtest, already_decided (+ winner, how), stopped, not_started, closed.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). The admin's id comes from the session, never from
 * the request.
 */
import { pickWinner } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]/ganador', {
  async POST(req, res, { db, adminId }) {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const result = await pickWinner(db, req.query.id, body.version, adminId, new Date());
    if (result.ok === false) {
      const { status, message, code, winner, how } = result;
      return res.status(status).json({ error: message, ...(code ? { code } : {}), ...(winner ? { winner, how } : {}) });
    }
    return res.status(200).json({ ok: true, winner: result.winner, how: result.how, rest_released: result.rest_released, campaign_state: result.campaign_state });
  },
});
