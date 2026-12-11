import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { sendMethodNotAllowed } from '../../../../lib/diseno/contrapartes/errors';
import { runColaboracionAct } from '../../../../lib/diseno/colaboracion/act';
import { sendColaboracionBadRequest } from '../../../../lib/diseno/colaboracion/errors';
import { parseEditBody } from '../../../../lib/diseno/colaboracion/requests';
import { shapeDeleteAnswer, shapeEditAnswer } from '../../../../lib/diseno/colaboracion/shapes';

/**
 * /api/diseno/comentarios/[commentId] (Diseño 2027, release 3, PRD 8.7): the author's own comment.
 *
 * PATCH `{ body }`: edit (`diseno_comment_edit`); the text is trimmed, and empty or longer than 4000 characters is
 * 400 with a sentence before any database call. The answer is `{ comment_id, edited_at }` (`edited_at` null when the
 * text did not change and the comment was never edited).
 * DELETE: delete (`diseno_comment_delete`): the text is emptied and the thread shows «Comentario eliminado»; the
 * answer is `{ comment_id, deleted_at }`; deleting again changes nothing.
 *
 * Only the author, while still a reader of the thread, in a school that is on: the database decides, with the
 * caller's own session. Everyone else, a comment that does not exist, a malformed id: the one 404. A deleted
 * comment cannot be edited: 409 with a sentence. Another method is 405.
 */
const METHODS = ['PATCH', 'DELETE'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const commentId = req.query.commentId;
  if (!isUuid(commentId)) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'DELETE') {
    return runColaboracionAct(
      res,
      session,
      'diseno_comment_delete',
      { p_comment_id: commentId.toLowerCase() },
      shapeDeleteAnswer
    );
  }

  const body = parseEditBody(req.body as unknown);
  if (body.ok === false) return sendColaboracionBadRequest(res, body.sentence);
  return runColaboracionAct(
    res,
    session,
    'diseno_comment_edit',
    { p_comment_id: commentId.toLowerCase(), p_body: body.value },
    shapeEditAnswer
  );
}
