/**
 * Diseño 2027, release 4: the props of the screens that follow a promesa (hitos, avances, the Gantt).
 *
 * Declared HERE on purpose: the server part writes its own types in `lib/diseno/seguimiento/**` at the same time,
 * and these screens must not depend on an unfinished file. The keys copy the view's answer as the R4 contract
 * names them (section 4: `hitos[]` with the declaration keys, `avances[]`, `puede` entries that carry `hito_key` or
 * `avance_id`), snake_case as the route sends them, so the page can pass the view's arrays straight through.
 */
import type { HitoState } from '../../../../lib/diseno/shared';

/** One link of a declaration or an avance: `{url, label?}` (contract section 2; the label may be absent or null). */
export interface SeguimientoEnlace {
  url: string;
  label?: string | null;
}

/** One hito of the agreed terms, as the view gives it (release 3's keys plus release 4's). */
export interface SeguimientoHito {
  hito_id: string;
  hito_key: string;
  nombre: string | null;
  mes_inicio: string | null;
  fecha_fin: string | null;
  evidencia: string | null;
  state: HitoState;
  declared_at?: string | null;
  declared_note?: string | null;
  declared_links?: SeguimientoEnlace[] | null;
  people_named?: string | null;
  reconocimiento?: string | null;
  closed_at?: string | null;
  returned_comment?: string | null;
}

/** One avance (a dated note of the person a cargo), with the contraparte's answer if any. */
export interface SeguimientoAvance {
  avance_id: string;
  hito_key: string | null;
  texto: string;
  links: SeguimientoEnlace[];
  author_name: string | null;
  created_at: string | null;
  answer_text: string | null;
  answered_by_name: string | null;
  answered_at: string | null;
}

/** An entry of the view's `puede` (only the keys these screens read). */
export interface SeguimientoOferta {
  act: string;
  hito_key?: string | null;
  avance_id?: string | null;
  condicion_id?: string | null;
}

/**
 * What every callback answers: `null` when the act was done (the window closes), or the sentence to show (the
 * route's refusal). A callback that throws shows the general failure sentence. The page sends the act with the
 * `expected…` keys of the view it last read and reads the view again; these screens decide nothing.
 */
export type SeguimientoRespuesta = Promise<string | null>;

/** `declarar_hito` (route body keys). */
export interface DeclararHitoDatos {
  hitoKey: string;
  note: string;
  links: SeguimientoEnlace[];
  /** Omitted when empty. */
  peopleNamed?: string;
}

/** `hito_satisfaccion`. */
export interface SatisfaccionHitoDatos {
  hitoKey: string;
  reconocimiento: string;
}

/** `hito_devolver`. */
export interface DevolverHitoDatos {
  hitoKey: string;
  comment: string;
}

/** `avance`. */
export interface AvanceDatos {
  texto: string;
  links: SeguimientoEnlace[];
  /** null: the avance is about the whole promesa. */
  hitoKey: string | null;
}

/** `responder_avance`. */
export interface ResponderAvanceDatos {
  avanceId: string;
  comment: string;
}
