/**
 * «Diseño 2027», the informes (release 2): an informe PDF enters the platform in pieces.
 *
 * The host refuses any request body above 4.5 MB before code runs, so the browser sends the PDF (at most 20 MB)
 * in pieces of at most 4 MB to the signed-in routes, and the server joins them:
 *   1. begin  (`POST /api/diseno/informes/subida`): the person names the school and the total size; the server
 *      makes the upload id (a random uuid) and stores a small start record beside the pieces;
 *   2. pieces (`PUT /api/diseno/informes/subida/<id>/<n>`, n from 0 to 5): each one stored as it came;
 *   3. finish (`POST /api/diseno/informes/subida/<id>/terminar`): the server reads back the pieces of THIS person's
 *      own folder, joins them in order, checks the total against the size announced at the beginning, checks by
 *      the bytes that it is a PDF, takes the sha256 and the text, stores the whole file under the name the
 *      database expects (`<school_id>/<upload_id>.pdf`), registers it with `diseno_informe_upload_register`, and
 *      removes the pieces.
 * Pieces live under `partes/<person id>/<school id>/<upload id>/`, the person's id taken from the session: an
 * upload id of another person points at an empty folder and is not found. An upload in pieces lives
 * `UPLOAD_PIECES_LIFE_MS` from its start record's `at`; past it (or with no valid `at`) it is not found either.
 * Nothing here ever answers a storage
 * address or an object name: the routes answer the upload id only.
 *
 * Then `POST /api/diseno/informes` loads the informe from the registered upload with the person's own session
 * (`diseno_informe_load`).
 *
 * Every database call names its target as a literal. Server only.
 */
import { createHash, randomUUID } from 'crypto';
import type { IncomingMessage } from 'http';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fromBuffer } from 'file-type';
import pdfParse from 'pdf-parse';
import { parseSchoolId } from '../switch';
import { isUuid } from './caller';
import { isCleanString } from '../shared/nul';
import { isAnsweredRefusal, type MappedError, mapInformeError, UPLOAD_SENTENCES } from './errors';
import {
  FILE_MAX_BYTES,
  isStartAlive,
  PIECE_MAX_BYTES,
  PIECE_MAX_NUMBER,
  START_RECORD,
  piecesFolder,
  wholeObjectName,
} from './limits';

export { FILE_MAX_BYTES, PIECE_MAX_BYTES, PIECE_MAX_NUMBER, piecesFolder, wholeObjectName } from './limits';

/** How long the text extraction may take before the file is accepted with empty text. */
const TEXT_BUDGET_MS = 20_000;
/** Every stored object of this bucket must carry this type (the bucket allows nothing else). */
const PDF_TYPE = 'application/pdf';

/** A piece number from an address: an integer from 0 to 5, else null. */
export function parsePieceNumber(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[0-9]$/.test(raw)) return null;
  const n = Number(raw);
  return n <= PIECE_MAX_NUMBER ? n : null;
}

/** A total size announced at the beginning: a whole number from 1 to 20 MB, else null. */
export function parseAnnouncedSize(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1 && raw <= FILE_MAX_BYTES ? raw : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Begin
// ---------------------------------------------------------------------------------------------------------------

/**
 * Begins an upload: a new upload id and the start record (the announced size) in the person's own folder.
 * Returns the upload id, or null when storage refused.
 */
export async function beginUpload(
  serviceClient: SupabaseClient,
  args: { userId: string; schoolId: number; size: number }
): Promise<string | null> {
  const uploadId = randomUUID();
  const record = Buffer.from(JSON.stringify({ size: args.size, at: new Date().toISOString() }), 'utf8');
  try {
    const { error } = await serviceClient.storage
      .from('diseno-informes')
      .upload(`${piecesFolder(args.userId, args.schoolId, uploadId)}/${START_RECORD}`, record, {
        contentType: PDF_TYPE,
        upsert: false,
      });
    return error ? null : uploadId;
  } catch {
    return null;
  }
}

/**
 * The size announced at the beginning of an upload in this folder, or null when there is no such upload. An
 * upload whose start record has no valid `at`, or whose life (`UPLOAD_PIECES_LIFE_MS` from `at`) has passed at
 * `now`, is no such upload either.
 */
export async function readAnnouncedSize(
  serviceClient: SupabaseClient,
  folder: string,
  now: number = Date.now()
): Promise<number | null> {
  try {
    const { data, error } = await serviceClient.storage.from('diseno-informes').download(`${folder}/${START_RECORD}`);
    if (error || !data) return null;
    const text = Buffer.from(await data.arrayBuffer()).toString('utf8');
    if (text.length > 200) return null;
    const parsed = JSON.parse(text) as { size?: unknown; at?: unknown };
    if (!parsed || typeof parsed !== 'object' || !isStartAlive(parsed.at, now)) return null;
    return parseAnnouncedSize(parsed.size);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// One piece
// ---------------------------------------------------------------------------------------------------------------

export type BodyRead = { ok: true; body: Buffer } | { ok: false; reason: 'too_large' | 'aborted' };

/**
 * Reads a raw request body, stopping as soon as it passes `limit` bytes: nothing beyond the limit is kept.
 * A declared `Content-Length` above the limit is refused before anything is read.
 */
export function readBodyWithLimit(req: IncomingMessage, limit: number): Promise<BodyRead> {
  const declared = Number(req.headers?.['content-length']);
  if (Number.isFinite(declared) && declared > limit) return Promise.resolve({ ok: false, reason: 'too_large' });

  return new Promise<BodyRead>((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const finish = (result: BodyRead) => {
      if (settled) return;
      settled = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onError);
      if (result.ok === false) chunks.length = 0;
      resolve(result);
    };
    const onData = (chunk: Buffer | string) => {
      const piece = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      total += piece.length;
      if (total > limit) {
        req.pause();
        finish({ ok: false, reason: 'too_large' });
        return;
      }
      chunks.push(piece);
    };
    const onEnd = () => finish({ ok: true, body: Buffer.concat(chunks, total) });
    const onError = () => finish({ ok: false, reason: 'aborted' });
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onError);
  });
}

/** Stores one piece (replacing a piece of the same number sent again). True when storage accepted it. */
export async function storePiece(
  serviceClient: SupabaseClient,
  folder: string,
  pieceNumber: number,
  body: Buffer
): Promise<boolean> {
  try {
    const { error } = await serviceClient.storage
      .from('diseno-informes')
      .upload(`${folder}/${pieceNumber}`, body, { contentType: PDF_TYPE, upsert: true });
    return !error;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Finish
// ---------------------------------------------------------------------------------------------------------------

/** True only when the bytes are a PDF: they start with `%PDF-` and the content sniffer says PDF too. */
export async function isPdfByBytes(bytes: Buffer): Promise<boolean> {
  if (bytes.length < 5 || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return false;
  try {
    const detected = await fromBuffer(bytes);
    return detected?.mime === 'application/pdf';
  } catch {
    return false;
  }
}

/**
 * The text and the page count of a PDF. A PDF whose text cannot be taken (or not within the budget) is still
 * accepted, with empty text and no page count. NUL characters are dropped (the database's text cannot hold them).
 */
export async function extractPdfText(bytes: Buffer): Promise<{ text: string; pages: number | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TEXT_BUDGET_MS);
    });
    const parsed = (await Promise.race([pdfParse(bytes), timeout])) as { text?: unknown; numpages?: unknown } | null;
    if (!parsed) return { text: '', pages: null };
    const text = typeof parsed.text === 'string' ? parsed.text.replace(/\u0000/g, '') : '';
    const pages = typeof parsed.numpages === 'number' && Number.isSafeInteger(parsed.numpages) && parsed.numpages >= 0
      ? parsed.numpages
      : null;
    return { text, pages };
  } catch {
    return { text: '', pages: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Removes the given names of one piece folder; best effort (the hourly job removes what stays after 24 hours). */
async function removeQuietly(serviceClient: SupabaseClient, names: string[]): Promise<void> {
  if (names.length === 0) return;
  try {
    await serviceClient.storage.from('diseno-informes').remove(names);
  } catch {
    // The hourly job removes pieces older than 24 hours.
  }
}

/** Every name this folder can hold: the start record and the six pieces. */
function allFolderNames(folder: string): string[] {
  const names = [`${folder}/${START_RECORD}`];
  for (let n = 0; n <= PIECE_MAX_NUMBER; n += 1) names.push(`${folder}/${n}`);
  return names;
}

export type FinishResult =
  | { kind: 'ok'; uploadId: string }
  | { kind: 'not_found' }
  | { kind: 'refused'; code: keyof typeof UPLOAD_SENTENCES }
  | { kind: 'error' };

/**
 * Finishes an upload: joins the pieces of the person's own folder, checks them, stores the whole file, registers
 * it, and removes the pieces. On any failure the pieces are removed too, and nothing registered stays behind:
 * the whole file is removed when the database answered the registration with a refusal (it then wrote nothing). After an
 * uncertain failure of the registration itself (no answer from the database), the whole file is kept, so that a
 * registration that did happen never loses its file; the hourly job removes it after 24 hours if it is never
 * loaded.
 */
export async function finishUpload(
  serviceClient: SupabaseClient,
  args: { userId: string; schoolId: number; uploadId: string }
): Promise<FinishResult> {
  const folder = piecesFolder(args.userId, args.schoolId, args.uploadId);
  const everything = allFolderNames(folder);

  // The folder: the start record and which pieces arrived.
  let present: Set<string>;
  try {
    const { data, error } = await serviceClient.storage.from('diseno-informes').list(folder, { limit: 100 });
    if (error || !Array.isArray(data)) return { kind: 'error' };
    present = new Set(data.map((entry: { name?: unknown }) => (typeof entry?.name === 'string' ? entry.name : '')));
  } catch {
    return { kind: 'error' };
  }
  if (!present.has(START_RECORD)) return { kind: 'not_found' };

  const announced = await readAnnouncedSize(serviceClient, folder);
  if (announced === null) {
    await removeQuietly(serviceClient, everything);
    return { kind: 'not_found' };
  }

  let count = 0;
  while (count <= PIECE_MAX_NUMBER && present.has(String(count))) count += 1;
  let gap = false;
  for (let n = count; n <= PIECE_MAX_NUMBER; n += 1) if (present.has(String(n))) gap = true;
  if (count === 0 || gap) {
    await removeQuietly(serviceClient, everything);
    return { kind: 'refused', code: 'incomplete_upload' };
  }

  // The pieces, in order, never more than the announced size.
  const parts: Buffer[] = [];
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    let piece: Buffer;
    try {
      const { data, error } = await serviceClient.storage.from('diseno-informes').download(`${folder}/${n}`);
      if (error || !data) {
        await removeQuietly(serviceClient, everything);
        return { kind: 'error' };
      }
      piece = Buffer.from(await data.arrayBuffer());
    } catch {
      await removeQuietly(serviceClient, everything);
      return { kind: 'error' };
    }
    total += piece.length;
    if (piece.length === 0 || piece.length > PIECE_MAX_BYTES || total > FILE_MAX_BYTES) {
      await removeQuietly(serviceClient, everything);
      return { kind: 'refused', code: total > FILE_MAX_BYTES ? 'too_large' : 'incomplete_upload' };
    }
    if (total > announced) {
      await removeQuietly(serviceClient, everything);
      return { kind: 'refused', code: 'size_mismatch' };
    }
    parts.push(piece);
  }
  if (total !== announced) {
    await removeQuietly(serviceClient, everything);
    return { kind: 'refused', code: 'size_mismatch' };
  }
  const whole = Buffer.concat(parts, total);
  parts.length = 0;

  // By the bytes, never by the name or the type the browser said.
  if (!(await isPdfByBytes(whole))) {
    await removeQuietly(serviceClient, everything);
    return { kind: 'refused', code: 'not_pdf' };
  }

  const sha256 = createHash('sha256').update(whole).digest('hex');
  const { text, pages } = await extractPdfText(whole);
  const objectName = wholeObjectName(args.schoolId, args.uploadId);

  // The whole file, never over an existing object.
  try {
    const { error } = await serviceClient.storage
      .from('diseno-informes')
      .upload(objectName, whole, { contentType: PDF_TYPE, upsert: false });
    if (error) {
      await removeQuietly(serviceClient, everything);
      return { kind: 'error' };
    }
  } catch {
    await removeQuietly(serviceClient, everything);
    return { kind: 'error' };
  }

  // The registration, for the person verified from the session.
  let registerError: unknown = null;
  let certain = true;
  try {
    const { error } = await serviceClient.rpc('diseno_informe_upload_register', {
      p_upload_id: args.uploadId,
      p_school_id: args.schoolId,
      p_uploader: args.userId,
      p_object_name: objectName,
      p_size: total,
      p_sha256: sha256,
      p_pages: pages,
      p_text: text,
    });
    if (error) {
      registerError = error;
      certain = isAnsweredRefusal(error);
    }
  } catch (error) {
    registerError = error ?? new Error('register');
    certain = false;
  }

  if (registerError) {
    if (certain) await removeQuietly(serviceClient, [objectName]);
    await removeQuietly(serviceClient, everything);
    const code = (registerError as { code?: unknown }).code;
    return code === 'P0002' ? { kind: 'not_found' } : { kind: 'error' };
  }

  await removeQuietly(serviceClient, everything);
  return { kind: 'ok', uploadId: args.uploadId };
}

// ---------------------------------------------------------------------------------------------------------------
// Loading the informe from a registered upload
// ---------------------------------------------------------------------------------------------------------------

export interface LoadArgs {
  schoolId: number;
  uploadId: string;
  subjectKind: 'course' | 'via';
  legacyCourseKey: string | null;
  area: string | null;
  year: number;
  title: string;
  coversWholeCourse: boolean;
  vias: string[] | null;
  authors: Array<{ name: string | null; person_id: string | null }>;
  writtenOn: string;
  sourceInstanceIds: string[];
  persons: Array<{ person_id: string; include: boolean; reason: string | null }>;
}

const AREA_FORM = /^[a-z][a-z0-9_]{0,39}$/;
const DATE_FORM = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** A vía or area name: lower-case letters, digits and underscores, at most 40 characters. */
export function isAreaName(value: unknown): value is string {
  return typeof value === 'string' && AREA_FORM.test(value);
}

export type ParsedLoad =
  | { ok: true; args: LoadArgs }
  | { ok: false; schoolId: number; code: string }
  | { ok: false; notFound: true };

/**
 * The body of a loading, checked for its shape before anything reaches the database. A school id or an upload id
 * that is not well formed is "not found"; any other malformed field gets the database's own code for it. A text
 * holding a NUL character (U+0000) is malformed as a value that is not a text is (`lib/diseno/shared/nul.ts`).
 */
export function parseLoadBody(raw: unknown): ParsedLoad {
  const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const schoolId = parseSchoolId(body.schoolId);
  const uploadId = body.uploadId;
  if (schoolId === null || !isUuid(uploadId)) return { ok: false, notFound: true };
  const bad = (code: string): ParsedLoad => ({ ok: false, schoolId, code });

  const kind = body.subjectKind;
  const courseKey = body.legacyCourseKey;
  const areaValue = body.area;
  let subjectKind: 'course' | 'via';
  let legacyCourseKey: string | null = null;
  let area: string | null = null;
  if (kind === 'course') {
    if (!isUuid(courseKey) || (areaValue !== undefined && areaValue !== null)) return bad('bad_subject');
    subjectKind = 'course';
    legacyCourseKey = courseKey.toLowerCase();
  } else if (kind === 'via') {
    if (!isAreaName(areaValue) || (courseKey !== undefined && courseKey !== null)) return bad('bad_subject');
    subjectKind = 'via';
    area = areaValue;
  } else {
    return bad('bad_subject');
  }

  const year = body.year;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 2000 || year > 2100) return bad('bad_year');
  const title = body.title;
  if (!isCleanString(title) || title.length > 1000) return bad('bad_title');
  const writtenOn = body.writtenOn;
  if (typeof writtenOn !== 'string' || !DATE_FORM.test(writtenOn)) return bad('bad_written_on');

  let coversWholeCourse = false;
  let vias: string[] | null = null;
  if (subjectKind === 'course') {
    const covers = body.coversWholeCourse;
    if (typeof covers !== 'boolean') return bad('bad_vias');
    coversWholeCourse = covers;
    const rawVias: unknown = body.vias;
    if (rawVias !== undefined && rawVias !== null) {
      if (!Array.isArray(rawVias) || rawVias.length > 20) return bad('bad_vias');
      const checked: string[] = [];
      for (const via of rawVias as unknown[]) {
        if (!isAreaName(via)) return bad('bad_vias');
        checked.push(via);
      }
      vias = checked;
    }
  }

  const rawAuthors: unknown = body.authors;
  if (!Array.isArray(rawAuthors) || rawAuthors.length < 1 || rawAuthors.length > 20) return bad('bad_authors');
  const authors: LoadArgs['authors'] = [];
  for (const entry of rawAuthors as unknown[]) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return bad('bad_authors');
    const { name, personId } = entry as { name?: unknown; personId?: unknown };
    if (name !== undefined && name !== null && (!isCleanString(name) || name.length > 1000)) return bad('bad_authors');
    if (personId !== undefined && personId !== null && !isUuid(personId)) return bad('bad_authors');
    authors.push({
      name: typeof name === 'string' ? name : null,
      person_id: isUuid(personId) ? personId.toLowerCase() : null,
    });
  }

  const rawSources: unknown = body.sourceInstanceIds ?? [];
  if (!Array.isArray(rawSources) || rawSources.length > 500) return bad('bad_sources');
  const sourceInstanceIds: string[] = [];
  for (const id of rawSources as unknown[]) {
    if (!isUuid(id)) return bad('bad_sources');
    sourceInstanceIds.push(id.toLowerCase());
  }

  const rawPersons: unknown = body.persons ?? [];
  if (!Array.isArray(rawPersons) || rawPersons.length > 200) return bad('bad_persons');
  const persons: LoadArgs['persons'] = [];
  for (const entry of rawPersons as unknown[]) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return bad('bad_persons');
    const { personId, include, reason } = entry as { personId?: unknown; include?: unknown; reason?: unknown };
    if (!isUuid(personId)) return bad('bad_persons');
    if (include !== undefined && typeof include !== 'boolean') return bad('bad_persons');
    if (reason !== undefined && reason !== null && (!isCleanString(reason) || reason.length > 2000)) return bad('bad_reason');
    persons.push({
      person_id: personId.toLowerCase(),
      include: include !== false,
      reason: typeof reason === 'string' ? reason : null,
    });
  }

  return {
    ok: true,
    args: {
      schoolId,
      uploadId: uploadId.toLowerCase(),
      subjectKind,
      legacyCourseKey,
      area,
      year,
      title,
      coversWholeCourse,
      vias,
      authors,
      writtenOn,
      sourceInstanceIds,
      persons,
    },
  };
}

export interface LoadAnswer {
  informeId: string | null;
  versionId: string;
  versionNo: number | null;
  subjectLabel: string | null;
  year: number | null;
}

export type LoadResult =
  | { kind: 'ok'; answer: LoadAnswer }
  | { kind: 'not_found' }
  | { kind: 'refused'; mapped: MappedError }
  | { kind: 'uncertain' };

/**
 * Calls `diseno_informe_load` with the PERSON'S session. A refusal of the database becomes its answer (a code it
 * does not list is a 500 without detail); a failure without a database answer is reconciled with
 * `diseno_informe_owned_by_upload` (service): the loading happened only when a version was made from the upload,
 * the person's own session may read it, AND that version's own `loaded_by`, read with the person's own session
 * under the row rules, is this person. Reading a version does not prove this person's loading made it (an upload
 * id of another person's loading must never be answered "loaded"). Anything else is "try again".
 */
export async function loadInforme(
  sessionClient: SupabaseClient,
  serviceClient: () => SupabaseClient,
  args: LoadArgs,
  callerId: string
): Promise<LoadResult> {
  let data: unknown;
  let error: unknown = null;
  try {
    const answer = await sessionClient.rpc('diseno_informe_load', {
      p_upload_id: args.uploadId,
      p_subject_kind: args.subjectKind,
      p_legacy_course_key: args.legacyCourseKey,
      p_course_year_id: null,
      p_area: args.area,
      p_year: args.year,
      p_title: args.title,
      p_covers_whole: args.coversWholeCourse,
      p_vias: args.vias,
      p_authors: args.authors,
      p_written_on: args.writtenOn,
      p_source_instance_ids: args.sourceInstanceIds,
      p_persons: args.persons,
    });
    data = answer.data;
    error = answer.error;
  } catch (thrown) {
    error = thrown ?? new Error('load');
  }

  if (!error) {
    const row = (data ?? {}) as Record<string, unknown>;
    if (!isUuid(row.version_id)) return { kind: 'uncertain' };
    return {
      kind: 'ok',
      answer: {
        informeId: isUuid(row.informe_id) ? row.informe_id : null,
        versionId: row.version_id,
        versionNo: typeof row.version_no === 'number' ? row.version_no : null,
        subjectLabel: typeof row.subject_label === 'string' ? row.subject_label : null,
        year: typeof row.year === 'number' ? row.year : null,
      },
    };
  }

  if (isAnsweredRefusal(error)) {
    const mapped = mapInformeError(error);
    return mapped ? { kind: 'refused', mapped } : { kind: 'not_found' };
  }

  // No answer from the database: was a version made from this upload, may this person read it, and did THIS
  // person load it?
  try {
    const owned = await serviceClient().rpc('diseno_informe_owned_by_upload', { p_upload_id: args.uploadId });
    if (owned.error || !isUuid(owned.data)) return { kind: 'uncertain' };
    const readable = await sessionClient.rpc('diseno_can_read_informe_version', { p_version_id: owned.data });
    if (readable.error || readable.data !== true) return { kind: 'uncertain' };
    const version = await sessionClient
      .from('diseno_informe_version')
      .select('loaded_by')
      .eq('id', owned.data)
      .maybeSingle();
    const loadedBy = (version.data as { loaded_by?: unknown } | null)?.loaded_by;
    if (version.error || !isUuid(loadedBy) || !isUuid(callerId) || loadedBy.toLowerCase() !== callerId.toLowerCase()) {
      return { kind: 'uncertain' };
    }
    return {
      kind: 'ok',
      answer: { informeId: null, versionId: owned.data, versionNo: null, subjectLabel: null, year: null },
    };
  } catch {
    return { kind: 'uncertain' };
  }
}
