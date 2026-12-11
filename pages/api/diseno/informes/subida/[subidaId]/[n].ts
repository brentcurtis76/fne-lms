import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../../../../lib/api-auth';
import { parseSchoolId, sendDisenoNotFound } from '../../../../../../lib/diseno/switch';
import { canLoadInformeFor, isUuid, queryValue, readInformeCaller } from '../../../../../../lib/diseno/informes/caller';
import { sendGeneralError, sendUploadRefusal } from '../../../../../../lib/diseno/informes/errors';
import {
  parsePieceNumber,
  piecesFolder,
  PIECE_MAX_BYTES,
  readAnnouncedSize,
  readBodyWithLimit,
  storePiece,
} from '../../../../../../lib/diseno/informes/upload';

/**
 * PUT /api/diseno/informes/subida/[subidaId]/[n]?schoolId=<id> (Diseño 2027, release 2): one piece of an upload,
 * the raw bytes as the body (`application/octet-stream`), n from 0 to 5, at most 4 MB.
 *
 * Every request checks again, with the person's own session, that the person may load for the school now; an
 * upload id that this person did not begin for this school is not found. A piece above 4 MB is refused while it
 * is read (nothing beyond the limit is kept). Sending a piece again replaces it.
 * Answer: `{ piece, bytes }`.
 */
export const config = { api: { bodyParser: false }, maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'PUT') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const schoolId = parseSchoolId(queryValue(req.query.schoolId));
  const uploadId = queryValue(req.query.subidaId);
  if (schoolId === null || !isUuid(uploadId)) return sendDisenoNotFound(res);
  if (!(await canLoadInformeFor(caller.sessionClient, schoolId))) return sendDisenoNotFound(res);

  let serviceClient;
  try {
    serviceClient = createServiceRoleClient();
  } catch {
    return sendGeneralError(res);
  }
  const folder = piecesFolder(caller.userId, schoolId, uploadId.toLowerCase());
  if ((await readAnnouncedSize(serviceClient, folder)) === null) return sendDisenoNotFound(res);

  const pieceNumber = parsePieceNumber(queryValue(req.query.n));
  if (pieceNumber === null) return sendUploadRefusal(res, 'bad_piece');

  const read = await readBodyWithLimit(req, PIECE_MAX_BYTES);
  if (read.ok === false) {
    if (read.reason === 'too_large') {
      res.setHeader('Connection', 'close');
      return sendUploadRefusal(res, 'piece_too_large');
    }
    return sendUploadRefusal(res, 'bad_request');
  }
  if (read.body.length === 0) return sendUploadRefusal(res, 'empty_piece');

  if (!(await storePiece(serviceClient, folder, pieceNumber, read.body))) return sendGeneralError(res);
  return res.status(200).json({ piece: pieceNumber, bytes: read.body.length });
}
