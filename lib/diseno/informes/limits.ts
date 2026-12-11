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
