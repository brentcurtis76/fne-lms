/**
 * «Diseño 2027», the informes (release 2): who is asking, and whether that person may load for a school now.
 *
 * Every route of the informes reads the verified person (`requireVerifiedCaller`, which asks the auth server on
 * every request) and that person's own database session. Nobody signed in, a forced password change, a failure to
 * read the session: all are `null`, and the route answers the component's one not-found answer.
 *
 * Server only.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApiSupabaseClient, requireVerifiedCaller } from '../../api-auth';

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a string in the form of a uuid. Everything taken from an address or a body passes here first. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_FORM.test(value);
}

/** The first value of a query parameter, or undefined. */
export function queryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface InformeCaller {
  userId: string;
  sessionClient: SupabaseClient;
}

/** The verified person and their own session, or null for anyone who is not a verified person. */
export async function readInformeCaller(req: NextApiRequest, res: NextApiResponse): Promise<InformeCaller | null> {
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user || !isUuid(caller.user.id)) return null;
    const sessionClient = await createApiSupabaseClient(req, res);
    return { userId: caller.user.id.toLowerCase(), sessionClient };
  } catch {
    return null;
  }
}

/**
 * `diseno_can_load_informe` with the person's own session: true only for an active admin or a consultor assigned
 * to the school, while the school is on. Any error, throw or other value is false.
 */
export async function canLoadInformeFor(sessionClient: SupabaseClient, schoolId: number): Promise<boolean> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_can_load_informe', { p_school_id: schoolId });
    return !error && data === true;
  } catch {
    return false;
  }
}
