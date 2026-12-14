import type { NextApiRequest, NextApiResponse } from 'next';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { canLoadInformeFor, isUuid, queryValue, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { sendGeneralError } from '../../../../lib/diseno/informes/errors';
import { readProposal } from '../../../../lib/diseno/informes/proposal';

/**
 * GET /api/diseno/informes/propuesta?schoolId=&subjectKind=course&legacyCourseKey=&year=2026
 *  or ?schoolId=&subjectKind=via&area=&year=2026 (Diseño 2027, release 2): the registros proposed as the sources
 * of a subject's informe and the people proposed for it, read with the person's own session
 * (`diseno_informe_proposed_sources`, `diseno_informe_proposed_persons`).
 *
 * A person who may not load for the school now, a school that is off, a subject that cannot be loaded, a malformed
 * address: the component's one 404. Answer: `{ sources: [...], persons: [...] }` (lib/diseno/informes/proposal.ts).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  const schoolId = parseSchoolId(queryValue(req.query.schoolId));
  const kind = queryValue(req.query.subjectKind);
  const key = queryValue(req.query.legacyCourseKey);
  const area = queryValue(req.query.area);
  const yearText = queryValue(req.query.year);
  if (schoolId === null || typeof yearText !== 'string' || !/^[0-9]{4}$/.test(yearText)) return sendDisenoNotFound(res);
  let subject: { kind: 'course'; key: string } | { kind: 'via'; area: string };
  if (kind === 'course' && isUuid(key) && area === undefined) subject = { kind: 'course', key: key.toLowerCase() };
  else if (kind === 'via' && typeof area === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(area) && key === undefined) {
    subject = { kind: 'via', area };
  } else return sendDisenoNotFound(res);

  if (!(await canLoadInformeFor(caller.sessionClient, schoolId))) return sendDisenoNotFound(res);

  const result = await readProposal(caller.sessionClient, { schoolId, subject, year: Number(yearText) });
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return sendGeneralError(res);
  return res.status(200).json(result.proposal);
}
