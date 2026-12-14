import type { NextApiRequest, NextApiResponse } from 'next';
import { serveCombinedInforme } from '../../../../lib/diseno/tableros/informe';

/**
 * GET /api/diseno/informe-combinado/comunidad?schoolId=&communityId=&year= (Diseño 2027, release 3, PRD 7.2, S18):
 * «Informe de mi comunidad», the combined informe of one community of a school (`CombinedInforme`,
 * `lib/diseno/tableros/shapes.ts`). Per práctica, how many registros of the community's people stand at each level
 * 0 to 4, or that the row is protected (no number at all). No name, registro, score or id of a registro or a person.
 *
 * For the school's overseers, the community's lider_comunidad and the lider_generacion of its generation, while the
 * school is on: `diseno_combined_can_ask(school, community)` is asked first and false is the one 404 (a malformed
 * community id is the same 404). Statuses and their order: `lib/diseno/tableros/informe.ts`.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  return serveCombinedInforme(req, res, 'comunidad');
}
