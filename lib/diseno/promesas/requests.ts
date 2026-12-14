/**
 * «Diseño 2027», promesas (releases 3 and 4): what the routes read from a request, checked before any database call.
 *
 * The routes check only the FORM of a body (known keys, the right kinds of values, the keys an act needs); what a
 * value means (a level in range, a date in the year, a person who may provide, whether the caller may act at all)
 * is the database's to say, and its refusal is mapped by `errors.ts`. A body that does not have the form is a 400
 * with a sentence; nothing is sent then.
 *
 * Pure: no database, no request object. Server only by use.
 */
import { TRANSITIONS, isPromesaState, type PromesaAct, type PromesaState } from '../shared';
import { isUuid } from '../informes/caller';
import {
  SEGUIMIENTO_ACT_SPECS,
  isCondicionItem,
  isHitoItem,
  parseSpecKeys,
  specBodyKeys,
  type ActKeyCode,
  type ActSpec,
  type SeguimientoAct,
} from '../seguimiento/payload';
import { CIERRE_ACT_SPECS, type CierreAct } from '../cierre/payload';
import { isCleanString } from '../shared/nul';

/** The acts of release 3 the act route accepts (a person's acts, without 'editar'). */
export type PromesaRouteActR3 =
  | 'proponer'
  | 'eliminar'
  | 'aceptar'
  | 'devolver'
  | 'cuenta_conmigo'
  | 'no_puedo'
  | 'retirar'
  | 'revocar';

/** The acts of release 4 the act route accepts (R4 contract, section 3; rows 14 and 15 reuse release 3's acts). */
export type PromesaRouteActR4 = SeguimientoAct | CierreAct;

/**
 * The acts the act route accepts: exactly the acts in `TRANSITIONS` that a person (not 'system') performs, without
 * 'editar' (editing is the save). Release 4's acts are accepted here; until the database opens them (migrations
 * 20261214100000 and 20261214100100) it refuses them itself (`invalid_transition`, 409), and its view offers none.
 * Anything else ('editar', 'cambio_a_cargo', an unknown word) is answered as not found.
 */
export type PromesaRouteAct = PromesaRouteActR3 | PromesaRouteActR4;

export const PROMESA_ROUTE_ACTS_R3: readonly PromesaRouteActR3[] = [
  'proponer',
  'eliminar',
  'aceptar',
  'devolver',
  'cuenta_conmigo',
  'no_puedo',
  'retirar',
  'revocar',
];

/** In the order of the shared state table. */
export const PROMESA_ROUTE_ACTS_R4: readonly PromesaRouteActR4[] = [
  'renegociar',
  'aceptar_renegociacion',
  'rechazar_renegociacion',
  'retirar_renegociacion',
  'declarar_cumplimiento',
  'abrir_reclamo',
  'declarar_satisfaccion',
  'proponer_reparacion',
  'aceptar_reparacion',
  'devolver_reparacion',
  'nueva_promesa',
  'avance',
  'declarar_hito',
  'alerta_condicion',
  'dicha_ante_claustro',
  'hito_satisfaccion',
  'hito_devolver',
  'responder_avance',
  'responder_alerta',
];

export const PROMESA_ROUTE_ACTS: readonly PromesaRouteAct[] = [...PROMESA_ROUTE_ACTS_R3, ...PROMESA_ROUTE_ACTS_R4];

/** The acts of release 3 a person performs, read from the shared copy (a unit test proves it equals the list above). */
export function releaseThreePersonActs(): PromesaAct[] {
  const acts: PromesaAct[] = [];
  for (const t of TRANSITIONS) {
    if (t.release === 3 && t.actorKind !== 'system' && t.act !== 'editar' && !acts.includes(t.act)) acts.push(t.act);
  }
  return acts;
}

/** The acts of release 4 a person performs that release 3 has not already (a unit test proves it equals the list). */
export function releaseFourPersonActs(): PromesaAct[] {
  const earlier = releaseThreePersonActs();
  const acts: PromesaAct[] = [];
  for (const t of TRANSITIONS) {
    if (t.release === 4 && t.actorKind !== 'system' && !earlier.includes(t.act) && !acts.includes(t.act)) acts.push(t.act);
  }
  return acts;
}

export function parseRouteAct(raw: unknown): PromesaRouteAct | null {
  return PROMESA_ROUTE_ACTS.find((a) => a === raw) ?? null;
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const revisionOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

/** The keys of `p_fields` a screen may send (the save's own names; `expected_revision` is the route's to add). */
export const PROMESA_FIELD_KEYS = [
  'practica_key',
  'nivel_partida',
  'nivel_prometido',
  'fecha',
  'evidencia',
  'en_apoyo_de',
  'condiciones',
  'hitos',
] as const;

export type PromesaFieldKey = (typeof PROMESA_FIELD_KEYS)[number];

/**
 * The fields of a save, as `diseno_promesa_save` reads them. Every key optional; an absent key leaves the value as
 * it is, a null empties it; `condiciones` and `hitos` are the whole list each time.
 */
export interface PromesaFields {
  practica_key?: string;
  nivel_partida?: number | null;
  nivel_prometido?: number | null;
  /** YYYY-MM-DD. */
  fecha?: string | null;
  evidencia?: string | null;
  /** The id of a promesa already made, or null. */
  en_apoyo_de?: string | null;
  /** Without `condicion_key`: a new condición. */
  condiciones?: Array<{ condicion_key?: string | null; texto: string | null; provider_id: string }>;
  /** Without `hito_key`: a new hito. `mes_inicio` YYYY-MM or YYYY-MM-DD; `fecha_fin` YYYY-MM-DD. */
  hitos?: Array<{
    hito_key?: string | null;
    nombre?: string | null;
    mes_inicio?: string | null;
    fecha_fin?: string | null;
    evidencia?: string | null;
  }>;
}

const nullableString = (value: unknown) => value === null || typeof value === 'string';
const nullableNumber = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));
const onlyKeys = (row: Row, keys: readonly string[]) => Object.keys(row).every((k) => keys.includes(k));

/** The form of each field's value; the database says whether the value itself is valid. */
const FIELD_FORMS: Readonly<Record<PromesaFieldKey, (value: unknown) => boolean>> = {
  practica_key: (v) => typeof v === 'string',
  nivel_partida: nullableNumber,
  nivel_prometido: nullableNumber,
  fecha: nullableString,
  evidencia: nullableString,
  en_apoyo_de: nullableString,
  condiciones: (v) => Array.isArray(v) && v.every(isCondicionItem),
  hitos: (v) => Array.isArray(v) && v.every(isHitoItem),
};

/** `fields` of a body: an object with known keys only, each value of its form; anything else is null. */
export function parsePromesaFields(raw: unknown): PromesaFields | null {
  if (!isRow(raw)) return null;
  const out: Row = {};
  for (const [key, value] of Object.entries(raw)) {
    const form = (FIELD_FORMS as Record<string, (value: unknown) => boolean>)[key];
    if (!form || value === undefined || !form(value)) return null;
    out[key] = value;
  }
  return out as PromesaFields;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; reason: 'body' | 'revision' };

/** POST /api/diseno/cursos/[id]/promesas: `{ fields }` (a creation; no revision). */
export function parseCreateBody(body: unknown): Parsed<PromesaFields> {
  if (!isRow(body) || !onlyKeys(body, ['fields'])) return { ok: false, reason: 'body' };
  const fields = parsePromesaFields(body.fields);
  return fields ? { ok: true, value: fields } : { ok: false, reason: 'body' };
}

export interface SaveRequest {
  expectedState: PromesaState;
  expectedRevision: number;
  fields: PromesaFields;
}

/**
 * PUT /api/diseno/promesas/[id]: `{ expectedState, expectedRevision, fields }`. `expectedState` and
 * `expectedRevision` are the `state` and `revision` the screen read; a missing or malformed one is the
 * `revision` reason (400 «Falta saber qué versión…»).
 */
export function parseSaveBody(body: unknown): Parsed<SaveRequest> {
  if (!isRow(body) || !onlyKeys(body, ['expectedState', 'expectedRevision', 'fields'])) {
    return { ok: false, reason: 'body' };
  }
  const expectedRevision = revisionOf(body.expectedRevision);
  const expectedState: unknown = body.expectedState;
  if (expectedRevision === null || !isPromesaState(expectedState)) return { ok: false, reason: 'revision' };
  const fields = parsePromesaFields(body.fields);
  if (!fields) return { ok: false, reason: 'body' };
  return { ok: true, value: { expectedState, expectedRevision, fields } };
}

/** The keys each act of release 3 reads besides the common ones, and which of them it needs. */
const ACT_KEYS: Readonly<Record<PromesaRouteActR3, { optional: readonly string[]; required: readonly string[] }>> = {
  proponer: { optional: [], required: [] },
  eliminar: { optional: [], required: [] },
  aceptar: { optional: ['comment'], required: [] },
  devolver: { optional: [], required: ['comment'] },
  cuenta_conmigo: { optional: ['comment'], required: ['condicionId'] },
  no_puedo: { optional: [], required: ['condicionId', 'comment'] },
  retirar: { optional: ['comment'], required: [] },
  revocar: { optional: [], required: ['reason'] },
};

/** The table of each act of release 4 (`lib/diseno/seguimiento/payload.ts`, `lib/diseno/cierre/payload.ts`). */
export const PROMESA_R4_ACT_SPECS: Readonly<Record<PromesaRouteActR4, ActSpec>> = {
  ...SEGUIMIENTO_ACT_SPECS,
  ...CIERRE_ACT_SPECS,
};

const isReleaseThreeAct = (act: PromesaRouteAct): act is PromesaRouteActR3 =>
  (PROMESA_ROUTE_ACTS_R3 as readonly string[]).includes(act);

const COMMON_ACT_KEYS = ['act', 'expectedState', 'expectedRound', 'expectedTermsId', 'expectedRevision'];

/** The arguments of `diseno_promesa_act` built from a body. */
export interface ActRequest {
  act: PromesaRouteAct;
  expectedState: PromesaState;
  expectedRound: number;
  expectedTermsId: string | null;
  /** `p_payload`: only the act's own keys, in the database's names (release 4's acts add their own). */
  payload: {
    expected_revision?: number;
    comment?: string;
    reason?: string;
    condicion_id?: string;
  } & Record<string, unknown>;
}

/** A missing (or, for some keys, malformed) key the act needs, as the database's own code. */
export type ActMissingCode = 'comment_required' | 'reason_required' | 'condicion_required' | ActKeyCode;

export type ParsedAct =
  | { ok: true; value: ActRequest }
  | { ok: false; reason: 'body' | 'revision' }
  /** A missing key the act needs: the database's own message, so the sentence is the one the database would give. */
  | { ok: false; reason: 'missing'; code: ActMissingCode };

const MISSING_CODE: Readonly<Record<string, 'comment_required' | 'reason_required' | 'condicion_required'>> = {
  comment: 'comment_required',
  reason: 'reason_required',
  condicionId: 'condicion_required',
};

/** The acts that need `expectedRevision`: 'proponer' (release 3) and those the R4 contract names. */
export function actNeedsRevision(act: PromesaRouteAct): boolean {
  if (act === 'proponer') return true;
  return !isReleaseThreeAct(act) && PROMESA_R4_ACT_SPECS[act].revisionRequired === true;
}

/**
 * POST /api/diseno/promesas/[id]/acto, once the act is known: `{ act, expectedState, expectedRound,
 * expectedTermsId, expectedRevision?, ...the act's own keys }`. `expectedState`, `expectedRound` and
 * `expectedTermsId` are the view's `state`, `proposal_round` and `terms_id`; `expectedRevision` its `revision`,
 * REQUIRED for 'proponer', 'renegociar', 'declarar_cumplimiento' and 'nueva_promesa'. Text is sent as written (the
 * database trims it and checks its length).
 */
export function parseActBody(act: PromesaRouteAct, body: Row): ParsedAct {
  const r3 = isReleaseThreeAct(act) ? ACT_KEYS[act] : null;
  const spec = r3 ? null : PROMESA_R4_ACT_SPECS[act as PromesaRouteActR4];
  const ownKeys = r3 ? [...r3.optional, ...r3.required] : specBodyKeys(spec as ActSpec);
  if (!onlyKeys(body, [...COMMON_ACT_KEYS, ...ownKeys])) return { ok: false, reason: 'body' };

  const revisionGiven = body.expectedRevision !== undefined && body.expectedRevision !== null;
  const expectedRevision = revisionGiven ? revisionOf(body.expectedRevision) : null;
  if (revisionGiven && expectedRevision === null) return { ok: false, reason: 'revision' };
  if (actNeedsRevision(act) && expectedRevision === null) return { ok: false, reason: 'revision' };

  const expectedRound = revisionOf(body.expectedRound);
  const termsGiven: unknown = body.expectedTermsId;
  const expectedState: unknown = body.expectedState;
  if (
    !isPromesaState(expectedState) ||
    expectedRound === null ||
    !(termsGiven === null || isUuid(termsGiven))
  ) {
    return { ok: false, reason: 'body' };
  }

  const payload: ActRequest['payload'] = {};
  if (r3) {
    for (const key of ownKeys) {
      const value = body[key];
      if (value === undefined || value === null) continue;
      if (key === 'condicionId' ? !isUuid(value) : !isCleanString(value)) return { ok: false, reason: 'body' };
    }
    for (const key of r3.required) {
      const value = body[key];
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
        return { ok: false, reason: 'missing', code: MISSING_CODE[key] };
      }
    }
    if (typeof body.comment === 'string') payload.comment = body.comment;
    if (typeof body.reason === 'string') payload.reason = body.reason;
    if (typeof body.condicionId === 'string') payload.condicion_id = body.condicionId.toLowerCase();
  } else {
    const keys = parseSpecKeys(spec as ActSpec, body);
    if (keys.ok === false) return keys;
    Object.assign(payload, keys.payload);
  }
  if (expectedRevision !== null) payload.expected_revision = expectedRevision;

  return {
    ok: true,
    value: {
      act,
      expectedState,
      expectedRound,
      expectedTermsId: typeof termsGiven === 'string' ? termsGiven.toLowerCase() : null,
      payload,
    },
  };
}
