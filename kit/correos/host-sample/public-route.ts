/**
 * The one shape of every public Correos route (`/api/boletin/*`). Server only. No sign-in is read.
 *
 *   1. Every answer carries `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`
 *      (a token can be in the address).
 *   2. A method the route does not accept: 405, nothing else done.
 *   3. Optionally a best-effort per-origin limiter (`originLimit`): in memory, per server instance, so on a host
 *      that runs many instances it limits each one separately. Only on a route whose address holds no token. Over
 *      the limit: 429 with `Retry-After`, nothing else done, nothing logged.
 *   4. The handler runs with the service-role client and the kit's public host, and returns the kit's answer.
 *
 * A failure answers 500 with a plain body. The log line names the route and nothing of the request: no address,
 * no name, no token, no raw error text.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PublicDatabaseError, type PublicAnswer, type PublicCorreosHost } from '../correos';
import { createServiceRoleClient } from './db';
import { buildPublicCorreosHost, type PublicHostOptions } from './host';

export interface CorreosPublicContext {
  db: SupabaseClient;
  host: PublicCorreosHost;
}

/** A handler answers with the kit's answer, or sends its own response (a redirect) and returns nothing. */
export type CorreosPublicHandler = (req: NextApiRequest, res: NextApiResponse, context: CorreosPublicContext) => Promise<PublicAnswer | void>;

export interface CorreosPublicRouteOptions {
  /** The per-origin limiter's numbers (requests per window). Only for a route whose URL holds no token. */
  originLimit?: { limit: number; windowMs: number };
  /** Tests only. */
  host?: PublicHostOptions;
}

export const PUBLIC_FAILURE: PublicAnswer = Object.freeze({
  status: 500,
  body: Object.freeze({ ok: false, error: 'failed', message: 'Algo falló. Inténtalo de nuevo en un momento.' }),
}) as PublicAnswer;

export function sendAnswer(res: NextApiResponse, answer: PublicAnswer) {
  return res.status(answer.status).json(answer.body);
}

/** The most origins one limiter remembers; the oldest is forgotten first. */
const MAX_TRACKED_ORIGINS = 10_000;

/** The request's origin: the first `X-Forwarded-For` entry, else `X-Real-IP`, else the socket's address. */
function originOf(req: NextApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (first) return first.split(',')[0].trim();
  const realIp = req.headers['x-real-ip'];
  if (realIp) return Array.isArray(realIp) ? realIp[0] : realIp;
  return req.socket?.remoteAddress || 'unknown';
}

/** A fixed-window counter per origin, in memory. Returns false (and has sent 429) when over the limit. */
export function originLimiter(config: { limit: number; windowMs: number }) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return function allow(req: NextApiRequest, res: NextApiResponse): boolean {
    const now = Date.now();
    const origin = originOf(req);
    const current = windows.get(origin);
    if (!current || now > current.resetAt) {
      windows.delete(origin);
      if (windows.size >= MAX_TRACKED_ORIGINS) {
        const oldest = windows.keys().next().value;
        if (oldest !== undefined) windows.delete(oldest);
      }
      windows.set(origin, { count: 1, resetAt: now + config.windowMs });
      return true;
    }
    if (current.count + 1 > config.limit) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil((current.resetAt - now) / 1000)));
      res.status(429).json({ ok: false, error: 'too_many' });
      return false;
    }
    current.count += 1;
    return true;
  };
}

export function correosPublicRoute(
  name: string,
  handlers: Partial<Record<'GET' | 'POST', CorreosPublicHandler>>,
  options: CorreosPublicRouteOptions = {}
) {
  const allowed = Object.keys(handlers);
  const limiter = options.originLimit ? originLimiter(options.originLimit) : null;

  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');

    const method = (req.method ?? '').toUpperCase();
    const run = method === 'GET' ? handlers.GET : method === 'POST' ? handlers.POST : undefined;
    if (!run) {
      res.setHeader('Allow', allowed.join(', '));
      return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }

    if (limiter && !limiter(req, res)) return; // 429 already sent

    try {
      const host = buildPublicCorreosHost(req, name, options.host);
      const db = createServiceRoleClient();
      const answer = await run(req, res, { db, host });
      if (answer && !res.headersSent) return sendAnswer(res, answer);
    } catch (error) {
      // A PublicDatabaseError's message is the kit's fixed step name; any other error is named by its class only.
      console.error(`[boletin/${name}] failed:`, error instanceof PublicDatabaseError ? error.message : error instanceof Error ? error.name : 'unknown error');
      if (!res.headersSent) return sendAnswer(res, PUBLIC_FAILURE);
    }
  };
}

/** The request body as an object (anything else is an empty one). */
export function bodyObject(req: NextApiRequest): Record<string, unknown> {
  const body: unknown = req.body;
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}
