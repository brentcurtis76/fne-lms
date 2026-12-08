/** The Correos screens' calls to their routes: JSON in, `{ status, body }` out, never a throw. */

export interface ApiAnswer<T = any> {
  status: number;
  body: T | null;
}

/**
 * `timeoutMs`: give up waiting after that long; the answer is then `{ status: 0 }`, like a lost connection (the
 * request may still have been done by the server). Without it the call waits as long as the browser does.
 *
 * `signal` (release 9, fix 4): the caller's own way to cancel the request; cancelling it also ends the `timeoutMs`
 * timer at once. The answer is then `{ status: 0 }` too.
 */
export async function callApi<T = any>(
  url: string,
  init: { method?: string; body?: unknown; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<ApiAnswer<T>> {
  const { signal } = init;
  const controller = (init.timeoutMs || signal) && typeof AbortController === 'function' ? new AbortController() : null;
  let timer = controller && init.timeoutMs ? setTimeout(() => controller.abort(), init.timeoutMs) : null;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    controller?.abort();
  };
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel);
  try {
    const response = await fetch(url, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const body = (await response.json().catch(() => null)) as T | null;
    return { status: response.status, body };
  } catch {
    return { status: 0, body: null };
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/** The plain message to show for an answer that is not a success. */
export function failureText(answer: ApiAnswer): string {
  const error = answer.body && typeof answer.body === 'object' ? (answer.body as { error?: unknown }).error : undefined;
  if (typeof error === 'string' && error) return error;
  if (answer.status === 401) return 'Tu sesión terminó. Vuelve a iniciar sesión.';
  if (answer.status === 403) return 'Solo un administrador puede hacer esto.';
  if (answer.status === 0) return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
  return 'Algo falló. Inténtalo de nuevo en un momento.';
}
