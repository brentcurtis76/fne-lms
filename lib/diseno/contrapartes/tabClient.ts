/**
 * Diseño 2027, release 3: the browser's quiet fetchers of the school board's tab «Contrapartes» (PRD 3.2; picture
 * 12b).
 *
 * GET `/api/diseno/contrapartes/<schoolId>?year=` (the list), GET `/api/diseno/contrapartes/<schoolId>/candidatos
 * ?realizador=&year=` (who may be named; its 404 also says the caller may not assign) and POST
 * `/api/diseno/contrapartes/<schoolId>` `{ year, realizadorId, contraparteId | null }` (assign, change, or end with
 * null). Through `requestDiseno` of `./client`: they never throw, never show a toast and never log. A 400 or 409
 * with the route's sentence is `refused`, shown as it is. Only types come from the server's shapes.
 */
import { isRow, requestDiseno, type DisenoClientResult } from './client';
import type {
  AssignAnswer,
  ContrapartePersonRow,
  ContrapartesSchool,
  NameableContraparte,
  NameableContrapartes,
} from './shapes';

export type { DisenoClientResult };

export function contrapartesSchoolApi(schoolId: number, year?: number): string {
  const base = `/api/diseno/contrapartes/${encodeURIComponent(String(schoolId))}`;
  return year === undefined ? base : `${base}?year=${encodeURIComponent(String(year))}`;
}

export function candidatosApi(schoolId: number, realizadorId: string, year?: number): string {
  const base = `/api/diseno/contrapartes/${encodeURIComponent(String(schoolId))}/candidatos?realizador=${encodeURIComponent(realizadorId)}`;
  return year === undefined ? base : `${base}&year=${encodeURIComponent(String(year))}`;
}

function readPerson(raw: unknown): ContrapartePersonRow | null {
  if (!isRow(raw) || typeof raw.person_id !== 'string' || raw.person_id === '') return null;
  return {
    person_id: raw.person_id,
    person_name: typeof raw.person_name === 'string' ? raw.person_name : '',
    waits: raw.waits === true,
    assignment: isRow(raw.assignment) ? (raw.assignment as unknown as ContrapartePersonRow['assignment']) : null,
    subjects: Array.isArray(raw.subjects) ? (raw.subjects.filter(isRow) as unknown as ContrapartePersonRow['subjects']) : [],
  };
}

/** The tab's list, kept only when it has the route's form. */
export function contrapartesSchoolFromBody(body: unknown): ContrapartesSchool | null {
  if (!isRow(body) || typeof body.school_id !== 'number' || typeof body.year !== 'number') return null;
  if (!Array.isArray(body.people)) return null;
  return {
    school_id: body.school_id,
    year: body.year,
    people: body.people.map(readPerson).filter((p): p is ContrapartePersonRow => p !== null),
  };
}

function readNameable(raw: unknown): NameableContraparte | null {
  if (!isRow(raw) || typeof raw.person_id !== 'string' || raw.person_id === '') return null;
  return {
    person_id: raw.person_id,
    name: typeof raw.name === 'string' ? raw.name : '',
    roles: Array.isArray(raw.roles) ? raw.roles.filter((r): r is string => typeof r === 'string') : [],
  };
}

/** The candidates' answer. */
export function nameableFromBody(body: unknown): NameableContrapartes | null {
  if (!isRow(body) || !Array.isArray(body.candidates)) return null;
  return { candidates: body.candidates.map(readNameable).filter((c): c is NameableContraparte => c !== null) };
}

/** The assign act's answer. */
export function assignAnswerFromBody(body: unknown): AssignAnswer | null {
  if (!isRow(body) || body.ok !== true) return null;
  const id = body.assignment_id;
  if (id === null) return { ok: true, assignment_id: null };
  if (typeof id !== 'string') return null;
  return { ok: true, assignment_id: id };
}

/** The tab «Contrapartes» of one school and year. */
export function fetchContrapartesColegio(schoolId: number, year?: number): Promise<DisenoClientResult<ContrapartesSchool>> {
  return requestDiseno(contrapartesSchoolApi(schoolId, year), { method: 'GET' }, contrapartesSchoolFromBody);
}

/**
 * Who may be named contraparte of one person a cargo. `not_found` also when the caller may not assign (a
 * consultor, for example): the route answers only for an equipo directivo of the school or an FNE admin.
 */
export function fetchCandidatos(
  schoolId: number,
  realizadorId: string,
  year?: number
): Promise<DisenoClientResult<NameableContrapartes>> {
  return requestDiseno(candidatosApi(schoolId, realizadorId, year), { method: 'GET' }, nameableFromBody);
}

/** Assign or change (`contraparteId` a person) or end (`contraparteId: null`) the contraparte of a person a cargo. */
export function asignarContraparte(
  schoolId: number,
  body: { year?: number; realizadorId: string; contraparteId: string | null }
): Promise<DisenoClientResult<AssignAnswer>> {
  const payload =
    body.year === undefined
      ? { realizadorId: body.realizadorId, contraparteId: body.contraparteId }
      : { year: body.year, realizadorId: body.realizadorId, contraparteId: body.contraparteId };
  return requestDiseno(contrapartesSchoolApi(schoolId), { method: 'POST', body: payload }, assignAnswerFromBody);
}
