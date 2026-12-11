import type { NextApiRequest, NextApiResponse } from 'next';
import { readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../lib/diseno/ground/act';
import { holdDisenoAnswer, sendDisenoNoticesNow } from '../../../../../lib/diseno/notices/afterAct';
import { sendMethodNotAllowed } from '../../../../../lib/diseno/contrapartes/errors';
import { readIsACargo } from '../../../../../lib/diseno/contrapartes/readers';
import { runColaboracionAct } from '../../../../../lib/diseno/colaboracion/act';
import {
  COLABORACION_GENERAL_SENTENCE,
  PEOPLE_FAILED_SENTENCE,
  sendColaboracionBadRequest,
} from '../../../../../lib/diseno/colaboracion/errors';
import { readDisenoPeople } from '../../../../../lib/diseno/colaboracion/readers';
import { parseAddBody } from '../../../../../lib/diseno/colaboracion/requests';
import { shapeAddAnswer } from '../../../../../lib/diseno/colaboracion/shapes';

/**
 * /api/diseno/cursos/[id]/personas (Diseño 2027, release 3, PRD 8.7): the people of one diseño.
 *
 * GET: the person a cargo, the contraparte, the active collaborators, and whether the caller may manage («Agregar
 * personas», «Quitar») or leave («Salir de este curso»): `diseno_people` with the caller's own session, passed
 * through typed (its own keys; never an email). Its readers are the diseño's legado readers.
 * POST `{ personIds }` (1 to 100 uuids, none repeated): «Agregar al curso» (`diseno_collaborators_add`); the answer
 * is the function's `{ diseno_id, added, skipped }`. Only the person a cargo now reaches the act: the route asks
 * `diseno_is_a_cargo` first, so a collaborator, a directivo, a consultor or a stranger calls no act.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the body (400 with a
 * sentence), then the database. Every "may not", "does not exist" and "switched off" is the one 404 body. A failed
 * read is a 500 with a sentence; a refused act is mapped by `lib/diseno/colaboracion/errors.ts`.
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
    const result = await readDisenoPeople(session, disenoId);
    if (result.kind === 'not_found') return sendDisenoNotFound(res);
    if (result.kind === 'error') return res.status(500).json({ error: PEOPLE_FAILED_SENTENCE });
    return res.status(200).json(result.answer);
  }

  const body = parseAddBody(req.body as unknown);
  if (body.ok === false) return sendColaboracionBadRequest(res, body.sentence);

  const aCargo = await readIsACargo(session, disenoId);
  if (aCargo === 'no') return sendDisenoNotFound(res);
  if (aCargo === 'error') return res.status(500).json({ error: COLABORACION_GENERAL_SENTENCE });

  // NOTICES (part N): the act's answer is held; what a successful act wrote into the ledger is sent now, best
  // effort, and then the answer leaves exactly as the act wrote it (S7).
  const held = holdDisenoAnswer(res);
  await runColaboracionAct(
    held.res,
    session,
    'diseno_collaborators_add',
    { p_diseno_id: disenoId, p_person_ids: body.value },
    shapeAddAnswer
  );
  if (held.succeeded()) await sendDisenoNoticesNow(deadline);
  return held.send();
}
