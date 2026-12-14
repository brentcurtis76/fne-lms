/**
 * «Diseño 2027», release 3: the shapes of what the home and the menu answer add to release 2's.
 *
 * Two database functions (migration 20261213100400_diseno_boards.sql), each asked with the caller's own session:
 *   - `diseno_home_more()`: «Mis cursos»'s collaborators, promesas by state and contraparte, «Donde colaboro» and
 *     «Esperan tu respuesta», read next to release 2's `diseno_home()` (which is not replaced);
 *   - `diseno_menu()`: which of the three menu entries the caller gets.
 * The answers are copied field by field into the shapes below (known keys only, as release 2's readers do), so
 * nothing the functions might add later reaches a page by accident. A row whose ids or numbers are not of their
 * kind is dropped; an answer that is not of the function's form is null, and the callers treat it as a failed
 * read. No state, number or permission is computed here: the only reshaping is the join of the cards' extras to
 * «Mis cursos» by diseño id.
 *
 * Pure and safe in the browser: the screens import these types.
 */
import type { DisenoCurso, DisenoHome } from '../reader';
import { isUuid } from '../ground/shapes';
import { isPromesaState, type PromesaState } from '../shared/states';

/** How many promesas of a diseño are in each state (promesas not deleted, drafts included), as the database counts them. */
export type PromesasPorEstado = Partial<Record<PromesaState, number>>;

/** What release 3 adds to one card of «Mis cursos»: joined to `misCursos` by `disenoId`, in the same order. */
export interface DisenoCursoMas {
  disenoId: string;
  /** The names of the active collaborators, by name; never the contraparte resolved now. */
  colaboradores: string[];
  colaboradoresCount: number;
  promesasPorEstado: PromesasPorEstado;
  /** The contraparte resolved now, or null. */
  contraparteName: string | null;
  choicePending?: boolean;
}

/** One card of «Donde colaboro»: a diseño of somebody else in which the caller is an active collaborator. */
export interface DisenoDondeColaboro {
  disenoId: string;
  schoolId: number;
  schoolName: string;
  year: number;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  legadoEntregado: boolean;
  aCargoName: string | null;
  colaboradores: string[];
  colaboradoresCount: number;
  promesasPorEstado: PromesasPorEstado;
  contraparteName: string | null;
}

/**
 * Why a promesa waits for the caller (release 4 widens the reader; R4 contract section 4). An entry without `kind`
 * is a release 3 answer and means `propuesta`. A kind not listed here is dropped, so nothing unknown is drawn.
 *   - `propuesta`: a proposal to accept or return (contraparte), or a pending condición of it (provider);
 *   - `renegociacion`: new terms to answer (contraparte), or a pending condición of the new terms (provider);
 *   - `hito`: a hito declared fulfilled, waiting for satisfacción (contraparte);
 *   - `alerta`: the realizador says a condición of the caller's is not met (provider);
 *   - `cumplimiento`: the promesa declared fulfilled, waiting for satisfacción or a reclamo (contraparte);
 *   - `reparacion`: a reparación proposed, waiting for an answer (contraparte).
 */
export type DisenoEsperaKind = 'propuesta' | 'renegociacion' | 'hito' | 'alerta' | 'cumplimiento' | 'reparacion';

/** For each kind, the parts (`as`) the contract lets it come with; any other pair is dropped. */
export const ESPERA_KIND_AS: Readonly<Record<DisenoEsperaKind, readonly ('contraparte' | 'provider')[]>> = {
  propuesta: ['contraparte', 'provider'],
  renegociacion: ['contraparte', 'provider'],
  hito: ['contraparte'],
  alerta: ['provider'],
  cumplimiento: ['contraparte'],
  reparacion: ['contraparte'],
};

export function isEsperaKind(value: unknown): value is DisenoEsperaKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ESPERA_KIND_AS, value);
}

/** One promesa that waits for the caller, as its contraparte or as the provider of a condición, and why (`kind`). */
export interface DisenoEsperaPromesa {
  promesaId: string;
  disenoId: string;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  realizadorName: string;
  practicaName: string;
  as: 'contraparte' | 'provider';
  /** Provider only; null for the contraparte. */
  condicionId: string | null;
  condicionTexto: string | null;
  /** When the wait began (the database's timestamp, as given): for a proposal, when the round was proposed. */
  since: string | null;
  proposalRound: number;
  /** The promesa's revision now: the screen sends it back with an act. */
  revision: number;
  /** Why it waits; `propuesta` for a release 3 answer. */
  kind: DisenoEsperaKind;
  /** The hito's key for `hito`; null otherwise. */
  hitoKey: string | null;
}

/** Per diseño a cargo: how many comments of others are open (not resolved, not deleted). */
export interface DisenoEsperaComentarios {
  disenoId: string;
  schoolName: string;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  open: number;
}

export interface DisenoEsperan {
  promesas: DisenoEsperaPromesa[];
  comentarios: DisenoEsperaComentarios[];
}

/** The keys release 3 adds to the home's answer. Always present; empty for a person with none of these things. */
export interface DisenoHomeMore {
  misCursosMas: DisenoCursoMas[];
  dondeColaboro: DisenoDondeColaboro[];
  esperan: DisenoEsperan;
}

/** The whole answer of `GET /api/diseno/inicio` from release 3 on: release 2's keys first, then the new ones. */
export type DisenoHomeFull = DisenoHome & DisenoHomeMore;

/** `diseno_home_more()` copied, before the join: `cursos` still keyed by diseño id. */
export interface DisenoHomeMoreRaw {
  cursos: DisenoCursoMas[];
  dondeColaboro: DisenoDondeColaboro[];
  esperan: DisenoEsperan;
}

/** The menu's three entries, each for its own people. */
export interface DisenoMenuEntries {
  /** «Diseño 2027» (`diseno_home_has_anything()`). */
  diseno: boolean;
  /** «Diseño 2027 de mi comunidad». */
  comunidad: boolean;
  /** «Diseño 2027 del colegio». */
  colegio: boolean;
}

/** The body of a 200 answer of `GET /api/diseno/menu`; `show` is the entry «Diseño 2027». */
export interface DisenoMenuAnswer {
  show: boolean;
  comunidad: boolean;
  colegio: boolean;
}

export const NO_MENU_ENTRIES: Readonly<DisenoMenuEntries> = Object.freeze({ diseno: false, comunidad: false, colegio: false });

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const id = (value: unknown): string | null => (isUuid(value) ? value.toLowerCase() : null);
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const positive = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
const kind = (value: unknown): 'course' | 'via' => (value === 'via' ? 'via' : 'course');
const rows = <T>(value: unknown, copy: (row: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(copy).filter((item): item is T => item !== null) : [];

function porEstado(value: unknown): PromesasPorEstado {
  const out: PromesasPorEstado = {};
  if (!isRow(value)) return out;
  for (const [state, n] of Object.entries(value)) {
    const number = count(n);
    if (isPromesaState(state) && number !== null) out[state] = number;
  }
  return out;
}

function toCursoMas(row: unknown): DisenoCursoMas | null {
  if (!isRow(row)) return null;
  const disenoId = id(row.diseno_id);
  if (!disenoId) return null;
  return {
    disenoId,
    colaboradores: names(row.colaboradores),
    colaboradoresCount: count(row.colaboradores_count) ?? 0,
    promesasPorEstado: porEstado(row.promesas_por_estado),
    contraparteName: textOrNull(row.contraparte_name),
    ...(row.choice_pending === true ? { choicePending: true } : {}),
  };
}

function toDondeColaboro(row: unknown): DisenoDondeColaboro | null {
  if (!isRow(row)) return null;
  const disenoId = id(row.diseno_id);
  const schoolId = positive(row.school_id);
  const year = positive(row.year);
  if (!disenoId || schoolId === null || year === null) return null;
  return {
    disenoId,
    schoolId,
    schoolName: text(row.school_name),
    year,
    subjectKind: kind(row.subject_kind),
    subjectLabel: text(row.subject_label),
    legadoEntregado: row.legado_entregado === true,
    aCargoName: textOrNull(row.a_cargo_name),
    colaboradores: names(row.colaboradores),
    colaboradoresCount: count(row.colaboradores_count) ?? 0,
    promesasPorEstado: porEstado(row.promesas_por_estado),
    contraparteName: textOrNull(row.contraparte_name),
  };
}

function toEsperaPromesa(row: unknown): DisenoEsperaPromesa | null {
  if (!isRow(row)) return null;
  const promesaId = id(row.promesa_id);
  const disenoId = id(row.diseno_id);
  const proposalRound = count(row.proposal_round);
  const revision = count(row.revision);
  const as = row.as === 'contraparte' || row.as === 'provider' ? row.as : null;
  if (!promesaId || !disenoId || proposalRound === null || revision === null || as === null) return null;
  const kindOf = row.kind === undefined || row.kind === null ? 'propuesta' : row.kind;
  if (!isEsperaKind(kindOf) || !ESPERA_KIND_AS[kindOf].includes(as)) return null;
  return {
    promesaId,
    disenoId,
    subjectKind: kind(row.subject_kind),
    subjectLabel: text(row.subject_label),
    realizadorName: text(row.realizador_name),
    practicaName: text(row.practica_name),
    as,
    condicionId: id(row.condicion_id),
    condicionTexto: textOrNull(row.condicion_texto),
    since: textOrNull(row.since),
    proposalRound,
    revision,
    kind: kindOf,
    hitoKey: kindOf === 'hito' ? id(row.hito_key) : null,
  };
}

function toEsperaComentarios(row: unknown): DisenoEsperaComentarios | null {
  if (!isRow(row)) return null;
  const disenoId = id(row.diseno_id);
  const open = count(row.open);
  if (!disenoId || open === null) return null;
  return {
    disenoId,
    schoolName: text(row.school_name),
    subjectKind: kind(row.subject_kind),
    subjectLabel: text(row.subject_label),
    open,
  };
}

/** Copies a `diseno_home_more()` answer; null when it is not that answer (a key missing or of another kind). */
export function shapeHomeMore(data: unknown): DisenoHomeMoreRaw | null {
  if (!isRow(data) || !Array.isArray(data.cursos) || !Array.isArray(data.donde_colaboro) || !isRow(data.esperan)) return null;
  const { promesas, comentarios } = data.esperan;
  if (!Array.isArray(promesas) || !Array.isArray(comentarios)) return null;
  return {
    cursos: rows(data.cursos, toCursoMas),
    dondeColaboro: rows(data.donde_colaboro, toDondeColaboro),
    esperan: { promesas: rows(promesas, toEsperaPromesa), comentarios: rows(comentarios, toEsperaComentarios) },
  };
}

/**
 * The one reshaping: each card of «Mis cursos» gets its extras by diseño id, in `misCursos`' order. A course the
 * second answer does not name gets no extras (the screen shows the card as release 2 does); an extra whose course
 * is not in `misCursos` is dropped.
 */
export function joinHome(home: DisenoHome, more: DisenoHomeMoreRaw): DisenoHomeFull {
  const byId = new Map(more.cursos.map((extra) => [extra.disenoId, extra] as const));
  const misCursosMas = home.misCursos
    .map((curso: DisenoCurso) => byId.get(curso.disenoId))
    .filter((extra): extra is DisenoCursoMas => extra !== undefined);
  return {
    misCursos: home.misCursos,
    miInforme: home.miInforme,
    misCursosMas,
    dondeColaboro: more.dondeColaboro,
    esperan: more.esperan,
  };
}

/** Copies a `diseno_menu()` answer: each entry true only when its key is exactly `true`; null when it is not an object. */
export function shapeMenu(data: unknown): DisenoMenuEntries | null {
  if (!isRow(data)) return null;
  return { diseno: data.diseno === true, comunidad: data.comunidad === true, colegio: data.colegio === true };
}
