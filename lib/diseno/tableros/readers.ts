/**
 * «Diseño 2027», the two boards and the combined informe (release 3): the readers, each one database function asked
 * with the PERSON's own session (the functions read `auth.uid()` and decide who may read). No service client. One
 * literal `rpc` name per function.
 *
 * Each reader answers `ok` with the typed answer, `not_found` (the route's one 404) or `error` (the route's 500).
 * None throws.
 *
 * The year: when the request names none, the year is `diseno_design_year()` (the contrapartes routes' own
 * `resolveYear`, imported); the community board leaves it to the function's own default.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  shapeColegioBoard,
  shapeCombinedCommunities,
  shapeCombinedInforme,
  shapeComunidadBoard,
  type ColegioBoard,
  type CombinedCommunities,
  type CombinedInforme,
  type ComunidadBoard,
} from './shapes';

export { parseRequestYear, resolveYear } from '../contrapartes/readers';

export type ReadResult<T> = { kind: 'ok'; answer: T } | { kind: 'not_found' } | { kind: 'error' };

/**
 * `diseno_community_board(p_year)`: the caller's communities in switched-on schools. A caller with none (the
 * function's `comunidades: []`) is `not_found`: there is no board to show.
 */
export async function readComunidadBoard(
  sessionClient: SupabaseClient,
  year: number | undefined
): Promise<ReadResult<ComunidadBoard>> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_community_board', { p_year: year ?? null });
    if (error) return { kind: 'error' };
    const shaped = shapeComunidadBoard(data);
    if (!shaped) return { kind: 'error' };
    return shaped.comunidades.length === 0 ? { kind: 'not_found' } : { kind: 'ok', answer: shaped };
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_board_counts(p_school_id, p_year)`: the school board, numbers only. The function's `P0002` (not an
 * overseer, a school that is off or does not exist) is `not_found`.
 */
export async function readColegioBoard(
  sessionClient: SupabaseClient,
  schoolId: number,
  year: number
): Promise<ReadResult<ColegioBoard>> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_board_counts', { p_school_id: schoolId, p_year: year });
    if (error) {
      const code = (error as { code?: unknown }).code;
      return code === 'P0002' ? { kind: 'not_found' } : { kind: 'error' };
    }
    const shaped = shapeColegioBoard(data, schoolId, year);
    return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_combined_can_ask(p_school_id, p_community_id)`: whether the caller may ask the combined informe of a
 * school (community null) or of one of its communities. `yes`; `no` (false or anything else: the same for "does
 * not exist", "off" and "not yours"); `error`.
 */
export async function readCombinedCanAsk(
  sessionClient: SupabaseClient,
  schoolId: number,
  communityId: string | null
): Promise<'yes' | 'no' | 'error'> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_combined_can_ask', {
      p_school_id: schoolId,
      p_community_id: communityId,
    });
    if (error) return 'error';
    return data === true ? 'yes' : 'no';
  } catch {
    return 'error';
  }
}

/** `diseno_combined_counts(p_school_id, p_year, p_community_id)`: per práctica, the registros at each level. */
export async function readCombinedInforme(
  sessionClient: SupabaseClient,
  schoolId: number,
  communityId: string | null,
  year: number
): Promise<ReadResult<CombinedInforme>> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_combined_counts', {
      p_school_id: schoolId,
      p_year: year,
      p_community_id: communityId,
    });
    if (error) return { kind: 'error' };
    const shaped = shapeCombinedInforme(data, schoolId, communityId, year);
    return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_combined_communities(p_school_id)`: the communities of a school the caller may ask the informe of. */
export async function readCombinedCommunities(
  sessionClient: SupabaseClient,
  schoolId: number
): Promise<ReadResult<CombinedCommunities>> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_combined_communities', { p_school_id: schoolId });
    if (error) return { kind: 'error' };
    const shaped = shapeCombinedCommunities(data, schoolId);
    return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
