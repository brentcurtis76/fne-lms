/**
 * Diseño 2027, releases 3 and 4: the words of the page of one promesa (PRD 6.1, 8.1 to 8.5; pictures 06, 07, 08a,
 * 08b, 09b, 10). The words of the release-4 pieces themselves live with those pieces; here are only the page's own.
 * Pure; safe in the browser. Dates are shown as written by the server, in Spanish, never worked out.
 */
import { levelName, promesaStateInfo, subjectShortLabel } from '../../../../lib/diseno/shared';
import type {
  PromesaActName,
  PromesaHistoriaView,
  PromesaR4ActName,
  PromesaTerminoAnterior,
  PromesaView,
} from '../../../../lib/diseno/promesas/client';
import { fechaTexto } from '../cierre/textos';

const MONTH = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function utcDay(day: string | null): Date | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return null;
  const at = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** «30 de noviembre de 2027» from «2027-11-30»; null when it is not a day. */
export function diaTexto(day: string | null): string | null {
  const at = utcDay(day);
  return at ? DAY.format(at) : null;
}

/** «marzo de 2027» from «2027-03-01» (a hito's start month). */
export function mesTexto(day: string | null): string | null {
  const at = utcDay(day);
  return at ? MONTH.format(at) : null;
}

/** «De marzo de 2027 al 30 de mayo de 2027», or the half that is known. */
export function hitoFechas(mesInicio: string | null, fechaFin: string | null): string | null {
  const desde = mesTexto(mesInicio);
  const hasta = diaTexto(fechaFin);
  if (desde && hasta) return `De ${desde} al ${hasta}`;
  if (desde) return `Desde ${desde}`;
  if (hasta) return `Hasta el ${hasta}`;
  return null;
}

/** The first name of a person («Carolina» of «Carolina Méndez»). */
export function primerNombre(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** The course as people say it («5° A»), or the vía's name. */
export function sujetoCorto(view: Pick<PromesaView, 'subject_label' | 'subject_kind'>): string {
  return subjectShortLabel(view.subject_label, view.subject_kind);
}

/** «el 5° A» / «nuestro colegio» inside the sentence. */
function enSujeto(view: Pick<PromesaView, 'subject_label' | 'subject_kind'>): string {
  return view.subject_kind === 'via' ? 'nuestro colegio' : `el ${sujetoCorto(view)}`;
}

/** A text inside the sentence: its first letter small when the word is not written in capitals, no end mark. */
export function enFrase(value: string): string {
  const trimmed = value.trim().replace(/[\s.;,]+$/u, '');
  if (trimmed.length > 1 && trimmed[0] !== trimmed[0].toLowerCase() && trimmed[1] === trimmed[1].toLowerCase()) {
    return trimmed[0].toLowerCase() + trimmed.slice(1);
  }
  return trimmed;
}

/** «a», «a y b», «a, b y c». */
export function unir(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/** One piece of the promesa's sentence; `fuerte` pieces are the fields, drawn bold. */
export interface Trozo {
  texto: string;
  fuerte?: boolean;
}

const FALTA = '…';

/**
 * The promesa as Arnoldo's sentence (PRD 6.1): «Prometo que en la práctica X, de la vía Y, en el 5° A, nuestro nivel
 * pasará de Incipiente a Avanzado al 30 de noviembre de 2027. Lo mostrarán … Para cumplir necesito …». A school vía
 * says «en nuestro colegio». A field a draft does not have yet shows «…».
 */
export function frase(view: PromesaView): Trozo[] {
  const trozos: Trozo[] = [{ texto: 'Prometo que en la práctica ' }, { texto: view.practica_name, fuerte: true }];
  if (view.via_name) trozos.push({ texto: ', de la vía ' }, { texto: view.via_name, fuerte: true });
  if (view.subject_kind === 'via') trozos.push({ texto: `, en ${enSujeto(view)}` });
  else trozos.push({ texto: ', en el ' }, { texto: sujetoCorto(view), fuerte: true });
  trozos.push(
    { texto: ', nuestro nivel pasará de ' },
    { texto: levelName(view.nivel_partida) ?? FALTA, fuerte: true },
    { texto: ' a ' },
    { texto: levelName(view.nivel_prometido) ?? FALTA, fuerte: true },
    { texto: ' al ' },
    { texto: diaTexto(view.fecha) ?? FALTA, fuerte: true },
    { texto: '.' }
  );
  trozos.push({ texto: ` Lo mostrarán ${view.evidencia ? enFrase(view.evidencia) : FALTA}.` });
  const necesito = view.condiciones.map((c) => enFrase(c.texto)).filter((t) => t !== '');
  if (necesito.length > 0) trozos.push({ texto: ` Para cumplir necesito ${unir(necesito)}.` });
  return trozos;
}

/** The whole sentence as one text (for a test or a reader). */
export function fraseTexto(view: PromesaView): string {
  return frase(view)
    .map((t) => t.texto)
    .join('');
}

/** The words of each act's button (PRD 8.1, 8.2, 8.4; pictures 06, 08a). */
export const ACT_LABELS: Readonly<Record<PromesaActName, string>> = {
  proponer: 'Proponer promesa',
  eliminar: 'Eliminar borrador',
  aceptar: 'Aceptar promesa',
  devolver: 'Devolver con un comentario',
  cuenta_conmigo: 'Cuenta conmigo',
  no_puedo: 'No puedo',
  retirar: 'Retirar la propuesta',
  revocar: 'Revocar a tiempo',
};

/** What the page says once an act went through (own words). */
export const ACT_DONE: Readonly<Record<PromesaActName, string>> = {
  proponer: 'Propusiste la promesa.',
  eliminar: 'Eliminaste el borrador.',
  aceptar: 'Aceptaste la promesa.',
  devolver: 'Devolviste la promesa con tu comentario.',
  cuenta_conmigo: 'Respondiste «Cuenta conmigo».',
  no_puedo: 'Respondiste «No puedo».',
  retirar: 'Retiraste la propuesta. La promesa volvió a «Borrador».',
  revocar: 'Revocaste la promesa.',
};

export const ACT_FAILED = 'No se pudo completar la acción. Inténtalo de nuevo.';
/** The route's own sentences for a missing text (R3-S1 details), checked here first so nothing is sent. */
export const COMMENT_REQUIRED = 'Escribe un comentario: ayuda a ajustar la promesa.';
export const REASON_REQUIRED = 'Escribe por qué revocas la promesa.';

/** The page's own buttons of release 4 (picture 06); the pieces' buttons keep their own words. */
export const R4_LABELS = {
  avance: 'Dar cuenta de un avance',
  renegociar: 'Renegociar',
  claustroAnotar: 'Anotar cuándo la dijiste ante el claustro',
  claustroCambiar: 'Cambiar la fecha ante el claustro',
  abrirReclamo: 'Abrir un reclamo',
} as const;

/** «Declarar cumplimiento» stays disabled while a hito is not closed (picture 06; R4-DECISIONS doubt 12). */
export const CUMPLIMIENTO_ESPERA_HITOS = 'Disponible cuando cierres tus hitos';

/** The pop-up of «Dicha ante el claustro» (own words; PRD 8.1: an optional date, set after the promesa is made). */
export const CLAUSTRO = {
  titulo: 'Dicha ante el claustro',
  descripcion: 'Anota el día en que dijiste esta promesa ante el claustro de tu colegio. Queda en la promesa.',
  campo: 'Fecha',
  guardar: 'Guardar la fecha',
  cancelar: 'Cancelar',
} as const;

export function claustroFueraDelAno(year: number): string {
  return `Indica una fecha dentro de ${year}.`;
}

/** The contraparte may open a reclamo once the date has passed (row 19; own words). */
export function reclamoPlazoTexto(realizador: string | null): string {
  return `El plazo de esta promesa ya pasó. Si lo recibido no es lo prometido, puedes abrir un reclamo${
    realizador ? ` a ${realizador}` : ''
  }: no es una culpa, es nombrar la diferencia para hacerse cargo juntos.`;
}

/** «Retirar la renegociación» asks first. */
export const RETIRAR_RENEGOCIACION = {
  titulo: '¿Retirar la renegociación?',
  mensaje: 'Tu promesa sigue con sus términos actuales.',
  confirmar: 'Retirar',
} as const;

export const BUSY_TEXT = 'Espera a que termine la acción anterior.';

/** An act whose answer did not arrive in time (release 4; own words): it may or may not have been saved. */
export const TIEMPO_AGOTADO =
  'La respuesta no llegó a tiempo y no sabemos si tu acción quedó guardada. Revisa la promesa antes de enviarla de nuevo; lo que escribiste sigue aquí.';
/** The next try after such an act: the page read the view again first and sends nothing yet (own words). */
export const REVISA_ANTES = 'Volvimos a leer la promesa. Revisa si tu acción anterior ya quedó guardada antes de enviarla de nuevo.';

/**
 * A release-4 window (or card) kept with what was typed after the view read again no longer offers its act (R4-U6
 * send-back 1; own words): its send button is disabled and this shows inside it.
 */
export const NO_DISPONIBLE = 'La promesa cambió y este paso ya no está disponible. Lo que escribiste sigue aquí: puedes copiarlo antes de cancelar.';

/** «Términos anteriores» in the history (S15b, version 1's scenario 10: the history keeps every date; own words). */
export const TERMINOS_ANTERIORES = 'Términos anteriores';

/** What a past set of terms was: the original ones, renegotiated ones that held a while, or a proposal not taken. */
export function terminoTitulo(t: Pick<PromesaTerminoAnterior, 'kind' | 'status'>): string {
  if (t.kind === 'original') return 'Términos originales';
  return t.status === 'superseded' ? 'Términos renegociados' : 'Renegociación propuesta';
}

/** «Para el 30 de noviembre de 2027», or null when the terms had no date. */
export function terminoFecha(t: Pick<PromesaTerminoAnterior, 'fecha'>): string | null {
  const dia = diaTexto(t.fecha);
  return dia ? `Para el ${dia}` : null;
}

/** How the terms ended, with the day (Chile's) when the view gives it; null for a status it does not name. */
export function terminoFin(t: Pick<PromesaTerminoAnterior, 'status' | 'decided_at'>): string | null {
  const dia = fechaTexto(t.decided_at);
  const el = dia ? ` el ${dia}` : '';
  if (t.status === 'superseded') return `Reemplazados por nuevos términos${el}.`;
  if (t.status === 'declined') return `No se aceptó${el}.`;
  if (t.status === 'abandoned') return `Se retiró${el}.`;
  return null;
}

/** The past terms newest first (the history's order). */
export function terminosOrdenados(list: PromesaTerminoAnterior[]): PromesaTerminoAnterior[] {
  return [...list].sort((a, b) => (b.terms_no ?? 0) - (a.terms_no ?? 0));
}
export const RECONOCIMIENTO_DONE = 'Dejaste tu reconocimiento.';

/** What the page says once an act of release 4 went through (own words). */
export const ACT_DONE_R4: Readonly<Record<PromesaR4ActName, string>> = {
  renegociar: 'Propusiste la renegociación. Tu promesa sigue en pie hasta que respondan.',
  aceptar_renegociacion: 'Aceptaste los nuevos términos.',
  rechazar_renegociacion: 'La promesa sigue con sus términos actuales.',
  retirar_renegociacion: 'Retiraste la renegociación. Tu promesa sigue con sus términos actuales.',
  declarar_cumplimiento: 'Declaraste el cumplimiento de la promesa.',
  abrir_reclamo: 'Abriste un reclamo.',
  declarar_satisfaccion: 'Declaraste tu satisfacción. La promesa quedó «Cumplida».',
  proponer_reparacion: 'Propusiste una reparación.',
  aceptar_reparacion: 'Aceptaste la reparación.',
  devolver_reparacion: 'Devolviste la reparación con tu comentario.',
  nueva_promesa: 'Empezaste la nueva promesa.',
  avance: 'Diste cuenta de un avance.',
  declarar_hito: 'Declaraste el cumplimiento del hito.',
  alerta_condicion: 'Avisaste que la condición no se está cumpliendo.',
  dicha_ante_claustro: 'Anotaste la fecha ante el claustro.',
  hito_satisfaccion: 'Declaraste tu satisfacción con el hito.',
  hito_devolver: 'Devolviste el hito con tu comentario.',
  responder_avance: 'Respondiste el avance.',
  responder_alerta: 'Respondiste el aviso.',
};

/** The sentence after any act, of release 3 or 4. */
export function actoHecho(act: PromesaActName | PromesaR4ActName): string {
  return (ACT_DONE as Record<string, string>)[act] ?? ACT_DONE_R4[act as PromesaR4ActName] ?? 'Listo.';
}

const VERBS: Readonly<Record<string, string>> = {
  proponer: 'propuso la promesa',
  aceptar: 'aceptó la promesa',
  devolver: 'devolvió la promesa',
  cuenta_conmigo: 'respondió «Cuenta conmigo» a su condición',
  no_puedo: 'respondió «No puedo» a su condición',
  retirar: 'retiró la propuesta',
  revocar: 'revocó la promesa',
  editar: 'cambió la promesa',
  cambio_contraparte: 'cambió la contraparte',
  cambio_a_cargo: 'cambió la persona a cargo',
  // Release 4 (history rows of acts 12 to 28; reclamo rows carry no text, R4 contract section 3).
  renegociar: 'propuso renegociar la promesa',
  aceptar_renegociacion: 'aceptó los nuevos términos',
  rechazar_renegociacion: 'siguió con la promesa actual',
  retirar_renegociacion: 'retiró la renegociación',
  declarar_cumplimiento: 'declaró el cumplimiento de la promesa',
  abrir_reclamo: 'abrió un reclamo',
  declarar_satisfaccion: 'declaró su satisfacción con la promesa',
  proponer_reparacion: 'propuso una reparación',
  aceptar_reparacion: 'aceptó la reparación',
  devolver_reparacion: 'devolvió la reparación',
  nueva_promesa: 'empezó una nueva promesa a partir de esta',
  avance: 'dio cuenta de un avance',
  declarar_hito: 'declaró el cumplimiento de un hito',
  alerta_condicion: 'avisó que una condición no se está cumpliendo',
  dicha_ante_claustro: 'anotó cuándo la dijo ante el claustro',
  hito_satisfaccion: 'declaró su satisfacción con un hito',
  hito_devolver: 'devolvió un hito',
  responder_avance: 'respondió un avance',
  responder_alerta: 'respondió un aviso sobre una condición',
};

const SYSTEM_LINES: Readonly<Record<string, string>> = {
  cambio_contraparte: 'Cambió la contraparte.',
  cambio_a_cargo: 'Cambió la persona a cargo.',
};

/** One line of «Historia de esta promesa»: who did what; the new state in words when it changed. */
export function historiaLinea(row: PromesaHistoriaView): string {
  let line: string;
  if (row.actor_kind === 'system' || !row.actor_name) {
    line = SYSTEM_LINES[row.act] ?? 'Hubo un cambio en la promesa.';
  } else {
    const verb =
      row.act === 'proponer' && row.from_state === 'devuelta' ? 'volvió a proponer la promesa' : VERBS[row.act] ?? 'hizo un cambio en la promesa';
    line = `${row.actor_name} ${verb}.`;
  }
  const to = promesaStateInfo(row.to_state);
  if (to && row.to_state !== row.from_state) line += ` Quedó «${to.text}».`;
  return line;
}

/** The history newest first (picture 06), keeping the server's order among equal moments. */
export function historiaOrdenada(rows: PromesaHistoriaView[]): PromesaHistoriaView[] {
  return rows
    .map((row, i) => ({ row, i, at: Date.parse(row.acted_at) }))
    .sort((a, b) => (Number.isNaN(b.at) || Number.isNaN(a.at) || b.at === a.at ? a.i - b.i : b.at - a.at))
    .map((x) => x.row);
}

/**
 * The revoke pop-up's sentence (picture 09b; own adaptation for a vía and for a promesa with no contraparte). The
 * equipo directivo is told too; for a vía «quienes ven la promesa en tu colegio» already holds it.
 */
export function revocarAviso(view: Pick<PromesaView, 'contraparte_name' | 'subject_label' | 'subject_kind'>): string {
  const contraparte = primerNombre(view.contraparte_name) ?? 'Tu contraparte';
  const quienes =
    view.subject_kind === 'via'
      ? `${contraparte}, quienes aportan condiciones y quienes ven la promesa en tu colegio recibirán el aviso.`
      : `${contraparte}, quienes aportan condiciones, quienes participan en el ${sujetoCorto(view)}, tu comunidad y el equipo directivo recibirán el aviso.`;
  return `Si ya sabes que no será posible, avisar ahora cuida a quienes cuentan contigo. ${quienes}`;
}

/** The breadcrumbs: «Diseño 2027 / 5° A / <práctica>». */
export function promesaCrumbs(view: Pick<PromesaView, 'year' | 'diseno_id' | 'subject_label' | 'subject_kind' | 'practica_name'>) {
  return [
    { label: `Diseño ${view.year}`, href: '/diseno' },
    { label: sujetoCorto(view), href: `/diseno/${encodeURIComponent(view.diseno_id)}` },
    { label: view.practica_name },
  ];
}

/** Which of Diseño 2027's addresses are the person's: the home `/diseno` and the course's page. */
export interface EnlacesPropios {
  inicio: boolean;
  curso: boolean;
}

/** The platform's own start page for a signed-in person (the sidebar's «Mi Panel»). */
export const MI_PANEL_HREF = '/dashboard';
export const IR_A_MI_PANEL = 'Ir a Mi Panel';

/**
 * The breadcrumbs as `promesaCrumbs`, but a step whose address is not the person's (a person whose only part was to
 * answer has no home and no course page: they would land on "not found") is plain text, without a link.
 */
export function promesaCrumbsPropias(
  view: Pick<PromesaView, 'year' | 'diseno_id' | 'subject_label' | 'subject_kind' | 'practica_name'>,
  propios: EnlacesPropios
) {
  const [inicio, curso, practica] = promesaCrumbs(view);
  return [propios.inicio ? inicio : { label: inicio.label }, propios.curso ? curso : { label: curso.label }, practica];
}
