/**
 * «Diseño 2027», the informes (release 2): reading an informe's file and its text (rule 6; S27, S11a, S28).
 *
 * `GET /api/diseno/informes/<version id>/archivo`, on EVERY request and so on every part of a file:
 *   1. the verified person and their own session;
 *   2. `diseno_can_read_informe_version` with that session, before anything else is read;
 *   3. only then the stored object's name, through the service-only `diseno_informe_object`;
 *   4. the bytes from storage with the service key, the request's `Range` forwarded, the answer streamed through
 *      (200 or 206, with `Content-Range`, `Accept-Ranges` and `Content-Length` as storage gave them). The file is
 *      never downloaded whole to cut a part out of it.
 * Not readable, withdrawn, an earlier version for a non-admin, school off, role lost, unknown or malformed id,
 * another method, nobody signed in: all the SAME 404 with the same headers and body, never 403.
 *
 * No answer, header or log line carries a storage address or an object name.
 *
 * `GET /api/diseno/informes/<version id>/texto`: the text taken from the PDF, for admins only
 * (`diseno_informe_version_text` decides; NULL for anyone else is the same 404).
 *
 * Server only.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendDisenoNotFound } from '../switch';
import { isUuid, queryValue, readInformeCaller } from './caller';
import { sendGeneralError } from './errors';

/** Headers every answer of the two routes carries, a refusal included, so a refusal tells nothing apart. */
export function setReadingHeaders(res: NextApiResponse): void {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

/** The fixed name a downloaded informe gets. */
export const DOWNLOAD_FILE_NAME = 'informe.pdf';

const OBJECT_NAME_FORM = /^[1-9][0-9]{0,9}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;
/** One byte range, the only form forwarded: `bytes=a-b`, `bytes=a-` or `bytes=-n`. */
const SINGLE_RANGE = /^bytes=(?:[0-9]{1,15}-[0-9]{0,15}|-[0-9]{1,15})$/;
/** How long storage may take to begin answering. */
const STORAGE_HEADERS_BUDGET_MS = 20_000;

/** The `Range` header to forward, or null (none, several ranges, or not a byte range: the whole file is sent). */
export function forwardableRange(raw: string | string[] | undefined): string | null {
  const value = queryValue(raw);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SINGLE_RANGE.test(trimmed) ? trimmed : null;
}

/** True when the address asks for the download («Descargar»): `?descargar=1`. */
export function wantsDownload(req: NextApiRequest): boolean {
  return queryValue(req.query.descargar) === '1';
}

async function canReadVersion(sessionClient: SupabaseClient, versionId: string): Promise<boolean> {
  try {
    const { data, error } = await sessionClient.rpc('diseno_can_read_informe_version', { p_version_id: versionId });
    return !error && data === true;
  } catch {
    return false;
  }
}

type ObjectLookup = { kind: 'found'; name: string } | { kind: 'none' } | { kind: 'error' };

async function lookUpObject(serviceClient: SupabaseClient, versionId: string): Promise<ObjectLookup> {
  try {
    const { data, error } = await serviceClient.rpc('diseno_informe_object', { p_version_id: versionId });
    if (error) return { kind: 'error' };
    if (data === null || data === undefined) return { kind: 'none' };
    const name = (data as { object_name?: unknown }).object_name;
    return typeof name === 'string' && OBJECT_NAME_FORM.test(name) ? { kind: 'found', name } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

function storageObjectUrl(objectName: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  const path = objectName.split('/').map(encodeURIComponent).join('/');
  return `${base.replace(/\/+$/, '')}/storage/v1/object/diseno-informes/${path}`;
}

function waitForDrainOrClose(res: NextApiResponse): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      res.removeListener?.('drain', done);
      res.removeListener?.('close', done);
      resolve();
    };
    res.once?.('drain', done);
    res.once?.('close', done);
  });
}

/** Streams a web body into the answer, chunk by chunk, keeping to the answer's pace. */
async function streamThrough(body: ReadableStream<Uint8Array>, res: NextApiResponse): Promise<void> {
  const reader = body.getReader();
  let closed = false;
  const onClose = () => {
    closed = true;
    reader.cancel().catch(() => undefined);
  };
  res.once?.('close', onClose);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || closed) break;
      if (!value || value.byteLength === 0) continue;
      const accepted = res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      if (accepted === false) await waitForDrainOrClose(res);
    }
    if (!closed) res.end();
  } catch {
    reader.cancel().catch(() => undefined);
    if (typeof (res as { destroy?: () => void }).destroy === 'function') (res as { destroy: () => void }).destroy();
    else res.end();
  } finally {
    res.removeListener?.('close', onClose);
  }
}

/**
 * The PDF of one version, for a person who may read it now. `getServiceClient` is called only after the person's
 * own session said yes.
 */
export async function serveInformeFile(
  req: NextApiRequest,
  res: NextApiResponse,
  getServiceClient: () => SupabaseClient
): Promise<void> {
  setReadingHeaders(res);
  if (req.method !== 'GET') return sendDisenoNotFound(res);

  const versionId = queryValue(req.query.id);
  if (!isUuid(versionId)) return sendDisenoNotFound(res);
  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  if (!(await canReadVersion(caller.sessionClient, versionId.toLowerCase()))) return sendDisenoNotFound(res);

  let serviceClient: SupabaseClient;
  try {
    serviceClient = getServiceClient();
  } catch {
    return sendGeneralError(res);
  }
  const object = await lookUpObject(serviceClient, versionId.toLowerCase());
  if (object.kind === 'none') return sendDisenoNotFound(res);
  if (object.kind === 'error') return sendGeneralError(res);

  const url = storageObjectUrl(object.name);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return sendGeneralError(res);

  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, apikey: key, 'Accept-Encoding': 'identity' };
  const range = forwardableRange(req.headers.range);
  if (range) headers.Range = range;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STORAGE_HEADERS_BUDGET_MS);
  let upstream: Response;
  try {
    upstream = await fetch(url, { method: 'GET', headers, signal: controller.signal, cache: 'no-store' });
  } catch {
    clearTimeout(timer);
    return sendGeneralError(res);
  }
  clearTimeout(timer);

  if (upstream.status === 416) {
    upstream.body?.cancel().catch(() => undefined);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange && /^bytes \*\/[0-9]{1,15}$/.test(contentRange)) res.setHeader('Content-Range', contentRange);
    res.status(416).end();
    return;
  }
  if ((upstream.status !== 200 && upstream.status !== 206) || !upstream.body) {
    upstream.body?.cancel().catch(() => undefined);
    console.error('[diseno-informes] file read failed', { status: upstream.status });
    return sendGeneralError(res);
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    wantsDownload(req) ? `attachment; filename="${DOWNLOAD_FILE_NAME}"` : 'inline'
  );
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader('Accept-Ranges', 'bytes');
  const contentRange = upstream.headers.get('content-range');
  if (upstream.status === 206 && contentRange && /^bytes [0-9]{1,15}-[0-9]{1,15}\/[0-9]{1,15}$/.test(contentRange)) {
    res.setHeader('Content-Range', contentRange);
  }
  const contentLength = upstream.headers.get('content-length');
  if (contentLength && /^[0-9]{1,15}$/.test(contentLength)) res.setHeader('Content-Length', contentLength);
  res.status(upstream.status);
  await streamThrough(upstream.body, res);
}

/** The extracted text of one version, for an admin; the same 404 for anyone else. */
export async function serveInformeText(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  setReadingHeaders(res);
  if (req.method !== 'GET') return sendDisenoNotFound(res);

  const versionId = queryValue(req.query.id);
  if (!isUuid(versionId)) return sendDisenoNotFound(res);
  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);

  let text: unknown;
  try {
    const { data, error } = await caller.sessionClient.rpc('diseno_informe_version_text', {
      p_version_id: versionId.toLowerCase(),
    });
    if (error) return sendDisenoNotFound(res);
    text = data;
  } catch {
    return sendDisenoNotFound(res);
  }
  if (typeof text !== 'string') return sendDisenoNotFound(res);

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.status(200).send(text);
}
