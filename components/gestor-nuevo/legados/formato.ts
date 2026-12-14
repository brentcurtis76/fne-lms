/**
 * «Legados» (Diseño 2027, release 2): small pure helpers the per-school list and its pop-ups share — dates in
 * Chile time, names joined, vía names, and the platform's signed-in address of a version's PDF (never a storage
 * address). Safe in the browser.
 */
import { AREA_LABELS, type TransformationArea } from '@/types/assessment-builder';

const DIA = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const DIA_CHILE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' });
const HORA_CHILE = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
const HOY = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Santiago' });

/** «2 de diciembre de 2026» for a stored day `2026-12-02`; the text as it is when it is not such a day. */
export function diaTexto(day: string | null | undefined): string {
  if (!day) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!match) return day;
  const at = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(at.getTime()) ? day : DIA.format(at);
}

/** A moment in Chile time, «4 de diciembre de 2026, 10:30». */
export function momentoTexto(at: string | null | undefined): string {
  if (!at) return '—';
  const when = new Date(at);
  return Number.isNaN(when.getTime()) ? '—' : `${DIA_CHILE.format(when)}, ${HORA_CHILE.format(when)}`;
}

/** The day of a moment, in Chile time: «14 de noviembre de 2026». */
export function diaDeMomento(at: string | null | undefined): string {
  if (!at) return '—';
  const when = new Date(at);
  return Number.isNaN(when.getTime()) ? '—' : DIA_CHILE.format(when);
}

/** Today in Chile as `YYYY-MM-DD`. */
export function hoyEnChile(now: Date = new Date()): string {
  return HOY.format(now);
}

/** «Ana», «Ana y Tomás», «Ana, Tomás y Elena». */
export function unirNombres(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/** The people's name of a vía (`evaluacion` → «Evaluación»). */
export function viaNombre(area: string): string {
  return AREA_LABELS[area as TransformationArea] ?? area;
}

/** The vías a course informe may cover, in the platform's order (their rule is «docente del curso»). */
export const VIAS_DEL_CURSO: readonly string[] = ['personalizacion', 'aprendizaje', 'evaluacion', 'trabajo_docente', 'familias'];

/** The signed-in address that saves a version's PDF («Descargar»); the route checks the person on every request. */
export function descargaInforme(versionId: string): string {
  return `/api/diseno/informes/${encodeURIComponent(versionId)}/archivo?descargar=1`;
}
