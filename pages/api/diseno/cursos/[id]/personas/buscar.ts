import type { NextApiRequest, NextApiResponse } from 'next';
import { readInformeCaller } from '../../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../../lib/diseno/switch';
import { sendMethodNotAllowed } from '../../../../../../lib/diseno/contrapartes/errors';
import { SEARCH_FAILED_SENTENCE, sendColaboracionBadRequest } from '../../../../../../lib/diseno/colaboracion/errors';
import { readCollaboratorCandidates } from '../../../../../../lib/diseno/colaboracion/readers';
import { parseSearchQuery } from '../../../../../../lib/diseno/colaboracion/requests';
import type { CollaboratorCandidates } from '../../../../../../lib/diseno/colaboracion/shapes';

/**
 * GET /api/diseno/cursos/[id]/personas/buscar?q= (Diseño 2027, release 3, PRD 8.7): the search of «Agregar
 * personas», `diseno_collaborator_candidates` with the caller's own session, as `{ candidates: [{ person_id, name,
 * role, group: 'comunidad' | 'colegio' }] }` in the database's order («Tu comunidad» first, then «Tu colegio»).
 * The database matches a name or an email; an email is never in the answer.
 *
 * The database decides who searches: the person a cargo now, of a switched-on school. Everyone and everything else
 * is the one 404 (a malformed id, nobody verified, the function's NULL). A search of fewer than two characters
 * after trimming answers `{ candidates: [] }` without asking the database; more than one `q` is 400 with a
 * sentence; another method is 405; a failed read is 500 with a sentence.
 */
const METHODS = ['GET'] as const;

const NOBODY_FOUND: CollaboratorCandidates = { candidates: [] };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const disenoId = parseDisenoId(req.query.id);
  if (!disenoId) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  const search = parseSearchQuery(req.query.q);
  if (search.ok === false) return sendColaboracionBadRequest(res, search.sentence);
  if (search.value.short) return res.status(200).json(NOBODY_FOUND);

  const result = await readCollaboratorCandidates(caller.sessionClient, disenoId, search.value.query);
  if (result.kind === 'not_found') return sendDisenoNotFound(res);
  if (result.kind === 'error') return res.status(500).json({ error: SEARCH_FAILED_SENTENCE });
  return res.status(200).json(result.answer);
}
