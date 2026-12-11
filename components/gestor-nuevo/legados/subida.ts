/**
 * «Legados» (Diseño 2027, release 2): the browser's side of an informe upload in pieces, step by step as the
 * routes of `pages/api/diseno/informes/subida/` ask (the host refuses a request body above 4.5 MB):
 *   1. POST /api/diseno/informes/subida `{ schoolId, size }` → `{ uploadId, pieceMaxBytes, maxPieces }`;
 *   2. PUT  /api/diseno/informes/subida/<uploadId>/<n>?schoolId=… for n = 0, 1, 2… in order, each body the raw
 *      bytes of one piece (a Blob, `application/octet-stream`); a failed piece is sent once more, then the upload
 *      stops and the person is told;
 *   3. POST /api/diseno/informes/subida/<uploadId>/terminar?schoolId=… (no body) → `{ uploadId }`.
 * Nothing is loaded here: the informe exists only once POST /api/diseno/informes answers. The browser checks the
 * size and the type only as a courtesy; the server reads the bytes and decides.
 */

export const SUBIDA_API = '/api/diseno/informes/subida';
/** The largest piece the routes accept: 4 MB. */
export const PIEZA_MAXIMA = 4_194_304;
/** The largest file: 20 MB. */
export const ARCHIVO_MAXIMO = 20_971_520;

/** Told when a step fails without a sentence of its own (no answer, a 404, a 500). */
export const FALLA_SUBIDA = 'No se pudo subir el archivo. No se cargó nada; puede intentarlo de nuevo.';
/** Told when one piece failed twice. */
export const FALLA_PIEZA =
  'No se pudo subir el archivo: una parte falló dos veces. No se cargó nada; puede intentarlo de nuevo.';

export type SubidaResultado =
  | { kind: 'ok'; uploadId: string }
  | { kind: 'cancelled' }
  | { kind: 'failed'; message: string; code: string | null };

export interface SubidaOpciones {
  signal?: AbortSignal;
  /** Called with the pieces answered so far and the number of pieces, first with 0. */
  onProgress?: (hechas: number, total: number) => void;
}

type Respuesta = { status: number; body: Record<string, unknown> | null } | 'cancelled' | null;

async function enviar(url: string, init: RequestInit, signal?: AbortSignal): Promise<Respuesta> {
  if (signal?.aborted) return 'cancelled';
  try {
    const response = await fetch(url, { ...init, credentials: 'same-origin', signal });
    let body: Record<string, unknown> | null = null;
    try {
      const parsed = (await response.json()) as unknown;
      body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } catch {
    return signal?.aborted ? 'cancelled' : null;
  }
}

/** A refusal the person can act on carries a sentence and a code; anything else gets `fallback`. */
function fallo(answer: Respuesta, fallback: string): SubidaResultado {
  if (answer && answer !== 'cancelled' && answer.body) {
    const { error, code } = answer.body;
    if (typeof error === 'string' && error !== '' && typeof code === 'string' && code !== '') {
      return { kind: 'failed', message: error, code };
    }
  }
  return { kind: 'failed', message: fallback, code: null };
}

/** Sends `file` in pieces for `schoolId`; resolves with the registered upload's id, a cancel or a failure. */
export async function subirEnPartes(file: Blob, schoolId: number, opciones: SubidaOpciones = {}): Promise<SubidaResultado> {
  const { signal, onProgress } = opciones;
  const size = file.size;

  const inicio = await enviar(
    SUBIDA_API,
    { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ schoolId, size }) },
    signal
  );
  if (inicio === 'cancelled') return { kind: 'cancelled' };
  if (!inicio || inicio.status !== 200 || !inicio.body) return fallo(inicio, FALLA_SUBIDA);
  const uploadId = inicio.body.uploadId;
  if (typeof uploadId !== 'string' || uploadId === '') return { kind: 'failed', message: FALLA_SUBIDA, code: null };
  const anunciada = inicio.body.pieceMaxBytes;
  const pieza =
    typeof anunciada === 'number' && Number.isInteger(anunciada) && anunciada > 0 ? Math.min(anunciada, PIEZA_MAXIMA) : PIEZA_MAXIMA;
  const total = Math.max(1, Math.ceil(size / pieza));
  const maxPieces = inicio.body.maxPieces;
  if (typeof maxPieces === 'number' && total > maxPieces) {
    return { kind: 'failed', message: 'El archivo no puede pesar más de 20 MB.', code: 'too_large' };
  }

  const base = `${SUBIDA_API}/${encodeURIComponent(uploadId)}`;
  const escuela = `schoolId=${encodeURIComponent(String(schoolId))}`;
  onProgress?.(0, total);
  for (let n = 0; n < total; n += 1) {
    const parte = file.slice(n * pieza, Math.min(size, (n + 1) * pieza));
    let ultima: Respuesta = null;
    for (let intento = 0; intento < 2; intento += 1) {
      ultima = await enviar(
        `${base}/${n}?${escuela}`,
        { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/json' }, body: parte },
        signal
      );
      if (ultima === 'cancelled') return { kind: 'cancelled' };
      if (ultima && ultima.status === 200) break;
    }
    if (!ultima || ultima === 'cancelled' || ultima.status !== 200) return fallo(ultima, FALLA_PIEZA);
    onProgress?.(n + 1, total);
  }

  const fin = await enviar(`${base}/terminar?${escuela}`, { method: 'POST', headers: { Accept: 'application/json' } }, signal);
  if (fin === 'cancelled') return { kind: 'cancelled' };
  if (!fin || fin.status !== 200 || !fin.body || typeof fin.body.uploadId !== 'string') return fallo(fin, FALLA_SUBIDA);
  return { kind: 'ok', uploadId: fin.body.uploadId };
}
