/**
 * «Diseño 2027», release 4 («realising»): the shapes of the promesa view's new keys that follow a promesa while it
 * is being realised (R4 contract, section 4, part D1): a hito's declaration and closing, the avances, a condición's
 * alert, the open renegotiation and the past terms, and the extra ids an offer of `puede` may carry.
 *
 * Pure and safe in the browser (no server module is imported), so that the server's shapes
 * (`lib/diseno/promesas/shapes.ts`) and the browser's reader (`lib/diseno/promesas/client.ts`) read these keys with
 * ONE set of functions. Each reader keeps only the known keys; an entry whose id is not an id is dropped. A group of
 * keys the database does not send (before migration 20261214100000 is in) is left out of the answer altogether, so
 * a release-3 view reads exactly as before; a group that is sent is read whole (a missing key of it gives null,
 * false or []).
 */
import { isCondicionAlertState, isLevel, type CondicionAlertState, type Level } from '../shared';

type Row = Record<string, unknown>;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
export const idOf = (value: unknown): string | null =>
  typeof value === 'string' && UUID_FORM.test(value) ? value.toLowerCase() : null;
export const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
export const anyText = (value: unknown): string => (typeof value === 'string' ? value : '');
export const countOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
export const levelOf = (value: unknown): Level | null => (isLevel(value) ? value : null);
export const hasKey = (row: Row, key: string): boolean => Object.prototype.hasOwnProperty.call(row, key);
export const hasAnyKey = (row: Row, keys: readonly string[]): boolean => keys.some((k) => hasKey(row, k));
export const listOf = <T>(value: unknown, shape: (raw: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(shape).filter((x): x is T => x !== null) : [];

// ---------------------------------------------------------------------------------------------------------------
// Links (avances, a hito's declaration, the closing's evidence and material de legado)
// ---------------------------------------------------------------------------------------------------------------

/** One link as the database stores it: `{ url "https://...", label }` (the label may be missing, except in material). */
export interface PromesaLinkItem {
  url: string;
  label: string | null;
}

export function readLinkItem(raw: unknown): PromesaLinkItem | null {
  if (!isRow(raw) || typeof raw.url !== 'string' || raw.url === '') return null;
  return { url: raw.url, label: textOrNull(raw.label) };
}

export function readLinks(raw: unknown): PromesaLinkItem[] {
  return listOf(raw, readLinkItem);
}

// ---------------------------------------------------------------------------------------------------------------
// Hitos: the declaration and its answer (added to each entry of `hitos[]` and `renegociacion.hitos[]`)
// ---------------------------------------------------------------------------------------------------------------

export interface HitoDetalle {
  declared_at: string | null;
  declared_note: string | null;
  declared_links: PromesaLinkItem[];
  people_named: string | null;
  reconocimiento: string | null;
  closed_at: string | null;
  returned_comment: string | null;
}

const HITO_DETALLE_KEYS = [
  'declared_at',
  'declared_note',
  'declared_links',
  'people_named',
  'reconocimiento',
  'closed_at',
  'returned_comment',
] as const;

/** The release-4 keys of one hito entry: all of them when the database sends any, else none (`{}`). */
export function readHitoDetalle(raw: Row): Partial<HitoDetalle> {
  if (!hasAnyKey(raw, HITO_DETALLE_KEYS)) return {};
  return {
    declared_at: textOrNull(raw.declared_at),
    declared_note: textOrNull(raw.declared_note),
    declared_links: readLinks(raw.declared_links),
    people_named: textOrNull(raw.people_named),
    reconocimiento: textOrNull(raw.reconocimiento),
    closed_at: textOrNull(raw.closed_at),
    returned_comment: textOrNull(raw.returned_comment),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Condiciones: the alert «Esta condición no se está cumpliendo» (added to each entry of `condiciones[]`)
// ---------------------------------------------------------------------------------------------------------------

export interface CondicionAlerta {
  alert_state: CondicionAlertState;
  alert_comment: string | null;
  alert_at: string | null;
  alert_answer_comment: string | null;
}

const CONDICION_ALERTA_KEYS = ['alert_state', 'alert_comment', 'alert_at', 'alert_answer_comment'] as const;

/** The alert keys of one condición entry: all of them when the database sends any, else none (`{}`). */
export function readCondicionAlerta(raw: Row): Partial<CondicionAlerta> {
  if (!hasAnyKey(raw, CONDICION_ALERTA_KEYS)) return {};
  return {
    alert_state: isCondicionAlertState(raw.alert_state) ? raw.alert_state : 'none',
    alert_comment: textOrNull(raw.alert_comment),
    alert_at: textOrNull(raw.alert_at),
    alert_answer_comment: textOrNull(raw.alert_answer_comment),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Avances
// ---------------------------------------------------------------------------------------------------------------

export interface PromesaAvance {
  avance_id: string;
  /** The hito the avance is about, or null for the promesa as a whole. */
  hito_key: string | null;
  texto: string;
  links: PromesaLinkItem[];
  author_name: string | null;
  created_at: string | null;
  /** The contraparte's one answer, or null while there is none. */
  answer_text: string | null;
  answered_by_name: string | null;
  answered_at: string | null;
}

export function readAvance(raw: unknown): PromesaAvance | null {
  if (!isRow(raw)) return null;
  const avanceId = idOf(raw.avance_id);
  if (!avanceId) return null;
  return {
    avance_id: avanceId,
    hito_key: idOf(raw.hito_key),
    texto: anyText(raw.texto),
    links: readLinks(raw.links),
    author_name: textOrNull(raw.author_name),
    created_at: textOrNull(raw.created_at),
    answer_text: textOrNull(raw.answer_text),
    answered_by_name: textOrNull(raw.answered_by_name),
    answered_at: textOrNull(raw.answered_at),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The open renegotiation and the past terms
// ---------------------------------------------------------------------------------------------------------------

/** `renegociacion`: the terms proposed while the promesa is «En renegociación»; condiciones and hitos as the view's. */
export interface PromesaRenegociacion<C, H> {
  terms_id: string;
  terms_no: number | null;
  reason: string | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  created_at: string | null;
  contraparte_accepted: boolean;
  condiciones: C[];
  hitos: H[];
}

/** Null when the key is null, absent, or has no terms id. The condiciones and hitos are read as the view's own. */
export function readRenegociacion<C, H>(
  raw: unknown,
  condicion: (raw: unknown) => C | null,
  hito: (raw: unknown) => H | null
): PromesaRenegociacion<C, H> | null {
  if (!isRow(raw)) return null;
  const termsId = idOf(raw.terms_id);
  if (!termsId) return null;
  return {
    terms_id: termsId,
    terms_no: countOf(raw.terms_no),
    reason: textOrNull(raw.reason),
    nivel_prometido: levelOf(raw.nivel_prometido),
    fecha: textOrNull(raw.fecha),
    evidencia: textOrNull(raw.evidencia),
    created_at: textOrNull(raw.created_at),
    contraparte_accepted: raw.contraparte_accepted === true,
    condiciones: listOf(raw.condiciones, condicion),
    hitos: listOf(raw.hitos, hito),
  };
}

export type TermsKind = 'original' | 'renegotiation';
export type TermsStatus = 'editing' | 'agreed' | 'proposed' | 'superseded' | 'declined' | 'abandoned';
const TERMS_KINDS: readonly TermsKind[] = ['original', 'renegotiation'];
const TERMS_STATUSES: readonly TermsStatus[] = ['editing', 'agreed', 'proposed', 'superseded', 'declined', 'abandoned'];

/**
 * One entry of `terminos_anteriores[]`. The contract names its keys «id, no, kind, status, levels, fecha, evidencia,
 * reason, decided_at»; this reads `terms_id` or `id`, `terms_no` or `no`, and the levels as `nivel_partida` and
 * `nivel_prometido` (believed), and always answers with the names below.
 */
export interface PromesaTerminoAnterior {
  terms_id: string;
  terms_no: number | null;
  kind: TermsKind | null;
  status: TermsStatus | null;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  reason: string | null;
  decided_at: string | null;
}

export function readTerminoAnterior(raw: unknown): PromesaTerminoAnterior | null {
  if (!isRow(raw)) return null;
  const termsId = idOf(raw.terms_id) ?? idOf(raw.id);
  if (!termsId) return null;
  return {
    terms_id: termsId,
    terms_no: countOf(raw.terms_no) ?? countOf(raw.no),
    kind: TERMS_KINDS.find((k) => k === raw.kind) ?? null,
    status: TERMS_STATUSES.find((s) => s === raw.status) ?? null,
    nivel_partida: levelOf(raw.nivel_partida),
    nivel_prometido: levelOf(raw.nivel_prometido),
    fecha: textOrNull(raw.fecha),
    evidencia: textOrNull(raw.evidencia),
    reason: textOrNull(raw.reason),
    decided_at: textOrNull(raw.decided_at),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Offers of `puede`: the thing an act is about
// ---------------------------------------------------------------------------------------------------------------

/** The ids an offer may carry (a provider's condición, a hito, an avance); absent keys are left out. */
export interface OfferTarget {
  condicion_id?: string;
  hito_key?: string;
  avance_id?: string;
}

const TARGET_KEYS = ['condicion_id', 'hito_key', 'avance_id'] as const;

/** The target ids of an offer, or null when one of them is given but is not an id (the offer is then dropped). */
export function readOfferTarget(raw: Row): OfferTarget | null {
  const out: OfferTarget = {};
  for (const key of TARGET_KEYS) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    const parsed = idOf(value);
    if (!parsed) return null;
    out[key] = parsed;
  }
  return out;
}
