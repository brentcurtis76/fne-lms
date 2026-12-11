/**
 * Diseño 2027, release 1: who may open «Legados» (`/diseno/legados`) and what its list holds.
 *
 * ONE rule, used by the page's getServerSideProps and by GET /api/diseno/legados alike:
 *   - an FNE admin (an active `admin` role) sees every school, with the switch;
 *   - a consultor (an active `consultor` role) sees only the schools they are assigned to that are switched on,
 *     with no switch; a consultor with none is refused;
 *   - everybody else, signed out included, is refused.
 * A refusal is "not found" for the caller; a failed lookup refuses too (fail closed).
 *
 * Where each fact comes from:
 *   - the person's roles: `user_roles` through the service client, after the caller was verified;
 *   - a consultor's schools: `auth_consultor_assigned_school_ids()` and then `diseno_school_is_on` for each,
 *     both with the consultor's OWN session (they answer only about the caller);
 *   - an admin's switch rows: the release-0 table `diseno_school_switch` with the admin's OWN session (its row
 *     rules let only an admin read it; the service role has no right on it);
 *   - school names: `schools` through the service client, only for the schools the rule already allowed.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAssignedSchoolIds } from '../consultor-assigned-schools';
import { isDisenoOnForCaller } from './switch';

export type LegadosAccess =
  | { kind: 'admin' }
  | { kind: 'consultor'; schoolIds: number[] }
  | { kind: 'none' };

export interface LegadosSchool {
  id: number;
  name: string;
  enabled: boolean;
  /** When the switch was last turned on, for a school that is on; null when unknown or off. */
  since: string | null;
}

export interface LegadosList {
  canSwitch: boolean;
  schools: LegadosSchool[];
}

export type LegadosListResult = { kind: 'ok'; list: LegadosList } | { kind: 'error' };

const NONE: LegadosAccess = { kind: 'none' };

/** The active admin / consultor roles of a verified person, through the service client. Null on failure. */
async function activeRoles(serviceClient: SupabaseClient, userId: string): Promise<Set<string> | null> {
  try {
    const { data, error } = await serviceClient
      .from('user_roles')
      .select('role_type')
      .eq('user_id', userId)
      .eq('is_active', true)
      .in('role_type', ['admin', 'consultor']);
    if (error || !Array.isArray(data)) return null;
    return new Set(data.map((row) => String((row as { role_type?: unknown }).role_type)));
  } catch {
    return null;
  }
}

/**
 * The page's rule. `userId` must come from a verified session (getApiUser / getServerSideUser), never from the
 * cookie's stored user; `sessionClient` must carry that same person's session.
 */
export async function checkLegadosAccess(params: {
  userId: string | null | undefined;
  sessionClient: SupabaseClient;
  serviceClient: SupabaseClient;
}): Promise<LegadosAccess> {
  const { userId, sessionClient, serviceClient } = params;
  if (typeof userId !== 'string' || userId === '') return NONE;

  const roles = await activeRoles(serviceClient, userId);
  if (!roles) return NONE;
  if (roles.has('admin')) return { kind: 'admin' };
  if (!roles.has('consultor')) return NONE;

  const assigned = await fetchAssignedSchoolIds(sessionClient);
  const on: number[] = [];
  for (const schoolId of assigned) {
    if (await isDisenoOnForCaller(sessionClient, schoolId)) on.push(schoolId);
  }
  return on.length > 0 ? { kind: 'consultor', schoolIds: on.sort((a, b) => a - b) } : NONE;
}

function byName(a: LegadosSchool, b: LegadosSchool): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.id - b.id;
}

async function schoolNames(serviceClient: SupabaseClient, ids: number[] | null): Promise<Map<number, string> | null> {
  try {
    let query = serviceClient.from('schools').select('id, name');
    if (ids) query = query.in('id', ids);
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return null;
    const names = new Map<number, string>();
    for (const row of data as Array<{ id?: unknown; name?: unknown }>) {
      const id = Number(row.id);
      if (Number.isSafeInteger(id) && id > 0) names.set(id, typeof row.name === 'string' ? row.name : `Colegio ${id}`);
    }
    return names;
  } catch {
    return null;
  }
}

/** The list for a person the rule admitted. Call only with an `admin` or `consultor` access. */
export async function readLegadosList(params: {
  access: Exclude<LegadosAccess, { kind: 'none' }>;
  sessionClient: SupabaseClient;
  serviceClient: SupabaseClient;
}): Promise<LegadosListResult> {
  const { access, sessionClient, serviceClient } = params;

  if (access.kind === 'consultor') {
    const names = await schoolNames(serviceClient, access.schoolIds);
    if (!names) return { kind: 'error' };
    const schools = access.schoolIds
      .filter((id) => names.has(id))
      .map((id) => ({ id, name: names.get(id) as string, enabled: true, since: null }))
      .sort(byName);
    return { kind: 'ok', list: { canSwitch: false, schools } };
  }

  const names = await schoolNames(serviceClient, null);
  if (!names) return { kind: 'error' };
  let rows: Array<{ school_id?: unknown; enabled?: unknown; enabled_at?: unknown }>;
  try {
    const { data, error } = await sessionClient.from('diseno_school_switch').select('school_id, enabled, enabled_at');
    if (error || !Array.isArray(data)) return { kind: 'error' };
    rows = data;
  } catch {
    return { kind: 'error' };
  }
  const switches = new Map<number, { enabled: boolean; since: string | null }>();
  for (const row of rows) {
    const id = Number(row.school_id);
    const enabled = row.enabled === true;
    switches.set(id, { enabled, since: enabled && typeof row.enabled_at === 'string' ? row.enabled_at : null });
  }
  const schools = [...names.entries()]
    .map(([id, name]) => ({ id, name, enabled: switches.get(id)?.enabled ?? false, since: switches.get(id)?.since ?? null }))
    .sort(byName);
  return { kind: 'ok', list: { canSwitch: true, schools } };
}
