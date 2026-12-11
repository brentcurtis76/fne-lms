/**
 * «Diseño 2027», the informes (release 2): what a loader reads before loading — the proposed source registros and
 * the proposed people of a subject, both through the person's own session. Only the listed fields are passed on.
 *
 * Server only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ProposedSource {
  instanceId: string;
  area: string | null;
  areaLabel: string | null;
  templateName: string | null;
  templateVersion: number | string | null;
  assignedAt: string | null;
  completedAt: string | null;
}

export interface ProposedPerson {
  personId: string;
  name: string | null;
  source: string | null;
  isCurrent: boolean;
  onInforme: boolean;
  removed: boolean;
}

export interface Proposal {
  sources: ProposedSource[];
  persons: ProposedPerson[];
}

export type ProposalResult = { kind: 'ok'; proposal: Proposal } | { kind: 'not_found' } | { kind: 'error' };

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function source(row: Record<string, unknown>): ProposedSource | null {
  if (typeof row.instance_id !== 'string') return null;
  const version = row.template_version;
  return {
    instanceId: row.instance_id,
    area: text(row.area),
    areaLabel: text(row.area_label),
    templateName: text(row.template_name),
    templateVersion: typeof version === 'number' || typeof version === 'string' ? version : null,
    assignedAt: text(row.assigned_at),
    completedAt: text(row.completed_at),
  };
}

function person(row: Record<string, unknown>): ProposedPerson | null {
  if (typeof row.person_id !== 'string') return null;
  return {
    personId: row.person_id,
    name: text(row.name),
    source: text(row.source),
    isCurrent: row.is_current === true,
    onInforme: row.on_informe === true,
    removed: row.removed === true,
  };
}

function rows(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [];
}

/** Both proposals; NULL from either (not a loader, school off, subject not loadable) is not found. */
export async function readProposal(
  sessionClient: SupabaseClient,
  args: { schoolId: number; subject: { kind: 'course'; key: string } | { kind: 'via'; area: string }; year: number }
): Promise<ProposalResult> {
  const params = {
    p_school_id: args.schoolId,
    p_subject_kind: args.subject.kind,
    p_legacy_course_key: args.subject.kind === 'course' ? args.subject.key : null,
    p_area: args.subject.kind === 'via' ? args.subject.area : null,
    p_year: args.year,
  };
  try {
    const sources = await sessionClient.rpc('diseno_informe_proposed_sources', params);
    if (sources.error) return { kind: 'error' };
    if (!Array.isArray(sources.data)) return { kind: 'not_found' };
    const persons = await sessionClient.rpc('diseno_informe_proposed_persons', params);
    if (persons.error) return { kind: 'error' };
    if (!Array.isArray(persons.data)) return { kind: 'not_found' };
    return {
      kind: 'ok',
      proposal: {
        sources: rows(sources.data).map(source).filter((row): row is ProposedSource => row !== null),
        persons: rows(persons.data).map(person).filter((row): row is ProposedPerson => row !== null),
      },
    };
  } catch {
    return { kind: 'error' };
  }
}
