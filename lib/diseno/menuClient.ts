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
