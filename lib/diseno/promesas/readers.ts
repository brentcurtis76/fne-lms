/**
 * «Diseño 2027», promesas (release 3): the readers, each one database function asked with the PERSON's own session
 * (the functions read `auth.uid()` and decide who may read what: NULL for anyone else, a school that is off, or a
 * thing that does not exist). No service client.
 *
 * Each reader answers `ok` with the typed answer, `not_found` for the function's NULL (the route's one 404), or
 * `error` for a failed call or an answer that is not of the function's form (the route's 500). None throws.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReadResult } from '../contrapartes/readers';
import {
  shapePromesaForm,
  shapePromesaPeople,
  shapePromesaView,
  shapePromesasOf,
  type PromesaForm,
  type PromesaPeople,
  type PromesaView,
  type PromesasOf,
} from './shapes';

export type { ReadResult } from '../contrapartes/readers';

/** The longest search text sent (the database reads at most 100 characters). */
export const PEOPLE_QUERY_LIMIT = 100;

function settle<T>(answer: { data: unknown; error: unknown }, shape: (raw: unknown) => T | null): ReadResult<T> {
  if (answer.error) return { kind: 'error' };
  if (answer.data === null || answer.data === undefined) return { kind: 'not_found' };
  const shaped = shape(answer.data);
  return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
}

/** `diseno_promesas_of(p_diseno_id)`: the promesas of one diseño the caller may read, as the database gives them. */
export async function readPromesasOf(sessionClient: SupabaseClient, disenoId: string): Promise<ReadResult<PromesasOf>> {
  try {
    return settle(await sessionClient.rpc('diseno_promesas_of', { p_diseno_id: disenoId }), shapePromesasOf);
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_promesa_form(p_diseno_id)`: what the form needs before a promesa exists (the person a cargo only). */
export async function readPromesaForm(sessionClient: SupabaseClient, disenoId: string): Promise<ReadResult<PromesaForm>> {
  try {
    return settle(await sessionClient.rpc('diseno_promesa_form', { p_diseno_id: disenoId }), shapePromesaForm);
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_promesa_people(p_diseno_id, p_query)`: who may be named in a condición (the person a cargo only). */
export async function readPromesaPeople(
  sessionClient: SupabaseClient,
  disenoId: string,
  query: string
): Promise<ReadResult<PromesaPeople>> {
  try {
    return settle(
      await sessionClient.rpc('diseno_promesa_people', {
        p_diseno_id: disenoId,
        p_query: query.slice(0, PEOPLE_QUERY_LIMIT),
      }),
      shapePromesaPeople
    );
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_promesa_view(p_promesa_id)`: one promesa as the caller may see it, with the acts offered to the caller. */
export async function readPromesaView(sessionClient: SupabaseClient, promesaId: string): Promise<ReadResult<PromesaView>> {
  try {
    return settle(await sessionClient.rpc('diseno_promesa_view', { p_promesa_id: promesaId }), shapePromesaView);
  } catch {
    return { kind: 'error' };
  }
}
