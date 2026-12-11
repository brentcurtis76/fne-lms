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

/* ------------------------------------------------------------------------------------------------------------
 * Release 2: «Legados» of ONE school (`/diseno/legados/<school id>`), for those who load informes.
 *
 * Read only through `diseno_legados_school(p_school_id)` with the person's OWN session: it answers for an FNE
 * admin, or a consultor assigned to the school, while the school is switched on, and NULL for everybody and
 * everything else (signed out, not a loader, school off, unknown school). The answer is passed on with the
 * function's own keys, and only the keys listed below: anything else the function might add later is dropped.
 * The function never names a stored file, an upload, a level, a score or registro content.
 * ---------------------------------------------------------------------------------------------------------- */

export type LegadoState = 'sin_legado' | 'cargado' | 'entregado';

/** The current version of a subject's informe. */
export interface LegadoCurrent {
  version_id: string;
  version_no: number | null;
  title: string;
  authors: string[];
  written_on: string | null;
  covers_whole_course: boolean;
  vias: string[];
  loaded_by_name: string | null;
  loaded_at: string | null;
}

/** An earlier or withdrawn version (FNE admins only). */
export interface LegadoEarlier {
  version_id: string;
  version_no: number | null;
  title: string;
  loaded_by_name: string | null;
  loaded_at: string | null;
  withdrawn_at: string | null;
  withdrawn_by_name: string | null;
  withdraw_reason: string | null;
}

/** One course or school vía of 2026 (or a course that opens in the design year, which cannot be loaded). */
export interface LegadoSubject {
  subject_kind: 'course' | 'via';
  legacy_course_key: string | null;
  course_year_id: string | null;
  area: string | null;
  subject_label: string;
  loadable: boolean;
  informe_id: string | null;
  state: LegadoState;
  delivered_to: string[];
  current: LegadoCurrent | null;
  /** Null for a consultor, and for an admin when the subject has no informe. */
  earlier: LegadoEarlier[] | null;
}

export interface LegadosSchoolAnswer {
  school_id: number;
  year: number;
  subjects: LegadoSubject[];
}

export type LegadosSchoolResult = { kind: 'ok'; answer: LegadosSchoolAnswer } | { kind: 'not_found' } | { kind: 'error' };

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function wholeOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function names(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function shapeCurrent(raw: unknown): LegadoCurrent | null {
  if (!isRecord(raw) || typeof raw.version_id !== 'string') return null;
  return {
    version_id: raw.version_id,
    version_no: wholeOrNull(raw.version_no),
    title: typeof raw.title === 'string' ? raw.title : '',
    authors: names(raw.authors),
    written_on: textOrNull(raw.written_on),
    covers_whole_course: raw.covers_whole_course === true,
    vias: names(raw.vias),
    loaded_by_name: textOrNull(raw.loaded_by_name),
    loaded_at: textOrNull(raw.loaded_at),
  };
}

function shapeEarlier(raw: unknown): LegadoEarlier[] | null {
  if (!Array.isArray(raw)) return null;
  const out: LegadoEarlier[] = [];
  for (const row of raw) {
    if (!isRecord(row) || typeof row.version_id !== 'string') continue;
    out.push({
      version_id: row.version_id,
      version_no: wholeOrNull(row.version_no),
      title: typeof row.title === 'string' ? row.title : '',
      loaded_by_name: textOrNull(row.loaded_by_name),
      loaded_at: textOrNull(row.loaded_at),
      withdrawn_at: textOrNull(row.withdrawn_at),
      withdrawn_by_name: textOrNull(row.withdrawn_by_name),
      withdraw_reason: textOrNull(row.withdraw_reason),
    });
  }
  return out;
}

function shapeSubject(raw: unknown): LegadoSubject | null {
  if (!isRecord(raw)) return null;
  const kind = raw.subject_kind;
  if (kind !== 'course' && kind !== 'via') return null;
  const state: LegadoState = raw.state === 'cargado' ? 'cargado' : raw.state === 'entregado' ? 'entregado' : 'sin_legado';
  return {
    subject_kind: kind,
    legacy_course_key: textOrNull(raw.legacy_course_key),
    course_year_id: textOrNull(raw.course_year_id),
    area: textOrNull(raw.area),
    subject_label: typeof raw.subject_label === 'string' && raw.subject_label !== '' ? raw.subject_label : '-',
    loadable: raw.loadable === true,
    informe_id: textOrNull(raw.informe_id),
    state,
    delivered_to: names(raw.delivered_to),
    current: shapeCurrent(raw.current),
    earlier: shapeEarlier(raw.earlier),
  };
}

/** The function's answer with its own keys and only the known ones; null for anything that is not an object. */
export function shapeLegadosSchool(raw: unknown, schoolId: number): LegadosSchoolAnswer | null {
  if (!isRecord(raw)) return null;
  const subjects = Array.isArray(raw.subjects)
    ? raw.subjects.map(shapeSubject).filter((row): row is LegadoSubject => row !== null)
    : [];
  return {
    school_id: wholeOrNull(raw.school_id) ?? schoolId,
    year: wholeOrNull(raw.year) ?? 2026,
    subjects,
  };
}

/**
 * «Legados» of one school through `diseno_legados_school` with the person's own session. NULL is "not found"
 * (the one answer for every refusal); an error or an answer of another form is an error.
 */
export async function readLegadosSchool(sessionClient: SupabaseClient, schoolId: number): Promise<LegadosSchoolResult> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_legados_school', { p_school_id: schoolId });
    if (error) return { kind: 'error' };
    if (data === null || data === undefined) return { kind: 'not_found' };
    const answer = shapeLegadosSchool(data, schoolId);
    return answer ? { kind: 'ok', answer } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** One school's name through the service client, for a person the rule already admitted. Null on failure. */
export async function readSchoolName(serviceClient: SupabaseClient, schoolId: number): Promise<string | null> {
  const found = await schoolNames(serviceClient, [schoolId]);
  if (!found) return null;
  return found.get(schoolId) ?? `Colegio ${schoolId}`;
}
