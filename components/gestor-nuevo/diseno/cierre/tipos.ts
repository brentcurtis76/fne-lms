/**
 * Diseño 2027, release 4: the shapes the closing screens draw (R4-contract.md section 4, keys added by M12 to
 * `diseno_promesa_view`). Declared here, by the screens, as the contract asks; the readers (lib/diseno) are another
 * part's. Every field is read one by one; an absent or unexpected value draws nothing.
 */
import type { Level, PromesaState } from '../../../../lib/diseno/shared';

/** One link of an evidence list or of the material de legado: `{url "https://...", label ≤ 200}`. */
export interface CierreEnlace {
  url: string;
  label: string | null;
}

/** The view's `cierre` (null until the promesa is declared fulfilled or revoked). */
export interface CierreView {
  nivel_alcanzado: Level | null;
  evidence_links: CierreEnlace[] | null;
  material_legado: CierreEnlace[] | null;
  que_funciono: string | null;
  que_no_funciono: string | null;
  que_recomiendo: string | null;
  declared_at: string | null;
  satisfaccion_at: string | null;
  reconocimiento: string | null;
  revoke_reason: string | null;
}

export type ReparacionDecision = 'pending' | 'accepted' | 'returned';

/** One round of `reclamo.reparaciones[]`. */
export interface ReparacionView {
  reparacion_id: string;
  round_no: number;
  texto: string;
  nueva_promesa_follows: boolean;
  proposed_at: string;
  decision: ReparacionDecision;
  decision_comment: string | null;
  decided_at: string | null;
}

/** The view's `reclamo`: null when there is none AND when the caller may not read its words (R4-DECISIONS (f)). */
export interface ReclamoView {
  texto: string;
  opened_by_name: string;
  opened_at: string;
  reparaciones: ReparacionView[];
}

/** One of `reconocimientos[]`; `hito_key` null = on the promesa. */
export interface ReconocimientoView {
  reconocimiento_id: string;
  hito_key: string | null;
  author_name: string;
  texto: string;
  created_at: string;
  mine: boolean;
}

/** The view's `puede_reconocer`. */
export interface PuedeReconocer {
  promesa: boolean;
  hito_keys: string[];
}

/** The view's `nace_de` (only when the earlier promesa is readable). */
export interface NaceDeView {
  promesa_id: string;
  practica_name: string;
  state: PromesaState | string;
}

/** The view's `registro_posterior` (only for legado readers). `registered_month` «YYYY-MM» or a date in it. */
export interface RegistroPosteriorView {
  nivel: Level | null;
  registered_month: string | null;
}

/** What «Declarar cumplimiento» hands the page: the act's route keys (contract section 3, row 18). */
export interface CumplimientoPayload {
  nivelAlcanzado: Level;
  evidenceLinks: { url: string; label: string }[];
  materialLegado: { url: string; label: string }[];
  queFunciono: string;
  queNoFunciono: string;
  queRecomiendo: string;
}

/** What «Proponer reparación» hands the page (row 22). */
export interface ReparacionPayload {
  texto: string;
  nuevaPromesaFollows: boolean;
}
