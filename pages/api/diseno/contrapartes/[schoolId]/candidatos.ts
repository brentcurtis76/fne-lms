import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, queryValue, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import {
  CANDIDATES_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendContraparteBadRequest,
  sendMethodNotAllowed,
} from '../../../../../lib/diseno/contrapartes/errors';
import { parseRequestYear, readNameableContrapartes, resolveYear } from '../../../../../lib/diseno/contrapartes/readers';

/**
 * GET /api/diseno/contrapartes/[schoolId]/candidatos?realizador=<uuid>&year= (Diseño 2027, release 3, PRD 3.2):
 * the people who may be named contraparte of one person a cargo, `diseno_contraparte_candidates` with the caller's
 * own session, as `{ candidates: [{ person_id, name, roles }] }` (ordered by name, as the database orders them).
 *
 * The database decides who reads it: an active equipo directivo of a switched-on school or an FNE admin, and
 * `realizador` a person a cargo of that school and year. Everyone and everything else is the one 404: a malformed
 * school id or `realizador` (an id), nobody verified, the function's NULL. Another method is 405; a year that is
 * not a year is 400 with a sentence; a failed read is 500 with a sentence. The year, when none is named, is
 * `diseno_design_year()`, as release 2's school routes take it.
 */
const METHODS = ['GET'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const schoolId = parseSchoolId(Array.isArray(req.query.schoolId) ? undefined : req.query.schoolId);
  if (schoolId === null) return sendDisenoNotFound(res);
  const realizador = Array.isArray(req.query.realizador) ? undefined : req.query.realizador;
  if (!isUuid(realizador)) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (Array.isArray(req.query.year)) return sendContraparteBadRequest(res, YEAR_SENTENCE);
  const named = parseRequestYear(queryValue(req.query.year));
  if (named === null) return sendContraparteBadRequest(res, YEAR_SENTENCE);
  const year = await resolveYear(session, named);
  if (year === null) return res.status(500).json({ error: CANDIDATES_FAILED_SENTENCE });

  const result = await readNameableContrapartes(session, schoolId, year, realizador.toLowerCase());
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return res.status(500).json({ error: CANDIDATES_FAILED_SENTENCE });
  return res.status(200).json(result.answer);
}
