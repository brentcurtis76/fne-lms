/**
 * «Diseño 2027», release 3: the browser's fetchers for the page that writes a promesa (PRD 6, 8.1, 9 screen 5).
 *
 * The routes decide everything (who may write, what a value means, whether a revision is the latest); these
 * fetchers only carry their answers, as `lib/diseno/contrapartes/client.ts` does: they never throw, never show a
 * toast and never log. Every answer becomes one of four kinds: `ok`; `not_found` (the component's one 404);
 * `refused` (a 400 or 409 with the route's own sentence and, when it gave one, its code); `failed` (another status,
 * a body not of the route's form, a network failure).
 *
 * The types the form needs are written HERE, not imported from `./shapes`: that file imports `../informes/caller`,
 * which imports the server's sign-in code. The shapers below copy only the keys the form reads, so the same
 * functions serve the page's first data (read on the server) and every answer read in the browser.
 *
 * Routes (R3-S1): GET `/api/diseno/cursos/<id>/promesas?formulario=1`, GET `…?buscar=<texto>`, POST
 * `/api/diseno/cursos/<id>/promesas` (201), GET and PUT `/api/diseno/promesas/<id>`, POST
 * `/api/diseno/promesas/<id>/acto`; and GET `/api/diseno/cursos/<id>/ruta` (R3-A1) for the prácticas and their levels.
 */
import { isCondicionAnswer, isLevel, isPromesaState } from '../shared';
import { signalDisenoMenuChanged } from '../menuClient';
import type { CondicionAnswer, Level, PromesaState } from '../shared';
import type { RutaCurso, RutaNivel, RutaPractica, RutaProceso, RutaVia } from '../ruta/shapes';

export type FormClientResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'not_found' }
  | { kind: 'refused'; status: number; message: string; code?: string }
  | { kind: 'failed'; message?: string };

export type FormSubjectKind = 'course' | 'via';
export type FormContraparteStatus = 'resolved' | 'choice_pending' | 'none';
export type FormAudienceKind = 'comunidad' | 'equipo_directivo' | 'colegio' | 'fne';

/** A promesa already made that this one may support («En apoyo de», PRD 8.6). */
export interface FormLink {
  promesa_id: string;
  subject_kind: FormSubjectKind;
  /** As stored («5 BASICO A»); shown with `subjectShortLabel`. */
  subject_label: string;
  realizador_name: string | null;
  via_name: string | null;
  practica_name: string;
  state: PromesaState;
}

export interface FormOcupada {
  practica_key: string;
  promesa_id: string;
  state: PromesaState;
}

/** What the form needs before a promesa exists (`?formulario=1`). */
export interface PromesaFormData {
  diseno_id: string;
  subject_kind: FormSubjectKind;
  subject_label: string;
  contraparte: { status: FormContraparteStatus; name: string | null };
  audiencia: { count: number; grupos: Array<{ kind: FormAudienceKind; name: string | null }> };
  apoyables: FormLink[];
  ocupadas: FormOcupada[];
}

export interface FormCondicion {
  condicion_key: string;
  texto: string;
  provider_id: string | null;
  provider_name: string | null;
  answer: CondicionAnswer;
}

export interface FormHito {
  hito_key: string;
  nombre: string | null;
  /** YYYY-MM-DD, the first day of the month. */
  mes_inicio: string | null;
  fecha_fin: string | null;
  evidencia: string | null;
}

/** Why a promesa came back («Devuelta»): the last act that returned it, as the view's history gives it. */
export interface FormDevolucion {
  act: string;
  actor_name: string | null;
  comment: string | null;
}

/** The view of one promesa (`GET /api/diseno/promesas/<id>`), only what the form reads. */
export interface FormView {
  promesa_id: string;
  diseno_id: string;
  year: number;
  subject_kind: FormSubjectKind;
  subject_label: string;
  state: PromesaState;
  proposal_round: number;
  revision: number;
  terms_id: string | null;
  practica_key: string;
  via_name: string | null;
  proceso_name: string | null;
  practica_name: string;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  en_apoyo_de: FormLink | null;
  condiciones: FormCondicion[];
  hitos: FormHito[];
  proponer_bloqueado: 'no_contraparte' | 'choice_pending' | null;
  /** The caller is the person a cargo (the realizador). */
  is_realizador: boolean;
  /** The database offers the save ('editar' in `puede`). */
  puede_editar: boolean;
  /** Only in «Devuelta»: the last return and its comment. */
  devolucion: FormDevolucion | null;
}

export interface FormPerson {
  person_id: string;
  name: string;
  role: string;
}

export interface FormSaveAnswer {
  promesa_id: string;
  revision: number;
}

export interface FormActAnswer {
  promesa_id: string;
  state: PromesaState;
  proposal_round: number;
  terms_id: string | null;
  revision: number;
}

/** The fields of a save, in the save's own key names (absent = unchanged, null = empty, lists whole). */
export interface FormFields {
  practica_key?: string;
  nivel_partida?: number | null;
  nivel_prometido?: number | null;
  fecha?: string | null;
  evidencia?: string | null;
  en_apoyo_de?: string | null;
  condiciones?: Array<{ condicion_key?: string; texto: string; provider_id: string }>;
  hitos?: Array<{
    hito_key?: string;
    nombre: string | null;
    mes_inicio: string | null;
    fecha_fin: string | null;
    evidencia: string | null;
  }>;
}

/** The body of PUT `/api/diseno/promesas/<id>`. */
export interface FormSaveBody {
  expectedState: PromesaState;
  expectedRevision: number;
  fields: FormFields;
}

/** What `proponer` must send back: the view's state, round and terms, and the last revision the server answered. */
export interface FormProponer {
  expectedState: PromesaState;
  expectedRound: number;
  expectedTermsId: string | null;
  expectedRevision: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Addresses

const curso = (disenoId: string) => `/api/diseno/cursos/${encodeURIComponent(disenoId)}`;
export const formularioApi = (disenoId: string) => `${curso(disenoId)}/promesas?formulario=1`;
export const buscarPersonasApi = (disenoId: string, q: string) => `${curso(disenoId)}/promesas?buscar=${encodeURIComponent(q)}`;
export const crearPromesaApi = (disenoId: string) => `${curso(disenoId)}/promesas`;
export const rutaFormApi = (disenoId: string) => `${curso(disenoId)}/ruta`;
export const promesaApi = (promesaId: string) => `/api/diseno/promesas/${encodeURIComponent(promesaId)}`;
export const actoApi = (promesaId: string) => `${promesaApi(promesaId)}/acto`;

/** The search asks nothing under this many characters (the route answers nothing under it either). */
export const PEOPLE_MIN_LENGTH = 2;

// ---------------------------------------------------------------------------------------------------------------
// Shapers: only the keys the form reads; anything not of the form is null.

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string | null => (typeof value === 'string' && UUID_FORM.test(value) ? value.toLowerCase() : null);
const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const anyStr = (value: unknown): string => (typeof value === 'string' ? value : '');
const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const level = (value: unknown): Level | null => (isLevel(value) ? value : null);
const kindOf = (value: unknown): FormSubjectKind | null => (value === 'course' || value === 'via' ? value : null);
const listOf = <T>(value: unknown, shape: (raw: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(shape).filter((x): x is T => x !== null) : [];

function readLink(raw: unknown): FormLink | null {
  if (!isRow(raw)) return null;
  const id = uuid(raw.promesa_id);
  const kind = kindOf(raw.subject_kind);
  if (!id || !kind || !isPromesaState(raw.state)) return null;
  return {
    promesa_id: id,
    subject_kind: kind,
    subject_label: str(raw.subject_label) ?? '-',
    realizador_name: str(raw.realizador_name),
    via_name: str(raw.via_name),
    practica_name: str(raw.practica_name) ?? '-',
    state: raw.state,
  };
}

const CONTRAPARTE_STATUSES: readonly FormContraparteStatus[] = ['resolved', 'choice_pending', 'none'];
const AUDIENCE_KINDS: readonly FormAudienceKind[] = ['comunidad', 'equipo_directivo', 'colegio', 'fne'];

/** The form's data, from the route's answer (or the server's own shaped answer, which has the same keys). */
export function readFormData(raw: unknown): PromesaFormData | null {
  if (!isRow(raw)) return null;
  const id = uuid(raw.diseno_id);
  const kind = kindOf(raw.subject_kind);
  const contraparte = isRow(raw.contraparte) ? raw.contraparte : null;
  const status = contraparte ? CONTRAPARTE_STATUSES.find((s) => s === contraparte.status) : undefined;
  const audiencia = isRow(raw.audiencia) ? raw.audiencia : null;
  if (!id || !kind || !contraparte || !status || !audiencia) return null;
  return {
    diseno_id: id,
    subject_kind: kind,
    subject_label: str(raw.subject_label) ?? '-',
    contraparte: { status, name: str(contraparte.name) },
    audiencia: {
      count: whole(audiencia.count) ?? 0,
      grupos: listOf(audiencia.grupos, (g) => {
        if (!isRow(g)) return null;
        const k = AUDIENCE_KINDS.find((x) => x === g.kind);
        return k ? { kind: k, name: str(g.name) } : null;
      }),
    },
    apoyables: listOf(raw.apoyables, readLink),
    ocupadas: listOf(raw.ocupadas, (o) => {
      if (!isRow(o) || typeof o.practica_key !== 'string') return null;
      const pid = uuid(o.promesa_id);
      return pid && isPromesaState(o.state) ? { practica_key: o.practica_key, promesa_id: pid, state: o.state } : null;
    }),
  };
}

function readCondicion(raw: unknown): FormCondicion | null {
  if (!isRow(raw)) return null;
  const key = uuid(raw.condicion_key);
  if (!key || !isCondicionAnswer(raw.answer)) return null;
  return {
    condicion_key: key,
    texto: anyStr(raw.texto),
    provider_id: uuid(raw.provider_id),
    provider_name: str(raw.provider_name),
    answer: raw.answer,
  };
}

function readHito(raw: unknown): FormHito | null {
  if (!isRow(raw)) return null;
  const key = uuid(raw.hito_key);
  if (!key) return null;
  return {
    hito_key: key,
    nombre: str(raw.nombre),
    mes_inicio: str(raw.mes_inicio),
    fecha_fin: str(raw.fecha_fin),
    evidencia: str(raw.evidencia),
  };
}

/** The last entry of the history that brought the promesa to «Devuelta» (a return, or a «No puedo»). */
export function devolucionOf(historia: unknown): FormDevolucion | null {
  if (!Array.isArray(historia)) return null;
  for (let i = historia.length - 1; i >= 0; i -= 1) {
    const h: unknown = historia[i];
    if (isRow(h) && h.to_state === 'devuelta' && typeof h.act === 'string') {
      return { act: h.act, actor_name: str(h.actor_name), comment: str(h.comment) };
    }
  }
  return null;
}

/** The view, from the route's answer (or the server's own shaped answer, which has the same keys). */
export function readFormView(raw: unknown): FormView | null {
  if (!isRow(raw)) return null;
  const id = uuid(raw.promesa_id);
  const disenoId = uuid(raw.diseno_id);
  const kind = kindOf(raw.subject_kind);
  const year = whole(raw.year);
  const round = whole(raw.proposal_round);
  const revision = whole(raw.revision);
  const caller = isRow(raw.caller) ? raw.caller : null;
  if (!id || !disenoId || !kind || !year || round === null || revision === null || !caller) return null;
  if (!isPromesaState(raw.state) || typeof raw.practica_key !== 'string') return null;
  const bloqueado =
    raw.proponer_bloqueado === 'no_contraparte' || raw.proponer_bloqueado === 'choice_pending' ? raw.proponer_bloqueado : null;
  const puede = Array.isArray(raw.puede) ? raw.puede : [];
  return {
    promesa_id: id,
    diseno_id: disenoId,
    year,
    subject_kind: kind,
    subject_label: str(raw.subject_label) ?? '-',
    state: raw.state,
    proposal_round: round,
    revision,
    terms_id: uuid(raw.terms_id),
    practica_key: raw.practica_key,
    via_name: str(raw.via_name),
    proceso_name: str(raw.proceso_name),
    practica_name: str(raw.practica_name) ?? '-',
    nivel_partida: level(raw.nivel_partida),
    nivel_prometido: level(raw.nivel_prometido),
    fecha: str(raw.fecha),
    evidencia: str(raw.evidencia),
    en_apoyo_de: readLink(raw.en_apoyo_de),
    condiciones: listOf(raw.condiciones, readCondicion),
    hitos: listOf(raw.hitos, readHito),
    proponer_bloqueado: bloqueado,
    is_realizador: caller.is_realizador === true,
    puede_editar: puede.some((p: unknown) => isRow(p) && p.act === 'editar'),
    devolucion: raw.state === 'devuelta' ? devolucionOf(raw.historia) : null,
  };
}

export function readPeople(raw: unknown): FormPerson[] | null {
  if (!isRow(raw) || !Array.isArray(raw.people)) return null;
  return listOf(raw.people, (p) => {
    if (!isRow(p)) return null;
    const id = uuid(p.person_id);
    return id ? { person_id: id, name: str(p.name) ?? 'Sin nombre', role: anyStr(p.role) } : null;
  });
}

export function readSaveAnswer(raw: unknown): FormSaveAnswer | null {
  if (!isRow(raw)) return null;
  const id = uuid(raw.promesa_id);
  const revision = whole(raw.revision);
  return id && revision !== null && revision >= 1 ? { promesa_id: id, revision } : null;
}

export function readActAnswer(raw: unknown): FormActAnswer | null {
  if (!isRow(raw)) return null;
  const id = uuid(raw.promesa_id);
  const round = whole(raw.proposal_round);
  const revision = whole(raw.revision);
  if (!id || round === null || revision === null || !isPromesaState(raw.state)) return null;
  return { promesa_id: id, state: raw.state, proposal_round: round, terms_id: uuid(raw.terms_id), revision };
}

function readNivel(raw: unknown): RutaNivel | null {
  if (!isRow(raw) || !isLevel(raw.nivel)) return null;
  return {
    nivel: raw.nivel,
    descriptores: listOf(raw.descriptores, (d) =>
      isRow(d) && typeof d.texto === 'string' ? { indicador: anyStr(d.indicador), texto: d.texto } : null
    ),
  };
}

function readPractica(raw: unknown): RutaPractica | null {
  if (!isRow(raw) || typeof raw.practicaKey !== 'string' || raw.practicaKey === '') return null;
  return {
    practicaKey: raw.practicaKey,
    practicaName: str(raw.practicaName) ?? '-',
    niveles: listOf(raw.niveles, readNivel),
    nivelRegistro: level(raw.nivelRegistro),
    promesas: listOf(raw.promesas, (p) => {
      if (!isRow(p)) return null;
      const id = uuid(p.promesaId);
      return id && isPromesaState(p.state) ? { promesaId: id, state: p.state } : null;
    }),
    ocupada: raw.ocupada === true,
  };
}

function readProceso(raw: unknown): RutaProceso | null {
  if (!isRow(raw)) return null;
  return { procesoName: str(raw.procesoName), practicas: listOf(raw.practicas, readPractica) };
}

function readVia(raw: unknown): RutaVia | null {
  if (!isRow(raw) || typeof raw.area !== 'string') return null;
  const basis = raw.basis === 'registro' || raw.basis === 'published' ? raw.basis : null;
  return { area: raw.area, viaName: str(raw.viaName) ?? raw.area, basis, procesos: listOf(raw.procesos, readProceso) };
}

/** The ruta's answer (camelCase, R3-A1), copied key by key. */
export function readRuta(raw: unknown): RutaCurso | null {
  if (!isRow(raw) || !Array.isArray(raw.vias)) return null;
  const id = uuid(raw.disenoId);
  const kind = kindOf(raw.subjectKind);
  if (!id || !kind) return null;
  return {
    disenoId: id,
    subjectKind: kind,
    vias: listOf(raw.vias, readVia),
    conNiveles: raw.conNiveles === true,
    sinRegistro: raw.sinRegistro === true,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The one request

interface RequestInitLite {
  method: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  /** Leaving the page: the browser finishes the request after the page is gone. */
  keepalive?: boolean;
}

async function request<T>(
  url: string,
  init: RequestInitLite,
  okStatus: number,
  shape: (body: unknown) => T | null
): Promise<FormClientResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      credentials: 'same-origin',
      headers:
        init.body === undefined
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init.keepalive ? { keepalive: true } : {}),
    });
  } catch {
    return { kind: 'failed' };
  }
  if (response.status === 404) {
    // End the body nobody will read: an unread body keeps the request open in the browser.
    try {
      await response.body?.cancel();
    } catch {
      // Already read or locked: nothing is left open.
    }
    return { kind: 'not_found' };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
    // A body that failed to read is cancelled, so nothing is left open.
    try {
      await response.body?.cancel();
    } catch {
      // Already read or locked: nothing is left open.
    }
  }
  if (response.status === okStatus) {
    if (init.method !== 'GET') signalDisenoMenuChanged();
    const data = shape(body);
    return data === null ? { kind: 'failed' } : { kind: 'ok', data };
  }
  const message = isRow(body) && typeof body.error === 'string' && body.error.trim() !== '' ? body.error : undefined;
  const code = isRow(body) && typeof body.code === 'string' && body.code !== '' ? body.code : undefined;
  if ((response.status === 400 || response.status === 409) && message) {
    return code ? { kind: 'refused', status: response.status, message, code } : { kind: 'refused', status: response.status, message };
  }
  return message ? { kind: 'failed', message } : { kind: 'failed' };
}

// ---------------------------------------------------------------------------------------------------------------
// The fetchers

/** GET `…/promesas?formulario=1`: the contraparte's state, the audience, «En apoyo de», the prácticas taken. */
export function fetchFormData(disenoId: string): Promise<FormClientResult<PromesaFormData>> {
  return request(formularioApi(disenoId), { method: 'GET' }, 200, readFormData);
}

/** GET `…/ruta`: the prácticas of the diseño, the five level texts and the 2026 level where the server gives it. */
export function fetchRuta(disenoId: string): Promise<FormClientResult<RutaCurso>> {
  return request(rutaFormApi(disenoId), { method: 'GET' }, 200, readRuta);
}

/** GET `…/promesas?buscar=`: who may provide a condición. Under two letters nothing is asked. */
export async function searchPeople(disenoId: string, q: string): Promise<FormClientResult<FormPerson[]>> {
  if (q.trim().length < PEOPLE_MIN_LENGTH) return { kind: 'ok', data: [] };
  return request(buscarPersonasApi(disenoId, q.trim()), { method: 'GET' }, 200, readPeople);
}

/** POST `…/promesas` `{ fields }`: creates the draft; 201 `{ promesa_id, revision }`. */
export function createPromesa(
  disenoId: string,
  fields: FormFields,
  options: { keepalive?: boolean } = {}
): Promise<FormClientResult<FormSaveAnswer>> {
  return request(crearPromesaApi(disenoId), { method: 'POST', body: { fields }, keepalive: options.keepalive }, 201, readSaveAnswer);
}

/** GET `/api/diseno/promesas/<id>`: the view (state, round, terms, revision, the keys of condiciones and hitos). */
export function fetchPromesaView(promesaId: string): Promise<FormClientResult<FormView>> {
  return request(promesaApi(promesaId), { method: 'GET' }, 200, readFormView);
}

/** PUT `/api/diseno/promesas/<id>` `{ expectedState, expectedRevision, fields }`; 200 `{ promesa_id, revision }`. */
export function savePromesa(
  promesaId: string,
  body: FormSaveBody,
  options: { keepalive?: boolean } = {}
): Promise<FormClientResult<FormSaveAnswer>> {
  return request(promesaApi(promesaId), { method: 'PUT', body, keepalive: options.keepalive }, 200, readSaveAnswer);
}

/** POST `/api/diseno/promesas/<id>/acto` with `proponer`. */
export function proponerPromesa(promesaId: string, expected: FormProponer): Promise<FormClientResult<FormActAnswer>> {
  return request(
    actoApi(promesaId),
    {
      method: 'POST',
      body: {
        act: 'proponer',
        expectedState: expected.expectedState,
        expectedRound: expected.expectedRound,
        expectedTermsId: expected.expectedTermsId,
        expectedRevision: expected.expectedRevision,
      },
    },
    200,
    readActAnswer
  );
}
