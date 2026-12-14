/**
 * «Diseño 2027», the two boards and the combined informe (release 3): every sentence these routes send.
 *
 * The readers raise one error only: `diseno_board_counts` raises `P0002 not_found` for anybody who may not read a
 * school's board (signed out, not an overseer, a school that is off or does not exist); the route answers it as
 * the component's one 404. The other functions raise nothing: they answer nothing (or false) for a person who may
 * not. Any other failure is a 500 with the sentence of the thing that failed to load; the database's own text never
 * reaches a browser.
 *
 * The year's sentence, the method's sentence and the 405 are the contrapartes routes' own (imported, one wording).
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';

export { METHOD_SENTENCE, YEAR_SENTENCE, sendMethodNotAllowed } from '../contrapartes/errors';

/** A read that failed (500): the screen offers to try again. */
export const COMUNIDAD_FAILED_SENTENCE = 'No se pudo cargar el diseño de tu comunidad. Inténtalo de nuevo.';
export const COLEGIO_FAILED_SENTENCE = 'No se pudo cargar el diseño del colegio. Inténtalo de nuevo.';
export const INFORME_FAILED_SENTENCE = 'No se pudo cargar el informe. Inténtalo de nuevo.';
export const COMUNIDADES_FAILED_SENTENCE = 'No se pudo cargar la lista de comunidades. Inténtalo de nuevo.';

/** 400 with a sentence. */
export function sendTablerosBadRequest(res: NextApiResponse, sentence: string): void {
  res.status(400).json({ error: sentence });
}

/** 500 with a sentence. */
export function sendTablerosFailed(res: NextApiResponse, sentence: string): void {
  res.status(500).json({ error: sentence });
}
