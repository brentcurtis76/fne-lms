/**
 * «Diseño 2027», collaborators and comments (release 3, PRD 8.7): the acts. One database act called with the
 * CALLER's session (the functions read `auth.uid()` and check the caller again themselves), over a CLOSED union of
 * acts with ONE literal database call each, as `lib/diseno/ground/act.ts` and `lib/diseno/contrapartes/act.ts` do.
 * A refusal is mapped by `errors.ts`; a success answers what the database returned, typed by `shapes.ts`. The
 * routes compute nothing: who may add, remove, leave, write, edit, delete or resolve is the database's answer.
 *
 * No notice is sent from here: the add, remove and write acts write their event 4 and 5 rows into the ledger
 * inside their own transaction, and the hourly job (`pages/api/cron/diseno-daily.ts`) sends them.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COLABORACION_GENERAL_SENTENCE, sendColaboracionError } from './errors';

export type ColaboracionAct =
  | 'diseno_collaborators_add'
  | 'diseno_collaborator_remove'
  | 'diseno_comment_write'
  | 'diseno_comment_edit'
  | 'diseno_comment_delete'
  | 'diseno_comment_resolve';

/** One literal database call per act, so every call names its database function where it is made. */
function callColaboracionAct(session: SupabaseClient, act: ColaboracionAct, args: Record<string, unknown>) {
  switch (act) {
    case 'diseno_collaborators_add':
      return session.rpc('diseno_collaborators_add', args);
    case 'diseno_collaborator_remove':
      return session.rpc('diseno_collaborator_remove', args);
    case 'diseno_comment_write':
      return session.rpc('diseno_comment_write', args);
    case 'diseno_comment_edit':
      return session.rpc('diseno_comment_edit', args);
    case 'diseno_comment_delete':
      return session.rpc('diseno_comment_delete', args);
    case 'diseno_comment_resolve':
      return session.rpc('diseno_comment_resolve', args);
    default:
      throw new Error('unknown colaboracion act');
  }
}

/**
 * Runs one act and sends its answer: 200 with the shaped answer; a refusal as `mapColaboracionError` maps it; 500
 * with the general sentence for a throw or an answer that is not of the function's form (the act may have been
 * saved then; the screen reads again).
 */
export async function runColaboracionAct<T>(
  res: NextApiResponse,
  session: SupabaseClient,
  act: ColaboracionAct,
  args: Record<string, unknown>,
  shape: (raw: unknown) => T | null
): Promise<void> {
  let answer: T | null;
  try {
    const { data, error } = await callColaboracionAct(session, act, args);
    if (error) {
      sendColaboracionError(res, error);
      return;
    }
    answer = shape(data);
  } catch {
    res.status(500).json({ error: COLABORACION_GENERAL_SENTENCE });
    return;
  }
  if (answer === null) {
    res.status(500).json({ error: COLABORACION_GENERAL_SENTENCE });
    return;
  }
  res.status(200).json(answer);
}
