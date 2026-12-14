/**
 * Diseño 2027, release 3: the browser's quiet fetchers for the contraparte of one diseño (PRD 3.2).
 *
 * GET and POST `/api/diseno/cursos/<id>/contraparte`. Like `lib/diseno/menuClient.ts` they never throw, never show a
 * toast and never log: every answer becomes one of four kinds. `not_found` is the route's one 404 (the person may not
 * see this diseño, or it does not exist); `refused` is a 400 or 409 with the route's own sentence, shown as it is;
 * `failed` is anything else (another status, a body that is not of the route's form, a network failure), with the
 * route's sentence when it sent one. Only types are imported from the server's shapes; nothing of the server runs
 * here.
 */
import type { ChooseAnswer, ContraparteCandidate, ContraparteView } from './shapes';
import { signalDisenoMenuChanged } from '../menuClient';

export type DisenoClientResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'not_found' }
  | { kind: 'refused'; status: number; message: string; code?: string }
  /** `timedOut`: the request had a deadline and the answer (or its body) did not arrive in time; a write may or may not have happened. */
  | { kind: 'failed'; message?: string; timedOut?: true };

type Row = Record<string, unknown>;

export const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * One request to a Diseño route: `credentials: 'same-origin'`, JSON in and out. `shape` turns a 200 body into the
 * answer, or null when it is not of the route's form (then `failed`).
 *
 * `deadlineMs` (optional; release 4's promesa page passes it): one AbortController covers the fetch AND the reading
 * of the body; when it fires the answer is `failed` with `timedOut: true`. Its timer is cleared in `finally`. Without
 * it the request behaves exactly as before (releases 1 to 3 pass none).
 */
export async function requestDiseno<T>(
  url: string,
  init: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; deadlineMs?: number },
  shape: (body: unknown) => T | null
): Promise<DisenoClientResult<T>> {
  if (init.deadlineMs === undefined) return requestOnce(url, init, shape, null);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.deadlineMs);
  try {
    return await requestOnce(url, init, shape, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function requestOnce<T>(
  url: string,
  init: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown },
  shape: (body: unknown) => T | null,
  signal: AbortSignal | null
): Promise<DisenoClientResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      credentials: 'same-origin',
      headers:
        init.body === undefined
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(signal ? { signal } : {}),
    });
  } catch {
    return signal?.aborted ? { kind: 'failed', timedOut: true } : { kind: 'failed' };
  }
  if (response.status === 404) {
    // End the body nobody will read: an unread body keeps the request open in the browser.
    try {
      await response.body?.cancel();
    } catch {
      // Already read or locked: nothing is left open.
    }
    return { kind: 'not_found' };
  }
  let body: unknown = null;
  try {
    body = signal ? await Promise.race([response.json(), whenAborted(signal)]) : await response.json();
  } catch {
    if (signal?.aborted) {
      // The body did not end in time: let it go without waiting for it.
      try {
        void response.body?.cancel().catch(() => undefined);
      } catch {
        // Already read or locked: the abort ends it.
      }
      return { kind: 'failed', timedOut: true };
    }
    body = null;
    // A body that failed to read is cancelled, so nothing is left open.
    try {
      await response.body?.cancel();
    } catch {
      // Already read or locked: nothing is left open.
    }
  }
  if (response.status === 200) {
    if (init.method !== 'GET') signalDisenoMenuChanged();
    const data = shape(body);
    return data === null ? { kind: 'failed' } : { kind: 'ok', data };
  }
  const message = isRow(body) && typeof body.error === 'string' && body.error.trim() !== '' ? body.error : undefined;
  const code = isRow(body) && typeof body.code === 'string' ? body.code : undefined;
  if ((response.status === 400 || response.status === 409) && message) {
    return code ? { kind: 'refused', status: response.status, message, code } : { kind: 'refused', status: response.status, message };
  }
  return message ? { kind: 'failed', message } : { kind: 'failed' };
}

/** A promise that rejects once the signal aborts (so a body that never ends cannot hold the request). */
function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise<never>((_, reject) => {
    if (signal.aborted) reject(new Error('aborted'));
    else signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });
}

export function contraparteApi(disenoId: string): string {
  return `/api/diseno/cursos/${encodeURIComponent(disenoId)}/contraparte`;
}

function candidate(raw: unknown): ContraparteCandidate | null {
  if (!isRow(raw) || typeof raw.person_id !== 'string' || typeof raw.name !== 'string') return null;
  return { person_id: raw.person_id, name: raw.name };
}

/** The route's answer, kept only when it is of its form. */
export function readContraparteView(body: unknown): ContraparteView | null {
  if (!isRow(body) || typeof body.diseno_id !== 'string') return null;
  if (body.subject_kind !== 'course' && body.subject_kind !== 'via') return null;
  if (!Array.isArray(body.candidates)) return null;
  return {
    diseno_id: body.diseno_id,
    subject_kind: body.subject_kind,
    subject_label: typeof body.subject_label === 'string' ? body.subject_label : '',
    contraparte_name: typeof body.contraparte_name === 'string' && body.contraparte_name !== '' ? body.contraparte_name : null,
    caller_is_contraparte: body.caller_is_contraparte === true,
    caller_is_a_cargo: body.caller_is_a_cargo === true,
    must_choose: body.must_choose === true,
    candidates: body.candidates.map(candidate).filter((c): c is ContraparteCandidate => c !== null),
  };
}

function readChooseAnswer(body: unknown): ChooseAnswer | null {
  if (!isRow(body) || typeof body.diseno_id !== 'string' || typeof body.contraparte_id !== 'string') return null;
  return {
    diseno_id: body.diseno_id,
    contraparte_id: body.contraparte_id,
    contraparte_name: typeof body.contraparte_name === 'string' ? body.contraparte_name : '',
  };
}

/** Who the contraparte is, or none; whether the person a cargo must choose, and among whom. */
export function fetchContraparte(disenoId: string): Promise<DisenoClientResult<ContraparteView>> {
  return requestDiseno(contraparteApi(disenoId), { method: 'GET' }, readContraparteView);
}

/** The person a cargo chooses their contraparte among the candidates (once per diseño). */
export function chooseContraparte(disenoId: string, personId: string): Promise<DisenoClientResult<ChooseAnswer>> {
  return requestDiseno(contraparteApi(disenoId), { method: 'POST', body: { personId } }, readChooseAnswer);
}
