/**
 * The server pieces Correos' API routes use. Server only.
 *
 *   - `createServiceRoleClient`: the service-role database client (`db.ts`).
 *   - `authorizeCronRequest`, `isAllowedCronMethod`: the per-minute timer's guard. The timer must send
 *     `Authorization: Bearer <CRON_SECRET>`; the whole header is compared in constant time (both sides hashed first,
 *     so neither the content nor the length of the secret can be learnt by timing). With `CRON_SECRET` unset
 *     every call is refused. GET or POST only.
 *   - `parseSingleUpload`: one multipart file read with a size cap (the campaign picture upload), its temporary
 *     files always removed. At most one file, six fields of at most 4096 bytes together, no empty file; the
 *     route itself checks the picture's real type.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import type { NextApiRequest } from 'next';
import formidable from 'formidable';

export { createServiceRoleClient } from './db';

export type CronAuthResult = { ok: true; scheme: 'bearer' } | { ok: false };

function singleHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

function sameText(a: string, b: string): boolean {
  const left = createHash('sha256').update(a, 'utf8').digest();
  const right = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(left, right);
}

export function authorizeCronRequest(req: Pick<NextApiRequest, 'headers'>, env: NodeJS.ProcessEnv = process.env): CronAuthResult {
  const secret = env.CRON_SECRET;
  const authorization = singleHeader(req.headers.authorization);
  if (secret && authorization && sameText(authorization, `Bearer ${secret}`)) return { ok: true, scheme: 'bearer' };
  return { ok: false };
}

export function isAllowedCronMethod(method: string | undefined): boolean {
  return method === 'GET' || method === 'POST';
}

export type ParsedUpload =
  | { ok: true; buffer: Buffer; originalName: string; fields: Record<string, string> }
  | { ok: false; reason: 'too_large' | 'no_file' | 'malformed' };

/** Reads the one file of a multipart request (field `file`), at most `maxBytes`. Temporary files are always removed. */
export async function parseSingleUpload(req: NextApiRequest, maxBytes: number): Promise<ParsedUpload> {
  const form = formidable({ maxFileSize: maxBytes, maxFiles: 1, maxFields: 6, maxFieldsSize: 4096, allowEmptyFiles: false });
  let parsed: { fields: formidable.Fields; files: formidable.Files };
  try {
    parsed = await new Promise((resolve, reject) => {
      form.parse(req, (err, fields, files) => (err ? reject(err) : resolve({ fields, files })));
    });
  } catch (error) {
    const { code, httpCode } = (error ?? {}) as { code?: unknown; httpCode?: unknown };
    // formidable v2: 1009 = biggerThanMaxFileSize.
    if (httpCode === 413 || code === 1009) return { ok: false, reason: 'too_large' };
    return { ok: false, reason: 'malformed' };
  }

  const entry = parsed.files.file;
  const file = Array.isArray(entry) ? entry[0] : entry;
  const paths = Object.values(parsed.files)
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map((f) => f?.filepath)
    .filter((p): p is string => typeof p === 'string');
  try {
    if (!file || !file.filepath || file.size <= 0) return { ok: false, reason: 'no_file' };
    if (file.size > maxBytes) return { ok: false, reason: 'too_large' };
    const buffer = await fs.readFile(file.filepath);
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.fields)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === 'string') fields[key] = first;
    }
    return { ok: true, buffer, originalName: file.originalFilename ?? '', fields };
  } finally {
    await Promise.all(paths.map((p) => fs.unlink(p).catch(() => undefined)));
  }
}
