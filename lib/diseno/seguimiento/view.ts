/**
 * «Diseño 2027», release 4: the keys `diseno_promesa_view` adds in release 4 (R4 contract, section 4), read in ONE
 * place for the server's shape and the browser's reader. Each key is in the answer only when the database sent it
 * (a release-3 database sends none of them, and the view then reads exactly as before); a key that is sent is read
 * by its own reader, which keeps only the known keys.
 *
 * Pure and safe in the browser.
 */
import {
  hasKey,
  idOf,
  listOf,
  readAvance,
  readRenegociacion,
  readTerminoAnterior,
  type PromesaAvance,
  type PromesaRenegociacion,
  type PromesaTerminoAnterior,
} from './shapes';
import {
  readCierre,
  readNaceDe,
  readPuedeReconocer,
  readReclamo,
  readReconocimiento,
  readRegistroPosterior,
  type PromesaCierre,
  type PromesaNaceDe,
  type PromesaReclamo,
  type PromesaReconocimiento,
  type PuedeReconocer,
  type RegistroPosterior,
} from '../cierre/shapes';

/** The release-4 keys of the view, each optional; condiciones and hitos of the renegotiation as the view's own. */
export interface PromesaViewR4<C, H> {
  // Part D1 (realising).
  avances?: PromesaAvance[];
  /** Null unless the promesa is «En renegociación». */
  renegociacion?: PromesaRenegociacion<C, H> | null;
  motivo_vigente?: string | null;
  terminos_anteriores?: PromesaTerminoAnterior[];
  // Part D2 (closing).
  cierre?: PromesaCierre | null;
  /** Null when there is none, or for a caller the database does not let read it. */
  reclamo?: PromesaReclamo | null;
  reconocimientos?: PromesaReconocimiento[];
  puede_reconocer?: PuedeReconocer;
  /** Only when the caller may read that promesa. */
  nace_de?: PromesaNaceDe | null;
  /** «Registro posterior»: only for legado readers. */
  registro_posterior?: RegistroPosterior | null;
}

export function readViewR4<C, H>(
  raw: Record<string, unknown>,
  condicion: (raw: unknown) => C | null,
  hito: (raw: unknown) => H | null
): PromesaViewR4<C, H> {
  const out: PromesaViewR4<C, H> = {};
  if (hasKey(raw, 'avances')) out.avances = listOf(raw.avances, readAvance);
  if (hasKey(raw, 'renegociacion')) out.renegociacion = readRenegociacion(raw.renegociacion, condicion, hito);
  if (hasKey(raw, 'motivo_vigente')) out.motivo_vigente = typeof raw.motivo_vigente === 'string' ? raw.motivo_vigente : null;
  if (hasKey(raw, 'terminos_anteriores')) out.terminos_anteriores = listOf(raw.terminos_anteriores, readTerminoAnterior);
  if (hasKey(raw, 'cierre')) out.cierre = readCierre(raw.cierre);
  if (hasKey(raw, 'reclamo')) out.reclamo = readReclamo(raw.reclamo);
  if (hasKey(raw, 'reconocimientos')) out.reconocimientos = listOf(raw.reconocimientos, readReconocimiento);
  if (hasKey(raw, 'puede_reconocer')) out.puede_reconocer = readPuedeReconocer(raw.puede_reconocer);
  if (hasKey(raw, 'nace_de')) out.nace_de = readNaceDe(raw.nace_de);
  if (hasKey(raw, 'registro_posterior')) out.registro_posterior = readRegistroPosterior(raw.registro_posterior);
  return out;
}

/** `nueva_promesa_id` of an act's answer: only when the database sent the key (an id, or null). */
export function readNuevaPromesaId(raw: Record<string, unknown>): { nueva_promesa_id?: string | null } {
  if (!hasKey(raw, 'nueva_promesa_id')) return {};
  return { nueva_promesa_id: idOf(raw.nueva_promesa_id) };
}
