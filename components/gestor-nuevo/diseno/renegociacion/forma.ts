/**
 * Diseño 2027, release 4: the shapes these screens draw and the pure rules of the pop-up that proposes new terms
 * (R4 contract sections 3 and 4: act 12 `renegociar`, the view's `renegociacion`, `condiciones[]` alert keys,
 * `puede`). No request, no React. The page maps the view it read onto these props; nothing here reads the route.
 */
import type { CondicionAlertState, CondicionAnswer, HitoState, Level } from '../../../../lib/diseno/shared';
import { isDayInYear, isMonthInYear, localId, type DraftPerson } from '../formulario/draft';
import * as T from './textos';

export const MOTIVO_MAX = 2000;
export const EVIDENCIA_MAX = 4000;
export const CONDICION_MAX = 2000;
export const HITO_NOMBRE_MAX = 300;
export const HITO_EVIDENCIA_MAX = 2000;
export const CONDICIONES_MAX = 20;
export const HITOS_MAX = 30;
export const COMENTARIO_MAX = 2000;

// ---------------------------------------------------------------------------------------------------------------
// What the page hands in (shapes of the contract's view keys)

/** An offer of the view's `puede` (contract 4: entries may carry `condicion_id`, `hito_key`, `avance_id`). */
export interface Oferta {
  act: string;
  condicion_id?: string;
  hito_key?: string;
  avance_id?: string;
}

/** A condición of the agreed terms, as the realizador reads it (`provider_id` is given to the realizador only). */
export interface CondicionVigente {
  condicion_key: string;
  texto: string;
  provider_id: string | null;
  provider_name: string | null;
}

/** A hito of the agreed terms. */
export interface HitoVigente {
  hito_key: string;
  nombre: string | null;
  /** YYYY-MM-DD (or YYYY-MM). */
  mes_inicio: string | null;
  fecha_fin: string | null;
  evidencia: string | null;
  state: HitoState;
}

/** The agreed terms the renegotiation starts from (the view's top-level keys). */
export interface TerminosVigentes {
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  condiciones: CondicionVigente[];
  hitos: HitoVigente[];
}

/** A condición of the renegotiation's terms (contract 4: `condiciones[]` "as above"). */
export interface CondicionRenegociacion {
  condicion_id: string;
  condicion_key: string;
  texto: string;
  provider_name: string | null;
  answer: CondicionAnswer;
  answer_comment: string | null;
  answered_at: string | null;
  mine: boolean;
}

/** The view's `renegociacion` (contract 4), when it is not null. */
export interface RenegociacionVista {
  terms_id: string;
  terms_no: number;
  reason: string | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  evidencia: string | null;
  created_at: string | null;
  contraparte_accepted: boolean;
  condiciones: CondicionRenegociacion[];
  hitos: Array<Omit<HitoVigente, 'state'> & { state?: HitoState }>;
}

/** A condición as the alert draws it (the view's `condiciones[]` with the D1 alert keys). */
export interface CondicionAlertaVista {
  condicion_id: string;
  texto: string;
  provider_name: string | null;
  mine: boolean;
  alert_state: CondicionAlertState;
  alert_comment: string | null;
  alert_at: string | null;
  alert_answer_comment: string | null;
}

// ---------------------------------------------------------------------------------------------------------------
// What the pop-up hands out: the act's `p_payload` keys (contract 3, row 12; elements as `diseno_promesa_save`)

export interface RenegociarPayload {
  reason: string;
  nivel_prometido: Level;
  /** YYYY-MM-DD. */
  fecha: string;
  evidencia: string;
  /** The whole list; an element without `condicion_key` is new. */
  condiciones: Array<{ condicion_key?: string; texto: string; provider_id: string }>;
  /** The whole list; an element without `hito_key` is new. `mes_inicio` YYYY-MM or as read. */
  hitos: Array<{ hito_key?: string; nombre: string; mes_inicio: string; fecha_fin: string; evidencia: string }>;
}

// ---------------------------------------------------------------------------------------------------------------
// The pop-up's draft

export interface RenegCondicion {
  localId: string;
  key: string | null;
  texto: string;
  provider: DraftPerson | null;
}

export interface RenegHito {
  localId: string;
  key: string | null;
  nombre: string;
  /** YYYY-MM, or ''. */
  mesInicio: string;
  /** YYYY-MM-DD, or ''. */
  fechaFin: string;
  evidencia: string;
  /** A closed hito is sent as it is and cannot be changed or removed here (decided alone: its closure stays). */
  fijo: boolean;
}

export interface RenegDraft {
  nivelPrometido: Level | null;
  fecha: string;
  evidencia: string;
  condiciones: RenegCondicion[];
  hitos: RenegHito[];
  motivo: string;
}

export function borradorDesde(v: TerminosVigentes): RenegDraft {
  return {
    nivelPrometido: v.nivel_prometido,
    fecha: v.fecha ?? '',
    evidencia: v.evidencia ?? '',
    condiciones: v.condiciones.map((c) => ({
      localId: localId('rc'),
      key: c.condicion_key,
      texto: c.texto,
      provider: c.provider_id ? { id: c.provider_id, name: c.provider_name ?? T.SIN_PERSONA } : null,
    })),
    hitos: v.hitos.map((h) => ({
      localId: localId('rh'),
      key: h.hito_key,
      nombre: h.nombre ?? '',
      mesInicio: h.mes_inicio ? h.mes_inicio.slice(0, 7) : '',
      fechaFin: h.fecha_fin ?? '',
      evidencia: h.evidencia ?? '',
      fijo: h.state === 'cerrado',
    })),
    motivo: '',
  };
}

export function condicionNueva(): RenegCondicion {
  return { localId: localId('rc'), key: null, texto: '', provider: null };
}

export function hitoNuevo(): RenegHito {
  return { localId: localId('rh'), key: null, nombre: '', mesInicio: '', fechaFin: '', evidencia: '', fijo: false };
}

/** 'nueva' (no key), 'cambiada' (text or person differ from the agreed one), or null. A7a asks both again. */
export function cambioCondicion(c: RenegCondicion, v: TerminosVigentes): 'nueva' | 'cambiada' | null {
  if (c.key === null) return 'nueva';
  const old = v.condiciones.find((x) => x.condicion_key === c.key);
  if (!old) return 'nueva';
  return old.texto.trim() !== c.texto.trim() || old.provider_id !== (c.provider?.id ?? null) ? 'cambiada' : null;
}

export function cambioHito(h: RenegHito, v: TerminosVigentes): 'nuevo' | 'cambiado' | null {
  if (h.key === null) return 'nuevo';
  const old = v.hitos.find((x) => x.hito_key === h.key);
  if (!old) return 'nuevo';
  const same =
    (old.nombre ?? '').trim() === h.nombre.trim() &&
    (old.mes_inicio ?? '').slice(0, 7) === h.mesInicio &&
    (old.fecha_fin ?? '') === h.fechaFin &&
    (old.evidencia ?? '').trim() === h.evidencia.trim();
  return same ? null : 'cambiado';
}

export interface Cambios {
  fecha: boolean;
  nivel: boolean;
  evidencia: boolean;
  condicionesQuitadas: CondicionVigente[];
  hitosQuitados: HitoVigente[];
  alguno: boolean;
}

export function cambios(d: RenegDraft, v: TerminosVigentes): Cambios {
  const fecha = d.fecha !== (v.fecha ?? '');
  const nivel = d.nivelPrometido !== v.nivel_prometido;
  const evidencia = d.evidencia.trim() !== (v.evidencia ?? '').trim();
  const condicionesQuitadas = v.condiciones.filter((c) => !d.condiciones.some((x) => x.key === c.condicion_key));
  const hitosQuitados = v.hitos.filter((h) => !d.hitos.some((x) => x.key === h.hito_key));
  const alguno =
    fecha ||
    nivel ||
    evidencia ||
    condicionesQuitadas.length > 0 ||
    hitosQuitados.length > 0 ||
    d.condiciones.some((c) => cambioCondicion(c, v) !== null) ||
    d.hitos.some((h) => cambioHito(h, v) !== null);
  return { fecha, nivel, evidencia, condicionesQuitadas, hitosQuitados, alguno };
}

export interface Problemas {
  motivo?: string;
  nivel?: string;
  fecha?: string;
  evidencia?: string;
  hitosNinguno?: string;
  sinCambios?: string;
  condiciones: Record<string, string>;
  hitos: Record<string, string>;
}

function hitoProblema(h: RenegHito, year: number): string | null {
  if (h.fijo) return null;
  if (h.nombre.trim() === '') return T.HITO_NOMBRE;
  if (h.nombre.length > HITO_NOMBRE_MAX || h.evidencia.length > HITO_EVIDENCIA_MAX) return T.HITO_LARGO;
  if (!isMonthInYear(h.mesInicio, year)) return T.HITO_MES(year);
  if (!isDayInYear(h.fechaFin, year)) return T.HITO_FIN(year);
  if (`${h.mesInicio}-01` > h.fechaFin) return T.HITO_ORDEN;
  if (h.evidencia.trim() === '') return T.HITO_EVIDENCIA;
  return null;
}

function condicionProblema(c: RenegCondicion): string | null {
  if (c.texto.trim() === '') return T.CONDICION_TEXTO;
  if (c.texto.length > CONDICION_MAX) return T.CONDICION_LARGA;
  if (!c.provider) return T.CONDICION_PERSONA;
  return null;
}

/** Everything that keeps the proposal from being sent, one sentence per place. */
export function problemas(d: RenegDraft, v: TerminosVigentes, year: number): Problemas {
  const out: Problemas = { condiciones: {}, hitos: {} };
  if (d.motivo.trim() === '') out.motivo = T.MOTIVO_REQUERIDO;
  else if (d.motivo.length > MOTIVO_MAX) out.motivo = T.MOTIVO_LARGO;
  if (d.nivelPrometido === null || d.nivelPrometido < 1) out.nivel = T.NIVEL_REQUERIDO;
  else if (v.nivel_partida !== null && d.nivelPrometido <= v.nivel_partida) out.nivel = T.NIVEL_BAJO;
  if (!isDayInYear(d.fecha, year)) out.fecha = T.FECHA_FUERA(year);
  if (d.evidencia.trim() === '') out.evidencia = T.EVIDENCIA_REQUERIDA;
  else if (d.evidencia.length > EVIDENCIA_MAX) out.evidencia = T.EVIDENCIA_LARGA;
  for (const c of d.condiciones) {
    const p = condicionProblema(c);
    if (p) out.condiciones[c.localId] = p;
  }
  for (const h of d.hitos) {
    const p = hitoProblema(h, year);
    if (p) out.hitos[h.localId] = p;
  }
  if (d.hitos.length === 0) out.hitosNinguno = T.HITOS_NINGUNO;
  if (!cambios(d, v).alguno) out.sinCambios = T.SIN_CAMBIOS_AVISO;
  return out;
}

export function hayProblemas(p: Problemas): boolean {
  return (
    Boolean(p.motivo || p.nivel || p.fecha || p.evidencia || p.hitosNinguno || p.sinCambios) ||
    Object.keys(p.condiciones).length > 0 ||
    Object.keys(p.hitos).length > 0
  );
}

/**
 * The act's payload. Call only when `problemas` finds none. An unchanged hito sends its start month as it was read,
 * so the database's hito copy (DD 6: key and content match) finds it the same.
 */
export function payloadDe(d: RenegDraft, v: TerminosVigentes): RenegociarPayload {
  return {
    reason: d.motivo.trim(),
    nivel_prometido: d.nivelPrometido as Level,
    fecha: d.fecha,
    evidencia: d.evidencia.trim(),
    condiciones: d.condiciones.map((c) => ({
      ...(c.key ? { condicion_key: c.key } : {}),
      texto: c.texto.trim(),
      provider_id: (c.provider as DraftPerson).id,
    })),
    hitos: d.hitos.map((h) => {
      const old = h.key ? v.hitos.find((x) => x.hito_key === h.key) : undefined;
      if (old && (h.fijo || cambioHito(h, v) === null)) {
        return {
          hito_key: old.hito_key,
          nombre: old.nombre ?? '',
          mes_inicio: old.mes_inicio ?? '',
          fecha_fin: old.fecha_fin ?? '',
          evidencia: old.evidencia ?? '',
        };
      }
      return {
        ...(h.key ? { hito_key: h.key } : {}),
        nombre: h.nombre.trim(),
        mes_inicio: h.mesInicio,
        fecha_fin: h.fechaFin,
        evidencia: h.evidencia.trim(),
      };
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The view of proposed terms

/** How a proposed condición differs from the agreed ones (by key; the person by name, the only one others read). */
export function cambioPropuesto(c: CondicionRenegociacion, vigentes: Array<Pick<CondicionVigente, 'condicion_key' | 'texto' | 'provider_name'>>): 'nueva' | 'cambiada' | null {
  const old = vigentes.find((x) => x.condicion_key === c.condicion_key);
  if (!old) return 'nueva';
  return old.texto.trim() !== c.texto.trim() || (old.provider_name ?? '') !== (c.provider_name ?? '') ? 'cambiada' : null;
}

/** The offers of one act, optionally for one condición. */
export function ofrece(puede: Oferta[], act: string, condicionId?: string): boolean {
  return puede.some((o) => o.act === act && (condicionId === undefined ? !o.condicion_id : o.condicion_id === condicionId));
}
