/**
 * Diseño 2027, release 4: the words of the closing screens of a promesa (PRD 8.5; pictures 06, 08b, 10;
 * R4-DECISIONS doubt 12 and point (f)). Pure; safe in the browser. Dates are shown as the server wrote them, in
 * Spanish; nothing is worked out but the format.
 */
import { levelMark } from '../../../../lib/diseno/shared';
import type { CierreEnlace } from './tipos';

const MOMENT = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Santiago',
});
const MONTH = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** A moment («2027-12-02T13:00:00Z») or a day («2027-12-02») as «2 de diciembre de 2027»; null otherwise. */
export function fechaTexto(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = new Date(`${value}T12:00:00Z`);
    return Number.isNaN(day.getTime()) ? null : MOMENT.format(day);
  }
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : MOMENT.format(at);
}

/** «2027-03» or «2027-03-01» as «marzo de 2027»; null otherwise. */
export function mesTexto(value: string | null | undefined): string | null {
  const m = value ? /^(\d{4})-(\d{2})/.exec(value) : null;
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return MONTH.format(new Date(Date.UTC(Number(m[1]), month - 1, 1)));
}

/** The first name («Paula» of «Paula Riquelme»). */
export function primerNombre(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** «PR» of «Paula Riquelme»: the round initials beside a name. */
export function iniciales(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** The links of a list the view gave that can be drawn (an https address). */
export function enlacesValidos(list: CierreEnlace[] | null | undefined): CierreEnlace[] {
  if (!Array.isArray(list)) return [];
  return list.filter((l) => l && typeof l.url === 'string' && /^https:\/\//i.test(l.url));
}

/** A link's words: its label, else its address. */
export function enlaceTexto(link: CierreEnlace): string {
  const label = typeof link.label === 'string' ? link.label.trim() : '';
  return label !== '' ? label : link.url;
}

// ---------------------------------------------------------------------------------------------------------------
// Limits (contract section 2)
// ---------------------------------------------------------------------------------------------------------------

export const MAX_TEXTO = 4000;
export const MAX_COMENTARIO = 2000;
export const MAX_RECONOCIMIENTO_PROMESA = 2000;
export const MAX_RECONOCIMIENTO_CORTO = 280;
export const MAX_LABEL = 200;
export const MAX_ENLACES_BYTES = 8192;
export const MAX_ENLACES = 12;

// ---------------------------------------------------------------------------------------------------------------
// «Declarar cumplimiento» (PRD 8.5; mock-up 06; pop-up like 09a)
// ---------------------------------------------------------------------------------------------------------------

export const CUMPLIMIENTO = {
  boton: 'Declarar cumplimiento',
  eyebrow: 'El cierre de tu promesa',
  titulo: 'Declarar cumplimiento',
  intro:
    'Cuenta a qué nivel llegaste, deja los enlaces a la evidencia, el material de legado y lo que aprendiste. Todo es necesario.',
  nivel: 'Nivel alcanzado',
  nivelElige: 'Elige un nivel',
  nivelRequerido: 'Elige el nivel que alcanzaron.',
  evidencia: 'Evidencia',
  evidenciaAyuda: 'Enlaces a lo que muestra lo logrado, cada uno con una línea que diga qué es.',
  evidenciaRequerida: 'Agrega al menos un enlace a la evidencia.',
  legado: 'Material de legado',
  legadoAyuda: 'Lo que dejas a quien continúe: enlaces, cada uno con una línea que diga qué es.',
  legadoRequerido: 'Agrega al menos un enlace al material de legado.',
  queFunciono: 'Qué funcionó',
  queNoFunciono: 'Qué no funcionó',
  queRecomiendo: 'Qué recomiendo a quien continúe',
  textoRequerido: 'Escribe esta parte; es necesaria.',
  evaluacion: 'Evaluación cualitativa',
  aviso: 'La promesa quedará como «Cumplimiento declarado» y tu contraparte recibirá el aviso para responder.',
  avisoLegado: 'Lo que dejes aquí se suma al legado del curso para el año siguiente.',
  cancelar: 'Cancelar',
  confirmar: 'Declarar cumplimiento',
} as const;

export function nivelPrometidoAyuda(nivel: unknown): string | null {
  const mark = levelMark(nivel);
  return mark ? `Prometiste llegar a ${mark.name}.` : null;
}

export const ENLACES = {
  direccion: 'Dirección (https://…)',
  label: 'Qué es',
  agregar: 'Agregar un enlace',
  quitar: 'Quitar este enlace',
  urlInvalida: 'Escribe una dirección completa que empiece con https://.',
  labelRequerido: 'Escribe una línea que diga qué es.',
  labelLargo: `Usa hasta ${MAX_LABEL} caracteres.`,
  demasiados: 'La lista es demasiado larga. Quita algún enlace o acorta las líneas.',
} as const;

export function enlaceFilaNombre(lista: string, n: number): string {
  return `${lista}, enlace ${n}`;
}

// ---------------------------------------------------------------------------------------------------------------
// The closing as it stands («El cierre de esta promesa», picture 10)
// ---------------------------------------------------------------------------------------------------------------

export const CIERRE = {
  titulo: 'El cierre de esta promesa',
  cumplimientoDeclarado: 'Cumplimiento declarado',
  nivelAlcanzado: 'Nivel alcanzado',
  evidencia: 'Evidencia',
  legado: 'Material de legado',
  satisfaccion: 'Satisfacción',
  reconocimientoDe: 'Reconocimiento',
  revocada: 'Revocada a tiempo',
  motivo: 'Motivo',
  enReclamo: 'En reclamo',
  sinNivel: 'Sin nivel',
} as const;

export function desdeTexto(at: string | null): string | null {
  const d = fechaTexto(at);
  return d ? `Desde el ${d}` : null;
}

export function porYFecha(name: string | null, at: string | null): string {
  return [name, fechaTexto(at)].filter(Boolean).join(' · ');
}

export function satisfaccionTitulo(contraparte: string | null): string {
  return contraparte ? `Satisfacción de ${contraparte}` : 'Satisfacción de la contraparte';
}

// ---------------------------------------------------------------------------------------------------------------
// The contraparte's answer to the promesa (like 08b's «Tu respuesta al hito»)
// ---------------------------------------------------------------------------------------------------------------

export const SATISFACCION = {
  titulo: 'Tu respuesta a la promesa',
  reconocimiento: 'Reconocimiento',
  declarar: 'Declarar satisfacción',
  reclamo: 'Abrir un reclamo',
  requerido: 'Escribe tu reconocimiento; es necesario para declarar satisfacción.',
} as const;

export function satisfaccionIntro(realizador: string | null, declaredAt: string | null): string {
  const who = realizador ?? 'Quien está a cargo';
  const when = fechaTexto(declaredAt);
  return when ? `${who} declaró el cumplimiento de la promesa el ${when}.` : `${who} declaró el cumplimiento de la promesa.`;
}

export function satisfaccionAyuda(realizador: string | null): string {
  const first = primerNombre(realizador);
  return `Llega a ${first ?? 'quien está a cargo'} y queda en la promesa, a la vista de la comunidad. Puedes nombrar a quienes lo hicieron posible.`;
}

export const SATISFACCION_NOTA =
  'Si lo recibido no es lo prometido, abre un reclamo: no es una culpa, es nombrar la diferencia para hacerse cargo juntos.';

// ---------------------------------------------------------------------------------------------------------------
// Reclamo (PRD 8.5, picture 10)
// ---------------------------------------------------------------------------------------------------------------

export const RECLAMO_NO_ES_CULPA =
  'Un reclamo no es una culpa: nombra la diferencia entre lo prometido y lo recibido, para hacerse cargo juntos.';

export const RECLAMO = {
  eyebrow: 'Hacerse cargo juntos',
  titulo: 'Abrir un reclamo',
  campo: 'La diferencia entre lo prometido y lo recibido',
  ayuda: 'Cuéntalo con hechos; queda en la promesa para quienes la conversan.',
  requerido: 'Escribe la diferencia; es necesaria para abrir el reclamo.',
  cancelar: 'Cancelar',
  confirmar: 'Abrir el reclamo',
} as const;

export function reclamoAviso(realizador: string | null): string {
  const first = primerNombre(realizador);
  return `La promesa quedará «En reclamo». ${first ?? 'Quien está a cargo'} recibirá el aviso y te propondrá una reparación.`;
}

export function reclamoTitulo(name: string | null): string {
  return name ? `Reclamo de ${name}` : 'Reclamo';
}

// ---------------------------------------------------------------------------------------------------------------
// Reparación
// ---------------------------------------------------------------------------------------------------------------

export const REPARACION = {
  tuya: 'Tu reparación',
  campo: 'Cómo me hago cargo',
  requerido: 'Escribe cómo te haces cargo; es necesario para proponer la reparación.',
  nueva: 'Haré una nueva promesa a partir de esta',
  proponer: 'Proponer reparación',
  aceptar: 'Aceptar la reparación',
  devolver: 'Devolver con un comentario',
  responder: 'Tu respuesta a la reparación',
  comentario: 'Comentario',
  comentarioAyuda: 'Necesario para devolver.',
  comentarioRequerido: 'Escribe un comentario; es necesario para devolver.',
  pendiente: 'Espera respuesta',
  aceptada: 'Aceptada',
  devuelta: 'Devuelta',
  conNueva: 'Seguirá una nueva promesa a partir de esta.',
  sinNueva: 'No seguirá una nueva promesa.',
} as const;

export function reparacionTitulo(round: number, total: number): string {
  return total > 1 ? `Reparación ${round}` : 'Reparación';
}

export function nuevaPromesaAyuda(contraparte: string | null, practica: string | null): string {
  const first = primerNombre(contraparte) ?? 'tu contraparte';
  const nace = practica ? `«Nace de la promesa ${practica}»` : '«Nace de la promesa»';
  return `Cuando ${first} acepte tu reparación podrás empezarla: llevará la práctica y el curso, y la línea ${nace}.`;
}

export function reparacionPie(contraparte: string | null): string {
  return `${primerNombre(contraparte) ?? 'Tu contraparte'} podrá aceptarla o devolvértela con un comentario.`;
}

export function reparacionDevueltaAntes(comment: string | null): string | null {
  return comment ? `Te la devolvieron con este comentario: «${comment}»` : null;
}

export function respuestaReparacionIntro(realizador: string | null): string {
  return `${realizador ?? 'Quien está a cargo'} te propuso una reparación. Puedes aceptarla o devolvérsela con un comentario.`;
}

export const RESPUESTA_REPARACION_NOTA = 'Devolver no es rechazar: es seguir conversando hasta que la reparación sea justa.';

export function decisionTexto(decision: string): string | null {
  if (decision === 'pending') return REPARACION.pendiente;
  if (decision === 'accepted') return REPARACION.aceptada;
  if (decision === 'returned') return REPARACION.devuelta;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// The new promesa that is born from this one
// ---------------------------------------------------------------------------------------------------------------

export const NUEVA_PROMESA = {
  titulo: 'Una nueva promesa',
  boton: 'Empezar la nueva promesa',
} as const;

export function nuevaPromesaTexto(comprometida: boolean, practica: string | null): string {
  const nace = practica ? `«Nace de la promesa ${practica}»` : '«Nace de la promesa»';
  return comprometida
    ? `En tu reparación dijiste que harías una nueva promesa a partir de esta. Llevará la práctica y el curso, y la línea ${nace}. Empezará como borrador.`
    : `Puedes hacer una nueva promesa a partir de esta. Llevará la práctica y el curso, y la línea ${nace}. Empezará como borrador.`;
}

// ---------------------------------------------------------------------------------------------------------------
// «Registro posterior» and «Nace de»
// ---------------------------------------------------------------------------------------------------------------

export const REGISTRO_POSTERIOR = 'Registro posterior';

export const NACE_DE = {
  titulo: 'Nace de',
  ver: 'Ver promesa',
} as const;

export function naceDeTexto(practica: string): string {
  return `Nace de la promesa «${practica}».`;
}

// ---------------------------------------------------------------------------------------------------------------
// Reconocimientos (PRD 8.5 last points; like the reconocimiento on a hito in 06 and 08b)
// ---------------------------------------------------------------------------------------------------------------

export const RECONOCIMIENTOS = {
  titulo: 'Reconocimientos',
  tuyo: 'Tu reconocimiento',
  campo: 'Deja un reconocimiento',
  ayuda: 'Una línea corta, con tu nombre.',
  boton: 'Dejar un reconocimiento',
  requerido: 'Escribe tu reconocimiento antes de dejarlo.',
} as const;

export function quedanCaracteres(used: number, max: number): string {
  const left = Math.max(0, max - used);
  return left === 1 ? 'Queda 1 carácter.' : `Quedan ${left} caracteres.`;
}
