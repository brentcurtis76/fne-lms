/**
 * «Diseño 2027», the informes (release 2): the limits and the stored names of an upload in pieces, shared by the
 * upload routes and the hourly job. Server only.
 */

/** The largest piece: 4 MB. */
export const PIECE_MAX_BYTES = 4_194_304;
/** The largest whole file: 20 MB (the bucket's own limit). */
export const FILE_MAX_BYTES = 20_971_520;
/** Piece numbers run from 0 to this. */
export const PIECE_MAX_NUMBER = 5;
/** The name of the start record in an upload's piece folder. */
export const START_RECORD = 'inicio';
/**
 * The fixed life of an upload in pieces, counted from its start record's `at`: 2 hours (a 20 MB file needs
 * minutes). Past it, every piece request and the finish answer as for an unknown upload. The hourly job removes
 * pieces only after 24 hours, far beyond this life, so it never removes a piece of an upload still accepted.
 */
export const UPLOAD_PIECES_LIFE_MS = 2 * 60 * 60 * 1000;
/**
 * How far ahead of this server's clock a start record's `at` may be (another server instance wrote it with its
 * own clock). A later `at` makes the record invalid, so no upload ever lives longer than its life plus this.
 */
export const UPLOAD_START_CLOCK_TOLERANCE_MS = 60 * 1000;

const START_AT_FORM = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/;

/**
 * True when a start record's `at` is a valid moment (the form `Date.toISOString` writes) and the upload it began
 * is still alive at `now`: no older than its life, and not later than `now` beyond the clock tolerance.
 */
export function isStartAlive(at: unknown, now: number): boolean {
  if (typeof at !== 'string' || !START_AT_FORM.test(at)) return false;
  const began = Date.parse(at);
  if (!Number.isFinite(began) || new Date(began).toISOString() !== at) return false;
  const age = now - began;
  return age >= -UPLOAD_START_CLOCK_TOLERANCE_MS && age < UPLOAD_PIECES_LIFE_MS;
}

/** The folder of one upload's pieces. All three parts were checked for their form before. */
export function piecesFolder(userId: string, schoolId: number, uploadId: string): string {
  return `partes/${userId}/${schoolId}/${uploadId}`;
}

/** The name of the registered whole file, exactly as `diseno_informe_upload_register` requires. */
export function wholeObjectName(schoolId: number, uploadId: string): string {
  return `${schoolId}/${uploadId}.pdf`;
}

/** A file name a piece folder may hold: the start record or a piece number. */
export function isPieceFolderFile(name: string): boolean {
  if (name === START_RECORD) return true;
  return /^[0-9]$/.test(name) && Number(name) <= PIECE_MAX_NUMBER;
}
