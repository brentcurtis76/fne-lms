/**
 * «Diseño 2027», the combined informe (release 3, PRD 7.2, S18): the one way both of its routes answer.
 *
 * Order: the method (405), the school id's and the community id's form (404), the verified person (404), the year's
 * form (400 with a sentence), then `diseno_combined_can_ask` FIRST: false is the one 404 and nothing else is called
 * for a person who may not (not even the design year). Then the registro year (`resolveRegistroYear`) and
 * `diseno_combined_counts`. A failed read is 500 with a sentence.
 *
 * The informe counts the registros of the year BEFORE the diseño's year (Diseño 2027 counts 2026): a year the
 * request names is kept as it is; when none is named, it is `diseno_design_year()` minus one.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextApiRequest, NextApiResponse } from 'next';
import { readDesignYear } from '../contrapartes/readers';
import { isUuid, queryValue, readInformeCaller } from '../informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../switch';
import {
  INFORME_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosBadRequest,
  sendTablerosFailed,
} from './errors';
import { parseRequestYear, readCombinedCanAsk, readCombinedInforme } from './readers';

const METHODS = ['GET'] as const;

/**
 * The registro year the combined informe counts: the year named, as it is; when none is named, the design year
 * minus one. Null when the design year cannot be read. Both the JSON routes and the PDF route use it.
 */
export async function resolveRegistroYear(
  sessionClient: SupabaseClient,
  named: number | undefined
): Promise<number | null> {
  if (named !== undefined) return named;
  const designYear = await readDesignYear(sessionClient);
  return designYear === null ? null : designYear - 1;
}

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

  const year = await resolveRegistroYear(session, named);
  if (year === null) return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);

  const result = await readCombinedInforme(session, schoolId, communityId, year);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);
  res.status(200).json(result.answer);
}
