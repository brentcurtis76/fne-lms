import type { BadgeTone } from '../../ui/kit';

/**
 * Shared pieces of the new look of the four «Constructor de Registros» screens (redesign, Gestor de Cambio,
 * release GC4): the breadcrumbs each page passes to the frame, the template status words with their badge
 * tone, and the class strings the views share. Drawn only for an account that chose the new look; today's
 * look never imports this. Later parts of the release reuse it as it is.
 */

/** The list: «Gestor de Cambio › Constructor de Registros» (the menu's group and item, `Sidebar.tsx`). */
export const CRUMBS_CONSTRUCTOR = [{ label: 'Gestor de Cambio' }, { label: 'Constructor de Registros' }];

/** Create, editor and expectations: the same two crumbs, the second a link back to the list (no third crumb). */
export const CRUMBS_CONSTRUCTOR_HIJO = [
  { label: 'Gestor de Cambio' },
  { label: 'Constructor de Registros', href: '/admin/assessment-builder' },
];

/** Which of today's returns a page is at (the same conditions, in the same order). */
export type EstadoConstructor = 'cargando' | 'denegado' | 'principal';

/**
 * A template's status: today's words (`STATUS_LABELS` of the pages) with the shared tone (gc4.md D8):
 * «Borrador» warning, «Publicado» success, «Archivado» neutral. An unknown status reads as a draft, as today.
 */
export const ESTADO_TEMPLATE: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Borrador', tone: 'warning' },
  published: { label: 'Publicado', tone: 'success' },
  archived: { label: 'Archivado', tone: 'neutral' },
};

/** The status of a template as the pages read it (`STATUS_LABELS[status] || STATUS_LABELS.draft`). */
export function estadoTemplate(status: string | undefined | null) {
  return (status && ESTADO_TEMPLATE[status]) || ESTADO_TEMPLATE.draft;
}

/** The body box of the wide screens (the list, the editor, the expectations). */
export const PAGINA_CONSTRUCTOR = 'mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-8 pt-[18px] lg:px-7 lg:pt-6';

/** The body box of the narrow screens (the create form). */
export const PAGINA_ESTRECHA = 'mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-8 pt-[18px] lg:px-7 lg:pt-6';

/** A small label in capitals (a card's eyebrow, a column's name). */
export const ETIQUETA = 'font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-gray-600';

/** Secondary text: a description, a date, a hint. */
export const TEXTO_SUAVE = 'text-[0.8125rem] text-gray-600';

/** A heading inside a card. */
export const TITULO_TARJETA = 'text-[1.0625rem] font-extrabold text-brand_primary';

/** A quiet text link («Volver a la lista», «Volver al template»). */
export const ENLACE_QUIETO =
  'inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-brand_primary underline-offset-2 hover:underline';

/** Today's red star after a required field's words. */
export const ESTRELLA = 'text-red-600';

/** The centred box of «Acceso Denegado» and «Template no encontrado». */
export const CAJA_AVISO = 'flex min-h-[50vh] flex-col items-center justify-center px-4';
export const AVISO_INTERIOR = 'grid justify-items-center gap-4 p-8 text-center';
export const AVISO_TITULO = 'font-mont text-[1.625rem] font-extrabold text-brand_primary';

/** A row of small actions at the right of a table row or a card. */
export const ACCIONES = 'flex items-center justify-end gap-1.5';

/** The tabs drawn by hand (gc4.md D7): the row, a tab, the chosen tab, another tab. */
export const PESTANAS = 'flex gap-6 border-b border-brand_primary/[0.12]';
export const PESTANA =
  'inline-flex items-center gap-1.5 border-b-2 px-1 py-3 font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent';
export const PESTANA_ACTIVA = 'border-brand_accent text-brand_primary';
export const PESTANA_OTRA = 'border-transparent text-gray-600 hover:border-brand_primary/30 hover:text-brand_primary';
