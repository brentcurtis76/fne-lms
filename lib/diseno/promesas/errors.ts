/**
 * «Diseño 2027», promesas (releases 3 and 4): how a refusal of the save or of an act becomes an answer, and every sentence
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
import { PROPOSAL_LEVELS_REQUIRED } from '../shared/levels';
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
  // Release 4 (R4 contract, section 3).
  renegotiation_open: 'Esta promesa ya tiene una renegociación abierta. Espera la respuesta o retírala antes de proponer otra.',
  hito_not_open: 'Este hito ya no espera una declaración: ya está declarado o cerrado. Vuelve a cargar la página para verlo.',
  hito_not_declared: 'Este hito no tiene una declaración por responder. Vuelve a cargar la página para verlo.',
  already_answered: 'Este avance ya tiene tu respuesta; se responde una sola vez.',
  alert_open: 'Ya avisaste que esta condición no se está cumpliendo. Espera la respuesta de quien la aporta.',
  alert_not_open: 'Esta condición no tiene un aviso abierto por responder.',
  plazo_vigente: 'El plazo de esta promesa aún no vence. Podrás abrir un reclamo cuando pase su fecha.',
  reparacion_pending: 'Ya hay una reparación propuesta esperando respuesta. Espera esa respuesta antes de proponer otra.',
  no_pending_reparacion: 'No hay una reparación propuesta por responder. Vuelve a cargar la página para ver lo último.',
  not_closed: 'Esto se puede reconocer cuando esté cerrado.',
  // «Declarar cumplimiento» while a hito of the terms in force is not «Cerrado» (R4-DECISIONS doubt 12).
  hitos_abiertos: 'Aún hay hitos abiertos. Cierra o retira cada hito antes de declarar el cumplimiento.',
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
  invalid_niveles: PROPOSAL_LEVELS_REQUIRED,
  evidencia_required: 'Para proponer, escribe la evidencia: qué mostrará que lo lograste.',
  hito_required: 'Para proponer, agrega al menos un hito.',
  hito_incomplete: 'Para proponer, completa cada hito: nombre, mes de inicio, fecha de término y evidencia.',
  condicion_incomplete: 'Para proponer, escribe qué necesitas en cada condición.',
  // Release 4 (R4 contract, section 3).
  texto_required: 'Escribe el texto antes de enviarlo.',
  text_too_long: 'El texto es demasiado largo. Acórtalo e inténtalo de nuevo.',
  links_required: 'Agrega al menos un enlace a la evidencia.',
  invalid_links:
    'Revisa los enlaces: cada uno debe empezar con «https://» y su descripción puede tener hasta 200 caracteres.',
  unknown_avance: 'Ese avance ya no está. Vuelve a cargar la página e inténtalo de nuevo.',
  reconocimiento_required: 'Escribe unas palabras de reconocimiento.',
  answer_required: 'Escribe tu respuesta al avance.',
  note_required: 'Escribe una nota que cuente cómo se cumplió el hito.',
  nivel_alcanzado_required: 'Elige el nivel que alcanzaste.',
  material_required: 'Agrega al menos un material de legado, cada uno con una línea que lo describa.',
  texts_required: 'Completa los tres textos: qué funcionó, qué no funcionó y qué recomiendas.',
};

/**
 * The same code means a different thing in another act: these sentences replace the general ones for that act only
 * (the code sent back stays the database's).
 */
export const PROMESA_ACT_SENTENCES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  renegociar: {
    reason_required: 'Escribe por qué quieres renegociar la promesa.',
    invalid_niveles: 'Elige un nivel prometido más alto que el de partida.',
    evidencia_required: 'Escribe la evidencia: qué mostrará que lo lograste.',
    hito_required: 'Agrega al menos un hito.',
    hito_incomplete: 'Completa cada hito: nombre, mes de inicio, fecha de término y evidencia.',
    condicion_incomplete: 'Escribe qué necesitas en cada condición.',
  },
  aceptar_renegociacion: { already_accepted: 'Ya aceptaste esta renegociación; no hace falta aceptarla de nuevo.' },
  rechazar_renegociacion: { comment_required: 'Escribe un comentario: ayuda a entender por qué no aceptas los nuevos términos.' },
  alerta_condicion: { comment_required: 'Escribe qué está pasando con esta condición.' },
  hito_devolver: { comment_required: 'Escribe un comentario: ayuda a completar el hito.' },
  devolver_reparacion: { comment_required: 'Escribe un comentario: ayuda a ajustar la reparación.' },
  abrir_reclamo: { texto_required: 'Escribe qué esperabas y qué falta. Un reclamo no busca culpables: abre la conversación.' },
  proponer_reparacion: { texto_required: 'Escribe la reparación que propones.' },
  avance: { texto_required: 'Escribe el avance antes de publicarlo.' },
  dicha_ante_claustro: { invalid_fecha: 'Indica la fecha en que la dijiste ante el claustro, dentro del año de este diseño.' },
};

/** The 400 sentence of a code for one act: the act's own if it has one, else the general one (null: unknown code). */
export function invalidSentenceFor(act: string | null | undefined, code: string): string | null {
  const own = act && Object.prototype.hasOwnProperty.call(PROMESA_ACT_SENTENCES, act) ? PROMESA_ACT_SENTENCES[act] : null;
  if (own && Object.prototype.hasOwnProperty.call(own, code)) return own[code];
  return Object.prototype.hasOwnProperty.call(PROMESA_INVALID_SENTENCES, code) ? PROMESA_INVALID_SENTENCES[code] : null;
}

export interface MappedPromesaError {
  status: number;
  body: { error: string; code?: string };
}

const known = (sentences: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(sentences, key) ? sentences[key] : null;

/**
 * A refusal from the save or an act as the answer the route sends. Never carries the database's text. `act`, when
 * given, picks the act's own sentence for a code that reads differently in it (`PROMESA_ACT_SENTENCES`).
 */
export function mapPromesaError(error: unknown, act?: string): MappedPromesaError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') {
    return { status: 404, body: { ...DISENO_NOT_FOUND_BODY } };
  }
  if (code === '22023') {
    const sentence = invalidSentenceFor(act, key);
    return sentence
      ? { status: 400, body: { error: sentence, code: key } }
      : { status: 400, body: { error: PROMESA_GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const general = known(PROMESA_STATE_SENTENCES, key);
    const table = act && Object.prototype.hasOwnProperty.call(PROMESA_ACT_SENTENCES, act) ? PROMESA_ACT_SENTENCES[act] : null;
    const own = general && table ? known(table, key) : null;
    const sentence = own ?? general;
    return sentence
      ? { status: 409, body: { error: sentence, code: key } }
      : { status: 409, body: { error: PROMESA_GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: PROMESA_GENERAL_SENTENCE } };
}

export function sendPromesaError(res: NextApiResponse, error: unknown, act?: string): void {
  const mapped = mapPromesaError(error, act);
  res.status(mapped.status).json(mapped.body);
}

/** 400 with a sentence. */
export function sendPromesaBadRequest(res: NextApiResponse, sentence: string): void {
  res.status(400).json({ error: sentence });
}
