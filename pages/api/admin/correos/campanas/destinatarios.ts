/**
 * W4: how many people a set of lists would reach now (each person once; the database's own count, the same rule
 * the start uses).
 *
 *   POST  { listIds: [uuid, ...] } (1 to 50)  ->  200 { people }.  No list or a malformed one: 422 { error }.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods). Reads only.
 */
import { readIds } from '../../../../../lib/correos/address';
import { audienceCount, CAMPAIGN_MESSAGES, MAX_CAMPAIGN_LISTS } from '../../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../../lib/correos-host/admin-route';

export default correosAdminRoute('campanas/destinatarios', {
  async POST(req, res, { db }) {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const listIds = readIds(body.listIds, MAX_CAMPAIGN_LISTS);
    if (!listIds) return res.status(422).json({ error: CAMPAIGN_MESSAGES.listsInvalid });
    const result = await audienceCount(db, listIds, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ people: result.people });
  },
});
