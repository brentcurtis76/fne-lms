/**
 * «Diseño 2027», release 4 («closing»): the shapes of the promesa view's new keys that close a promesa (R4 contract,
 * section 4, part D2): the closing (`cierre`), the reclamo with its reparaciones, the reconocimientos, who may add
 * one (`puede_reconocer`), the promesa this one was born from (`nace_de`) and «Registro posterior».
 *
 * Pure and safe in the browser, read by both the server's shapes and the browser's reader. Only the known keys are
 * kept. The database already answers each caller with only what that caller may read (the reclamo is null for a
 * caller who may not see it, «Registro posterior» is null for anyone but a legado reader): a shape never fills one in.
 * A key the database does not send yet (before migration 20261214100100 is in) gives null or [].
 */
import { isPromesaState, type Level, type PromesaState } from '../shared';
import {
  anyText,
  countOf,
  idOf,
  isRow,
  levelOf,
  listOf,
  readLinks,
  textOrNull,
  type PromesaLinkItem,
} from '../seguimiento/shapes';

/** `cierre`: what the person a cargo declared at the close, the contraparte's satisfacción, or a revoke's reason. */
export interface PromesaCierre {
  nivel_alcanzado: Level | null;
  evidence_links: PromesaLinkItem[];
  material_legado: PromesaLinkItem[];
  que_funciono: string | null;
  que_no_funciono: string | null;
  que_recomiendo: string | null;
  declared_at: string | null;
  satisfaccion_at: string | null;
  reconocimiento: string | null;
  revoke_reason: string | null;
}

export function readCierre(raw: unknown): PromesaCierre | null {
  if (!isRow(raw)) return null;
  return {
    nivel_alcanzado: levelOf(raw.nivel_alcanzado),
    evidence_links: readLinks(raw.evidence_links),
    material_legado: readLinks(raw.material_legado),
    que_funciono: textOrNull(raw.que_funciono),
    que_no_funciono: textOrNull(raw.que_no_funciono),
    que_recomiendo: textOrNull(raw.que_recomiendo),
    declared_at: textOrNull(raw.declared_at),
    satisfaccion_at: textOrNull(raw.satisfaccion_at),
    reconocimiento: textOrNull(raw.reconocimiento),
    revoke_reason: textOrNull(raw.revoke_reason),
  };
}

export type ReparacionDecision = 'pending' | 'accepted' | 'returned';
export const REPARACION_DECISIONS: readonly ReparacionDecision[] = ['pending', 'accepted', 'returned'];

export interface PromesaReparacion {
  reparacion_id: string;
  round_no: number | null;
  texto: string;
  nueva_promesa_follows: boolean;
  proposed_at: string | null;
  decision: ReparacionDecision;
  decision_comment: string | null;
  decided_at: string | null;
}

export function readReparacion(raw: unknown): PromesaReparacion | null {
  if (!isRow(raw)) return null;
  const reparacionId = idOf(raw.reparacion_id);
  const decision = REPARACION_DECISIONS.find((d) => d === raw.decision);
  if (!reparacionId || !decision) return null;
  return {
    reparacion_id: reparacionId,
    round_no: countOf(raw.round_no),
    texto: anyText(raw.texto),
    nueva_promesa_follows: raw.nueva_promesa_follows === true,
    proposed_at: textOrNull(raw.proposed_at),
    decision,
    decision_comment: textOrNull(raw.decision_comment),
    decided_at: textOrNull(raw.decided_at),
  };
}

/** `reclamo`: null when there is none, or for a caller the database does not let read it. */
export interface PromesaReclamo {
  texto: string;
  opened_by_name: string | null;
  opened_at: string | null;
  reparaciones: PromesaReparacion[];
}

export function readReclamo(raw: unknown): PromesaReclamo | null {
  if (!isRow(raw)) return null;
  return {
    texto: anyText(raw.texto),
    opened_by_name: textOrNull(raw.opened_by_name),
    opened_at: textOrNull(raw.opened_at),
    reparaciones: listOf(raw.reparaciones, readReparacion),
  };
}

export interface PromesaReconocimiento {
  reconocimiento_id: string;
  /** The hito it thanks for, or null for the promesa as a whole. */
  hito_key: string | null;
  author_name: string | null;
  texto: string;
  created_at: string | null;
  mine: boolean;
}

export function readReconocimiento(raw: unknown): PromesaReconocimiento | null {
  if (!isRow(raw)) return null;
  const reconocimientoId = idOf(raw.reconocimiento_id);
  if (!reconocimientoId) return null;
  return {
    reconocimiento_id: reconocimientoId,
    hito_key: idOf(raw.hito_key),
    author_name: textOrNull(raw.author_name),
    texto: anyText(raw.texto),
    created_at: textOrNull(raw.created_at),
    mine: raw.mine === true,
  };
}

/** `puede_reconocer`: whether the caller may add a reconocimiento to the promesa, and to which hitos. */
export interface PuedeReconocer {
  promesa: boolean;
  hito_keys: string[];
}

/** Never null: a missing key means the caller may add none. */
export function readPuedeReconocer(raw: unknown): PuedeReconocer {
  if (!isRow(raw)) return { promesa: false, hito_keys: [] };
  return { promesa: raw.promesa === true, hito_keys: listOf(raw.hito_keys, idOf) };
}

/** `nace_de`: the promesa closed with reparación this one was born from (only when the caller may read it). */
export interface PromesaNaceDe {
  promesa_id: string;
  practica_name: string;
  state: PromesaState;
}

export function readNaceDe(raw: unknown): PromesaNaceDe | null {
  if (!isRow(raw)) return null;
  const promesaId = idOf(raw.promesa_id);
  if (!promesaId || !isPromesaState(raw.state)) return null;
  return { promesa_id: promesaId, practica_name: textOrNull(raw.practica_name) ?? '-', state: raw.state };
}

/** «Registro posterior: [level] ([month year])», for legado readers only (the database sends null to anyone else). */
export interface RegistroPosterior {
  nivel: Level;
  /** As the database sends it (a month: «YYYY-MM» or a date). */
  registered_month: string | null;
}

export function readRegistroPosterior(raw: unknown): RegistroPosterior | null {
  if (!isRow(raw)) return null;
  const nivel = levelOf(raw.nivel);
  return nivel === null ? null : { nivel, registered_month: textOrNull(raw.registered_month) };
}
