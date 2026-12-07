/**
 * Correos campaigns (release 3).
 *
 *   GET   ?page=N  the campaigns, newest first, 50 a page: { campaigns, page, pageSize, total }.
 *   POST  a new draft: { subject, previewLine, blocks, listIds } (all checked on the server with the kit's
 *         `validateContent`; plain Spanish refusals, 422 { error, errors }). 201 { id }.
 *         Release 4, A/B (optional): { abtestOn, subjectB, previewLineB, blocksB (null = same body as A),
 *         abtestShare (1..50), abtestWaitHours (1..72) }. Without `abtestOn` nothing about A/B is written; off
 *         clears B. The list items carry `abtest_on` and `abtest_winner`.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). No campaign is ever deleted.
 */
import { readPage } from '../../../../../lib/correos/address';
import { createCampaign, listCampaigns, parseCampaignInput } from '../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../lib/correos-host/host';

export default correosAdminRoute('campanas', {
  async GET(req, res, { db }) {
    const result = await listCampaigns(db, readPage(req.query.page));
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ campaigns: result.campaigns, page: result.page, pageSize: result.pageSize, total: result.total });
  },

  async POST(req, res, { db, adminId }) {
    // The brand's palette checks the colour keys of rich text (release 8).
    const parsed = parseCampaignInput(req.body, buildCorreosHost(req, res).brand);
    if (parsed.ok === false) return res.status(parsed.status).json({ error: parsed.message, errors: parsed.errors ?? [parsed.message] });
    const created = await createCampaign(db, parsed.input, adminId);
    if (created.ok === false) return sendFailure(res, created);
    return res.status(201).json({ id: created.id });
  },
});
