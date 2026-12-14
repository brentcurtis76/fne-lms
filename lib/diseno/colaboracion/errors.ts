/**
 * «Diseño 2027», collaborators and comments (release 3, PRD 8.7): how a refusal of one of their acts becomes an
 * answer, and every sentence these routes send.
 *
 * The acts raise a short message under one of three codes (migration 20261213100300_diseno_collaborators_comments):
 * `P0002 not_found` (signed out, a school that is off, a thing that does not exist, a person who may not),
 * `22023` (the request is not valid), `55000` (the comment's state does not allow it). Each known message has its
 * own Spanish sentence, in the voice of the PRD (tú, plain, no blame); an unknown one gets one general sentence.
 * The database's own text never reaches a browser: only a known message is sent back, as `code`.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import { DISENO_NOT_FOUND_BODY } from '../switch';

/** Any failure without a sentence of its own. */
export const COLABORACION_GENERAL_SENTENCE = 'No se pudo completar la acción. Inténtalo de nuevo.';

/** The longest comment the database keeps (`diseno_comment.body`, 1 to 4000 characters after trimming). */
export const COMMENT_BODY_MAX = 4000;

/** A body to add people that does not have the form the route reads. */
export const ADD_BODY_SENTENCE = 'Elige entre 1 y 100 personas de la lista, sin repetir ninguna.';
/** A comment whose text is empty once trimmed (the same words as the database's `body_required`). */
export const BODY_REQUIRED_SENTENCE = 'Escribe tu comentario antes de enviarlo.';
/** A comment longer than the database keeps (the same words as the database's `body_too_long`). */
export const BODY_TOO_LONG_SENTENCE = 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.';
/** A body to write a comment whose ids or part do not have the form the route reads. */
export const COMMENT_FORM_SENTENCE = 'No se pudo leer tu comentario. Vuelve a abrir la conversación e inténtalo de nuevo.';
/** A search whose words are not one text. */
export const SEARCH_SENTENCE = 'Escribe un nombre o un correo para buscar.';

/** A read that failed (500): the screen offers to try again. */
export const PEOPLE_FAILED_SENTENCE = 'No se pudo cargar a las personas del curso. Inténtalo de nuevo.';
export const SEARCH_FAILED_SENTENCE = 'No se pudo buscar a las personas. Inténtalo de nuevo.';
export const COMMENTS_FAILED_SENTENCE = 'No se pudieron cargar los comentarios. Inténtalo de nuevo.';

/** 22023: the request is not valid (400). */
export const COLABORACION_INVALID_SENTENCES: Readonly<Record<string, string>> = {
  no_people: 'Elige al menos a una persona para agregar.',
  too_many_people: 'Puedes agregar hasta 100 personas a la vez.',
  cannot_add_self: 'Ya estás a cargo de este curso, así que no necesitas agregarte.',
  already_contraparte:
    'Una de las personas que elegiste es tu contraparte: ya ve el curso y comenta como contraparte. Quítala de la selección.',
  person_not_eligible:
    'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.',
  invalid_part: 'Esa parte de la promesa ya no está. Comenta la promesa completa o elige otra parte.',
  body_required: BODY_REQUIRED_SENTENCE,
  body_too_long: BODY_TOO_LONG_SENTENCE,
  invalid_reply: 'El comentario al que respondes no está en esta conversación.',
};

/** 55000: the comment's state does not allow it (409). */
export const COLABORACION_STATE_SENTENCES: Readonly<Record<string, string>> = {
  comment_deleted: 'Ese comentario fue eliminado, así que ya no se puede cambiar.',
};

export interface MappedColaboracionError {
  status: number;
  body: { error: string; code?: string };
}

const known = (sentences: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(sentences, key) ? sentences[key] : null;

/** A refusal from a collaborator or comment act as the answer the route sends. Never carries the database's text. */
export function mapColaboracionError(error: unknown): MappedColaboracionError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') {
    return { status: 404, body: { ...DISENO_NOT_FOUND_BODY } };
  }
  if (code === '22023') {
    const sentence = known(COLABORACION_INVALID_SENTENCES, key);
    return sentence
      ? { status: 400, body: { error: sentence, code: key } }
      : { status: 400, body: { error: COLABORACION_GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const sentence = known(COLABORACION_STATE_SENTENCES, key);
    return sentence
      ? { status: 409, body: { error: sentence, code: key } }
      : { status: 409, body: { error: COLABORACION_GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: COLABORACION_GENERAL_SENTENCE } };
}

export function sendColaboracionError(res: NextApiResponse, error: unknown): void {
  const mapped = mapColaboracionError(error);
  res.status(mapped.status).json(mapped.body);
}

/** 400 with a sentence. */
export function sendColaboracionBadRequest(res: NextApiResponse, sentence: string): void {
  res.status(400).json({ error: sentence });
}
