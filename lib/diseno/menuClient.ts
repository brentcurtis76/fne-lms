/**
 * Diseño 2027: the browser's reader of the menu entry «Diseño 2027» (release 2).
 *
 * One quiet GET to the menu route. True only for a 200 answer whose body is `{ show: true }`; anything else
 * (404, another status, a body that is not that, a network failure) is false. It never throws, never shows a
 * toast and never logs: a person with nothing, or of a school that is off, must see the menu exactly as today.
 *
 * Every answer's body is ended before the function returns: read to its end on a 200, cancelled on any other
 * status. A body left unread keeps its request open in the browser, so the page would never finish loading.
 */
import type { DisenoMenuEntries } from './inicio/shapes';

export type { DisenoMenuEntries };

export const DISENO_MENU_PATH = '/api/diseno/menu';

/** Cancels a body nobody will read. A body that is missing or already used is left as it is; this never throws. */
async function endBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already read or locked: nothing is left open.
  }
}

export async function fetchDisenoMenu(): Promise<boolean> {
  try {
    const response = await fetch(DISENO_MENU_PATH, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) {
      await endBody(response);
      return false;
    }
    const body = (await response.json()) as { show?: unknown } | null;
    return body !== null && typeof body === 'object' && body.show === true;
  } catch {
    return false;
  }
}

/**
 * Release 3: the menu's three entries from the same one quiet GET (the menu calls this once per mount, instead of
 * `fetchDisenoMenu`). Each entry is false unless the answer is 200 and its key is exactly `true` («Diseño 2027» from
 * `show`). Like `fetchDisenoMenu`, it never throws, never shows a toast and never logs.
 */
export async function fetchDisenoMenuEntries(): Promise<DisenoMenuEntries> {
  const none: DisenoMenuEntries = { diseno: false, comunidad: false, colegio: false };
  try {
    const response = await fetch(DISENO_MENU_PATH, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) return none;
    const body = (await response.json()) as { show?: unknown; comunidad?: unknown; colegio?: unknown } | null;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return none;
    return { diseno: body.show === true, comunidad: body.comunidad === true, colegio: body.colegio === true };
  } catch {
    return none;
  }
}

/**
 * Release 3: «the menu may have changed». After an act of the component succeeds (a write, never a GET), the
 * component's request helpers call `signalDisenoMenuChanged`; the menu, subscribed with `onDisenoMenuChanged`, asks
 * for its entries again. Nothing else calls it, so a person who never acts in the component causes no new request.
 * A module-level list, no window event: a listener that throws is skipped quietly, and the signal never throws.
 */
type DisenoMenuListener = () => void;

const disenoMenuListeners = new Set<DisenoMenuListener>();

export function onDisenoMenuChanged(listener: DisenoMenuListener): () => void {
  disenoMenuListeners.add(listener);
  return () => {
    disenoMenuListeners.delete(listener);
  };
}

export function signalDisenoMenuChanged(): void {
  for (const listener of Array.from(disenoMenuListeners)) {
    try {
      listener();
    } catch {
      // A listener's failure must not reach the act that signalled.
    }
  }
}
