/**
 * «Diseño 2027», release 3: the server's readers of the whole home and of the menu answer.
 *
 * Asked with the CALLER's own session, never with the service client, one literal `rpc` per database function:
 *   - `readDisenoHomeFull`: release 2's `diseno_home()` (through `readDisenoHome`, unchanged) and
 *     `diseno_home_more()`, at the same time. If either fails the whole read fails: never half a home.
 *   - `readDisenoMenu`: `diseno_menu()`, the menu's three entries in one call.
 * A failed call is an error, never an empty answer; the routes turn both into "not found".
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { readDisenoHome } from '../reader';
import { joinHome, shapeHomeMore, shapeMenu, type DisenoHomeFull, type DisenoHomeMoreRaw, type DisenoMenuEntries } from './shapes';

export type HomeFullResult = { kind: 'ok'; home: DisenoHomeFull } | { kind: 'error' };

async function readHomeMore(sessionClient: SupabaseClient): Promise<DisenoHomeMoreRaw | null> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_home_more');
    if (error) return null;
    return shapeHomeMore(data);
  } catch {
    return null;
  }
}

/** The caller's whole home: release 2's keys plus release 3's. `sessionClient` must carry the caller's own session. */
export async function readDisenoHomeFull(sessionClient: SupabaseClient): Promise<HomeFullResult> {
  try {
    const [base, more] = await Promise.all([readDisenoHome(sessionClient), readHomeMore(sessionClient)]);
    if (base.kind !== 'ok' || more === null) return { kind: 'error' };
    return { kind: 'ok', home: joinHome(base.home, more) };
  } catch {
    return { kind: 'error' };
  }
}

/** The menu's three entries for the caller; null when the call fails or answers something else. */
export async function readDisenoMenu(sessionClient: SupabaseClient): Promise<DisenoMenuEntries | null> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_menu');
    if (error) return null;
    return shapeMenu(data);
  } catch {
    return null;
  }
}
