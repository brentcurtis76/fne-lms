/**
 * The logic of the campaign screens (release 3), kept apart from the pages so that it can be tested alone and
 * runs in the browser: the state words, the blocks and their up and down moves, which server refusal belongs
 * beside which field, the Chile time of a schedule, and the numbers of the progress and the report.
 *
 * Every number shown comes from the routes. The only arithmetic here is the percentages of the report, and a
 * percentage with nothing to divide by is «—».
 */
import type { Block, ColumnSide, TextBody } from '../../lib/correos/types';
import { openTextBody } from '../../lib/correos/validate';
import { emptyRich, hasText } from './rich-convert';

// ---------------------------------------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------------------------------------

export type CampaignState = 'draft' | 'scheduled' | 'sending' | 'sent' | 'sent_with_errors' | 'stopped' | 'cancelled';
export type CancelReason = 'by_admin' | 'nobody' | null;
export type BadgeToneName = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'accent';

const STATE_WORDS: Record<CampaignState, string> = {
  draft: 'Borrador',
  scheduled: 'Programada',
  sending: 'Enviándose',
  sent: 'Enviada',
  sent_with_errors: 'Enviada con errores',
  stopped: 'Detenida',
  cancelled: 'Cancelada',
};

const STATE_TONES: Record<CampaignState, BadgeToneName> = {
  draft: 'neutral',
  scheduled: 'info',
  sending: 'accent',
  sent: 'success',
  sent_with_errors: 'warning',
  stopped: 'neutral',
  cancelled: 'neutral',
};

/** The word for a campaign's state; a campaign cancelled because nobody could be mailed says so. */
export function stateWord(state: string, cancelReason: CancelReason = null): string {
  if (state === 'cancelled' && cancelReason === 'nobody') return 'Cancelada: no había nadie a quien enviar';
  return STATE_WORDS[state as CampaignState] ?? 'Estado desconocido';
}

export function stateTone(state: string): BadgeToneName {
  return STATE_TONES[state as CampaignState] ?? 'neutral';
}

export const EDITABLE: readonly string[] = ['draft', 'scheduled'];
export const STARTED: readonly string[] = ['sending', 'sent', 'sent_with_errors', 'stopped'];
export const FINISHED: readonly string[] = ['sent', 'sent_with_errors', 'stopped', 'cancelled'];

/** Where a campaign of the list leads: its content while it can be written, else its progress or its report. */
export function campaignHref(id: string, state: string): string {
  const base = `/admin/correos/campanas/${id}`;
  if (state === 'scheduled' || state === 'sending') return `${base}/progreso`;
  if (state === 'sent' || state === 'sent_with_errors' || state === 'stopped') return `${base}/informe`;
  return base;
}

/** The tabs of one campaign, by its state. */
export type CampaignTab = 'contenido' | 'vista-previa' | 'envio' | 'progreso' | 'informe';

export function campaignTabs(state: string): CampaignTab[] {
  if (state === 'draft') return ['contenido', 'vista-previa', 'envio'];
  if (state === 'scheduled') return ['contenido', 'vista-previa', 'progreso'];
  if (state === 'cancelled') return ['contenido', 'vista-previa'];
  return ['contenido', 'vista-previa', 'progreso', 'informe'];
}

export const TAB_LABELS: Record<CampaignTab, string> = {
  contenido: 'Contenido',
  'vista-previa': 'Vista previa',
  envio: 'Listas y envío',
  progreso: 'Progreso',
  informe: 'Informe',
};

export function tabHref(id: string, tab: CampaignTab): string {
  return tab === 'contenido' ? `/admin/correos/campanas/${id}` : `/admin/correos/campanas/${id}/${tab}`;
}

// ---------------------------------------------------------------------------------------------------------
// Dates in Chile time
// ---------------------------------------------------------------------------------------------------------

export const CHILE_ZONE = 'America/Santiago';

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallOf(instant: number): WallParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CHILE_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? NaN);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute') };
}

/** Minutes Chile is ahead of UTC at that instant (negative: -180 in summer, -240 in winter). */
function chileOffsetMinutes(instant: number): number {
  const wall = wallOf(instant);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  return Math.round((asUtc - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export type ChileTimeResult = { ok: true; iso: string; instant: Date } | { ok: false; message: string };

export const TIME_MESSAGES = {
  invalid: 'Escribe una fecha y una hora válidas.',
  gap: 'Esa hora no existe en Chile ese día por el cambio de horario. Elige otra hora.',
  past: 'Elige una fecha y hora que todavía no hayan pasado.',
} as const;

/**
 * A date (`YYYY-MM-DD`) and a time (`HH:mm`) typed in Chile time, as an exact instant with its zone
 * (`2026-12-01T09:00:00-03:00`). A time that does not exist that day (the clock jumps forward) is refused;
 * a time that happens twice (the clock goes back) is the first of the two.
 */
export function chileTimeToInstant(date: string, time: string): ChileTimeResult {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return { ok: false, message: TIME_MESSAGES.invalid };
  const wanted: WallParts = { year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2] };
  if (wanted.month < 1 || wanted.month > 12 || wanted.day < 1 || wanted.day > 31 || wanted.hour > 23 || wanted.minute > 59) {
    return { ok: false, message: TIME_MESSAGES.invalid };
  }
  const asUtc = Date.UTC(wanted.year, wanted.month - 1, wanted.day, wanted.hour, wanted.minute);
  const check = new Date(asUtc);
  if (check.getUTCDate() !== wanted.day || check.getUTCMonth() !== wanted.month - 1) return { ok: false, message: TIME_MESSAGES.invalid };

  const offsets = new Set([chileOffsetMinutes(asUtc - 36 * 3_600_000), chileOffsetMinutes(asUtc), chileOffsetMinutes(asUtc + 36 * 3_600_000)]);
  const matches = [...offsets]
    .map((offset) => ({ offset, instant: asUtc - offset * 60_000 }))
    .filter(({ instant }) => {
      const wall = wallOf(instant);
      return wall.year === wanted.year && wall.month === wanted.month && wall.day === wanted.day && wall.hour === wanted.hour && wall.minute === wanted.minute;
    })
    .sort((a, b) => a.instant - b.instant);
  if (matches.length === 0) return { ok: false, message: TIME_MESSAGES.gap };
  const { offset, instant } = matches[0];
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const iso = `${date.trim()}T${time.trim()}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return { ok: true, iso, instant: new Date(instant) };
}

/** «1 dic 2026, 09:00», in Chile time. */
export function formatChileDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '—';
  const day = at.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: CHILE_ZONE });
  const wall = wallOf(at.getTime());
  return `${day}, ${pad(wall.hour)}:${pad(wall.minute)}`;
}

/** Today's date in Chile (`YYYY-MM-DD`), the earliest a schedule can pick. */
export function chileToday(now: Date = new Date()): string {
  const wall = wallOf(now.getTime());
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

/** The moment that matters for a campaign in the list, with what it is. */
export function campaignWhen(campaign: {
  state: string;
  scheduled_at: string | null;
  send_started_at: string | null;
  completed_at: string | null;
  stopped_at: string | null;
  cancelled_at: string | null;
  updated_at: string;
}): string {
  switch (campaign.state) {
    case 'scheduled':
      return `Programada para el ${formatChileDateTime(campaign.scheduled_at)}`;
    case 'sending':
      return `Empezó el ${formatChileDateTime(campaign.send_started_at)}`;
    case 'sent':
    case 'sent_with_errors':
      return `Terminó el ${formatChileDateTime(campaign.completed_at ?? campaign.send_started_at)}`;
    case 'stopped':
      return `Detenida el ${formatChileDateTime(campaign.stopped_at)}`;
    case 'cancelled':
      return `Cancelada el ${formatChileDateTime(campaign.cancelled_at)}`;
    default:
      return `Editada el ${formatChileDateTime(campaign.updated_at)}`;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------------------

/** A block on the screen carries a key of its own so React keeps each block's fields through a move. */
export type EditorBlock = Block & { key: string };

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `bloque-${keyCounter}`;
}

export function newBlock(kind: Block['kind']): EditorBlock {
  if (kind === 'text') return { kind: 'text', title: '', body: emptyRich(), key: nextKey() };
  if (kind === 'picture') return { kind: 'picture', url: '', description: '', link: '', key: nextKey() };
  if (kind === 'columns') return { kind: 'columns', left: {}, right: {}, key: nextKey() };
  if (kind === 'divider') return { kind: 'divider', key: nextKey() };
  if (kind === 'spacer') return { kind: 'spacer', height: 'medium', key: nextKey() };
  if (kind === 'header-picture') return { kind: 'header-picture', url: '', description: '', key: nextKey() };
  if (kind === 'highlight') return { kind: 'highlight', body: emptyRich(), key: nextKey() };
  return { kind: 'button', label: '', link: '', key: nextKey() };
}

/** A block's background key, kept only when it is one (absent or `null`: the sheet). */
function background(value: unknown): { background?: string } {
  return typeof value === 'string' ? { background: value } : {};
}

/**
 * A copy of one side of a two-column block for the screen: its picture, text and button, each only when present.
 * With `openText`, an old symbol-string text opens as a rich body (as a text block does).
 */
function copySide(side: ColumnSide | undefined, openText = false): ColumnSide {
  const out: ColumnSide = {};
  if (!side || typeof side !== 'object') return out;
  if (side.picture) {
    out.picture = { url: side.picture.url, description: side.picture.description, ...(side.picture.link && side.picture.link.trim() ? { link: side.picture.link } : {}) };
  }
  if (side.text !== undefined && side.text !== null) out.text = openText ? openTextBody(side.text) : side.text;
  if (side.button) out.button = { label: side.button.label, link: side.button.link };
  return out;
}

const blank = (value: string | undefined) => !value || !value.trim();

/**
 * One side of a two-column block as it is stored: a part the admin left empty (a picture with no address, no
 * description and no link; a text with no visible word; a button with no label and no link) is LEFT OUT, because
 * the server refuses a present but empty part. A part that is only partly filled is sent, so the server says what
 * is missing beside it.
 */
function storeSide(side: ColumnSide | undefined): ColumnSide {
  const out: ColumnSide = {};
  if (!side || typeof side !== 'object') return out;
  const picture = side.picture;
  if (picture && !(blank(picture.url) && blank(picture.description) && blank(picture.link))) {
    out.picture = { url: picture.url, description: picture.description, ...(picture.link && picture.link.trim() ? { link: picture.link } : {}) };
  }
  if (side.text !== undefined && side.text !== null && hasText(side.text)) out.text = side.text;
  const button = side.button;
  if (button && !(blank(button.label) && blank(button.link))) out.button = { label: button.label, link: button.link };
  return out;
}

/**
 * Stored blocks as the screen's blocks: a branch per kind, so that every kind and every field comes through
 * (release 8: a kind the screen does not know is carried as it is, never turned into another kind).
 *
 * `openText` (release 8, part 8d2, scenario T7; the campaign editor passes it): a text body written before
 * release 8 (a symbol string) opens as the rich body `stringToRich` gives, so the editor shows it formatted and
 * a save from the editor stores the rich form; nothing is stored until the admin saves. An old string that the
 * rich body's limits would refuse stays a string (`openTextBody`, fix round 1): it is saved back unchanged and the
 * editor says why it is not formatted. Without the option (the send step's save of the lists) every body is
 * carried exactly as stored.
 */
export function toEditorBlocks(blocks: Block[], options: { openText?: boolean } = {}): EditorBlock[] {
  const open = options.openText === true;
  const body = (value: TextBody): TextBody => (open ? openTextBody(value) : value);
  return blocks.map((block): EditorBlock => {
    if (block.kind === 'text') return { kind: 'text', title: block.title ?? '', body: body(block.body), ...background(block.background), key: nextKey() };
    if (block.kind === 'picture') return { kind: 'picture', url: block.url, description: block.description, link: block.link ?? '', key: nextKey() };
    if (block.kind === 'button') return { kind: 'button', label: block.label, link: block.link, ...background(block.background), key: nextKey() };
    if (block.kind === 'columns') return { kind: 'columns', left: copySide(block.left, open), right: copySide(block.right, open), ...background(block.background), key: nextKey() };
    if (block.kind === 'divider') return { kind: 'divider', key: nextKey() };
    if (block.kind === 'spacer') return { kind: 'spacer', height: block.height, key: nextKey() };
    if (block.kind === 'header-picture') return { kind: 'header-picture', url: block.url, description: block.description, key: nextKey() };
    if (block.kind === 'highlight') return { kind: 'highlight', body: body(block.body), ...background(block.background), key: nextKey() };
    // A kind this screen does not know is carried as it is (the server refuses it on save), never turned into another.
    return { ...(block as Block), key: nextKey() };
  });
}

/**
 * What is sent to the routes (saving and the live email): the blocks without the screen's keys, without empty
 * optional fields, and without the empty parts of a two-column side.
 */
export function toStoredBlocks(blocks: EditorBlock[]): Block[] {
  return blocks.map((block): Block => {
    if (block.kind === 'text') return { kind: 'text', ...(block.title && block.title.trim() ? { title: block.title } : {}), body: block.body, ...background(block.background) };
    if (block.kind === 'picture') return { kind: 'picture', url: block.url, description: block.description, ...(block.link && block.link.trim() ? { link: block.link } : {}) };
    if (block.kind === 'button') return { kind: 'button', label: block.label, link: block.link, ...background(block.background) };
    if (block.kind === 'columns') return { kind: 'columns', left: storeSide(block.left), right: storeSide(block.right), ...background(block.background) };
    if (block.kind === 'divider') return { kind: 'divider' };
    if (block.kind === 'spacer') return { kind: 'spacer', height: block.height };
    if (block.kind === 'header-picture') return { kind: 'header-picture', url: block.url, description: block.description };
    if (block.kind === 'highlight') return { kind: 'highlight', body: block.body, ...background(block.background) };
    const { key: _key, ...rest } = block as EditorBlock;
    return rest as Block;
  });
}

/** The block at `index` one place up (-1) or down (+1); at an end nothing changes. */
export function moveBlock<T>(blocks: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (index < 0 || index >= blocks.length || target < 0 || target >= blocks.length) return blocks;
  const copy = blocks.slice();
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

/**
 * Release 9, part 9b: the block with this key moved to place `index` (from 0), the others keeping their order. Every
 * drag (the form's list, the picture, the keyboard) goes through it. Nothing changes (the SAME array comes back) when
 * the key is not in the list, when the index is not a whole number inside the list, or when the block is already there;
 * no block is ever lost or doubled.
 */
export function moveBlockTo<T extends { key: string }>(blocks: T[], key: string, index: number): T[] {
  const from = blocks.findIndex((block) => block.key === key);
  if (from < 0 || !Number.isInteger(index) || index < 0 || index >= blocks.length || index === from) return blocks;
  const copy = blocks.slice();
  const [moved] = copy.splice(from, 1);
  copy.splice(index, 0, moved);
  return copy;
}

export function removeBlock<T>(blocks: T[], index: number): T[] {
  return blocks.filter((_, place) => place !== index);
}

export function replaceBlock<T>(blocks: T[], index: number, block: T): T[] {
  return blocks.map((current, place) => (place === index ? block : current));
}

/** A change to the block with this key as it is at that moment (it may have moved). Release 9: shared by the form and the picture. */
export function changeByKey(blocks: EditorBlock[], key: string, change: (block: EditorBlock) => EditorBlock): EditorBlock[] {
  return blocks.map((item) => (item.key === key ? change(item) : item));
}

/**
 * Release 9: a block with one of its text bodies replaced: `body` is the text of a text block or a highlighted box,
 * `left` and `right` the text of a column side. Any other block, or a place the block does not have, is unchanged.
 */
export function withBodyAt(block: EditorBlock, place: 'body' | 'left' | 'right', body: TextBody): EditorBlock {
  if (place === 'body') return block.kind === 'text' || block.kind === 'highlight' ? { ...block, body } : block;
  if (block.kind !== 'columns') return block;
  const side: ColumnSide = block[place] ?? {};
  return { ...block, [place]: { ...side, text: body } };
}

export const BLOCK_KIND_WORDS: Record<Block['kind'], string> = {
  text: 'Texto',
  picture: 'Imagen',
  button: 'Botón',
  columns: 'Dos columnas',
  divider: 'Línea divisoria',
  spacer: 'Espacio',
  'header-picture': 'Imagen de cabecera',
  highlight: 'Recuadro destacado',
};

// ---------------------------------------------------------------------------------------------------------
// Server refusals beside their fields
// ---------------------------------------------------------------------------------------------------------

export type FieldName = 'subject' | 'previewLine' | 'title' | 'body' | 'url' | 'description' | 'link' | 'label' | 'general';

export interface FieldErrors {
  subject?: string;
  previewLine?: string;
  general: string[];
  blocks: Record<number, Partial<Record<FieldName, string>>>;
  /** Release 4, the A/B part of the form: version B's subject, preview line and own blocks, the share and the wait. */
  subjectB?: string;
  previewLineB?: string;
  share?: string;
  wait?: string;
  blocksB?: Record<number, Partial<Record<FieldName, string>>>;
}

/** The prefix the server puts before a refusal about one of version B's own blocks. */
const VERSION_B_BLOCK_PREFIX = 'Versión B: ';

function joinMessage(current: string | undefined, message: string): string {
  return current ? `${current} ${message}` : message;
}

function blockField(message: string): FieldName {
  if (/descripci[oó]n/i.test(message)) return 'description';
  if (/direcci[oó]n de imagen/i.test(message)) return 'url';
  if (/texto para el bot[oó]n/i.test(message)) return 'label';
  if (/enlace/i.test(message)) return 'link';
  if (/t[ií]tulo/i.test(message)) return 'title';
  if (/no tiene texto/i.test(message)) return 'body';
  return 'general';
}

/**
 * Each plain message of a refusal (`errors` of a 422, or `error` alone), put beside the field it is about: the
 * subject, the preview line, or one field of the block it names by its place («El bloque 2 (imagen) …»).
 * Anything else stays a message at the top of the form.
 */
export function sortRefusals(messages: string[]): FieldErrors {
  const out: FieldErrors = { general: [], blocks: {} };
  for (const message of messages) {
    // Release 4: a refusal about version B goes beside B's own field, never beside A's.
    if (message.startsWith(VERSION_B_BLOCK_PREFIX)) {
      const placeB = /^El bloque (\d+)/.exec(message.slice(VERSION_B_BLOCK_PREFIX.length));
      if (placeB) {
        const index = Number(placeB[1]) - 1;
        const field = blockField(message);
        out.blocksB ??= {};
        const row = (out.blocksB[index] ??= {});
        row[field] = joinMessage(row[field], message);
      } else out.general.push(message);
      continue;
    }
    if (/versi[oó]n B/.test(message) && /asunto/i.test(message)) {
      out.subjectB = joinMessage(out.subjectB, message);
      continue;
    }
    if (/versi[oó]n B/.test(message) && /l[ií]nea de vista previa/i.test(message)) {
      out.previewLineB = joinMessage(out.previewLineB, message);
      continue;
    }
    if (/^El porcentaje de cada versi[oó]n/.test(message)) {
      out.share = joinMessage(out.share, message);
      continue;
    }
    if (/^La espera debe ser/.test(message)) {
      out.wait = joinMessage(out.wait, message);
      continue;
    }
    const place = /^El bloque (\d+)/.exec(message);
    if (place) {
      const index = Number(place[1]) - 1;
      const field = blockField(message);
      const row = (out.blocks[index] ??= {});
      if (row[field]) row[field] = `${row[field]} ${message}`;
      else row[field] = message;
      continue;
    }
    if (/asunto/i.test(message)) out.subject = out.subject ? `${out.subject} ${message}` : message;
    else if (/l[ií]nea de vista previa/i.test(message)) out.previewLine = out.previewLine ? `${out.previewLine} ${message}` : message;
    else out.general.push(message);
  }
  return out;
}

export function refusalMessages(body: unknown): string[] {
  const value = body && typeof body === 'object' ? (body as { error?: unknown; errors?: unknown }) : {};
  if (Array.isArray(value.errors)) {
    const list = value.errors.filter((item): item is string => typeof item === 'string' && item.length > 0);
    if (list.length > 0) return list;
  }
  return typeof value.error === 'string' && value.error ? [value.error] : [];
}

export function hasFieldErrors(errors: FieldErrors): boolean {
  return Boolean(
    errors.subject ||
      errors.previewLine ||
      errors.general.length > 0 ||
      Object.keys(errors.blocks).length > 0 ||
      errors.subjectB ||
      errors.previewLineB ||
      errors.share ||
      errors.wait ||
      Object.keys(errors.blocksB ?? {}).length > 0
  );
}

export const NO_ERRORS: FieldErrors = { general: [], blocks: {} };

// ---------------------------------------------------------------------------------------------------------
// The number of people and the send button
// ---------------------------------------------------------------------------------------------------------

/**
 * Why the send step's buttons are off, or null when they are on. `people` is the route's number, asked when the
 * step opened (null while it is being asked).
 */
export function sendBlockedReason(listIds: string[], people: number | null): string | null {
  if (listIds.length === 0) return 'Elige al menos una lista para poder enviar.';
  if (people === null) return 'Estamos contando a cuántas personas les llegaría.';
  if (people <= 0) return 'Con las listas elegidas no hay nadie a quien escribir ahora. Elige otra lista.';
  return null;
}

/**
 * The send step, after «Continuar»: the campaign was scheduled before the save and is a draft after it. The
 * database takes a scheduled campaign off the schedule in the same write that gives it other lists, so it goes
 * out only after it is scheduled or sent again.
 */
export const UNSCHEDULED_NOTICE = {
  title: 'Se quitó la programación.',
  text: 'Las listas de esta campaña programada cambiaron, así que ya no saldrá a la hora que tenía y volvió a ser un borrador. Para que se envíe, vuelve a programarla o envíala ahora.',
} as const;

/** «Se enviará a 1 persona», «Se enviará a 1.200 personas». */
export function peopleSentence(people: number): string {
  return `Se enviará a ${countPeople(people)}`;
}

export function countPeople(value: number): string {
  return `${formatWhole(value)} ${value === 1 ? 'persona' : 'personas'}`;
}

/** The Chilean form of a whole number (1.200), as `lib/correos/labels.ts` writes it. */
export function formatWhole(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const whole = Math.trunc(value);
  const digits = String(Math.abs(whole));
  let grouped = '';
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) grouped += '.';
    grouped += digits[index];
  }
  return whole < 0 ? `-${grouped}` : grouped;
}

// ---------------------------------------------------------------------------------------------------------
// Progress and report
// ---------------------------------------------------------------------------------------------------------

export interface ReportCounts {
  people: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  bounced_permanent: number;
  complained: number;
  unsubscribed: number;
  skipped: number;
  skipped_by_reason: { erased: number; blocked: number; left_all: number; left_lists: number; policy: number };
  failed: number;
  unknown: number;
  cancelled: number;
  waiting: number;
  in_flight: number;
  went_today_campaign: number;
}

export interface CampaignReport {
  campaign_id: string;
  state: CampaignState;
  target_list_ids: string[];
  scheduled_at: string | null;
  send_started_at: string | null;
  stopped_at: string | null;
  cancelled_at: string | null;
  cancel_reason: CancelReason;
  completed_at: string | null;
  counts: ReportCounts;
  went_today: number;
  daily_limit: number;
  /** Release 4: only an A/B campaign's report has it (the database's object, passed through by the route). */
  abtest?: AbtestReport;
}

export type AbtestVersion = 'A' | 'B';
export type AbtestHow = 'clicks' | 'opens' | 'tie' | 'nothing_to_compare' | 'hand';

export interface AbtestNumbers {
  A: { sent: number; delivered: number; clicked: number; opened: number };
  B: { sent: number; delivered: number; clicked: number; opened: number };
  compared: 'clicks' | 'opens' | null;
}

export interface AbtestReport {
  share: number;
  wait_hours: number;
  /** `testing`, `waiting`, `decided`; null before the start and for a campaign stopped or closed without a decision. */
  phase: 'testing' | 'waiting' | 'decided' | null;
  decision_due_at: string | null;
  winner: AbtestVersion | null;
  decided_how: AbtestHow | null;
  decided_at: string | null;
  decided_by: string | null;
  numbers: AbtestNumbers | null;
  slices: { test_a: ReportCounts; test_b: ReportCounts; rest: ReportCounts };
}

/** A percentage with one decimal and a comma («12,5 %»); nothing to divide by gives «—». */
export function percent(part: number, whole: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return '—';
  const tenths = Math.round((part / whole) * 1000);
  const units = Math.trunc(tenths / 10);
  const decimal = Math.abs(tenths % 10);
  return `${formatWhole(units)},${decimal} %`;
}

export const SKIP_REASON_WORDS: Record<keyof ReportCounts['skipped_by_reason'], string> = {
  erased: 'Se borraron sus datos',
  blocked: 'Su dirección está bloqueada (rebote, spam o a mano)',
  left_all: 'Se dio de baja de todos los correos',
  left_lists: 'Ya no está en ninguna de las listas elegidas',
  policy: 'Las reglas de envío no permiten escribir a esa dirección',
};

export const UNKNOWN_EXPLANATION =
  'No sabemos si estos correos llegaron: el servicio de correo no confirmó la entrega a tiempo. No se vuelven a enviar.';

export interface ReportRow {
  key: string;
  label: string;
  count: number;
  percent: string;
  note?: string;
}

/**
 * The report's rows, each count exactly the route's. Percentages: what happened to the emails that left
 * (delivered, opened, clicked, bounced, complaints, unsubscribes) is over the emails sent; what happened to each
 * person (sent, skipped, unknown, not sent, failed) is over everyone in the campaign.
 */
export function reportRows(counts: ReportCounts): ReportRow[] {
  const people = counts.people;
  const sent = counts.sent;
  return [
    { key: 'sent', label: 'Enviados', count: sent, percent: percent(sent, people), note: 'del total de personas' },
    { key: 'delivered', label: 'Entregados', count: counts.delivered, percent: percent(counts.delivered, sent) },
    { key: 'opened', label: 'Aperturas (aproximado)', count: counts.opened, percent: percent(counts.opened, sent), note: 'Aproximado: algunos programas de correo abren o bloquean las imágenes por su cuenta.' },
    { key: 'clicked', label: 'Clics', count: counts.clicked, percent: percent(counts.clicked, sent) },
    { key: 'bounced', label: 'Rebotes', count: counts.bounced, percent: percent(counts.bounced, sent) },
    { key: 'complained', label: 'Marcados como spam', count: counts.complained, percent: percent(counts.complained, sent) },
    { key: 'unsubscribed', label: 'Bajas', count: counts.unsubscribed, percent: percent(counts.unsubscribed, sent) },
    { key: 'skipped', label: 'Omitidos', count: counts.skipped, percent: percent(counts.skipped, people) },
    { key: 'unknown', label: 'Resultado desconocido', count: counts.unknown, percent: percent(counts.unknown, people), note: UNKNOWN_EXPLANATION },
    { key: 'cancelled', label: 'No enviados (se detuvo el envío)', count: counts.cancelled, percent: percent(counts.cancelled, people) },
    { key: 'failed', label: 'Fallidos', count: counts.failed, percent: percent(counts.failed, people) },
  ];
}

export function skipRows(counts: ReportCounts): ReportRow[] {
  const by = counts.skipped_by_reason ?? { erased: 0, blocked: 0, left_all: 0, left_lists: 0, policy: 0 };
  return (Object.keys(SKIP_REASON_WORDS) as (keyof typeof SKIP_REASON_WORDS)[]).map((key) => ({
    key: `skipped-${key}`,
    label: SKIP_REASON_WORDS[key],
    count: by[key] ?? 0,
    percent: percent(by[key] ?? 0, counts.skipped),
  }));
}

/** The progress numbers, each exactly the route's. */
export function progressRows(counts: ReportCounts): { key: string; label: string; count: number }[] {
  return [
    { key: 'sent', label: 'Enviados', count: counts.sent },
    { key: 'waiting', label: 'Esperando', count: counts.waiting },
    { key: 'in_flight', label: 'Saliendo ahora', count: counts.in_flight },
    { key: 'skipped', label: 'Omitidos', count: counts.skipped },
    { key: 'failed', label: 'Fallidos', count: counts.failed },
    { key: 'unknown', label: 'Resultado desconocido', count: counts.unknown },
    { key: 'cancelled', label: 'No enviados (se detuvo el envío)', count: counts.cancelled },
  ];
}

/** The page refreshes progress on its own timer only while the campaign may still change. */
export const PROGRESS_REFRESH_MS = 12_000;

export function shouldRefresh(state: string | null | undefined, hidden: boolean): boolean {
  if (hidden) return false;
  return state === 'sending' || state === 'scheduled';
}

// ---------------------------------------------------------------------------------------------------------
// The daily limit
// ---------------------------------------------------------------------------------------------------------

/** A positive whole number typed in the field, or null. Dots of thousands are allowed («1.500»). */
export function readLimitInput(raw: string): number | null {
  const text = raw.trim().replace(/\./g, '');
  if (!/^\d{1,7}$/.test(text)) return null;
  const value = Number(text);
  return value >= 1 && value <= 1_000_000 ? value : null;
}

export const LIMIT_INVALID = 'Escribe un número entero entre 1 y 1.000.000.';

// ---------------------------------------------------------------------------------------------------------
// Release 4: the A/B test
// ---------------------------------------------------------------------------------------------------------

/** The limits of the form, the same as the server's (`lib/correos/campaigns.ts`). */
export const AB_SHARE = Object.freeze({ min: 1, max: 50, default: 10 });
export const AB_WAIT_HOURS = Object.freeze({ min: 1, max: 72, default: 4 });
/** Below this many people per version the result is only a hint. */
export const AB_HINT_BELOW = 1000;

export const AB_MESSAGES = {
  subjectBMissing: 'Escribe el asunto de la versión B: con la prueba A/B activada es obligatorio.',
  shareInvalid: `Escribe un número entero entre ${AB_SHARE.min} y ${AB_SHARE.max}.`,
  waitInvalid: `Escribe un número entero de horas entre ${AB_WAIT_HOURS.min} y ${AB_WAIT_HOURS.max}.`,
  tooSmall: 'Estas listas tienen muy pocas personas para una prueba A/B.',
  scheduledNoAdd: 'Esta campaña ya está programada. Para agregar una prueba A/B, cancela primero la programación.',
  // Release 5: said under the switch when a test the server holds is switched off; saving then deletes version B.
  removeB: 'Al guardar se eliminará la versión B (su asunto y su contenido). Esta acción no se puede deshacer.',
} as const;

/** A whole number typed in a field, within its limits; anything else null. */
export function readWholeIn(raw: string, limits: { min: number; max: number }): number | null {
  const text = raw.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const value = Number(text);
  return value >= limits.min && value <= limits.max ? value : null;
}

function hoursWord(hours: number): string {
  return hours === 1 ? '1 hora' : `${formatWhole(hours)} horas`;
}

/** What will happen, with the numbers chosen. */
export function abtestPlanSentence(share: number, waitHours: number): string {
  return `El ${share} % recibe la versión A y otro ${share} % la versión B. ${hoursWord(waitHours)} después del último correo de prueba, la versión con más clics se envía sola al resto.`;
}

/**
 * The people of each group, by the database's rule (`email_campaign_start`): each test group holds
 * greatest(1, floor(N × share / 100)) people, the rest the remainder. One person alone cannot be split into two
 * versions (the server answers `ab_too_small`): null. Nobody at all is release 3's «nobody», also null here.
 */
export function abtestGroups(people: number, share: number): { perVersion: number; rest: number } | null {
  if (!Number.isFinite(people) || people < 2) return null;
  const perVersion = Math.max(1, Math.floor((people * share) / 100));
  return { perVersion, rest: people - 2 * perVersion };
}

/**
 * The send step's sentence about the groups. Each verb agrees with its own number: «1 persona recibe … y
 * 1 persona espera …», «8 personas reciben … y 24 personas esperan …».
 */
export function abtestGroupsSentence(perVersion: number, rest: number): string {
  const receive = perVersion === 1 ? 'recibe' : 'reciben';
  const wait = rest === 1 ? 'espera' : 'esperan';
  return `Prueba A/B: ${countPeople(perVersion)} ${receive} la versión A, ${countPeople(perVersion)} la versión B y ${countPeople(rest)} ${wait} la versión ganadora.`;
}

/** The audience is too small for an A/B test (exactly one person: the rule that makes the server refuse). */
export function abtestTooSmall(people: number | null): boolean {
  return people === 1;
}

/** The warning below 1,000 people per version, before sending; null from 1,000 on. */
export function abtestSizeHint(perVersion: number): string | null {
  if (perVersion >= AB_HINT_BELOW) return null;
  return `Con ${countPeople(perVersion)} por versión, el resultado de la prueba será solo una orientación.`;
}

/** The same warning on the report. */
export const AB_REPORT_HINT = 'Con tan pocas personas por versión, este resultado es solo una orientación.';

export function abtestReportHint(abtest: AbtestReport): string | null {
  const perVersion = Math.min(abtest.slices?.test_a?.people ?? 0, abtest.slices?.test_b?.people ?? 0);
  return perVersion < AB_HINT_BELOW ? AB_REPORT_HINT : null;
}

/** «una persona administradora» when the name of who picked is not known; never an address. */
export const UNKNOWN_PICKER = 'una persona administradora';

function otherVersion(version: AbtestVersion): AbtestVersion {
  return version === 'A' ? 'B' : 'A';
}

/** Why the winner won, in one sentence (E2, E3). Null while there is no decision. */
export function winnerSentence(abtest: AbtestReport, pickerName?: string | null): string | null {
  const winner = abtest.winner;
  if (!winner || !abtest.decided_how) return null;
  const other = otherVersion(winner);
  const n = abtest.numbers;
  switch (abtest.decided_how) {
    case 'clicks':
      if (!n) return `Ganó la versión ${winner}, por clics.`;
      return `Ganó la versión ${winner}: ${percent(n[winner].clicked, n[winner].delivered)} de clics frente a ${percent(n[other].clicked, n[other].delivered)}.`;
    case 'opens':
      if (!n) return `Hubo muy pocos clics para decidir, así que decidieron las aperturas: ganó la versión ${winner}.`;
      return `Hubo muy pocos clics para decidir (menos de 10 en cada versión), así que decidieron las aperturas: ganó la versión ${winner}, con ${percent(n[winner].opened, n[winner].delivered)} de aperturas frente a ${percent(n[other].opened, n[other].delivered)}.`;
    case 'tie':
      return `Empate: se envió la versión ${winner}.`;
    case 'nothing_to_compare':
      return `No hubo datos para comparar: se envió la versión ${winner}.`;
    case 'hand': {
      const name = pickerName && pickerName.trim() && !pickerName.includes('@') ? pickerName.trim() : UNKNOWN_PICKER;
      return `La versión ${winner} fue elegida a mano por ${name}, el ${formatChileDateTime(abtest.decided_at)}.`;
    }
    default:
      return `Ganó la versión ${winner}.`;
  }
}

/** While there is no decision: what is awaited and when; for a campaign that ended without one, that none was chosen. */
export function noDecisionSentence(state: string, abtest: AbtestReport): string | null {
  if (abtest.winner) return null;
  if (abtest.phase === 'testing') return 'Los correos de prueba se están enviando. La versión ganadora se elige después de la espera.';
  if (abtest.phase === 'waiting') {
    return `La prueba terminó y se espera el resultado: la versión ganadora se elige el ${formatChileDateTime(abtest.decision_due_at)} (hora de Chile).`;
  }
  if (state === 'stopped') return 'La campaña se detuvo antes de elegir una versión ganadora: no se eligió ninguna.';
  if (state === 'sent' || state === 'sent_with_errors' || state === 'cancelled') return 'La campaña terminó sin elegir una versión ganadora.';
  return null;
}

/** The phase of the test on the progress page, in plain words (C8). */
export function phaseSentence(state: string, abtest: AbtestReport): string | null {
  if (abtest.phase === 'testing') {
    return `La prueba se está enviando: el ${abtest.share} % recibe la versión A y otro ${abtest.share} % la versión B.`;
  }
  if (abtest.phase === 'waiting') return 'La prueba terminó. Se espera el resultado antes de enviar al resto.';
  if (abtest.phase === 'decided' && abtest.winner) return `Decidida: el resto recibe la versión ${abtest.winner}.`;
  return noDecisionSentence(state, abtest);
}

/** The hand pick is offered while the campaign has started, is not stopped or closed, and has no decision. */
export function canPickWinner(report: Pick<CampaignReport, 'state' | 'send_started_at' | 'abtest'>): boolean {
  return Boolean(report.abtest && !report.abtest.winner && report.state === 'sending' && report.send_started_at);
}

/** Each refusal of the hand pick (`POST /ganador`), in plain Spanish. */
export function pickRefusalSentence(code: string | undefined, winner?: string | null): string | null {
  switch (code) {
    case 'already_decided':
      return winner === 'A' || winner === 'B'
        ? `Esta prueba ya tiene una versión ganadora: la versión ${winner}. No se puede elegir otra.`
        : 'Esta prueba ya tiene una versión ganadora. No se puede elegir otra.';
    case 'stopped':
      return 'Esta campaña se detuvo: ya no se elige una versión ganadora.';
    case 'not_started':
      return 'La versión ganadora se puede elegir solo cuando la campaña ya empezó a enviarse.';
    case 'closed':
      return 'Esta campaña ya terminó: ya no se elige una versión ganadora.';
    case 'not_abtest':
      return 'Esta campaña no tiene prueba A/B.';
    case 'version_invalid':
      return 'Elige la versión A o la versión B.';
    case 'campaign_not_found':
      return 'No encontramos esa campaña.';
    default:
      return null;
  }
}

/** The report's rows of one group of the test: what happened to the emails, as in today's rows. */
const GROUP_ROW_KEYS: readonly string[] = ['sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed'];

export function groupRows(counts: ReportCounts): ReportRow[] {
  return reportRows(counts).filter((row) => GROUP_ROW_KEYS.includes(row.key));
}
