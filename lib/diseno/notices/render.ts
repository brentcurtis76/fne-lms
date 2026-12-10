/**
 * Diseño 2027: the words of its notices (release 1 words only event 23, `diseno_activado`).
 *
 * Pure functions, no imports: the dispatcher renders from a ledger row's payload, and the platform's event
 * registry (`lib/notificationEvents.ts`) shows the same words. No notice carries a level, a score or any text
 * taken from a registro or a legado.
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
  if (eventType !== DISENO_ACTIVADO_EVENT) return null;
  const schoolName =
    payload !== null && typeof payload === 'object' ? (payload as Record<string, unknown>).school_name : undefined;
  return {
    title: DISENO_ACTIVADO_TITLE,
    description: disenoActivadoDescription(schoolName),
    relatedUrl: DISENO_ACTIVADO_PATH,
  };
}
