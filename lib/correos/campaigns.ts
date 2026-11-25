/**
 * Campaigns for the admin side: read, write a draft, the number of people, start, schedule, cancel, stop, the
 * report, the daily limit, the test send. Server only: every function takes the service-role client first.
 *
 * Rules:
 *   - Only a draft or a scheduled campaign can be changed (content, subject, lists). Once it has started, its
 *     content is fixed, which is also what keeps a retry's payload identical. The change is ONE conditional
 *     update (`state` in draft, scheduled), so a start in between cannot be overtaken.
 *   - Content is checked with `validateContent` on the server, every time it is written and before a start or a
 *     schedule. Refusals are plain Spanish.
 *   - Nothing is deleted. The report is the database's (`email_campaign_report`), passed through unchanged.
 *   - The test send goes to the signed-in admin's own address only, through the single-message path
 *     (`sendTestEmail`): no send row, no state change, not counted against the daily limit.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './address';
import { campaignContent, storedBlocks } from './campaign-message';
import { GENERIC_FAILURE } from './messages';
import { sendTestEmail, type TestSendResult } from './test-send';
import type { AdminIdentity, Block, CorreosHost, EmailContent } from './types';
import { validateContent } from './validate';

export type Failure = { ok: false; status: number; message: string; code?: string };
const fail = (status: number, message: string, code?: string): Failure => ({ ok: false, status, message, ...(code ? { code } : {}) });

export const MAX_CAMPAIGN_LISTS = 50;
export const MAX_SUBJECT_LENGTH = 300;
export const MAX_PREVIEW_LINE_LENGTH = 300;
export const CAMPAIGNS_PAGE_SIZE = 50;
export const MAX_DAILY_LIMIT = 1_000_000;

/** The states in which a campaign can still be changed. */
export const EDITABLE_STATES = ['draft', 'scheduled'] as const;

export const CAMPAIGN_MESSAGES = {
  notFound: 'No encontramos esa campaña.',
  notEditable: 'Esta campaña ya empezó a enviarse (o terminó) y ya no se puede cambiar.',
  subjectTooLong: `El asunto puede tener hasta ${MAX_SUBJECT_LENGTH} caracteres.`,
  previewLineTooLong: `La línea de vista previa puede tener hasta ${MAX_PREVIEW_LINE_LENGTH} caracteres.`,
  listsInvalid: `Elige entre una y ${MAX_CAMPAIGN_LISTS} listas válidas.`,
  listMissing: 'Una de las listas elegidas ya no existe o está archivada. Vuelve a cargar la página y elige otra.',
  noLists: 'Elige al menos una lista antes de enviar.',
  nobody: 'Con las listas elegidas no hay nadie a quien escribir ahora. No se envió nada.',
  noSubject: 'La campaña necesita un asunto.',
  notStartable: 'Esta campaña ya no se puede enviar.',
  notDue: 'Esta campaña está programada para más adelante. Cancela la programación si quieres enviarla ahora.',
  notDraft: 'Solo se puede programar un borrador.',
  listsChanged: 'Las listas de esta campaña cambiaron. Revísalas y vuelve a confirmar.',
  listsNotConfirmed: 'Falta la selección de listas que confirmaste. Vuelve a cargar la página y confirma las listas otra vez.',
  timeInvalid: 'Elige una fecha y hora válidas.',
  timeNotInFuture: 'Elige una fecha y hora que todavía no hayan pasado.',
  notScheduled: 'Solo se puede cancelar una campaña programada que todavía no empieza.',
  notSending: 'Solo se puede detener una campaña que se está enviando.',
  dailyLimitInvalid: `El límite diario debe ser un número entero entre 1 y ${MAX_DAILY_LIMIT.toLocaleString('es-CL')}.`,
  testNotConfigured: 'El envío de correos no está configurado en este ambiente. No se envió la prueba.',
  testNotSent: 'No se pudo enviar la prueba. Inténtalo de nuevo en un momento.',
  testNoAddress: 'Tu cuenta no tiene una dirección de correo a la que enviar la prueba.',
  readFailed: 'No se pudieron leer las campañas. Inténtalo de nuevo en un momento.',
} as const;

/** The plain message of each code the sending functions answer with. */
const CODE_FAILURES: Record<string, () => Failure> = {
  campaign_not_found: () => fail(404, CAMPAIGN_MESSAGES.notFound, 'campaign_not_found'),
  not_draft: () => fail(409, CAMPAIGN_MESSAGES.notDraft, 'not_draft'),
  time_not_in_future: () => fail(422, CAMPAIGN_MESSAGES.timeNotInFuture, 'time_not_in_future'),
  no_subject: () => fail(422, CAMPAIGN_MESSAGES.noSubject, 'no_subject'),
  no_lists: () => fail(422, CAMPAIGN_MESSAGES.noLists, 'no_lists'),
  nobody: () => fail(422, CAMPAIGN_MESSAGES.nobody, 'nobody'),
  not_startable: () => fail(409, CAMPAIGN_MESSAGES.notStartable, 'not_startable'),
  not_due: () => fail(409, CAMPAIGN_MESSAGES.notDue, 'not_due'),
  lists_changed: () => fail(409, CAMPAIGN_MESSAGES.listsChanged, 'lists_changed'),
  not_scheduled: () => fail(409, CAMPAIGN_MESSAGES.notScheduled, 'not_scheduled'),
  not_sending: () => fail(409, CAMPAIGN_MESSAGES.notSending, 'not_sending'),
};

function codeFailure(code: unknown): Failure {
  const make = typeof code === 'string' ? CODE_FAILURES[code] : undefined;
  return make ? make() : fail(500, GENERIC_FAILURE);
}

// ---------------------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------------------

export type CampaignState = 'draft' | 'scheduled' | 'sending' | 'sent' | 'sent_with_errors' | 'stopped' | 'cancelled';

export interface CampaignListItem {
  id: string;
  subject: string;
  state: CampaignState;
  target_list_ids: string[];
  scheduled_at: string | null;
  send_started_at: string | null;
  completed_at: string | null;
  stopped_at: string | null;
  cancelled_at: string | null;
  cancel_reason: 'by_admin' | 'nobody' | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignDetail extends CampaignListItem {
  previewLine: string;
  blocks: Block[];
  editable: boolean;
}

const LIST_COLUMNS =
  'id, subject, state, target_list_ids, scheduled_at, send_started_at, completed_at, stopped_at, cancelled_at, cancel_reason, created_at, updated_at';
const DETAIL_COLUMNS = `${LIST_COLUMNS}, preheader, content`;

export async function listCampaigns(
  db: SupabaseClient,
  page = 1
): Promise<{ ok: true; campaigns: CampaignListItem[]; page: number; pageSize: number; total: number } | Failure> {
  const from = (page - 1) * CAMPAIGNS_PAGE_SIZE;
  const { data, error, count } = await db
    .from('email_campaigns')
    .select(LIST_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + CAMPAIGNS_PAGE_SIZE - 1);
  if (error) return fail(500, CAMPAIGN_MESSAGES.readFailed);
  return { ok: true, campaigns: (data ?? []) as CampaignListItem[], page, pageSize: CAMPAIGNS_PAGE_SIZE, total: count ?? 0 };
}

function toDetail(row: Record<string, any>): CampaignDetail {
  const { preheader, content, ...rest } = row;
  return {
    ...(rest as CampaignListItem),
    subject: typeof row.subject === 'string' ? row.subject : '',
    target_list_ids: Array.isArray(row.target_list_ids) ? row.target_list_ids : [],
    previewLine: typeof preheader === 'string' ? preheader : '',
    blocks: storedBlocks(content),
    editable: (EDITABLE_STATES as readonly string[]).includes(row.state),
  };
}

export async function getCampaign(db: SupabaseClient, id: unknown): Promise<{ ok: true; campaign: CampaignDetail } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const { data, error } = await db.from('email_campaigns').select(DETAIL_COLUMNS).eq('id', id).maybeSingle();
  if (error) return fail(500, CAMPAIGN_MESSAGES.readFailed);
  if (!data) return fail(404, CAMPAIGN_MESSAGES.notFound);
  return { ok: true, campaign: toDetail(data as Record<string, any>) };
}

/** The stored content of a campaign as the template draws it. */
export async function getCampaignContent(db: SupabaseClient, id: unknown): Promise<{ ok: true; content: EmailContent; state: CampaignState } | Failure> {
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const c = found.campaign;
  return { ok: true, content: { subject: c.subject, previewLine: c.previewLine, blocks: c.blocks }, state: c.state };
}

// ---------------------------------------------------------------------------------------------------------
// Writing a draft
// ---------------------------------------------------------------------------------------------------------

export interface CampaignInput {
  subject: string;
  previewLine: string;
  blocks: Block[];
  listIds: string[];
}

/**
 * The request body of a create or a save: `{ subject, previewLine, blocks, listIds }`. Every field is required
 * (the screen always sends the whole draft); `listIds` may be empty while writing. Plain Spanish refusals.
 */
export function parseCampaignInput(body: unknown): { ok: true; input: CampaignInput } | (Failure & { errors?: string[] }) {
  const value = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const subject = typeof value.subject === 'string' ? value.subject.trim() : value.subject;
  const previewLine = value.previewLine === undefined || value.previewLine === null ? '' : value.previewLine;
  const content = { subject, previewLine: typeof previewLine === 'string' ? previewLine.trim() : previewLine, blocks: value.blocks };
  const errors = validateContent(content);
  if (typeof subject === 'string' && subject.length > MAX_SUBJECT_LENGTH) errors.push(CAMPAIGN_MESSAGES.subjectTooLong);
  if (typeof content.previewLine === 'string' && content.previewLine.length > MAX_PREVIEW_LINE_LENGTH) errors.push(CAMPAIGN_MESSAGES.previewLineTooLong);

  const rawLists = value.listIds === undefined ? [] : value.listIds;
  let listIds: string[] | null = null;
  if (Array.isArray(rawLists) && rawLists.length <= MAX_CAMPAIGN_LISTS && rawLists.every(isUuid)) {
    listIds = [...new Set(rawLists.map((id) => id.toLowerCase()))];
  }
  if (!listIds) errors.push(CAMPAIGN_MESSAGES.listsInvalid);

  if (errors.length > 0) return { ...fail(422, errors[0]), errors };
  return {
    ok: true,
    input: { subject: subject as string, previewLine: content.previewLine as string, blocks: cleanBlocks(value.blocks as Block[]), listIds: listIds as string[] },
  };
}

/** Only the known fields of each block are stored (nothing else a request carried). */
function cleanBlocks(blocks: Block[]): Block[] {
  return blocks.map((block) => {
    if (block.kind === 'text') return { kind: 'text', ...(typeof block.title === 'string' && block.title.trim() ? { title: block.title } : {}), body: block.body };
    if (block.kind === 'picture') {
      return { kind: 'picture', url: block.url.trim(), description: block.description.trim(), ...(block.link && block.link.trim() ? { link: block.link.trim() } : {}) };
    }
    return { kind: 'button', label: block.label.trim(), link: block.link.trim() };
  });
}

async function listsUsable(db: SupabaseClient, ids: string[]): Promise<true | Failure> {
  if (ids.length === 0) return true;
  const { data, error } = await db.from('email_lists').select('id, archived_at').in('id', ids);
  if (error) return fail(500, GENERIC_FAILURE);
  const live = new Set(((data ?? []) as { id: string; archived_at: string | null }[]).filter((l) => !l.archived_at).map((l) => l.id.toLowerCase()));
  return ids.every((id) => live.has(id)) ? true : fail(422, CAMPAIGN_MESSAGES.listMissing);
}

function columns(input: CampaignInput) {
  return { subject: input.subject, preheader: input.previewLine, content: { blocks: input.blocks }, target_list_ids: input.listIds };
}

export async function createCampaign(db: SupabaseClient, input: CampaignInput, adminId: string): Promise<{ ok: true; id: string } | Failure> {
  const usable = await listsUsable(db, input.listIds);
  if (usable !== true) return usable;
  const { data, error } = await db
    .from('email_campaigns')
    .insert({ ...columns(input), created_by: adminId })
    .select('id')
    .single();
  if (error || !data) return fail(500, GENERIC_FAILURE);
  return { ok: true, id: (data as { id: string }).id };
}

/** Save a draft or a scheduled campaign; a campaign that has started is refused (409) and nothing changes. */
export async function saveCampaign(db: SupabaseClient, id: unknown, input: CampaignInput): Promise<{ ok: true } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const usable = await listsUsable(db, input.listIds);
  if (usable !== true) return usable;
  const { data, error } = await db
    .from('email_campaigns')
    .update(columns(input))
    .eq('id', id)
    .in('state', [...EDITABLE_STATES])
    .select('id');
  if (error) return fail(500, GENERIC_FAILURE);
  if (Array.isArray(data) && data.length === 1) return { ok: true };
  const exists = await db.from('email_campaigns').select('id').eq('id', id).maybeSingle();
  if (exists.error) return fail(500, GENERIC_FAILURE);
  return exists.data ? fail(409, CAMPAIGN_MESSAGES.notEditable, 'not_editable') : fail(404, CAMPAIGN_MESSAGES.notFound);
}

// ---------------------------------------------------------------------------------------------------------
// The number, starting, scheduling, cancelling, stopping
// ---------------------------------------------------------------------------------------------------------

/** W4: the people who would be mailed now through any of the lists, each once (the database's own count). */
export async function audienceCount(db: SupabaseClient, listIds: string[], now: Date): Promise<{ ok: true; people: number } | Failure> {
  const { data, error } = await db.rpc('email_campaign_audience_count', { p_list_ids: listIds, p_now: now.toISOString() });
  if (error || typeof data !== 'number') return fail(500, GENERIC_FAILURE);
  return { ok: true, people: data };
}

async function storedContentFailure(db: SupabaseClient, id: string): Promise<Failure | null> {
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const errors = validateContent({ subject: found.campaign.subject, previewLine: found.campaign.previewLine, blocks: found.campaign.blocks });
  return errors.length > 0 ? { ...fail(422, errors[0]), code: 'content_invalid' } : null;
}

/**
 * The list selection the admin confirmed, as a send or a schedule request carries it (`listIds`): one to
 * MAX_CAMPAIGN_LISTS ids, repeats dropped. Anything else (missing, empty, not ids) is null: such a request is
 * refused (400), never sent without the check.
 */
export function readConfirmedLists(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CAMPAIGN_LISTS || !value.every(isUuid)) return null;
  return [...new Set(value.map((id) => id.toLowerCase()))];
}

/**
 * "Send now": the draft starts (who gets it is fixed now), only if the lists it holds are still exactly the
 * confirmed ones (`confirmedLists`; order does not matter). The comparison and the start are one database call
 * under the campaign's row lock (`email_campaign_start_confirmed`), so no save can land between them; a
 * different set answers 409 and nothing changes. Refused with no list or nobody.
 */
export async function startCampaign(
  db: SupabaseClient,
  id: unknown,
  confirmedLists: unknown,
  now: Date
): Promise<{ ok: true; people: number; already: boolean } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const expected = readConfirmedLists(confirmedLists);
  if (!expected) return fail(400, CAMPAIGN_MESSAGES.listsNotConfirmed, 'lists_not_confirmed');
  const invalid = await storedContentFailure(db, id);
  if (invalid) return invalid;
  const { data, error } = await db.rpc('email_campaign_start_confirmed', { p_campaign_id: id, p_expected_list_ids: expected, p_now: now.toISOString() });
  if (error || !data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) return codeFailure(data.code);
  return { ok: true, people: Number(data.people) || 0, already: data.started !== true };
}

/** Read a time given by a request: an ISO 8601 text with a time zone, or null. */
export function readTime(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** Schedule a draft, only if the lists it holds are still exactly the confirmed ones (as `startCampaign`). */
export async function scheduleCampaign(
  db: SupabaseClient,
  id: unknown,
  at: unknown,
  confirmedLists: unknown,
  now: Date
): Promise<{ ok: true; scheduled_at: string; people: number } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const expected = readConfirmedLists(confirmedLists);
  if (!expected) return fail(400, CAMPAIGN_MESSAGES.listsNotConfirmed, 'lists_not_confirmed');
  const when = readTime(at);
  if (!when) return fail(422, CAMPAIGN_MESSAGES.timeInvalid, 'time_invalid');
  const invalid = await storedContentFailure(db, id);
  if (invalid) return invalid;
  const { data, error } = await db.rpc('email_campaign_schedule_confirmed', {
    p_campaign_id: id,
    p_expected_list_ids: expected,
    p_at: when.toISOString(),
    p_now: now.toISOString(),
  });
  if (error || !data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) return codeFailure(data.code);
  return { ok: true, scheduled_at: String(data.scheduled_at), people: Number(data.people) || 0 };
}

export async function cancelCampaign(db: SupabaseClient, id: unknown, now: Date): Promise<{ ok: true; already: boolean } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const { data, error } = await db.rpc('email_campaign_cancel', { p_campaign_id: id, p_now: now.toISOString() });
  if (error || !data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) return codeFailure(data.code);
  return { ok: true, already: data.already === true };
}

/** "Stop the rest" (final). */
export async function stopCampaign(
  db: SupabaseClient,
  id: unknown,
  now: Date
): Promise<{ ok: true; already: boolean; cancelled: number; in_flight: number } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const { data, error } = await db.rpc('email_campaign_stop', { p_campaign_id: id, p_now: now.toISOString() });
  if (error || !data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) return codeFailure(data.code);
  return { ok: true, already: data.already === true, cancelled: Number(data.cancelled) || 0, in_flight: Number(data.in_flight) || 0 };
}

/** Progress and report: the database's answer, passed through with nothing recomputed. */
export async function campaignReport(db: SupabaseClient, id: unknown, now: Date): Promise<{ ok: true; report: Record<string, unknown> } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const { data, error } = await db.rpc('email_campaign_report', { p_campaign_id: id, p_now: now.toISOString() });
  if (error || !data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) return codeFailure(data.code);
  return { ok: true, report: data as Record<string, unknown> };
}

// ---------------------------------------------------------------------------------------------------------
// The daily limit
// ---------------------------------------------------------------------------------------------------------

export async function readDailyLimit(db: SupabaseClient): Promise<{ ok: true; daily_limit: number } | Failure> {
  const { data, error } = await db.from('email_settings').select('daily_limit').eq('id', true).maybeSingle();
  if (error || !data) return fail(500, GENERIC_FAILURE);
  return { ok: true, daily_limit: Number((data as { daily_limit: number }).daily_limit) };
}

export function readDailyLimitInput(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,7}$/.test(value.trim()) ? Number(value.trim()) : NaN;
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_DAILY_LIMIT ? n : null;
}

export async function setDailyLimit(db: SupabaseClient, value: unknown, now: Date): Promise<{ ok: true; daily_limit: number } | Failure> {
  const limit = readDailyLimitInput(value);
  if (limit === null) return fail(422, CAMPAIGN_MESSAGES.dailyLimitInvalid, 'daily_limit_invalid');
  const { data, error } = await db.rpc('email_settings_set_daily_limit', { p_daily_limit: limit, p_now: now.toISOString() });
  if (error || !data || data.ok !== true) return fail(500, GENERIC_FAILURE);
  return { ok: true, daily_limit: Number(data.daily_limit) };
}

// ---------------------------------------------------------------------------------------------------------
// The test send (W3)
// ---------------------------------------------------------------------------------------------------------

/** "Enviarme una prueba" of THIS campaign's stored content, to the signed-in admin's own address only. */
export async function testSendCampaign(
  db: SupabaseClient,
  host: CorreosHost,
  identity: AdminIdentity,
  id: unknown
): Promise<{ ok: true; to: string } | (Failure & { result?: TestSendResult['status'] })> {
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const content = campaignContent({ subject: found.campaign.subject, preheader: found.campaign.previewLine, content: { blocks: found.campaign.blocks } });
  const result = await sendTestEmail(host, identity, content);
  switch (result.status) {
    case 'sent':
      return { ok: true, to: result.to };
    case 'invalid':
      return { ...fail(422, result.errors[0] ?? GENERIC_FAILURE, 'content_invalid'), result: 'invalid' };
    case 'not_configured':
      return { ...fail(503, CAMPAIGN_MESSAGES.testNotConfigured, 'not_configured'), result: 'not_configured' };
    case 'refused':
      return fail(403, 'Solo administradores');
    default:
      return result.reason === 'missing_recipient'
        ? { ...fail(422, CAMPAIGN_MESSAGES.testNoAddress, 'missing_recipient'), result: 'not_sent' }
        : { ...fail(502, CAMPAIGN_MESSAGES.testNotSent, 'not_sent'), result: 'not_sent' };
  }
}
