/**
 * The one shape of every Correos admin route. Server only.
 *
 *   1. A method the route does not accept: 405, nothing else done.
 *   2. "Is admin" (`identify` in host.ts: the verified signed-in user for whom `public.correos_is_admin(uid)`
 *      answers true): a visitor gets 401, anyone else 403, and a failed lookup refuses. Nothing has been read or
 *      written, and the answer holds no contact data.
 *   3. Only then the handler runs, with the service-role client and the admin's id and address.
 *
 * A failure the handler did not expect answers 500 with a plain message; the raw error goes to the server log
 * only (its message, never contact data).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { GENERIC_FAILURE } from '../correos/messages';
import { createServiceRoleClient } from './db';
import { identify } from './host';

export interface CorreosAdminContext {
  adminId: string;
  /** The signed-in admin's own address (the test send goes there and nowhere else). */
  adminEmail: string;
  db: SupabaseClient;
}

export type CorreosMethodHandler = (req: NextApiRequest, res: NextApiResponse, context: CorreosAdminContext) => Promise<unknown>;

export function correosAdminRoute(name: string, handlers: Partial<Record<'GET' | 'POST' | 'PATCH', CorreosMethodHandler>>) {
  const allowed = Object.keys(handlers);
  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    const method = (req.method ?? '').toUpperCase();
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
