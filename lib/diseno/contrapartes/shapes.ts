/**
 * «Diseño 2027», contrapartes (release 3): the answers of the database's readers and acts, typed.
 *
 * Each shape keeps the function's OWN keys (as release 2's `shapeLegadosSchool` does) and only the known ones: a
 * key the database might add later is dropped, so nothing reaches a browser that this file does not name. The
 * routes compute nothing from these answers: no resolution, no state. A row whose ids are not ids is dropped; an
 * answer that is not of the function's form is `null`, and the route answers that as a failed read.
 *
 * The functions (migration 20261213100100_diseno_contrapartes): `diseno_contraparte_view`,
 * `diseno_contrapartes_school`, `diseno_contraparte_candidates`, `diseno_contraparte_assign`,
 * `diseno_contraparte_choose`, `diseno_contraparte_waiting`.
 */
import { isUuid } from '../informes/caller';

export type SubjectKind = 'course' | 'via';

/** How the contraparte of a subject is resolved now (`diseno_contraparte_resolution`). */
export type ContraparteHow = 'assigned' | 'chosen' | 'leader' | 'choice_pending' | 'none';

const HOWS: readonly ContraparteHow[] = ['assigned', 'chosen', 'leader', 'choice_pending', 'none'];

export interface ContraparteCandidate {
  person_id: string;
  name: string;
}

/** `diseno_contraparte_view(p_diseno_id)`: the contraparte of one diseño now, and the choice to make. */
export interface ContraparteView {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  /** null: nobody yet. */
  contraparte_name: string | null;
  caller_is_contraparte: boolean;
  caller_is_a_cargo: boolean;
  /** True only for the person a cargo, when nobody resolves and there are people to choose from. */
  must_choose: boolean;
  /** Only when `must_choose`, ordered by name; else empty. */
  candidates: ContraparteCandidate[];
}

export interface ContraparteAssignmentRow {
  assignment_id: string;
  contraparte_id: string;
  contraparte_name: string;
  assigned_by_name: string;
  assigned_at: string;
}

export interface ContraparteSubjectRow {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  contraparte_id: string | null;
  contraparte_name: string | null;
  how: ContraparteHow;
}

export interface ContrapartePersonRow {
  person_id: string;
  person_name: string;
  /** Some subject of the person resolves nobody and has nobody to choose. */
  waits: boolean;
  /** The active assignment, or null. */
  assignment: ContraparteAssignmentRow | null;
  subjects: ContraparteSubjectRow[];
}

/** `diseno_contrapartes_school(p_school_id, p_year)`: the tab «Contrapartes» of the school board. */
export interface ContrapartesSchool {
  school_id: number;
  year: number;
  people: ContrapartePersonRow[];
}

/** One person who may be named contraparte (`diseno_contraparte_candidates`). */
export interface NameableContraparte {
  person_id: string;
  name: string;
  /** Every active role at the school among the six roles; a person may hold several. */
  roles: string[];
}

/** The answer of GET /api/diseno/contrapartes/[schoolId]/candidatos. */
export interface NameableContrapartes {
  candidates: NameableContraparte[];
}

/** The answer of POST /api/diseno/contrapartes/[schoolId]: the new or kept assignment, or null when ended. */
export interface AssignAnswer {
  ok: true;
  assignment_id: string | null;
}

/** `diseno_contraparte_choose(p_diseno_id, p_person_id)`: the contraparte chosen. */
export interface ChooseAnswer {
  diseno_id: string;
  contraparte_id: string;
  contraparte_name: string;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' && value !== '' ? value : fallback);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const id = (value: unknown): string | null => (isUuid(value) ? value.toLowerCase() : null);
const wholeNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
const subjectKind = (value: unknown): SubjectKind | null => (value === 'course' || value === 'via' ? value : null);

/** The name a person has when the database gives none (it always gives one: `diseno_person_name`). */
const NO_NAME = 'Sin nombre';

function shapeCandidate(raw: unknown): ContraparteCandidate | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  return personId ? { person_id: personId, name: text(raw.name, NO_NAME) } : null;
}

export function shapeContraparteView(raw: unknown): ContraparteView | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  if (!disenoId || !kind) return null;
  const mustChoose = raw.must_choose === true;
  const candidates =
    mustChoose && Array.isArray(raw.candidates)
      ? raw.candidates.map(shapeCandidate).filter((c): c is ContraparteCandidate => c !== null)
      : [];
  return {
    diseno_id: disenoId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    contraparte_name: textOrNull(raw.contraparte_name),
    caller_is_contraparte: raw.caller_is_contraparte === true,
    caller_is_a_cargo: raw.caller_is_a_cargo === true,
    must_choose: mustChoose,
    candidates,
  };
}

function shapeAssignment(raw: unknown): ContraparteAssignmentRow | null {
  if (!isRow(raw)) return null;
  const assignmentId = id(raw.assignment_id);
  const contraparteId = id(raw.contraparte_id);
  if (!assignmentId || !contraparteId) return null;
  return {
    assignment_id: assignmentId,
    contraparte_id: contraparteId,
    contraparte_name: text(raw.contraparte_name, NO_NAME),
    assigned_by_name: text(raw.assigned_by_name),
    assigned_at: text(raw.assigned_at),
  };
}

function shapeSubject(raw: unknown): ContraparteSubjectRow | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  const how = HOWS.find((h) => h === raw.how);
  if (!disenoId || !kind || !how) return null;
  const contraparteId = id(raw.contraparte_id);
  return {
    diseno_id: disenoId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    contraparte_id: contraparteId,
    contraparte_name: contraparteId ? text(raw.contraparte_name, NO_NAME) : null,
    how,
  };
}

function shapePerson(raw: unknown): ContrapartePersonRow | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  if (!personId) return null;
  return {
    person_id: personId,
    person_name: text(raw.person_name, NO_NAME),
    waits: raw.waits === true,
    assignment: shapeAssignment(raw.assignment),
    subjects: Array.isArray(raw.subjects)
      ? raw.subjects.map(shapeSubject).filter((s): s is ContraparteSubjectRow => s !== null)
      : [],
  };
}

export function shapeContrapartesSchool(raw: unknown): ContrapartesSchool | null {
  if (!isRow(raw)) return null;
  const schoolId = wholeNumber(raw.school_id);
  const year = wholeNumber(raw.year);
  if (schoolId === null || year === null || !Array.isArray(raw.people)) return null;
  return {
    school_id: schoolId,
    year,
    people: raw.people.map(shapePerson).filter((p): p is ContrapartePersonRow => p !== null),
  };
}

function shapeNameable(raw: unknown): NameableContraparte | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  if (!personId) return null;
  const roles = Array.isArray(raw.roles) ? raw.roles.filter((r): r is string => typeof r === 'string' && r !== '') : [];
  return { person_id: personId, name: text(raw.name, NO_NAME), roles };
}

export function shapeNameableContrapartes(raw: unknown): NameableContrapartes | null {
  if (!Array.isArray(raw)) return null;
  return { candidates: raw.map(shapeNameable).filter((c): c is NameableContraparte => c !== null) };
}

/** The assign act's uuid, or null (ended, or nothing active to end); anything else is not the function's form. */
export function shapeAssignAnswer(raw: unknown): AssignAnswer | null {
  if (raw === null || raw === undefined) return { ok: true, assignment_id: null };
  const assignmentId = id(raw);
  return assignmentId ? { ok: true, assignment_id: assignmentId } : null;
}

export function shapeChooseAnswer(raw: unknown): ChooseAnswer | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const contraparteId = id(raw.contraparte_id);
  if (!disenoId || !contraparteId) return null;
  return { diseno_id: disenoId, contraparte_id: contraparteId, contraparte_name: text(raw.contraparte_name, NO_NAME) };
}
