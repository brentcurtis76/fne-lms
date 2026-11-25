/**
 * /api/boletin/confirmar — the confirmation link's server side (Correos release 2, C1-C5). No sign-in.
 *
 *   GET  ?t=<confirmation token>   what the page shows; changes nothing, ever (a mail scanner opens links)
 *   POST { token }                 the page's button: confirms
 * Answers: 200 { ok: true, state: 'ready' } (GET, can be confirmed), 200 { ok: true, state: 'confirmed' }
 * (confirmed now or before), and for every token that does not work (made up, cut, older than 30 days, erased,
 * blocked) the one neutral 200 { ok: false, state: 'invalid' }. The token is never logged.
 */
import { confirmSubscription, readConfirmation } from '../../../lib/correos/signup';
import { bodyObject, correosPublicRoute } from '../../../lib/correos-host/public-route';

export default correosPublicRoute('confirmar', {
  GET: async (req, _res, { db, host }) => readConfirmation(db, host, req.query.t),
  POST: async (req, _res, { db, host }) => confirmSubscription(db, host, bodyObject(req).token),
});
