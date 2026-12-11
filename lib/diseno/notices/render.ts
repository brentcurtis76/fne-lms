/**
 * Diseño 2027: the words of its notices. Release 1 words event 23 (`diseno_activado`); release 2 adds events 1
 * (`diseno_legado_entregado`), 2 (`diseno_sin_legado`), 3 (`diseno_informe_version`) and 24
 * (`diseno_informe_disponible`); release 3 adds events 4, 5, 6, 7, 8, 9, 10, 11 (the reminder digest), 17 and 21
 * (`DISENO_RELEASE_3_EVENTS`).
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

/**
 * Event 11 (`diseno_recordatorios`), the reminder digest, to the contraparte or provider: «Una promesa espera tu
 * respuesta desde hace [n] días» for one; «[n] promesas esperan tu respuesta» for several. Lists the items the
 * payload holds (at most 15, cut by length), counts the rest, and always opens the home.
 */
function recordatorios(data: Record<string, unknown>): RenderedDisenoNotice {
  const rawItems = own(data, 'items');
  const items: Array<{ text: string; days: number | null }> = [];
  if (Array.isArray(rawItems)) {
    for (const raw of rawItems.slice(0, 15)) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const item = raw as Record<string, unknown>;
      const course = subject3(own(item, 'subject_label'));
      const name = person(item, 'realizador_name');
      const days = cleanDays(own(item, 'days'));
      const as = own(item, 'as');
      const role = as === 'contraparte' ? 'como contraparte' : as === 'provider' ? 'por una condición' : null;
      const promesa = name ? `la promesa de ${name}` : 'una promesa';
      const details = [role, days ? `desde hace ${daysText(days)}` : null].filter((v): v is string => v !== null);
      items.push({ text: `${promesa}${withSpace(course?.for ?? null)}${details.length ? `, ${details.join(', ')}` : ''}`, days });
    }
  }
  const rawCount = own(data, 'count');
  const count = Math.max(
    typeof rawCount === 'number' && Number.isInteger(rawCount) && rawCount >= 0 && rawCount <= 100000 ? rawCount : 0,
    items.length
  );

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
      if (length + item.text.length > DIGEST_TEXT_MAX) break;
      shown.push(item.text);
      length += item.text.length + 2;
    }
    const rest = count - shown.length;
    const more = rest > 0 ? `; y ${rest === 1 ? 'una promesa más' : `${rest} promesas más`}` : '';
    description = `${one ? 'Espera' : 'Esperan'} tu respuesta: ${shown.join('; ')}${more}. Entra a Diseño 2027 para responder.`;
  }
  return notice(title, description, DISENO_HOME_PATH);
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
