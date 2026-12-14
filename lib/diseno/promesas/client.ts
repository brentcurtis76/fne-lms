/**
 * Diseño 2027, releases 3 and 4: the browser's fetchers for the page of one promesa (`/diseno/promesas/<id>`).
 *
 * GET `/api/diseno/promesas/<id>` (the view: which part the caller has and which acts the database offers now) and
 * POST `/api/diseno/promesas/<id>/acto` (one act). Like the other Diseño clients they never throw: every answer is one
 * of the four kinds of `DisenoClientResult` (`ok`, `not_found`, `refused` with the route's sentence, `failed`).
 *
 * The types are defined HERE, not imported from `./shapes`: that file imports `../informes/caller`, a server module.
 * They copy the view route's answer key for key (snake_case, as the route sends it). The browser re-checks every
 * body itself and keeps only the known keys. Nothing here decides who may act: the page draws exactly the acts the
 * view's `puede` lists, and every act carries the `expected…` keys taken from the view the page last read, so the
 * database refuses it (409) when the promesa changed meanwhile.
 *
 * Release 4 (R4 contract, sections 3 and 4): the view's new keys are read by `../seguimiento/shapes` and
 * `../cierre/shapes` (pure; the same readers as the server's) and are optional in the type, filled by
 * `readPromesaView`; the acts of release 4 go through `actOnPromesa` with the route's body keys.
 */
import { requestDiseno, isRow, type DisenoClientResult } from '../contrapartes/client';
import {
  ACTOR_KINDS,
  isCondicionAnswer,
  isHitoState,
  isLevel,
  isPromesaState,
  type ActorKind,
  type CondicionAnswer,
  type HitoState,
  type Level,
  type PromesaState,
} from '../shared';

import {
  readCondicionAlerta,
  readHitoDetalle,
  readOfferTarget,
  type CondicionAlerta,
  type HitoDetalle,
  type PromesaAvance,
  type PromesaLinkItem,
  type PromesaRenegociacion,
  type PromesaTerminoAnterior,
} from '../seguimiento/shapes';
import { readNuevaPromesaId, readViewR4, type PromesaViewR4 } from '../seguimiento/view';
import type {
  PromesaCierre,
  PromesaNaceDe,
  PromesaReclamo,
  PromesaReconocimiento,
  PuedeReconocer,
  RegistroPosterior,
} from '../cierre/shapes';

export type { DisenoClientResult } from '../contrapartes/client';
export type {
  PromesaViewR4,
  PromesaAvance,
  PromesaLinkItem,
  PromesaRenegociacion,
  PromesaTerminoAnterior,
  PromesaCierre,
  PromesaNaceDe,
  PromesaReclamo,
  PromesaReconocimiento,
  PuedeReconocer,
  RegistroPosterior,
};

export type PromesaSubjectKind = 'course' | 'via';

/** The acts the act route takes (release 3, a person's acts, without 'editar'). */
export type PromesaActName = 'proponer' | 'eliminar' | 'aceptar' | 'devolver' | 'cuenta_conmigo' | 'no_puedo' | 'retirar' | 'revocar';
export const PROMESA_ACT_NAMES: readonly PromesaActName[] = [
  'proponer',
  'eliminar',
  'aceptar',
  'devolver',
  'cuenta_conmigo',
  'no_puedo',
  'retirar',
  'revocar',
];

/**
 * The acts of release 4 the act route takes (R4 contract, section 3). Rows 14 and 15 («Cuenta conmigo» and «No
 * puedo» in «En renegociación») are release 3's `cuenta_conmigo` and `no_puedo`. Kept apart from `PromesaActName`,
 * whose texts the release-3 page already has.
 */
export type PromesaR4ActName =
  | 'renegociar'
  | 'aceptar_renegociacion'
  | 'rechazar_renegociacion'
  | 'retirar_renegociacion'
  | 'declarar_cumplimiento'
  | 'abrir_reclamo'
  | 'declarar_satisfaccion'
  | 'proponer_reparacion'
  | 'aceptar_reparacion'
  | 'devolver_reparacion'
  | 'nueva_promesa'
  | 'avance'
  | 'declarar_hito'
  | 'alerta_condicion'
  | 'dicha_ante_claustro'
  | 'hito_satisfaccion'
  | 'hito_devolver'
  | 'responder_avance'
  | 'responder_alerta';
export const PROMESA_R4_ACT_NAMES: readonly PromesaR4ActName[] = [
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

/** An offer of the view: an act, or 'editar' (the save is offered: a link to the form, never an act button). */
export type PromesaOfferName = PromesaActName | PromesaR4ActName | 'editar';
export interface PromesaOffer {
  act: PromesaOfferName;
  /** A provider's acts name the condición they answer. */
  condicion_id?: string;
  /** A hito's acts (release 4) name the hito. */
  hito_key?: string;
  /** «Responder» to an avance (release 4) names the avance. */
  avance_id?: string;
}

export interface PromesaLinkView {
  promesa_id: string;
  subject_kind: PromesaSubjectKind;
  subject_label: string;
  realizador_name: string | null;
  via_name: string | null;
  practica_name: string;
  state: PromesaState;
}

/** Release 4 adds the alert keys (filled by `readPromesaView`). */
export interface PromesaCondicionView extends Partial<CondicionAlerta> {
  condicion_id: string;
  condicion_key: string;
  texto: string;
  /**
   * The person who gives the condición, only when the database sends it (to the person a cargo); absent otherwise.
   * The renegotiation pop-up sends it back for every condición (R4 contract, row 12).
   */
  provider_id?: string;
  provider_name: string | null;
  answer: CondicionAnswer;
  answer_comment: string | null;
  answered_at: string | null;
  mine: boolean;
}

/** Release 4 adds the declaration's keys (filled by `readPromesaView`). */
export interface PromesaHitoView extends Partial<HitoDetalle> {
  hito_id: string;
  hito_key: string;
  nombre: string | null;
  mes_inicio: string | null;
  fecha_fin: string | null;
  evidencia: string | null;
  state: HitoState;
}

export interface PromesaSostieneView {
  promesa_id: string;
  subject_kind: PromesaSubjectKind;
  subject_label: string;
  realizador_name: string | null;
  practica_name: string;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  state: PromesaState;
}

export interface PromesaHistoriaView {
  acted_at: string;
  act: string;
  actor_name: string | null;
  actor_kind: ActorKind;
  from_state: PromesaState | null;
  to_state: PromesaState | null;
  proposal_round: number | null;
  comment: string | null;
}

/** The answer of GET /api/diseno/promesas/<id>, as the browser keeps it. */
/** Release 4's keys (`PromesaViewR4`) are in the answer only when the database sends them. */
export interface PromesaView extends PromesaViewR4<PromesaCondicionView, PromesaHitoView> {
  promesa_id: string;
  diseno_id: string;
  school_id: number;
  year: number;
  subject_kind: PromesaSubjectKind;
  subject_label: string;
  state: PromesaState;
  proposal_round: number;
  revision: number;
  terms_id: string | null;
  practica_key: string;
  area: string | null;
  via_name: string | null;
  proceso_name: string | null;
  practica_name: string;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  dicha_ante_claustro: string | null;
  proposed_at: string | null;
  made_at: string | null;
  closed_at: string | null;
  realizador_name: string | null;
  contraparte_name: string | null;
  contraparte_accepted: boolean;
  necesita_contraparte: boolean;
  espera_realizador: boolean;
  proponer_bloqueado: 'no_contraparte' | 'choice_pending' | null;
  plazo_vencido: boolean;
  condiciones: PromesaCondicionView[];
  hitos: PromesaHitoView[];
  en_apoyo_de: PromesaLinkView | null;
  sostienen: PromesaSostieneView[];
  historia: PromesaHistoriaView[];
  puede: PromesaOffer[];
  caller: { is_realizador: boolean; is_contraparte: boolean; is_provider: boolean };
}

/** The answer of POST /api/diseno/promesas/<id>/acto. */
export interface PromesaActResult {
  promesa_id: string;
  state: PromesaState;
  proposal_round: number;
  terms_id: string | null;
  revision: number;
  deleted: boolean;
  /** After «Hacer una nueva promesa»: the new promesa's id (open it with `promesaPageHref`); else null. */
  nueva_promesa_id?: string | null;
}

/** A link as an act sends it: `{ url, label? }` (the url begins with «https://»). */
export interface PromesaLinkInput {
  url: string;
  label?: string;
}

/** A condición of a renegotiation's terms, as the form sends it (no `condicion_key`: a new one). */
export interface PromesaCondicionInput {
  condicion_key?: string | null;
  texto: string | null;
  provider_id: string;
}

/** A hito of a renegotiation's terms, as the form sends it (no `hito_key`: a new one). */
export interface PromesaHitoInput {
  hito_key?: string | null;
  nombre?: string | null;
  mes_inicio?: string | null;
  fecha_fin?: string | null;
  evidencia?: string | null;
}

/**
 * One act of release 4 as the page asks for it, with the act route's body keys (R4 contract, section 3, the keys in
 * brackets; the new terms of 'renegociar' keep the save's own names, as the contract writes them).
 */
export type PromesaR4ActRequest =
  | {
      act: 'renegociar';
      reason: string;
      nivel_prometido: number | null;
      fecha: string | null;
      evidencia: string | null;
      condiciones: PromesaCondicionInput[];
      hitos: PromesaHitoInput[];
    }
  | { act: 'aceptar_renegociacion'; comment?: string }
  | { act: 'rechazar_renegociacion'; comment: string }
  | { act: 'retirar_renegociacion' }
  | { act: 'avance'; texto: string; links?: PromesaLinkInput[]; hitoKey?: string | null }
  | { act: 'declarar_hito'; hitoKey: string; note: string; links: PromesaLinkInput[]; peopleNamed?: string }
  | { act: 'alerta_condicion'; condicionId: string; comment: string }
  /** «YYYY-MM-DD», a day of the promesa's year. */
  | { act: 'dicha_ante_claustro'; fecha: string }
  | { act: 'hito_satisfaccion'; hitoKey: string; reconocimiento: string }
  | { act: 'hito_devolver'; hitoKey: string; comment: string }
  | { act: 'responder_avance'; avanceId: string; comment: string }
  | { act: 'responder_alerta'; condicionId: string; resuelta: boolean; comment?: string }
  | {
      act: 'declarar_cumplimiento';
      nivelAlcanzado: number;
      evidenceLinks: PromesaLinkInput[];
      materialLegado: Array<{ url: string; label: string }>;
      queFunciono: string;
      queNoFunciono: string;
      queRecomiendo: string;
    }
  | { act: 'abrir_reclamo'; texto: string }
  | { act: 'declarar_satisfaccion'; reconocimiento: string }
  | { act: 'proponer_reparacion'; texto: string; nuevaPromesaFollows: boolean }
  | { act: 'aceptar_reparacion' }
  | { act: 'devolver_reparacion'; comment: string }
  | { act: 'nueva_promesa' };

/** One act as the page asks for it: the act and its own keys (the `expected…` keys come from the view). */
export type PromesaActRequest =
  | { act: 'proponer' }
  | { act: 'eliminar' }
  | { act: 'retirar' }
  | { act: 'aceptar'; comment?: string }
  | { act: 'devolver'; comment: string }
  | { act: 'cuenta_conmigo'; condicionId: string; comment?: string }
  | { act: 'no_puedo'; condicionId: string; comment: string }
  | { act: 'revocar'; reason: string }
  | PromesaR4ActRequest;

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (value: unknown): string | null => (typeof value === 'string' && UUID_FORM.test(value) ? value.toLowerCase() : null);
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' && value !== '' ? value : fallback);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const level = (value: unknown): Level | null => (isLevel(value) ? value : null);
const state = (value: unknown): PromesaState | null => (isPromesaState(value) ? value : null);
const subjectKind = (value: unknown): PromesaSubjectKind | null => (value === 'course' || value === 'via' ? value : null);
const list = <T>(value: unknown, shape: (raw: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(shape).filter((x): x is T => x !== null) : [];

/** The page's own address of a promesa. */
export function promesaPageHref(promesaId: string): string {
  return `/diseno/promesas/${encodeURIComponent(promesaId)}`;
}

/** The form's page for this promesa («Editar», when the view offers 'editar'). */
export function promesaEditHref(disenoId: string, promesaId: string): string {
  return `/diseno/${encodeURIComponent(disenoId)}/promesas/nueva?promesa=${encodeURIComponent(promesaId)}`;
}

export function promesaApi(promesaId: string): string {
  return `/api/diseno/promesas/${encodeURIComponent(promesaId)}`;
}

export function promesaActApi(promesaId: string): string {
  return `${promesaApi(promesaId)}/acto`;
}

function readLink(raw: unknown): PromesaLinkView | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const kind = subjectKind(raw.subject_kind);
  const st = state(raw.state);
  if (!promesaId || !kind || !st) return null;
  return {
    promesa_id: promesaId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    realizador_name: textOrNull(raw.realizador_name),
    via_name: textOrNull(raw.via_name),
    practica_name: text(raw.practica_name, '-'),
    state: st,
  };
}

function readCondicion(raw: unknown): PromesaCondicionView | null {
  const base = readCondicionBase(raw);
  if (!base || !isRow(raw)) return null;
  // `provider_id` only when the database sent an id: a release-3 reader and other people read as before.
  const providerId = id(raw.provider_id);
  return { ...base, ...(providerId ? { provider_id: providerId } : {}), ...readCondicionAlerta(raw) };
}

function readCondicionBase(raw: unknown): PromesaCondicionView | null {
  if (!isRow(raw)) return null;
  const condicionId = id(raw.condicion_id);
  const condicionKey = id(raw.condicion_key);
  if (!condicionId || !condicionKey || !isCondicionAnswer(raw.answer)) return null;
  return {
    condicion_id: condicionId,
    condicion_key: condicionKey,
    texto: typeof raw.texto === 'string' ? raw.texto : '',
    provider_name: textOrNull(raw.provider_name),
    answer: raw.answer,
    answer_comment: textOrNull(raw.answer_comment),
    answered_at: textOrNull(raw.answered_at),
    mine: raw.mine === true,
  };
}

function readHito(raw: unknown): PromesaHitoView | null {
  const base = readHitoBase(raw);
  return base && isRow(raw) ? { ...base, ...readHitoDetalle(raw) } : null;
}

function readHitoBase(raw: unknown): PromesaHitoView | null {
  if (!isRow(raw)) return null;
  const hitoId = id(raw.hito_id);
  const hitoKey = id(raw.hito_key);
  if (!hitoId || !hitoKey || !isHitoState(raw.state)) return null;
  return {
    hito_id: hitoId,
    hito_key: hitoKey,
    nombre: textOrNull(raw.nombre),
    mes_inicio: textOrNull(raw.mes_inicio),
    fecha_fin: textOrNull(raw.fecha_fin),
    evidencia: textOrNull(raw.evidencia),
    state: raw.state,
  };
}

function readSostiene(raw: unknown): PromesaSostieneView | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const kind = subjectKind(raw.subject_kind);
  const st = state(raw.state);
  if (!promesaId || !kind || !st) return null;
  return {
    promesa_id: promesaId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    realizador_name: textOrNull(raw.realizador_name),
    practica_name: text(raw.practica_name, '-'),
    nivel_partida: level(raw.nivel_partida),
    nivel_prometido: level(raw.nivel_prometido),
    state: st,
  };
}

function readHistoria(raw: unknown): PromesaHistoriaView | null {
  if (!isRow(raw)) return null;
  const actorKind = ACTOR_KINDS.find((k) => k === raw.actor_kind);
  if (!actorKind || typeof raw.act !== 'string' || raw.act === '' || typeof raw.acted_at !== 'string') return null;
  return {
    acted_at: raw.acted_at,
    act: raw.act,
    actor_name: textOrNull(raw.actor_name),
    actor_kind: actorKind,
    from_state: state(raw.from_state),
    to_state: state(raw.to_state),
    proposal_round: count(raw.proposal_round),
    comment: textOrNull(raw.comment),
  };
}

const OFFER_NAMES: readonly PromesaOfferName[] = [...PROMESA_ACT_NAMES, ...PROMESA_R4_ACT_NAMES, 'editar'];

function readOffer(raw: unknown): PromesaOffer | null {
  if (!isRow(raw)) return null;
  const act = OFFER_NAMES.find((a) => a === raw.act);
  if (!act) return null;
  const target = readOfferTarget(raw);
  return target ? { act, ...target } : null;
}

/**
 * The view route's answer, kept only when it is of its form (else null: the page treats it as a failed read).
 * Unknown offers are dropped ('cambio_contraparte', a word the route does not take); release 4's acts are kept,
 * each with the condición, hito or avance it is about. No value is `undefined`, so the server page can hand the
 * result to the browser as it is.
 */
export function readPromesaView(body: unknown): PromesaView | null {
  if (!isRow(body)) return null;
  const promesaId = id(body.promesa_id);
  const disenoId = id(body.diseno_id);
  const kind = subjectKind(body.subject_kind);
  const st = state(body.state);
  const schoolId = count(body.school_id);
  const year = count(body.year);
  const round = count(body.proposal_round);
  const revision = count(body.revision);
  const caller = isRow(body.caller) ? body.caller : null;
  if (
    !promesaId ||
    !disenoId ||
    !kind ||
    !st ||
    !schoolId ||
    !year ||
    round === null ||
    revision === null ||
    !caller ||
    typeof body.practica_key !== 'string'
  ) {
    return null;
  }
  return {
    promesa_id: promesaId,
    diseno_id: disenoId,
    school_id: schoolId,
    year,
    subject_kind: kind,
    subject_label: text(body.subject_label, '-'),
    state: st,
    proposal_round: round,
    revision,
    terms_id: id(body.terms_id),
    practica_key: body.practica_key,
    area: textOrNull(body.area),
    via_name: textOrNull(body.via_name),
    proceso_name: textOrNull(body.proceso_name),
    practica_name: text(body.practica_name, '-'),
    nivel_partida: level(body.nivel_partida),
    nivel_prometido: level(body.nivel_prometido),
    fecha: textOrNull(body.fecha),
    evidencia: textOrNull(body.evidencia),
    dicha_ante_claustro: textOrNull(body.dicha_ante_claustro),
    proposed_at: textOrNull(body.proposed_at),
    made_at: textOrNull(body.made_at),
    closed_at: textOrNull(body.closed_at),
    realizador_name: textOrNull(body.realizador_name),
    contraparte_name: textOrNull(body.contraparte_name),
    contraparte_accepted: body.contraparte_accepted === true,
    necesita_contraparte: body.necesita_contraparte === true,
    espera_realizador: body.espera_realizador === true,
    proponer_bloqueado:
      body.proponer_bloqueado === 'no_contraparte' || body.proponer_bloqueado === 'choice_pending'
        ? body.proponer_bloqueado
        : null,
    plazo_vencido: body.plazo_vencido === true,
    condiciones: list(body.condiciones, readCondicion),
    hitos: list(body.hitos, readHito),
    en_apoyo_de: readLink(body.en_apoyo_de),
    sostienen: list(body.sostienen, readSostiene),
    historia: list(body.historia, readHistoria),
    puede: list(body.puede, readOffer),
    caller: {
      is_realizador: caller.is_realizador === true,
      is_contraparte: caller.is_contraparte === true,
      is_provider: caller.is_provider === true,
    },
    ...readViewR4(body, readCondicion, readHito),
  };
}

export function readActResult(body: unknown): PromesaActResult | null {
  if (!isRow(body)) return null;
  const promesaId = id(body.promesa_id);
  const st = state(body.state);
  const round = count(body.proposal_round);
  const revision = count(body.revision);
  if (!promesaId || !st || round === null || revision === null) return null;
  return {
    promesa_id: promesaId,
    state: st,
    proposal_round: round,
    terms_id: id(body.terms_id),
    revision,
    deleted: body.deleted === true,
    ...readNuevaPromesaId(body),
  };
}

/**
 * The body of one act: the act, the `expected…` keys from the view the page last read (`expectedTermsId` always
 * present, null or a uuid), and the act's own keys only (the route refuses a key of another act).
 */
export function actBody(view: Pick<PromesaView, 'state' | 'proposal_round' | 'terms_id' | 'revision'>, request: PromesaActRequest) {
  const base = {
    act: request.act,
    expectedState: view.state,
    expectedRound: view.proposal_round,
    expectedTermsId: view.terms_id,
    expectedRevision: view.revision,
  };
  switch (request.act) {
    case 'aceptar':
      return request.comment ? { ...base, comment: request.comment } : base;
    case 'devolver':
      return { ...base, comment: request.comment };
    case 'cuenta_conmigo':
      return request.comment
        ? { ...base, condicionId: request.condicionId, comment: request.comment }
        : { ...base, condicionId: request.condicionId };
    case 'no_puedo':
      return { ...base, condicionId: request.condicionId, comment: request.comment };
    case 'revocar':
      return { ...base, reason: request.reason };
    case 'proponer':
    case 'eliminar':
    case 'retirar':
      return base;
    default: {
      // Release 4: the act's own keys as given, without a key left undefined (the route refuses no defined key of
      // the act, and a JSON body drops undefined anyway).
      const { act: _act, ...keys } = request;
      void _act;
      const own: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(keys)) if (value !== undefined) own[key] = value;
      return { ...base, ...own };
    }
  }
}

/**
 * How long the promesa page waits for an answer, body included, before it says the answer did not arrive
 * (`failed` with `timedOut`). The page then keeps what the person typed and, after a write, reads the view again
 * before another send.
 */
export const PROMESA_DEADLINE_MS = 30_000;

/** One promesa as the caller may see it, with the acts offered now; `not_found` for anyone who may not see it. */
export function fetchPromesaView(promesaId: string): Promise<DisenoClientResult<PromesaView>> {
  return requestDiseno(promesaApi(promesaId), { method: 'GET', deadlineMs: PROMESA_DEADLINE_MS }, readPromesaView);
}

/** One act on the promesa, with the view the page last read. A 409 means it changed meanwhile: read the view again. */
export function actOnPromesa(
  view: Pick<PromesaView, 'promesa_id' | 'state' | 'proposal_round' | 'terms_id' | 'revision'>,
  request: PromesaActRequest
): Promise<DisenoClientResult<PromesaActResult>> {
  return requestDiseno(
    promesaActApi(view.promesa_id),
    { method: 'POST', body: actBody(view, request), deadlineMs: PROMESA_DEADLINE_MS },
    readActResult
  );
}
