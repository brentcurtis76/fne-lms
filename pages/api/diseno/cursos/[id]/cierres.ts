import type { NextApiRequest, NextApiResponse } from 'next';
import { readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { sendMethodNotAllowed } from '../../../../../lib/diseno/promesas/errors';
import { CIERRES_FAILED_SENTENCE } from '../../../../../lib/diseno/legado/sentences';
import { readLegadoCierres } from '../../../../../lib/diseno/legado/cierres';

/**
 * GET /api/diseno/cursos/[id]/cierres (Diseño 2027, release 4, PRD 8.5 last point; R4 contract section 5): how the
 * promesas of the previous year's diseño of the same course (or vía) closed, for a legado reader of this diseño.
 *
 * `[id]` is the diseño id, as in `/api/diseno/cursos/[id]` and as `components/gestor-nuevo/diseno/legado/Cierres.tsx`
 * sends it (the page's `disenoId`). Read only through `diseno_legado_cierres(p_diseno_id)` with the person's own
 * session; the answer is shaped key by key (`lib/diseno/legado/cierres.ts`), so only the contract's keys leave.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), then the database. A null
 * answer (absent, not a legado reader, a school that is off, no earlier year) is the one 404; a failed read is a
 * 500 with a sentence.
 */
const METHODS = ['GET'] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const disenoId = parseDisenoId(req.query.id);
  if (!disenoId) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  const result = await readLegadoCierres(caller.sessionClient, disenoId);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return res.status(500).json({ error: CIERRES_FAILED_SENTENCE });
  return res.status(200).json(result.answer);
}
