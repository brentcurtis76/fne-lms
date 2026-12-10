/**
 * «Diseño 2027», the ground (release 1): the one door of every route in `pages/api/school/diseno-2027/`.
 *
 * In this order, and nothing else is called before a step passes:
 * 1. the school named by the request (`school_id` in the query for GET, in the body otherwise);
 * 2. the switch, asked with the CALLER's session (`isDisenoOnForCaller`): off, not tied, signed out or an
 *    error all answer 404, so "off" and "not yours" look the same;
 * 3. the signed-in person;
 * 4. their reach on that school: admin, its equipo directivo, or a consultor assigned to it read; only the
 *    first two write. Anyone else, and a reader on a write route, gets the same 404.
 * A method the route does not serve also answers 404.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApiSupabaseClient, createServiceRoleClient, getApiUser } from '@/lib/api-auth';
import { hasDirectivoPermissionForSchool, isFullDirectivoScope } from '@/lib/permissions/directivo';
import { isDisenoOnForCaller, parseSchoolId, sendDisenoNotFound } from '@/lib/diseno/switch';

export interface GroundCaller {
  schoolId: number;
  userId: string;
  canWrite: boolean;
  session: SupabaseClient;
  /** Created only after every check passed. */
  service: () => SupabaseClient;
}

export async function openGroundRoute(
  req: NextApiRequest,
  res: NextApiResponse,
  opts: { methods: readonly string[]; write: boolean }
): Promise<GroundCaller | null> {
  const method = (req.method ?? '').toUpperCase();
  const raw = method === 'GET' ? req.query?.school_id : (req.body as any)?.school_id;
  const schoolId = parseSchoolId(raw);
  if (schoolId === null) {
    sendDisenoNotFound(res);
    return null;
  }

  let session: SupabaseClient;
  try {
    session = (await createApiSupabaseClient(req, res)) as SupabaseClient;
  } catch {
    sendDisenoNotFound(res);
    return null;
  }
  if (!(await isDisenoOnForCaller(session, schoolId))) {
    sendDisenoNotFound(res);
    return null;
  }
  if (!opts.methods.includes(method)) {
    sendDisenoNotFound(res);
    return null;
  }

  const { user } = await getApiUser(req, res);
  if (!user) {
    sendDisenoNotFound(res);
    return null;
  }

  let serviceClient: SupabaseClient | null = null;
  const service = () => {
    if (!serviceClient) serviceClient = createServiceRoleClient();
    return serviceClient;
  };

  const permission = await hasDirectivoPermissionForSchool(service(), user.id, schoolId);
  if (!permission.hasPermission) {
    sendDisenoNotFound(res);
    return null;
  }
  const canWrite = isFullDirectivoScope(permission);
  if (opts.write && !canWrite) {
    sendDisenoNotFound(res);
    return null;
  }
  return { schoolId, userId: user.id, canWrite, session, service };
}
