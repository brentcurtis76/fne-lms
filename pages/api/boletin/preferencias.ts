/**
 * /api/boletin/preferencias — the preferences page's server side (Correos release 2, P1-P6). No sign-in: the
 * contact's own token (it never expires) is the only authorization.
 *
 *   GET  ?t=<token>                                            the page's content; changes nothing
 *   POST { token, action: 'save', choices: [{ listId, subscribed }] }   leave or join lists (public lists only)
 *   POST { token, action: 'leave_all', sendId? }                leave every list (as the one-click POST; the send
 *                                                               id of a campaign email is stamped as it does)
 * Answers: 200 { ok: true, state: 'ok', address (masked), blocked, left, lists: [{ id, name, description, public,
 * state, canJoin, canLeave }] } (after a POST also `saved: true`); for every token that does not work the one
 * neutral 200 { ok: false, state: 'invalid' }; an unknown action or unreadable choices 400 { ok: false,
 * error: 'bad_request' }. The token is never logged.
 */
import { PUBLIC_ANSWERS } from '../../../lib/correos/public';
import { leaveAllPreferences, readPreferences, savePreferences } from '../../../lib/correos/preferences';
import { bodyObject, correosPublicRoute } from '../../../lib/correos-host/public-route';

export default correosPublicRoute('preferencias', {
  GET: async (req, _res, { db, host }) => readPreferences(db, host, req.query.t),
  POST: async (req, _res, { db, host }) => {
    const body = bodyObject(req);
    if (body.action === 'save') return savePreferences(db, host, body.token, body.choices);
    if (body.action === 'leave_all') return leaveAllPreferences(db, host, body.token, body.sendId);
    return PUBLIC_ANSWERS.badRequest();
  },
});
