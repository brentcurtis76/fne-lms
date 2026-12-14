import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../lib/diseno/ground/act';
import { sendDisenoNoticesNow } from '../../../../../lib/diseno/notices/afterAct';
import { runPromesaAct } from '../../../../../lib/diseno/promesas/act';
import {
  ACT_BODY_SENTENCE,
  PROMESA_GENERAL_SENTENCE,
  REVISION_REQUIRED_SENTENCE,
  invalidSentenceFor,
  sendMethodNotAllowed,
  sendPromesaBadRequest,
} from '../../../../../lib/diseno/promesas/errors';
import { readPromesaView } from '../../../../../lib/diseno/promesas/readers';
import { parseActBody, parseRouteAct } from '../../../../../lib/diseno/promesas/requests';

/**
 * /api/diseno/promesas/[id]/acto (Diseño 2027, releases 3 and 4, PRD 8.1 to 8.5): one act on a promesa.
 *
 * POST `{ act, expectedState, expectedRound, expectedTermsId, expectedRevision?, ...the act's own keys }`, one
 * route for every act a person performs (`diseno_promesa_act`): release 3's proponer, eliminar, aceptar, devolver,
 * cuenta_conmigo, no_puedo, retirar, revocar, and release 4's acts of the R4 contract, section 3 (renegotiation,
 * avances, hitos, alerts, «dicha ante el claustro», cumplimiento, satisfacción, reclamo, reparación, nueva promesa).
 * Until the database opens release 4 (migrations 20261214100000 and 20261214100100) it refuses those acts itself
 * (409) and offers none. 'editar' (the save), a system act or an unknown act is the one 404. The route checks the
 * body's form per act (400 with a sentence; a missing `expectedRevision` where the act needs it included), sends
 * it, and answers what the database returned: `{ promesa_id, state, proposal_round, terms_id, revision, deleted,
 * nueva_promesa_id }`. It never computes a state and never decides which act a person may do: the database
 * refuses, and the refusal is mapped. The route reads the view first: a person the database gives no part in the
 * promesa (no person a cargo, contraparte or provider: a collaborator, the audience, an overseer) gets the one 404
 * and calls no write, unless the view's own `puede` offers that person this act (row 25: «Hacer una nueva promesa»
 * by the person a cargo now, who need not be the realizador frozen on the closed promesa).
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the act (404), the body
 * (400 with a sentence), then the database. Every "may not", "does not exist" and "switched off" is the one 404.
 */
const METHODS = ['POST'] as const;

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const rawId = req.query.id;
  if (!isUuid(rawId)) return sendDisenoNotFound(res);
  const promesaId = rawId.toLowerCase();

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  const body = req.body as unknown;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return sendPromesaBadRequest(res, ACT_BODY_SENTENCE);
  }
  const act = parseRouteAct((body as Record<string, unknown>).act);
  if (!act) return sendDisenoNotFound(res);

  const parsed = parseActBody(act, body as Record<string, unknown>);
  if (parsed.ok === false) {
    if (parsed.reason === 'missing') {
      return res.status(400).json({ error: invalidSentenceFor(act, parsed.code) ?? ACT_BODY_SENTENCE, code: parsed.code });
    }
    return sendPromesaBadRequest(res, parsed.reason === 'revision' ? REVISION_REQUIRED_SENTENCE : ACT_BODY_SENTENCE);
  }

  // The door: a person with no part in the promesa by the database's own view calls no write, unless the view
  // offers that person this very act.
  const view = await readPromesaView(session, promesaId);
  if (view.kind === 'not_found') return sendDisenoNotFound(res);
  if (view.kind === 'error') return res.status(500).json({ error: PROMESA_GENERAL_SENTENCE });
  const part = view.answer.caller;
  const hasPart = part.is_realizador || part.is_contraparte || part.is_provider;
  if (!hasPart && !(Array.isArray(view.answer.puede) && view.answer.puede.some((o) => o.act === act))) {
    return sendDisenoNotFound(res);
  }

  const done = await runPromesaAct(res, session, promesaId, parsed.value);
  if (!done) return;

  // NOTICES (part N): what the act wrote into the ledger is sent now, best effort, before the answer (S7).
  await sendDisenoNoticesNow(deadline);
  return res.status(200).json(done);
}
