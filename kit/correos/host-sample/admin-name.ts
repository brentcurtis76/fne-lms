/**
 * The name of an admin for the campaign report (who picked an A/B winner by hand): a name or null, never an
 * address. The sample reads the Supabase user's own metadata (`full_name`, else `name`) with the service-role
 * client; your app may read its own profile table instead. Null when the user is missing, has no name, the name
 * looks like an address, or the lookup fails. Never throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export async function adminDisplayName(db: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error || !data?.user) return null;
    const metadata = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    const raw = typeof metadata.full_name === 'string' ? metadata.full_name : typeof metadata.name === 'string' ? metadata.name : '';
    const name = raw.replace(/\s+/g, ' ').trim();
    if (!name || name.includes('@')) return null;
    return name;
  } catch {
    return null;
  }
}
