/**
 * «Diseño 2027», release 3: the server's reader of the tab «Ruta» of one diseño (PRD 7.1).
 *
 * Three database functions, each asked with the CALLER's own session, never with the service client:
 *   - `diseno_ruta(p_diseno_id)` (migration 20261213100000): the map; NULL for anybody who may not read the legado
 *     of the diseño, for a school that is off and for an id that does not exist alike;
 *   - `diseno_ruta_levels(p_diseno_id)` (same migration): the 2026 levels, only the rows the database gives this
 *     caller (none for a person the setting `ruta_level_readers` leaves out);
 *   - `diseno_promesas_of(p_diseno_id)` (migration 20261213100200): the promesas of the diseño the caller may read.
 * Each is one literal call. The map is asked first: when it answers nothing, nothing else is asked. A failed call is
 * an error, never an empty answer; the route turns both into its one "not found".
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseDisenoId } from '../reader';
import { shapeRuta, shapeRutaLevels, shapeRutaPromesas } from './shapes';
import type { RutaCurso } from './shapes';

export type RutaResult = { kind: 'ok'; ruta: RutaCurso } | { kind: 'none' } | { kind: 'error' };

/** The ruta of one diseño for the caller. `disenoId` must already have passed `parseDisenoId`. */
export async function readRuta(sessionClient: SupabaseClient, disenoId: string): Promise<RutaResult> {
  if (parseDisenoId(disenoId) === null) return { kind: 'none' };
  try {
    const map = await sessionClient.rpc('diseno_ruta', { p_diseno_id: disenoId });
    if (map.error) return { kind: 'error' };
    if (map.data === null || map.data === undefined) return { kind: 'none' };

    const levels = await sessionClient.rpc('diseno_ruta_levels', { p_diseno_id: disenoId });
    if (levels.error) return { kind: 'error' };

    const promesas = await sessionClient.rpc('diseno_promesas_of', { p_diseno_id: disenoId });
    if (promesas.error) return { kind: 'error' };

    const ruta = shapeRuta(map.data, shapeRutaLevels(levels.data), shapeRutaPromesas(promesas.data));
    if (!ruta || ruta.disenoId !== disenoId) return { kind: 'error' };
    return { kind: 'ok', ruta };
  } catch {
    return { kind: 'error' };
  }
}
