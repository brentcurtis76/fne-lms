/**
 * «Diseño 2027», the ground (release 1): what the routes of `pages/api/school/diseno-2027/` answer, and the
 * few pure helpers the routes and the 2027 tab share. No database call here; safe in the browser.
 */
import { GRADE_LEVEL_LABELS, type GradeLevel } from '@/types/assessment-builder';

/** The platform's grade codes in the platform's order (the same list today's page sorts by). */
export const GRADE_ORDER: readonly GradeLevel[] = [
  'medio_menor',
  'medio_mayor',
  'pre_kinder',
  'kinder',
  '1_basico',
  '2_basico',
  '3_basico',
  '4_basico',
  '5_basico',
  '6_basico',
  '7_basico',
  '8_basico',
  '1_medio',
  '2_medio',
  '3_medio',
  '4_medio',
];

export type Disposition = 'continues' | 'opens' | 'closes';
export const DISPOSITIONS: readonly Disposition[] = ['continues', 'opens', 'closes'];

export interface PersonRef {
  id: string;
  name: string;
}

export interface CourseRow {
  id: string;
  gradeLevel: string;
  courseName: string;
  disposition: Disposition;
  /** True for a course copied from the year before (it can only continue or close). */
  linked: boolean;
  /** The person a cargo of the same course in 2026 (one active docente), or null. */
  person2026: PersonRef | null;
  /** The active 2027 assignment, or null. */
  assignment: { id: string; personId: string | null; personName: string } | null;
  /**
   * Release 2: whether the course's legado is loaded and to whom it was delivered (names only), from
   * `diseno_contexto_legados`. Absent when it could not be read; the tab then shows no legado column.
   */
  legado?: CourseLegado;
}

/** The legado of one course of the design year, for the 2027 tab. */
export interface CourseLegado {
  cargado: boolean;
  entregadoA: string[];
}

/**
 * The answer of `diseno_contexto_legados` by course id. Null when it is not a list (NULL for a person who is
 * not an overseer, or any other form): the rows then carry no legado.
 */
export function legadosByCourse(raw: unknown): Map<string, CourseLegado> | null {
  if (!Array.isArray(raw)) return null;
  const out = new Map<string, CourseLegado>();
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const { course_year_id: id, legado_cargado: cargado, entregado_a: names } = row as Record<string, unknown>;
    if (typeof id !== 'string') continue;
    out.set(id, {
      cargado: cargado === true,
      entregadoA: Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [],
    });
  }
  return out;
}

export interface ViaRow {
  area: string;
  label: string;
  person2026: PersonRef | null;
  assignment: { id: string; personId: string | null; personName: string } | null;
}

export interface YearInfo {
  id: string;
  year: number;
  status: 'preparing' | 'confirmed';
  programmeStage: number;
  stageConfirmed: boolean;
  /** The programme year of 2026 as it was copied, or null. */
  stage2026: number | null;
  confirmedAt: string | null;
}

export interface YearAnswer {
  designYear: number;
  has2026Context: boolean;
  canWrite: boolean;
  year: YearInfo | null;
  courses: CourseRow[];
  vias: ViaRow[];
}

export interface CandidatesAnswer {
  courses: PersonRef[];
  vias: PersonRef[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function gradeRank(gradeLevel: string): number {
  const at = GRADE_ORDER.indexOf(gradeLevel as GradeLevel);
  return at < 0 ? GRADE_ORDER.length : at;
}

/** Courses in the platform's grade order, then by name. */
export function sortCourses<T extends { gradeLevel: string; courseName: string }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => gradeRank(a.gradeLevel) - gradeRank(b.gradeLevel) || a.courseName.localeCompare(b.courseName, 'es')
  );
}

/**
 * A course as people read it: «5° Básico A» for a stored «5 BASICO A» of level 5_basico; any other stored name
 * is shown as it is.
 */
export function courseLabel(gradeLevel: string, courseName: string): string {
  const label = GRADE_LEVEL_LABELS[gradeLevel as GradeLevel];
  const stem = gradeLevel.replace(/_/g, ' ').toUpperCase();
  const match = courseName.match(/^(.*) ([A-J])$/);
  if (label && match && match[1] === stem) return `${label} ${match[2]}`;
  return courseName;
}

/** A person's name from a profile row, never the e-mail. */
export function profileName(p: { name?: string | null; first_name?: string | null; last_name?: string | null } | null | undefined): string {
  if (!p) return 'Sin nombre';
  const full = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
  return full || (p.name ?? '').trim() || 'Sin nombre';
}
