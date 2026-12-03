/**
 * THE ONE PART OF THE BROWSER TESTS THAT DEPENDS ON YOUR APP: how the seed makes the invented admin a Correos admin.
 *
 * The kit asks `public.correos_is_admin(uid)`, whose body your app writes (INSTALL.md, the database step). This
 * sample follows INSTALL.md's worked example: a table `public.correos_admins (user_id uuid primary key)`, read by
 * `correos_is_admin`. If your app decides admins another way (a role table, a column on your profiles), change
 * `makeCorreosAdmin` to write that, for the given user id, through the service-role client. The seed then ASKS
 * `correos_is_admin` for both invented users and stops with a plain message unless the admin is one and the other
 * user is not, so a wrong adapter cannot pass silently.
 *
 * It only ever runs against the local stack (the client comes from `localDb()`, behind the local-only guard).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export async function makeCorreosAdmin(db: SupabaseClient, userId: string): Promise<void> {
  const { error } = await db.from('correos_admins').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (error) {
    throw new Error(
      `[correos-e2e] could not make the invented admin a Correos admin through public.correos_admins (${error.message}). If your app decides admins another way, change tests/correos-e2e/host-admin.ts.`
    );
  }
}
