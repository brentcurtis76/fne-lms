/**
 * «Diseño 2027», release 3: the shapes of the tab «Ruta» of a diseño (PRD 7.1), and the copy of the database's
 * three answers into them.
 *
 * The route reads three database answers with the caller's own session:
 *   - `diseno_ruta(p_diseno_id)`: the vías, procesos and prácticas with the five level texts (NULL for anybody who
 *     may not read the legado of the diseño);
 *   - `diseno_ruta_levels(p_diseno_id)`: the 2026 level per práctica, only for the people the database gives it to
 *     (no rows for anybody else);
 *   - `diseno_promesas_of(p_diseno_id)`: the promesas of the diseño the caller may read, with their state.
 * Every answer is copied field by field: unknown keys are ignored, so nothing the functions add later reaches a
 * browser by accident. No level is worked out here: a level is shown only where the database gave one.
 *
 * Pure, no server-only import: the tab's component imports the types.
 */
import { isLevel, isPromesaState, promesaStateInfo } from '@/lib/diseno/shared';
import type { Level, PromesaState } from '@/lib/diseno/shared';

/** One descriptor of a level: the indicator's name and the rubric's text for that level. */
export interface RutaDescriptor {
  indicador: string;
  texto: string;
}

/** One of the five levels of a práctica with its rubric texts (may be none). */
export interface RutaNivel {
  nivel: Level;
  descriptores: RutaDescriptor[];
}

/** A promesa of the diseño on a práctica, as far as the ruta shows it. */
export interface RutaPromesa {
  promesaId: string;
  state: PromesaState;
}

export interface RutaPractica {
  practicaKey: string;
  practicaName: string;
  /** Always the five levels 0 to 4, in order. */
  niveles: RutaNivel[];
  /** The 2026 level the database gave for this práctica; null when it gave none (no registro, or not for you). */
  nivelRegistro: Level | null;
  /** The promesas of the diseño on this práctica that the caller may read. */
  promesas: RutaPromesa[];
  /** True when one of those promesas is still open (not deleted, not final): no new promesa can be made here. */
  ocupada: boolean;
}

export interface RutaProceso {
  /** Null for an older rubric without procesos. */
  procesoName: string | null;
  practicas: RutaPractica[];
}

export interface RutaVia {
  area: string;
  viaName: string;
  /** Where the vía's rubric comes from; null while the vía has no rubric yet (it then shows no prácticas). */
  basis: 'registro' | 'published' | null;
  procesos: RutaProceso[];
}

/** The answer of `GET /api/diseno/cursos/<id>/ruta`. */
export interface RutaCurso {
  disenoId: string;
  subjectKind: 'course' | 'via';
  vias: RutaVia[];
  /** At least one práctica carries a 2026 level. */
  conNiveles: boolean;
  /**
   * The diseño has no 2026 registro: no vía's rubric comes from a registro and no level was given (S6b). False when
   * a registro exists but its levels are not for this caller.
   */
  sinRegistro: boolean;
}

type Row = Record<string, unknown>;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const uuidOrNull = (value: unknown): string | null =>
  typeof value === 'string' && UUID_FORM.test(value) ? value.toLowerCase() : null;
const nonBlank = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

function toDescriptor(value: unknown): RutaDescriptor | null {
  if (!isRow(value)) return null;
  const texto = nonBlank(value.texto);
  if (texto === null) return null;
  return { indicador: typeof value.indicador === 'string' ? value.indicador : '', texto };
}

/** Always five levels 0..4; texts taken only from an entry of the answer with that exact level. */
function toNiveles(value: unknown): RutaNivel[] {
  const given = Array.isArray(value) ? value.filter(isRow) : [];
  return ([0, 1, 2, 3, 4] as Level[]).map((nivel) => {
    const entry = given.find((row) => row.nivel === nivel);
    const descriptores = entry && Array.isArray(entry.descriptores) ? entry.descriptores : [];
    return {
      nivel,
      descriptores: descriptores.map(toDescriptor).filter((d): d is RutaDescriptor => d !== null),
    };
  });
}

/**
 * The 2026 levels from `diseno_ruta_levels` rows: practica_key → level. A row whose level is not exactly 0..4 is
 * dropped (nothing is rounded or clamped here); the first row of a key wins.
 */
export function shapeRutaLevels(data: unknown): Map<string, Level> {
  const levels = new Map<string, Level>();
  if (!Array.isArray(data)) return levels;
  for (const row of data) {
    if (!isRow(row)) continue;
    const key = nonBlank(row.practica_key);
    if (key === null || levels.has(key) || !isLevel(row.nivel)) continue;
    levels.set(key, row.nivel);
  }
  return levels;
}

/** The promesas from a `diseno_promesas_of` answer, by práctica key, in the order given. Null or no list: none. */
export function shapeRutaPromesas(data: unknown): Map<string, RutaPromesa[]> {
  const byKey = new Map<string, RutaPromesa[]>();
  if (!isRow(data) || !Array.isArray(data.promesas)) return byKey;
  for (const row of data.promesas) {
    if (!isRow(row)) continue;
    const promesaId = uuidOrNull(row.promesa_id);
    const key = nonBlank(row.practica_key);
    if (promesaId === null || key === null || !isPromesaState(row.state)) continue;
    const list = byKey.get(key) ?? [];
    list.push({ promesaId, state: row.state });
    byKey.set(key, list);
  }
  return byKey;
}

/**
 * An open promesa holds the práctica: the database's rule (`diseno_promesa.open_mark`, error `practica_taken`):
 * not deleted (the list never holds deleted ones) and not in a final state.
 */
export function holdsPractica(promesas: RutaPromesa[]): boolean {
  return promesas.some((p) => promesaStateInfo(p.state)?.final === false);
}

const BASES = new Set(['registro', 'published']);

/**
 * Copies a `diseno_ruta` answer, with the levels and promesas read beside it, into the tab's shape; null when the
 * answer is not that function's answer. Prácticas are grouped under their vía (by `area`) and, inside it, under
 * consecutive runs of the same proceso, in the order the database gives.
 */
export function shapeRuta(
  data: unknown,
  levels: Map<string, Level>,
  promesas: Map<string, RutaPromesa[]>
): RutaCurso | null {
  if (!isRow(data) || !Array.isArray(data.vias) || !Array.isArray(data.practicas)) return null;
  const disenoId = uuidOrNull(data.diseno_id);
  if (disenoId === null) return null;

  const vias: RutaVia[] = [];
  const byArea = new Map<string, RutaVia>();
  for (const row of data.vias) {
    if (!isRow(row)) continue;
    const area = nonBlank(row.area);
    if (area === null || byArea.has(area)) continue;
    const basis = typeof row.basis === 'string' && BASES.has(row.basis) ? (row.basis as RutaVia['basis']) : null;
    const via: RutaVia = { area, viaName: nonBlank(row.via_name) ?? area, basis, procesos: [] };
    vias.push(via);
    byArea.set(area, via);
  }

  let conNiveles = false;
  const seen = new Set<string>();
  for (const row of data.practicas) {
    if (!isRow(row)) continue;
    const practicaKey = nonBlank(row.practica_key);
    const area = nonBlank(row.area);
    const practicaName = nonBlank(row.practica_name);
    if (practicaKey === null || area === null || practicaName === null || seen.has(practicaKey)) continue;
    const via = byArea.get(area);
    if (!via) continue;
    seen.add(practicaKey);
    const procesoName = nonBlank(row.proceso_name);
    const nivelRegistro = levels.get(practicaKey) ?? null;
    if (nivelRegistro !== null) conNiveles = true;
    const own = promesas.get(practicaKey) ?? [];
    const practica: RutaPractica = {
      practicaKey,
      practicaName: practicaName.trim(),
      niveles: toNiveles(row.niveles),
      nivelRegistro,
      promesas: own,
      ocupada: holdsPractica(own),
    };
    const last = via.procesos[via.procesos.length - 1];
    if (last && last.procesoName === procesoName) last.practicas.push(practica);
    else via.procesos.push({ procesoName, practicas: [practica] });
  }

  return {
    disenoId,
    subjectKind: data.subject_kind === 'via' ? 'via' : 'course',
    vias,
    conNiveles,
    sinRegistro: !conNiveles && !vias.some((via) => via.basis === 'registro'),
  };
}
