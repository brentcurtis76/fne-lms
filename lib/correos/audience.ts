/**
 * "Who would be mailed" for a set of lists: each person once who has, on at least one of the lists that is not
 * archived, a membership in state `subscribed` that either did not join through the public form, or did and was
 * confirmed (`confirmed_at` set); minus everyone blocked for good or erased (their address's fingerprint in
 * `email_suppression`, or the contact suppressed or anonymized) and everyone stamped as having left (the contact's
 * own `unsubscribed_at`). Release 3 sends with it; in release 2 the tests ask it.
 *
 * Only the public form uses a confirmation email (answer 12 of the plan): a person an admin brought in is
 * subscribed at once and IS in it; a `signup_form` membership without `confirmed_at` never is, whatever its state
 * says. It fails closed: any database error is a failure, never a partial list.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './address';
import { addressFingerprint } from './contacts';

export interface Recipient {
  contactId: string;
  address: string;
  /** For the person's own links and the List-Unsubscribe headers. */
  unsubscribeToken: string;
}

export type AudienceResult = { ok: true; recipients: Recipient[] } | { ok: false; status: number; message: string };

const PAGE = 1000;
const CHUNK = 200;

const failed = (): AudienceResult => ({ ok: false, status: 500, message: 'No se pudo calcular a quién se escribiría.' });

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += CHUNK) out.push(items.slice(index, index + CHUNK));
  return out;
}

export async function whoWouldBeMailed(db: SupabaseClient, listIds: readonly string[]): Promise<AudienceResult> {
  const ids = [...new Set(listIds.filter(isUuid).map((id) => id.toLowerCase()))];
  if (ids.length === 0) return { ok: true, recipients: [] };

  const { data: listRows, error: listError } = await db.from('email_lists').select('id, archived_at').in('id', ids);
  if (listError) return failed();
  const liveLists = ((listRows ?? []) as { id: string; archived_at: string | null }[]).filter((list) => !list.archived_at).map((list) => list.id);
  if (liveLists.length === 0) return { ok: true, recipients: [] };

  // Every subscribed membership on those lists, page by page; a public-form one only when it was confirmed.
  const contactIds = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('email_list_members')
      .select('id, contact_id, joined_via, confirmed_at')
      .in('list_id', liveLists)
      .eq('state', 'subscribed')
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return failed();
    const rows = (data ?? []) as { contact_id: string; joined_via: string | null; confirmed_at: string | null }[];
    for (const row of rows) {
      if (row.joined_via === 'signup_form' && !row.confirmed_at) continue;
      contactIds.add(row.contact_id);
    }
    if (rows.length < PAGE) break;
  }

  const candidates: (Recipient & { fingerprint: string })[] = [];
  for (const part of chunks([...contactIds])) {
    const { data, error } = await db
      .from('email_contacts')
      .select('id, email, email_normalized, unsubscribe_token, unsubscribed_at, suppressed_at, anonymized_at')
      .in('id', part);
    if (error) return failed();
    for (const row of (data ?? []) as Record<string, string | null>[]) {
      if (row.anonymized_at || row.suppressed_at || row.unsubscribed_at) continue;
      if (!row.email || !row.email_normalized || !row.unsubscribe_token) continue;
      candidates.push({
        contactId: row.id as string,
        address: row.email,
        unsubscribeToken: row.unsubscribe_token,
        fingerprint: addressFingerprint(row.email_normalized),
      });
    }
  }

  const blocked = new Set<string>();
  for (const part of chunks(candidates.map((candidate) => candidate.fingerprint))) {
    const { data, error } = await db.from('email_suppression').select('email_hash').in('email_hash', part);
    if (error) return failed();
    for (const row of (data ?? []) as { email_hash: string }[]) blocked.add(row.email_hash);
  }

  const recipients = candidates
    .filter((candidate) => !blocked.has(candidate.fingerprint))
    .map(({ fingerprint: _fingerprint, ...recipient }) => recipient)
    .sort((a, b) => (a.contactId < b.contactId ? -1 : a.contactId > b.contactId ? 1 : 0));
  return { ok: true, recipients };
}
