/**
 * Release 9, fix 2: while a save of the campaign editor is on its way, nothing of the email can be changed: not the
 * form's fields (a disabled fieldset holds those), not the texts and toolbars (the form's and the picture's), not
 * the drag handles (the form's list and the picture). The request carries the blocks as they were when «Guardar»
 * was pressed, and the first save then moves to the saved email's page, which holds only that: anything typed or
 * moved meanwhile would be lost. A failed save unlocks everything again, with nothing lost.
 *
 * A context, so the picture (drawn into a frame of its own through a portal) follows it too.
 */
import { createContext, useContext } from 'react';

export const EditingLock = createContext(false);

/** True while the editor is locked for a save. */
export function useEditingLocked(): boolean {
  return useContext(EditingLock);
}
