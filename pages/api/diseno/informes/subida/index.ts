import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../../../lib/api-auth';
import { parseSchoolId, sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { canLoadInformeFor, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { sendGeneralError, sendUploadRefusal } from '../../../../../lib/diseno/informes/errors';
import {
  beginUpload,
  FILE_MAX_BYTES,
  parseAnnouncedSize,
  PIECE_MAX_BYTES,
  PIECE_MAX_NUMBER,
} from '../../../../../lib/diseno/informes/upload';

/**
 * POST /api/diseno/informes/subida `{ schoolId, size }` (Diseño 2027, release 2): begins an upload in pieces.
 *
 * Only a person who may load informes for that school now (`diseno_can_load_informe`, asked with the person's own
 * session: an active admin, or a consultor assigned to the school, while it is on); anyone else, and every other
 * method, gets the component's one 404. The size must be 1 byte to 20 MB. The server makes the upload id.
 * Answer: `{ uploadId, pieceMaxBytes, maxPieces }`; nothing about storage.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { schoolId?: unknown; size?: unknown };
  const schoolId = parseSchoolId(body.schoolId);
  if (schoolId === null) return sendDisenoNotFound(res);
  if (!(await canLoadInformeFor(caller.sessionClient, schoolId))) return sendDisenoNotFound(res);

  const size = parseAnnouncedSize(body.size);
  if (size === null) return sendUploadRefusal(res, 'bad_size');

  let uploadId: string | null;
  try {
    uploadId = await beginUpload(createServiceRoleClient(), { userId: caller.userId, schoolId, size });
  } catch {
    uploadId = null;
  }
  if (!uploadId) return sendGeneralError(res);

  return res.status(200).json({
    uploadId,
    pieceMaxBytes: PIECE_MAX_BYTES,
    maxPieces: PIECE_MAX_NUMBER + 1,
    maxBytes: FILE_MAX_BYTES,
  });
}
