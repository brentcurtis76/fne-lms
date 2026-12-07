/**
 * Release 8 (E2, E3, E5, E7, E8): the live email of the editor, for an email that may not be saved yet (a new
 * email has no campaign). The same drawing as the saved preview (`campaignPreview`, placeholder links where a
 * person's own unsubscribe and preferences links go), checked exactly as saving checks the same three fields.
 *
 *   POST  { subject, previewLine, blocks } (any other field is ignored; nothing names a campaign)
 *         200 { subject, html, text, bytes, tooLarge }: `bytes` is the HTML's UTF-8 size with room for what is
 *             added per recipient at send time, `tooLarge` whether Gmail will clip it (`measureEmailHtml`; a
 *             warning, nothing is refused for it).
 *         422 { error, errors }: what saving would refuse for the same subject, preview line and blocks
 *             (`parseCampaignInput` with the host's brand), the same messages in the same order. Nothing drawn.
 *         429 { error, retryAfter } with `Retry-After` (seconds): more than `LIVE_PREVIEW_LIMIT` (120 a minute)
 *             for this admin. The editor keeps the last email.
 *
 * Admins only: 401 visitor, 403 non-admin (before the limit is counted), 405 any other method. It reads nothing
 * from the database and writes nothing to it, and logs nothing of the content. The body is limited to 1 MB, the
 * same as saving (Next's default for every API route, written here so it shows): a larger body is refused with
 * 413 before this code runs.
 */
import { campaignPreview } from '../../../../../lib/correos/campaign-message';
import { parseCampaignInput } from '../../../../../lib/correos/campaigns';
import { measureEmailHtml } from '../../../../../lib/correos/limits';
import { correosAdminRoute, LIVE_PREVIEW_LIMIT } from '../../../../../lib/correos-host/admin-route';
import { buildCorreosHost } from '../../../../../lib/correos-host/host';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

export default correosAdminRoute(
  'campanas/vista-previa-viva',
  {
    async POST(req, res) {
      const host = buildCorreosHost(req, res);
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
      // Only the three fields of the email: no lists, no A/B fields, so the check is saving's own for them.
      const parsed = parseCampaignInput({ subject: body.subject, previewLine: body.previewLine, blocks: body.blocks }, host.brand);
      if (parsed.ok === false) return res.status(422).json({ error: parsed.message, errors: parsed.errors ?? [parsed.message] });
      const { subject, previewLine, blocks } = parsed.input;
      const rendered = await campaignPreview(host, { subject, previewLine, blocks });
      return res.status(200).json({ ...rendered, ...measureEmailHtml(rendered.html) });
    },
  },
  { limit: LIVE_PREVIEW_LIMIT }
);
