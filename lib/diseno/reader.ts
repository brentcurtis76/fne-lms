/**
 * Diseño 2027, release 2: the server's readers of the home «Diseño 2027» and of one diseño page.
 *
 * Three database functions (migration 20261212100100_diseno_disenos.sql), each asked with the CALLER's own
 * session, never with the service client:
 *   - `diseno_home()`: «Mis cursos» and «Mi informe 2026» of the caller (both lists empty for anybody else);
 *   - `diseno_home_has_anything()`: the menu's yes or no;
 *   - `diseno_page(p_diseno_id)`: one diseño with its legado, or NULL for anybody who may not read it.
 * The answers are copied field by field into the shapes below, so nothing the functions might add later reaches a
 * page by accident. A failed call is an error, never an empty answer; the callers turn both into "not found".
 *
 * No server-only import here: the pages import the types.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './ground/shapes';

export interface DisenoCurso {
  disenoId: string;
  schoolId: number;
  schoolName: string;
  year: number;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  legadoEntregado: boolean;
}

export interface DisenoInforme {
  informeId: string;
  versionId: string;
  schoolId: number;
  schoolName: string;
  subjectLabel: string;
  year: number;
  title: string;
  authors: string[];
  coversWholeCourse?: boolean;
  viaLabels?: string[];
  /** The date it was written, `YYYY-MM-DD`. */
  writtenOn: string | null;
}

export interface DisenoHome {
  misCursos: DisenoCurso[];
  miInforme: DisenoInforme[];
}

export interface DisenoLegado {
  informeId: string;
  informeYear: number;
  informeSubjectLabel: string;
  versionId: string;
  versionNo: number;
  title: string;
  authors: string[];
  writtenOn: string | null;
  coversWholeCourse: boolean;
  viaLabels: string[];
  /** «Lo deja …»: the informe's people, without the person a cargo. */
  informePersons: string[];
  deliveredAt: string | null;
}

export interface DisenoPage {
  disenoId: string;
  schoolId: number;
  schoolName: string;
  year: number;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  aCargoName: string | null;
  legado: DisenoLegado | null;
}

export type HomeResult = { kind: 'ok'; home: DisenoHome } | { kind: 'error' };
export type PageResult = { kind: 'ok'; page: DisenoPage } | { kind: 'none' } | { kind: 'error' };

/** A diseño id from an address: a UUID in any case, given back in lower case; anything else is null. */
export function parseDisenoId(raw: unknown): string | null {
  return isUuid(raw) ? raw.toLowerCase() : null;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const wholeNumber = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
const kind = (value: unknown): 'course' | 'via' => (value === 'via' ? 'via' : 'course');

function toCurso(row: unknown): DisenoCurso | null {
  if (!isRow(row)) return null;
  const disenoId = parseDisenoId(row.diseno_id);
  const schoolId = wholeNumber(row.school_id);
  const year = wholeNumber(row.year);
  if (!disenoId || schoolId === null || year === null) return null;
  return {
    disenoId,
    schoolId,
    schoolName: text(row.school_name),
    year,
    subjectKind: kind(row.subject_kind),
    subjectLabel: text(row.subject_label),
    legadoEntregado: row.legado_entregado === true,
  };
}

function toInforme(row: unknown): DisenoInforme | null {
  if (!isRow(row)) return null;
  const informeId = parseDisenoId(row.informe_id);
  const versionId = parseDisenoId(row.version_id);
  const schoolId = wholeNumber(row.school_id);
  const year = wholeNumber(row.year);
  if (!informeId || !versionId || schoolId === null || year === null) return null;
  return {
    informeId,
    versionId,
    schoolId,
    schoolName: text(row.school_name),
    subjectLabel: text(row.subject_label),
    year,
    title: text(row.title),
    authors: names(row.authors),
    writtenOn: textOrNull(row.written_on),
    ...(typeof row.covers_whole_course === 'boolean' ? { coversWholeCourse: row.covers_whole_course, viaLabels: names(row.via_labels) } : {}),
  };
}

function toLegado(row: unknown): DisenoLegado | null {
  if (!isRow(row)) return null;
  const informeId = parseDisenoId(row.informe_id);
  const versionId = parseDisenoId(row.version_id);
  const informeYear = wholeNumber(row.informe_year);
  const versionNo = wholeNumber(row.version_no);
  if (!informeId || !versionId || informeYear === null || versionNo === null) return null;
  return {
    informeId,
    informeYear,
    informeSubjectLabel: text(row.informe_subject_label),
    versionId,
    versionNo,
    title: text(row.title),
    authors: names(row.authors),
    writtenOn: textOrNull(row.written_on),
    coversWholeCourse: row.covers_whole_course === true,
    viaLabels: names(row.via_labels),
    informePersons: names(row.informe_persons),
    deliveredAt: textOrNull(row.delivered_at),
  };
}

/** Copies a `diseno_home()` answer into the home's shape; null when it is not that answer. */
export function shapeHome(data: unknown): DisenoHome | null {
  if (!isRow(data) || !Array.isArray(data.mis_cursos) || !Array.isArray(data.mi_informe)) return null;
  return {
    misCursos: data.mis_cursos.map(toCurso).filter((c): c is DisenoCurso => c !== null),
    miInforme: data.mi_informe.map(toInforme).filter((i): i is DisenoInforme => i !== null),
  };
}

/** Copies a `diseno_page()` answer into the page's shape; null when it is not that answer. */
export function shapePage(data: unknown): DisenoPage | null {
  if (!isRow(data)) return null;
  const disenoId = parseDisenoId(data.diseno_id);
  const schoolId = wholeNumber(data.school_id);
  const year = wholeNumber(data.year);
  if (!disenoId || schoolId === null || year === null) return null;
  return {
    disenoId,
    schoolId,
    schoolName: text(data.school_name),
    year,
    subjectKind: kind(data.subject_kind),
    subjectLabel: text(data.subject_label),
    aCargoName: textOrNull(data.a_cargo_name),
    legado: data.legado === null || data.legado === undefined ? null : toLegado(data.legado),
  };
}

/** The lists of release 3's home keys that `isHomeEmpty` looks at (`DisenoHomeMore` of `./inicio/shapes` fits it). */
interface HomeMoreLists {
  dondeColaboro?: readonly unknown[];
  esperan?: { promesas: readonly unknown[]; comentarios: readonly unknown[] };
}

/**
 * Whether the home has nothing to show. Release 3: also false for a person who only collaborates («Donde colaboro»)
 * or for whom only something waits («Esperan tu respuesta»), when the home carries those keys
 * (`readDisenoHomeFull` in `./inicio/reader`, shapes in `./inicio/shapes`); a release 2 home without them is judged
 * as before.
 */
export function isHomeEmpty(home: DisenoHome & HomeMoreLists): boolean {
  return (
    home.misCursos.length === 0 &&
    home.miInforme.length === 0 &&
    (home.dondeColaboro?.length ?? 0) === 0 &&
    (home.esperan?.promesas.length ?? 0) === 0 &&
    (home.esperan?.comentarios.length ?? 0) === 0
  );
}

/** The caller's home. `sessionClient` must carry the caller's own session. */
export async function readDisenoHome(sessionClient: SupabaseClient): Promise<HomeResult> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_home');
    if (error) return { kind: 'error' };
    const home = shapeHome(data);
    return home ? { kind: 'ok', home } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** The menu's question: true only for an answer without error whose data is exactly `true`. */
export async function readDisenoHasAnything(sessionClient: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_home_has_anything');
    return !error && data === true;
  } catch {
    return false;
  }
}

/**
 * One diseño page. `disenoId` must already have passed `parseDisenoId`. `none` when the database answers nothing
 * (not a reader, school off, unknown id); `error` when the call fails.
 */
export async function readDisenoPage(sessionClient: SupabaseClient, disenoId: string): Promise<PageResult> {
  if (parseDisenoId(disenoId) === null) return { kind: 'none' };
  try {
    const { data, error } = await sessionClient.rpc('diseno_page', { p_diseno_id: disenoId });
    if (error) return { kind: 'error' };
    if (data === null || data === undefined) return { kind: 'none' };
    const page = shapePage(data);
    return page ? { kind: 'ok', page } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
