/**
 * /api/boletin/baja?t=<unsubscribe token> — RFC 8058 one-click unsubscribe (Correos release 2, U1-U6).
 * Public on purpose: the person's token is the only authorization; no cookie, session or CSRF token is read.
 *
 *   POST with the body `List-Unsubscribe=One-Click` (urlencoded or multipart): the person leaves EVERY list (own
 *        choice) and is stamped as having left. 200 { ok: true } for every token, valid or not, and again on a
 *        repeat (the first dates stay). Any other body: 400 { ok: false, error: 'bad_request' }, nothing changed.
 *   GET  changes nothing: 303 to the preferences page (with the token and, when well formed, the send id).
 * Release 3: `&s=<send id>` in a campaign email's link also stamps that send row as unsubscribed (only with a real
 * token; a missing, malformed or foreign send id changes nothing about the answer or the leave).
 * The token is never logged. No per-origin limit: mailbox providers send these from shared addresses.
 */
import { isOneClickBody, oneClickUnsubscribe, PUBLIC_ANSWERS, readToken } from '../../../lib/correos/public';
import { BOLETIN_PATHS } from '../../../lib/correos-host/host';
import { correosPublicRoute } from '../../../lib/correos-host/public-route';

export default correosPublicRoute('baja', {
  GET: async (req, res) => {
    const token = readToken(req.query.t);
    const sendId = token ? readToken(req.query.s) : null;
    res.redirect(303, token ? `${BOLETIN_PATHS.preferencesPage}?t=${token}${sendId ? `&s=${sendId}` : ''}` : BOLETIN_PATHS.preferencesPage);
  },
  POST: async (req, _res, { db, host }) => {
    if (!isOneClickBody(req.headers['content-type'], req.body)) return PUBLIC_ANSWERS.badRequest();
    return oneClickUnsubscribe(db, host, req.query.t, req.query.s);
  },
});
