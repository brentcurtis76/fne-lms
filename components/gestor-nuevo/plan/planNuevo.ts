/**
 * «Plan de Migración» in the new look (redesign, release GC3, part B): the breadcrumbs the page passes to the frame
 * (the menu's group and item, `Sidebar.tsx`), the names of today's states and the page's body box. Today's look
 * never imports this.
 */

/** «Gestor de Cambio › Plan de Migración». */
export const CRUMBS_PLAN = [{ label: 'Gestor de Cambio' }, { label: 'Plan de Migración' }];

/**
 * Today's five states of the page, in today's order: loading, access denied (or the plan could not be loaded),
 * the admin's school picker, no school, the plan.
 */
export type EstadoPlan = 'cargando' | 'denegado' | 'escuelas' | 'sin-escuela' | 'plan';

/** The page's body box in the new look. */
export const PAGINA_PLAN = 'mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-8 pt-[18px] lg:px-7 lg:pt-6';

/** A section's small heading line under its title. */
export const NOTA_PLAN = 'text-[0.8125rem] text-gray-600';
