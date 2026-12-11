import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../../../../lib/api-auth';
import { parseSchoolId, sendDisenoNotFound } from '../../../../../../lib/diseno/switch';
import { canLoadInformeFor, isUuid, queryValue, readInformeCaller } from '../../../../../../lib/diseno/informes/caller';
import { sendGeneralError, sendUploadRefusal } from '../../../../../../lib/diseno/informes/errors';
import { finishUpload } from '../../../../../../lib/diseno/informes/upload';

/**
 * POST /api/diseno/informes/subida/[subidaId]/terminar?schoolId=<id> (Diseño 2027, release 2): joins the pieces,
 * checks them (the size announced at the beginning, at most 20 MB, a PDF by its bytes), stores and registers the
 * whole file, and removes the pieces (lib/diseno/informes/upload.ts, `finishUpload`).
 *
 * The same check of the person as every request of an upload. Answer: `{ uploadId }`, to be named when the
 * informe is loaded (`POST /api/diseno/informes`); nothing about storage. A refusal removes the pieces: the
 * browser begins again.
 */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const schoolId = parseSchoolId(queryValue(req.query.schoolId));
  const uploadId = queryValue(req.query.subidaId);
  if (schoolId === null || !isUuid(uploadId)) return sendDisenoNotFound(res);
  if (!(await canLoadInformeFor(caller.sessionClient, schoolId))) return sendDisenoNotFound(res);

  let result;
  try {
    result = await finishUpload(createServiceRoleClient(), {
      userId: caller.userId,
      schoolId,
      uploadId: uploadId.toLowerCase(),
    });
  } catch {
    return sendGeneralError(res);
  }
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'refused') return sendUploadRefusal(res, result.code);
  if (result.kind === 'error') return sendGeneralError(res);
  return res.status(200).json({ uploadId: result.uploadId });
}
