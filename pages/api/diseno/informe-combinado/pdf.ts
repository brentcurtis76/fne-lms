import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, queryValue, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';
import {
  INFORME_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendMethodNotAllowed,
  sendTablerosBadRequest,
  sendTablerosFailed,
} from '../../../../lib/diseno/tableros/errors';
import { parseRequestYear, readCombinedCanAsk, readCombinedInforme } from '../../../../lib/diseno/tableros/readers';
import { resolveRegistroYear } from '../../../../lib/diseno/tableros/informe';
import { combinedInformeFileName, makeCombinedInformePdf, type CombinedScope } from '../../../../lib/diseno/tableros/pdf';

/**
 * GET /api/diseno/informe-combinado/pdf?ambito=colegio|comunidad&schoolId=&communityId=&year= (Diseño 2027,
 * release 3, PRD 7.2 «Downloadable as PDF», S18): the combined informe as a PDF attachment.
 *
 * `ambito=colegio` is «Informe del colegio» (no `communityId`: one given is refused); `ambito=comunidad` is «Informe
 * de mi comunidad» (`communityId` required). The informe is read through the SAME readers as the two JSON routes
 * (`lib/diseno/tableros/informe.ts`), in the same order, so every refusal is theirs: the method (405), the school
 * id's and the community id's form (404), the verified person (404), the year's form (400), then
 * `diseno_combined_can_ask` FIRST: anything but true is the one 404 and nothing else is called. Then the registro
 * year (`resolveRegistroYear`: the year named, or the design year minus one) and `diseno_combined_counts`. A failed
 * read, or a document that cannot be made, is 500 with the informe's sentence. Only a 200 carries the PDF's headers.
 *
 * The file's name holds the informe and the year only (no person's, school's or community's name). The document
 * prints what the JSON answer holds: no name, course, registro or score (`lib/diseno/tableros/pdf.ts`).
 */
const METHODS = ['GET'] as const;

/** One value of a query key: undefined when absent or given more than once. */
const single = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? undefined : value);

const scopeOf = (value: string | undefined): CombinedScope | null =>
  value === 'colegio' || value === 'comunidad' ? value : null;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);

  const scope = scopeOf(single(req.query.ambito));
  if (scope === null) return sendDisenoNotFound(res);
  const schoolId = parseSchoolId(single(req.query.schoolId));
  if (schoolId === null) return sendDisenoNotFound(res);
  let communityId: string | null = null;
  if (scope === 'comunidad') {
    const raw = single(req.query.communityId);
    if (!isUuid(raw)) return sendDisenoNotFound(res);
    communityId = raw.toLowerCase();
  } else if (req.query.communityId !== undefined) {
    return sendDisenoNotFound(res);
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

  let bytes: Buffer;
  try {
    bytes = await makeCombinedInformePdf(result.answer, scope);
  } catch {
    return sendTablerosFailed(res, INFORME_FAILED_SENTENCE);
  }
  const fileName = combinedInformeFileName(scope, result.answer.year);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', bytes.length);
  res.status(200).end(bytes);
}
