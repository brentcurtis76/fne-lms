/**
 * «Diseño 2027», the ground (release 1): how a refusal of one of the year's database acts becomes an answer.
 *
 * The acts raise a short message under one of three codes (migration 20261211100200): `P0002 not_found`
 * (the school is off, or the caller may not write it), `22023` (the request is not valid), `55000` (the year's
 * state does not allow it). Each known message gets its own Spanish sentence; an unknown one gets one general
 * sentence. The database's own text never reaches the browser: only a known message is sent back, as `code`.
 */
import type { NextApiResponse } from 'next';

export const NOT_FOUND_BODY = { error: 'No encontrado' } as const;

export const GENERAL_SENTENCE = 'No se pudo completar la acción. Intente nuevamente.';
export const BAD_REQUEST_SENTENCE = 'La solicitud no es válida.';

/** 22023: the request is not valid (400). */
export const INVALID_SENTENCES: Readonly<Record<string, string>> = {
  bad_year: 'Ese año no se puede preparar.',
  year_not_open: 'Ese año todavía no se puede preparar.',
  no_context:
    'Este colegio aún no tiene su contexto transversal 2026. Cuando esté completo se podrá preparar 2027.',
  bad_stage: 'La etapa del programa debe ser un año entre 1 y 5.',
  unknown_grade: 'Ese nivel no existe en la plataforma.',
  grade_mapping_missing: 'Ese nivel todavía no está configurado en la plataforma.',
  level_full: 'Ese nivel ya tiene diez cursos, de la A a la J.',
  bad_disposition: 'Ese cambio no se puede hacer en este curso.',
  bad_subject: 'Indique un curso o una vía, no ambos.',
  person_not_eligible: 'Esa persona no puede quedar a cargo: necesita un rol activo en el colegio que lo permita.',
  bad_area: 'Esa vía no tiene una persona responsable en el colegio.',
  no_courses: 'Para confirmar, al menos un curso debe seguir o abrir en 2027.',
};

/** 55000: the year's state does not allow it (409). */
export const STATE_SENTENCES: Readonly<Record<string, string>> = {
  year_confirmed: 'La asignación 2027 ya está confirmada: esto ya no se puede cambiar.',
  course_closed: 'Ese curso está marcado como que cierra: no se le puede asignar una persona.',
  stage_unconfirmed: 'Primero confirme la etapa del programa para 2027.',
};

export interface MappedError {
  status: number;
  body: { error: string; code?: string };
}

/** A refusal from a database call as the answer the route sends. Never carries the database's text. */
export function mapGroundError(error: unknown): MappedError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') {
    return { status: 404, body: { ...NOT_FOUND_BODY } };
  }
  if (code === '22023') {
    const sentence = Object.prototype.hasOwnProperty.call(INVALID_SENTENCES, key) ? INVALID_SENTENCES[key] : null;
    return sentence ? { status: 400, body: { error: sentence, code: key } } : { status: 400, body: { error: GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const sentence = Object.prototype.hasOwnProperty.call(STATE_SENTENCES, key) ? STATE_SENTENCES[key] : null;
    return sentence ? { status: 409, body: { error: sentence, code: key } } : { status: 409, body: { error: GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: GENERAL_SENTENCE } };
}

export function sendGroundError(res: NextApiResponse, error: unknown): void {
  const mapped = mapGroundError(error);
  res.status(mapped.status).json(mapped.body);
}
