/**
 * «Diseño 2027», contrapartes (release 3): the readers, each one database function asked with the PERSON's own
 * session (the caller forms read `auth.uid()` and decide who may read: NULL for anyone else, a school that is off,
 * or a thing that does not exist). No service client.
 *
 * Each reader answers `ok` with the typed answer, `not_found` for the function's NULL (the route's one 404), or
 * `error` for a failed call or an answer that is not of the function's form (the route's 500). None throws.
 *
 * The year: when the request names none, the year is `diseno_design_year()`, asked as release 2's school routes
 * ask it (`pages/api/school/diseno-2027/year.ts`, `prepare.ts`); never a year of this file's own.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  shapeContraparteView,
  shapeContrapartesSchool,
  shapeNameableContrapartes,
  type ContraparteView,
  type ContrapartesSchool,
  type NameableContrapartes,
} from './shapes';

export type ReadResult<T> = { kind: 'ok'; answer: T } | { kind: 'not_found' } | { kind: 'error' };

/**
 * A year as a request names it: absent (or an empty query value) is `undefined` (the design year applies); a
 * whole number of four digits, as a number or a string of digits, is that number; anything else is `null` (400).
 * Whether the year is one the component has is the database's to say.
 */
export function parseRequestYear(raw: unknown): number | undefined | null {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 1000 && raw <= 9999 ? raw : null;
  if (typeof raw === 'string' && /^[1-9][0-9]{3}$/.test(raw)) return Number(raw);
  return null;
}

/** `diseno_design_year()` with the person's session: the year being prepared, or null on any failure. */
export async function readDesignYear(sessionClient: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_design_year');
    return !error && typeof data === 'number' && Number.isSafeInteger(data) ? data : null;
  } catch {
    return null;
  }
}

/** The year named, or the design year when none is named; null when the design year cannot be read. */
export async function resolveYear(sessionClient: SupabaseClient, named: number | undefined): Promise<number | null> {
  return named === undefined ? readDesignYear(sessionClient) : named;
}

function settle<T>(answer: { data: unknown; error: unknown }, shape: (raw: unknown) => T | null): ReadResult<T> {
  if (answer.error) return { kind: 'error' };
  if (answer.data === null || answer.data === undefined) return { kind: 'not_found' };
  const shaped = shape(answer.data);
  return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
}

/** `diseno_contraparte_view(p_diseno_id)`: who the contraparte of one diseño is now, and the choice to make. */
export async function readContraparteView(
  sessionClient: SupabaseClient,
  disenoId: string
): Promise<ReadResult<ContraparteView>> {
  try {
    return settle(await sessionClient.rpc('diseno_contraparte_view', { p_diseno_id: disenoId }), shapeContraparteView);
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_contrapartes_school(p_school_id, p_year)`: the tab «Contrapartes» of the school board. */
export async function readContrapartesSchool(
  sessionClient: SupabaseClient,
  schoolId: number,
  year: number
): Promise<ReadResult<ContrapartesSchool>> {
  try {
    return settle(
      await sessionClient.rpc('diseno_contrapartes_school', { p_school_id: schoolId, p_year: year }),
      shapeContrapartesSchool
    );
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_contraparte_candidates(p_school_id, p_year, p_realizador_id)`: who may be named contraparte of a person
 * a cargo. Not NULL only for an active equipo directivo of a switched-on school or an FNE admin, and a person a
 * cargo of the school and year: the same people the assign act admits, so the assign route asks it first.
 */
export async function readNameableContrapartes(
  sessionClient: SupabaseClient,
  schoolId: number,
  year: number,
  realizadorId: string
): Promise<ReadResult<NameableContrapartes>> {
  try {
    return settle(
      await sessionClient.rpc('diseno_contraparte_candidates', {
        p_school_id: schoolId,
        p_year: year,
        p_realizador_id: realizadorId,
      }),
      shapeNameableContrapartes
    );
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_is_a_cargo(p_diseno_id)`: whether the caller is the person a cargo of the diseño now, in a school that is
 * on. `yes`, `no` (false or NULL: the same for "does not exist", "off" and "not yours"), or `error`.
 */
export async function readIsACargo(sessionClient: SupabaseClient, disenoId: string): Promise<'yes' | 'no' | 'error'> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_is_a_cargo', { p_diseno_id: disenoId });
    if (error) return 'error';
    return data === true ? 'yes' : 'no';
  } catch {
    return 'error';
  }
}
