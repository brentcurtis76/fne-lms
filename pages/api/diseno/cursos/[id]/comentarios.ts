import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../lib/diseno/ground/act';
import { holdDisenoAnswer, sendDisenoNoticesNow } from '../../../../../lib/diseno/notices/afterAct';
import { sendMethodNotAllowed } from '../../../../../lib/diseno/contrapartes/errors';
import { runColaboracionAct } from '../../../../../lib/diseno/colaboracion/act';
import {
  COLABORACION_GENERAL_SENTENCE,
  COMMENTS_FAILED_SENTENCE,
  sendColaboracionBadRequest,
} from '../../../../../lib/diseno/colaboracion/errors';
import { readCanComment, readCommentThread } from '../../../../../lib/diseno/colaboracion/readers';
import { parseWriteBody } from '../../../../../lib/diseno/colaboracion/requests';
import { shapeWriteAnswer } from '../../../../../lib/diseno/colaboracion/shapes';

/**
 * /api/diseno/cursos/[id]/comentarios (Diseño 2027, release 3, PRD 8.7): the threads of comments of one diseño.
 *
 * GET: «Conversación del curso»; GET `?promesa=<uuid>`: the thread «Comentarios» of one promesa of the diseño.
 * `diseno_comments` with the caller's own session, passed through typed (its own keys): `{ diseno_id, promesa_id,
 * can_write, can_resolve, comments: [...] }`, oldest first; a deleted comment has no text.
 * POST `{ promesaId?, part?, partKey?, body, replyTo? }`: a new comment (`diseno_comment_write`); the text is
 * trimmed, and empty or longer than 4000 characters is 400 with a sentence before any database call. The answer is
 * `{ comment_id }`. Only a reader of the thread reaches the act: the route asks `diseno_can_read_comments` first, so
 * a directivo, a consultor, an admin or a colleague who is not of the course calls no act.
 *
 * Who reads and writes a thread (the person a cargo, the collaborators, the contraparte; a draft's thread not the
 * contraparte) is the database's answer. Order: the method (405 for any other), the ids' form (404: `promesa` given
 * and not one uuid is a bad id), the verified person (404), the body (400 with a sentence), then the database.
 * Every "may not", "does not exist" and "switched off" is the one 404 body.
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
  const rawPromesa = req.query.promesa;
  if (method === 'GET' && rawPromesa !== undefined && !isUuid(rawPromesa)) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'GET') {
    const promesaId = isUuid(rawPromesa) ? rawPromesa.toLowerCase() : null;
    const result = await readCommentThread(session, disenoId, promesaId);
    if (result.kind === 'not_found') return sendDisenoNotFound(res);
    if (result.kind === 'error') return res.status(500).json({ error: COMMENTS_FAILED_SENTENCE });
    return res.status(200).json(result.answer);
  }

  const body = parseWriteBody(req.body as unknown);
  if (body.ok === false) return sendColaboracionBadRequest(res, body.sentence);
  const request = body.value;

  const door = await readCanComment(session, disenoId, request.promesaId);
  if (door === 'no') return sendDisenoNotFound(res);
  if (door === 'error') return res.status(500).json({ error: COLABORACION_GENERAL_SENTENCE });

  // NOTICES (part N): the act's answer is held; what a successful act wrote into the ledger is sent now, best
  // effort, and then the answer leaves exactly as the act wrote it (S7).
  const held = holdDisenoAnswer(res);
  await runColaboracionAct(
    held.res,
    session,
    'diseno_comment_write',
    {
      p_diseno_id: disenoId,
      p_promesa_id: request.promesaId,
      p_part: request.part,
      p_part_key: request.partKey,
      p_body: request.body,
      p_reply_to: request.replyTo,
    },
    shapeWriteAnswer
  );
  if (held.succeeded()) await sendDisenoNoticesNow(deadline);
  return held.send();
}
