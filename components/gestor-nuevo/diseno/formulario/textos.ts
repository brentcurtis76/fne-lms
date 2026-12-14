/**
 * Diseño 2027, release 3: the words of the page that writes a promesa (PRD 6, 3.2, 8.1, 8.2, 8.6; picture 04).
 * Each text's source is listed in the builder's details report (R3-U2-report-details.md).
 */

export const TITULO_NUEVA = 'Nueva promesa';
export const TITULO_DEVUELTA = 'Ajustar la promesa';
export const DESCRIPCION = 'Escríbela en el orden de la frase. Se guarda sola como borrador hasta que la propongas.';

export const CARD_TITLES = [
  'La práctica',
  'De dónde partimos y a dónde llegamos',
  'Para cuándo y cómo se verá',
  'Lo que necesito de otros',
  'Hitos',
  'A quién le prometo y quién lo verá',
] as const;

export const COMPLETA = 'Completa';
export const OPCIONAL = 'Opcional';

// Card 1
export const LABEL_VIA = 'Vía';
export const LABEL_PROCESO = 'Proceso';
export const LABEL_PRACTICA = 'Práctica';
export const ELIGE = 'Elige…';
export const SIN_PROCESO = 'Sin proceso';
export const OCUPADA_SUFIJO = ' (ya tiene una promesa abierta)';
export const CURSO_LINEA = (subject: string, year: number) => `Curso: ${subject} · ${year}`;
export const VIA_LINEA = (subject: string, year: number) => `Vía del colegio: ${subject} · ${year}`;
export const CURSO_AYUDA = 'La promesa es del curso que tienes a cargo.';
export const VIA_AYUDA = 'La promesa es de la vía que tienes a cargo.';
export const PRACTICA_FIJA =
  'La práctica de una promesa no se cambia. Si quieres prometer otra práctica, haz una promesa nueva.';
export const PRACTICA_OCUPADA_AVISO =
  'Esta práctica ya tiene una promesa abierta en este diseño. Ábrela desde la pestaña «Promesas» o elige otra práctica.';
export const VER_ESA_PROMESA = 'Ver esa promesa';
export const RUTA_CARGANDO = 'Cargando las prácticas';
export const RUTA_ERROR = 'No se pudieron cargar las prácticas de este diseño.';
export const REINTENTAR = 'Reintentar';
export const RUTA_VACIA = 'Este diseño aún no tiene prácticas para prometer.';

// Card 2
export const LABEL_PARTIDA = 'Nivel de partida';
export const AYUDA_PARTIDA = 'Lee cada nivel y elige dónde está hoy el curso.';
export const AYUDA_PARTIDA_VIA = 'Lee cada nivel y elige dónde está hoy el colegio.';
export const LABEL_PROMETIDO = 'Nivel prometido';
export const AYUDA_PROMETIDO = 'Más alto que el nivel de partida.';
export const SIN_DESCRIPCION = 'Esta rúbrica no describe este nivel.';
export const NO_DISPONIBLE = 'No disponible';
export const ES_PARTIDA = 'Nivel de partida';
export const PASOS = ['', 'Un paso', 'Dos pasos', 'Tres pasos', 'Cuatro pasos'] as const;
export const REGISTRO_LINEA = (subject: string, kind: 'course' | 'via') =>
  kind === 'via' ? 'La vía registró en 2026:' : `El ${subject} registró en 2026:`;
export const TU_DECIDES = 'Tú decides dónde está hoy.';
export const SIN_REGISTRO =
  'Este curso no tiene registro de esta práctica. Lee la descripción de cada nivel y elige dónde está hoy.';
export const SIN_REGISTRO_VIA =
  'Esta vía no tiene registro de esta práctica. Lee la descripción de cada nivel y elige dónde está hoy.';
export const ABRIR_LEGADO = 'Abrir el legado';
export const PRIMERO_PRACTICA = 'Elige primero la práctica para ver la descripción de cada nivel.';
export const CONSOLIDADO_AVISO =
  'Una práctica en «Consolidado» no se puede prometer más alto. Si está ahí, elige otra práctica.';
export const PROMETIDO_BAJO = 'El nivel prometido debe ser más alto que el de partida.';

// Card 3
export const LABEL_FECHA = 'Fecha';
export const AYUDA_FECHA = (year: number) => `Dentro de ${year}. Es el día en que el nivel ya estará alcanzado.`;
export const LABEL_ANIO = 'Año de la promesa';
export const AYUDA_ANIO = 'El año de este diseño.';
export const LABEL_EVIDENCIA = 'Lo mostrará…';
export const AYUDA_EVIDENCIA = 'Algo que otra persona pueda ver: un material, un registro, una clase abierta.';

// Card 4
export const CONDICIONES_INTRO =
  'Solo se promete lo que tu red puede sostener. Al proponer, cada persona recibirá tu pedido y responderá «Cuenta conmigo» o «No puedo».';
export const LABEL_NECESITO = 'Qué necesito';
export const LABEL_APORTA = 'Quién lo aporta';
export const AGREGAR_CONDICION = 'Agregar condición';
export const QUITAR_CONDICION = 'Quitar condición';
export const BUSCAR_PERSONA = 'Buscar por nombre';
export const CAMBIAR = 'Cambiar';
export const NADIE = 'No encontramos a nadie con ese nombre en tu colegio.';
export const PERSONAS_ERROR = 'No se pudo cargar la lista de personas. Inténtalo de nuevo.';
export const BUSCANDO = 'Buscando…';
export const DOS_LETRAS = 'Escribe al menos dos letras del nombre.';
export const CONDICIONES_TOPE = 'Puedes tener hasta 20 condiciones.';

// Card 5
export const HITOS_AYUDA = 'Diseña victorias tempranas: pasos que se puedan cerrar y celebrar.';
export const HITOS_CUENTA = (n: number) => (n === 1 ? '1 hito' : `${n} hitos`);
export const HITO_N = (n: number) => `Hito ${n}`;
export const LABEL_HITO = 'Hito';
export const LABEL_MES = 'Mes de inicio';
export const LABEL_FIN = 'Fecha de término';
export const LABEL_HITO_EVIDENCIA = 'Lo mostrará';
export const AGREGAR_HITO = 'Agregar hito';
export const QUITAR_HITO = 'Quitar hito';
export const HITOS_TOPE = 'Puedes tener hasta 30 hitos.';
export const HITOS_NINGUNO = 'Para proponer, agrega al menos un hito.';

// Card 6
export const LABEL_CONTRAPARTE = 'Contraparte';
export const CONTRAPARTE_AYUDA = 'Recibe tu promesa y la acepta o te la devuelve con un comentario.';
export const SIN_CONTRAPARTE = 'Tu colegio aún no te ha asignado una contraparte';
export const SIN_CONTRAPARTE_SIGUE =
  'Tu borrador queda guardado. Al guardarlo le avisamos al equipo directivo; cuando te asignen una contraparte, podrás proponer la promesa.';
export const ELIGE_CONTRAPARTE = (kind: 'course' | 'via') =>
  `Aún no eliges tu contraparte para ${kind === 'via' ? 'esta vía' : 'este curso'}.`;
export const ELIGE_CONTRAPARTE_SIGUE = (kind: 'course' | 'via') =>
  `Tu borrador queda guardado. Elige tu contraparte en la página ${kind === 'via' ? 'de la vía' : 'del curso'} y luego podrás proponer la promesa.`;
export const IR_AL_CURSO = (kind: 'course' | 'via') => `Ir a la página ${kind === 'via' ? 'de la vía' : 'del curso'}`;
export const LABEL_QUIEN_VE = 'Quién la verá';
export const VEN_BORRADOR = (kind: 'course' | 'via') =>
  `Mientras es borrador la ven y comentan quienes colaboran en ${kind === 'via' ? 'esta vía' : 'este curso'}.`;
export const LABEL_APOYO = 'En apoyo de';
export const APOYO_NINGUNA = 'Ninguna';
export const APOYO_AYUDA = 'Tu promesa ayuda a cumplir la suya. Cada una sigue su propio camino.';
export const APOYO_SIN_OPCIONES = 'Aún no hay promesas hechas en tu colegio que puedas apoyar.';
export const QUITAR = 'Quitar';

// The summary
export const TU_PROMESA = 'Tu promesa';
export const PROPONER = 'Proponer promesa';
export const GUARDAR_BORRADOR = 'Guardar borrador';
export const QUEDARA_HECHA = (name: string, conCondiciones: boolean) =>
  conCondiciones
    ? `Quedará hecha cuando ${name} acepte y cada condición tenga un «Cuenta conmigo».`
    : `Quedará hecha cuando ${name} acepte.`;
export const QUEDARA_HECHA_SIN_NOMBRE = (conCondiciones: boolean) =>
  conCondiciones
    ? 'Quedará hecha cuando tu contraparte acepte y cada condición tenga un «Cuenta conmigo».'
    : 'Quedará hecha cuando tu contraparte acepte.';

// Saving
export const GUARDANDO = 'Guardando…';
export const GUARDADO = 'Guardado';
export const NO_GUARDADO = 'No se pudo guardar. Lo intentaremos de nuevo con tu próximo cambio.';
export const AUN_SIN_GUARDAR = 'Se guardará como borrador cuando elijas la práctica y empieces a escribir.';
export const PARTES_SIN_GUARDAR = 'Hay partes sin guardar: revisa lo marcado.';
export const SIN_GUARDAR = 'Sin guardar';
export const RECARGAR = 'Recargar';
/** The route's own stale sentence (R3-S1), for the same case met by the form itself. */
export const CONFLICT_SENTENCE =
  'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';
export const GONE_SENTENCE = 'Esta promesa ya no se puede editar aquí. Vuelve a cargar la página para ver dónde está.';

// Proposing
export const PRACTICA_REQUERIDA = 'Elige la práctica de tu promesa.';
export const ANTES_DE_PROPONER = 'Antes de proponer, completa o quita lo que está marcado como sin guardar.';
export const BORRADOR_NO_GUARDADO = 'No se pudo guardar tu borrador. Inténtalo de nuevo.';
export const ACCION_FALLIDA = 'No se pudo completar la acción. Inténtalo de nuevo.';

// A returned promesa
export const DEVUELTA_TITULO = 'Tu promesa volvió para ajustarla';
export const DEVUELTA_POR = (name: string | null) => `${name ?? 'Tu contraparte'} la devolvió con este comentario:`;
export const NO_PUEDO_POR = (name: string | null) => `${name ?? 'Una persona'} respondió «No puedo» a su condición:`;
export const DEVUELTA_SIGUE = 'Ajústala y vuelve a proponerla. Tu contraparte la responderá de nuevo.';
export const SIN_COMENTARIO = 'Sin comentario.';

// The legado beside the form
export const LEGADO_DEL = (subject: string, kind: 'course' | 'via') => (kind === 'via' ? `Legado de ${subject}` : `Legado del ${subject}`);
export const ABRIR_LEGADO_PESTANA = 'Abrir el legado en otra pestaña';
/** The disclosure that holds the legado's reader on a phone (brief R3-U2b). */
export const VER_LEGADO = 'Ver el legado';
export const SIN_LEGADO = 'Este curso aún no tiene legado.';
export const SIN_LEGADO_VIA = 'Esta vía aún no tiene legado.';

/** The audience groups as the summary names them. */
export function grupoNombre(kind: 'comunidad' | 'equipo_directivo' | 'colegio' | 'fne', name: string | null): string {
  switch (kind) {
    case 'comunidad':
      return name ? `tu comunidad «${name}»` : 'tu comunidad';
    case 'equipo_directivo':
      return 'el equipo directivo';
    case 'colegio':
      return 'las personas de tu colegio';
    default:
      return 'el equipo de la FNE';
  }
}

/** «a, b y c». */
export function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`;
}

export function verasLinea(grupos: Array<{ kind: 'comunidad' | 'equipo_directivo' | 'colegio' | 'fne'; name: string | null }>, count: number): string {
  const names = grupos.map((g) => grupoNombre(g.kind, g.name));
  const people = count === 1 ? '1 persona' : `${count} personas`;
  return names.length > 0 ? `Cuando quede hecha la verán: ${joinWords(names)} (${people}).` : `Cuando quede hecha la verán ${people}.`;
}

/** Leaving the form by a link inside the app while something is not stored. */
export const SALIR_SIN_GUARDAR = 'Hay cambios sin guardar en tu promesa. ¿Salir de todas formas?';
