/**
 * Shared pieces of the new look of «Contexto Transversal» (redesign, Gestor de Cambio, release GC3): the
 * breadcrumbs the page passes to the frame, the shapes the page hands its new view, and a few class strings
 * the view and its two dialogs share. Drawn only for an account that chose the new look.
 */

/** «Gestor de Cambio › Contexto Transversal» (the menu's group and item, `Sidebar.tsx`). */
export const CRUMBS_CONTEXTO = [{ label: 'Gestor de Cambio' }, { label: 'Contexto Transversal' }];

/** A docente the two dialogs offer (the page's own type). */
export type DocenteOpcion = {
  id: string;
  name: string | null;
  email: string | null;
  roles?: string[];
};

/** Which of today's returns the page is at (the same conditions, in the same order). */
export type EstadoContexto = 'cargando' | 'denegado' | 'selector' | 'principal';

/** The page's derived values for its main state (today's expressions, worked out by the page). */
export interface DerivadosContexto {
  coursesByGrade: Record<string, any[]>;
  hasCompleteContext: unknown;
  sortedGradeLevels: string[];
}

/** One completion line as the page reads it. */
export type EstadoCompletitud = Record<
  string,
  {
    is_completed: boolean;
    completed_at: string | null;
    completed_by_name: string | null;
    last_updated_at: string | null;
    last_updated_by_name: string | null;
  }
>;

/** The page's body box. */
export const PAGINA = 'mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:px-8';
/** A small label over a value. */
export const ETIQUETA = 'font-mont text-[0.625rem] font-bold uppercase tracking-[0.14em] text-gray-600';
/** The square that holds an answer's icon. */
export const ICONO_RESPUESTA = 'flex-none rounded bg-brand_accent/20 p-3 text-brand_primary';
/** A loading place inside a dialog. */
export const CARGANDO_DIALOGO = 'flex items-center justify-center py-8';
/** A short «nothing to choose» message inside a dialog. */
export const VACIO_DIALOGO = 'py-8 text-center';
