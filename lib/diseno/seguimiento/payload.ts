/**
 * «Diseño 2027», release 4 («realising»): the FORM of the act route's body for each act that follows a promesa
 * while it is realised (R4 contract, section 3, rows 12 to 17 and 26 to 28), and the one generic reader the act
 * route uses for every release-4 act (the closing acts' table is in `lib/diseno/cierre/payload.ts`).
 *
 * Each act is a table of its own keys: the body's key (camelCase where the contract gives one in brackets), the
 * key of `p_payload` (the database's name), the form of the value, and whether it is required. A key that is not
 * in the act's table is refused (400). As for release 3, the route checks only the form; what a value means (a
 * level in range, a date in the year, a hito still open, the caller's own condición) is the database's to say.
 * A required key that is missing gets the database's own code, so the sentence is the one the database would give.
 *
 * Pure: no database, no request object.
 */

import { isCleanString } from '../shared/nul';

type Row = Record<string, unknown>;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const onlyKeys = (row: Row, keys: readonly string[]) => Object.keys(row).every((k) => keys.includes(k));
const nullableString = (value: unknown) => value === null || isCleanString(value);

/** One condición of a list, as the save route sends it (`condicion_key` absent or null: a new condición). */
export function isCondicionItem(raw: unknown): boolean {
  if (!isRow(raw) || !onlyKeys(raw, ['condicion_key', 'texto', 'provider_id'])) return false;
  if (raw.condicion_key !== undefined && !nullableString(raw.condicion_key)) return false;
  if (raw.texto !== undefined && !nullableString(raw.texto)) return false;
  return isCleanString(raw.provider_id);
}

/** One hito of a list, as the save route sends it (`hito_key` absent or null: a new hito). */
export function isHitoItem(raw: unknown): boolean {
  if (!isRow(raw) || !onlyKeys(raw, ['hito_key', 'nombre', 'mes_inicio', 'fecha_fin', 'evidencia'])) return false;
  return ['hito_key', 'nombre', 'mes_inicio', 'fecha_fin', 'evidencia'].every(
    (k) => raw[k] === undefined || nullableString(raw[k])
  );
}

/** One link `{ url, label? }`: a string url and, when given, a string label (the database checks «https://» and lengths). */
function isLinkItem(raw: unknown, labelRequired: boolean): boolean {
  if (!isRow(raw) || !onlyKeys(raw, ['url', 'label'])) return false;
  if (!isCleanString(raw.url)) return false;
  if (labelRequired) return isCleanString(raw.label) && raw.label.trim() !== '';
  return raw.label === undefined || nullableString(raw.label);
}

/** The codes a missing or malformed key may answer with (each has its sentence in `lib/diseno/promesas/errors.ts`). */
export type ActKeyCode =
  | 'comment_required'
  | 'reason_required'
  | 'condicion_required'
  | 'texto_required'
  | 'note_required'
  | 'links_required'
  | 'invalid_links'
  | 'reconocimiento_required'
  | 'answer_required'
  | 'invalid_fecha'
  | 'nivel_alcanzado_required'
  | 'material_required'
  | 'texts_required';

export type KeyForm =
  /** A string (sent as written; the database trims it). */
  | 'text'
  /** An id (sent in lower case). */
  | 'uuid'
  /** True or false. */
  | 'boolean'
  /** A level 0 to 4 (an integer). */
  | 'level'
  /** A number or null (a level the database checks). */
  | 'nullableNumber'
  /** A string or null. */
  | 'nullableText'
  /** «YYYY-MM-DD». */
  | 'day'
  /** Links `{ url, label? }`. */
  | 'links'
  /** Links whose label is required (material de legado). */
  | 'labelledLinks'
  /** The whole list of condiciones, as the save sends it. */
  | 'condiciones'
  /** The whole list of hitos, as the save sends it. */
  | 'hitos';

export interface KeySpec {
  /** The key of the route's body. */
  body: string;
  /** The key of `p_payload`. */
  payload: string;
  form: KeyForm;
  /**
   * 'required': present and not empty (a blank text or an empty list is missing). 'present': the key must be
   * there, null allowed and passed on as null. 'optional': absent or null leaves it out.
   */
  need: 'required' | 'present' | 'optional';
  /** The code when a required key is missing (none: the body's general 400). */
  missing?: ActKeyCode;
  /** The code when the value is not of its form (none: the body's general 400). */
  invalid?: ActKeyCode;
}

export interface ActSpec {
  keys: readonly KeySpec[];
  /** The act needs `expectedRevision` (R4 contract, section 3: chosen there). */
  revisionRequired?: boolean;
}

const FORMS: Readonly<Record<KeyForm, (value: unknown) => boolean>> = {
  text: isCleanString,
  uuid: (v) => typeof v === 'string' && UUID_FORM.test(v),
  boolean: (v) => typeof v === 'boolean',
  level: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4,
  nullableNumber: (v) => v === null || (typeof v === 'number' && Number.isFinite(v)),
  nullableText: nullableString,
  day: (v) => typeof v === 'string' && DAY_FORM.test(v),
  links: (v) => Array.isArray(v) && v.every((x) => isLinkItem(x, false)),
  labelledLinks: (v) => Array.isArray(v) && v.every((x) => isLinkItem(x, true)),
  condiciones: (v) => Array.isArray(v) && v.every(isCondicionItem),
  hitos: (v) => Array.isArray(v) && v.every(isHitoItem),
};

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/** A link as sent on: the url, and the label only when there is one. */
function cleanLink(raw: unknown): { url: string; label?: string } {
  const row = raw as Row;
  return typeof row.label === 'string' ? { url: row.url as string, label: row.label } : { url: row.url as string };
}

export type ParsedKeys =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; reason: 'body' }
  | { ok: false; reason: 'missing'; code: ActKeyCode };

/** The body keys an act's table allows (the route adds its common keys). */
export function specBodyKeys(spec: ActSpec): string[] {
  return spec.keys.map((k) => k.body);
}

/**
 * The act's own keys of a body, read by its table into `p_payload`. The caller has already refused keys outside the
 * table and read the common keys. First every given value is checked for its form, then every required key.
 */
export function parseSpecKeys(spec: ActSpec, body: Row): ParsedKeys {
  for (const key of spec.keys) {
    const value = body[key.body];
    if (value === undefined || value === null) continue;
    if (!FORMS[key.form](value)) {
      return key.invalid ? { ok: false, reason: 'missing', code: key.invalid } : { ok: false, reason: 'body' };
    }
  }
  for (const key of spec.keys) {
    const value = body[key.body];
    if (key.need === 'present' && value === undefined) return { ok: false, reason: 'body' };
    if (key.need === 'present' && value === null && !FORMS[key.form](null)) return { ok: false, reason: 'body' };
    if (key.need === 'required' && isEmpty(value)) {
      return key.missing ? { ok: false, reason: 'missing', code: key.missing } : { ok: false, reason: 'body' };
    }
  }
  const payload: Record<string, unknown> = {};
  for (const key of spec.keys) {
    const value = body[key.body];
    if (value === undefined) continue;
    if (value === null) {
      if (key.need === 'present') payload[key.payload] = null;
      continue;
    }
    if (key.form === 'uuid') payload[key.payload] = (value as string).toLowerCase();
    else if (key.form === 'links' || key.form === 'labelledLinks') payload[key.payload] = (value as unknown[]).map(cleanLink);
    else payload[key.payload] = value;
  }
  return { ok: true, payload };
}

// ---------------------------------------------------------------------------------------------------------------
// The acts of migration 20261214100000 (R4 contract, section 3, "M11")
// ---------------------------------------------------------------------------------------------------------------

export type SeguimientoAct =
  | 'renegociar'
  | 'aceptar_renegociacion'
  | 'rechazar_renegociacion'
  | 'retirar_renegociacion'
  | 'avance'
  | 'declarar_hito'
  | 'alerta_condicion'
  | 'dicha_ante_claustro'
  | 'hito_satisfaccion'
  | 'hito_devolver'
  | 'responder_avance'
  | 'responder_alerta';

const comment = (need: KeySpec['need']): KeySpec => ({
  body: 'comment',
  payload: 'comment',
  form: 'text',
  need,
  missing: 'comment_required',
});
const hitoKey: KeySpec = { body: 'hitoKey', payload: 'hito_key', form: 'uuid', need: 'required' };
const condicionId: KeySpec = {
  body: 'condicionId',
  payload: 'condicion_id',
  form: 'uuid',
  need: 'required',
  missing: 'condicion_required',
};

/**
 * Row 14 («Cuenta conmigo» in «En renegociación») and row 15 («No puedo») use release 3's acts `cuenta_conmigo` and
 * `no_puedo` with their release-3 keys; they are read by `lib/diseno/promesas/requests.ts` and are not here.
 */
export const SEGUIMIENTO_ACT_SPECS: Readonly<Record<SeguimientoAct, ActSpec>> = {
  renegociar: {
    revisionRequired: true,
    keys: [
      { body: 'reason', payload: 'reason', form: 'text', need: 'required', missing: 'reason_required' },
      // The new terms, every key present (R4 contract: "all keys required"), under the save's own names.
      { body: 'nivel_prometido', payload: 'nivel_prometido', form: 'nullableNumber', need: 'present' },
      { body: 'fecha', payload: 'fecha', form: 'nullableText', need: 'present' },
      { body: 'evidencia', payload: 'evidencia', form: 'nullableText', need: 'present' },
      { body: 'condiciones', payload: 'condiciones', form: 'condiciones', need: 'present' },
      { body: 'hitos', payload: 'hitos', form: 'hitos', need: 'present' },
    ],
  },
  aceptar_renegociacion: { keys: [comment('optional')] },
  rechazar_renegociacion: { keys: [comment('required')] },
  retirar_renegociacion: { keys: [] },
  avance: {
    keys: [
      { body: 'texto', payload: 'texto', form: 'text', need: 'required', missing: 'texto_required' },
      { body: 'links', payload: 'links', form: 'links', need: 'optional', invalid: 'invalid_links' },
      { body: 'hitoKey', payload: 'hito_key', form: 'uuid', need: 'optional' },
    ],
  },
  declarar_hito: {
    keys: [
      hitoKey,
      { body: 'note', payload: 'note', form: 'text', need: 'required', missing: 'note_required' },
      {
        body: 'links',
        payload: 'links',
        form: 'links',
        need: 'required',
        missing: 'links_required',
        invalid: 'invalid_links',
      },
      { body: 'peopleNamed', payload: 'people_named', form: 'text', need: 'optional' },
    ],
  },
  alerta_condicion: { keys: [condicionId, comment('required')] },
  dicha_ante_claustro: {
    keys: [{ body: 'fecha', payload: 'fecha', form: 'day', need: 'required', missing: 'invalid_fecha', invalid: 'invalid_fecha' }],
  },
  hito_satisfaccion: {
    keys: [
      hitoKey,
      {
        body: 'reconocimiento',
        payload: 'reconocimiento',
        form: 'text',
        need: 'required',
        missing: 'reconocimiento_required',
      },
    ],
  },
  hito_devolver: { keys: [hitoKey, comment('required')] },
  responder_avance: {
    keys: [
      { body: 'avanceId', payload: 'avance_id', form: 'uuid', need: 'required' },
      { body: 'comment', payload: 'comment', form: 'text', need: 'required', missing: 'answer_required' },
    ],
  },
  responder_alerta: {
    keys: [condicionId, { body: 'resuelta', payload: 'resuelta', form: 'boolean', need: 'required' }, comment('optional')],
  },
};
