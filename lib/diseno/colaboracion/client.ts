/**
 * Diseño 2027, release 3: the browser's quiet fetchers for the people of a diseño and its comments (PRD 8.7).
 *
 * The routes (`pages/api/diseno/cursos/[id]/personas*`, `.../comentarios`, `pages/api/diseno/comentarios/*`) decide
 * everything: who may add, remove, leave, write or resolve, and what a deleted comment keeps back. These fetchers only
 * carry the answer, as `lib/diseno/contrapartes/client.ts` does: they never throw, never show a toast, never log.
 * Results: `ok`, `not_found` (the route's one 404), `refused` (400 or 409 with the route's own sentence), `failed`.
 * Only types are imported from the server's shapes.
 */
import type {
  AddAnswer,
  CollaboratorCandidate,
  CollaboratorCandidates,
  CommentPart,
  CommentThread,
  DeleteAnswer,
  DisenoCollaborator,
  DisenoComment,
  DisenoPeople,
  DisenoPerson,
  EditAnswer,
  RemoveAnswer,
  ResolveAnswer,
  SchoolRole,
  WriteAnswer,
} from './shapes';
import { isRow, requestDiseno } from '../contrapartes/client';
import type { DisenoClientResult } from '../contrapartes/client';

export type { DisenoClientResult } from '../contrapartes/client';

/** The search asks nothing under this many characters (the route answers nothing under it either). */
export const SEARCH_MIN_LENGTH = 2;

const ROLES: readonly SchoolRole[] = ['equipo_directivo', 'lider_comunidad', 'lider_generacion', 'docente', 'consultor', 'admin'];
const PARTS: readonly CommentPart[] = ['niveles', 'fecha_evidencia', 'condicion', 'hito'];

const course = (disenoId: string) => `/api/diseno/cursos/${encodeURIComponent(disenoId)}`;
export const personasApi = (disenoId: string) => `${course(disenoId)}/personas`;
export const personaApi = (disenoId: string, personId: string) => `${personasApi(disenoId)}/${encodeURIComponent(personId)}`;
export const buscarApi = (disenoId: string, q: string) => `${personasApi(disenoId)}/buscar?q=${encodeURIComponent(q)}`;
export const comentariosApi = (disenoId: string, promesaId?: string | null) =>
  `${course(disenoId)}/comentarios${promesaId ? `?promesa=${encodeURIComponent(promesaId)}` : ''}`;
export const comentarioApi = (commentId: string) => `/api/diseno/comentarios/${encodeURIComponent(commentId)}`;
export const resolverApi = (commentId: string) => `${comentarioApi(commentId)}/resolver`;

const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const role = (value: unknown): SchoolRole | null => ROLES.find((r) => r === value) ?? null;
const strings = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null;

function person(raw: unknown): DisenoPerson | null {
  if (!isRow(raw)) return null;
  const id = str(raw.person_id);
  return id ? { person_id: id, name: str(raw.name) ?? 'Sin nombre', role: role(raw.role) } : null;
}

function collaborator(raw: unknown): DisenoCollaborator | null {
  const p = person(raw);
  return p && isRow(raw) ? { ...p, added_at: str(raw.added_at) ?? '' } : null;
}

export function readPeople(body: unknown): DisenoPeople | null {
  if (!isRow(body) || !str(body.diseno_id) || !Array.isArray(body.collaborators)) return null;
  if (body.subject_kind !== 'course' && body.subject_kind !== 'via') return null;
  return {
    diseno_id: body.diseno_id as string,
    subject_kind: body.subject_kind,
    subject_label: str(body.subject_label) ?? '',
    a_cargo: person(body.a_cargo),
    contraparte: person(body.contraparte),
    collaborators: body.collaborators.map(collaborator).filter((c): c is DisenoCollaborator => c !== null),
    can_manage: body.can_manage === true,
    can_leave: body.can_leave === true,
  };
}

function candidate(raw: unknown): CollaboratorCandidate | null {
  const p = person(raw);
  if (!p || !isRow(raw) || (raw.group !== 'comunidad' && raw.group !== 'colegio')) return null;
  return { ...p, group: raw.group };
}

export function readCandidates(body: unknown): CollaboratorCandidates | null {
  if (!isRow(body) || !Array.isArray(body.candidates)) return null;
  return { candidates: body.candidates.map(candidate).filter((c): c is CollaboratorCandidate => c !== null) };
}

function comment(raw: unknown): DisenoComment | null {
  if (!isRow(raw)) return null;
  const id = str(raw.comment_id);
  if (!id) return null;
  const deleted = raw.deleted === true;
  return {
    comment_id: id,
    author_name: str(raw.author_name) ?? 'Sin nombre',
    mine: raw.mine === true,
    // A deleted comment's text is never kept, whatever came.
    body: deleted ? null : str(raw.body),
    deleted,
    part: PARTS.find((p) => p === raw.part) ?? null,
    part_key: str(raw.part_key),
    reply_to: str(raw.reply_to),
    created_at: str(raw.created_at) ?? '',
    edited_at: str(raw.edited_at),
    resolved_at: str(raw.resolved_at),
    resolved_by_name: str(raw.resolved_by_name),
  };
}

export function readThread(body: unknown): CommentThread | null {
  if (!isRow(body) || !str(body.diseno_id) || !Array.isArray(body.comments)) return null;
  return {
    diseno_id: body.diseno_id as string,
    promesa_id: str(body.promesa_id),
    can_write: body.can_write === true,
    can_resolve: body.can_resolve === true,
    comments: body.comments.map(comment).filter((c): c is DisenoComment => c !== null),
  };
}

function readAdd(body: unknown): AddAnswer | null {
  if (!isRow(body) || !str(body.diseno_id)) return null;
  const added = strings(body.added);
  const skipped = strings(body.skipped);
  return added && skipped ? { diseno_id: body.diseno_id as string, added, skipped } : null;
}

function readRemove(body: unknown): RemoveAnswer | null {
  if (!isRow(body) || !str(body.diseno_id) || !str(body.person_id)) return null;
  if (body.removal !== 'removed' && body.removal !== 'left') return null;
  return { diseno_id: body.diseno_id as string, person_id: body.person_id as string, removal: body.removal };
}

function readWrite(body: unknown): WriteAnswer | null {
  return isRow(body) && str(body.comment_id) ? { comment_id: body.comment_id as string } : null;
}

function readEdit(body: unknown): EditAnswer | null {
  return isRow(body) && str(body.comment_id) ? { comment_id: body.comment_id as string, edited_at: str(body.edited_at) } : null;
}

function readDelete(body: unknown): DeleteAnswer | null {
  if (!isRow(body) || !str(body.comment_id) || !str(body.deleted_at)) return null;
  return { comment_id: body.comment_id as string, deleted_at: body.deleted_at as string };
}

function readResolve(body: unknown): ResolveAnswer | null {
  if (!isRow(body) || !str(body.comment_id) || !str(body.resolved_at)) return null;
  return {
    comment_id: body.comment_id as string,
    resolved_at: body.resolved_at as string,
    resolved_by_name: str(body.resolved_by_name),
  };
}

/** The person a cargo, the contraparte, the collaborators, and what the caller may do. */
export function fetchPeople(disenoId: string): Promise<DisenoClientResult<DisenoPeople>> {
  return requestDiseno(personasApi(disenoId), { method: 'GET' }, readPeople);
}

/** The people a search finds. Under two characters nothing is asked and nobody is found. */
export async function searchCandidates(disenoId: string, q: string): Promise<DisenoClientResult<CollaboratorCandidates>> {
  const query = q.trim();
  if (query.length < SEARCH_MIN_LENGTH) return { kind: 'ok', data: { candidates: [] } };
  return requestDiseno(buscarApi(disenoId, query), { method: 'GET' }, readCandidates);
}

export function addPeople(disenoId: string, personIds: string[]): Promise<DisenoClientResult<AddAnswer>> {
  return requestDiseno(personasApi(disenoId), { method: 'POST', body: { personIds } }, readAdd);
}

/** «Quitar» (another person) or «Salir de este curso» (the caller's own id): the database tells which. */
export function removePerson(disenoId: string, personId: string): Promise<DisenoClientResult<RemoveAnswer>> {
  return requestDiseno(personaApi(disenoId, personId), { method: 'DELETE' }, readRemove);
}

/** One thread: with `promesaId` the thread of that promesa, without it «Conversación del curso». */
export function fetchComments(disenoId: string, promesaId?: string | null): Promise<DisenoClientResult<CommentThread>> {
  return requestDiseno(comentariosApi(disenoId, promesaId), { method: 'GET' }, readThread);
}

export interface NewComment {
  promesaId?: string | null;
  part?: CommentPart | null;
  partKey?: string | null;
  body: string;
  replyTo?: string | null;
}

export function writeComment(disenoId: string, comment: NewComment): Promise<DisenoClientResult<WriteAnswer>> {
  const body = {
    promesaId: comment.promesaId ?? null,
    part: comment.part ?? null,
    partKey: comment.partKey ?? null,
    body: comment.body,
    replyTo: comment.replyTo ?? null,
  };
  return requestDiseno(comentariosApi(disenoId), { method: 'POST', body }, readWrite);
}

export function editComment(commentId: string, body: string): Promise<DisenoClientResult<EditAnswer>> {
  return requestDiseno(comentarioApi(commentId), { method: 'PATCH', body: { body } }, readEdit);
}

export function deleteComment(commentId: string): Promise<DisenoClientResult<DeleteAnswer>> {
  return requestDiseno(comentarioApi(commentId), { method: 'DELETE' }, readDelete);
}

export function resolveComment(commentId: string): Promise<DisenoClientResult<ResolveAnswer>> {
  return requestDiseno(resolverApi(commentId), { method: 'POST' }, readResolve);
}
