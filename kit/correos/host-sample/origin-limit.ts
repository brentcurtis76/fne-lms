/**
 * The public routes' best-effort limiter (`originLimit` in `public-route.ts`), keyed on the request's origin, and
 * (release 8) the admin routes' limiter (`adminLimiter`, the `{ limit }` option of `admin-route.ts`), keyed on the
 * route and the signed-in admin. Server only. It imports nothing but types, so its unit test runs anywhere.
 *
 * WHICH ADDRESS COUNTS AS THE ORIGIN
 *   - By default the socket's own address (`req.socket.remoteAddress`). No request header is trusted: a visitor
 *     writes `X-Forwarded-For` and `X-Real-IP` as freely as any other header, so a limiter keyed on them is
 *     bypassed by changing the header on every request.
 *   - Only when the app runs behind proxies that APPEND the address they saw to `X-Forwarded-For` (a hosting
 *     platform's edge, a load balancer), set `CORREOS_TRUSTED_PROXY_HOPS` to how many such proxies stand in front of
 *     the app: `1` on Vercel. With N hops the origin is the N-th entry from the RIGHT of `X-Forwarded-For` (the
 *     address the outermost trusted proxy saw); everything to its left was written by the visitor and is ignored.
 *     A header with fewer than N entries, or an empty entry there, falls back to the socket's address.
 *   - Unset, empty, `0`, or anything but a whole number from 1 to 10: no proxy is trusted (the socket's address).
 *   - `X-Real-IP` is never read.
 *
 * The counter lives in memory, per server instance: on a host that runs many instances (serverless included) each
 * one counts separately, so the limit is a brake, not a guarantee.
 */
import type { NextApiRequest, NextApiResponse } from 'next';

/** The setting that names how many trusted proxies append to `X-Forwarded-For` in front of the app. */
export const TRUSTED_PROXY_HOPS_ENV = 'CORREOS_TRUSTED_PROXY_HOPS';

/** The most proxies the setting may name; a larger number is treated as a mistake (trust nothing). */
export const MAX_TRUSTED_PROXY_HOPS = 10;

/** The most origins one limiter remembers; the oldest is forgotten first. */
export const MAX_TRACKED_ORIGINS = 10_000;

/** The number of trusted proxies from the setting's text: a whole number from 1 to 10, anything else 0. */
export function trustedProxyHops(value: string | undefined): number {
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value.trim())) return 0;
  const hops = Number(value.trim());
  return hops >= 1 && hops <= MAX_TRUSTED_PROXY_HOPS ? hops : 0;
}

/** The request's origin: the socket's address, or with `hops` trusted proxies the hops-th entry from the right. */
export function originOf(req: Pick<NextApiRequest, 'headers' | 'socket'>, hops: number): string {
  const socketAddress = req.socket?.remoteAddress || 'unknown';
  if (!Number.isInteger(hops) || hops < 1) return socketAddress;
  const header = req.headers?.['x-forwarded-for'];
  const joined = Array.isArray(header) ? header.join(',') : header;
  if (typeof joined !== 'string' || joined === '') return socketAddress;
  const entries = joined.split(',');
  if (entries.length < hops) return socketAddress;
  const entry = entries[entries.length - hops].trim();
  return entry || socketAddress;
}

/**
 * A fixed-window counter per origin, in memory. Returns false (and has sent 429 with `Retry-After`) when over the
 * limit. `hops`: the trusted proxies, by default from `CORREOS_TRUSTED_PROXY_HOPS` when the limiter is made.
 */
export function originLimiter(
  config: { limit: number; windowMs: number },
  hops: number = trustedProxyHops(process.env[TRUSTED_PROXY_HOPS_ENV]),
  now: () => number = Date.now
) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return function allow(req: NextApiRequest, res: NextApiResponse): boolean {
    const at = now();
    const origin = originOf(req, hops);
    const current = windows.get(origin);
    if (!current || at > current.resetAt) {
      windows.delete(origin);
      if (windows.size >= MAX_TRACKED_ORIGINS) {
        const oldest = windows.keys().next().value;
        if (oldest !== undefined) windows.delete(oldest);
      }
      windows.set(origin, { count: 1, resetAt: at + config.windowMs });
      return true;
    }
    if (current.count + 1 > config.limit) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil((current.resetAt - at) / 1000)));
      res.status(429).json({ ok: false, error: 'too_many' });
      return false;
    }
    current.count += 1;
    return true;
  };
}

/** The admin routes' answer over the limit (the same words and shape as the source app's limiter). */
export const ADMIN_LIMIT_MESSAGE = 'Demasiadas solicitudes. Por favor, intente de nuevo más tarde.';

/**
 * The admin routes' limiter (release 8, the live preview's `{ limit }` in `admin-route.ts`): a fixed-window
 * counter per KEY, in memory. The admin route calls it only after the admin check, with a key made of the route's
 * name and the signed-in admin's id, so each admin has an allowance of their own per route, and a visitor or a
 * non-admin, refused before, uses up nobody's. The network address is not part of the key: one admin counts once,
 * from however many addresses. Like the public limiter it is per server instance: a brake, not a guarantee.
 *
 * Returns false (and has sent 429 `{ error, retryAfter }` with `Retry-After` in seconds) when over the limit.
 */
export function adminLimiter(config: { limit: number; windowMs: number }, now: () => number = Date.now) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return function allow(key: string, res: NextApiResponse): boolean {
    const at = now();
    const current = windows.get(key);
    if (!current || at > current.resetAt) {
      windows.delete(key);
      if (windows.size >= MAX_TRACKED_ORIGINS) {
        const oldest = windows.keys().next().value;
        if (oldest !== undefined) windows.delete(oldest);
      }
      windows.set(key, { count: 1, resetAt: at + config.windowMs });
      return true;
    }
    if (current.count + 1 > config.limit) {
      const retryAfter = Math.max(1, Math.ceil((current.resetAt - at) / 1000));
      res.setHeader('Retry-After', retryAfter);
      res.status(429).json({ error: ADMIN_LIMIT_MESSAGE, retryAfter });
      return false;
    }
    current.count += 1;
    return true;
  };
}
