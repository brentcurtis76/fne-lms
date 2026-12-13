/**
 * «Diseño 2027», release 4 («closing»): last year's closings in the legado of a course (PRD 8.5, last point; R4
 * contract, sections 4 and 5, `diseno_legado_cierres`).
 *
 * `readLegadoCierres` calls `diseno_legado_cierres(p_diseno_id)` with the CALLER's own session: the database decides
 * who is a legado reader of the diseño, whether the school is on, and which earlier diseño and promesas belong to it,
 * and answers null to anyone else. `shapeLegadoCierres` copies the answer key by key, keeping only the contract's
 * keys, so that nothing the database might add later (a registro, an answer, a score, another level) leaves the
 * server by accident. The only levels kept are the three the contract names: `nivel_partida`, `nivel_prometido`,
 * `nivel_alcanzado`.
 *
 * Server only (the shape is pure, but the reader calls the database).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { PROMESA_STATE_INFO, isLevel, isPromesaState, type Level, type PromesaState } from '../shared';

/** A link as a closing keeps it: an https address and a line saying what it is (null when none). */
export interface LegadoCierreLink {
  url: string;
  label: string | null;
}

/** One final promesa of the earlier year, with the contract's keys only. */
export interface LegadoCierreItem {
  state: PromesaState;
  via_name: string | null;
  proceso_name: string | null;
  practica_name: string | null;
  realizador_name: string | null;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  nivel_alcanzado: Level | null;
  evidence_links: LegadoCierreLink[];
  material_legado: LegadoCierreLink[];
  que_funciono: string | null;
  que_no_funciono: string | null;
  que_recomiendo: string | null;
  revoke_reason: string | null;
  closed_at: string | null;
}

/** The answer of `diseno_legado_cierres`: the earlier diseño, its year and its closings. */
export interface LegadoCierresAnswer {
  diseno_id: string;
  year: number;
  cierres: LegadoCierreItem[];
}

export type LegadoCierresResult =
  | { kind: 'ok'; answer: LegadoCierresAnswer }
  | { kind: 'not_found' }
  | { kind: 'error' };

type Row = Record<string, unknown>;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HTTPS_FORM = /^https:\/\/\S+$/i;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const levelOrNull = (value: unknown): Level | null => (isLevel(value) ? value : null);

function readLink(raw: unknown): LegadoCierreLink | null {
  if (!isRow(raw) || typeof raw.url !== 'string' || !HTTPS_FORM.test(raw.url)) return null;
  return { url: raw.url, label: textOrNull(raw.label) };
}

function readLinks(raw: unknown): LegadoCierreLink[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(readLink).filter((l): l is LegadoCierreLink => l !== null);
}

/** One closing; null for a row that is not one, or whose state is not a final one. */
export function shapeLegadoCierre(raw: unknown): LegadoCierreItem | null {
  if (!isRow(raw) || !isPromesaState(raw.state) || !PROMESA_STATE_INFO[raw.state].final) return null;
  return {
    state: raw.state,
    via_name: textOrNull(raw.via_name),
    proceso_name: textOrNull(raw.proceso_name),
    practica_name: textOrNull(raw.practica_name),
    realizador_name: textOrNull(raw.realizador_name),
    nivel_partida: levelOrNull(raw.nivel_partida),
    nivel_prometido: levelOrNull(raw.nivel_prometido),
    nivel_alcanzado: levelOrNull(raw.nivel_alcanzado),
    evidence_links: readLinks(raw.evidence_links),
    material_legado: readLinks(raw.material_legado),
    que_funciono: textOrNull(raw.que_funciono),
    que_no_funciono: textOrNull(raw.que_no_funciono),
    que_recomiendo: textOrNull(raw.que_recomiendo),
    revoke_reason: textOrNull(raw.revoke_reason),
    closed_at: textOrNull(raw.closed_at),
  };
}

/** The whole answer, key by key; null when it is not of the function's form. */
export function shapeLegadoCierres(raw: unknown): LegadoCierresAnswer | null {
  if (!isRow(raw) || typeof raw.diseno_id !== 'string' || !UUID_FORM.test(raw.diseno_id)) return null;
  if (typeof raw.year !== 'number' || !Number.isSafeInteger(raw.year) || raw.year <= 0) return null;
  if (!Array.isArray(raw.cierres)) return null;
  const cierres = raw.cierres.map(shapeLegadoCierre).filter((c): c is LegadoCierreItem => c !== null);
  return { diseno_id: raw.diseno_id.toLowerCase(), year: raw.year, cierres };
}

/**
 * `diseno_legado_cierres(p_diseno_id)` with the person's own session. A null answer (not a legado reader, a school
 * that is off, an unknown diseño, no earlier year) and a P0002 refusal are `not_found`; any other error, a throw or
 * an answer of another form is `error`.
 */
export async function readLegadoCierres(session: SupabaseClient, disenoId: string): Promise<LegadoCierresResult> {
  try {
    const { data, error } = await session.rpc('diseno_legado_cierres', { p_diseno_id: disenoId });
    if (error) {
      return (error as { code?: unknown }).code === 'P0002' ? { kind: 'not_found' } : { kind: 'error' };
    }
    if (data === null || data === undefined) return { kind: 'not_found' };
    const answer = shapeLegadoCierres(data);
    return answer ? { kind: 'ok', answer } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
