import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../../../lib/api-auth';
import { serveInformeFile } from '../../../../../lib/diseno/informes/serve';

/**
 * GET /api/diseno/informes/[id]/archivo (Diseño 2027, release 2): the PDF of version `id`, checked on every
 * request and every byte range (lib/diseno/informes/serve.ts). `?descargar=1` asks for the download.
 */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  await serveInformeFile(req, res, createServiceRoleClient);
}
