/**
 * Diseño 2027, release 4: the words of the renegotiation and of the condición alert (PRD 8.2, 8.4; pictures 09a and
 * 06). Pure; safe in the browser. In the PRD's voice: tú, plain; renegotiating and warning are responsible acts,
 * never failure. Dates are shown as the server wrote them, never worked out.
 */
import { levelName } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';

const DAY = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' });
const MOMENT = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Santiago',
});

/** «30 de noviembre de 2027» from «2027-11-30»; null when it is not a day. */
export function diaTexto(day: string | null | undefined): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return null;
  const at = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : DAY.format(at);
}

/** «septiembre» from «2027-09» or «2027-09-01». */
export function mesTexto(month: string | null | undefined): string | null {
  if (!month || !/^\d{4}-\d{2}/.test(month)) return null;
  const at = new Date(`${month.slice(0, 7)}-01T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : MONTH.format(at);
}

/** A moment as its date in Chile («11 de junio de 2027»). */
export function momentoTexto(moment: string | null | undefined): string | null {
  if (!moment) return null;
  const at = new Date(moment);
  return Number.isNaN(at.getTime()) ? null : MOMENT.format(at);
}

/** «Paula» of «Paula Riquelme». */
export function primerNombre(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** «septiembre a 30 de noviembre de 2027», or the half that is known. */
export function hitoTramo(mesInicio: string | null, fechaFin: string | null): string {
  const desde = mesTexto(mesInicio);
  const hasta = diaTexto(fechaFin);
  if (desde && hasta) return `${desde.charAt(0).toUpperCase()}${desde.slice(1)} a ${hasta}`;
  if (hasta) return `Hasta el ${hasta}`;
  if (desde) return `Desde ${desde}`;
  return 'Sin fechas';
}

export const nivelTexto = (level: Level | null | undefined): string => (level === null || level === undefined ? 'Sin nivel' : levelName(level) ?? 'Sin nivel');

// ---------------------------------------------------------------------------------------------------------------
// The pop-up «Renegociar la promesa» (picture 09a)

export const RENEGOCIAR_EYEBROW = 'Ajustar a tiempo';
export const RENEGOCIAR_TITULO = 'Renegociar la promesa';
export function renegociarIntro(contraparte: string | null): string {
  const quien = primerNombre(contraparte) ?? 'tu contraparte';
  return `Renegociar a tiempo es hacerse cargo. Tu promesa actual sigue en pie hasta que ${quien} responda.`;
}
export const RENEGOCIAR_INTRO_CONDICIONES =
  'Si agregas o cambias una condición, también se la preguntaremos a quien la aporta. Si esa persona dice «No puedo», tu promesa sigue como está.';

export const LABEL_FECHA_NUEVA = 'Nueva fecha';
export const LABEL_NIVEL = 'Nivel prometido';
export const LABEL_EVIDENCIA = 'Lo mostrará…';
export const LABEL_CONDICIONES = 'Condiciones';
export const LABEL_HITOS = 'Hitos';
export const LABEL_NECESITO = 'Qué necesito';
export const LABEL_APORTA = 'Quién lo aporta';
export const LABEL_HITO_NOMBRE = 'Hito';
export const LABEL_DESDE = 'Desde';
export const LABEL_HASTA = 'Hasta';
export const LABEL_HITO_EVIDENCIA = 'Lo mostrará';
export const AHORA = 'Ahora:';
export const SIN_CAMBIOS = 'Sin cambios';
export const NUEVA = 'Nueva';
export const NUEVO = 'Nuevo';
export const CAMBIO = 'Cambió';
export const HITO_N = (n: number) => `Hito ${n}`;
export const CONDICION_N = (n: number) => `Condición ${n}`;
export const AGREGAR_CONDICION = 'Agregar condición';
export const QUITAR_CONDICION = 'Quitar condición';
export const AGREGAR_HITO = 'Agregar hito';
export const QUITAR_HITO = 'Quitar hito';
export const HITO_CERRADO_FIJO = 'Este hito ya está cerrado: queda tal como está.';
export const SE_PREGUNTARA = (name: string) => `Se le preguntará a ${name}.`;
export const SE_PREGUNTARA_SIN_NOMBRE = 'Se le preguntará a quien la aporte.';
export const NIVEL_ELIGE = 'Elige…';

export const LABEL_MOTIVO = '¿Qué cambió?';
export function motivoAyuda(contraparte: string | null): string {
  const quien = primerNombre(contraparte) ?? 'Tu contraparte';
  return `${quien} lo leerá antes de responder. Queda en la historia de la promesa.`;
}
export const CANCELAR = 'Cancelar';
export const PROPONER_RENEGOCIACION = 'Proponer renegociación';

export const MOTIVO_REQUERIDO = 'Escribe qué cambió: tu contraparte lo leerá antes de responder.';
export const MOTIVO_LARGO = 'Lo que cambió puede tener hasta 2000 caracteres.';
export const NIVEL_REQUERIDO = 'Elige el nivel prometido.';
export const NIVEL_BAJO = 'El nivel prometido debe ser más alto que el de partida.';
export const FECHA_FUERA = (year: number) => `Indica una fecha dentro de ${year}.`;
export const EVIDENCIA_REQUERIDA = 'Cuenta cómo lo mostrarás.';
export const EVIDENCIA_LARGA = 'La evidencia puede tener hasta 4000 caracteres.';
export const CONDICION_TEXTO = 'Escribe qué necesitas.';
export const CONDICION_LARGA = 'Lo que necesitas puede tener hasta 2000 caracteres.';
export const CONDICION_PERSONA = 'Elige quién lo aporta.';
export const HITO_NOMBRE = 'Escribe el nombre del hito.';
export const HITO_LARGO = 'El nombre del hito puede tener hasta 300 caracteres y su evidencia hasta 2000.';
export const HITO_MES = (year: number) => `Indica un mes de inicio dentro de ${year}.`;
export const HITO_FIN = (year: number) => `Indica una fecha de término dentro de ${year}.`;
export const HITO_ORDEN = 'El hito debe empezar antes de su fecha de término.';
export const HITO_EVIDENCIA = 'Cuenta cómo se mostrará este hito.';
export const HITOS_NINGUNO = 'Tu promesa necesita al menos un hito.';
export const SIN_CAMBIOS_AVISO = 'Aún no cambiaste ningún término. Cambia al menos uno antes de proponer la renegociación.';
export const REVISA_MARCADO = 'Revisa lo marcado antes de proponer.';

// ---------------------------------------------------------------------------------------------------------------
// The terms proposed, and the answers (contraparte, provider, realizador)

export const PROPUESTA_TITULO = 'Renegociación propuesta';
export function propuestaLinea(realizador: string | null, createdAt: string | null): string {
  const quien = realizador ?? 'La persona a cargo';
  const cuando = momentoTexto(createdAt);
  return cuando ? `${quien} propuso nuevos términos el ${cuando}.` : `${quien} propuso nuevos términos.`;
}
export const PROPUESTA_VIGENTE = 'Mientras tanto, la promesa sigue con sus términos actuales.';
export const MOTIVO_TITULO = 'Qué cambió';
export const COLUMNA_AHORA = 'Ahora';
export const COLUMNA_PROPUESTA = 'Propuesta';
export const FILA_FECHA = 'Fecha';
export const FILA_NIVEL = 'Nivel prometido';
export const FILA_EVIDENCIA = 'Lo mostrará';
export const SE_QUITA = 'Se quita';
export const SIN_PERSONA = 'Sin persona';
export const TU = ' (tú)';

export const ESPERA_CONTRAPARTE = (contraparte: string | null) => `Espera la respuesta de ${contraparte ?? 'tu contraparte'}.`;
export const CONTRAPARTE_ACEPTO = (contraparte: string | null) =>
  `${contraparte ?? 'Tu contraparte'} ya aceptó los nuevos términos. Reemplazarán a los actuales cuando cada condición nueva o cambiada tenga un «Cuenta conmigo».`;
export const ESPERAN_CONDICIONES = (n: number) =>
  n === 1 ? 'Falta la respuesta de 1 condición.' : `Falta la respuesta de ${n} condiciones.`;

export const TU_RESPUESTA = 'Tu respuesta';
export function contraparteIntro(realizador: string | null): string {
  return `Eres la contraparte de ${realizador ?? 'esta promesa'}. Si aceptas, los nuevos términos reemplazan a los actuales cuando cada condición nueva o cambiada tenga un «Cuenta conmigo». Si no, la promesa sigue como está.`;
}
export const CONTRAPARTE_YA_ACEPTASTE =
  'Ya aceptaste los nuevos términos. Reemplazarán a los actuales cuando cada condición nueva o cambiada tenga un «Cuenta conmigo».';
export const comentarioPara = (name: string | null) => (name ? `Comentario para ${name}` : 'Comentario');
export const COMENTARIO_AYUDA_CONTRAPARTE = 'Opcional para aceptar; necesario para seguir con la promesa actual.';
export const ACEPTAR_RENEGOCIACION = 'Aceptar los nuevos términos';
export const RECHAZAR_RENEGOCIACION = 'Seguir con la promesa actual';
export const RECHAZO_REQUIERE = 'Escribe un comentario: ayuda a entender por qué sigue la promesa actual.';
export const RECHAZO_NOTA = 'Seguir con la promesa actual no es un fracaso: la promesa sigue en pie tal como la acordaron.';

export const proveedorIntro = (realizador: string | null) =>
  `${realizador ?? 'La persona a cargo'} te pide esta condición en su renegociación.`;
export const COMENTARIO_AYUDA_PROVEEDOR = 'Opcional para «Cuenta conmigo»; necesario para «No puedo».';
export const CUENTA_CONMIGO = 'Cuenta conmigo';
export const NO_PUEDO = 'No puedo';
export const NO_PUEDO_REQUIERE = 'Escribe un comentario: ayuda a entender por qué no puedes.';
export const NO_PUEDO_NOTA = 'Con un «No puedo» la renegociación termina y la promesa sigue con sus términos actuales.';

export const RETIRAR_RENEGOCIACION = 'Retirar la renegociación';
export const RETIRAR_NOTA = 'Si la retiras, tu promesa sigue con sus términos actuales.';

// ---------------------------------------------------------------------------------------------------------------
// The condición alert (PRD 8.2; the link of picture 06)

export const AVISAR = 'Avisar que no se está cumpliendo';
export const AVISAR_EYEBROW = 'Condición';
export const AVISAR_TITULO = 'Esta condición no se está cumpliendo';
export function avisarAviso(provider: string | null, contraparte: string | null): string {
  const p = provider ?? 'quien aporta la condición';
  const c = contraparte ?? 'tu contraparte';
  return `Le avisaremos a ${p} y a ${c}. ${provider ?? 'Quien la aporta'} podrá responder.`;
}
export const LABEL_QUE_PASA = '¿Qué está pasando?';
export const QUE_PASA_AYUDA = 'Lo leerán quien aporta la condición y tu contraparte. Queda en la historia de la promesa.';
export const QUE_PASA_REQUERIDO = 'Cuenta qué está pasando con esta condición.';
export const AVISAR_NOTA = 'Avisar a tiempo ayuda a resolverlo. Una condición que no se cumple también es un buen motivo para renegociar.';
export const ENVIAR_AVISO = 'Enviar aviso';

export const avisoLinea = (realizador: string | null, at: string | null) => {
  const cuando = momentoTexto(at);
  const quien = realizador ?? 'La persona a cargo';
  return cuando ? `${quien} avisó el ${cuando}:` : `${quien} avisó:`;
};
export const respuestaLinea = (provider: string | null) => `Respuesta de ${provider ?? 'quien aporta la condición'}:`;
export const ESPERA_PROVEEDOR = (provider: string | null) => `Espera la respuesta de ${provider ?? 'quien aporta la condición'}.`;
export const proveedorAlertaIntro = (realizador: string | null) =>
  `${realizador ?? 'La persona a cargo'} avisó que esta condición no se está cumpliendo. Cuéntale cómo está.`;
export const COMENTARIO_AYUDA_ALERTA = 'Opcional. Solo podrán leer tu respuesta la persona a cargo, su contraparte y tú.';
export const ESTA_RESUELTA = 'Ya está resuelta';
export const AUN_NO_RESUELTA = 'Aún no está resuelta';
