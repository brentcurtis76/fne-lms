/**
 * The preferences page's server side (P1-P6), opened with the contact's `unsubscribe_token` (it never expires).
 * Server only: the host hands in the service-role client.
 *
 *   - What it shows: the public lists that are not archived, with the person's state on each; and any non-public
 *     list (not archived) the person is on, to leave. Never another list, never another person, the address masked.
 *   - Joining a public list subscribes at once (the link proves the mailbox) and stores this consent's version and
 *     time; it clears the contact's "left" stamp (the person's own act). A non-public list is never joined here.
 *   - Leaving one list: that membership unsubscribed now, by the person. "Leave everything": as the one-click POST,
 *     also in stamping the campaign email the page was opened from (its send id, `s`), as the one-click POST does.
 *   - Blocked for good: may leave, never join. Erased, made-up or cut tokens: the neutral answer, nothing changed.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './address';
import {
  contactByToken,
  leaveEverything,
  maskAddress,
  noteCampaignUnsubscribe,
  PUBLIC_ANSWERS,
  PublicDatabaseError,
  readToken,
  type PublicAnswer,
  type PublicContact,
} from './public';
import type { PublicCorreosHost } from './types';

export const MAX_CHOICES = 50;

export type PreferenceState = 'subscribed' | 'pending' | 'unsubscribed' | 'none';

export interface PreferenceList {
  id: string;
  name: string;
  description: string | null;
  public: boolean;
  state: PreferenceState;
  /** A box the person may tick: a public list, a person not blocked, not subscribed already. */
  canJoin: boolean;
  /** The person is on it (subscribed or pending) and may leave. */
  canLeave: boolean;
}

export interface PreferencesView {
  ok: true;
  state: 'ok';
  /** Masked (the link may be forwarded). */
  address: string;
  /** Blocked for good: the page offers leaving only. */
  blocked: boolean;
  /** The person left everything (the contact's own stamp). */
  left: boolean;
  lists: PreferenceList[];
}

interface ListRow {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  archived_at: string | null;
}

interface MemberRow {
  id: string;
  list_id: string;
  state: 'subscribed' | 'pending' | 'unsubscribed';
}

async function readLists(db: SupabaseClient): Promise<ListRow[]> {
  const { data, error } = await db.from('email_lists').select('id, name, description, is_public, archived_at').order('name', { ascending: true });
  if (error) throw new PublicDatabaseError('lists');
  return (data ?? []) as ListRow[];
}

async function readMembers(db: SupabaseClient, contactId: string): Promise<MemberRow[]> {
  const { data, error } = await db.from('email_list_members').select('id, list_id, state').eq('contact_id', contactId);
  if (error) throw new PublicDatabaseError('memberships');
  return (data ?? []) as MemberRow[];
}

function view(contact: PublicContact, blocked: boolean, lists: ListRow[], members: MemberRow[]): PreferencesView {
  const byList = new Map(members.map((member) => [member.list_id, member]));
  const shown = lists.filter((list) => {
    if (list.archived_at) return false;
    if (list.is_public) return true;
    const state = byList.get(list.id)?.state;
    return state === 'subscribed' || state === 'pending';
  });
  return {
    ok: true,
    state: 'ok',
    address: maskAddress(contact.email),
    blocked,
    left: Boolean(contact.unsubscribed_at),
    lists: shown.map((list) => {
      const state: PreferenceState = byList.get(list.id)?.state ?? 'none';
      return {
        id: list.id,
        name: list.name,
        description: list.description ?? null,
        public: list.is_public === true,
        state,
        canJoin: list.is_public === true && !blocked && state !== 'subscribed',
        canLeave: state === 'subscribed' || state === 'pending',
      };
    }),
  };
}

async function currentView(db: SupabaseClient, contactId: string, blocked: boolean): Promise<PreferencesView> {
  // Re-read the contact: its "left" stamp may have changed just now.
  const { data, error } = await db.from('email_contacts').select('id, email, email_normalized, unsubscribe_token, unsubscribed_at, suppressed_at').eq('id', contactId).maybeSingle();
  if (error || !data) throw new PublicDatabaseError('contact again');
  const [lists, members] = await Promise.all([readLists(db), readMembers(db, contactId)]);
  return view(data as PublicContact, blocked, lists, members);
}

/** P1, P5, P6: what the page shows for a token. Changes nothing. */
export async function readPreferences(db: SupabaseClient, _host: PublicCorreosHost, token: unknown): Promise<PublicAnswer> {
  const found = await contactByToken(db, readToken(token));
  if (!found) return PUBLIC_ANSWERS.invalidLink();
  const [lists, members] = await Promise.all([readLists(db), readMembers(db, found.contact.id)]);
  return { status: 200, body: { ...view(found.contact, found.blocked, lists, members) } };
}

export interface Choice {
  listId: string;
  subscribed: boolean;
}

/** The choices of a save: 1..50 entries `{ listId: uuid, subscribed: boolean }`, each list once; else null. */
export function readChoices(value: unknown): Choice[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CHOICES) return null;
  const seen = new Set<string>();
  const choices: Choice[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const { listId, subscribed } = entry as Record<string, unknown>;
    if (!isUuid(listId) || typeof subscribed !== 'boolean') return null;
    const id = listId.toLowerCase();
    if (seen.has(id)) return null;
    seen.add(id);
    choices.push({ listId: id, subscribed });
  }
  return choices;
}

/**
 * P2, P4, P5, P6: save the person's choices. A list not named keeps its state. Unknown lists, archived lists,
 * joining a non-public list, and joining while blocked are ignored (nothing changes for them).
 */
export async function savePreferences(db: SupabaseClient, host: PublicCorreosHost, token: unknown, rawChoices: unknown): Promise<PublicAnswer> {
  const found = await contactByToken(db, readToken(token));
  if (!found) return PUBLIC_ANSWERS.invalidLink();
  const choices = readChoices(rawChoices);
  if (!choices) return PUBLIC_ANSWERS.badRequest();

  const { contact, blocked } = found;
  const at = host.now().toISOString();
  const [lists, members] = await Promise.all([readLists(db), readMembers(db, contact.id)]);
  const listById = new Map(lists.map((list) => [list.id, list]));
  const memberByList = new Map(members.map((member) => [member.list_id, member]));
  let joined = false;

  for (const choice of choices) {
    const list = listById.get(choice.listId);
    if (!list) continue;
    const member = memberByList.get(list.id);

    if (!choice.subscribed) {
      // Leaving is always allowed, also when blocked.
      if (member && (member.state === 'subscribed' || member.state === 'pending')) {
        const { error } = await db
          .from('email_list_members')
          .update({ state: 'unsubscribed', unsubscribed_at: at, unsubscribed_by: 'person', confirmation_token: null })
          .eq('id', member.id)
          .in('state', ['subscribed', 'pending']);
        if (error) throw new PublicDatabaseError('leave one');
      }
      continue;
    }

    // Joining: public, not archived, not blocked, not on it already.
    if (!list.is_public || list.archived_at || blocked) continue;
    if (member?.state === 'subscribed') continue;
    const consent = {
      state: 'subscribed',
      joined_via: 'signup_form',
      legal_basis: 'consent_form',
      basis_note: null,
      basis_recorded_at: at,
      consent_notice_version: host.wording.versionId,
      subscribed_at: at,
      confirmed_at: at,
      unsubscribed_at: null,
      unsubscribed_by: null,
      confirmation_token: null,
    };
    if (member) {
      const { error } = await db.from('email_list_members').update(consent).eq('id', member.id).eq('state', member.state);
      if (error) throw new PublicDatabaseError('join again');
    } else {
      const { error } = await db.from('email_list_members').insert({ list_id: list.id, contact_id: contact.id, ...consent });
      if (error) throw new PublicDatabaseError('join new');
    }
    joined = true;
  }

  if (joined) {
    // The person's own act: the "left" stamp goes.
    const { error } = await db.from('email_contacts').update({ unsubscribed_at: null }).eq('id', contact.id);
    if (error) throw new PublicDatabaseError('clear stamp');
  }

  return { status: 200, body: { ...(await currentView(db, contact.id, blocked)), saved: true } };
}

/**
 * P3: "leave everything", as the one-click POST, then the page as it now is. Release 3: with the send id of the
 * campaign email the page was opened from (untrusted), that send row is stamped exactly as the one-click POST
 * stamps it; a missing, malformed or foreign send id changes nothing about the leave or the answer.
 */
export async function leaveAllPreferences(db: SupabaseClient, host: PublicCorreosHost, token: unknown, sendId?: unknown): Promise<PublicAnswer> {
  const found = await contactByToken(db, readToken(token));
  if (!found) return PUBLIC_ANSWERS.invalidLink();
  const now = host.now();
  await leaveEverything(db, found.contact.id, now);
  await noteCampaignUnsubscribe(db, found.contact, sendId, now);
  return { status: 200, body: { ...(await currentView(db, found.contact.id, found.blocked)), saved: true } };
}
