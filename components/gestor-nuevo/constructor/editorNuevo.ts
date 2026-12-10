import type React from 'react';
import type { AssessmentModule, AssessmentObjective, MappedIndicator } from '../../../types/assessment-builder';
import { buttonClasses } from '../../ui/kit';

/**
 * Shared pieces of the editor's section views in the new look (redesign, Gestor de Cambio, release GC4, part
 * C1): the shapes of the editor page's own state, written here so the views take the page's values as they are,
 * and the class strings the three views share. The page keeps every piece of state; the views hold none.
 */

/** An indicator as the editor page holds it (the indicator API's camelCase shape; the page's `IndicatorData`). */
export type IndicadorEditor = MappedIndicator;

/** A module as the editor page holds it (the page's `ModuleWithIndicators`). */
export interface ModuloEditor extends Omit<AssessmentModule, 'indicators'> {
  indicators?: IndicadorEditor[];
  isExpanded?: boolean;
  indicatorsLoaded?: boolean;
}

/** An objective as the editor page holds it (the page's `ObjectiveWithModules`). */
export type ObjetivoEditor = AssessmentObjective & {
  isExpanded?: boolean;
};

/** The page's one inline question at a time (`pendingConfirm`): which button asks, and what «yes» runs. */
export type PendingConfirm = {
  key: string;
  onConfirm: () => void;
} | null;

/** The page's usage numbers of a published template (`usageStats`). */
export type UsageStats = {
  instanceCount: number;
  responseCount: number;
  hasResponses: boolean;
} | null;

/** The page's inline edit form of the template's name and description (`templateForm`). */
export type TemplateForm = { name: string; description: string };

/** A user with demo access (`demoUsers`). */
export interface DemoUser {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  granted_at: string;
}

/** A user found by the demo search (`demoSearchResults`). */
export interface DemoSearchResult {
  id: string;
  email: string;
  full_name: string;
}

/** A state setter of the page, as `useState` gives it. */
export type Setter<T> = React.Dispatch<React.SetStateAction<T>>;

/** A small icon-only button (edit, preview, history). */
export const ICONO_EDITOR = buttonClasses({ variant: 'quiet', iconOnly: true });

/** A small icon-only delete button. */
export const ICONO_EDITOR_PELIGRO = buttonClasses({ variant: 'danger-outline', iconOnly: true });

/** A section card of the editor (the template, the tree, the demo access). */
export const SECCION = 'overflow-hidden';

/** The row of an inline question («¿Eliminar?» / «Cancelar»). */
export const PREGUNTA_EN_LINEA = 'inline-flex flex-wrap items-center gap-2';

/** A neutral pill drawn by hand (a chosen demo user, with its own remove button). */
export const PILDORA = 'inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-800';

/**
 * A row of the tree (an objective's head, a module's head). When the row is too narrow for the title and the icon
 * buttons side by side, the icon buttons move to a line of their own under the title instead of lying over it.
 */
export const FILA_ARBOL = 'flex flex-wrap items-center gap-x-3 gap-y-2';

/** The title of a tree row: it takes the free width, and the icons wrap before it would get less than 11rem. */
export const TITULO_FILA = 'min-w-0 flex-1 basis-44';

/** The icon buttons of a tree row, kept together and set to the right, on the title's line or on their own. */
export const ACCIONES_FILA = 'ml-auto flex items-center gap-1.5';

/** A name in a tree row: it may shrink and break a long word rather than run past its row. */
export const NOMBRE_FILA = 'min-w-0 break-words';

/**
 * An «Agregar …» button of the tree: in the new look its label may wrap so the button stays inside its card on a
 * narrow phone (the kit's button keeps its label on one line by default).
 */
export const BOTON_AGREGAR = 'nuevo:max-w-full nuevo:whitespace-normal';

/** A grip mark that only decorates (there is no drag and drop). */
export const AGARRE = 'flex-shrink-0 text-gray-400';
