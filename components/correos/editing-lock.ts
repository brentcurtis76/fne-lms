/**
 * Release 9, fix 2: while a save of the campaign editor is on its way, nothing of the email can be changed: not the
 * form's fields (a disabled fieldset holds those), not the texts and toolbars (the form's and the picture's), not
 * the drag handles (the form's list and the picture). The request carries the blocks as they were when «Guardar»
 * was pressed, and the first save then moves to the saved email's page, which holds only that: anything typed or
 * moved meanwhile would be lost. A failed save unlocks everything again, with nothing lost.
 *
 * Release 9, fix 3: the lock cannot stay on. The editor waits for the save's answer at most `SAVE_DEADLINE_MS` (then
 * it unlocks with the draft as it is and says that the save may or may not have happened), and for the move to a new
 * campaign's page at most `OPEN_DEADLINE_MS` (then that page is loaded whole, `pageLoad`; the new-email form is never
 * unlocked again once its campaign exists).
 *
 * A context, so the picture (drawn into a frame of its own through a portal) follows it too.
 */
import { createContext, useContext } from 'react';

export const EditingLock = createContext(false);

/** True while the editor is locked for a save. */
export function useEditingLocked(): boolean {
  return useContext(EditingLock);
}

/** Release 9, fix 3: how long «Guardar» waits for the server's answer before it stops waiting (30 seconds). */
export const SAVE_DEADLINE_MS = 30_000;

/** Release 9, fix 3: how long the move to a new campaign's page may take before that page is loaded whole (15 seconds). */
export const OPEN_DEADLINE_MS = 15_000;

/** Release 9, fix 3: how long a picture's upload may take before the editor stops waiting for it (60 seconds). */
export const UPLOAD_DEADLINE_MS = 60_000;

/** The request itself is cancelled this long after the editor stopped waiting, so its late end changes nothing. */
export const ABORT_AFTER_MS = 1_000;

/** A whole page load of an address (an object, so that a test can watch it instead of leaving jsdom). */
export const pageLoad = {
  to(address: string): void {
    window.location.assign(address);
  },
};

/** What the editor says when a wait of this file ends, and why «Guardar» is off while a picture is uploading. */
export const LOCK_WORDS = {
  firstLateTitle: 'No sabemos si la campaña se guardó.',
  firstLate:
    'El servidor tardó demasiado en responder: puede que la campaña se haya guardado o que no. Antes de volver a guardar, revisa la lista de campañas: si ya aparece, ábrela desde ahí, para no crear otra igual.',
  laterLateTitle: 'No sabemos si los cambios se guardaron.',
  laterLate: 'El servidor tardó demasiado en responder. Tus cambios siguen aquí: vuelve a guardar.',
  openingTitle: 'Campaña guardada.',
  opening: 'Abriendo su página…',
  uploadPendingTitle: 'Todavía no se puede guardar.',
  uploadPending: 'Espera a que termine de subir la imagen para guardar.',
  uploadLate: 'La imagen tardó demasiado en subir. Inténtalo de nuevo.',
  // Release 9, fix 4: a file chosen while a save is on its way is not uploaded.
  uploadWhileSaving: 'La imagen no se subió porque se estaban guardando los cambios. Vuelve a elegirla.',
} as const;
