/**
 * «Diseño 2027», the informes (release 2): how a refusal becomes an answer.
 *
 * Two sources of refusals:
 *   - the server's own checks of an upload (size, pieces, the bytes of a PDF), with the codes of UPLOAD_SENTENCES;
 *   - the database acts (migration 20261212100000_diseno_informes.sql), which raise a short message under one of
 *     three codes: `P0002 not_found` (the same answer as an address that does not exist), `22023` (the request is
 *     not valid, 400) and `55000` (the state does not allow it, 409).
 * Each known message gets its own Spanish sentence and is sent back as `code`; anything else is a 500 with one
 * general sentence. The database's own text never reaches the browser.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import { sendDisenoNotFound } from '../switch';

export const GENERAL_SENTENCE = 'No se pudo completar la acción. Intente nuevamente.';

/** The server's own refusals of an upload: code → [status, sentence]. */
export const UPLOAD_SENTENCES: Readonly<Record<string, readonly [number, string]>> = {
  bad_request: [400, 'La solicitud no es válida.'],
  bad_size: [400, 'El archivo debe pesar como máximo 20 MB y no puede estar vacío.'],
  bad_piece: [400, 'El número de la parte del archivo no es válido.'],
  empty_piece: [400, 'Una parte del archivo llegó vacía. Súbalo de nuevo.'],
  piece_too_large: [413, 'Cada parte del archivo puede pesar como máximo 4 MB.'],
  incomplete_upload: [400, 'El archivo llegó incompleto. Súbalo de nuevo.'],
  size_mismatch: [400, 'El archivo no llegó con el tamaño anunciado. Súbalo de nuevo.'],
  too_large: [400, 'El archivo no puede pesar más de 20 MB.'],
  not_pdf: [415, 'El archivo no es un PDF. Solo se pueden cargar informes en PDF.'],
  load_uncertain: [503, 'No se pudo confirmar si el informe quedó cargado. Revise la lista e intente nuevamente.'],
};

/** 22023 from the informe acts: the request is not valid (400). */
export const INVALID_SENTENCES: Readonly<Record<string, string>> = {
  bad_subject: 'Indique un curso o una vía de 2026.',
  bad_year: 'Solo se pueden cargar informes de 2026.',
  unknown_subject: 'Ese curso o esa vía no admite un informe en este colegio.',
  bad_title: 'El título debe tener entre 1 y 200 caracteres.',
  bad_written_on: 'La fecha de redacción debe estar entre el 1 de enero de 2000 y hoy.',
  bad_vias: 'Marque «Todo el curso» o una o más vías del curso, no ambas cosas.',
  bad_authors: 'Indique entre 1 y 20 autores, sin repetir nombres, de hasta 200 caracteres cada uno.',
  bad_sources: 'Los registros propuestos cambiaron. Cargue la propuesta de nuevo y confirme las fuentes otra vez.',
  bad_persons: 'La lista de personas cambió o no es válida. Cargue la propuesta de nuevo.',
  bad_reason: 'El motivo debe tener entre 1 y 500 caracteres.',
  reason_required: 'Para quitar o agregar a una persona, escriba el motivo.',
  cannot_remove_current: 'No se puede quitar a la persona que hoy está a cargo.',
  person_not_eligible: 'Esa persona no tiene en el colegio un rol activo que le permita figurar en el informe.',
};

/** 55000 from the informe acts: the state does not allow it (409). */
export const STATE_SENTENCES: Readonly<Record<string, string>> = {
  upload_used: 'Ese archivo ya se usó para cargar un informe. Súbalo de nuevo.',
  upload_expired: 'Ese archivo ya no está disponible: pasaron más de 24 horas desde que se subió. Súbalo de nuevo.',
  nothing_current: 'Este informe no tiene una versión vigente que retirar.',
};

export interface MappedError {
  status: number;
  body: { error: string; code?: string };
}

function own(table: Readonly<Record<string, string>>, key: string): string | null {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
}

/** One of the server's own upload refusals, by its code. */
export function sendUploadRefusal(res: NextApiResponse, code: keyof typeof UPLOAD_SENTENCES): void {
  const [status, sentence] = UPLOAD_SENTENCES[code];
  res.status(status).json({ error: sentence, code });
}

/** The general 500 answer, with no detail. */
export function sendGeneralError(res: NextApiResponse): void {
  res.status(500).json({ error: GENERAL_SENTENCE });
}

/**
 * The answer for a refusal of an informe act. `null` means "not found": the caller sends the one not-found answer
 * of the component.
 */
export function mapInformeError(error: unknown): MappedError | null {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const key = typeof message === 'string' ? message.trim() : '';
  if (code === 'P0002') return null;
  if (code === '22023') {
    const sentence = own(INVALID_SENTENCES, key);
    return sentence ? { status: 400, body: { error: sentence, code: key } } : { status: 400, body: { error: GENERAL_SENTENCE } };
  }
  if (code === '55000') {
    const sentence = own(STATE_SENTENCES, key);
    return sentence ? { status: 409, body: { error: sentence, code: key } } : { status: 409, body: { error: GENERAL_SENTENCE } };
  }
  return { status: 500, body: { error: GENERAL_SENTENCE } };
}

export function sendInformeError(res: NextApiResponse, error: unknown): void {
  const mapped = mapInformeError(error);
  if (!mapped) return sendDisenoNotFound(res);
  res.status(mapped.status).json(mapped.body);
}

/**
 * True for an error that carries a code: the database (or its API) answered and refused, so nothing was written.
 * An error without a code (no answer, a lost connection, a gateway's timeout) leaves the outcome unknown.
 */
export function isAnsweredRefusal(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code.trim().length > 0;
}
