import type { NextApiRequest, NextApiResponse } from 'next';
import { serveCombinedInforme } from '../../../../lib/diseno/tableros/informe';

/**
 * GET /api/diseno/informe-combinado/colegio?schoolId=&year= (Diseño 2027, release 3, PRD 7.2, S18): «Informe del
 * colegio», the combined informe of the whole school (`CombinedInforme` with `community_id: null`,
 * `lib/diseno/tableros/shapes.ts`). Per práctica, how many registros stand at each level 0 to 4, or that the row
 * is protected (no number at all). No name, registro, score or id of a registro or a person.
 *
 * Only for the school's overseers, while it is on: `diseno_combined_can_ask(school, null)` is asked first and
 * false is the one 404. Statuses and their order: `lib/diseno/tableros/informe.ts`.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  return serveCombinedInforme(req, res, 'colegio');
}
