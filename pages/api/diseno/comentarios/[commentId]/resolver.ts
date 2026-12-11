import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { sendMethodNotAllowed } from '../../../../../lib/diseno/contrapartes/errors';
import { runColaboracionAct } from '../../../../../lib/diseno/colaboracion/act';
import { shapeResolveAnswer } from '../../../../../lib/diseno/colaboracion/shapes';

/**
 * POST /api/diseno/comentarios/[commentId]/resolver (Diseño 2027, release 3, PRD 8.7): the person a cargo marks a
 * comment «Resuelto» (`diseno_comment_resolve`, with the caller's own session). The answer is the function's
 * `{ comment_id, resolved_at, resolved_by_name }`; resolving again changes nothing, and there is no undoing it.
 *
 * Only the person a cargo of the comment's diseño now, in a school that is on: the database decides. Everyone
 * else, a comment that does not exist, a malformed id: the one 404. A deleted comment: 409 with a sentence. No
 * body is read. Another method is 405.
 */
const METHODS = ['POST'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const commentId = req.query.commentId;
  if (!isUuid(commentId)) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  return runColaboracionAct(
    res,
    caller.sessionClient,
    'diseno_comment_resolve',
    { p_comment_id: commentId.toLowerCase() },
    shapeResolveAnswer
  );
}
