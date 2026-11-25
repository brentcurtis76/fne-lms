/**
 * Schedule a draft: it starts on its own at that time (the per-minute timer), within two minutes.
 *
 *   POST  { at: ISO 8601 with a time zone, e.g. "2026-12-01T09:00:00-03:00" } -> 200 { ok: true, scheduled_at, people }.
 *         Refused: 422 an unreadable time, a time not in the future, no subject, no list, nobody, content that
 *         cannot be drawn; 409 not a draft; 404 unknown.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { scheduleCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]/programar', {
  async POST(req, res, { db }) {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await scheduleCampaign(db, req.query.id, body.at, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ ok: true, scheduled_at: result.scheduled_at, people: result.people });
  },
});
