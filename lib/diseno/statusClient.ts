/**
 * Diseño 2027: the browser's reader of the switch for one school (release 1).
 *
 * One quiet GET to the status route. True only for a 200 answer whose body is `{ on: true }`; anything else
 * (404, another status, a body that is not that, a network failure) is false. It never throws, never shows a
 * toast and never logs: a school that is off, or not the caller's, must look exactly like today.
 *
 * Every answer's body is ended before the function returns: read to its end on a 200, cancelled on any other
 * status. A body left unread keeps its request open in the browser, so the page would never finish loading.
 */
export const DISENO_STATUS_PATH = '/api/school/diseno-2027/status';

/** Cancels a body nobody will read. A body that is missing or already used is left as it is; this never throws. */
async function endBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already read or locked: nothing is left open.
  }
}

export async function fetchDisenoStatus(schoolId: number): Promise<boolean> {
  if (typeof schoolId !== 'number' || !Number.isSafeInteger(schoolId) || schoolId <= 0) return false;
  try {
    const response = await fetch(`${DISENO_STATUS_PATH}?school_id=${schoolId}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) {
      await endBody(response);
      return false;
    }
    const body = (await response.json()) as { on?: unknown } | null;
    return body !== null && typeof body === 'object' && body.on === true;
  } catch {
    return false;
  }
}
