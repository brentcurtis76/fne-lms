import type { SupabaseClient } from '@supabase/supabase-js';

export type ReturnProps = { returnToPanel: true };

/** Only after an empty or denied page read. Never return record data or change an API response. */
export async function returnOrNotFound(client: SupabaseClient, id: string | null) {
  try {
    const { data, error } = await client.rpc('diseno_return_to_panel', { p_id: id });
    if (!error && data === true) return { props: { returnToPanel: true } } as const;
  } catch {
    // Unknown, off, unrelated and failed lookups share the same response.
  }
  return { notFound: true } as const;
}
