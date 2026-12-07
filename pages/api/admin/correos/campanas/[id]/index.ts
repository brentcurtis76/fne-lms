/**
 * One Correos campaign (release 3).
 *
 *   GET    the campaign: { campaign: { id, subject, previewLine, blocks, target_list_ids, state, editable,
 *          scheduled_at, send_started_at, completed_at, stopped_at, cancelled_at, cancel_reason, created_at,
 *          updated_at, abtest_on, abtest_winner, abtestOn, subjectB, previewLineB, blocksB, abtestShare,
 *          abtestWaitHours, abtest_decided_how, abtest_decided_by, abtest_decided_at } } (release 4: A/B).
 *   PATCH  save the draft: { subject, previewLine, blocks, listIds } (the whole draft, checked on the server).
 *          Only a draft or a scheduled campaign can be saved; one that has started answers 409 and nothing changes.
 *          Release 4: the A/B fields as in POST /campanas; refusals 422 { error, errors }; a change of the A/B of a
 *          campaign that has started: 409 "No se puede cambiar el A/B de una campaña que ya empezó."; turning the
 *          A/B on for a scheduled campaign without it: 409 "Esta campaña ya está programada. Para agregar una
 *          prueba A/B, cancela primero la programación." (nothing changes).
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). No campaign is ever deleted.
 */
import { getCampaign, parseCampaignInput, saveCampaign } from '../../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas/[id]', {
  async GET(req, res, { db }) {
    const found = await getCampaign(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    return res.status(200).json({ campaign: found.campaign });
  },

  async PATCH(req, res, { db }) {
    // The brand's palette checks the colour keys of rich text (release 8).
    const parsed = parseCampaignInput(req.body, buildCorreosHost(req, res).brand);
    if (parsed.ok === false) return res.status(parsed.status).json({ error: parsed.message, errors: parsed.errors ?? [parsed.message] });
    const saved = await saveCampaign(db, req.query.id, parsed.input);
    if (saved.ok === false) return sendFailure(res, saved);
    return res.status(200).json({ ok: true });
  },
});
