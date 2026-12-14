/**
 * «Diseño 2027», the two boards and the combined informe (release 3; PRD 9 screens 12 and 13, PRD 7.2): the
 * answers of the database's readers, typed, and the answers of the routes that pass them on.
 *
 * Each shape keeps the function's OWN keys and only the known ones: a key the database might add later is dropped,
 * so nothing reaches a browser that this file does not name. The routes compute no state: the community board is
 * passed through as the database gives it; the school board's rows are only grouped per diseño (one entry per
 * diseño with its numbers by state, in the database's order). A row whose ids are not ids is dropped; an answer
 * that is not of the function's form is `null`, and the route answers that as a failed read.
 *
 * The combined informe carries no name, no registro, no score and no id of a registro or of a person: per práctica
 * only how many registros stand at each level 0 to 4, or that the row is protected. A protected row carries NO
 * number at all (the database's NULLs are never turned into zeros); the screen then shows
 * `COMBINED_PROTECTED_SENTENCE`.
 *
 * The functions: `diseno_community_board`, `diseno_board_counts` (migration 20261213100400_diseno_boards),
 * `diseno_combined_counts`, `diseno_combined_communities` (migration 20261213100000_diseno_ruta_and_counts).
 *
 * Pure; safe in the browser (the screens import the types and the sentence from here).
 */
import { isPromesaState } from '@/lib/diseno/shared';
import type { PromesaState } from '@/lib/diseno/shared';

export type SubjectKind = 'course' | 'via';

/** The state of a diseño's legado, in the words of «Legados». */
export type LegadoState = 'sin_legado' | 'cargado' | 'entregado';

const LEGADO_STATES: readonly LegadoState[] = ['sin_legado', 'cargado', 'entregado'];

/** How many promesas stand in each state; a state with none is absent. */
export type PorEstado = Partial<Record<PromesaState, number>>;

/** PRD 7.2: what the screen shows on a protected row, instead of any number. */
export const COMBINED_PROTECTED_SENTENCE =
  'Aún no hay suficientes registros para mostrar esta práctica sin identificar a nadie.';

// ---------------------------------------------------------------------------------------------------------------
// «Diseño 2027 de mi comunidad»: diseno_community_board(p_year)
// ---------------------------------------------------------------------------------------------------------------

export interface ProximoHito {
  nombre: string;
  /** `YYYY-MM-DD`, or null when the hito has no end date. */
  fecha_fin: string | null;
}

/** A promesa the caller may read (from «Prometida» on, as the database gives it). */
export interface ComunidadPromesa {
  promesa_id: string;
  practica_name: string;
  state: PromesaState;
  /** The next hito of the terms in force (an overdue one still counts as next), or null. */
  proximo_hito: ProximoHito | null;
}

/** A course or school vía whose person a cargo belongs to the community. */
export interface ComunidadCurso {
  /** Only when the caller reads the diseño's legado; else null (the course is then not a link). */
  diseno_id: string | null;
  subject_kind: SubjectKind;
  /** The stored label (the screen words it with `subjectShortLabel`). */
  subject_label: string;
  a_cargo_name: string | null;
  /** Numbers by state, from «Prometida» on only. */
  por_estado: PorEstado;
  /** The same set, only those the caller may read; ordered by the database. */
  promesas: ComunidadPromesa[];
}

export interface Comunidad {
  community_id: string;
  community_name: string;
  school_id: number;
  school_name: string;
  /** One of the caller's roles there is lider_comunidad. */
  is_leader: boolean;
  /** The caller may open «Informe de mi comunidad» for this community. */
  puede_pedir_informe: boolean;
  cursos: ComunidadCurso[];
}

/** The answer of GET /api/diseno/comunidad. Never empty: a caller without a community gets the 404. */
export interface ComunidadBoard {
  year: number;
  comunidades: Comunidad[];
}

// ---------------------------------------------------------------------------------------------------------------
// «Diseño 2027 del colegio»: diseno_board_counts(p_school_id, p_year)
// ---------------------------------------------------------------------------------------------------------------

/** One diseño of the school and year: numbers only (drafts included as a number; no text, no práctica). */
export interface ColegioDiseno {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  /** The person a cargo now, or null when the subject has nobody. */
  a_cargo_name: string | null;
  legado_state: LegadoState;
  /** Numbers by state, «Borrador» included; empty for a diseño with no promesa. */
  por_estado: PorEstado;
}

/** The answer of GET /api/diseno/colegio. */
export interface ColegioBoard {
  school_id: number;
  year: number;
  /** In the database's order: courses before vías, then by label. */
  disenos: ColegioDiseno[];
}

// ---------------------------------------------------------------------------------------------------------------
// «Informe de mi comunidad», «Informe del colegio»: diseno_combined_counts, diseno_combined_communities
// ---------------------------------------------------------------------------------------------------------------

/** How many registros stand at level 0, 1, 2, 3 and 4 (index = level). */
export type PorNivel = [number, number, number, number, number];

interface CombinedPracticaBase {
  /** The vía's key (for example `evaluacion`). */
  area: string;
  proceso_name: string;
  practica_name: string;
  /** The práctica's key in the rubric (not a registro, not a person). */
  practica_key: string;
}

/** A row with enough registros: its numbers by level. */
export interface CombinedPracticaShown extends CombinedPracticaBase {
  protected: false;
  por_nivel: PorNivel;
}

/** A row with too few registros or people: no number at all; the screen shows `COMBINED_PROTECTED_SENTENCE`. */
export interface CombinedPracticaProtected extends CombinedPracticaBase {
  protected: true;
}

export type CombinedPractica = CombinedPracticaShown | CombinedPracticaProtected;

/**
 * The answer of GET /api/diseno/informe-combinado/colegio (`community_id` null) and …/comunidad. The prácticas in
 * the database's order (vía, then rubric order).
 */
export interface CombinedInforme {
  school_id: number;
  community_id: string | null;
  year: number;
  practicas: CombinedPractica[];
}

export interface CombinedCommunity {
  community_id: string;
  community_name: string;
}

/** The answer of GET /api/diseno/informe-combinado/comunidades. */
export interface CombinedCommunities {
  school_id: number;
  comunidades: CombinedCommunity[];
}

// ---------------------------------------------------------------------------------------------------------------
// Shaping
// ---------------------------------------------------------------------------------------------------------------

type Row = Record<string, unknown>;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback: string): string => (typeof value === 'string' && value !== '' ? value : fallback);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const id = (value: unknown): string | null => (typeof value === 'string' && UUID_FORM.test(value) ? value.toLowerCase() : null);
const positiveWhole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const subjectKind = (value: unknown): SubjectKind | null => (value === 'course' || value === 'via' ? value : null);
const legadoState = (value: unknown): LegadoState | null => LEGADO_STATES.find((s) => s === value) ?? null;
const DATE_FORM = /^\d{4}-\d{2}-\d{2}$/;

/** The name shown when the database gives none (it always gives one). */
const NO_NAME = 'Sin nombre';

/** `{ state: n }` as the database gives it: only known states with a whole number; nothing computed. */
function shapePorEstado(raw: unknown): PorEstado {
  const out: PorEstado = {};
  if (!isRow(raw)) return out;
  for (const [state, n] of Object.entries(raw)) {
    const value = count(n);
    if (isPromesaState(state) && value !== null) out[state] = value;
  }
  return out;
}

function shapeHito(raw: unknown): ProximoHito | null {
  if (!isRow(raw)) return null;
  const fechaFin = typeof raw.fecha_fin === 'string' && DATE_FORM.test(raw.fecha_fin) ? raw.fecha_fin : null;
  return { nombre: text(raw.nombre, '-'), fecha_fin: fechaFin };
}

function shapeComunidadPromesa(raw: unknown): ComunidadPromesa | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const state: unknown = raw.state;
  if (!promesaId || !isPromesaState(state)) return null;
  return {
    promesa_id: promesaId,
    practica_name: text(raw.practica_name, '-'),
    state,
    proximo_hito: shapeHito(raw.proximo_hito),
  };
}

function shapeComunidadCurso(raw: unknown): ComunidadCurso | null {
  if (!isRow(raw)) return null;
  const kind = subjectKind(raw.subject_kind);
  if (!kind) return null;
  return {
    diseno_id: id(raw.diseno_id),
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    a_cargo_name: textOrNull(raw.a_cargo_name),
    por_estado: shapePorEstado(raw.por_estado),
    promesas: Array.isArray(raw.promesas)
      ? raw.promesas.map(shapeComunidadPromesa).filter((p): p is ComunidadPromesa => p !== null)
      : [],
  };
}

function shapeComunidad(raw: unknown): Comunidad | null {
  if (!isRow(raw)) return null;
  const communityId = id(raw.community_id);
  const schoolId = positiveWhole(raw.school_id);
  if (!communityId || schoolId === null) return null;
  return {
    community_id: communityId,
    community_name: text(raw.community_name, NO_NAME),
    school_id: schoolId,
    school_name: text(raw.school_name, '-'),
    is_leader: raw.is_leader === true,
    puede_pedir_informe: raw.puede_pedir_informe === true,
    cursos: Array.isArray(raw.cursos)
      ? raw.cursos.map(shapeComunidadCurso).filter((c): c is ComunidadCurso => c !== null)
      : [],
  };
}

/** `diseno_community_board(p_year)`, passed through typed. */
export function shapeComunidadBoard(raw: unknown): ComunidadBoard | null {
  if (!isRow(raw)) return null;
  const year = positiveWhole(raw.year);
  if (year === null || !Array.isArray(raw.comunidades)) return null;
  return {
    year,
    comunidades: raw.comunidades.map(shapeComunidad).filter((c): c is Comunidad => c !== null),
  };
}

/**
 * `diseno_board_counts(p_school_id, p_year)` rows, grouped per diseño (in the order the database gives them). A
 * row with state NULL is a diseño with no promesa (no number). A row whose state is not one the platform knows is
 * dropped with its number, as an unknown key is. Nothing is added or computed.
 */
export function shapeColegioBoard(raw: unknown, schoolId: number, year: number): ColegioBoard | null {
  if (!Array.isArray(raw)) return null;
  const byDiseno = new Map<string, ColegioDiseno>();
  for (const row of raw) {
    if (!isRow(row)) continue;
    const disenoId = id(row.diseno_id);
    const kind = subjectKind(row.subject_kind);
    const legado = legadoState(row.legado_state);
    if (!disenoId || !kind || !legado) continue;
    let entry = byDiseno.get(disenoId);
    if (!entry) {
      entry = {
        diseno_id: disenoId,
        subject_kind: kind,
        subject_label: text(row.subject_label, '-'),
        a_cargo_name: textOrNull(row.a_cargo_name),
        legado_state: legado,
        por_estado: {},
      };
      byDiseno.set(disenoId, entry);
    }
    const n = count(row.count);
    const state: unknown = row.state;
    if (isPromesaState(state) && n !== null) entry.por_estado[state] = n;
  }
  return { school_id: schoolId, year, disenos: [...byDiseno.values()] };
}

function shapeCombinedRow(raw: unknown): CombinedPractica | null {
  if (!isRow(raw)) return null;
  const key = textOrNull(raw.practica_key);
  if (!key) return null;
  const base: CombinedPracticaBase = {
    area: text(raw.area, '-'),
    proceso_name: text(raw.proceso_name, '-'),
    practica_name: text(raw.practica_name, '-'),
    practica_key: key,
  };
  const levels = [raw.n0, raw.n1, raw.n2, raw.n3, raw.n4].map(count);
  // Numbers leave only when the database says the row is not protected AND gives all five: a NULL is never a zero.
  if (raw.protected !== false || levels.some((n) => n === null)) return { ...base, protected: true };
  return { ...base, protected: false, por_nivel: levels as PorNivel };
}

/** `diseno_combined_counts(p_school_id, p_year, p_community_id)` rows, one per práctica. */
export function shapeCombinedInforme(
  raw: unknown,
  schoolId: number,
  communityId: string | null,
  year: number
): CombinedInforme | null {
  if (!Array.isArray(raw)) return null;
  return {
    school_id: schoolId,
    community_id: communityId,
    year,
    practicas: raw.map(shapeCombinedRow).filter((p): p is CombinedPractica => p !== null),
  };
}

function shapeCombinedCommunity(raw: unknown): CombinedCommunity | null {
  if (!isRow(raw)) return null;
  const communityId = id(raw.community_id);
  return communityId ? { community_id: communityId, community_name: text(raw.community_name, NO_NAME) } : null;
}

/** `diseno_combined_communities(p_school_id)` rows. */
export function shapeCombinedCommunities(raw: unknown, schoolId: number): CombinedCommunities | null {
  if (!Array.isArray(raw)) return null;
  return {
    school_id: schoolId,
    comunidades: raw.map(shapeCombinedCommunity).filter((c): c is CombinedCommunity => c !== null),
  };
}
