import type { NextApiRequest, NextApiResponse } from 'next';
import { queryValue, readInformeCaller } from '../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../lib/diseno/switch';
import {
  COMUNIDAD_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosBadRequest,
  sendTablerosFailed,
} from '../../../lib/diseno/tableros/errors';
import { parseRequestYear, readComunidadBoard } from '../../../lib/diseno/tableros/readers';

/**
 * GET /api/diseno/comunidad?year= (Diseño 2027, release 3, PRD 9 screen 12): «Diseño 2027 de mi comunidad», the
 * community board of the caller, `diseno_community_board` with the caller's own session, passed through typed
 * (`ComunidadBoard`, `lib/diseno/tableros/shapes.ts`): per community, the courses and vías of its people with their
 * promesas from «Prometida» on (numbers by state, and the promesas the caller may read), the diseño's id only where
 * the database gives it, and whether the caller may ask «Informe de mi comunidad».
 *
 * The database decides everything: which communities (switched-on schools only), which promesas, which ids. A
 * person with no community board (no community, or only in schools that are off) gets the one 404, as does anybody
 * not verified. Another method is 405; a year that is not a year is 400 with a sentence; a failed read is 500 with a
 * sentence. With no year named, the function's own default (`diseno_design_year()`) applies.
 */
const METHODS = ['GET'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  if (Array.isArray(req.query.year)) return sendTablerosBadRequest(res, YEAR_SENTENCE);
  const year = parseRequestYear(queryValue(req.query.year));
  if (year === null) return sendTablerosBadRequest(res, YEAR_SENTENCE);

  const result = await readComunidadBoard(caller.sessionClient, year);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendTablerosFailed(res, COMUNIDAD_FAILED_SENTENCE);
  return res.status(200).json(result.answer);
}
