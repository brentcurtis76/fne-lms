/**
 * Diseño 2027, release 4: the words of the screens that follow a promesa (PRD 8.3; pictures 06 and 08b) and the
 * small pure computations they need (the Gantt's months, the links). Pure; safe in the browser. Dates are shown as
 * the server wrote them, in Spanish; an instant is shown as its day in Chile.
 */
import { chileDay } from '../../../../lib/diseno/shared';
import type { SeguimientoEnlace, SeguimientoHito, SeguimientoOferta } from './tipos';

// ---------------------------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------------------------

const DAY = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const DAY_SHORT = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;
export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;

function parts(day: string | null | undefined): { y: number; m: number; d: number } | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return null;
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function utc(day: string | null | undefined): Date | null {
  const p = parts(day);
  return p ? new Date(Date.UTC(p.y, p.m - 1, p.d)) : null;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** «30 de noviembre de 2027» from «2027-11-30»; null when it is not a day. */
export function diaTexto(day: string | null | undefined): string | null {
  const at = utc(day);
  return at ? DAY.format(at) : null;
}

/** «30 de noviembre» (the year is the promesa's). */
export function diaCorto(day: string | null | undefined): string | null {
  const at = utc(day);
  return at ? DAY_SHORT.format(at) : null;
}

/** The day in Chile of an instant the server wrote («2027-06-10T14:00:00Z» → «2027-06-10»); null if unreadable. */
export function diaDeInstante(instant: string | null | undefined): string | null {
  if (!instant) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(instant)) return instant;
  const at = new Date(instant);
  return Number.isNaN(at.getTime()) ? null : chileDay(at);
}

/** «10 de junio de 2027» from an instant. */
export function momentoTexto(instant: string | null | undefined): string | null {
  return diaTexto(diaDeInstante(instant));
}

/** «10 de junio» from an instant. */
export function momentoCorto(instant: string | null | undefined): string | null {
  return diaCorto(diaDeInstante(instant));
}

/** A hito's months as people say them: «Abril a mayo», «Junio», «Desde abril», «Hasta el 30 de mayo». */
export function hitoMeses(mesInicio: string | null, fechaFin: string | null): string | null {
  const a = parts(mesInicio);
  const b = parts(fechaFin);
  if (a && b) {
    if (a.y === b.y && a.m === b.m) return capital(MESES[a.m - 1]);
    return `${capital(MESES[a.m - 1])} a ${MESES[b.m - 1]}`;
  }
  if (a) return `Desde ${MESES[a.m - 1]}`;
  if (b) return `Hasta el ${diaCorto(fechaFin)}`;
  return null;
}

/** The first name of a person («Marta» of «Marta Ríos»). */
export function primerNombre(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The Gantt («Carta Gantt»)
// ---------------------------------------------------------------------------------------------------------------

/** A month of the promesa's year, 1..12, of a day (a day of another year is held to the year's edge). */
function mesDelAno(day: string | null | undefined, year: number): number | null {
  const p = parts(day);
  if (!p) return null;
  if (p.y < year) return 1;
  if (p.y > year) return 12;
  return p.m;
}

export interface GanttMeses {
  /** First and last month drawn, 1..12. */
  desde: number;
  hasta: number;
}

/**
 * The months the Gantt draws: from March (the school year) or the earliest hito start, whichever is earlier, to
 * the promesa's month or the latest hito end, whichever is later. Without a date, to November.
 */
export function ganttMeses(year: number, hitos: SeguimientoHito[], fecha: string | null): GanttMeses {
  let desde = 3;
  let hasta = mesDelAno(fecha, year) ?? 11;
  for (const h of hitos) {
    const a = mesDelAno(h.mes_inicio, year);
    const b = mesDelAno(h.fecha_fin, year);
    for (const m of [a, b]) {
      if (m === null) continue;
      if (m < desde) desde = m;
      if (m > hasta) hasta = m;
    }
  }
  if (hasta < desde) hasta = desde;
  return { desde, hasta };
}

/** A hito's bar as months of the year (start and end included); null when the hito has no date. */
export function ganttBarra(hito: SeguimientoHito, year: number): { inicio: number; fin: number } | null {
  const a = mesDelAno(hito.mes_inicio, year);
  const b = mesDelAno(hito.fecha_fin, year);
  if (a === null && b === null) return null;
  const inicio = a ?? (b as number);
  const fin = b ?? inicio;
  return fin < inicio ? { inicio: fin, fin: inicio } : { inicio, fin };
}

/**
 * Where a day falls on the drawn months, 0..1 from the left edge; null when it is outside them (or not a day).
 * Used for «Hoy» and for the closing dot.
 */
export function ganttPosicion(day: string | null | undefined, year: number, meses: GanttMeses): number | null {
  const p = parts(day);
  if (!p || p.y !== year || p.m < meses.desde || p.m > meses.hasta) return null;
  const dias = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
  const n = meses.hasta - meses.desde + 1;
  return (p.m - meses.desde + (Math.min(p.d, dias) - 0.5) / dias) / n;
}

/** «Hoy · 12 jun». */
export function hoyEtiqueta(day: string): string {
  const p = parts(day);
  return p ? `Hoy · ${p.d} ${MESES_CORTOS[p.m - 1].toLowerCase()}` : 'Hoy';
}

/** «Marzo a noviembre». */
export function ganttRango(meses: GanttMeses): string {
  if (meses.desde === meses.hasta) return capital(MESES[meses.desde - 1]);
  return `${capital(MESES[meses.desde - 1])} a ${MESES[meses.hasta - 1]}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Set texts
// ---------------------------------------------------------------------------------------------------------------

export const T = {
  gantt: 'Carta Gantt',
  ganttLeyenda: 'Leyenda',
  hoy: 'Hoy',
  cierreEtiqueta: 'Cierre',
  cierreNombre: 'Declaración de cumplimiento, material de legado y evaluación cualitativa',
  cierreLinea: 'El cierre de toda promesa',
  hitos: 'Hitos',
  hito: 'Hito',
  sinNombre: 'Hito sin nombre',
  sinHitos: 'Esta promesa no tiene hitos.',
  loMostraran: 'Lo mostrarán:',
  declaracion: 'Declaración de cumplimiento',
  reconocimiento: 'Reconocimiento',
  comentarioDevuelto: 'Comentario al devolverlo',
  personasPosible: 'Personas que lo hicieron posible:',
  avances: 'Avances',
  sinAvances: 'Aún no hay avances.',
  sobreHito: 'Sobre el',
  respuesta: 'Respuesta',
  responder: 'Responder',
  enviarRespuesta: 'Enviar respuesta',
  tuRespuesta: 'Tu respuesta',
  cancelar: 'Cancelar',
  enlaces: 'Enlaces',
  agregarEnlace: 'Agregar enlace',
  direccion: 'Dirección',
  direccionAyuda: 'Empieza con https://',
  nombreEnlace: 'Nombre del enlace',
  nombreEnlaceAyuda: 'Opcional. Así se verá en la promesa.',
  // Acts (buttons and window titles)
  declararHito: 'Declarar cumplimiento del hito',
  declararHitoBoton: 'Declarar cumplimiento',
  satisfaccion: 'Declarar satisfacción',
  devolver: 'Devolver con un comentario',
  devolverBoton: 'Devolver el hito',
  darCuenta: 'Dar cuenta de un avance',
  darCuentaBoton: 'Dar cuenta del avance',
  // Fields
  queSeHizo: '¿Qué se hizo?',
  queSeHizoAyuda: 'Cuenta cómo se cumplió el hito.',
  evidencia: 'Enlaces a la evidencia',
  evidenciaAyuda: 'Al menos uno.',
  personas: 'Personas que lo hicieron posible',
  personasAyuda: 'Opcional. Escribe sus nombres.',
  reconocimientoAyudaSin: 'Llega a quien está a cargo y queda en la promesa.',
  comentario: 'Comentario',
  queAvanzaste: '¿Qué avanzaste?',
  sobre: 'Sobre',
  todaLaPromesa: 'Toda la promesa',
  enlacesAvanceAyuda: 'Opcional.',
  respuestaCampo: 'Tu respuesta al avance',
  tuRespuestaHito: 'Tu respuesta al hito',
  // Messages
  noteRequired: 'Escribe qué se hizo.',
  linksRequired: 'Agrega al menos un enlace a la evidencia.',
  reconocimientoRequired: 'Escribe un reconocimiento.',
  commentRequired: 'Escribe un comentario: ayuda a ajustar el hito.',
  textoRequired: 'Escribe qué avanzaste.',
  answerRequired: 'Escribe tu respuesta.',
  urlInvalid: 'Revisa la dirección: debe empezar con https:// y no tener espacios.',
  labelTooLong: 'El nombre del enlace puede tener hasta 200 caracteres.',
  linksTooMany: 'Son demasiados enlaces. Deja los más importantes.',
  failed: 'No se pudo completar la acción. Inténtalo de nuevo.',
} as const;

/** «Hito 3». */
export function hitoNumero(n: number): string {
  return `${T.hito} ${n}`;
}

/** «Carta Gantt 2027». */
export function ganttTitulo(year: number): string {
  return `${T.gantt} ${year}`;
}

/** «2 de 4 cerrados», plus «, 1 espera tu respuesta» when the contraparte has hitos to answer. */
export function hitosCuenta(hitos: SeguimientoHito[], esperan: number): string {
  const cerrados = hitos.filter((h) => h.state === 'cerrado').length;
  const base = hitos.length === 1 ? `${cerrados} de 1 cerrado` : `${cerrados} de ${hitos.length} cerrados`;
  if (esperan <= 0) return base;
  return esperan === 1 ? `${base} · 1 espera tu respuesta` : `${base} · ${esperan} esperan tu respuesta`;
}

/** «1 nota» / «2 notas». */
export function avancesCuenta(n: number): string {
  return n === 1 ? '1 nota' : `${n} notas`;
}

/** The line under a hito's name: its months, then what happened to it. */
export function hitoLinea(hito: SeguimientoHito, realizador: string | null): string {
  const piezas: string[] = [];
  const meses = hitoMeses(hito.mes_inicio, hito.fecha_fin);
  if (meses) piezas.push(meses);
  const quien = primerNombre(realizador);
  if (hito.state === 'cerrado') {
    const cuando = momentoCorto(hito.closed_at);
    if (cuando) piezas.push(`Cerrado el ${cuando}`);
  } else if (hito.state === 'cumplimiento_declarado') {
    const cuando = momentoCorto(hito.declared_at);
    piezas.push(cuando ? `Cumplimiento declarado el ${cuando}` : 'Cumplimiento declarado');
    piezas.push('Espera la satisfacción de la contraparte');
  } else if (hito.state === 'devuelto') {
    piezas.push(quien ? `Devuelto a ${quien} con un comentario` : 'Devuelto con un comentario');
  }
  return piezas.join(' · ');
}

/** «Termina el 30 de mayo de 2027» for the dated list. */
export function hitoFin(hito: SeguimientoHito): string | null {
  const dia = diaTexto(hito.fecha_fin);
  return dia ? `Termina el ${dia}` : null;
}

/** What the realizador's declaration window says will happen. */
export function declararAviso(contraparte: string | null): string {
  const quien = primerNombre(contraparte);
  return quien
    ? `${quien} recibe tu declaración y puede declarar su satisfacción o devolverte el hito con un comentario.`
    : 'Tu contraparte recibe tu declaración y puede declarar su satisfacción o devolverte el hito con un comentario.';
}

/** The help under the reconocimiento. */
export function reconocimientoAyuda(realizador: string | null): string {
  const quien = primerNombre(realizador);
  return quien
    ? `Llega a ${quien} y queda en la promesa. Puedes nombrar a quienes lo hicieron posible.`
    : `${T.reconocimientoAyudaSin} Puedes nombrar a quienes lo hicieron posible.`;
}

/** The note of the return window (a return is not a refusal). */
export function devolverAviso(realizador: string | null): string {
  const quien = primerNombre(realizador);
  return quien
    ? `Devolver no es rechazar: ${quien} recibe tu comentario y puede volver a declarar el hito.`
    : 'Devolver no es rechazar: quien está a cargo recibe tu comentario y puede volver a declarar el hito.';
}

/** The line of the contraparte's answer card. */
export function respuestaHitoLinea(hito: SeguimientoHito, numero: number, realizador: string | null): string {
  const quien = primerNombre(realizador) ?? 'Quien está a cargo';
  const cuando = momentoCorto(hito.declared_at);
  const nombre = hito.nombre ?? T.sinNombre;
  return cuando
    ? `${hitoNumero(numero)} · ${nombre}. ${quien} lo declaró cumplido el ${cuando}.`
    : `${hitoNumero(numero)} · ${nombre}. ${quien} lo declaró cumplido.`;
}

/** What the avance window says will happen. */
export function avanceAviso(contraparte: string | null): string {
  const quien = primerNombre(contraparte);
  return quien
    ? `Llega a ${quien} y a quienes colaboran en el curso. ${quien} puede responderte.`
    : 'Llega a tu contraparte y a quienes colaboran en el curso.';
}

// ---------------------------------------------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------------------------------------------

/** Whether the view offers `act` for this hito. */
export function ofreceHito(puede: SeguimientoOferta[], act: string, hitoKey: string): boolean {
  return puede.some((o) => o.act === act && o.hito_key === hitoKey);
}

/** Whether the view offers `act` for this avance. */
export function ofreceAvance(puede: SeguimientoOferta[], act: string, avanceId: string): boolean {
  return puede.some((o) => o.act === act && o.avance_id === avanceId);
}

// ---------------------------------------------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------------------------------------------

/** One row of the links editor as typed. */
export interface EnlaceFila {
  url: string;
  label: string;
}

const MAX_LINKS_BYTES = 8192;

/**
 * The links to send from the rows typed: blank rows dropped, each address `https://` without spaces, each name up to
 * 200 characters (an empty name is left out), the whole array within 8192 bytes. `error` names the
 * first problem; `fila` the row (0-based) it is in, when it is one row's.
 */
export function validarEnlaces(
  filas: EnlaceFila[],
  required: boolean,
): { links: SeguimientoEnlace[]; error: string | null; fila: number | null } {
  const links: SeguimientoEnlace[] = [];
  for (let i = 0; i < filas.length; i += 1) {
    const url = filas[i].url.trim();
    const label = filas[i].label.trim();
    if (url === '' && label === '') continue;
    if (!/^https:\/\/[^\s/?#]+\.[^\s]+$/i.test(url) || url.length > 2000) return { links: [], error: T.urlInvalid, fila: i };
    if (label.length > 200) return { links: [], error: T.labelTooLong, fila: i };
    links.push(label === '' ? { url } : { url, label });
  }
  if (required && links.length === 0) return { links: [], error: T.linksRequired, fila: null };
  if (new TextEncoder().encode(JSON.stringify(links)).length > MAX_LINKS_BYTES) {
    return { links: [], error: T.linksTooMany, fila: null };
  }
  return { links, error: null, fila: null };
}

/** What a link shows: its name, else its address. */
export function enlaceTexto(link: SeguimientoEnlace): string {
  const label = link.label?.trim() ?? '';
  return label !== '' ? label : link.url;
}
