import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { sendMethodNotAllowed } from '../../../../../lib/diseno/promesas/errors';
import { addReconocimiento, badBodyAnswer, parseReconocimientoBody } from '../../../../../lib/diseno/reconocimientos/add';

/**
 * POST /api/diseno/promesas/[id]/reconocimientos (Diseño 2027, release 4, PRD 8.4; R4 contract section 5): a
 * reconocimiento on a closed promesa (`hitoKey` null or absent) or on one of its closed hitos.
 *
 * Body `{ texto, hitoKey }`: `texto` 1 to 280 characters after trimming, `hitoKey` a uuid or null; any other key is
 * refused (400). Written only through `diseno_reconocimiento_add(p_promesa_id, p_hito_key, p_texto)` with the
 * person's own session; 200 `{ reconocimiento_id }`. The database decides who may recognise: a promesa or hito not
 * closed is 409 `{ error, code: 'not_closed' }`; absent, not yours, a school that is off, not allowed (P0002) is
 * the one 404. No notice: the contract names no event for a reconocimiento.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the body (400), then the
 * database.
 */
const METHODS = ['POST'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const rawId = req.query.id;
  if (!isUuid(rawId)) return sendDisenoNotFound(res);
  const promesaId = rawId.toLowerCase();

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  const parsed = parseReconocimientoBody(req.body as unknown);
  if (parsed.ok === false) {
    const bad = badBodyAnswer(parsed.code);
    return res.status(bad.status).json(bad.body);
  }

  const result = await addReconocimiento(caller.sessionClient, promesaId, parsed.value);
  if (result.kind === 'refused') return res.status(result.answer.status).json(result.answer.body);
  return res.status(200).json({ reconocimiento_id: result.reconocimientoId });
}
