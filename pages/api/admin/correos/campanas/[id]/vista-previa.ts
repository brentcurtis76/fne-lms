/**
 * W2: the preview of a campaign, drawn by the same renderer the sending engine uses (`campaignPreview`), with
 * placeholder links where a person's own unsubscribe and preferences links go.
 *
 *   GET   the saved campaign: 200 { subject, html, text, bytes, tooLarge }. Release 4: `?version=B` draws the saved
 *         version B (its subject and preview line, its body or A's when "same body"); A when absent. B of a campaign without A/B:
 *         409 { error, code: 'not_abtest' }; another value: 422 { error, code: 'version_invalid' }.
 *   POST  content not saved yet: { subject, previewLine, blocks, version? } -> 200 { subject, html, text, bytes,
 *         tooLarge }. Nothing stored. The content drawn is exactly the one sent (for version B the screen sends B's subject and preview
 *         line, and B's blocks or A's for "same body"); `version`, when given, must be A or B (else 422).
 *   Content that cannot be drawn: 422 { error, errors }.
 *   Release 8: every drawn answer also carries `bytes` (the HTML's UTF-8 size with room for what is added per
 *   recipient at send time) and `tooLarge` (Gmail will clip it: a warning, nothing is refused), `measureEmailHtml`.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { campaignPreview, readVersion } from '../../../../../../lib/correos/campaign-message';
import { CAMPAIGN_MESSAGES, getCampaignContent } from '../../../../../../lib/correos/campaigns';
import type { EmailContent } from '../../../../../../lib/correos/types';
import { validateContent } from '../../../../../../lib/correos/validate';
import { measureEmailHtml } from '../../../../../../lib/correos/limits';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

async function draw(req: NextApiRequest, res: NextApiResponse, content: EmailContent) {
  const host = buildCorreosHost(req, res);
  const errors = validateContent(content, host.brand);
  if (errors.length > 0) return res.status(422).json({ error: errors[0], errors });
  const rendered = await campaignPreview(host, content);
  return res.status(200).json({ ...rendered, ...measureEmailHtml(rendered.html) });
}

export default correosAdminRoute('campanas/[id]/vista-previa', {
  async GET(req, res, { db }) {
    const version = Array.isArray(req.query.version) ? req.query.version[0] : req.query.version;
    const found = await getCampaignContent(db, req.query.id, version ?? 'A');
    if (found.ok === false) {
      if (found.code === 'not_abtest' || found.code === 'version_invalid') return res.status(found.status).json({ error: found.message, code: found.code });
      return sendFailure(res, found);
    }
    return draw(req, res, found.content);
  },

  async POST(req, res, { db }) {
    const found = await getCampaignContent(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    if (body.version !== undefined && body.version !== null && !readVersion(body.version)) {
      return res.status(422).json({ error: CAMPAIGN_MESSAGES.versionInvalid, code: 'version_invalid' });
    }
    const content = {
      subject: typeof body.subject === 'string' ? body.subject.trim() : body.subject,
      previewLine: body.previewLine === undefined || body.previewLine === null ? '' : body.previewLine,
      blocks: body.blocks,
    } as EmailContent;
    return draw(req, res, content);
  },
});
