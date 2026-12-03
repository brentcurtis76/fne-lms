/**
 * S12 and R6: progress and report of one campaign, exactly as the database counts them over the rows
 * (`email_campaign_report`), passed through with nothing recomputed. Percentages are the screen's job.
 *
 *   GET  -> 200 { report: { ok, campaign_id, state, target_list_ids, scheduled_at, send_started_at, stopped_at,
 *          cancelled_at, cancel_reason, completed_at, counts: { people, sent, delivered, opened, clicked, bounced,
 *          bounced_permanent, complained, unsubscribed, skipped, skipped_by_reason: { erased, blocked, left_all,
 *          left_lists, policy }, failed, unknown, cancelled, waiting, in_flight, went_today_campaign },
 *          went_today, daily_limit } }.  404 unknown.
 *          Release 4: an A/B campaign's report also holds `abtest` ({ share, wait_hours, phase, decision_due_at,
 *          winner, decided_how, decided_at, decided_by, numbers, slices }), passed through unchanged.
 *          When a winner was picked by hand (`decided_by` set), the answer also holds `decided_by_name`: that
 *          admin's display name, or null when the profile is missing (the screen then says «una persona
 *          administradora»); never an address. The report object itself stays unchanged.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). Reads only.
 */
import { campaignReport } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { adminDisplayName } from '../../../../../../lib/correos-host/admin-name';

export default correosAdminRoute('campanas/[id]/informe', {
  async GET(req, res, { db }) {
    const result = await campaignReport(db, req.query.id, new Date());
    if (result.ok === false) return sendFailure(res, result);
    const abtest = result.report.abtest as { decided_by?: unknown } | null | undefined;
    if (abtest && typeof abtest.decided_by === 'string' && abtest.decided_by) {
      return res.status(200).json({ report: result.report, decided_by_name: await adminDisplayName(db, abtest.decided_by) });
    }
    return res.status(200).json({ report: result.report });
  },
});
