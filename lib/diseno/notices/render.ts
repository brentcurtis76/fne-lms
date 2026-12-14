/**
 * Diseño 2027: the words of its notices. Release 1 words event 23 (`diseno_activado`); release 2 adds events 1
 * (`diseno_legado_entregado`), 2 (`diseno_sin_legado`), 3 (`diseno_informe_version`) and 24
 * (`diseno_informe_disponible`); release 3 adds events 4, 5, 6, 7, 8, 9, 10, 11 (the reminder digest), 17 and 21
 * (`DISENO_RELEASE_3_EVENTS`); release 4 adds events 13, 14, 15, 16, 19, 20 and 22 (`DISENO_RELEASE_4_EVENTS`) and
 * widens the reminder digest of event 11 to the items of reminders 12 and 18.
 *
 * Pure functions; the one import is the pure course-name rule of release 3 (`subjectShortLabel`, «5 BASICO A» →
 * «5° A»), used by the words of release 3 only. The dispatcher renders from a ledger row's payload, and the
 * platform's event registry (`lib/notificationEvents.ts`) shows the same words. No notice carries a level, a score
 * or any text taken from a registro, a legado, a promesa or a comment.
 *
 * One event type reaches different people with different payloads (the database writes them); the form of the
 * words is chosen from the payload's own fields, never from another read. Every payload value is untrusted
 * text: it is collapsed to one line, stripped of control characters and cut to a length. A payload that lacks
 * a value gives the plain form without it.
 */
import { subjectShortLabel } from '../shared/courseName';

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
    case DISENO_COLABORADOR_EVENT:
      return colaborador(data);
    case DISENO_COMENTARIO_EVENT:
      return comentario(data);
    case DISENO_PROMESA_PROPUESTA_EVENT:
      return promesaPropuesta(data);
    case DISENO_CONDICION_PEDIDA_EVENT:
      return condicionPedida(data);
    case DISENO_CONDICION_RESPONDIDA_EVENT:
      return condicionRespondida(data);
    case DISENO_PROMESA_DEVUELTA_EVENT:
      return promesaDevuelta(data);
    case DISENO_PROMESA_HECHA_EVENT:
      return promesaHecha(data);
    case DISENO_RECORDATORIOS_EVENT:
      return recordatorios(data);
    case DISENO_PROMESA_REVOCADA_EVENT:
      return promesaRevocada(data);
    case DISENO_CONTRAPARTE_EVENT:
      return contraparte(data);
    case DISENO_HITO_EVENT:
      return hito(data);
    case DISENO_AVANCE_EVENT:
      return avance(data);
    case DISENO_CONDICION_ALERTA_EVENT:
      return condicionAlerta(data);
    case DISENO_RENEGOCIACION_EVENT:
      return renegociacion(data);
    case DISENO_CUMPLIMIENTO_EVENT:
      return cumplimiento(data);
    case DISENO_RECLAMO_EVENT:
      return reclamo(data);
    case DISENO_CAMBIO_A_CARGO_EVENT:
      return cambioACargo(data);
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
/**
 * The platform's start page for a signed-in person (the sidebar's «Mi Panel»). Only event 22's notice to the earlier
 * person a cargo may lead there, when the database wrote it because nothing of Diseño 2027 is left to them.
 */
export const PLATFORM_START_PATH = '/dashboard';
const DISENO_PATH = /^\/diseno\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Release 3: one promesa's page, as the database writes it (`/diseno/promesas/<uuid>`, lower case, nothing after). */
const PROMESA_PATH = /^\/diseno\/promesas\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

/**
 * The payload's page if it is one of the Diseño 2027 pages a notice may open, else the Diseño 2027 home. Exactly
 * the addresses the database writes: `/diseno`, `/diseno/legados`, `/diseno/<uuid>` and (release 3)
 * `/diseno/promesas/<uuid>`; nothing else, no query string, no trailing part.
 */
export function noticePath(value: unknown): string {
  if (typeof value !== 'string') return DISENO_HOME_PATH;
  if (
    value === DISENO_HOME_PATH ||
    value === DISENO_LEGADOS_PATH ||
    DISENO_PATH.test(value) ||
    PROMESA_PATH.test(value)
  ) {
    return value;
  }
  return DISENO_HOME_PATH;
}

/**
 * A notice about the legado opens the legado. Since release 3 a diseño's page opens on «Promesas» and its legado is
 * at `/diseno/<uuid>?vista=legado`, while the database still writes `/diseno/<uuid>` into the payloads of events 1
 * and 3. So a path that `noticePath` already checked and that is exactly a diseño's page gets the legado's view;
 * every other path (`/diseno`, `/diseno/legados`, a promesa's page) is returned as it is. `noticePath` itself keeps
 * refusing any query string a payload carries.
 */
export function legadoNoticePath(checkedPath: string): string {
  return DISENO_PATH.test(checkedPath) ? `${checkedPath}?vista=legado` : checkedPath;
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
  return { title, description, relatedUrl: legadoNoticePath(path) };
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
    return { title, description, relatedUrl: legadoNoticePath(path) };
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

// ============================================================================
// Release 3: events 4, 5, 6, 7, 8, 9, 10, 11, 17 and 21 (PRD 10). Payloads: the release 3 migrations
// (diseno_people_payload, diseno_promesa_payload, the reminder 11 sweep, diseno_contraparte_assign and
// diseno_contraparte_waiting). Each form is chosen from the payload's own `to`, `change`, `thread`, `kind` or
// `answer`; an unknown or missing one gives a calm general form that tells nobody anything untrue.
// ============================================================================

export const DISENO_COLABORADOR_EVENT = 'diseno_colaborador';
export const DISENO_COMENTARIO_EVENT = 'diseno_comentario';
export const DISENO_PROMESA_PROPUESTA_EVENT = 'diseno_promesa_propuesta';
export const DISENO_CONDICION_PEDIDA_EVENT = 'diseno_condicion_pedida';
export const DISENO_CONDICION_RESPONDIDA_EVENT = 'diseno_condicion_respondida';
export const DISENO_PROMESA_DEVUELTA_EVENT = 'diseno_promesa_devuelta';
export const DISENO_PROMESA_HECHA_EVENT = 'diseno_promesa_hecha';
export const DISENO_RECORDATORIOS_EVENT = 'diseno_recordatorios';
export const DISENO_PROMESA_REVOCADA_EVENT = 'diseno_promesa_revocada';
export const DISENO_CONTRAPARTE_EVENT = 'diseno_contraparte';

/** The event types of release 3, in PRD order (4, 5, 6, 7, 8, 9, 10, 11, 17, 21). */
export const DISENO_RELEASE_3_EVENTS = [
  DISENO_COLABORADOR_EVENT,
  DISENO_COMENTARIO_EVENT,
  DISENO_PROMESA_PROPUESTA_EVENT,
  DISENO_CONDICION_PEDIDA_EVENT,
  DISENO_CONDICION_RESPONDIDA_EVENT,
  DISENO_PROMESA_DEVUELTA_EVENT,
  DISENO_PROMESA_HECHA_EVENT,
  DISENO_RECORDATORIOS_EVENT,
  DISENO_PROMESA_REVOCADA_EVENT,
  DISENO_CONTRAPARTE_EVENT,
] as const;

/** The ledger keeps a title of at most 255 characters (`diseno_notice_freeze`). */
const TITLE_MAX = 250;
/** The ledger keeps a description of at most 4000 characters; the digest stops listing well before. */
const DIGEST_TEXT_MAX = 3500;
/** How many course labels a contraparte notice names; the rest are counted. */
const LABELS_SHOWN = 3;
/** The words of a condición's answer (the same as `CONDICION_ANSWER_INFO` of `lib/diseno/shared/states.ts`). */
const ANSWER_WORDS: Readonly<Record<string, string>> = { cuenta_conmigo: 'Cuenta conmigo', no_puedo: 'No puedo' };

interface Subject3 {
  /** «del 5° A» or «de la vía Liderazgo». */
  of: string;
  /** «para el 5° A» or «para la vía Liderazgo». */
  for: string;
}

/** A course or vía label as people say it: the stored «5 BASICO A» reads «5° A»; a vía keeps its name. */
function subject3(label: unknown, kind?: unknown): Subject3 | null {
  const clean = cleanText(label, LABEL_MAX);
  if (!clean) return null;
  if (kind === 'via' || VIA_LABELS.has(clean)) return { of: `de la vía ${clean}`, for: `para la vía ${clean}` };
  const short = subjectShortLabel(clean, kind === 'course' ? 'course' : undefined);
  return { of: `del ${short}`, for: `para el ${short}` };
}

function person(data: Record<string, unknown>, key: string): string | null {
  return cleanText(own(data, key), NAME_MAX);
}

/** A title the ledger keeps whole. */
function titled(text: string): string {
  return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text;
}

function notice(title: string, description: string, relatedUrl: string): RenderedDisenoNotice {
  return { title: titled(title), description, relatedUrl };
}

/** «Diseño 2027 del 5° A», or «Diseño 2027» without a course. */
function disenoOf(subject: Subject3 | null): string {
  return `Diseño 2027${withSpace(subject?.of ?? null)}`;
}

/**
 * Event 4 (`diseno_colaborador`), to the person. `change: added`: «[Nombre] te sumó al Diseño 2027 del [curso]»;
 * `change: removed`: «Ya no participas en el Diseño 2027 del [curso]», always to the home (the person no longer
 * opens the diseño).
 */
function colaborador(data: Record<string, unknown>): RenderedDisenoNotice {
  const dis = disenoOf(subject3(own(data, 'subject_label'), own(data, 'subject_kind')));
  const actor = person(data, 'actor_name');
  const where = inSchool(own(data, 'school_name'));
  const change = own(data, 'change');

  if (change === 'added') {
    return notice(
      actor ? `${actor} te sumó al ${dis}` : `Te sumaron al ${dis}`,
      `Ahora participas en el ${dis} ${where}: puedes leer su legado, ver sus promesas y comentarlas.`,
      noticePath(own(data, 'path'))
    );
  }
  if (change === 'removed') {
    const lead = actor ? `${actor} te quitó de las personas del ${dis}` : `Dejaste de participar en el ${dis}`;
    return notice(
      `Ya no participas en el ${dis}`,
      `${lead} ${where}: ya no verás su legado ni sus borradores, y tus comentarios se mantienen con tu nombre.`,
      DISENO_HOME_PATH
    );
  }
  return notice(
    `Cambió tu participación en el ${dis}`,
    `Hubo un cambio en tu participación en el ${dis} ${where}: entra a Diseño 2027 para verlo.`,
    DISENO_HOME_PATH
  );
}

/**
 * Event 5 (`diseno_comentario`). Promesa thread, to the person a cargo: «[Nombre] comentó una promesa del [curso]»;
 * to the earlier authors (`to: thread`) a reply form. Course thread: «… en la conversación del Diseño 2027 del
 * [curso]». Never the comment's text (the payload has none, and no other key is read).
 */
function comentario(data: Record<string, unknown>): RenderedDisenoNotice {
  const course = subject3(own(data, 'subject_label'), own(data, 'subject_kind'));
  const dis = disenoOf(course);
  const actor = person(data, 'actor_name');
  const where = inSchool(own(data, 'school_name'));
  const path = noticePath(own(data, 'path'));
  const thread = own(data, 'thread');
  const reply = own(data, 'to') === 'thread';
  const wrote = actor ? `${actor} escribió un comentario` : 'Se escribió un comentario';
  const answered = actor ? `${actor} respondió` : 'Hay una respuesta nueva';
  const ask = 'puedes leerlo y responder en Diseño 2027.';

  if (thread === 'promesa' || thread === 'curso') {
    // «en los comentarios de una promesa del 5° A» or «en la conversación del Diseño 2027 del 5° A».
    const place =
      thread === 'promesa'
        ? `los comentarios de una promesa${withSpace(course?.of ?? null)}`
        : `la conversación del ${dis}`;
    if (reply) {
      return notice(`${answered} en ${place}`, `${answered} en ${place} ${where}, donde tú también comentaste: ${ask}`, path);
    }
    // To the person a cargo: «… comentó una promesa del 5° A» (PRD 10, row 5) or «… comentó en la conversación …».
    const spot = thread === 'promesa' ? `una promesa${withSpace(course?.of ?? null)}` : place;
    const title = actor
      ? `${actor} comentó ${thread === 'promesa' ? spot : `en ${spot}`}`
      : `Hay un comentario nuevo en ${spot}`;
    return notice(title, `${wrote} en ${spot} ${where}: ${ask}`, path);
  }
  return notice(
    actor ? `${actor} comentó en el ${dis}` : `Hay un comentario nuevo en el ${dis}`,
    `${wrote} en el ${dis} ${where}: puedes leerlo en Diseño 2027.`,
    path
  );
}

/** The parts every promesa notice shares (`diseno_promesa_payload`). */
function promesaParts(data: Record<string, unknown>) {
  const course = subject3(own(data, 'subject_label'), own(data, 'subject_kind'));
  return {
    forCourse: withSpace(course?.for ?? null),
    realizador: person(data, 'realizador_name'),
    actor: person(data, 'actor_name'),
    where: inSchool(own(data, 'school_name')),
    path: noticePath(own(data, 'path')),
    to: own(data, 'to'),
  };
}

/** Event 6 (`diseno_promesa_propuesta`). To the contraparte: «[Nombre] te propone una promesa»; to collaborators. */
function promesaPropuesta(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, where, path, to } = promesaParts(data);
  const who = realizador ?? 'La persona a cargo';
  if (to === 'contraparte') {
    return notice(
      realizador ? `${realizador} te propone una promesa` : 'Te proponen una promesa',
      `${who} te propone una promesa${forCourse} ${where}, y tú eres su contraparte: léela y acéptala, o devuélvela con un comentario.`,
      path
    );
  }
  if (to === 'collaborator') {
    return notice(
      realizador ? `${realizador} propuso una promesa${forCourse}` : `Se propuso una promesa${forCourse}`,
      `${who} propuso una promesa${forCourse} ${where} a su contraparte: puedes seguirla en Diseño 2027.`,
      path
    );
  }
  return notice(
    `Hay una promesa propuesta${forCourse}`,
    `Se propuso una promesa${forCourse} ${where}: puedes verla en Diseño 2027.`,
    path
  );
}

/** Event 7 (`diseno_condicion_pedida`), to the provider: «[Nombre] necesita algo de ti para cumplir una promesa». */
function condicionPedida(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, where, path } = promesaParts(data);
  return notice(
    realizador ? `${realizador} necesita algo de ti para cumplir una promesa` : 'Una promesa necesita algo de ti',
    `${realizador ?? 'La persona a cargo'} te nombró en una condición de su promesa${forCourse} ${where}: léela y responde «Cuenta conmigo» o «No puedo».`,
    path
  );
}

/** Event 8 (`diseno_condicion_respondida`), to the realizador: «[Nombre] respondió a tu condición: Cuenta conmigo». */
function condicionRespondida(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, where, path } = promesaParts(data);
  const provider = person(data, 'provider_name');
  const answerKey = own(data, 'answer');
  const answer = typeof answerKey === 'string' && Object.prototype.hasOwnProperty.call(ANSWER_WORDS, answerKey)
    ? ANSWER_WORDS[answerKey]
    : null;
  const who = provider ?? 'La persona que nombraste';
  const title = `${provider ? `${provider} respondió` : 'Respondieron'} a tu condición${answer ? `: ${answer}` : ''}`;
  let description: string;
  if (answerKey === 'cuenta_conmigo') {
    description = `${who} respondió «Cuenta conmigo» a la condición de tu promesa${forCourse} ${where}: puedes verla en Diseño 2027.`;
  } else if (answerKey === 'no_puedo') {
    description = `${who} respondió «No puedo» a la condición de tu promesa${forCourse} ${where}: revísala en Diseño 2027 y decide cómo seguir.`;
  } else {
    description = `${who} respondió a la condición de tu promesa${forCourse} ${where}: puedes ver su respuesta en Diseño 2027.`;
  }
  return notice(title, description, path);
}

/** Event 9 (`diseno_promesa_devuelta`). To the realizador: «[Nombre] te devolvió tu promesa con un comentario». */
function promesaDevuelta(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path, to } = promesaParts(data);
  if (to === 'realizador') {
    return notice(
      `${actor ?? 'Tu contraparte'} te devolvió tu promesa con un comentario`,
      `${actor ?? 'Tu contraparte'} te devolvió con un comentario tu promesa${forCourse} ${where}: léelo, ajusta lo que haga falta y vuelve a proponerla.`,
      path
    );
  }
  if (to === 'collaborator') {
    return notice(
      actor ? `${actor} devolvió una promesa${forCourse}` : `Se devolvió una promesa${forCourse}`,
      `${actor ?? 'La contraparte'} devolvió con un comentario la promesa${realizador ? ` de ${realizador}` : ''}${forCourse} ${where}: puedes verla en Diseño 2027.`,
      path
    );
  }
  return notice(
    `Se devolvió una promesa${forCourse}`,
    `Una promesa${forCourse} ${where} volvió con un comentario a la persona a cargo: puedes verla en Diseño 2027.`,
    path
  );
}

/** Event 10 (`diseno_promesa_hecha`). To the realizador: «Tu promesa quedó hecha»; to the audience and collaborators. */
function promesaHecha(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, where, path, to } = promesaParts(data);
  if (to === 'realizador') {
    return notice(
      'Tu promesa quedó hecha',
      `Tu promesa${forCourse} ${where} quedó hecha: ya es «Prometida» y puedes verla en Diseño 2027.`,
      path
    );
  }
  return notice(
    realizador ? `${realizador} hizo una promesa${forCourse}` : `Hay una promesa nueva${forCourse}`,
    `${realizador ?? 'La persona a cargo'} hizo una promesa${forCourse} ${where}: puedes leerla en Diseño 2027.`,
    path
  );
}

/** Event 17 (`diseno_promesa_revocada`), to everyone told: «[Nombre] revocó a tiempo una promesa». */
function promesaRevocada(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, where, path, to } = promesaParts(data);
  const who = realizador ?? 'La persona a cargo';
  const lead = `${who} revocó a tiempo su promesa${forCourse} ${where}`;
  let description: string;
  if (to === 'contraparte') description = `${lead}, de la que eras contraparte: ya no espera una respuesta tuya.`;
  else if (to === 'provider') description = `${lead}, en la que te nombró en una condición: ya no necesita lo que te pidió.`;
  else description = `${lead}: puedes ver lo que pasó en Diseño 2027.`;
  return notice(realizador ? `${realizador} revocó a tiempo una promesa` : 'Se revocó a tiempo una promesa', description, path);
}

/** A whole number of days a reminder item may carry, else null. */
function cleanDays(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3660 ? value : null;
}

function daysText(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** A calendar date as the database writes it (`YYYY-MM-DD`), as people say it: «30 de noviembre de 2027»; else null. */
export function fechaText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

/** One item of the digest, read from the payload (reminders 11, 12 and 18). */
interface DigestItem {
  /** 11: a proposal waits; 12: a hito's date; 18: the promesa's date. */
  no: 11 | 12 | 18;
  /** The R3 form of an item of reminder 11 (under «Espera(n) tu respuesta:»). */
  short: string;
  /** The item as a whole phrase, beginning in lower case, for a digest that mixes kinds. */
  phrase: string;
  days: number | null;
  /** Reminders 12 and 18 only. */
  as?: 'realizador' | 'contraparte' | null;
  phase?: 'coming' | 'passed' | null;
  name?: string | null;
  fecha?: string | null;
}

function digestItem(item: Record<string, unknown>): DigestItem | null {
  const rawNo = own(item, 'reminder_no');
  const no = rawNo === undefined || rawNo === null || rawNo === 11 ? 11 : rawNo === 12 ? 12 : rawNo === 18 ? 18 : null;
  if (no === null) return null;
  const course = subject3(own(item, 'subject_label'));
  const forCourse = withSpace(course?.for ?? null);
  const name = person(item, 'realizador_name');
  const days = cleanDays(own(item, 'days'));
  const as = own(item, 'as');

  if (no === 11) {
    const role = as === 'contraparte' ? 'como contraparte' : as === 'provider' ? 'por una condición' : null;
    const promesa = name ? `la promesa de ${name}` : 'una promesa';
    const details = [role, days ? `desde hace ${daysText(days)}` : null].filter((v): v is string => v !== null);
    const short = `${promesa}${forCourse}${details.length ? `, ${details.join(', ')}` : ''}`;
    const phrase = `${promesa}${forCourse} espera tu respuesta${withSpace(role)}${days ? ` desde hace ${daysText(days)}` : ''}`;
    return { no, short, phrase, days };
  }

  const who: 'realizador' | 'contraparte' | null = as === 'realizador' ? 'realizador' : as === 'contraparte' ? 'contraparte' : null;
  const rawWhen = own(item, 'when');
  const phase: 'coming' | 'passed' | null =
    rawWhen === 'm30' || rawWhen === 'm7' ? 'coming' : rawWhen === '0' || rawWhen === 0 ? 'passed' : null;
  const fecha = fechaText(own(item, 'fecha'));
  // «tu promesa para el 5° A», «la promesa de Marta Ríos para el 5° A», or «una promesa para el 5° A».
  const promesa =
    who === 'realizador' ? `tu promesa${forCourse}` : who === 'contraparte' && name ? `la promesa de ${name}${forCourse}` : `una promesa${forCourse}`;
  const what = no === 12 ? `un hito de ${promesa}` : promesa;
  let tail: string;
  if (phase === 'coming') tail = fecha ? `vence el ${fecha}` : 'vence pronto';
  else if (phase === 'passed') tail = fecha ? `pasó su fecha, el ${fecha}` : 'pasó su fecha';
  else tail = 'tiene una fecha que revisar';
  const phrase = `${what} ${tail}`;
  return { no, short: phrase, phrase, days: null, as: who, phase, name, fecha };
}

/** The title PRD 10 gives a single item of reminder 12 or 18. */
function singleTitle(item: DigestItem): string {
  const theirs = item.as === 'contraparte' && item.name ? `la promesa de ${item.name}` : null;
  if (item.no === 12) {
    if (item.as === 'realizador') return item.phase === 'passed' ? 'Un hito de tu promesa pasó su fecha' : 'Se acerca un hito de tu promesa';
    if (theirs) return item.phase === 'passed' ? `Un hito de ${theirs} pasó su fecha` : `Se acerca un hito de ${theirs}`;
    return item.phase === 'passed' ? 'Un hito de una promesa pasó su fecha' : 'Se acerca un hito de una promesa';
  }
  const own18 = item.as === 'realizador' ? 'Tu promesa' : theirs ? capitalize(theirs) : 'Una promesa';
  if (item.phase === 'passed') return `${own18} pasó su fecha`;
  if (item.phase === 'coming') return item.fecha ? `${own18} vence el ${item.fecha}` : `${own18} vence pronto`;
  return `${own18} tiene una fecha que revisar`;
}

/** What a single item of reminder 12 or 18 asks of its reader. */
function singleAdvice(item: DigestItem): string {
  if (item.as !== 'realizador') return 'puedes verla en Diseño 2027.';
  if (item.no === 12) {
    return item.phase === 'passed'
      ? 'si ya lo cumpliste, declara su cumplimiento con la evidencia; si necesitas otra fecha, propón una renegociación.'
      : 'si ya lo cumpliste, declara su cumplimiento con la evidencia en Diseño 2027.';
  }
  return item.phase === 'passed'
    ? 'si ya la cumpliste, declara su cumplimiento; si necesitas otra fecha, propón una renegociación.'
    : 'cuando la cumplas, declara su cumplimiento con la evidencia y el material de legado en Diseño 2027.';
}

/**
 * Event 11 (`diseno_recordatorios`), the ONE reminder email of a person's day (PRD 10: reminders 11, 12 and 18 are
 * gathered in one email). Reminder 11 alone, to the contraparte or provider, keeps release 3's words: «Una promesa
 * espera tu respuesta desde hace [n] días» for one; «[n] promesas esperan tu respuesta» for several. A single item
 * of reminder 12 or 18 takes PRD 10's title («Se acerca un hito de tu promesa», «Un hito de la promesa de [Nombre]
 * pasó su fecha», «Tu promesa vence el [fecha]», «La promesa de [Nombre] pasó su fecha»); several items of which one
 * is of reminder 12 or 18: «Tienes [n] recordatorios en Diseño 2027», each item worded as its kind. Lists the items
 * the payload holds (at most 15, cut by length), counts the rest, and always opens the home. Never a hito's name or
 * any text of the promesa: only the course, the person's name, the days waited and the date.
 */
function recordatorios(data: Record<string, unknown>): RenderedDisenoNotice {
  const rawItems = own(data, 'items');
  const items: DigestItem[] = [];
  if (Array.isArray(rawItems)) {
    for (const raw of rawItems.slice(0, 15)) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const item = digestItem(raw as Record<string, unknown>);
      if (item) items.push(item);
    }
  }
  const rawCount = own(data, 'count');
  const count = Math.max(
    typeof rawCount === 'number' && Number.isInteger(rawCount) && rawCount >= 0 && rawCount <= 100000 ? rawCount : 0,
    items.length
  );

  if (items.some((item) => item.no !== 11)) return mixedDigest(items, count);

  const one = count <= 1;
  const firstDays = items[0]?.days ?? null;
  const title = one
    ? `Una promesa espera tu respuesta${firstDays ? ` desde hace ${daysText(firstDays)}` : ''}`
    : `${count} promesas esperan tu respuesta`;

  let description: string;
  if (items.length === 0) {
    description = one
      ? 'Una promesa espera tu respuesta: entra a Diseño 2027 para responder.'
      : `${count} promesas esperan tu respuesta: entra a Diseño 2027 para responder.`;
  } else {
    const shown: string[] = [];
    let length = 0;
    for (const item of items) {
      if (length + item.short.length > DIGEST_TEXT_MAX) break;
      shown.push(item.short);
      length += item.short.length + 2;
    }
    const rest = count - shown.length;
    const more = rest > 0 ? `; y ${rest === 1 ? 'una promesa más' : `${rest} promesas más`}` : '';
    description = `${one ? 'Espera' : 'Esperan'} tu respuesta: ${shown.join('; ')}${more}. Entra a Diseño 2027 para responder.`;
  }
  return notice(title, description, DISENO_HOME_PATH);
}

/** The digest when at least one item is of reminder 12 or 18 (items is never empty here). */
function mixedDigest(items: DigestItem[], count: number): RenderedDisenoNotice {
  if (count <= 1 && items.length === 1) {
    const item = items[0];
    return notice(singleTitle(item), `${capitalize(item.phrase)}: ${singleAdvice(item)}`, DISENO_HOME_PATH);
  }
  const shown: string[] = [];
  let length = 0;
  for (const item of items) {
    if (length + item.phrase.length > DIGEST_TEXT_MAX) break;
    shown.push(item.phrase);
    length += item.phrase.length + 2;
  }
  const rest = count - shown.length;
  const more = rest > 0 ? `; y ${rest === 1 ? 'un recordatorio más' : `${rest} recordatorios más`}` : '';
  return notice(
    `Tienes ${count} recordatorios en Diseño 2027`,
    `Tus recordatorios de hoy: ${shown.join('; ')}${more}. Entra a Diseño 2027 para verlos.`,
    DISENO_HOME_PATH
  );
}

/** «del 5° A», «del 5° A y del 6° B», «del 5° A, del 6° B, del 7° C y 2 más». */
function labelList(value: unknown): string | null {
  const list = Array.isArray(value) ? value : [value];
  const labels = list.map((v) => subject3(v)).filter((v): v is Subject3 => v !== null).map((s) => s.of);
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0];
  if (labels.length <= LABELS_SHOWN) return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
  return `${labels.slice(0, LABELS_SHOWN).join(', ')} y ${labels.length - LABELS_SHOWN} más`;
}

/**
 * Event 21 (`diseno_contraparte`). `kind: assigned`: to the person a cargo «Tu contraparte es [Nombre]», to the
 * contraparte «Eres contraparte de [Nombre]»; `kind: ended`: a notice of the end to each; `kind: waiting`, to the
 * equipo directivo: «[Nombre] necesita una contraparte para sus promesas».
 */
function contraparte(data: Record<string, unknown>): RenderedDisenoNotice {
  const kind = own(data, 'kind');
  const to = own(data, 'to');
  const realizador = person(data, 'realizador_name');
  const cp = person(data, 'contraparte_name');
  const where = inSchool(own(data, 'school_name'));
  const year = cleanYear(own(data, 'year'));
  const path = noticePath(own(data, 'path'));
  const promesas = `promesas${withSpace(year ? String(year) : null)}${withSpace(labelList(own(data, 'subject_labels')))}`;
  const someone = 'una persona a cargo';

  if (kind === 'assigned' && to === 'realizador') {
    return notice(
      cp ? `Tu contraparte es ${cp}` : 'Ya tienes contraparte',
      `${cp ?? 'Una persona'} es ahora tu contraparte para tus ${promesas} ${where}: cuando propongas una promesa, le llegará para que la acepte o te la devuelva.`,
      path
    );
  }
  if (kind === 'assigned' && to === 'contraparte') {
    return notice(
      `Eres contraparte de ${realizador ?? someone}`,
      `Ahora eres contraparte de ${realizador ?? someone} para sus ${promesas} ${where}: cuando te proponga una promesa, te avisaremos para que la revises.`,
      path
    );
  }
  if (kind === 'ended' && to === 'contraparte') {
    return notice(
      `Ya no eres contraparte de ${realizador ?? someone}`,
      `Dejaste de ser contraparte de ${realizador ?? someone} para sus ${promesas} ${where}: ya no te llegarán sus propuestas.`,
      DISENO_HOME_PATH
    );
  }
  if (kind === 'ended' && to === 'realizador') {
    return notice(
      cp ? `Ya no tienes a ${cp} como contraparte` : 'Ya no tienes contraparte',
      `${cp ? `${cp} dejó de ser tu contraparte` : 'Dejaste de tener contraparte'} para tus ${promesas} ${where}: mientras no tengas una, puedes seguir escribiendo tus promesas como borradores.`,
      path
    );
  }
  if (kind === 'waiting') {
    const course = subject3(own(data, 'subject_label'));
    return notice(
      `${realizador ?? 'Una persona a cargo'} necesita una contraparte para sus promesas`,
      `${realizador ?? 'Una persona'} está a cargo${withSpace(course?.of ?? null)}${year ? ` en ${year}` : ''} ${where} y no tiene contraparte: asígnale una en «Diseño 2027 del colegio», en la pestaña «Contrapartes», para que pueda proponer sus promesas.`,
      path
    );
  }
  return notice(
    'Hubo un cambio de contraparte en Diseño 2027',
    `Hubo un cambio en las contrapartes de Diseño 2027 ${where}: puedes verlo en Diseño 2027.`,
    DISENO_HOME_PATH
  );
}

// ============================================================================
// Release 4: events 13, 14, 15, 16, 19, 20 and 22 (PRD 10). Payloads: R4 contract section 6 (the release 4
// migrations): `diseno_promesa_payload` plus `to` and the keys named (`kind`, `answer`); event 22
// `diseno_people_payload` plus `to`, `new_name`, `earlier_name` and `path`. Each form is chosen from the payload's own
// `kind`, `to` and `answer`; an unknown or missing one gives a calm general form that tells nobody anything untrue.
// Never a hito's name, an avance's text, a condición's text, a reason, a comment, a reconocimiento, a reclamo or a
// reparación: the reader opens the promesa for those.
// ============================================================================

export const DISENO_HITO_EVENT = 'diseno_hito';
export const DISENO_AVANCE_EVENT = 'diseno_avance';
export const DISENO_CONDICION_ALERTA_EVENT = 'diseno_condicion_alerta';
export const DISENO_RENEGOCIACION_EVENT = 'diseno_renegociacion';
export const DISENO_CUMPLIMIENTO_EVENT = 'diseno_cumplimiento';
export const DISENO_RECLAMO_EVENT = 'diseno_reclamo';
export const DISENO_CAMBIO_A_CARGO_EVENT = 'diseno_cambio_a_cargo';

/** The event types of release 4, in PRD order (13, 14, 15, 16, 19, 20, 22). Reminders 12 and 18 ride on event 11. */
export const DISENO_RELEASE_4_EVENTS = [
  DISENO_HITO_EVENT,
  DISENO_AVANCE_EVENT,
  DISENO_CONDICION_ALERTA_EVENT,
  DISENO_RENEGOCIACION_EVENT,
  DISENO_CUMPLIMIENTO_EVENT,
  DISENO_RECLAMO_EVENT,
  DISENO_CAMBIO_A_CARGO_EVENT,
] as const;

/**
 * Event 13 (`diseno_hito`). `kind: declarado`, to the contraparte: «[Nombre] declaró cumplido un hito»;
 * `kind: reconocido`, to the realizador: «[Nombre] reconoció tu hito», to the audience (notice) a form naming the
 * realizador; `kind: devuelto`, to the realizador: «[Nombre] te devolvió un hito con un comentario».
 */
function hito(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path, to } = promesaParts(data);
  const kind = own(data, 'kind');
  if (kind === 'declarado') {
    const who = actor ?? realizador;
    return notice(
      who ? `${who} declaró cumplido un hito` : 'Se declaró cumplido un hito',
      `${who ?? 'La persona a cargo'} declaró cumplido un hito de su promesa${forCourse} ${where}, con su evidencia: revísala y declara tu satisfacción con un reconocimiento, o devuélvelo con un comentario.`,
      path
    );
  }
  if (kind === 'reconocido' && to === 'realizador') {
    return notice(
      actor ? `${actor} reconoció tu hito` : 'Reconocieron tu hito',
      `${actor ?? 'Tu contraparte'} declaró su satisfacción con un hito de tu promesa${forCourse} ${where}: el hito quedó «Cerrado» y puedes leer su reconocimiento en Diseño 2027.`,
      path
    );
  }
  if (kind === 'reconocido') {
    return notice(
      actor && realizador ? `${actor} reconoció un hito de ${realizador}` : `Se cerró un hito de una promesa${forCourse}`,
      `Un hito de la promesa${realizador ? ` de ${realizador}` : ''}${forCourse} ${where} quedó «Cerrado» con un reconocimiento: puedes verlo en Diseño 2027.`,
      path
    );
  }
  if (kind === 'devuelto') {
    return notice(
      `${actor ?? 'Tu contraparte'} te devolvió un hito con un comentario`,
      `${actor ?? 'Tu contraparte'} te devolvió con un comentario un hito de tu promesa${forCourse} ${where}: léelo, completa lo que haga falta y vuelve a declararlo.`,
      path
    );
  }
  return notice(
    `Hubo un cambio en un hito de una promesa${forCourse}`,
    `Hubo un cambio en un hito de una promesa${forCourse} ${where}: puedes verlo en Diseño 2027.`,
    path
  );
}

/** Event 14 (`diseno_avance`), notice only: «[Nombre] dio cuenta de un avance», to the contraparte and collaborators. */
function avance(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path, to } = promesaParts(data);
  const who = actor ?? realizador;
  const title = who ? `${who} dio cuenta de un avance` : `Hay un avance nuevo en una promesa${forCourse}`;
  const lead = `${who ?? 'La persona a cargo'} dio cuenta de un avance en su promesa${forCourse} ${where}`;
  if (to === 'contraparte') return notice(title, `${lead}: puedes leerlo y responderle en Diseño 2027.`, path);
  return notice(title, `${lead}: puedes leerlo en Diseño 2027.`, path);
}

/** Event 15 (`diseno_condicion_alerta`), to the provider and the contraparte: «[Nombre] avisa que una condición no se está cumpliendo». */
function condicionAlerta(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path, to } = promesaParts(data);
  const who = actor ?? realizador;
  const title = who ? `${who} avisa que una condición no se está cumpliendo` : 'Una condición no se está cumpliendo';
  const lead = `${who ?? 'La persona a cargo'} avisa que una condición de su promesa${forCourse} ${where}`;
  if (to === 'provider') {
    return notice(title, `${lead}, en la que te nombró, no se está cumpliendo: léela y responde si ya quedó resuelta.`, path);
  }
  if (to === 'contraparte') {
    return notice(title, `${lead}, de la que eres contraparte, no se está cumpliendo: puedes verla en Diseño 2027.`, path);
  }
  return notice(title, `${lead} no se está cumpliendo: puedes verla en Diseño 2027.`, path);
}

/**
 * Event 16 (`diseno_renegociacion`). `kind: propuesta`, to the contraparte: «[Nombre] te propone renegociar una
 * promesa»; `kind: respuesta`, to the realizador: «[Nombre] respondió a tu renegociación», with `answer`
 * aceptada|rechazada|no_puedo choosing the sentence (no_puedo comes from a provider).
 */
function renegociacion(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path } = promesaParts(data);
  const kind = own(data, 'kind');
  const answer = own(data, 'answer');
  if (kind === 'propuesta') {
    const who = actor ?? realizador;
    return notice(
      who ? `${who} te propone renegociar una promesa` : 'Te proponen renegociar una promesa',
      `${who ?? 'La persona a cargo'} propone renegociar su promesa${forCourse} ${where} con nuevos términos, y explica por qué: léelos y acéptalos, o recházalos con un comentario. Mientras tanto siguen valiendo los términos acordados.`,
      path
    );
  }
  if (kind === 'respuesta') {
    const title = actor ? `${actor} respondió a tu renegociación` : 'Respondieron a tu renegociación';
    let description: string;
    if (answer === 'aceptada') {
      description = `${actor ?? 'Tu contraparte'} aceptó la renegociación de tu promesa${forCourse} ${where}: los nuevos términos valen en cuanto cada condición nueva o cambiada tenga «Cuenta conmigo». Puedes ver en qué va en Diseño 2027.`;
    } else if (answer === 'rechazada') {
      description = `${actor ?? 'Tu contraparte'} rechazó con un comentario la renegociación de tu promesa${forCourse} ${where}: siguen valiendo los términos acordados. Puedes leer su comentario en Diseño 2027.`;
    } else if (answer === 'no_puedo') {
      description = `${actor ?? 'Una persona que nombraste'} respondió «No puedo» a una condición de la renegociación de tu promesa${forCourse} ${where}: la renegociación terminó y siguen valiendo los términos acordados.`;
    } else {
      description = `${actor ?? 'Alguien'} respondió a la renegociación de tu promesa${forCourse} ${where}: puedes ver su respuesta en Diseño 2027.`;
    }
    return notice(title, description, path);
  }
  return notice(
    `Hubo un cambio en una renegociación${forCourse}`,
    `Hubo un cambio en la renegociación de una promesa${forCourse} ${where}: puedes verlo en Diseño 2027.`,
    path
  );
}

/**
 * Event 19 (`diseno_cumplimiento`). `kind: declarado`, to the contraparte: «[Nombre] declaró cumplida su promesa»;
 * `kind: satisfaccion`, to the realizador: «[Nombre] declaró su satisfacción con tu promesa», to the audience
 * (notice) a form naming the realizador.
 */
function cumplimiento(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path, to } = promesaParts(data);
  const kind = own(data, 'kind');
  if (kind === 'declarado') {
    const who = actor ?? realizador;
    return notice(
      who ? `${who} declaró cumplida su promesa` : 'Se declaró cumplida una promesa',
      `${who ?? 'La persona a cargo'} declaró cumplida su promesa${forCourse} ${where}, con su evidencia y su material de legado: revísala y declara tu satisfacción con un reconocimiento, o abre un reclamo si hay diferencia entre lo prometido y lo recibido.`,
      path
    );
  }
  if (kind === 'satisfaccion' && to === 'realizador') {
    return notice(
      actor ? `${actor} declaró su satisfacción con tu promesa` : 'Declararon su satisfacción con tu promesa',
      `${actor ?? 'Tu contraparte'} declaró su satisfacción con tu promesa${forCourse} ${where}: tu promesa quedó «Cumplida» y puedes leer su reconocimiento en Diseño 2027.`,
      path
    );
  }
  if (kind === 'satisfaccion') {
    return notice(
      actor && realizador ? `${actor} declaró su satisfacción con la promesa de ${realizador}` : `Se cumplió una promesa${forCourse}`,
      `La promesa${realizador ? ` de ${realizador}` : ''}${forCourse} ${where} quedó «Cumplida»: puedes verla en Diseño 2027.`,
      path
    );
  }
  return notice(
    `Hubo un cambio en el cierre de una promesa${forCourse}`,
    `Hubo un cambio en el cierre de una promesa${forCourse} ${where}: puedes verlo en Diseño 2027.`,
    path
  );
}

/**
 * Event 20 (`diseno_reclamo`). `kind: reclamo`, to the realizador: «[Nombre] abrió un reclamo sobre tu promesa»;
 * `kind: reparacion`, to the contraparte: «[Nombre] te propone una reparación»; `kind: respuesta`, to the realizador:
 * «[Nombre] respondió a tu reparación», with `answer` aceptada|devuelta. A reclamo is not blame (PRD 8.5).
 */
function reclamo(data: Record<string, unknown>): RenderedDisenoNotice {
  const { forCourse, realizador, actor, where, path } = promesaParts(data);
  const kind = own(data, 'kind');
  const answer = own(data, 'answer');
  if (kind === 'reclamo') {
    return notice(
      actor ? `${actor} abrió un reclamo sobre tu promesa` : 'Se abrió un reclamo sobre tu promesa',
      `${actor ?? 'Tu contraparte'} abrió un reclamo sobre tu promesa${forCourse} ${where}. Un reclamo no es una culpa: dice la diferencia entre lo prometido y lo recibido. Léelo y propón una reparación.`,
      path
    );
  }
  if (kind === 'reparacion') {
    const who = actor ?? realizador;
    return notice(
      who ? `${who} te propone una reparación` : 'Te proponen una reparación',
      `${who ?? 'La persona a cargo'} responde con una reparación al reclamo que abriste sobre su promesa${forCourse} ${where}: léela y acéptala, o devuélvela con un comentario.`,
      path
    );
  }
  if (kind === 'respuesta') {
    const title = actor ? `${actor} respondió a tu reparación` : 'Respondieron a tu reparación';
    let description: string;
    if (answer === 'aceptada') {
      description = `${actor ?? 'Tu contraparte'} aceptó tu reparación de la promesa${forCourse} ${where}: la promesa quedó «Cerrada con reparación» y puedes verla en Diseño 2027.`;
    } else if (answer === 'devuelta') {
      description = `${actor ?? 'Tu contraparte'} te devolvió con un comentario tu reparación de la promesa${forCourse} ${where}: léelo y propón una reparación nueva.`;
    } else {
      description = `${actor ?? 'Tu contraparte'} respondió a tu reparación de la promesa${forCourse} ${where}: puedes ver su respuesta en Diseño 2027.`;
    }
    return notice(title, description, path);
  }
  return notice(
    `Hubo un cambio en un reclamo${forCourse}`,
    `Hubo un cambio en el reclamo de una promesa${forCourse} ${where}: puedes verlo en Diseño 2027.`,
    path
  );
}

/**
 * Event 22 (`diseno_cambio_a_cargo`). `to: nueva`: «Ahora estás a cargo del Diseño 2027 del [curso]» (PRD 10);
 * `to: anterior`: «Ya no estás a cargo del Diseño 2027 del [curso]», to the home (the person no longer opens the
 * diseño), or to the platform's start page when the database wrote exactly that (the home has nothing left of
 * theirs, so it would be not found); never to the diseño; `to: contraparte` and `to: collaborator`: «[Nombre] está ahora a cargo del Diseño 2027 del [curso]».
 * Never says whether the open promesas passed or were revoked: the page shows what happened.
 */
function cambioACargo(data: Record<string, unknown>): RenderedDisenoNotice {
  const dis = disenoOf(subject3(own(data, 'subject_label'), own(data, 'subject_kind')));
  const where = inSchool(own(data, 'school_name'));
  const path = noticePath(own(data, 'path'));
  const nueva = person(data, 'new_name');
  const anterior = person(data, 'earlier_name');
  const to = own(data, 'to');
  const instead = anterior ? `, en lugar de ${anterior}` : '';

  if (to === 'nueva') {
    return notice(
      `Ahora estás a cargo del ${dis}`,
      `Desde ahora estás a cargo del ${dis} ${where}${instead}: entra a Diseño 2027 para ver su legado, sus personas y sus promesas.`,
      path
    );
  }
  if (to === 'anterior') {
    return notice(
      `Ya no estás a cargo del ${dis}`,
      `${nueva ? `Desde ahora ${nueva} está a cargo` : 'Desde ahora otra persona está a cargo'} del ${dis} ${where}: la historia de sus promesas guarda con tu nombre lo que hiciste.`,
      own(data, 'path') === PLATFORM_START_PATH ? PLATFORM_START_PATH : DISENO_HOME_PATH
    );
  }
  const title = nueva ? `${nueva} está ahora a cargo del ${dis}` : `Cambió la persona a cargo del ${dis}`;
  const lead = `${nueva ? `${nueva} está ahora a cargo` : 'Cambió la persona a cargo'} del ${dis} ${where}${instead}`;
  if (to === 'contraparte') {
    return notice(title, `${lead}: como contraparte, puedes ver en Diseño 2027 en qué quedaron sus promesas.`, path);
  }
  if (to === 'collaborator') return notice(title, `${lead}: puedes verlo en Diseño 2027.`, path);
  return notice(`Cambió la persona a cargo del ${dis}`, `Cambió la persona a cargo del ${dis} ${where}: puedes verlo en Diseño 2027.`, DISENO_HOME_PATH);
}
