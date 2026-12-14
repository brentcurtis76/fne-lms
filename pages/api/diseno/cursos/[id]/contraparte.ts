import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../lib/diseno/ground/act';
import { holdDisenoAnswer, sendDisenoNoticesNow } from '../../../../../lib/diseno/notices/afterAct';
import { runContraparteAct } from '../../../../../lib/diseno/contrapartes/act';
import {
  CHOOSE_BODY_SENTENCE,
  CONTRAPARTE_GENERAL_SENTENCE,
  VIEW_FAILED_SENTENCE,
  sendContraparteBadRequest,
  sendMethodNotAllowed,
} from '../../../../../lib/diseno/contrapartes/errors';
import { readContraparteView, readIsACargo } from '../../../../../lib/diseno/contrapartes/readers';
import { shapeChooseAnswer } from '../../../../../lib/diseno/contrapartes/shapes';

/**
 * /api/diseno/cursos/[id]/contraparte (Diseño 2027, release 3, PRD 3.2): the contraparte of one diseño.
 *
 * GET: who the contraparte is now, or that there is none, and for the person a cargo whether they must choose and
 * among whom: `diseno_contraparte_view` with the caller's own session, passed through typed (its own keys).
 * POST `{ personId }`: the person a cargo chooses (`diseno_contraparte_choose`); the answer is the function's
 * `{ diseno_id, contraparte_id, contraparte_name }`. Only the person a cargo now reaches the act: the route asks
 * `diseno_is_a_cargo` first, so a consultor, a directivo or a stranger calls no act.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the body (400 with a
 * sentence), then the database. Every "may not", "does not exist" and "switched off" is the one 404 body. A failed
 * read is a 500 with a sentence; a refused act is mapped by `lib/diseno/contrapartes/errors.ts`.
 */
const METHODS = ['GET', 'POST'] as const;

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const disenoId = parseDisenoId(req.query.id);
  if (!disenoId) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'GET') {
    const result = await readContraparteView(session, disenoId);
    if (result.kind === 'not_found') return sendDisenoNotFound(res);
    if (result.kind === 'error') return res.status(500).json({ error: VIEW_FAILED_SENTENCE });
    return res.status(200).json(result.answer);
  }

  const body = req.body as unknown;
  const personId =
    typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as { personId?: unknown }).personId : undefined;
  if (!isUuid(personId)) return sendContraparteBadRequest(res, CHOOSE_BODY_SENTENCE);

  const aCargo = await readIsACargo(session, disenoId);
  if (aCargo === 'no') return sendDisenoNotFound(res);
  if (aCargo === 'error') return res.status(500).json({ error: CONTRAPARTE_GENERAL_SENTENCE });

  // NOTICES (part N): the act's answer is held; what a successful act wrote into the ledger is sent now, best
  // effort, and then the answer leaves exactly as the act wrote it (S7).
  const held = holdDisenoAnswer(res);
  await runContraparteAct(
    held.res,
    session,
    'diseno_contraparte_choose',
    { p_diseno_id: disenoId, p_person_id: personId.toLowerCase() },
    shapeChooseAnswer
  );
  if (held.succeeded()) await sendDisenoNoticesNow(deadline);
  return held.send();
}
