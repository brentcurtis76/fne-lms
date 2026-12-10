/**
 * Diseño 2027: the browser's reader of the switch for one school (release 1).
 *
 * One quiet GET to the status route. True only for a 200 answer whose body is `{ on: true }`; anything else
 * (404, another status, a body that is not that, a network failure) is false. It never throws, never shows a
 * toast and never logs: a school that is off, or not the caller's, must look exactly like today.
 */
export const DISENO_STATUS_PATH = '/api/school/diseno-2027/status';

export async function fetchDisenoStatus(schoolId: number): Promise<boolean> {
  if (typeof schoolId !== 'number' || !Number.isSafeInteger(schoolId) || schoolId <= 0) return false;
  try {
    const response = await fetch(`${DISENO_STATUS_PATH}?school_id=${schoolId}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) return false;
    const body = (await response.json()) as { on?: unknown } | null;
    return body !== null && typeof body === 'object' && body.on === true;
  } catch {
    return false;
  }
}
