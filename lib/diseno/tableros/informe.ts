/**
 * «Diseño 2027», the combined informe (release 3, PRD 7.2, S18): the one way both of its routes answer.
 *
 * Order: the method (405), the school id's and the community id's form (404), the verified person (404), the year's
 * form (400 with a sentence), then `diseno_combined_can_ask` FIRST: false is the one 404 and nothing else is called
 * for a person who may not (not even the design year). Then the year (when none is named, `diseno_design_year()`)
 * and `diseno_combined_counts`. A failed read is 500 with a sentence.
 *
 * Server only.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, queryValue, readInformeCaller } from '../informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../switch';
import {
  INFORME_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosBadRequest,
  sendTablerosFailed,
} from './errors';
import { parseRequestYear, readCombinedCanAsk, readCombinedInforme, resolveYear } from './readers';

const METHODS = ['GET'] as const;

/** One value of a query key: undefined when absent or given more than once. */
const single = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? undefined : value);

/**
 * Serve the combined informe of a school (`scope: 'colegio'`, the school row) or of one community of it
 * (`scope: 'comunidad'`, `communityId` from the address).
 */
export async function serveCombinedInforme(
  req: NextApiRequest,
  res: NextApiResponse,
  scope: 'colegio' | 'comunidad'
): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const schoolId = parseSchoolId(single(req.query.schoolId));
  if (schoolId === null) return sendDisenoNotFound(res);
  let communityId: string | null = null;
  if (scope === 'comunidad') {
    const raw = single(req.query.communityId);
    if (!isUuid(raw)) return sendDisenoNotFound(res);
    communityId = raw.toLowerCase();
  }

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (Array.isArray(req.query.year)) return sendTablerosBadRequest(res, YEAR_SENTENCE);
  const named = parseRequestYear(queryValue(req.query.year));
  if (named === null) return sendTablerosBadRequest(res, YEAR_SENTENCE);

  const may = await readCombinedCanAsk(session, schoolId, communityId);
  if (may === 'no') return sendDisenoNotFound(res);
  if (may === 'error') return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);

  const year = await resolveYear(session, named);
  if (year === null) return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);

  const result = await readCombinedInforme(session, schoolId, communityId, year);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);
  res.status(200).json(result.answer);
}
