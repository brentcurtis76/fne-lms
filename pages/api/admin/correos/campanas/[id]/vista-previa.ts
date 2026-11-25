/**
 * W2: the preview of a campaign, drawn by the same renderer the sending engine uses (`campaignPreview`), with
 * placeholder links where a person's own unsubscribe and preferences links go.
 *
 *   GET   the saved campaign: 200 { subject, html, text }.
 *   POST  content not saved yet: { subject, previewLine, blocks } -> 200 { subject, html, text }. Nothing stored.
 *   Content that cannot be drawn: 422 { error, errors }.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { campaignPreview } from '../../../../../../lib/correos/campaign-message';
import { getCampaignContent } from '../../../../../../lib/correos/campaigns';
import type { EmailContent } from '../../../../../../lib/correos/types';
import { validateContent } from '../../../../../../lib/correos/validate';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../../lib/correos-host/host';

async function draw(req: NextApiRequest, res: NextApiResponse, content: EmailContent) {
  const errors = validateContent(content);
  if (errors.length > 0) return res.status(422).json({ error: errors[0], errors });
  const rendered = await campaignPreview(buildCorreosHost(req, res), content);
  return res.status(200).json(rendered);
}

export default correosAdminRoute('campanas/[id]/vista-previa', {
  async GET(req, res, { db }) {
    const found = await getCampaignContent(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    return draw(req, res, found.content);
  },

  async POST(req, res, { db }) {
    const found = await getCampaignContent(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const content = {
      subject: typeof body.subject === 'string' ? body.subject.trim() : body.subject,
      previewLine: body.previewLine === undefined || body.previewLine === null ? '' : body.previewLine,
      blocks: body.blocks,
    } as EmailContent;
    return draw(req, res, content);
  },
});
