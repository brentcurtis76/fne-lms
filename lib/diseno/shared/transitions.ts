/**
 * «Diseño 2027», release 3: a typed copy of the promesa's state table (the 58 rows the database seeds in migration
 * 20261213100200, in its order). A mirror for the screens and for scenario S30's unit test only: the server never
 * trusts it, the database decides every act. A unit test proves this copy equals the migration row for row.
 */
import type { PromesaState, Release } from './states';

/** The parts an act may be done in, as the database stores them (history rows may also name equipo_directivo, admin). */
export type ActorKind = 'realizador' | 'contraparte' | 'provider' | 'equipo_directivo' | 'admin' | 'system';
export const ACTOR_KINDS: readonly ActorKind[] = ['realizador', 'contraparte', 'provider', 'equipo_directivo', 'admin', 'system'];

export type PromesaAct =
  | 'proponer'
  | 'eliminar'
  | 'editar'
  | 'aceptar'
  | 'devolver'
  | 'cuenta_conmigo'
  | 'no_puedo'
  | 'retirar'
  | 'revocar'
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
  | 'responder_alerta'
  | 'cambio_a_cargo'
  | 'cambio_contraparte';

export interface Transition {
  fromState: PromesaState;
  actorKind: ActorKind;
  act: PromesaAct;
  /** Where the act leads (the same state for an act that does not move it; borrador for deleting a draft). */
  toState: PromesaState;
  /** Where it leaves the promesa while an acceptance or a «Cuenta conmigo» is still missing. */
  toStateElse: PromesaState | null;
  release: Release;
  /** The row of the state table in the data design. */
  rowNo: number;
  /** True when the row is inferred from the prose. */
  inferred: boolean;
}

/**
 * The release built now: acts of a later release are never offered and `canAct` refuses them. Set to 4 only once
 * both release-4 migrations (20261214100000 and 20261214100100) are in; the act route already accepts release 4's
 * acts and leaves the refusal to the database meanwhile. Its unit test is written against this value.
 */
export const CURRENT_RELEASE: Release = 3;

type Row = [PromesaState, ActorKind, PromesaAct, PromesaState, PromesaState | null, Release, number, boolean];

const ROWS: readonly Row[] = [
  ['borrador', 'realizador', 'proponer', 'propuesta', null, 3, 1, false],
  ['borrador', 'realizador', 'eliminar', 'borrador', null, 3, 2, false],
  ['borrador', 'realizador', 'editar', 'borrador', null, 3, 3, false],
  ['devuelta', 'realizador', 'editar', 'devuelta', null, 3, 3, false],
  ['propuesta', 'contraparte', 'aceptar', 'prometida', 'propuesta', 3, 4, false],
  ['propuesta', 'contraparte', 'devolver', 'devuelta', null, 3, 5, false],
  ['propuesta', 'provider', 'cuenta_conmigo', 'prometida', 'propuesta', 3, 6, false],
  ['propuesta', 'provider', 'no_puedo', 'devuelta', null, 3, 7, false],
  ['propuesta', 'realizador', 'retirar', 'borrador', null, 3, 8, false],
  ['devuelta', 'realizador', 'proponer', 'propuesta', null, 3, 9, false],
  ['devuelta', 'realizador', 'retirar', 'borrador', null, 3, 10, true],
  ['prometida', 'realizador', 'revocar', 'revocada', null, 3, 11, false],
  ['en_renegociacion', 'realizador', 'revocar', 'revocada', null, 3, 11, true],
  ['prometida', 'realizador', 'renegociar', 'en_renegociacion', null, 4, 12, false],
  ['en_renegociacion', 'contraparte', 'aceptar_renegociacion', 'prometida', 'en_renegociacion', 4, 13, false],
  ['en_renegociacion', 'provider', 'cuenta_conmigo', 'prometida', 'en_renegociacion', 4, 14, false],
  ['en_renegociacion', 'provider', 'no_puedo', 'prometida', null, 4, 15, false],
  ['en_renegociacion', 'contraparte', 'rechazar_renegociacion', 'prometida', null, 4, 16, false],
  ['en_renegociacion', 'realizador', 'retirar_renegociacion', 'prometida', null, 4, 17, true],
  ['prometida', 'realizador', 'declarar_cumplimiento', 'cumplimiento_declarado', null, 4, 18, false],
  ['prometida', 'contraparte', 'abrir_reclamo', 'en_reclamo', null, 4, 19, false],
  ['en_renegociacion', 'contraparte', 'abrir_reclamo', 'en_reclamo', null, 4, 19, true],
  ['cumplimiento_declarado', 'contraparte', 'declarar_satisfaccion', 'cumplida', null, 4, 20, false],
  ['cumplimiento_declarado', 'contraparte', 'abrir_reclamo', 'en_reclamo', null, 4, 21, false],
  ['en_reclamo', 'realizador', 'proponer_reparacion', 'en_reclamo', null, 4, 22, false],
  ['en_reclamo', 'contraparte', 'aceptar_reparacion', 'cerrada_con_reparacion', null, 4, 23, false],
  ['en_reclamo', 'contraparte', 'devolver_reparacion', 'en_reclamo', null, 4, 24, false],
  ['cerrada_con_reparacion', 'realizador', 'nueva_promesa', 'cerrada_con_reparacion', null, 4, 25, false],
  ['prometida', 'realizador', 'avance', 'prometida', null, 4, 26, false],
  ['prometida', 'realizador', 'declarar_hito', 'prometida', null, 4, 26, false],
  ['prometida', 'realizador', 'alerta_condicion', 'prometida', null, 4, 26, false],
  ['prometida', 'realizador', 'dicha_ante_claustro', 'prometida', null, 4, 26, false],
  ['en_renegociacion', 'realizador', 'avance', 'en_renegociacion', null, 4, 26, false],
  ['en_renegociacion', 'realizador', 'declarar_hito', 'en_renegociacion', null, 4, 26, false],
  ['en_renegociacion', 'realizador', 'alerta_condicion', 'en_renegociacion', null, 4, 26, false],
  ['en_renegociacion', 'realizador', 'dicha_ante_claustro', 'en_renegociacion', null, 4, 26, false],
  ['prometida', 'contraparte', 'hito_satisfaccion', 'prometida', null, 4, 27, false],
  ['prometida', 'contraparte', 'hito_devolver', 'prometida', null, 4, 27, false],
  ['prometida', 'contraparte', 'responder_avance', 'prometida', null, 4, 27, false],
  ['en_renegociacion', 'contraparte', 'hito_satisfaccion', 'en_renegociacion', null, 4, 27, false],
  ['en_renegociacion', 'contraparte', 'hito_devolver', 'en_renegociacion', null, 4, 27, false],
  ['en_renegociacion', 'contraparte', 'responder_avance', 'en_renegociacion', null, 4, 27, false],
  ['prometida', 'provider', 'responder_alerta', 'prometida', null, 4, 28, false],
  ['en_renegociacion', 'provider', 'responder_alerta', 'en_renegociacion', null, 4, 28, false],
  ['borrador', 'system', 'cambio_a_cargo', 'borrador', null, 4, 29, true],
  ['propuesta', 'system', 'cambio_a_cargo', 'propuesta', null, 4, 29, true],
  ['devuelta', 'system', 'cambio_a_cargo', 'devuelta', null, 4, 29, true],
  ['prometida', 'system', 'cambio_a_cargo', 'prometida', null, 4, 29, true],
  ['en_renegociacion', 'system', 'cambio_a_cargo', 'en_renegociacion', null, 4, 29, true],
  ['cumplimiento_declarado', 'system', 'cambio_a_cargo', 'cumplimiento_declarado', null, 4, 29, true],
  ['en_reclamo', 'system', 'cambio_a_cargo', 'en_reclamo', null, 4, 29, true],
  ['borrador', 'system', 'cambio_contraparte', 'borrador', null, 3, 30, true],
  ['propuesta', 'system', 'cambio_contraparte', 'propuesta', null, 3, 30, true],
  ['devuelta', 'system', 'cambio_contraparte', 'devuelta', null, 3, 30, true],
  ['prometida', 'system', 'cambio_contraparte', 'prometida', null, 3, 30, true],
  ['en_renegociacion', 'system', 'cambio_contraparte', 'en_renegociacion', null, 3, 30, true],
  ['cumplimiento_declarado', 'system', 'cambio_contraparte', 'cumplimiento_declarado', null, 3, 30, true],
  ['en_reclamo', 'system', 'cambio_contraparte', 'en_reclamo', null, 3, 30, true],
];

/** The 58 rows, in the migration's order. */
export const TRANSITIONS: readonly Transition[] = ROWS.map(
  ([fromState, actorKind, act, toState, toStateElse, release, rowNo, inferred]) =>
    Object.freeze({ fromState, actorKind, act, toState, toStateElse, release, rowNo, inferred })
);

/** The row for (state, part, act) whatever its release, or null when the table has none. */
export function findTransition(fromState: string, actorKind: string, act: string): Transition | null {
  return TRANSITIONS.find((t) => t.fromState === fromState && t.actorKind === actorKind && t.act === act) ?? null;
}

/**
 * The state the act leads to, or null when the table has no such row or the row belongs to a later release than
 * `upTo` (release 3 by default: release 4's acts give null now, as the database refuses them).
 */
export function canAct(fromState: string, actorKind: string, act: string, upTo: Release = CURRENT_RELEASE): PromesaState | null {
  const row = findTransition(fromState, actorKind, act);
  return row && row.release <= upTo ? row.toState : null;
}

/**
 * The acts the table gives this part in this state up to `CURRENT_RELEASE`, in the table's order, each once. Acts
 * of a later release are never returned. Note: 'editar' goes through the save function, not the act function, and the 'system'
 * part's acts are done by the database itself; a screen offers neither as a button of the act function.
 */
export function actsOffered(fromState: string, actorKind: string): PromesaAct[] {
  const acts: PromesaAct[] = [];
  for (const t of TRANSITIONS) {
    if (t.fromState === fromState && t.actorKind === actorKind && t.release <= CURRENT_RELEASE && !acts.includes(t.act)) {
      acts.push(t.act);
    }
  }
  return acts;
}
