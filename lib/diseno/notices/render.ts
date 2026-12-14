/**
 * Diseño 2027: the words of its notices. Release 1 words event 23 (`diseno_activado`); release 2 adds events 1
 * (`diseno_legado_entregado`), 2 (`diseno_sin_legado`), 3 (`diseno_informe_version`) and 24
 * (`diseno_informe_disponible`).
 *
 * Pure functions, no imports: the dispatcher renders from a ledger row's payload, and the platform's event
 * registry (`lib/notificationEvents.ts`) shows the same words. No notice carries a level, a score or any text
 * taken from a registro or a legado.
 *
 * One event type reaches different people with different payloads (the database writes them); the form of the
 * words is chosen from the payload's own fields, never from another read. Every payload value is untrusted
 * text: it is collapsed to one line, stripped of control characters and cut to a length. A payload that lacks
 * a value gives the plain form without it.
 */

export const DISENO_ACTIVADO_EVENT = 'diseno_activado';

/** Title of the bell and subject of the email (PRD 10, row 23). */
export const DISENO_ACTIVADO_TITLE =
  'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';

/** Where the notice leads: the Contexto Transversal page, where the equipo directivo prepares 2027. */
export const DISENO_ACTIVADO_PATH = '/school/transversal-context';

const SCHOOL_NAME_MAX = 200;

function schoolLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  return collapsed.length > SCHOOL_NAME_MAX ? `${collapsed.slice(0, SCHOOL_NAME_MAX - 1)}…` : collapsed;
}

/** One sentence naming the school. */
export function disenoActivadoDescription(schoolName: unknown): string {
  const school = schoolLabel(schoolName);
  return school
    ? `Diseño 2027 está activo en ${school}: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.`
    : 'Diseño 2027 está activo en tu colegio: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.';
}

export interface RenderedDisenoNotice {
  title: string;
  description: string;
  /** A same-origin path. */
  relatedUrl: string;
}

/** The words of a ledger row, or null for an event type this code does not word. */
export function renderDisenoNotice(eventType: string, payload: unknown): RenderedDisenoNotice | null {
  const data: Record<string, unknown> =
    payload !== null && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  switch (eventType) {
    case DISENO_ACTIVADO_EVENT:
      return {
        title: DISENO_ACTIVADO_TITLE,
        description: disenoActivadoDescription(own(data, 'school_name')),
        relatedUrl: DISENO_ACTIVADO_PATH,
      };
    case DISENO_LEGADO_ENTREGADO_EVENT:
      return legadoEntregado(data);
    case DISENO_SIN_LEGADO_EVENT:
      return sinLegado(data);
    case DISENO_INFORME_VERSION_EVENT:
      return informeVersion(data);
    case DISENO_INFORME_DISPONIBLE_EVENT:
      return informeDisponible(data);
    default:
      return null;
  }
}

// ============================================================================
// Release 2: events 1, 2, 3 and 24 (PRD 10). Payloads: R2 database, section 4.
// ============================================================================

export const DISENO_LEGADO_ENTREGADO_EVENT = 'diseno_legado_entregado';
export const DISENO_SIN_LEGADO_EVENT = 'diseno_sin_legado';
export const DISENO_INFORME_VERSION_EVENT = 'diseno_informe_version';
export const DISENO_INFORME_DISPONIBLE_EVENT = 'diseno_informe_disponible';

/** The event types of release 2, in PRD order. */
export const DISENO_RELEASE_2_EVENTS = [
  DISENO_LEGADO_ENTREGADO_EVENT,
  DISENO_SIN_LEGADO_EVENT,
  DISENO_INFORME_VERSION_EVENT,
  DISENO_INFORME_DISPONIBLE_EVENT,
] as const;

/** Where a release 2 notice leads when its payload names no page this code accepts. */
export const DISENO_HOME_PATH = '/diseno';
const DISENO_LEGADOS_PATH = '/diseno/legados';
const DISENO_PATH = /^\/diseno\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const LABEL_MAX = 120;
const NAME_MAX = 120;
/** How many of the people who leave a legado are named; the rest are counted. */
const NAMES_SHOWN = 3;

/** The names the platform shows for the school vías (`diseno_area_label`): a vía reads «la vía X», a course «el X». */
const VIA_LABELS = new Set(['Crecimiento', 'Aprendizaje', 'Evaluación', 'Propósito', 'Familias', 'Trabajo Docente', 'Liderazgo']);

function own(data: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : undefined;
}

function has(data: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(data, key);
}

/** Untrusted text to one clean line of at most `max` characters, or null when nothing is left. */
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const folded = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!folded) return null;
  return folded.length > max ? `${folded.slice(0, max - 1)}…` : folded;
}

/** A year as a payload carries it (number or digits), only if plausible. */
function cleanYear(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{4}$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
}

interface Subject {
  /** «del 5° A» or «de la vía Liderazgo». */
  of: string;
  /** «El 5° A» or «La vía Liderazgo». */
  the: string;
}

function subject(value: unknown): Subject | null {
  const label = cleanText(value, LABEL_MAX);
  if (!label) return null;
  return VIA_LABELS.has(label) ? { of: `de la vía ${label}`, the: `La vía ${label}` } : { of: `del ${label}`, the: `El ${label}` };
}

function inSchool(value: unknown): string {
  const school = schoolLabel(value);
  return school ? `en ${school}` : 'en tu colegio';
}

/** «Ana», «Ana y Luis», «Ana, Luis y Marta», «Ana, Luis, Marta y 2 personas más». */
function nameList(value: unknown): { text: string; plural: boolean } | null {
  if (!Array.isArray(value)) return null;
  const names = value.map((v) => cleanText(v, NAME_MAX)).filter((v): v is string => v !== null);
  if (names.length === 0) return null;
  if (names.length === 1) return { text: names[0], plural: false };
  if (names.length <= NAMES_SHOWN) {
    return { text: `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`, plural: true };
  }
  const rest = names.length - NAMES_SHOWN;
  return {
    text: `${names.slice(0, NAMES_SHOWN).join(', ')} y ${rest === 1 ? 'una persona más' : `${rest} personas más`}`,
    plural: true,
  };
}

/** The payload's page if it is one of the Diseño 2027 pages a notice may open, else the Diseño 2027 home. */
function noticePath(value: unknown): string {
  if (typeof value !== 'string') return DISENO_HOME_PATH;
  if (value === DISENO_HOME_PATH || value === DISENO_LEGADOS_PATH || DISENO_PATH.test(value)) return value;
  return DISENO_HOME_PATH;
}

function withSpace(part: string | null): string {
  return part ? ` ${part}` : '';
}

/**
 * Event 1. To the person a cargo (payload with `from_names`): «Recibiste el legado del [curso]». To each person
 * of the informe (payload with `to_name`): «Tu legado del [curso] fue entregado a [Nombre]».
 */
function legadoEntregado(data: Record<string, unknown>): RenderedDisenoNotice {
  const leaver =
    has(data, 'to_name') ||
    has(data, 'diseno_subject_label') ||
    (!has(data, 'from_names') && own(data, 'path') === DISENO_HOME_PATH);
  const where = inSchool(own(data, 'school_name'));
  const path = noticePath(own(data, 'path'));

  if (leaver) {
    const course = subject(own(data, 'subject_label'));
    const to = cleanText(own(data, 'to_name'), NAME_MAX);
    const year = cleanYear(own(data, 'year'));
    const next = subject(own(data, 'diseno_subject_label'));
    const title = course
      ? `Tu legado ${course.of} fue entregado${to ? ` a ${to}` : ''}`
      : `Tu legado fue entregado${to ? ` a ${to}` : ''}`;
    const informe = `tu informe${withSpace(year ? String(year) : null)}${withSpace(course?.of ?? null)}`;
    const asLegado = `como legado${withSpace(next?.of ?? null)}`;
    const description = to
      ? `${to} recibió ${informe} ${asLegado} ${where}: tú lo sigues encontrando en Diseño 2027.`
      : `${capitalize(informe)} fue entregado ${asLegado} ${where}: tú lo sigues encontrando en Diseño 2027.`;
    return { title, description, relatedUrl: path };
  }

  const course = subject(own(data, 'subject_label'));
  const from = nameList(own(data, 'from_names'));
  const title = course ? `Recibiste el legado ${course.of}` : 'Recibiste un legado en Diseño 2027';
  const legado = `el legado${withSpace(course?.of ?? null)}`;
  const description = from
    ? `${from.text} te ${from.plural ? 'dejan' : 'deja'} ${legado} ${where}: ya puedes leerlo en Diseño 2027.`
    : `Te llegó ${legado} ${where}: ya puedes leerlo en Diseño 2027.`;
  return { title, description, relatedUrl: path };
}

/**
 * Event 2. To the person a cargo: «Estás a cargo del [curso] en 2027». To admins and the assigned consultor (bell
 * only, payload with `a_cargo_name`): «El [curso] espera su legado».
 */
function sinLegado(data: Record<string, unknown>): RenderedDisenoNotice {
  const loader = has(data, 'a_cargo_name') || own(data, 'path') === DISENO_LEGADOS_PATH;
  const course = subject(own(data, 'subject_label'));
  const year = cleanYear(own(data, 'year'));
  const where = inSchool(own(data, 'school_name'));
  const path = noticePath(own(data, 'path'));
  const inYear = year ? ` en ${year}` : '';

  if (loader) {
    const person = cleanText(own(data, 'a_cargo_name'), NAME_MAX);
    const title = course ? `${course.the} espera su legado` : 'Un curso espera su legado';
    const description = person
      ? `${person} está a cargo${withSpace(course?.of ?? null)}${inYear} ${where} y aún no tiene legado: puedes cargar su informe desde Legados.`
      : `La persona a cargo${withSpace(course?.of ?? null)}${inYear} ${where} aún no tiene legado: puedes cargar su informe desde Legados.`;
    return { title, description, relatedUrl: path };
  }

  const title = course ? `Estás a cargo ${course.of}${inYear}` : `Tienes un curso a cargo${inYear}`;
  const description = `${course ? `${course.the} ` : 'Tu curso '}${where} aún no tiene legado: te avisaremos cuando llegue, y mientras tanto puedes entrar a Diseño 2027.`;
  return { title, description, relatedUrl: path };
}

/**
 * Event 3. To those who read the legado of a diseño (payload with `informe_subject_label`): «El legado del
 * [curso] tiene una versión nueva». To the people of the informe: «Tu informe 2026 del [curso] tiene una
 * versión nueva». The version number is never shown.
 */
function informeVersion(data: Record<string, unknown>): RenderedDisenoNotice {
  const path = noticePath(own(data, 'path'));
  const reader = has(data, 'informe_subject_label') || DISENO_PATH.test(path);
  const course = subject(own(data, 'subject_label'));
  const where = inSchool(own(data, 'school_name'));

  if (reader) {
    const title = course ? `El legado ${course.of} tiene una versión nueva` : 'Un legado tiene una versión nueva';
    const description = `El informe del legado${withSpace(course?.of ?? null)} ${where} se reemplazó por una versión nueva: puedes leerla en Diseño 2027.`;
    return { title, description, relatedUrl: path };
  }

  const year = cleanYear(own(data, 'year'));
  const informe = `informe${withSpace(year ? String(year) : null)}${withSpace(course?.of ?? null)}`;
  const title = `Tu ${informe} tiene una versión nueva`;
  const description = `Se cargó una versión nueva de tu ${informe} ${where}: puedes leerla en Diseño 2027, en «Mi informe${withSpace(year ? String(year) : null)}».`;
  return { title, description, relatedUrl: path };
}

/** Event 24, to the people of the informe: «Tu informe 2026 del [curso] está disponible». */
function informeDisponible(data: Record<string, unknown>): RenderedDisenoNotice {
  const course = subject(own(data, 'subject_label'));
  const year = cleanYear(own(data, 'year'));
  const where = inSchool(own(data, 'school_name'));
  const informe = `informe${withSpace(year ? String(year) : null)}${withSpace(course?.of ?? null)}`;
  return {
    title: `Tu ${informe} está disponible`,
    description: `Tu ${informe} ${where} ya está cargado: puedes leerlo en Diseño 2027, en «Mi informe${withSpace(year ? String(year) : null)}».`,
    relatedUrl: noticePath(own(data, 'path')),
  };
}

function capitalize(text: string): string {
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text;
}
