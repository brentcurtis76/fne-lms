import type { NextApiRequest, NextApiResponse } from 'next';
import { readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';
import {
  COMUNIDADES_FAILED_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosFailed,
} from '../../../../lib/diseno/tableros/errors';
import { readCombinedCanAsk, readCombinedCommunities } from '../../../../lib/diseno/tableros/readers';

/**
 * GET /api/diseno/informe-combinado/comunidades?schoolId= (Diseño 2027, release 3, PRD 7.2: «the school, with a
 * filter by community»): the communities of a school whose combined informe the caller may ask
 * (`CombinedCommunities`, `lib/diseno/tableros/shapes.ts`), `diseno_combined_communities` with the caller's own
 * session: all of them for the school's overseers, their own for a lider_comunidad, their generation's for a
 * lider_generacion; nothing for anybody else or a school that is off.
 *
 * The list is itself the database's answer to "may ask": a non-empty list is 200. An empty list is 200 (with no
 * community) only when the caller may ask the school's own informe (`diseno_combined_can_ask(school, null)`, an
 * overseer of a school with no community); otherwise it is the one 404, as are a malformed school id and anybody
 * not verified. Another method is 405; a failed read is 500 with a sentence.
 */
const METHODS = ['GET'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const schoolId = parseSchoolId(Array.isArray(req.query.schoolId) ? undefined : req.query.schoolId);
  if (schoolId === null) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  const result = await readCombinedCommunities(session, schoolId);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendTablerosFailed(res, COMUNIDADES_FAILED_SENTENCE);
  if (result.answer.comunidades.length > 0) return res.status(200).json(result.answer);

  const may = await readCombinedCanAsk(session, schoolId, null);
  if (may === 'no') return sendDisenoNotFound(res);
  if (may === 'error') return sendTablerosFailed(res, COMUNIDADES_FAILED_SENTENCE);
  return res.status(200).json(result.answer);
}
