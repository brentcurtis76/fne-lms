import type { NextApiRequest, NextApiResponse } from 'next';
import { serveInformeText } from '../../../../../lib/diseno/informes/serve';

/**
 * GET /api/diseno/informes/[id]/texto (Diseño 2027, release 2): the text taken from the PDF of version `id`, for
 * FNE admins only (`diseno_informe_version_text` decides). No screen links to it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  await serveInformeText(req, res);
}
