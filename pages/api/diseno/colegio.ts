import type { NextApiRequest, NextApiResponse } from 'next';
import { queryValue, readInformeCaller } from '../../../lib/diseno/informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../../../lib/diseno/switch';
import {
  COLEGIO_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosBadRequest,
  sendTablerosFailed,
} from '../../../lib/diseno/tableros/errors';
import { parseRequestYear, readColegioBoard, resolveYear } from '../../../lib/diseno/tableros/readers';

/**
 * GET /api/diseno/colegio?schoolId=&year= (Diseño 2027, release 3, PRD 9 screen 13, A3, S29): «Diseño 2027 del
 * colegio», the school board, `diseno_board_counts` with the caller's own session. One entry per diseño of the
 * school and year with its numbers by state, drafts as a number only (`ColegioBoard`, `lib/diseno/tableros/
 * shapes.ts`): the rows are grouped per diseño, nothing is added, hidden or computed. No promesa's text, práctica,
 * id or contraparte exists in the answer, because the database gives none.
 *
 * The database decides who reads it: an overseer (active admin, active equipo directivo of the school, assigned
 * consultor) of a switched-on school; its P0002 is the one 404, as are a malformed school id and anybody not
 * verified. Another method is 405; a year that is not a year is 400 with a sentence; a failed read is 500 with a
 * sentence. The year, when none is named, is `diseno_design_year()`, as the contrapartes routes take it. The tab
 * «Contrapartes» of this screen has its own routes (`/api/diseno/contrapartes/<schoolId>`).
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

  if (Array.isArray(req.query.year)) return sendTablerosBadRequest(res, YEAR_SENTENCE);
  const named = parseRequestYear(queryValue(req.query.year));
  if (named === null) return sendTablerosBadRequest(res, YEAR_SENTENCE);
  const year = await resolveYear(session, named);
  if (year === null) return sendTablerosFailed(res, COLEGIO_FAILED_SENTENCE);

  const result = await readColegioBoard(session, schoolId, year);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendTablerosFailed(res, COLEGIO_FAILED_SENTENCE);
  return res.status(200).json(result.answer);
}
