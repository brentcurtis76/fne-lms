import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Diseño 2027, release 4: a refused send is seen. On a phone the sentence that says what is missing (or the server's
 * refusal) can sit below the fold of a pop-up or of a card, so pressing the button seemed to do nothing. After a
 * refused send the first refusal inside the piece is scrolled into view (inside the pop-up's own scrolling body, or
 * the page) and the focus moves to it, or to its field, so a screen reader reads it.
 *
 * What counts as a refusal, in reading order: a field marked invalid (`aria-invalid="true"`, its sentence is the
 * error the field describes itself with), an alert (`role="alert"`), or an element marked `data-rechazo` (the
 * warnings and the red lines that are not alerts).
 */

const RECHAZO = '[aria-invalid="true"], [role="alert"], [data-rechazo]';
const CONTROL = 'input, textarea, select';

function enabledControl(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return Boolean(element && element.matches(CONTROL) && !(element as HTMLInputElement).disabled);
}

/** The sentence a field (or group) marked invalid describes itself with (its error), if it is inside `box`. */
function fraseDelCampo(control: HTMLElement, box: HTMLElement): HTMLElement | null {
  const ids = (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const elements = ids
    .map((id) => control.ownerDocument.getElementById(id))
    .filter((element): element is HTMLElement => element !== null && box.contains(element));
  return elements.find((element) => element.id.endsWith('-error')) ?? null;
}

/**
 * Scrolls the first refusal inside `box` into view and moves the focus to it (to the field itself for a field, to the
 * first field of a group). Answers whether there was one.
 */
export function mostrarRechazo(box: HTMLElement | null): boolean {
  if (!box) return false;
  const first = box.querySelector<HTMLElement>(RECHAZO);
  if (!first) return false;
  const frase = first.getAttribute('aria-invalid') === 'true' ? fraseDelCampo(first, box) ?? first : first;
  if (typeof frase.scrollIntoView === 'function') frase.scrollIntoView({ block: 'center', inline: 'nearest' });
  let destino: HTMLElement | null = null;
  if (enabledControl(first)) destino = first;
  else if (first.tagName === 'FIELDSET') destino = Array.from(first.querySelectorAll<HTMLElement>(CONTROL)).find(enabledControl) ?? null;
  if (!destino) {
    if (!first.hasAttribute('tabindex')) first.setAttribute('tabindex', '-1');
    destino = first;
  }
  destino.focus({ preventScroll: true });
  return true;
}

/**
 * The piece's box (`ref`, on the element that holds its fields and sentences) and `avisar()`, called after a refused
 * send: once the refusal is drawn, it is shown. `senal`: a refusal the piece gets from the page (a prop); each new one
 * is shown the same way, without `avisar()`.
 */
export function useRechazoEnVista<E extends HTMLElement = HTMLDivElement>(senal?: string | null) {
  const ref = useRef<E>(null);
  const [vez, setVez] = useState(0);
  const antes = useRef<{ vez: number; senal: string | null }>({ vez: 0, senal: senal ?? null });

  useEffect(() => {
    const previo = antes.current;
    const ahora = senal ?? null;
    antes.current = { vez, senal: ahora };
    const nuevo = vez !== previo.vez || (ahora !== null && ahora !== '' && ahora !== previo.senal);
    if (nuevo) mostrarRechazo(ref.current);
  }, [vez, senal]);

  const avisar = useCallback(() => setVez((n) => n + 1), []);
  return { ref, avisar };
}

/**
 * On a phone (under 560 px) the pop-ups of these screens fill the screen; the body grows, so the footer with its
 * buttons sits at the bottom of the screen even when the content is short. For the `className` of the kit's Dialog.
 */
export const VENTANA_TELEFONO = 'max-[559px]:min-h-[90vh] max-[559px]:[&>div:nth-child(2)]:grow';
