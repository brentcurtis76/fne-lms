/**
 * Who is signed in, and whether that person is a Correos admin. Server only. Used by `host.ts` (`identify`, for the
 * admin API routes) and `page-guard.ts` (the admin screens).
 *
 *   - The signed-in user: the Supabase session cookie read with `@supabase/auth-helpers-nextjs`
 *     (`createPagesServerClient`), then `auth.getUser()`, which asks the auth server: the cookie's own copy of
 *     the user is never trusted. No session, a refused token or any failure: nobody is signed in.
 *   - The admin rule: the database function `public.correos_is_admin(uid)` (the kit's migration 0001; your app
 *     replaces its body with its own rule, see the kit's database README), asked with the service-role client.
 *     Only the answer `true` makes an admin: `false`, null, an error or a throw all refuse.
 *
 * Settings: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the session client), and the service
 * role settings of `db.ts`.
 */
import type { GetServerSidePropsContext, NextApiRequest, NextApiResponse } from 'next';
import type { User } from '@supabase/supabase-js';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import { createServiceRoleClient } from './db';

type RequestContext = GetServerSidePropsContext | { req: NextApiRequest; res: NextApiResponse };

/** The verified signed-in user, or null. Never throws. */
export async function signedInUser(context: RequestContext): Promise<User | null> {
  try {
    const supabase = createPagesServerClient(context);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return user;
  } catch {
    return null;
  }
}

/** True only when `public.correos_is_admin(uid)` answers true. Any failure refuses. Never throws. */
export async function isCorreosAdmin(userId: string): Promise<boolean> {
  if (typeof userId !== 'string' || userId.length === 0) return false;
  try {
    const { data, error } = await createServiceRoleClient().rpc('correos_is_admin', { uid: userId });
    return !error && data === true;
  } catch {
    return false;
  }
}
