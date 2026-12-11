/**
 * «Diseño 2027», promesas (release 3): how a refusal of the save or of an act becomes an answer, and every sentence
 * the promesa routes send.
 *
 * The two writing functions (migration 20261213100200_diseno_promesas, `diseno_promesa_save` and
 * `diseno_promesa_act`) raise a short message under one of three codes: `P0002 not_found` (signed out, a school
 * that is off, a thing that does not exist, a person who may not), `22023` (the request is not valid: 400),
 * `55000` (the state of the promesa does not allow it, or someone changed it meanwhile: 409). Each known message
 * has its own Spanish sentence, in the voice of the PRD (tú, plain, no blame); an unknown one gets the general
 * sentence. The database's own text never reaches a browser: only a known message is sent back, as `code`.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import { DISENO_NOT_FOUND_BODY } from '../switch';
import { CANDIDATES_FAILED_SENTENCE, CONTRAPARTE_GENERAL_SENTENCE } from '../contrapartes/errors';

export { sendMethodNotAllowed, METHOD_SENTENCE } from '../contrapartes/errors';

/** Any failure without a sentence of its own (the same sentence as the contrapartes routes). */
export const PROMESA_GENERAL_SENTENCE = CONTRAPARTE_GENERAL_SENTENCE;

/** A read that failed (500): the screen offers to try again. */
export const LIST_FAILED_SENTENCE = 'No se pudieron cargar las promesas. Inténtalo de nuevo.';
export const FORM_FAILED_SENTENCE = 'No se pudo cargar lo que necesita el formulario. Inténtalo de nuevo.';
export const PEOPLE_FAILED_SENTENCE = CANDIDATES_FAILED_SENTENCE;
export const VIEW_FAILED_SENTENCE = 'No se pudo cargar la promesa. Inténtalo de nuevo.';

/** A body that does not have the form the route reads (400). */
export const FIELDS_BODY_SENTENCE =
  'No se pudieron leer los cambios de la promesa. Vuelve a cargar la página e inténtalo de nuevo.';
export const ACT_BODY_SENTENCE =
  'No se pudo leer lo que quieres hacer con esta promesa. Vuelve a cargar la página e inténtalo de nuevo.';
/** A save, or a «Proponer», sent without the version of the promesa the screen shows (400). */
export const REVISION_REQUIRED_SENTENCE =
  'Falta saber qué versión de la promesa tienes a la vista. Vuelve a cargar la página e inténtalo de nuevo.';

/** 55000 `stale`: someone else changed the promesa since the screen read it (409). */
export const STALE_SENTENCE =
  'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';

/** 55000: the state of the promesa does not allow it (409). */
export const PROMESA_STATE_SENTENCES: Readonly<Record<string, string>> = {
  stale: STALE_SENTENCE,
  invalid_transition:
    'Esta promesa ya no admite ese paso en su estado actual. Vuelve a cargarla para ver qué puedes hacer.',
  practica_taken: 'Esta práctica ya tiene una promesa abierta en este diseño. Ábrela desde la pestaña «Promesas».',
  promesa_waits:
    'Esta promesa está en espera: la persona a cargo no tiene hoy un rol activo en el colegio. Por ahora no se puede responder.',
  no_contraparte:
    'Tu colegio aún no te ha asignado una contraparte, o aún no la eliges. Tu borrador queda guardado; podrás proponer la promesa cuando tengas contraparte.',
  already_accepted: 'Ya aceptaste esta propuesta; no hace falta aceptarla de nuevo.',
};

/** 22023: the request is not valid (400). */
export const PROMESA_INVALID_SENTENCES: Readonly<Record<string, string>> = {
  // The save.
  invalid_fields: FIELDS_BODY_SENTENCE,
  unknown_field: FIELDS_BODY_SENTENCE,
  practica_required: 'Elige la práctica de tu promesa.',
  unknown_practica: 'Esa práctica no está en la ruta de este diseño. Elige una de la lista.',
  practica_frozen: 'La práctica de una promesa no se cambia. Si quieres prometer otra práctica, haz una promesa nueva.',
  invalid_nivel:
    'Elige un nivel de la lista: el de partida va de «Por Comenzar» a «Consolidado» y el prometido de «Incipiente» a «Consolidado».',
  invalid_fecha: 'Indica una fecha dentro del año de este diseño.',
  invalid_evidencia: 'La evidencia puede tener hasta 4000 caracteres.',
  invalid_en_apoyo_de: 'Esa promesa no se puede elegir en «En apoyo de». Elige una promesa ya hecha de tu colegio.',
  invalid_condiciones:
    'Revisa las condiciones: cada una dice qué necesitas (hasta 2000 caracteres) y quién lo aporta. Puedes tener hasta 20.',
  provider_not_eligible:
    'Quien aporta una condición debe tener un rol activo en el colegio, y no puedes ser tú. Elige a otra persona.',
  unknown_condicion: 'Una de las condiciones ya no está. Vuelve a cargar la página e inténtalo de nuevo.',
  invalid_hitos:
    'Revisa los hitos: cada uno con nombre (hasta 300 caracteres), mes de inicio y fecha de término dentro del año, y el inicio antes del término. Puedes tener hasta 30.',
  unknown_hito: 'Uno de los hitos ya no está. Vuelve a cargar la página e inténtalo de nuevo.',
  // The acts.
  invalid_payload: ACT_BODY_SENTENCE,
  comment_too_long: 'El comentario puede tener hasta 2000 caracteres.',
  comment_required: 'Escribe un comentario: ayuda a ajustar la promesa.',
  reason_required: 'Escribe por qué revocas la promesa.',
  condicion_required: 'Indica a qué condición respondes.',
  not_your_condicion: 'Esa condición no está a tu nombre en esta promesa.',
  condicion_not_pending: 'Ya respondiste esta condición.',
  invalid_niveles: 'Para proponer, elige el nivel de partida y un nivel prometido más alto.',
  evidencia_required: 'Para proponer, escribe la evidencia: qué mostrará que lo lograste.',
  hito_required: 'Para proponer, agrega al menos un hito.',
  hito_incomplete: 'Para proponer, completa cada hito: nombre, mes de inicio, fecha de término y evidencia.',
  condicion_incomplete: 'Para proponer, escribe qué necesitas en cada condición.',
};

export interface MappedPromesaError {
  status: number;
  body: { error: string; code?: string };
}

const known = (sentences: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(sentences, key) ? sentences[key] : null;

/** A refusal from the save or an act as the answer the route sends. Never carries the database's text. */
export function mapPromesaError(error: unknown): MappedPromesaError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') {
    return { status: 404, body: { ...DISENO_NOT_FOUND_BODY } };
  }
  if (code === '22023') {
    const sentence = known(PROMESA_INVALID_SENTENCES, key);
    return sentence
      ? { status: 400, body: { error: sentence, code: key } }
      : { status: 400, body: { error: PROMESA_GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const sentence = known(PROMESA_STATE_SENTENCES, key);
    return sentence
      ? { status: 409, body: { error: sentence, code: key } }
      : { status: 409, body: { error: PROMESA_GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: PROMESA_GENERAL_SENTENCE } };
}

export function sendPromesaError(res: NextApiResponse, error: unknown): void {
  const mapped = mapPromesaError(error);
  res.status(mapped.status).json(mapped.body);
}

/** 400 with a sentence. */
export function sendPromesaBadRequest(res: NextApiResponse, sentence: string): void {
  res.status(400).json({ error: sentence });
}
