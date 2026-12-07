/**
 * The one shape of every Correos admin route in GENERA. Server only.
 *
 *   1. A method the route does not accept: 405, nothing else done.
 *   2. "Is admin" (`identify` in host.ts, the same check as the preview page): a visitor gets 401, a non-admin
 *      (or an admin held by the forced password change) 403. Nothing has been read or written, and the answer
 *      holds no contact data.
 *   3. Optionally (release 8) the project's limiter (`lib/rateLimit.ts`, in memory, one server instance, a brake and
 *      not a guarantee), counted per signed-in admin: its key is `<network address>:correos-<route>:<admin id>`, so
 *      two admins behind one address each have their own allowance, and a visitor or a non-admin, refused in step
 *      2, never reaches it and uses up nobody's allowance. A refusal is 429 with `Retry-After` (sent by the
 *      limiter). A route that asks for no limit behaves exactly as before.
 *   4. Only then the handler runs, with the service-role client and the admin's id.
 *
 * A failure the handler did not expect answers 500 with a plain message; the raw error goes to the server log
 * only (its message, never contact data).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '../api-auth';
import { rateLimit } from '../rateLimit';
import { GENERIC_FAILURE } from '../correos/messages';
import { identify } from './host';

export interface CorreosAdminContext {
  adminId: string;
  /** The signed-in admin's own address (release 3's test send goes there and nowhere else). */
  adminEmail: string;
  db: SupabaseClient;
}

export type CorreosMethodHandler = (req: NextApiRequest, res: NextApiResponse, context: CorreosAdminContext) => Promise<unknown>;

export interface CorreosAdminRouteOptions {
  /** Requests per window for each signed-in admin (see step 3 above). */
  limit?: { limit: number; windowMs: number };
}

/**
 * The live preview's limit (release 8): the editor asks about once a second while someone types, so 120 a minute
 * per admin leaves double that for honest typing and still stops a loop or a script.
 */
export const LIVE_PREVIEW_LIMIT = Object.freeze({ limit: 120, windowMs: 60 * 1000 });

export function correosAdminRoute(
  name: string,
  handlers: Partial<Record<'GET' | 'POST' | 'PATCH', CorreosMethodHandler>>,
  options: CorreosAdminRouteOptions = {}
) {
  const allowed = Object.keys(handlers);
  const limit = options.limit ?? null;
  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    const method = (req.method ?? '').toUpperCase();
    // Each handler is read by its fixed name, never through a computed key: the repo-wide ledger inventory
    // (__tests__/lib/services/ledger-hours-reader-inventory.test.ts) refuses a callable chosen dynamically
    // and then handed the service-role client.
    const run =
      method === 'GET' ? handlers.GET
        : method === 'POST' ? handlers.POST
          : method === 'PATCH' ? handlers.PATCH
            : undefined;
    if (!run) {
      res.setHeader('Allow', allowed.join(', '));
      return res.status(405).json({ error: 'Método no permitido' });
    }

    let identity;
    try {
      identity = await identify(req, res);
    } catch {
      identity = { kind: 'refused' as const, reason: 'not_admin' as const };
    }
    if (identity.kind !== 'admin') {
      return identity.reason === 'not_signed_in'
        ? res.status(401).json({ error: 'Debes iniciar sesión' })
        : res.status(403).json({ error: 'Solo administradores' });
    }

    res.setHeader('Cache-Control', 'no-store');
    if (limit && !(await rateLimit(limit, `correos-${name}:${identity.adminId}`)(req, res))) return; // 429 already sent
    try {
      const db = createServiceRoleClient();
      await run(req, res, { adminId: identity.adminId, adminEmail: identity.email, db });
    } catch (error) {
      console.error(`[correos/${name}] failed:`, error instanceof Error ? error.message : 'unknown error');
      if (!res.headersSent) res.status(500).json({ error: GENERIC_FAILURE });
    }
  };
}

/** Sends a refusal or failure `{ error }` with its status. */
export function sendFailure(res: NextApiResponse, failure: { status: number; message: string }) {
  return res.status(failure.status).json({ error: failure.message });
}
