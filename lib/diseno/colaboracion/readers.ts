/**
 * «Diseño 2027», collaborators and comments (release 3, PRD 8.7): the readers, each one database function asked
 * with the PERSON's own session (the caller forms read `auth.uid()` and decide who may read: NULL for anyone else,
 * a school that is off, or a thing that does not exist). No service client.
 *
 * Each reader answers `ok` with the typed answer, `not_found` for the function's NULL (the route's one 404), or
 * `error` for a failed call or an answer that is not of the function's form (the route's 500). None throws.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReadResult } from '../contrapartes/readers';
import {
  shapeCollaboratorCandidates,
  shapeCommentCounts,
  shapeCommentThread,
  shapeDisenoPeople,
  type CollaboratorCandidates,
  type CommentCounts,
  type CommentThread,
  type DisenoPeople,
} from './shapes';

function settle<T>(answer: { data: unknown; error: unknown }, shape: (raw: unknown) => T | null): ReadResult<T> {
  if (answer.error) return { kind: 'error' };
  if (answer.data === null || answer.data === undefined) return { kind: 'not_found' };
  const shaped = shape(answer.data);
  return shaped ? { kind: 'ok', answer: shaped } : { kind: 'error' };
}

/** `diseno_people(p_diseno_id)`: the people of a diseño, for the people who may read its legado now. */
export async function readDisenoPeople(
  sessionClient: SupabaseClient,
  disenoId: string
): Promise<ReadResult<DisenoPeople>> {
  try {
    return settle(await sessionClient.rpc('diseno_people', { p_diseno_id: disenoId }), shapeDisenoPeople);
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_collaborator_candidates(p_diseno_id, p_query)`: the search of «Agregar personas», for the person a cargo
 * only. The route asks it only for a query of at least two characters after trimming.
 */
export async function readCollaboratorCandidates(
  sessionClient: SupabaseClient,
  disenoId: string,
  query: string
): Promise<ReadResult<CollaboratorCandidates>> {
  try {
    return settle(
      await sessionClient.rpc('diseno_collaborator_candidates', { p_diseno_id: disenoId, p_query: query }),
      shapeCollaboratorCandidates
    );
  } catch {
    return { kind: 'error' };
  }
}

/** `diseno_comments(p_diseno_id, p_promesa_id)`: one thread; `promesaId` null for «Conversación del curso». */
export async function readCommentThread(
  sessionClient: SupabaseClient,
  disenoId: string,
  promesaId: string | null
): Promise<ReadResult<CommentThread>> {
  try {
    return settle(
      await sessionClient.rpc('diseno_comments', { p_diseno_id: disenoId, p_promesa_id: promesaId }),
      shapeCommentThread
    );
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_comment_counts(p_diseno_id)`: open comments per thread the caller reads, without any text. No route of
 * this part calls it; it is here, typed, for the screens of the diseño (their own route or page decides).
 */
export async function readCommentCounts(
  sessionClient: SupabaseClient,
  disenoId: string
): Promise<ReadResult<CommentCounts>> {
  try {
    return settle(await sessionClient.rpc('diseno_comment_counts', { p_diseno_id: disenoId }), shapeCommentCounts);
  } catch {
    return { kind: 'error' };
  }
}

/**
 * `diseno_can_read_comments(p_diseno_id, p_promesa_id)`: whether the caller reads, and so may write in, a thread
 * now. `yes`, `no` (false or NULL: the same for "does not exist", "off" and "not yours"), or `error`.
 */
export async function readCanComment(
  sessionClient: SupabaseClient,
  disenoId: string,
  promesaId: string | null
): Promise<'yes' | 'no' | 'error'> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_can_read_comments', {
      p_diseno_id: disenoId,
      p_promesa_id: promesaId,
    });
    if (error) return 'error';
    return data === true ? 'yes' : 'no';
  } catch {
    return 'error';
  }
}
