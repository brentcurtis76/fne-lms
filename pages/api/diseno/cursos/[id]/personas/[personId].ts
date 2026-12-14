import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../../lib/diseno/ground/act';
import { holdDisenoAnswer, sendDisenoNoticesNow } from '../../../../../../lib/diseno/notices/afterAct';
import { sendMethodNotAllowed } from '../../../../../../lib/diseno/contrapartes/errors';
import { runColaboracionAct } from '../../../../../../lib/diseno/colaboracion/act';
import { shapeRemoveAnswer } from '../../../../../../lib/diseno/colaboracion/shapes';

/**
 * DELETE /api/diseno/cursos/[id]/personas/[personId] (Diseño 2027, release 3, PRD 8.7): one collaborator stops
 * being one. «Quitar» when the person a cargo names a collaborator; «Salir de este curso» when a collaborator names
 * themself. The DATABASE decides which (`diseno_collaborator_remove`, with the caller's own session); the route
 * does not. The answer is the function's `{ diseno_id, person_id, removal: 'removed' | 'left' }`.
 *
 * Order: the method (405 for any other), the ids' form (404), the verified person (404), then the act. Anyone
 * else, a person who is not an active collaborator, a diseño that does not exist, a school that is off: the one 404.
 */
const METHODS = ['DELETE'] as const;

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const disenoId = parseDisenoId(req.query.id);
  const personId = req.query.personId;
  if (!disenoId || !isUuid(personId)) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  // NOTICES (part N): the act's answer is held; what a successful act wrote into the ledger is sent now, best
  // effort, and then the answer leaves exactly as the act wrote it (S7).
  const held = holdDisenoAnswer(res);
  await runColaboracionAct(
    held.res,
    caller.sessionClient,
    'diseno_collaborator_remove',
    { p_diseno_id: disenoId, p_person_id: personId.toLowerCase() },
    shapeRemoveAnswer
  );
  if (held.succeeded()) await sendDisenoNoticesNow(deadline);
  return held.send();
}
