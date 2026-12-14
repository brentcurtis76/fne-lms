import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient, loggableError } from '../../../../lib/api-auth';
import { sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { dispatchDisenoNotices, newDispatchOwner } from '../../../../lib/diseno/notices/dispatch';
import { canLoadInformeFor, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import {
  INVALID_SENTENCES,
  sendGeneralError,
  sendUploadRefusal,
} from '../../../../lib/diseno/informes/errors';
import { loadInforme, parseLoadBody } from '../../../../lib/diseno/informes/upload';

/**
 * POST /api/diseno/informes (Diseño 2027, release 2): loads the informe from a registered upload.
 *
 * Body: `{ schoolId, uploadId, subjectKind ('course'|'via'), legacyCourseKey (course), area (vía), year,
 * title, coversWholeCourse, vias, authors: [{ name?, personId? }], writtenOn ('YYYY-MM-DD'),
 * sourceInstanceIds: [uuid], persons: [{ personId, include?, reason? }] }`.
 *
 * The person may load for the school now (`diseno_can_load_informe`, own session) or gets the component's 404;
 * the loading itself is `diseno_informe_load` with the PERSON'S session, which checks everything again. A refusal
 * the person can act on is a 4xx with a Spanish sentence and a `code`. Answer:
 * `{ informeId, versionId, versionNo, subjectLabel, year }`.
 *
 * After the act the notice dispatcher runs once, best effort (limit 25, 20 seconds): a failed dispatch never fails
 * the loading; what it leaves is taken by the hourly job.
 */
export const config = { maxDuration: 60 };

const DISPATCH_LIMIT = 25;
const DISPATCH_BUDGET_MS = 20_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const parsed = parseLoadBody(req.body);
  if (parsed.ok === false && 'notFound' in parsed) return sendDisenoNotFound(res);
  const schoolId = parsed.ok ? parsed.args.schoolId : 'schoolId' in parsed ? parsed.schoolId : null;
  if (schoolId === null || !(await canLoadInformeFor(caller.sessionClient, schoolId))) {
    return sendDisenoNotFound(res);
  }
  if (parsed.ok === false) {
    const code = 'code' in parsed ? parsed.code : '';
    if (Object.prototype.hasOwnProperty.call(INVALID_SENTENCES, code)) {
      return res.status(400).json({ error: INVALID_SENTENCES[code], code });
    }
    return sendUploadRefusal(res, 'bad_request');
  }

  let result;
  try {
    result = await loadInforme(caller.sessionClient, createServiceRoleClient, parsed.args, caller.userId);
  } catch {
    return sendGeneralError(res);
  }
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'refused') return res.status(result.mapped.status).json(result.mapped.body);
  if (result.kind === 'uncertain') return sendUploadRefusal(res, 'load_uncertain');

  try {
    await dispatchDisenoNotices(createServiceRoleClient(), {
      owner: newDispatchOwner('informe-load'),
      limit: DISPATCH_LIMIT,
      budgetMs: DISPATCH_BUDGET_MS,
    });
  } catch (error) {
    console.error('[diseno-informes] dispatch failed', loggableError(error));
  }

  return res.status(200).json(result.answer);
}
