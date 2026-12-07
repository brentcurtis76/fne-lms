/**
 * GENERA's rule for "which pasantías leads may be brought into Correos", as a people source (release 6). Server
 * only.
 *
 * Only rows of `pasantias_leads` with `marketing_opt_in = true` (the optional newsletter tick), and only with
 * the tick's time and notice version present and a valid address. The tick's time becomes the row's
 * `basis_recorded_at`, its notice version the row's `consent_notice_version`: each person keeps their OWN consent
 * data. The add route reads every id of a group again: a lead who has not ticked (or is unknown) is LEFT OUT and
 * counted, the rest are added; a failed read stops the group with nothing written. No filters. The
 * registro-tractor form's table is never read.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanCell, containsAny, isValidAddress, trimHidden } from '../correos/address';
import { PAGE_SIZE, type ContactRowInput } from '../correos/contacts';
import { PEOPLE_DEFAULTS, READ_PAGE, readRowsByIds, type GroupCheck, type PeopleSource } from '../correos/people-source';

// GENERA records the leads who ticked under `pasantia_leads` (its own database accepts that name).
declare module '../correos/contacts' {
  interface CorreosHostSources {
    pasantia_leads: true;
  }
}

export interface TickedLead {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  institution: string | null;
  cohort: string | null;
  marketing_opt_in_at: string;
  marketing_notice_version: string;
}

const LEAD_SELECT = 'id, first_name, last_name, email, institution, cohort, marketing_opt_in, marketing_opt_in_at, marketing_notice_version';
const SEARCH_COLUMNS = ['email', 'first_name', 'last_name', 'institution'] as const;

/** The most leads one add may cover. */
export const LEAD_CEILING = 50_000;

interface LeadRow extends Omit<TickedLead, 'marketing_opt_in_at' | 'marketing_notice_version'> {
  marketing_opt_in: boolean | null;
  marketing_opt_in_at: string | null;
  marketing_notice_version: string | null;
}

function ticked(row: LeadRow): row is LeadRow & TickedLead {
  return (
    row.marketing_opt_in === true &&
    typeof row.marketing_opt_in_at === 'string' &&
    !Number.isNaN(new Date(row.marketing_opt_in_at).getTime()) &&
    typeof row.marketing_notice_version === 'string' &&
    trimHidden(row.marketing_notice_version) !== '' &&
    isValidAddress(row.email)
  );
}

function toLead(row: LeadRow & TickedLead): TickedLead {
  const { marketing_opt_in: _tick, ...rest } = row;
  return rest;
}

function toContactRow(row: LeadRow & TickedLead): ContactRowInput {
  return {
    email: trimHidden(row.email),
    first_name: cleanCell(row.first_name),
    last_name: cleanCell(row.last_name),
    organization: cleanCell(row.institution),
    basis_recorded_at: new Date(row.marketing_opt_in_at).toISOString(),
    consent_notice_version: trimHidden(row.marketing_notice_version),
  };
}

export async function listTickedLeads(
  db: SupabaseClient,
  term: string,
  page: number
): Promise<{ ok: true; items: TickedLead[]; hidden: number; total: number; page: number; pageSize: number } | { ok: false }> {
  const from = (page - 1) * PAGE_SIZE;
  let query = db.from('pasantias_leads').select(LEAD_SELECT, { count: 'exact' }).eq('marketing_opt_in', true);
  if (term) query = query.or(containsAny(SEARCH_COLUMNS, term));
  const { data, error, count } = await query
    .order('marketing_opt_in_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  if (error) return { ok: false };
  const rows = (data ?? []) as LeadRow[];
  const items = rows.filter(ticked).map(toLead);
  // Rows that have not really ticked (no time, no version, no valid address) are dropped; they are only counted.
  return { ok: true, items, hidden: rows.length - items.length, total: count ?? items.length, page, pageSize: PAGE_SIZE };
}

/** Reads every id again: the leads who ticked, each with their own consent data. Absent = left out. */
export async function checkLeadGroup(db: SupabaseClient, ids: readonly string[]): Promise<GroupCheck> {
  try {
    const read = await readRowsByIds<LeadRow>(
      ids,
      (part, after) => {
        let query = db.from('pasantias_leads').select(LEAD_SELECT).in('id', part).order('id', { ascending: true });
        if (after !== null) query = query.gt('id', after);
        return query.limit(READ_PAGE);
      },
      (row) => row.id,
      true
    );
    if (read.ok === false) return { ok: false };
    const wanted = new Set(ids);
    const may = new Map<string, ContactRowInput>();
    for (const row of read.rows) {
      if (wanted.has(row.id) && ticked(row)) may.set(row.id, toContactRow(row));
    }
    return { ok: true, may };
  } catch {
    return { ok: false };
  }
}

export const LEAD_SOURCE: PeopleSource<TickedLead> = {
  source: 'pasantia_leads',
  idsField: 'lead_ids',
  filters: [],
  // The basis must be chosen by the admin and can only be a consent on a form; each lead carries its own time
  // and notice version, so none is typed.
  reason: { allowed: ['consent_form'], fromRecord: true },
  limits: { groupSize: PEOPLE_DEFAULTS.groupSize, ceiling: LEAD_CEILING, confirmAbove: PEOPLE_DEFAULTS.confirmAbove },
  messages: { readFailed: 'No se pudo leer la lista de interesados. Inténtalo de nuevo en un momento.' },
  async listPage(db, { term, page }) {
    const result = await listTickedLeads(db, term, page);
    if (result.ok === false) return { ok: false };
    return { ok: true, items: result.items, hidden: result.hidden, total: result.total, pageSize: result.pageSize };
  },
  async readMatching(db, { term, after, limit, count }) {
    let query = db.from('pasantias_leads').select('id', count ? { count: 'exact' } : {}).eq('marketing_opt_in', true);
    if (term) query = query.or(containsAny(SEARCH_COLUMNS, term));
    query = query.order('id', { ascending: true });
    if (after !== null) query = query.gt('id', after);
    const { data, error, count: found } = await query.limit(limit);
    if (error || !Array.isArray(data)) return { ok: false };
    return { ok: true, ids: (data as { id: string }[]).map((row) => row.id), found: count ? (found ?? null) : null };
  },
  checkGroup: checkLeadGroup,
};
