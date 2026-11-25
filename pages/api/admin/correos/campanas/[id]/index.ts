/**
 * One Correos campaign (release 3).
 *
 *   GET    the campaign: { campaign: { id, subject, previewLine, blocks, target_list_ids, state, editable,
 *          scheduled_at, send_started_at, completed_at, stopped_at, cancelled_at, cancel_reason, created_at,
 *          updated_at } }.
 *   PATCH  save the draft: { subject, previewLine, blocks, listIds } (the whole draft, checked on the server).
 *          Only a draft or a scheduled campaign can be saved; one that has started answers 409 and nothing changes.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). No campaign is ever deleted.
 */
import { getCampaign, parseCampaignInput, saveCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/[id]', {
  async GET(req, res, { db }) {
    const found = await getCampaign(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    return res.status(200).json({ campaign: found.campaign });
  },

  async PATCH(req, res, { db }) {
    const parsed = parseCampaignInput(req.body);
    if (parsed.ok === false) return res.status(parsed.status).json({ error: parsed.message, errors: parsed.errors ?? [parsed.message] });
    const saved = await saveCampaign(db, req.query.id, parsed.input);
    if (saved.ok === false) return sendFailure(res, saved);
    return res.status(200).json({ ok: true });
  },
});
