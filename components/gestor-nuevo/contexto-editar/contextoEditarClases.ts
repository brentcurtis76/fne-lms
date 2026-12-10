import { buttonClasses } from '../../ui/kit';

/**
 * The class strings of «Cuestionario Transversal» (`pages/school/transversal-context/edit.tsx`) in the new look
 * (redesign, release GC3, part B). The page keeps ONE tree: each element keeps its place, its type and its
 * attributes, and only its classes are chosen by the look (`useLook()` in the page), as the meeting pages do
 * (`components/meet/meetLookNuevo.ts`). Today's strings stay written in the page, byte for byte. The values copy
 * the kit's new look (card, field, notice, buttons, state words), written plainly because they are only ever
 * applied under the new look. Today's look never reads this file's values.
 */

/** «Gestor de Cambio › Contexto Transversal › Cuestionario Transversal» (labels only, as the other GC3 screens). */
export const CRUMBS_CONTEXTO_EDITAR = [
  { label: 'Gestor de Cambio' },
  { label: 'Contexto Transversal' },
  { label: 'Cuestionario Transversal' },
];

const TEXTO = 'text-[0.8125rem] text-gray-600';
const CAMPO_BASE =
  'block min-h-[40px] w-full rounded border bg-white px-[0.75em] py-[0.5em] text-[0.875rem] leading-[1.4] text-brand_primary placeholder:text-gray-600 hover:border-brand_primary focus:border-brand_primary focus:outline-none focus:ring-2 focus:ring-brand_accent';
const CAMPO_ANCHO: Record<'ancho' | 'medio' | 'corto', string> = {
  ancho: '',
  medio: 'max-w-sm',
  corto: 'max-w-xs',
};
const OPCION_BASE =
  'rounded border font-mont text-[0.6875rem] font-bold uppercase tracking-[0.1em] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent focus-visible:ring-offset-2 motion-reduce:transition-none';
const OPCION_TAMANO: Record<'chip' | 'boton' | 'bloque' | 'cuadro', string> = {
  chip: 'min-h-[36px] px-3 py-1.5',
  boton: 'min-h-[40px] px-4 py-2',
  bloque: 'min-h-[44px] flex-1 px-4 py-3',
  cuadro: 'h-10 w-10',
};
const OPCION_SI = 'border-brand_primary bg-brand_primary text-white';
const OPCION_NO = 'border-brand_primary/30 bg-white text-brand_primary hover:border-brand_primary hover:bg-brand_primary/[0.07]';
const AVISO_BASE = 'flex items-start gap-2 rounded border border-l-4 px-[14px] py-3';

export const E = {
  // The page's states and frame.
  cargando: 'flex min-h-screen items-center justify-center bg-gray-100',
  cargandoTexto: TEXTO,
  negado: 'flex min-h-[50vh] flex-col items-center justify-center px-4',
  negadoCaja: 'max-w-[640px] rounded-lg border border-brand_primary/[0.12] bg-white p-8 text-center',
  negadoTitulo: 'mb-2 font-mont text-[0.8125rem] font-bold uppercase tracking-[0.1em] text-brand_primary',
  negadoTexto: `mb-6 ${TEXTO}`,
  negadoBoton: buttonClasses({ variant: 'primary' }),
  pagina: 'mx-auto max-w-3xl px-4 pb-8 pt-[18px] lg:px-7 lg:pt-6',
  volver:
    'mb-5 inline-flex min-h-[40px] items-center text-[0.8125rem] font-bold text-brand_primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent',
  volverIcono: 'mr-1 h-4 w-4',
  formulario: 'grid gap-4',

  // A question's card.
  tarjeta: 'rounded-lg border border-brand_primary/[0.12] bg-white p-[18px] sm:p-6',
  pregunta: 'mb-2 font-mont text-[0.8125rem] font-bold uppercase leading-[1.5] tracking-[0.1em] text-brand_primary',
  preguntaEtiqueta: 'mb-1 block font-mont text-[0.8125rem] font-bold uppercase leading-[1.5] tracking-[0.1em] text-brand_primary',
  obligatoria: 'ml-1 text-red-600',
  ayuda: `mb-4 ${TEXTO}`,
  ayudaIcono: `mb-4 flex items-center gap-1 ${TEXTO}`,
  iconoAyuda: 'h-3.5 w-3.5',
  error: 'mt-2 text-[0.8125rem] text-red-600',

  // Options and groups.
  grupo: 'mb-4',
  grupoTitulo: 'mb-2 font-mont text-[0.625rem] font-bold uppercase tracking-[0.14em] text-gray-600',
  opciones: 'flex flex-wrap gap-2',
  opcionesAnchas: 'flex flex-wrap gap-3',
  siNo: 'mb-4 flex gap-3',
  fila3: 'flex flex-wrap gap-3',
  periodos: 'flex gap-3',
  periodoNota: 'mt-1 block text-[0.625rem] normal-case tracking-normal opacity-80',
  escala: 'flex flex-wrap gap-2',
  subpanel: 'space-y-4 rounded border border-brand_primary/[0.12] bg-gray-100 p-4',
  etiqueta: 'mb-2 block text-[0.8125rem] font-bold text-brand_primary',

  // Courses per level.
  lista: 'space-y-3',
  filaCurso: 'flex items-center gap-4',
  nivel: 'w-32 text-[0.8125rem] font-semibold text-brand_primary',
  cantidad: `${CAMPO_BASE} w-20 border-brand_gray_medium text-center`,
  unidad: TEXTO,

  // Fields.
  campoAnio: `${CAMPO_BASE} max-w-xs border-brand_gray_medium`,

  // The year's note and the warning when it changes.
  nota: `mt-4 ${AVISO_BASE} border-brand_primary/20 border-l-brand_primary bg-brand_primary/5`,
  notaIcono: 'mt-0.5 h-4 w-4 flex-shrink-0 text-brand_primary',
  notaTexto: 'text-[0.8125rem] text-brand_primary',
  aviso: `mt-3 ${AVISO_BASE} border-brand_accent_hover/40 border-l-brand_accent_hover bg-amber-100`,
  avisoIcono: 'mt-0.5 h-4 w-4 flex-shrink-0 text-amber-700',
  avisoTexto: 'text-[0.8125rem] text-brand_primary',

  // The save's answers.
  alerta: 'rounded border border-l-4 border-red-600/25 border-l-red-600 bg-red-100 px-[14px] py-3 text-[0.8125rem] text-brand_primary',
  alertaTitulo: 'font-bold',
  alertaMensaje: 'mt-1',
  alertaLista: 'mt-2 list-disc space-y-1 pl-5',
  alertaCurso: 'font-semibold',
  alertaNota: 'mt-2',
  acciones: 'flex flex-wrap items-center justify-end gap-3 pt-2',
  cancelar: buttonClasses({ variant: 'quiet' }),
  guardar: buttonClasses({ variant: 'primary' }),
  giro: 'mr-2 animate-spin motion-reduce:animate-none',
  iconoBoton: 'mr-2 h-4 w-4',

  /** A field (text, number, list); red edge on an error, as today. */
  campo(conError: boolean, ancho: 'ancho' | 'medio' | 'corto'): string {
    return [CAMPO_BASE, CAMPO_ANCHO[ancho], conError ? 'border-red-600' : 'border-brand_gray_medium'].filter(Boolean).join(' ');
  },

  /** A pressed option (a level, a year, Sí/No, an answer): filled when chosen, as today. */
  opcion(elegida: boolean, tamano: 'chip' | 'boton' | 'bloque' | 'cuadro'): string {
    return [OPCION_BASE, OPCION_TAMANO[tamano], elegida ? OPCION_SI : OPCION_NO].join(' ');
  },
};
