/**
 * «Diseño 2027», the informes (release 2): the hourly job's discard step (design 12 (c), as the lead decided it).
 *
 * Two separate parts, each bounded by a limit and by the run's time budget:
 *   1. Registered uploads never loaded: the job removes a stored file ONLY for an upload row it has claimed through
 *      `diseno_uploads_to_discard`, then tells the database with `diseno_upload_discarded`. If a removal fails, the
 *      database is not told (the claim is taken again after 15 minutes); a `false` answer changes nothing. It never
 *      removes a whole file found by listing the bucket.
 *   2. Pieces of uploads in pieces (`partes/…`), which the database does not know: the files of that folder older
 *      than 24 hours are removed. Nothing outside `partes/` is ever listed or removed by this part.
 * Only counts come back; nothing names a file.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './caller';
import { isPieceFolderFile } from './limits';

/** Uploads claimed per run (the design's 50). */
export const DISCARD_CLAIM_LIMIT = 50;
/** Piece files removed per run at most. */
export const PIECES_REMOVE_LIMIT = 200;
/** Folder listings per run at most. */
export const PIECES_LIST_LIMIT = 60;
/** Entries read per listing. */
const LIST_PAGE = 100;
/**
 * Pieces older than this are removed. It stays far above an upload's life in pieces (`UPLOAD_PIECES_LIFE_MS` in
 * limits.ts, plus its clock tolerance and a request's 60 seconds), so no piece of an upload still accepted is removed.
 */
export const PIECES_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const WHOLE_NAME_FORM = /^[1-9][0-9]{0,9}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;
const SCHOOL_FOLDER_FORM = /^[1-9][0-9]{0,9}$/;

export interface DiscardCounts {
  discardClaimed: number;
  discarded: number;
  piecesRemoved: number;
  errors: number;
  /** False when a bound (time or a limit) stopped a part before it was done. */
  complete: boolean;
}

interface ListedEntry {
  name: string;
  isFile: boolean;
  createdAt: number | null;
}

/** Runs the discard step until done or until `deadline` (a Date.now() value). Never throws. */
export async function runDiscardStep(
  client: SupabaseClient,
  options: { deadline: number; now?: () => number }
): Promise<DiscardCounts> {
  const now = options.now ?? Date.now;
  const counts: DiscardCounts = { discardClaimed: 0, discarded: 0, piecesRemoved: 0, errors: 0, complete: true };

  // 1. Claimed uploads only.
  if (now() < options.deadline) {
    let rows: Array<{ id?: unknown; object_name?: unknown }> = [];
    try {
      const { data, error } = await client.rpc('diseno_uploads_to_discard', { p_limit: DISCARD_CLAIM_LIMIT });
      if (error) counts.errors += 1;
      else if (Array.isArray(data)) rows = data;
    } catch {
      counts.errors += 1;
    }
    counts.discardClaimed = rows.length;
    for (const row of rows) {
      if (now() >= options.deadline) {
        counts.complete = false;
        break;
      }
      const id = row?.id;
      const name = row?.object_name;
      if (!isUuid(id) || typeof name !== 'string' || !WHOLE_NAME_FORM.test(name) || !name.endsWith(`/${id.toLowerCase()}.pdf`)) {
        counts.errors += 1;
        continue;
      }
      try {
        const { error } = await client.storage.from('diseno-informes').remove([name]);
        if (error) {
          counts.errors += 1;
          continue;
        }
      } catch {
        counts.errors += 1;
        continue;
      }
      try {
        const { data, error } = await client.rpc('diseno_upload_discarded', { p_upload_id: id });
        if (error) counts.errors += 1;
        else if (data === true) counts.discarded += 1;
      } catch {
        counts.errors += 1;
      }
    }
  } else {
    counts.complete = false;
  }

  // 2. Old pieces, under partes/ only.
  const state = { lists: 0, toRemove: [] as string[], stopped: false };
  const cutoff = now() - PIECES_MAX_AGE_MS;

  const list = async (folder: string): Promise<ListedEntry[] | null> => {
    if (state.lists >= PIECES_LIST_LIMIT || now() >= options.deadline) {
      state.stopped = true;
      return null;
    }
    state.lists += 1;
    try {
      const { data, error } = await client.storage
        .from('diseno-informes')
        .list(folder, { limit: LIST_PAGE, sortBy: { column: 'name', order: 'asc' } });
      if (error || !Array.isArray(data)) {
        counts.errors += 1;
        return [];
      }
      return data.map((entry: { name?: unknown; id?: unknown; created_at?: unknown }) => {
        const created = typeof entry?.created_at === 'string' ? Date.parse(entry.created_at) : NaN;
        return {
          name: typeof entry?.name === 'string' ? entry.name : '',
          isFile: entry?.id !== null && entry?.id !== undefined,
          createdAt: Number.isFinite(created) ? created : null,
        };
      });
    } catch {
      counts.errors += 1;
      return [];
    }
  };

  const enough = () => state.stopped || state.toRemove.length >= PIECES_REMOVE_LIMIT;

  const people = await list('partes');
  for (const person of people ?? []) {
    if (enough()) break;
    if (person.isFile || !isUuid(person.name)) continue;
    const schools = await list(`partes/${person.name}`);
    for (const school of schools ?? []) {
      if (enough()) break;
      if (school.isFile || !SCHOOL_FOLDER_FORM.test(school.name)) continue;
      const uploads = await list(`partes/${person.name}/${school.name}`);
      for (const upload of uploads ?? []) {
        if (enough()) break;
        if (upload.isFile || !isUuid(upload.name)) continue;
        const folder = `partes/${person.name}/${school.name}/${upload.name}`;
        const files = await list(folder);
        for (const file of files ?? []) {
          if (state.toRemove.length >= PIECES_REMOVE_LIMIT) break;
          if (!file.isFile || !isPieceFolderFile(file.name) || file.createdAt === null || file.createdAt >= cutoff) continue;
          state.toRemove.push(`${folder}/${file.name}`);
        }
      }
    }
  }
  if (enough()) counts.complete = false;

  for (let start = 0; start < state.toRemove.length; start += LIST_PAGE) {
    if (now() >= options.deadline) {
      counts.complete = false;
      break;
    }
    const batch = state.toRemove.slice(start, start + LIST_PAGE);
    try {
      const { error } = await client.storage.from('diseno-informes').remove(batch);
      if (error) counts.errors += 1;
      else counts.piecesRemoved += batch.length;
    } catch {
      counts.errors += 1;
    }
  }

  return counts;
}
