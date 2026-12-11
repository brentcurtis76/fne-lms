/**
 * Diseño 2027: the browser's reader of the menu entry «Diseño 2027» (release 2).
 *
 * One quiet GET to the menu route. True only for a 200 answer whose body is `{ show: true }`; anything else
 * (404, another status, a body that is not that, a network failure) is false. It never throws, never shows a
 * toast and never logs: a person with nothing, or of a school that is off, must see the menu exactly as today.
 */
export const DISENO_MENU_PATH = '/api/diseno/menu';

export async function fetchDisenoMenu(): Promise<boolean> {
  try {
    const response = await fetch(DISENO_MENU_PATH, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) return false;
    const body = (await response.json()) as { show?: unknown } | null;
    return body !== null && typeof body === 'object' && body.show === true;
  } catch {
    return false;
  }
}
