/**
 * «Diseño 2027», release 3: the states of a promesa, of a condición and of a hito, exactly as the database stores
 * them (migration 20261213100200), each with its badge text and the kit Badge tone to use. A state is never told
 * by colour alone: the text is always shown. Pure; safe in the browser; no clock is read here.
 */
import type { BadgeTone } from '@/components/ui/kit/Badge';

export type Release = 3 | 4;

/** A badge: the words shown and the tone of the kit's Badge (existing tones only). */
export interface StateBadge {
  text: string;
  tone: BadgeTone;
}

// ---------------------------------------------------------------------------------------------------------------
// Promesa
// ---------------------------------------------------------------------------------------------------------------

export type PromesaState =
  | 'borrador'
  | 'propuesta'
  | 'devuelta'
  | 'prometida'
  | 'en_renegociacion'
  | 'revocada'
  | 'cumplimiento_declarado'
  | 'cumplida'
  | 'en_reclamo'
  | 'cerrada_con_reparacion';

/** In the order of the database's CHECK list (and of PRD 8.1). */
export const PROMESA_STATES: readonly PromesaState[] = [
  'borrador',
  'propuesta',
  'devuelta',
  'prometida',
  'en_renegociacion',
  'revocada',
  'cumplimiento_declarado',
  'cumplida',
  'en_reclamo',
  'cerrada_con_reparacion',
];

export interface PromesaStateInfo extends StateBadge {
  state: PromesaState;
  /** No act leads out of it. */
  final: boolean;
  /** Seen by the promesa's audience (from «Prometida» on). */
  visibleToAudience: boolean;
  /** The release in which a promesa can reach this state (3, or 4 only). */
  release: Release;
}

export const PROMESA_STATE_INFO: Readonly<Record<PromesaState, PromesaStateInfo>> = {
  borrador: { state: 'borrador', text: 'Borrador', tone: 'neutral', final: false, visibleToAudience: false, release: 3 },
  propuesta: { state: 'propuesta', text: 'Propuesta', tone: 'info', final: false, visibleToAudience: false, release: 3 },
  devuelta: { state: 'devuelta', text: 'Devuelta', tone: 'warning', final: false, visibleToAudience: false, release: 3 },
  prometida: { state: 'prometida', text: 'Prometida', tone: 'success', final: false, visibleToAudience: true, release: 3 },
  en_renegociacion: {
    state: 'en_renegociacion',
    text: 'En renegociación',
    tone: 'info',
    final: false,
    visibleToAudience: true,
    release: 4,
  },
  revocada: { state: 'revocada', text: 'Revocada', tone: 'neutral', final: true, visibleToAudience: true, release: 3 },
  cumplimiento_declarado: {
    state: 'cumplimiento_declarado',
    text: 'Cumplimiento declarado',
    tone: 'info',
    final: false,
    visibleToAudience: true,
    release: 4,
  },
  cumplida: { state: 'cumplida', text: 'Cumplida', tone: 'success', final: true, visibleToAudience: true, release: 4 },
  en_reclamo: { state: 'en_reclamo', text: 'En reclamo', tone: 'warning', final: false, visibleToAudience: true, release: 4 },
  cerrada_con_reparacion: {
    state: 'cerrada_con_reparacion',
    text: 'Cerrada con reparación',
    tone: 'neutral',
    final: true,
    visibleToAudience: true,
    release: 4,
  },
};

export function isPromesaState(x: unknown): x is PromesaState {
  return typeof x === 'string' && (PROMESA_STATES as readonly string[]).includes(x);
}

/** The info of a stored state, or null for anything else. */
export function promesaStateInfo(x: unknown): PromesaStateInfo | null {
  return isPromesaState(x) ? PROMESA_STATE_INFO[x] : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Condición: the provider's answer, and (release 4) the alert «Esta condición no se está cumpliendo»
// ---------------------------------------------------------------------------------------------------------------

export type CondicionAnswer = 'pending' | 'cuenta_conmigo' | 'no_puedo';
export const CONDICION_ANSWERS: readonly CondicionAnswer[] = ['pending', 'cuenta_conmigo', 'no_puedo'];

export interface CondicionAnswerInfo extends StateBadge {
  answer: CondicionAnswer;
  release: Release;
}

export const CONDICION_ANSWER_INFO: Readonly<Record<CondicionAnswer, CondicionAnswerInfo>> = {
  pending: { answer: 'pending', text: 'Espera respuesta', tone: 'neutral', release: 3 },
  cuenta_conmigo: { answer: 'cuenta_conmigo', text: 'Cuenta conmigo', tone: 'success', release: 3 },
  no_puedo: { answer: 'no_puedo', text: 'No puedo', tone: 'warning', release: 3 },
};

export function isCondicionAnswer(x: unknown): x is CondicionAnswer {
  return typeof x === 'string' && (CONDICION_ANSWERS as readonly string[]).includes(x);
}

export function condicionAnswerInfo(x: unknown): CondicionAnswerInfo | null {
  return isCondicionAnswer(x) ? CONDICION_ANSWER_INFO[x] : null;
}

export type CondicionAlertState = 'none' | 'not_met' | 'resolved';
export const CONDICION_ALERT_STATES: readonly CondicionAlertState[] = ['none', 'not_met', 'resolved'];

export interface CondicionAlertInfo {
  alert: CondicionAlertState;
  /** Null for 'none': no badge is shown. */
  badge: StateBadge | null;
  release: Release;
}

export const CONDICION_ALERT_INFO: Readonly<Record<CondicionAlertState, CondicionAlertInfo>> = {
  none: { alert: 'none', badge: null, release: 3 },
  not_met: { alert: 'not_met', badge: { text: 'No se está cumpliendo', tone: 'warning' }, release: 4 },
  resolved: { alert: 'resolved', badge: { text: 'Resuelta', tone: 'success' }, release: 4 },
};

export function isCondicionAlertState(x: unknown): x is CondicionAlertState {
  return typeof x === 'string' && (CONDICION_ALERT_STATES as readonly string[]).includes(x);
}

// ---------------------------------------------------------------------------------------------------------------
// Hito
// ---------------------------------------------------------------------------------------------------------------

export type HitoState = 'pendiente' | 'cumplimiento_declarado' | 'cerrado' | 'devuelto';
export const HITO_STATES: readonly HitoState[] = ['pendiente', 'cumplimiento_declarado', 'cerrado', 'devuelto'];

export interface HitoStateInfo extends StateBadge {
  state: HitoState;
  final: boolean;
  release: Release;
}

export const HITO_STATE_INFO: Readonly<Record<HitoState, HitoStateInfo>> = {
  pendiente: { state: 'pendiente', text: 'Pendiente', tone: 'neutral', final: false, release: 3 },
  cumplimiento_declarado: {
    state: 'cumplimiento_declarado',
    text: 'Cumplimiento declarado',
    tone: 'info',
    final: false,
    release: 4,
  },
  cerrado: { state: 'cerrado', text: 'Cerrado', tone: 'success', final: true, release: 4 },
  devuelto: { state: 'devuelto', text: 'Devuelto', tone: 'warning', final: false, release: 4 },
};

export function isHitoState(x: unknown): x is HitoState {
  return typeof x === 'string' && (HITO_STATES as readonly string[]).includes(x);
}

export function hitoStateInfo(x: unknown): HitoStateInfo | null {
  return isHitoState(x) ? HITO_STATE_INFO[x] : null;
}

// ---------------------------------------------------------------------------------------------------------------
// «Plazo vencido»
// ---------------------------------------------------------------------------------------------------------------

/** The sign shown beside the state (the state itself does not change). */
export const PLAZO_VENCIDO: StateBadge = { text: 'Plazo vencido', tone: 'warning' };

/** The states that carry the sign once the date has passed (the same rule as the database's `plazo_vencido`). */
export const PLAZO_STATES: readonly PromesaState[] = ['prometida', 'en_renegociacion'];

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDay(value: string): boolean {
  const m = DAY.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** The calendar day of an instant in Chile (America/Santiago), as «YYYY-MM-DD». */
export function chileDay(instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * True when a promesa carries «Plazo vencido»: its state is «Prometida» or «En renegociación» and its date
 * («YYYY-MM-DD») is before today in Chile. `today` is given by the caller: a «YYYY-MM-DD» day already in Chile's
 * time, or an instant (turned into Chile's day). A missing or malformed date, or an unknown state, gives false.
 */
export function isPlazoVencido(fecha: string | null | undefined, state: unknown, today: string | Date): boolean {
  if (!isPromesaState(state) || !PLAZO_STATES.includes(state)) return false;
  if (typeof fecha !== 'string' || !isDay(fecha)) return false;
  let day: string;
  if (today instanceof Date) {
    if (Number.isNaN(today.getTime())) return false;
    day = chileDay(today);
  } else if (typeof today === 'string' && isDay(today)) {
    day = today;
  } else {
    return false;
  }
  return fecha < day;
}
