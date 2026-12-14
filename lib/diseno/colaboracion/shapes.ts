/**
 * «Diseño 2027», collaborators and comments (release 3, PRD 8.7): the answers of the database's readers and acts,
 * typed.
 *
 * Each shape keeps the function's OWN keys (as `lib/diseno/contrapartes/shapes.ts` does) and only the known ones:
 * a key the database might add later is dropped, so nothing reaches a browser that this file does not name (no
 * email, ever: the search matches it and never returns it). The routes compute nothing from these answers: who
 * may manage, leave, write or resolve, and what is kept back (a deleted comment's text), are the database's answer.
 * A row whose ids are not ids is dropped; an answer that is not of the function's form is `null`, and the route
 * answers that as a failed read.
 *
 * The functions (migration 20261213100300_diseno_collaborators_comments): `diseno_people`,
 * `diseno_collaborator_candidates`, `diseno_collaborators_add`, `diseno_collaborator_remove`, `diseno_comments`,
 * `diseno_comment_counts`, `diseno_comment_write`, `diseno_comment_edit`, `diseno_comment_delete`,
 * `diseno_comment_resolve`.
 */
import { isUuid } from '../informes/caller';
import type { SubjectKind } from '../contrapartes/shapes';

/** One active role at the school, the one shown beside a name (`diseno_school_role_of`), or null. */
export type SchoolRole =
  | 'equipo_directivo'
  | 'lider_comunidad'
  | 'lider_generacion'
  | 'docente'
  | 'consultor'
  | 'admin';

const ROLES: readonly SchoolRole[] = [
  'equipo_directivo',
  'lider_comunidad',
  'lider_generacion',
  'docente',
  'consultor',
  'admin',
];

export interface DisenoPerson {
  person_id: string;
  name: string;
  role: SchoolRole | null;
}

export interface DisenoCollaborator extends DisenoPerson {
  added_at: string;
}

/** `diseno_people(p_diseno_id)`: the people of a diseño, for its legado readers. */
export interface DisenoPeople {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  a_cargo: DisenoPerson | null;
  /** The contraparte resolved now, or null. */
  contraparte: DisenoPerson | null;
  /** Active collaborators, oldest first. */
  collaborators: DisenoCollaborator[];
  /** The caller is the person a cargo: «Agregar personas», «Quitar». */
  can_manage: boolean;
  /** The caller is an active collaborator: «Salir de este curso». */
  can_leave: boolean;
}

/** «Tu comunidad» or «Tu colegio». */
export type CandidateGroup = 'comunidad' | 'colegio';

/** One person the search of «Agregar personas» found (`diseno_collaborator_candidates`). Never an email. */
export interface CollaboratorCandidate {
  person_id: string;
  name: string;
  role: SchoolRole | null;
  group: CandidateGroup;
}

/** The answer of GET /api/diseno/cursos/[id]/personas/buscar: the database's rows in its order (comunidad first). */
export interface CollaboratorCandidates {
  candidates: CollaboratorCandidate[];
}

/** `diseno_collaborators_add`: who was added, and who was already a collaborator. */
export interface AddAnswer {
  diseno_id: string;
  added: string[];
  skipped: string[];
}

/** `diseno_collaborator_remove`: «Quitar» (`removed`) or «Salir de este curso» (`left`). */
export interface RemoveAnswer {
  diseno_id: string;
  person_id: string;
  removal: 'removed' | 'left';
}

/** The part of a promesa a comment points at. */
export type CommentPart = 'niveles' | 'fecha_evidencia' | 'condicion' | 'hito';

export const COMMENT_PARTS: readonly CommentPart[] = ['niveles', 'fecha_evidencia', 'condicion', 'hito'];

export interface DisenoComment {
  comment_id: string;
  author_name: string;
  /** The caller wrote it (they may edit and delete it). */
  mine: boolean;
  /** null once deleted («Comentario eliminado»). */
  body: string | null;
  deleted: boolean;
  part: CommentPart | null;
  part_key: string | null;
  reply_to: string | null;
  created_at: string;
  edited_at: string | null;
  resolved_at: string | null;
  resolved_by_name: string | null;
}

/** `diseno_comments(p_diseno_id, p_promesa_id)`: one thread, oldest first. promesa_id null: «Conversación del curso». */
export interface CommentThread {
  diseno_id: string;
  promesa_id: string | null;
  can_write: boolean;
  /** The caller is the person a cargo: «Resuelto». */
  can_resolve: boolean;
  comments: DisenoComment[];
}

/** `diseno_comment_counts(p_diseno_id)`: open comments per thread the caller reads, without any text. */
export interface CommentCounts {
  diseno_id: string;
  /** null: the caller does not read «Conversación del curso». */
  curso: number | null;
  promesas: Array<{ promesa_id: string; open: number }>;
}

export interface WriteAnswer {
  comment_id: string;
}

export interface EditAnswer {
  comment_id: string;
  /** null when the comment was never edited (the same text writes nothing). */
  edited_at: string | null;
}

export interface DeleteAnswer {
  comment_id: string;
  deleted_at: string;
}

export interface ResolveAnswer {
  comment_id: string;
  resolved_at: string;
  resolved_by_name: string | null;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' && value !== '' ? value : fallback);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const id = (value: unknown): string | null => (isUuid(value) ? value.toLowerCase() : null);
const role = (value: unknown): SchoolRole | null => ROLES.find((r) => r === value) ?? null;
const subjectKind = (value: unknown): SubjectKind | null => (value === 'course' || value === 'via' ? value : null);
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const ids = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.map(id).filter((v): v is string => v !== null) : null;

/** The name a person has when the database gives none (it always gives one: `diseno_person_name`). */
const NO_NAME = 'Sin nombre';

function shapePerson(raw: unknown): DisenoPerson | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  return personId ? { person_id: personId, name: text(raw.name, NO_NAME), role: role(raw.role) } : null;
}

function shapeCollaborator(raw: unknown): DisenoCollaborator | null {
  const person = shapePerson(raw);
  return person && isRow(raw) ? { ...person, added_at: text(raw.added_at) } : null;
}

export function shapeDisenoPeople(raw: unknown): DisenoPeople | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  if (!disenoId || !kind || !Array.isArray(raw.collaborators)) return null;
  return {
    diseno_id: disenoId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    a_cargo: shapePerson(raw.a_cargo),
    contraparte: shapePerson(raw.contraparte),
    collaborators: raw.collaborators.map(shapeCollaborator).filter((c): c is DisenoCollaborator => c !== null),
    can_manage: raw.can_manage === true,
    can_leave: raw.can_leave === true,
  };
}

function shapeCandidate(raw: unknown): CollaboratorCandidate | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  const group = raw.group === 'comunidad' || raw.group === 'colegio' ? raw.group : null;
  if (!personId || !group) return null;
  return { person_id: personId, name: text(raw.name, NO_NAME), role: role(raw.role), group };
}

export function shapeCollaboratorCandidates(raw: unknown): CollaboratorCandidates | null {
  if (!Array.isArray(raw)) return null;
  return { candidates: raw.map(shapeCandidate).filter((c): c is CollaboratorCandidate => c !== null) };
}

export function shapeAddAnswer(raw: unknown): AddAnswer | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const added = ids(raw.added);
  const skipped = ids(raw.skipped);
  if (!disenoId || !added || !skipped) return null;
  return { diseno_id: disenoId, added, skipped };
}

export function shapeRemoveAnswer(raw: unknown): RemoveAnswer | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const personId = id(raw.person_id);
  const removal = raw.removal === 'removed' || raw.removal === 'left' ? raw.removal : null;
  if (!disenoId || !personId || !removal) return null;
  return { diseno_id: disenoId, person_id: personId, removal };
}

function shapeComment(raw: unknown): DisenoComment | null {
  if (!isRow(raw)) return null;
  const commentId = id(raw.comment_id);
  if (!commentId) return null;
  const deleted = raw.deleted === true;
  return {
    comment_id: commentId,
    author_name: text(raw.author_name, NO_NAME),
    mine: raw.mine === true,
    body: deleted ? null : textOrNull(raw.body),
    deleted,
    part: COMMENT_PARTS.find((p) => p === raw.part) ?? null,
    part_key: id(raw.part_key),
    reply_to: id(raw.reply_to),
    created_at: text(raw.created_at),
    edited_at: textOrNull(raw.edited_at),
    resolved_at: textOrNull(raw.resolved_at),
    resolved_by_name: textOrNull(raw.resolved_by_name),
  };
}

export function shapeCommentThread(raw: unknown): CommentThread | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  if (!disenoId || !Array.isArray(raw.comments)) return null;
  const promesaId = raw.promesa_id === null || raw.promesa_id === undefined ? null : id(raw.promesa_id);
  if (promesaId === null && raw.promesa_id !== null && raw.promesa_id !== undefined) return null;
  return {
    diseno_id: disenoId,
    promesa_id: promesaId,
    can_write: raw.can_write === true,
    can_resolve: raw.can_resolve === true,
    comments: raw.comments.map(shapeComment).filter((c): c is DisenoComment => c !== null),
  };
}

export function shapeCommentCounts(raw: unknown): CommentCounts | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  if (!disenoId || !Array.isArray(raw.promesas)) return null;
  const promesas = raw.promesas
    .map((p) => {
      if (!isRow(p)) return null;
      const promesaId = id(p.promesa_id);
      const open = count(p.open);
      return promesaId && open !== null ? { promesa_id: promesaId, open } : null;
    })
    .filter((p): p is { promesa_id: string; open: number } => p !== null);
  return { diseno_id: disenoId, curso: count(raw.curso), promesas };
}

/** The write act's uuid; anything else is not the function's form. */
export function shapeWriteAnswer(raw: unknown): WriteAnswer | null {
  const commentId = id(raw);
  return commentId ? { comment_id: commentId } : null;
}

export function shapeEditAnswer(raw: unknown): EditAnswer | null {
  if (!isRow(raw)) return null;
  const commentId = id(raw.comment_id);
  return commentId ? { comment_id: commentId, edited_at: textOrNull(raw.edited_at) } : null;
}

export function shapeDeleteAnswer(raw: unknown): DeleteAnswer | null {
  if (!isRow(raw)) return null;
  const commentId = id(raw.comment_id);
  const deletedAt = textOrNull(raw.deleted_at);
  return commentId && deletedAt ? { comment_id: commentId, deleted_at: deletedAt } : null;
}

export function shapeResolveAnswer(raw: unknown): ResolveAnswer | null {
  if (!isRow(raw)) return null;
  const commentId = id(raw.comment_id);
  const resolvedAt = textOrNull(raw.resolved_at);
  if (!commentId || !resolvedAt) return null;
  return { comment_id: commentId, resolved_at: resolvedAt, resolved_by_name: textOrNull(raw.resolved_by_name) };
}
