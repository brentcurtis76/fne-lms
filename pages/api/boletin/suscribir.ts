/**
 * POST /api/boletin/suscribir — the public newsletter form (Correos release 2, S1-S8). No sign-in.
 *
 * Body (JSON): { email: string, name?: string, consent: true, website?: '' (the trap field), listId?: uuid }.
 * Answers (built in the kit, `PUBLIC_ANSWERS`):
 *   200 { ok: true, state: 'received' }                       every address, the trap field, mail sent or not
 *   400 { ok: false, error: 'consent_missing', message }      the box not ticked; nothing stored
 *   400 { ok: false, error: 'invalid_address', message }      not an address the database takes; nothing stored
 *   429 { ok: false, error: 'too_many', message }             the ceiling for everybody together
 *   429 (the limiter's own body)                              too many requests from one origin (best effort)
 * Nothing of the request (address, name) reaches a log line.
 */
import { signup } from '../../../lib/correos/signup';
import { bodyObject, correosPublicRoute } from '../../../lib/correos-host/public-route';

export default correosPublicRoute(
  'suscribir',
  {
    POST: async (req, _res, { db, host }) => {
      const body = bodyObject(req);
      const result = await signup(db, host, {
        email: body.email,
        name: body.name,
        consent: body.consent,
        website: body.website,
        listId: body.listId,
      });
      return result.answer;
    },
  },
  // As the host's other public forms: 5 a minute from one origin (in memory, per server instance).
  { originLimit: { limit: 5, windowMs: 60 * 1000 } }
);
