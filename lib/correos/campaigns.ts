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
 *
 * Release 4, the A/B test:
 *   - A create or save may carry the A/B fields (`abtestOn`, `subjectB`, `previewLineB`, `blocksB`, `abtestShare`,
 *     `abtestWaitHours`). Without `abtestOn` in the request nothing about A/B is written (release 3's write). With
 *     `abtestOn: false` every B field is cleared and share and wait go back to 10 and 4. With `abtestOn: true`
 *     subject B is required, `blocksB` null means "same body as A", share is a whole 1..50 and wait a whole 1..72.
 *     A refusal stores nothing. A campaign that has started cannot change its A/B (nor anything else).
 *   - A scheduled campaign whose stored A/B is off cannot get one (`abtest_scheduled`, 409): its schedule must be
 *     cancelled first. Like the "has started" refusal, this is a condition of the update itself (the row must be a
 *     draft or already have A/B on), so a schedule that lands just before the save cannot be overtaken.
 *   - Starting now with an audience too small for two versions is refused (`ab_too_small`): nothing is sent.
 *     Release 5: scheduling such a campaign is refused the same way, counted before the schedule.
 *   - The hand pick (`pickWinner`) calls `email_campaign_abtest_pick` with the admin's profile id.
 *   - The test send and the preview take a version (A by default); B is refused for a campaign without A/B.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from './address';
import { campaignContent, campaignVersionContent, readVersion, storedBlocks, type CampaignVersion } from './campaign-message';
import { GENERIC_FAILURE } from './messages';
import { sendTestEmail, type TestSendResult } from './test-send';
import { cleanTextBody } from './rich';
import type { AdminIdentity, Block, Brand, ColumnSide, CorreosHost, EmailContent } from './types';
import { validateBlocks, validateContent } from './validate';

/** The refusal when a block of an unknown kind reaches saving (the checks refuse it first; this is the backstop). */
const UNKNOWN_BLOCK = 'Un bloque no es de ningún tipo que se reconozca.';

export type Failure = { ok: false; status: number; message: string; code?: string };
const fail = (status: number, message: string, code?: string): Failure => ({ ok: false, status, message, ...(code ? { code } : {}) });

export const MAX_CAMPAIGN_LISTS = 50;
export const MAX_SUBJECT_LENGTH = 300;
export const MAX_PREVIEW_LINE_LENGTH = 300;
export const CAMPAIGNS_PAGE_SIZE = 50;
export const MAX_DAILY_LIMIT = 1_000_000;

/** A/B (release 4): the share of the audience per test version (whole percent) and the wait in hours. */
export const ABTEST_SHARE = Object.freeze({ min: 1, max: 50, default: 10 });
export const ABTEST_WAIT_HOURS = Object.freeze({ min: 1, max: 72, default: 4 });
/**
 * The fewest people an A/B campaign can start with: two versions need at least one person each. The database's
 * own rule, kept equal by hand: `email_campaign_start` in
 * supabase/migrations/20261203200100_email_campaign_abtest_functions.sql:456 refuses `IF v_n = 1` with
 * `ab_too_small` (nobody at all, 0, is its separate `nobody` refusal). Used before a schedule (release 5).
 */
export const ABTEST_MIN_PEOPLE = 2;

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
  testNotConfigured: 'El envío de correos no está configurado en este ambiente.',
  testNotSent: 'No se pudo enviar la prueba. Inténtalo de nuevo en un momento.',
  testNoAddress: 'Tu cuenta no tiene una dirección de correo a la que enviar la prueba.',
  // Release 10: the test to a typed address.
  testAddressInvalid: 'Escribe una sola dirección de correo válida, sin nombre ni otras direcciones.',
  testAddressBlocked: 'Esa dirección está dada de baja o bloqueada en Correos: no se le envían correos, tampoco pruebas.',
  testAddressUnsupported: 'Aquí la prueba solo puede ir a tu propia dirección.',
  testOverCeiling: 'Ya enviaste 20 pruebas en la última hora. Espera un momento antes de enviar otra.',
  readFailed: 'No se pudieron leer las campañas. Inténtalo de nuevo en un momento.',
  // Release 4: the A/B test.
  abtestOnInvalid: 'Indica si la prueba A/B está activada o no.',
  abtestSubjectB: 'Con la prueba A/B activada, la versión B necesita su propio asunto.',
  abtestSubjectBTooLong: `El asunto de la versión B puede tener hasta ${MAX_SUBJECT_LENGTH} caracteres.`,
  abtestPreviewLineBInvalid: `La línea de vista previa de la versión B debe ser texto de hasta ${MAX_PREVIEW_LINE_LENGTH} caracteres.`,
  abtestBlocksBPrefix: 'Versión B: ',
  abtestShareInvalid: `El porcentaje de cada versión debe ser un número entero entre ${ABTEST_SHARE.min} y ${ABTEST_SHARE.max}.`,
  abtestWaitInvalid: `La espera debe ser un número entero de horas entre ${ABTEST_WAIT_HOURS.min} y ${ABTEST_WAIT_HOURS.max}.`,
  abtestLocked: 'No se puede cambiar el A/B de una campaña que ya empezó.',
  // The same sentence as the screens' AB_MESSAGES.scheduledNoAdd (a test keeps the two equal).
  abtestScheduledNoAdd: 'Esta campaña ya está programada. Para agregar una prueba A/B, cancela primero la programación.',
  abTooSmall: 'La audiencia es demasiado pequeña para una prueba A/B: cada versión necesita al menos una persona. Puedes enviarla sin A/B. No se envió nada.',
  versionInvalid: 'Elige la versión A o la versión B.',
  notAbtest: 'Esta campaña no tiene prueba A/B.',
  testNotAbtest: 'Esta campaña no tiene prueba A/B: no hay versión B que probar.',
  pickAlreadyDecided: 'Esta prueba A/B ya tiene una versión ganadora. No se puede elegir otra.',
  pickStopped: 'Esta campaña se detuvo: ya no se elige una versión ganadora.',
  pickNotStarted: 'La versión ganadora se puede elegir solo cuando la campaña ya empezó a enviarse.',
  pickClosed: 'Esta campaña ya terminó: ya no se elige una versión ganadora.',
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
  ab_too_small: () => fail(422, CAMPAIGN_MESSAGES.abTooSmall, 'ab_too_small'),
};

/** The plain message of each refusal of the hand pick (`email_campaign_abtest_pick`). */
const PICK_FAILURES: Record<string, () => Failure> = {
  campaign_not_found: () => fail(404, CAMPAIGN_MESSAGES.notFound, 'campaign_not_found'),
  not_abtest: () => fail(409, CAMPAIGN_MESSAGES.notAbtest, 'not_abtest'),
  already_decided: () => fail(409, CAMPAIGN_MESSAGES.pickAlreadyDecided, 'already_decided'),
  stopped: () => fail(409, CAMPAIGN_MESSAGES.pickStopped, 'stopped'),
  not_started: () => fail(409, CAMPAIGN_MESSAGES.pickNotStarted, 'not_started'),
  closed: () => fail(409, CAMPAIGN_MESSAGES.pickClosed, 'closed'),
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
  /** Release 4: A/B on, and the winner once decided ('A' | 'B'; null before). */
  abtest_on?: boolean;
  abtest_winner?: CampaignVersion | null;
}

export interface CampaignDetail extends CampaignListItem {
  previewLine: string;
  blocks: Block[];
  editable: boolean;
  /** Release 4, A/B as the form writes it. `blocksB` null: same body as A. Off: B fields null, share 10, wait 4. */
  abtestOn: boolean;
  subjectB: string | null;
  previewLineB: string | null;
  blocksB: Block[] | null;
  abtestShare: number;
  abtestWaitHours: number;
  /** The decision (written by the database only): how ('clicks' | 'opens' | 'tie' | 'nothing_to_compare' | 'hand'), by whom (hand), when. */
  abtest_decided_how: string | null;
  abtest_decided_by: string | null;
  abtest_decided_at: string | null;
}

const LIST_COLUMNS =
  'id, subject, state, target_list_ids, scheduled_at, send_started_at, completed_at, stopped_at, cancelled_at, cancel_reason, created_at, updated_at, abtest_on, abtest_winner';
const DETAIL_COLUMNS = `${LIST_COLUMNS}, preheader, content, subject_b, preheader_b, content_b, abtest_share, abtest_wait_hours, abtest_decided_how, abtest_decided_by, abtest_decided_at`;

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
  const { preheader, content, subject_b, preheader_b, content_b, abtest_share, abtest_wait_hours, ...rest } = row;
  const share = Number(abtest_share);
  const wait = Number(abtest_wait_hours);
  return {
    ...(rest as CampaignListItem),
    subject: typeof row.subject === 'string' ? row.subject : '',
    target_list_ids: Array.isArray(row.target_list_ids) ? row.target_list_ids : [],
    previewLine: typeof preheader === 'string' ? preheader : '',
    blocks: storedBlocks(content),
    editable: (EDITABLE_STATES as readonly string[]).includes(row.state),
    abtest_on: row.abtest_on === true,
    abtest_winner: readVersion(row.abtest_winner),
    abtestOn: row.abtest_on === true,
    subjectB: typeof subject_b === 'string' ? subject_b : null,
    previewLineB: typeof preheader_b === 'string' ? preheader_b : null,
    blocksB: content_b === null || content_b === undefined ? null : storedBlocks(content_b),
    abtestShare: Number.isInteger(share) && share >= ABTEST_SHARE.min ? share : ABTEST_SHARE.default,
    abtestWaitHours: Number.isInteger(wait) && wait >= ABTEST_WAIT_HOURS.min ? wait : ABTEST_WAIT_HOURS.default,
    abtest_decided_how: typeof row.abtest_decided_how === 'string' ? row.abtest_decided_how : null,
    abtest_decided_by: typeof row.abtest_decided_by === 'string' ? row.abtest_decided_by : null,
    abtest_decided_at: typeof row.abtest_decided_at === 'string' ? row.abtest_decided_at : null,
  };
}

/** The content of one version of a campaign read with `getCampaign` (B: null when the campaign has no A/B). */
function detailContent(c: CampaignDetail, version: CampaignVersion): EmailContent | null {
  if (version === 'A') return { subject: c.subject, previewLine: c.previewLine, blocks: c.blocks };
  if (!c.abtestOn) return null;
  return campaignVersionContent(
    { subject: c.subject, preheader: c.previewLine, content: { blocks: c.blocks }, subject_b: c.subjectB, preheader_b: c.previewLineB, content_b: c.blocksB ? { blocks: c.blocksB } : null },
    'B'
  );
}

export async function getCampaign(db: SupabaseClient, id: unknown): Promise<{ ok: true; campaign: CampaignDetail } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const { data, error } = await db.from('email_campaigns').select(DETAIL_COLUMNS).eq('id', id).maybeSingle();
  if (error) return fail(500, CAMPAIGN_MESSAGES.readFailed);
  if (!data) return fail(404, CAMPAIGN_MESSAGES.notFound);
  return { ok: true, campaign: toDetail(data as Record<string, any>) };
}

/**
 * The stored content of a campaign as the template draws it; `version` 'B' (release 4) gives version B's subject,
 * preview line and body (A's body when "same body"). B of a campaign without A/B: 409; another value: 422.
 */
export async function getCampaignContent(
  db: SupabaseClient,
  id: unknown,
  version: unknown = 'A'
): Promise<{ ok: true; content: EmailContent; state: CampaignState; version: CampaignVersion } | Failure> {
  const which = readVersion(version ?? 'A');
  if (!which) return fail(422, CAMPAIGN_MESSAGES.versionInvalid, 'version_invalid');
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const content = detailContent(found.campaign, which);
  if (!content) return fail(409, CAMPAIGN_MESSAGES.notAbtest, 'not_abtest');
  return { ok: true, content, state: found.campaign.state, version: which };
}

// ---------------------------------------------------------------------------------------------------------
// Writing a draft
// ---------------------------------------------------------------------------------------------------------

export interface CampaignInput {
  subject: string;
  previewLine: string;
  blocks: Block[];
  listIds: string[];
  /**
   * Release 4. Absent: the request said nothing about A/B and nothing about it is written. Present: every A/B
   * field below is present too (off: B cleared, share and wait at their defaults).
   */
  abtestOn?: boolean;
  subjectB?: string | null;
  previewLineB?: string | null;
  /** null: same body as A. */
  blocksB?: Block[] | null;
  abtestShare?: number;
  abtestWaitHours?: number;
}

/** A whole number in [min, max] (a number, or a text of digits), the default when absent, else null. */
function wholeIn(value: unknown, bounds: { min: number; max: number; default: number }): number | null {
  if (value === undefined || value === null) return bounds.default;
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\s*\d{1,3}\s*$/.test(value) ? Number(value.trim()) : NaN;
  return Number.isSafeInteger(n) && n >= bounds.min && n <= bounds.max ? n : null;
}

/** The A/B part of a create or save request (release 4): the fields to merge into the input, and the refusals. */
function parseAbtest(value: Record<string, unknown>, brand: Brand | null): { fields: Partial<CampaignInput>; errors: string[] } {
  if (value.abtestOn === undefined) return { fields: {}, errors: [] };
  if (typeof value.abtestOn !== 'boolean') return { fields: {}, errors: [CAMPAIGN_MESSAGES.abtestOnInvalid] };
  const off: Partial<CampaignInput> = {
    abtestOn: false,
    subjectB: null,
    previewLineB: null,
    blocksB: null,
    abtestShare: ABTEST_SHARE.default,
    abtestWaitHours: ABTEST_WAIT_HOURS.default,
  };
  if (value.abtestOn === false) return { fields: off, errors: [] };

  const errors: string[] = [];
  const subjectB = typeof value.subjectB === 'string' ? value.subjectB.trim() : '';
  if (!subjectB) errors.push(CAMPAIGN_MESSAGES.abtestSubjectB);
  else if (subjectB.length > MAX_SUBJECT_LENGTH) errors.push(CAMPAIGN_MESSAGES.abtestSubjectBTooLong);
  const rawLine = value.previewLineB === undefined || value.previewLineB === null ? '' : value.previewLineB;
  const previewLineB = typeof rawLine === 'string' ? rawLine.trim() : null;
  if (previewLineB === null || previewLineB.length > MAX_PREVIEW_LINE_LENGTH) errors.push(CAMPAIGN_MESSAGES.abtestPreviewLineBInvalid);
  let blocksB: Block[] | null = null;
  if (value.blocksB !== undefined && value.blocksB !== null) {
    const blockErrors = validateBlocks(value.blocksB, brand);
    if (blockErrors.length > 0) errors.push(...blockErrors.map((e) => `${CAMPAIGN_MESSAGES.abtestBlocksBPrefix}${e}`));
    else {
      blocksB = cleanBlocks(value.blocksB as Block[]);
      if (!blocksB) errors.push(`${CAMPAIGN_MESSAGES.abtestBlocksBPrefix}${UNKNOWN_BLOCK}`);
      // What is about to be stored passes the same checks (release 8, fix round 1): cleaning normalises links.
      else errors.push(...validateBlocks(blocksB, brand).map((e) => `${CAMPAIGN_MESSAGES.abtestBlocksBPrefix}${e}`));
    }
  }
  const share = wholeIn(value.abtestShare, ABTEST_SHARE);
  if (share === null) errors.push(CAMPAIGN_MESSAGES.abtestShareInvalid);
  const wait = wholeIn(value.abtestWaitHours, ABTEST_WAIT_HOURS);
  if (wait === null) errors.push(CAMPAIGN_MESSAGES.abtestWaitInvalid);
  if (errors.length > 0) return { fields: {}, errors };
  return {
    fields: { abtestOn: true, subjectB, previewLineB: previewLineB as string, blocksB, abtestShare: share as number, abtestWaitHours: wait as number },
    errors: [],
  };
}

/**
 * The request body of a create or a save: `{ subject, previewLine, blocks, listIds }`. Every field is required
 * (the screen always sends the whole draft); `listIds` may be empty while writing. Plain Spanish refusals.
 */
export function parseCampaignInput(body: unknown, brand: Brand | null): { ok: true; input: CampaignInput } | (Failure & { errors?: string[] }) {
  const value = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const subject = typeof value.subject === 'string' ? value.subject.trim() : value.subject;
  const previewLine = value.previewLine === undefined || value.previewLine === null ? '' : value.previewLine;
  const content = { subject, previewLine: typeof previewLine === 'string' ? previewLine.trim() : previewLine, blocks: value.blocks };
  const errors = validateContent(content, brand);
  if (typeof subject === 'string' && subject.length > MAX_SUBJECT_LENGTH) errors.push(CAMPAIGN_MESSAGES.subjectTooLong);
  if (typeof content.previewLine === 'string' && content.previewLine.length > MAX_PREVIEW_LINE_LENGTH) errors.push(CAMPAIGN_MESSAGES.previewLineTooLong);

  const rawLists = value.listIds === undefined ? [] : value.listIds;
  let listIds: string[] | null = null;
  if (Array.isArray(rawLists) && rawLists.length <= MAX_CAMPAIGN_LISTS && rawLists.every(isUuid)) {
    listIds = [...new Set(rawLists.map((id) => id.toLowerCase()))];
  }
  if (!listIds) errors.push(CAMPAIGN_MESSAGES.listsInvalid);

  const abtest = parseAbtest(value, brand);
  errors.push(...abtest.errors);

  const blocks = errors.length > 0 ? null : cleanBlocks(value.blocks as Block[]);
  if (errors.length === 0 && !blocks) errors.push(UNKNOWN_BLOCK);
  // Release 8, fix round 1: the cleaned blocks are what is stored (links in `safeUrl`'s normalised form), so they
  // must pass the same checks themselves; if not, nothing is stored and the block's own message is answered.
  if (errors.length === 0 && blocks) errors.push(...validateBlocks(blocks, brand));
  if (errors.length > 0 || !blocks) return { ...fail(422, errors[0]), errors };
  return {
    ok: true,
    input: {
      subject: subject as string,
      previewLine: content.previewLine as string,
      blocks,
      listIds: listIds as string[],
      ...abtest.fields,
    },
  };
}

/** A side of a two-column block with exactly its allowed parts and keys (nothing else a request carried). */
function cleanSide(side: ColumnSide | undefined): ColumnSide {
  const out: ColumnSide = {};
  if (!side || typeof side !== 'object') return out;
  if (side.picture && typeof side.picture === 'object') {
    const { url, description, link } = side.picture;
    out.picture = { url: String(url).trim(), description: String(description).trim(), ...(typeof link === 'string' && link.trim() ? { link: link.trim() } : {}) };
  }
  if (side.text !== undefined && side.text !== null) out.text = cleanTextBody(side.text);
  if (side.button && typeof side.button === 'object') out.button = { label: String(side.button.label).trim(), link: String(side.button.link).trim() };
  return out;
}

/** The background key of a block that takes one, kept only when it is a key (absent or `null`: the sheet). */
function cleanBackground(background: unknown): { background?: string } {
  return typeof background === 'string' ? { background } : {};
}

/**
 * Only the known fields of each block are stored (nothing else a request carried). Runs after `validateBlocks`
 * passed; still, a block of an unknown kind is refused (null), never stored and never turned into another kind.
 */
export function cleanBlocks(blocks: Block[]): Block[] | null {
  const out: Block[] = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (!block || typeof block !== 'object') return null;
    if (block.kind === 'text') {
      out.push({ kind: 'text', ...(typeof block.title === 'string' && block.title.trim() ? { title: block.title } : {}), body: cleanTextBody(block.body), ...cleanBackground(block.background) });
    } else if (block.kind === 'picture') {
      out.push({ kind: 'picture', url: block.url.trim(), description: block.description.trim(), ...(block.link && block.link.trim() ? { link: block.link.trim() } : {}) });
    } else if (block.kind === 'button') {
      out.push({ kind: 'button', label: block.label.trim(), link: block.link.trim(), ...cleanBackground(block.background) });
    } else if (block.kind === 'columns') {
      out.push({ kind: 'columns', left: cleanSide(block.left), right: cleanSide(block.right), ...cleanBackground(block.background) });
    } else if (block.kind === 'divider') {
      out.push({ kind: 'divider' });
    } else if (block.kind === 'spacer') {
      out.push({ kind: 'spacer', height: block.height });
    } else if (block.kind === 'header-picture') {
      out.push({ kind: 'header-picture', url: block.url.trim(), description: block.description.trim() });
    } else if (block.kind === 'highlight') {
      out.push({ kind: 'highlight', body: cleanTextBody(block.body), ...cleanBackground(block.background) });
    } else {
      return null;
    }
  }
  return out;
}

async function listsUsable(db: SupabaseClient, ids: string[]): Promise<true | Failure> {
  if (ids.length === 0) return true;
  const { data, error } = await db.from('email_lists').select('id, archived_at').in('id', ids);
  if (error) return fail(500, GENERIC_FAILURE);
  const live = new Set(((data ?? []) as { id: string; archived_at: string | null }[]).filter((l) => !l.archived_at).map((l) => l.id.toLowerCase()));
  return ids.every((id) => live.has(id)) ? true : fail(422, CAMPAIGN_MESSAGES.listMissing);
}

function columns(input: CampaignInput) {
  const base = { subject: input.subject, preheader: input.previewLine, content: { blocks: input.blocks }, target_list_ids: input.listIds };
  if (input.abtestOn === undefined) return base;
  return {
    ...base,
    abtest_on: input.abtestOn,
    subject_b: input.abtestOn ? (input.subjectB ?? null) : null,
    preheader_b: input.abtestOn ? (input.previewLineB ?? null) : null,
    content_b: input.abtestOn && input.blocksB ? { blocks: input.blocksB } : null,
    abtest_share: input.abtestShare ?? ABTEST_SHARE.default,
    abtest_wait_hours: input.abtestWaitHours ?? ABTEST_WAIT_HOURS.default,
  };
}

/** The database's own refusal of an A/B change on a campaign that started (trigger `email_campaigns_abtest_guard`). */
function abtestLockedError(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.includes('abtest_locked');
}

/** Whether the A/B part of an input differs from what a campaign row holds. */
function abtestDiffers(input: CampaignInput, row: Record<string, any>): boolean {
  if (input.abtestOn === undefined) return false;
  const stored = columns({ ...input, subject: '', previewLine: '', blocks: [], listIds: [] }) as Record<string, unknown>;
  return ['abtest_on', 'subject_b', 'preheader_b', 'content_b', 'abtest_share', 'abtest_wait_hours'].some(
    (key) => JSON.stringify(stored[key] ?? null) !== JSON.stringify(row[key] ?? null)
  );
}

export async function createCampaign(db: SupabaseClient, input: CampaignInput, adminId: string): Promise<{ ok: true; id: string } | Failure> {
  const usable = await listsUsable(db, input.listIds);
  if (usable !== true) return usable;
  const { data, error } = await db
    .from('email_campaigns')
    .insert({ ...columns(input), created_by: adminId })
    .select('id')
    .single();
  if (error && abtestLockedError(error)) return fail(409, CAMPAIGN_MESSAGES.abtestLocked, 'abtest_locked');
  if (error || !data) return fail(500, GENERIC_FAILURE);
  return { ok: true, id: (data as { id: string }).id };
}

/**
 * Save a draft or a scheduled campaign; a campaign that has started is refused (409) and nothing changes. A save
 * that turns the A/B test on matches only a draft or a campaign whose A/B is already on: a scheduled campaign
 * without A/B is refused (409, `abtest_scheduled`) and nothing changes.
 */
export async function saveCampaign(db: SupabaseClient, id: unknown, input: CampaignInput): Promise<{ ok: true } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const usable = await listsUsable(db, input.listIds);
  if (usable !== true) return usable;
  let update = db
    .from('email_campaigns')
    .update(columns(input))
    .eq('id', id)
    .in('state', [...EDITABLE_STATES]);
  // Part of the update's own filter, so it holds against a schedule made in between (another tab, another admin).
  if (input.abtestOn === true) update = update.or('state.eq.draft,abtest_on.is.true');
  const { data, error } = await update.select('id');
  if (error && abtestLockedError(error)) return fail(409, CAMPAIGN_MESSAGES.abtestLocked, 'abtest_locked');
  if (error) return fail(500, GENERIC_FAILURE);
  if (Array.isArray(data) && data.length === 1) return { ok: true };
  const columnsRead = input.abtestOn === undefined ? 'id, state' : 'id, state, abtest_on, subject_b, preheader_b, content_b, abtest_share, abtest_wait_hours';
  const exists = await db.from('email_campaigns').select(columnsRead).eq('id', id).maybeSingle();
  if (exists.error) return fail(500, GENERIC_FAILURE);
  if (!exists.data) return fail(404, CAMPAIGN_MESSAGES.notFound);
  // Still editable, so the row was left out by the A/B condition: it was scheduled without A/B when the save ran.
  const state = (exists.data as { state?: unknown }).state;
  if (input.abtestOn === true && (EDITABLE_STATES as readonly unknown[]).includes(state)) {
    return fail(409, CAMPAIGN_MESSAGES.abtestScheduledNoAdd, 'abtest_scheduled');
  }
  // Started: nothing changes. When the request also changes the A/B, the refusal says so (A3).
  if (abtestDiffers(input, exists.data as Record<string, any>)) return fail(409, CAMPAIGN_MESSAGES.abtestLocked, 'abtest_locked');
  return fail(409, CAMPAIGN_MESSAGES.notEditable, 'not_editable');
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

async function storedContentFailure(db: SupabaseClient, id: string, brand: Brand): Promise<Failure | null> {
  const checked = await checkStoredContent(db, id, brand);
  return checked.ok === false ? checked : null;
}

/** The stored content can be drawn (as `storedContentFailure`); answers whether the stored A/B test is on. */
async function checkStoredContent(db: SupabaseClient, id: string, brand: Brand): Promise<{ ok: true; abtestOn: boolean } | Failure> {
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const errors = validateContent({ subject: found.campaign.subject, previewLine: found.campaign.previewLine, blocks: found.campaign.blocks }, brand);
  if (errors.length > 0) return { ...fail(422, errors[0]), code: 'content_invalid' };
  // Release 4: an A/B campaign starts only if version B can be drawn too.
  if (found.campaign.abtestOn) {
    const b = detailContent(found.campaign, 'B');
    if (!b) return { ...fail(422, CAMPAIGN_MESSAGES.abtestSubjectB), code: 'content_invalid' };
    const bErrors = validateContent(b, brand);
    if (bErrors.length > 0) return { ...fail(422, `${CAMPAIGN_MESSAGES.abtestBlocksBPrefix}${bErrors[0]}`), code: 'content_invalid' };
  }
  return { ok: true, abtestOn: found.campaign.abtestOn === true };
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
  now: Date,
  brand: Brand
): Promise<{ ok: true; people: number; already: boolean } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const expected = readConfirmedLists(confirmedLists);
  if (!expected) return fail(400, CAMPAIGN_MESSAGES.listsNotConfirmed, 'lists_not_confirmed');
  const invalid = await storedContentFailure(db, id, brand);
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

/**
 * Schedule a draft, only if the lists it holds are still exactly the confirmed ones (as `startCampaign`).
 *
 * Release 5: a campaign whose stored A/B test is on is first counted the way the screen's recount does
 * (`audienceCount` over the confirmed lists, as the `destinatarios` route), and refused with the start's own
 * `ab_too_small` (422) when fewer than ABTEST_MIN_PEOPLE but somebody (nobody is the database's `nobody`). Without
 * this, a direct request could schedule it and the timer would refuse it every minute while it stayed scheduled. A
 * count that fails refuses too (the stricter reading). No database change: the schedule function itself does not
 * know the A/B rule, so a test switched on between this count and the schedule is not covered here (the save path
 * refuses turning A/B on for a scheduled campaign, `abtest_scheduled`).
 */
export async function scheduleCampaign(
  db: SupabaseClient,
  id: unknown,
  at: unknown,
  confirmedLists: unknown,
  now: Date,
  brand: Brand
): Promise<{ ok: true; scheduled_at: string; people: number } | Failure> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const expected = readConfirmedLists(confirmedLists);
  if (!expected) return fail(400, CAMPAIGN_MESSAGES.listsNotConfirmed, 'lists_not_confirmed');
  const when = readTime(at);
  if (!when) return fail(422, CAMPAIGN_MESSAGES.timeInvalid, 'time_invalid');
  const stored = await checkStoredContent(db, id, brand);
  if (stored.ok === false) return stored;
  if (stored.abtestOn) {
    const counted = await audienceCount(db, expected, now);
    if (counted.ok === false) return counted;
    if (counted.people > 0 && counted.people < ABTEST_MIN_PEOPLE) return codeFailure('ab_too_small');
  }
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

/**
 * The hand pick (release 4, C8): an admin picks the winner of a started A/B campaign before the automatic
 * decision. `adminId` is the signed-in admin's profile id (the route passes it; never from the request).
 */
export async function pickWinner(
  db: SupabaseClient,
  id: unknown,
  version: unknown,
  adminId: string,
  now: Date
): Promise<{ ok: true; winner: CampaignVersion; how: 'hand'; rest_released: number; campaign_state: string } | (Failure & { winner?: CampaignVersion; how?: string })> {
  if (!isUuid(id)) return fail(404, CAMPAIGN_MESSAGES.notFound);
  const which = typeof version === 'string' && (version === 'A' || version === 'B') ? version : null;
  if (!which) return fail(422, CAMPAIGN_MESSAGES.versionInvalid, 'version_invalid');
  if (!adminId) return fail(403, 'Solo administradores');
  const { data, error } = await db.rpc('email_campaign_abtest_pick', { p_campaign_id: id, p_version: which, p_admin_id: adminId, p_now: now.toISOString() });
  if (error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' && message.includes('version_invalid') ? fail(422, CAMPAIGN_MESSAGES.versionInvalid, 'version_invalid') : fail(500, GENERIC_FAILURE);
  }
  if (!data) return fail(500, GENERIC_FAILURE);
  if (data.ok !== true) {
    const make = typeof data.code === 'string' ? PICK_FAILURES[data.code] : undefined;
    if (!make) return fail(500, GENERIC_FAILURE);
    const refusal = make();
    const winner = readVersion(data.winner);
    return data.code === 'already_decided' && winner ? { ...refusal, winner, how: typeof data.how === 'string' ? data.how : undefined } : refusal;
  }
  const winner = readVersion(data.winner) ?? which;
  return { ok: true, winner, how: 'hand', rest_released: Number(data.rest_released) || 0, campaign_state: String(data.campaign_state ?? '') };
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

/**
 * "Enviarme una prueba" of THIS campaign's stored content. Release 4 (A6): `version` 'B' sends version B (its
 * subject, its body or A's when "same body"); B of a campaign without A/B is refused (409). A by default.
 * Release 10: `request.to` absent sends to the signed-in admin's own address; present, it must be exactly one
 * typed address and passes every safeguard of `sendTestEmail` (blocked or unsubscribed, the host's own rule, the
 * ceiling of 20 per hour). The test is recorded with this campaign's id. No send row, no state change, not counted
 * against the daily limit.
 */
export async function testSendCampaign(
  db: SupabaseClient,
  host: CorreosHost,
  identity: AdminIdentity,
  id: unknown,
  version: unknown = 'A',
  request: { to?: unknown } = {}
): Promise<{ ok: true; to: string; version: CampaignVersion } | (Failure & { result?: TestSendResult['status']; retryAfterSeconds?: number })> {
  const which = readVersion(version ?? 'A');
  if (!which) return fail(422, CAMPAIGN_MESSAGES.versionInvalid, 'version_invalid');
  const found = await getCampaign(db, id);
  if (found.ok === false) return found;
  const content =
    which === 'A'
      ? campaignContent({ subject: found.campaign.subject, preheader: found.campaign.previewLine, content: { blocks: found.campaign.blocks } })
      : detailContent(found.campaign, 'B');
  if (!content) return found.campaign.abtestOn ? fail(422, CAMPAIGN_MESSAGES.abtestSubjectB, 'content_invalid') : fail(409, CAMPAIGN_MESSAGES.testNotAbtest, 'not_abtest');
  const typed = request && Object.prototype.hasOwnProperty.call(request, 'to') ? { to: request.to } : {};
  const result = await sendTestEmail(db, host, identity, content, { ...typed, campaignId: found.campaign.id });
  switch (result.status) {
    case 'sent':
      return { ok: true, to: result.to, version: which };
    case 'invalid':
      return { ...fail(422, result.errors[0] ?? GENERIC_FAILURE, 'content_invalid'), result: 'invalid' };
    case 'not_configured':
      return { ...fail(503, CAMPAIGN_MESSAGES.testNotConfigured, 'not_configured'), result: 'not_configured' };
    case 'refused':
      return fail(403, 'Solo administradores');
    case 'address_invalid':
      return { ...fail(422, CAMPAIGN_MESSAGES.testAddressInvalid, 'address_invalid'), result: 'address_invalid' };
    case 'address_blocked':
      return { ...fail(422, CAMPAIGN_MESSAGES.testAddressBlocked, 'address_blocked'), result: 'address_blocked' };
    case 'typed_address_unsupported':
      return { ...fail(422, CAMPAIGN_MESSAGES.testAddressUnsupported, 'typed_address_unsupported'), result: 'typed_address_unsupported' };
    case 'over_ceiling':
      return { ...fail(429, CAMPAIGN_MESSAGES.testOverCeiling, 'over_ceiling'), result: 'over_ceiling', retryAfterSeconds: result.retryAfterSeconds };
    default:
      return result.reason === 'missing_recipient'
        ? { ...fail(422, CAMPAIGN_MESSAGES.testNoAddress, 'missing_recipient'), result: 'not_sent' }
        : { ...fail(502, CAMPAIGN_MESSAGES.testNotSent, 'not_sent'), result: 'not_sent' };
  }
}
