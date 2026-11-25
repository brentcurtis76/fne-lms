/**
 * Correos settings: the daily limit of campaign emails (one Chile day; confirmations and test sends do not count).
 *
 *   GET    -> 200 { daily_limit }.
 *   PATCH  { daily_limit: whole number 1..1,000,000 } -> 200 { daily_limit }. Anything else: 422 { error }.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { readDailyLimit, setDailyLimit } from '../../../../lib/correos/campaigns';
import { correosAdminRoute, sendFailure } from '../../../../lib/correos-host/admin-route';

export default correosAdminRoute('ajustes', {
  async GET(_req, res, { db }) {
    const result = await readDailyLimit(db);
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ daily_limit: result.daily_limit });
  },

  async PATCH(req, res, { db }) {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await setDailyLimit(db, body.daily_limit, new Date());
    if (result.ok === false) return sendFailure(res, result);
    return res.status(200).json({ daily_limit: result.daily_limit });
  },
});
