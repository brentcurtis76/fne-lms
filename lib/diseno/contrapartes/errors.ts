/**
 * «Diseño 2027», contrapartes (release 3): how a refusal of a contraparte act becomes an answer, and every
 * sentence these routes send.
 *
 * The acts raise a short message under one of three codes (migration 20261213100100_diseno_contrapartes):
 * `P0002 not_found` (signed out, a school that is off, a thing that does not exist, a person who may not),
 * `22023` (the request is not valid), `55000` (the state of the diseño does not allow it). Each known message has
 * its own Spanish sentence, in the voice of the PRD (tú, plain, no blame); an unknown one gets one general
 * sentence. The database's own text never reaches a browser: only a known message is sent back, as `code`.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import { DISENO_NOT_FOUND_BODY } from '../switch';

/** Any failure without a sentence of its own. */
export const CONTRAPARTE_GENERAL_SENTENCE = 'No se pudo completar la acción. Inténtalo de nuevo.';

/** A body to assign, change or end a contraparte that does not have the form the route reads. */
export const ASSIGN_BODY_SENTENCE =
  'Indica la persona a cargo y la contraparte que quieres asignar, o ninguna para quitarla.';
/** A body to choose a contraparte that does not have the form the route reads. */
export const CHOOSE_BODY_SENTENCE = 'Elige a una persona de la lista.';
/** A year in the address or the body that is not a year. */
export const YEAR_SENTENCE = 'Ese año no es válido.';

/** A read that failed (500): the screen offers to try again. */
export const VIEW_FAILED_SENTENCE = 'No se pudo cargar la contraparte. Inténtalo de nuevo.';
export const SCHOOL_FAILED_SENTENCE = 'No se pudo cargar la lista de contrapartes. Inténtalo de nuevo.';
export const CANDIDATES_FAILED_SENTENCE = 'No se pudo cargar la lista de personas. Inténtalo de nuevo.';

/** Another method than the route serves (405). */
export const METHOD_SENTENCE = 'Método no permitido.';

/** 22023: the request is not valid (400). */
export const CONTRAPARTE_INVALID_SENTENCES: Readonly<Record<string, string>> = {
  bad_year: 'Las contrapartes se asignan para 2027 o un año posterior.',
  not_a_cargo: 'Esa persona no está a cargo de un curso ni de una vía del colegio ese año.',
  own_contraparte: 'Nadie puede ser su propia contraparte. Elige a otra persona.',
  person_not_eligible: 'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.',
  not_a_candidate: 'Esa persona no está entre quienes puedes elegir. Elige a alguien de la lista.',
};

/** 55000: the state of the diseño does not allow it (409). */
export const CONTRAPARTE_STATE_SENTENCES: Readonly<Record<string, string>> = {
  contraparte_assigned: 'Tu colegio ya te asignó una contraparte, así que no necesitas elegir.',
  already_chosen: 'Ya elegiste tu contraparte. Esa elección vale para todas las promesas de este diseño.',
};

export interface MappedContraparteError {
  status: number;
  body: { error: string; code?: string };
}

const known = (sentences: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(sentences, key) ? sentences[key] : null;

/** A refusal from a contraparte act as the answer the route sends. Never carries the database's text. */
export function mapContraparteError(error: unknown): MappedContraparteError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') {
    return { status: 404, body: { ...DISENO_NOT_FOUND_BODY } };
  }
  if (code === '22023') {
    const sentence = known(CONTRAPARTE_INVALID_SENTENCES, key);
    return sentence
      ? { status: 400, body: { error: sentence, code: key } }
      : { status: 400, body: { error: CONTRAPARTE_GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const sentence = known(CONTRAPARTE_STATE_SENTENCES, key);
    return sentence
      ? { status: 409, body: { error: sentence, code: key } }
      : { status: 409, body: { error: CONTRAPARTE_GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: CONTRAPARTE_GENERAL_SENTENCE } };
}

export function sendContraparteError(res: NextApiResponse, error: unknown): void {
  const mapped = mapContraparteError(error);
  res.status(mapped.status).json(mapped.body);
}

/** 405 with the methods the route serves. */
export function sendMethodNotAllowed(res: NextApiResponse, allowed: readonly string[]): void {
  res.setHeader('Allow', allowed.join(', '));
  res.status(405).json({ error: METHOD_SENTENCE });
}

/** 400 with a sentence. */
export function sendContraparteBadRequest(res: NextApiResponse, sentence: string): void {
  res.status(400).json({ error: sentence });
}
