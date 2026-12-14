/**
 * «Diseño 2027», release 4 («closing»): a reconocimiento on a closed promesa or on one of its closed hitos (PRD 8.4;
 * R4 contract, sections 4 and 5, `diseno_reconocimiento_add`).
 *
 * `parseReconocimientoBody` reads the route's body `{ texto, hitoKey }`: `texto` 1 to 280 characters after trimming
 * (counted as the database counts, by code point), `hitoKey` null or absent for the promesa itself, else a uuid; any
 * other key is refused. `addReconocimiento` calls `diseno_reconocimiento_add(p_promesa_id, p_hito_key, p_texto)` with
 * the CALLER's own session: the database decides who may recognise and whether the promesa or hito is closed. A
 * refusal is mapped as the promesa acts map theirs (`lib/diseno/promesas/errors.ts`: P0002 → 404, 22023 → 400, 55000
 * → 409 with `{ error, code }`), with this act's own sentences where they read better.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { PROMESA_GENERAL_SENTENCE, mapPromesaError, type MappedPromesaError } from '../promesas/errors';
import { isCleanString } from '../shared/nul';

export const RECONOCIMIENTO_MAX_CHARS = 280;

/** A body that does not have the form the route reads (400). */
export const RECONOCIMIENTO_BODY_SENTENCE =
  'No se pudo leer tu reconocimiento. Vuelve a cargar la página e inténtalo de nuevo.';

/** This act's own sentences for the codes it shares with the other acts. */
export const RECONOCIMIENTO_SENTENCES: Readonly<Record<string, string>> = {
  texto_required: 'Escribe unas palabras de reconocimiento antes de enviarlo.',
  text_too_long: `Un reconocimiento puede tener hasta ${RECONOCIMIENTO_MAX_CHARS} caracteres. Acórtalo e inténtalo de nuevo.`,
  unknown_hito: 'Ese hito ya no está. Vuelve a cargar la página e inténtalo de nuevo.',
  not_closed: 'Esto se puede reconocer cuando esté cerrado.',
};

const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BODY_KEYS: readonly string[] = ['texto', 'hitoKey'];

export interface ReconocimientoRequest {
  /** Trimmed, 1 to 280 characters. */
  texto: string;
  /** null: the promesa itself. Lower case. */
  hitoKey: string | null;
}

export type ParsedReconocimiento =
  | { ok: true; value: ReconocimientoRequest }
  | { ok: false; code?: 'texto_required' | 'text_too_long' };

export function parseReconocimientoBody(body: unknown): ParsedReconocimiento {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false };
  const row = body as Record<string, unknown>;
  if (Object.keys(row).some((k) => !BODY_KEYS.includes(k))) return { ok: false };
  const rawHito = row.hitoKey;
  let hitoKey: string | null;
  if (rawHito === undefined || rawHito === null) hitoKey = null;
  else if (typeof rawHito === 'string' && UUID_FORM.test(rawHito)) hitoKey = rawHito.toLowerCase();
  else return { ok: false };
  if (!isCleanString(row.texto)) return { ok: false };
  const texto = row.texto.trim();
  if (texto === '') return { ok: false, code: 'texto_required' };
  if ([...texto].length > RECONOCIMIENTO_MAX_CHARS) return { ok: false, code: 'text_too_long' };
  return { ok: true, value: { texto, hitoKey } };
}

/** The 400 answer of a body that was refused before the database. */
export function badBodyAnswer(code?: 'texto_required' | 'text_too_long'): MappedPromesaError {
  return code
    ? { status: 400, body: { error: RECONOCIMIENTO_SENTENCES[code], code } }
    : { status: 400, body: { error: RECONOCIMIENTO_BODY_SENTENCE } };
}

/** A refusal of `diseno_reconocimiento_add` as the answer the route sends. Never carries the database's text. */
export function mapReconocimientoError(error: unknown): MappedPromesaError {
  const mapped = mapPromesaError(error);
  const code = mapped.body.code;
  if (code && (mapped.status === 400 || mapped.status === 409)) {
    const own = Object.prototype.hasOwnProperty.call(RECONOCIMIENTO_SENTENCES, code) ? RECONOCIMIENTO_SENTENCES[code] : null;
    if (own) return { status: mapped.status, body: { error: own, code } };
  }
  return mapped;
}

export type AddResult = { kind: 'ok'; reconocimientoId: string } | { kind: 'refused'; answer: MappedPromesaError };

export async function addReconocimiento(
  session: SupabaseClient,
  promesaId: string,
  request: ReconocimientoRequest
): Promise<AddResult> {
  try {
    const { data, error } = await session.rpc('diseno_reconocimiento_add', {
      p_promesa_id: promesaId,
      p_hito_key: request.hitoKey,
      p_texto: request.texto,
    });
    if (error) return { kind: 'refused', answer: mapReconocimientoError(error) };
    if (typeof data !== 'string' || !UUID_FORM.test(data)) {
      // Written, perhaps, but not of the function's form: the screen reads again.
      return { kind: 'refused', answer: { status: 500, body: { error: PROMESA_GENERAL_SENTENCE } } };
    }
    return { kind: 'ok', reconocimientoId: data.toLowerCase() };
  } catch {
    return { kind: 'refused', answer: { status: 500, body: { error: PROMESA_GENERAL_SENTENCE } } };
  }
}
