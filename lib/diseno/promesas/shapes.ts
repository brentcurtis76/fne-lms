/**
 * «Diseño 2027», promesas (releases 3 and 4): the answers of the database's promesa readers and writers, typed.
 *
 * Each shape keeps the function's OWN keys (snake_case, as the contrapartes server does) and only the known ones: a
 * key the database might add later is dropped, so nothing reaches a browser that this file does not name. The
 * routes compute nothing from these answers: no state, no view, no list of acts, no reader. The database already
 * answers each caller with only what that caller may read; a shape never drops a promesa for its state or its
 * reader and never adds one. Only an entry whose id is not an id, or whose state is not a state, is dropped; an
 * answer that is not of the function's form is `null`, and the route answers that as a failed read.
 *
 * The functions (migration 20261213100200_diseno_promesas): `diseno_promesas_of`, `diseno_promesa_form`,
 * `diseno_promesa_people`, `diseno_promesa_view`, `diseno_promesa_save`, `diseno_promesa_act`. Release 4
 * (migrations 20261214100000 and 20261214100100, R4 contract section 4) widens the view and the act's answer; the
 * new keys are read by `lib/diseno/seguimiento/shapes.ts` and `lib/diseno/cierre/shapes.ts` (one reader for the
 * server and the browser) and are optional in the types, so that the view of a database without them still reads.
 */
import { isUuid } from '../informes/caller';
import {
  isCondicionAnswer,
  isHitoState,
  isLevel,
  isPromesaState,
  ACTOR_KINDS,
  type ActorKind,
  type CondicionAnswer,
  type HitoState,
  type Level,
  type PromesaState,
} from '../shared';
import { PROMESA_ROUTE_ACTS, type PromesaRouteAct } from './requests';
import {
  readCondicionAlerta,
  readHitoDetalle,
  readOfferTarget,
  type CondicionAlerta,
  type HitoDetalle,
  type OfferTarget,
  type PromesaAvance,
  type PromesaLinkItem,
  type PromesaRenegociacion,
  type PromesaTerminoAnterior,
} from '../seguimiento/shapes';
import { readNuevaPromesaId, readViewR4, type PromesaViewR4 } from '../seguimiento/view';

export type {
  CondicionAlerta,
  HitoDetalle,
  PromesaAvance,
  PromesaLinkItem,
  PromesaRenegociacion,
  PromesaTerminoAnterior,
  PromesaCierre,
  PromesaNaceDe,
  PromesaReclamo,
  PromesaReconocimiento,
  PromesaViewR4,
  PuedeReconocer,
  RegistroPosterior,
};
import type {
  PromesaCierre,
  PromesaNaceDe,
  PromesaReclamo,
  PromesaReconocimiento,
  PuedeReconocer,
  RegistroPosterior,
} from '../cierre/shapes';

export type SubjectKind = 'course' | 'via';

/** A promesa named beside another: «en apoyo de», «apoyables» of the form. */
export interface PromesaLink {
  promesa_id: string;
  subject_kind: SubjectKind;
  /** As stored («5 BASICO A»); a screen shows it with `subjectShortLabel` from `@/lib/diseno/shared`. */
  subject_label: string;
  realizador_name: string | null;
  via_name: string | null;
  practica_name: string;
  state: PromesaState;
}

/** One condición as the list shows it (text and who provides it). */
export interface PromesaListCondicion {
  texto: string;
  provider_name: string | null;
}

/** One promesa of `diseno_promesas_of`. */
export interface PromesaListItem {
  promesa_id: string;
  practica_key: string;
  state: PromesaState;
  area: string | null;
  via_name: string | null;
  proceso_name: string | null;
  practica_name: string;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  /** YYYY-MM-DD, or null while a draft has none. */
  fecha: string | null;
  evidencia: string | null;
  condiciones: PromesaListCondicion[];
  realizador_name: string | null;
  contraparte_name: string | null;
  proposal_round: number;
  /** Send back as `expectedRevision` with a save or an act. */
  revision: number;
  made_at: string | null;
  plazo_vencido: boolean;
  necesita_contraparte: boolean;
  /** The id of the promesa this one supports, only when the caller may read it. */
  en_apoyo_de: string | null;
}

/** GET /api/diseno/cursos/[id]/promesas: `diseno_promesas_of(p_diseno_id)`. */
export interface PromesasOf {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  promesas: PromesaListItem[];
}

export type ContraparteStatus = 'resolved' | 'choice_pending' | 'none';
export type AudienceGroupKind = 'comunidad' | 'equipo_directivo' | 'colegio' | 'fne';

export interface PromesaFormOcupada {
  practica_key: string;
  promesa_id: string;
  state: PromesaState;
  revision: number;
}

/** GET /api/diseno/cursos/[id]/promesas?formulario=1: `diseno_promesa_form(p_diseno_id)`. */
export interface PromesaForm {
  diseno_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  /** `none`: nobody resolves and nobody can be chosen (PRD 3.2, point 3); `choice_pending`: the person must choose. */
  contraparte: { status: ContraparteStatus; name: string | null };
  /** Who will read the promesa once made: a count of people and the names of the groups. */
  audiencia: { count: number; grupos: Array<{ kind: AudienceGroupKind; name: string | null }> };
  /** The promesas that may be named in «En apoyo de» (at most 200). */
  apoyables: PromesaLink[];
  /** The prácticas of this diseño that already have an open promesa. */
  ocupadas: PromesaFormOcupada[];
}

export interface PromesaPerson {
  person_id: string;
  name: string;
  /** One role: equipo_directivo, lider_comunidad, lider_generacion, docente, consultor or admin. */
  role: string;
}

/** GET /api/diseno/cursos/[id]/promesas?buscar=<texto>: `diseno_promesa_people(p_diseno_id, p_query)`. */
export interface PromesaPeople {
  people: PromesaPerson[];
}

/** Release 4 adds the alert keys (`alert_state`, `alert_comment`, `alert_at`, `alert_answer_comment`). */
export interface PromesaCondicion extends Partial<CondicionAlerta> {
  condicion_id: string;
  condicion_key: string;
  texto: string;
  /** Only for the person a cargo (to send the condición back with a save); else null. */
  provider_id: string | null;
  provider_name: string | null;
  answer: CondicionAnswer;
  /** Only for the people who read the early history; else null. */
  answer_comment: string | null;
  answered_at: string | null;
  /** The condición is the caller's own. */
  mine: boolean;
}

/** Release 4 adds the declaration's keys (`declared_at` … `returned_comment`). */
export interface PromesaHito extends Partial<HitoDetalle> {
  hito_id: string;
  hito_key: string;
  nombre: string | null;
  /** YYYY-MM-DD, the first day of the month. */
  mes_inicio: string | null;
  fecha_fin: string | null;
  evidencia: string | null;
  state: HitoState;
}

export interface PromesaSostiene {
  promesa_id: string;
  subject_kind: SubjectKind;
  subject_label: string;
  realizador_name: string | null;
  practica_name: string;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  state: PromesaState;
}

export interface PromesaHistoria {
  acted_at: string;
  /** The act as the database wrote it (the acts of `PromesaAct` in `@/lib/diseno/shared`). */
  act: string;
  actor_name: string | null;
  actor_kind: ActorKind;
  from_state: PromesaState | null;
  to_state: PromesaState | null;
  proposal_round: number | null;
  comment: string | null;
}

/**
 * One act the database offers this caller now; a provider's acts name the condición they answer, a hito's or an
 * avance's acts the hito or the avance (release 4). 'editar' means that the save (PUT /api/diseno/promesas/[id]) is
 * offered; it is never sent to the act route.
 */
export type PromesaOfferAct = PromesaRouteAct | 'editar';
export type PromesaOffer = { act: PromesaOfferAct } & OfferTarget;

const OFFER_ACTS: readonly PromesaOfferAct[] = [...PROMESA_ROUTE_ACTS, 'editar'];

/** GET /api/diseno/promesas/[id]: `diseno_promesa_view(p_promesa_id)`. */
/** Release 4's keys (`PromesaViewR4`) are in the answer only when the database sends them. */
export interface PromesaView extends PromesaViewR4<PromesaCondicion, PromesaHito> {
  promesa_id: string;
  diseno_id: string;
  school_id: number;
  year: number;
  subject_kind: SubjectKind;
  subject_label: string;
  state: PromesaState;
  /** Send back as `expectedRound` with an act. */
  proposal_round: number;
  /** Send back as `expectedRevision` with a save or an act. */
  revision: number;
  /** Send back as `expectedTermsId` with an act. */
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
  /** Guard 31: the person a cargo has no active role; nothing is offered. */
  espera_realizador: boolean;
  /** For the person a cargo in «Borrador» or «Devuelta»: why «Proponer» is not offered. */
  proponer_bloqueado: 'no_contraparte' | 'choice_pending' | null;
  plazo_vencido: boolean;
  condiciones: PromesaCondicion[];
  hitos: PromesaHito[];
  en_apoyo_de: PromesaLink | null;
  sostienen: PromesaSostiene[];
  historia: PromesaHistoria[];
  /** The acts the database offers this caller now ('editar' = the save is offered). */
  puede: PromesaOffer[];
  /** Which view this is: the person a cargo, the contraparte, a provider; all false = a reader (collaborator or audience). */
  caller: { is_realizador: boolean; is_contraparte: boolean; is_provider: boolean };
}

/** POST /api/diseno/cursos/[id]/promesas and PUT /api/diseno/promesas/[id]. */
export interface PromesaSaveAnswer {
  promesa_id: string;
  /** The promesa's revision now: 1 after a creation, the one sent plus 1 after a save. */
  revision: number;
}

/** POST /api/diseno/promesas/[id]/acto: `diseno_promesa_act(...)`. */
export interface PromesaActAnswer {
  promesa_id: string;
  state: PromesaState;
  proposal_round: number;
  terms_id: string | null;
  revision: number;
  /** True after «Eliminar». */
  deleted: boolean;
  /** After «Hacer una nueva promesa» (release 4): the new promesa's id, else null; only when the database sends the key. */
  nueva_promesa_id?: string | null;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' && value !== '' ? value : fallback);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const anyText = (value: unknown): string => (typeof value === 'string' ? value : '');
const id = (value: unknown): string | null => (isUuid(value) ? value.toLowerCase() : null);
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const level = (value: unknown): Level | null => (isLevel(value) ? value : null);
const state = (value: unknown): PromesaState | null => (isPromesaState(value) ? value : null);
const subjectKind = (value: unknown): SubjectKind | null => (value === 'course' || value === 'via' ? value : null);
const list = <T>(value: unknown, shape: (raw: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(shape).filter((x): x is T => x !== null) : [];

function shapeLink(raw: unknown): PromesaLink | null {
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

function shapeListCondicion(raw: unknown): PromesaListCondicion | null {
  if (!isRow(raw)) return null;
  return { texto: anyText(raw.texto), provider_name: textOrNull(raw.provider_name) };
}

function shapeListItem(raw: unknown): PromesaListItem | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const st = state(raw.state);
  const round = count(raw.proposal_round);
  const revision = count(raw.revision);
  if (!promesaId || !st || round === null || revision === null || typeof raw.practica_key !== 'string') return null;
  return {
    promesa_id: promesaId,
    practica_key: raw.practica_key,
    state: st,
    area: textOrNull(raw.area),
    via_name: textOrNull(raw.via_name),
    proceso_name: textOrNull(raw.proceso_name),
    practica_name: text(raw.practica_name, '-'),
    nivel_partida: level(raw.nivel_partida),
    nivel_prometido: level(raw.nivel_prometido),
    fecha: textOrNull(raw.fecha),
    evidencia: textOrNull(raw.evidencia),
    condiciones: list(raw.condiciones, shapeListCondicion),
    realizador_name: textOrNull(raw.realizador_name),
    contraparte_name: textOrNull(raw.contraparte_name),
    proposal_round: round,
    revision,
    made_at: textOrNull(raw.made_at),
    plazo_vencido: raw.plazo_vencido === true,
    necesita_contraparte: raw.necesita_contraparte === true,
    en_apoyo_de: id(raw.en_apoyo_de),
  };
}

export function shapePromesasOf(raw: unknown): PromesasOf | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  if (!disenoId || !kind || !Array.isArray(raw.promesas)) return null;
  return {
    diseno_id: disenoId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    promesas: list(raw.promesas, shapeListItem),
  };
}

const CONTRAPARTE_STATUSES: readonly ContraparteStatus[] = ['resolved', 'choice_pending', 'none'];
const GROUP_KINDS: readonly AudienceGroupKind[] = ['comunidad', 'equipo_directivo', 'colegio', 'fne'];

function shapeGroup(raw: unknown): { kind: AudienceGroupKind; name: string | null } | null {
  if (!isRow(raw)) return null;
  const kind = GROUP_KINDS.find((k) => k === raw.kind);
  return kind ? { kind, name: textOrNull(raw.name) } : null;
}

function shapeOcupada(raw: unknown): PromesaFormOcupada | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const st = state(raw.state);
  const revision = count(raw.revision);
  if (!promesaId || !st || revision === null || typeof raw.practica_key !== 'string') return null;
  return { practica_key: raw.practica_key, promesa_id: promesaId, state: st, revision };
}

export function shapePromesaForm(raw: unknown): PromesaForm | null {
  if (!isRow(raw)) return null;
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  const contraparte = isRow(raw.contraparte) ? raw.contraparte : null;
  const status = contraparte ? CONTRAPARTE_STATUSES.find((s) => s === contraparte.status) : undefined;
  const audiencia = isRow(raw.audiencia) ? raw.audiencia : null;
  if (!disenoId || !kind || !contraparte || !status || !audiencia) return null;
  return {
    diseno_id: disenoId,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    contraparte: { status, name: textOrNull(contraparte.name) },
    audiencia: { count: count(audiencia.count) ?? 0, grupos: list(audiencia.grupos, shapeGroup) },
    apoyables: list(raw.apoyables, shapeLink),
    ocupadas: list(raw.ocupadas, shapeOcupada),
  };
}

function shapePerson(raw: unknown): PromesaPerson | null {
  if (!isRow(raw)) return null;
  const personId = id(raw.person_id);
  return personId ? { person_id: personId, name: text(raw.name, 'Sin nombre'), role: text(raw.role) } : null;
}

export function shapePromesaPeople(raw: unknown): PromesaPeople | null {
  if (!Array.isArray(raw)) return null;
  return { people: list(raw, shapePerson) };
}

function shapeCondicion(raw: unknown): PromesaCondicion | null {
  if (!isRow(raw)) return null;
  const condicionId = id(raw.condicion_id);
  const condicionKey = id(raw.condicion_key);
  if (!condicionId || !condicionKey || !isCondicionAnswer(raw.answer)) return null;
  return {
    condicion_id: condicionId,
    condicion_key: condicionKey,
    texto: anyText(raw.texto),
    provider_id: id(raw.provider_id),
    provider_name: textOrNull(raw.provider_name),
    answer: raw.answer,
    answer_comment: textOrNull(raw.answer_comment),
    answered_at: textOrNull(raw.answered_at),
    mine: raw.mine === true,
    ...readCondicionAlerta(raw),
  };
}

function shapeHito(raw: unknown): PromesaHito | null {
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
    ...readHitoDetalle(raw),
  };
}

function shapeSostiene(raw: unknown): PromesaSostiene | null {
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

function shapeHistoria(raw: unknown): PromesaHistoria | null {
  if (!isRow(raw)) return null;
  const actorKind = ACTOR_KINDS.find((k) => k === raw.actor_kind);
  if (!actorKind || typeof raw.act !== 'string' || raw.act === '' || typeof raw.acted_at !== 'string') return null;
  const round = raw.proposal_round === null || raw.proposal_round === undefined ? null : count(raw.proposal_round);
  return {
    acted_at: raw.acted_at,
    act: raw.act,
    actor_name: textOrNull(raw.actor_name),
    actor_kind: actorKind,
    from_state: state(raw.from_state),
    to_state: state(raw.to_state),
    proposal_round: round,
    comment: textOrNull(raw.comment),
  };
}

function shapeOffer(raw: unknown): PromesaOffer | null {
  if (!isRow(raw)) return null;
  const act = OFFER_ACTS.find((a) => a === raw.act);
  if (!act) return null;
  const target = readOfferTarget(raw);
  return target ? { act, ...target } : null;
}

export function shapePromesaView(raw: unknown): PromesaView | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const disenoId = id(raw.diseno_id);
  const kind = subjectKind(raw.subject_kind);
  const st = state(raw.state);
  const schoolId = count(raw.school_id);
  const year = count(raw.year);
  const round = count(raw.proposal_round);
  const revision = count(raw.revision);
  const caller = isRow(raw.caller) ? raw.caller : null;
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
    typeof raw.practica_key !== 'string'
  ) {
    return null;
  }
  const bloqueado = raw.proponer_bloqueado === 'no_contraparte' || raw.proponer_bloqueado === 'choice_pending'
    ? raw.proponer_bloqueado
    : null;
  return {
    promesa_id: promesaId,
    diseno_id: disenoId,
    school_id: schoolId,
    year,
    subject_kind: kind,
    subject_label: text(raw.subject_label, '-'),
    state: st,
    proposal_round: round,
    revision,
    terms_id: id(raw.terms_id),
    practica_key: raw.practica_key,
    area: textOrNull(raw.area),
    via_name: textOrNull(raw.via_name),
    proceso_name: textOrNull(raw.proceso_name),
    practica_name: text(raw.practica_name, '-'),
    nivel_partida: level(raw.nivel_partida),
    nivel_prometido: level(raw.nivel_prometido),
    fecha: textOrNull(raw.fecha),
    evidencia: textOrNull(raw.evidencia),
    dicha_ante_claustro: textOrNull(raw.dicha_ante_claustro),
    proposed_at: textOrNull(raw.proposed_at),
    made_at: textOrNull(raw.made_at),
    closed_at: textOrNull(raw.closed_at),
    realizador_name: textOrNull(raw.realizador_name),
    contraparte_name: textOrNull(raw.contraparte_name),
    contraparte_accepted: raw.contraparte_accepted === true,
    necesita_contraparte: raw.necesita_contraparte === true,
    espera_realizador: raw.espera_realizador === true,
    proponer_bloqueado: bloqueado,
    plazo_vencido: raw.plazo_vencido === true,
    condiciones: list(raw.condiciones, shapeCondicion),
    hitos: list(raw.hitos, shapeHito),
    en_apoyo_de: shapeLink(raw.en_apoyo_de),
    sostienen: list(raw.sostienen, shapeSostiene),
    historia: list(raw.historia, shapeHistoria),
    puede: list(raw.puede, shapeOffer),
    caller: {
      is_realizador: caller.is_realizador === true,
      is_contraparte: caller.is_contraparte === true,
      is_provider: caller.is_provider === true,
    },
    ...readViewR4(raw, shapeCondicion, shapeHito),
  };
}

/** The save's uuid, with the revision the database's rule gives (a creation: 1; a save: the one sent plus 1). */
export function shapeSaveAnswer(raw: unknown, revision: number): PromesaSaveAnswer | null {
  const promesaId = id(raw);
  return promesaId && Number.isSafeInteger(revision) && revision >= 1 ? { promesa_id: promesaId, revision } : null;
}

export function shapeActAnswer(raw: unknown): PromesaActAnswer | null {
  if (!isRow(raw)) return null;
  const promesaId = id(raw.promesa_id);
  const st = state(raw.state);
  const round = count(raw.proposal_round);
  const revision = count(raw.revision);
  if (!promesaId || !st || round === null || revision === null) return null;
  return {
    promesa_id: promesaId,
    state: st,
    proposal_round: round,
    terms_id: id(raw.terms_id),
    revision,
    deleted: raw.deleted === true,
    ...readNuevaPromesaId(raw),
  };
}
