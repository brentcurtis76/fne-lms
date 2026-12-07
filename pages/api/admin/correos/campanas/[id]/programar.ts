/**
 * Schedule a draft: it starts on its own at that time (the per-minute timer), within two minutes.
 *
 *   POST  { at: ISO 8601 with a time zone, e.g. "2026-12-01T09:00:00-03:00", listIds: the stored lists the admin
 *         confirmed } -> 200 { ok: true, scheduled_at, people }. It schedules only if the campaign's stored lists
 *         are still exactly that set (order does not matter), checked in the same database call that schedules it.
 *         Refused: 400 no confirmed selection in the request; 409 { code: 'lists_changed' } the stored lists are
 *         not the confirmed ones (nothing changed); 422 an unreadable time, a time not in the future, no subject,
 *         no list, nobody, content that cannot be drawn; 409 not a draft; 404 unknown. Release 5: an A/B campaign
 *         whose audience is too small for two versions: 422 { error, code: 'ab_too_small' }, as the start answers.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { scheduleCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas/[id]/programar', {
  async POST(req, res, { db }) {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await scheduleCampaign(db, req.query.id, body.at, body.listIds, new Date(), buildCorreosHost(req, res).brand);
    if (result.ok === false) {
      // The screen reads the campaign again on this answer, so it says which refusal it is.
      if (result.code === 'lists_changed') return res.status(409).json({ error: result.message, code: result.code });
      if (result.code === 'ab_too_small') return res.status(422).json({ error: result.message, code: result.code });
      return sendFailure(res, result);
    }
    return res.status(200).json({ ok: true, scheduled_at: result.scheduled_at, people: result.people });
  },
});
