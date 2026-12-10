/**
 * «Diseño 2027», the ground (release 1): one database act called with the CALLER's session (the functions
 * read `auth.uid()` and check the caller again themselves), and its refusal mapped by `errors.ts`.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BAD_REQUEST_SENTENCE, GENERAL_SENTENCE, sendGroundError } from './errors';

export type GroundAct =
  | 'diseno_prepare_year'
  | 'diseno_confirm_stage'
  | 'diseno_course_open'
  | 'diseno_course_set_disposition'
  | 'diseno_assign'
  | 'diseno_confirm_year';

export async function runGroundAct(
  res: NextApiResponse,
  session: SupabaseClient,
  act: GroundAct,
  args: Record<string, unknown>
): Promise<void> {
  try {
    const { data, error } = await session.rpc(act, args);
    if (error) {
      sendGroundError(res, error);
      return;
    }
    res.status(200).json({ ok: true, id: typeof data === 'string' ? data : null });
  } catch {
    res.status(500).json({ error: GENERAL_SENTENCE });
  }
}

export function sendBadRequest(res: NextApiResponse): void {
  res.status(400).json({ error: BAD_REQUEST_SENTENCE });
}
