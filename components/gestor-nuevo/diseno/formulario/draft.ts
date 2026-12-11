/**
 * Diseño 2027, release 3: the promesa as the form holds it while the person writes, and the fields of a save built
 * from it (PRD 6.1). Pure: no request, no React.
 *
 * What the save function accepts decides what is sent (migration 20261213100200, `diseno_promesa_save`):
 * - an absent key leaves the stored value as it is; a null empties it; `condiciones` and `hitos` are the WHOLE list
 *   each time (an item left out is removed; an item without its key is new);
 * - a value the function would refuse (a date outside the diseño's year, a hito that ends before it starts) is not
 *   sent: its key is held back, so nothing stored is lost, and the screen marks it «sin guardar»;
 * - a new condición or hito is sent ONE per list per save: the key the database gives it is then read from the view
 *   as the only key that was not sent, so it can be sent back with the next save (without its key a later save
 *   would remove it and create another);
 * - a condición without the person who provides it cannot be stored (the person is required): it waits on screen.
 */
import { isLevel } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import type { FormFields, FormLink, FormView } from '../../../../lib/diseno/promesas/formClient';
import type { CondicionAnswer } from '../../../../lib/diseno/shared';

export const EVIDENCIA_MAX = 4000;
export const CONDICION_MAX = 2000;
export const HITO_NOMBRE_MAX = 300;
export const HITO_EVIDENCIA_MAX = 2000;
export const CONDICIONES_MAX = 20;
export const HITOS_MAX = 30;

export interface DraftPerson {
  id: string;
  name: string;
}

export interface DraftCondicion {
  /** Stable on this screen, never sent. */
  localId: string;
  /** The database's key once stored; null while new. */
  key: string | null;
  texto: string;
  provider: DraftPerson | null;
  /** The answer it carries from an earlier round (a returned promesa); null for a new one. */
  answer: CondicionAnswer | null;
}

export interface DraftHito {
  localId: string;
  key: string | null;
  nombre: string;
  /** YYYY-MM, or ''. */
  mesInicio: string;
  /** YYYY-MM-DD, or ''. */
  fechaFin: string;
  evidencia: string;
}

export interface Draft {
  practicaKey: string | null;
  nivelPartida: Level | null;
  nivelPrometido: Level | null;
  /** YYYY-MM-DD, or ''. */
  fecha: string;
  evidencia: string;
  enApoyoDe: string | null;
  /** The link as last read, to name it while it is chosen. */
  enApoyoDeLink: FormLink | null;
  condiciones: DraftCondicion[];
  hitos: DraftHito[];
}

let counter = 0;
/** A local id for a new row of this screen. */
export function localId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

export function emptyDraft(practicaKey: string | null): Draft {
  return {
    practicaKey,
    nivelPartida: null,
    nivelPrometido: null,
    fecha: '',
    evidencia: '',
    enApoyoDe: null,
    enApoyoDeLink: null,
    condiciones: [],
    hitos: [],
  };
}

export function emptyCondicion(): DraftCondicion {
  return { localId: localId('c'), key: null, texto: '', provider: null, answer: null };
}

export function emptyHito(): DraftHito {
  return { localId: localId('h'), key: null, nombre: '', mesInicio: '', fechaFin: '', evidencia: '' };
}

/** The draft of a stored promesa, from its view. */
export function draftFromView(view: FormView): Draft {
  return {
    practicaKey: view.practica_key,
    nivelPartida: view.nivel_partida,
    nivelPrometido: view.nivel_prometido,
    fecha: view.fecha ?? '',
    evidencia: view.evidencia ?? '',
    enApoyoDe: view.en_apoyo_de?.promesa_id ?? null,
    enApoyoDeLink: view.en_apoyo_de,
    condiciones: view.condiciones.map((c) => ({
      localId: localId('c'),
      key: c.condicion_key,
      texto: c.texto,
      provider: c.provider_id ? { id: c.provider_id, name: c.provider_name ?? 'Sin nombre' } : null,
      answer: c.answer,
    })),
    hitos: view.hitos.map((h) => ({
      localId: localId('h'),
      key: h.hito_key,
      nombre: h.nombre ?? '',
      mesInicio: h.mes_inicio ? h.mes_inicio.slice(0, 7) : '',
      fechaFin: h.fecha_fin ?? '',
      evidencia: h.evidencia ?? '',
    })),
  };
}

const DATE_FORM = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_FORM = /^(\d{4})-(\d{2})$/;

/** A real day of the given year, written YYYY-MM-DD. */
export function isDayInYear(value: string, year: number): boolean {
  const m = DATE_FORM.exec(value);
  if (!m || Number(m[1]) !== year) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** A month of the given year, written YYYY-MM. */
export function isMonthInYear(value: string, year: number): boolean {
  const m = MONTH_FORM.exec(value);
  return Boolean(m) && Number(m![1]) === year && Number(m![2]) >= 1 && Number(m![2]) <= 12;
}

/** What the screen marks before anything is sent: one sentence per place. */
export interface DraftIssues {
  fecha?: string;
  evidencia?: string;
  condiciones: Record<string, string>;
  hitos: Record<string, string>;
}

export const ISSUE_FECHA = (year: number) => `Indica una fecha dentro de ${year}.`;
export const ISSUE_EVIDENCIA = `La evidencia puede tener hasta ${EVIDENCIA_MAX} caracteres.`;
export const ISSUE_CONDICION_PERSONA = 'Elige quién lo aporta para guardar esta condición.';
export const ISSUE_CONDICION_LARGA = `Lo que necesitas puede tener hasta ${CONDICION_MAX} caracteres.`;
export const ISSUE_HITO_MES = (year: number) => `Indica un mes de inicio dentro de ${year}.`;
export const ISSUE_HITO_FIN = (year: number) => `Indica una fecha de término dentro de ${year}.`;
export const ISSUE_HITO_ORDEN = 'El hito debe empezar antes de su fecha de término.';
export const ISSUE_HITO_LARGO = `El nombre del hito puede tener hasta ${HITO_NOMBRE_MAX} caracteres y su evidencia hasta ${HITO_EVIDENCIA_MAX}.`;

function hitoIssue(h: DraftHito, year: number): string | null {
  if (h.mesInicio !== '' && !isMonthInYear(h.mesInicio, year)) return ISSUE_HITO_MES(year);
  if (h.fechaFin !== '' && !isDayInYear(h.fechaFin, year)) return ISSUE_HITO_FIN(year);
  if (h.mesInicio !== '' && h.fechaFin !== '' && `${h.mesInicio}-01` > h.fechaFin) return ISSUE_HITO_ORDEN;
  if (h.nombre.length > HITO_NOMBRE_MAX || h.evidencia.length > HITO_EVIDENCIA_MAX) return ISSUE_HITO_LARGO;
  return null;
}

function condicionIssue(c: DraftCondicion): string | null {
  if (c.texto.length > CONDICION_MAX) return ISSUE_CONDICION_LARGA;
  if (!c.provider) return ISSUE_CONDICION_PERSONA;
  return null;
}

export function draftIssues(draft: Draft, year: number): DraftIssues {
  const issues: DraftIssues = { condiciones: {}, hitos: {} };
  if (draft.fecha !== '' && !isDayInYear(draft.fecha, year)) issues.fecha = ISSUE_FECHA(year);
  if (draft.evidencia.length > EVIDENCIA_MAX) issues.evidencia = ISSUE_EVIDENCIA;
  for (const c of draft.condiciones) {
    const issue = condicionIssue(c);
    if (issue) issues.condiciones[c.localId] = issue;
  }
  for (const h of draft.hitos) {
    const issue = hitoIssue(h, year);
    if (issue) issues.hitos[h.localId] = issue;
  }
  return issues;
}

export function hasIssues(issues: DraftIssues): boolean {
  return Boolean(issues.fecha || issues.evidencia) || Object.keys(issues.condiciones).length > 0 || Object.keys(issues.hitos).length > 0;
}

/** The fields of one save, and what was left for later. */
export interface BuiltFields {
  fields: FormFields;
  /** The new condición sent in this save (its index in `fields.condiciones`), if any. */
  newCondicion: { localId: string; index: number } | null;
  newHito: { localId: string; index: number } | null;
  /** The keys of the condiciones and hitos this save keeps (to find the new one's key afterwards). */
  sentCondicionKeys: string[];
  sentHitoKeys: string[];
  /** Something on screen is not in these fields (held back, or a new row waiting for its turn). */
  leftover: boolean;
}

const nullIfEmpty = (value: string): string | null => (value === '' ? null : value);

/**
 * The fields of the next save. `creating`: the first save (POST), which carries the práctica. Never throws; a
 * draft without a práctica gives fields without one (the caller does not create then).
 */
export function buildFields(draft: Draft, year: number, creating: boolean): BuiltFields {
  const fields: FormFields = {};
  let leftover = false;
  if (creating && draft.practicaKey) fields.practica_key = draft.practicaKey;
  fields.nivel_partida = draft.nivelPartida;
  fields.nivel_prometido = draft.nivelPrometido !== null && draft.nivelPrometido >= 1 ? draft.nivelPrometido : null;
  if (draft.fecha === '') fields.fecha = null;
  else if (isDayInYear(draft.fecha, year)) fields.fecha = draft.fecha;
  else leftover = true;
  if (draft.evidencia.length <= EVIDENCIA_MAX) fields.evidencia = nullIfEmpty(draft.evidencia);
  else leftover = true;
  fields.en_apoyo_de = draft.enApoyoDe;

  // Condiciones: a stored one that cannot be sent holds the whole list back (leaving it out would remove it).
  let newCondicion: BuiltFields['newCondicion'] = null;
  const sentCondicionKeys: string[] = [];
  if (draft.condiciones.some((c) => c.key !== null && condicionIssue(c) !== null)) {
    leftover = true;
  } else {
    const list: NonNullable<FormFields['condiciones']> = [];
    for (const c of draft.condiciones) {
      if (c.key !== null && c.provider) {
        list.push({ condicion_key: c.key, texto: c.texto, provider_id: c.provider.id });
        sentCondicionKeys.push(c.key);
      } else if (c.key === null && condicionIssue(c) === null && newCondicion === null && c.provider) {
        newCondicion = { localId: c.localId, index: list.length };
        list.push({ texto: c.texto, provider_id: c.provider.id });
      } else if (c.key === null) {
        leftover = true;
      }
    }
    fields.condiciones = list;
  }

  let newHito: BuiltFields['newHito'] = null;
  const sentHitoKeys: string[] = [];
  if (draft.hitos.some((h) => h.key !== null && hitoIssue(h, year) !== null)) {
    leftover = true;
  } else {
    const list: NonNullable<FormFields['hitos']> = [];
    for (const h of draft.hitos) {
      const item = {
        nombre: nullIfEmpty(h.nombre),
        mes_inicio: nullIfEmpty(h.mesInicio),
        fecha_fin: nullIfEmpty(h.fechaFin),
        evidencia: nullIfEmpty(h.evidencia),
      };
      if (h.key !== null) {
        list.push({ hito_key: h.key, ...item });
        sentHitoKeys.push(h.key);
      } else if (hitoIssue(h, year) === null && newHito === null) {
        newHito = { localId: h.localId, index: list.length };
        list.push(item);
      } else {
        leftover = true;
      }
    }
    fields.hitos = list;
  }

  return { fields, newCondicion, newHito, sentCondicionKeys, sentHitoKeys, leftover };
}

/** The fields compared between two saves: the práctica (only sent once) is left out. */
export function fieldsSignature(fields: FormFields): string {
  const { practica_key: _ignored, ...rest } = fields;
  void _ignored;
  return JSON.stringify(rest);
}

/** The draft with the database's keys given to the rows that were new. */
export function withKeys(
  draft: Draft,
  keys: { condicion?: { localId: string; key: string }; hito?: { localId: string; key: string } }
): Draft {
  return {
    ...draft,
    condiciones: keys.condicion
      ? draft.condiciones.map((c) => (c.localId === keys.condicion!.localId ? { ...c, key: keys.condicion!.key } : c))
      : draft.condiciones,
    hitos: keys.hito
      ? draft.hitos.map((h) => (h.localId === keys.hito!.localId ? { ...h, key: keys.hito!.key } : h))
      : draft.hitos,
  };
}

/** A level from a radio's value. */
export function levelFrom(value: string): Level | null {
  const n = Number(value);
  return isLevel(n) ? n : null;
}
