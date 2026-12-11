/**
 * «Diseño 2027», contrapartes (release 3): the acts. One database act called with the CALLER's session (the
 * functions read `auth.uid()` and check the caller again themselves), over a CLOSED union of acts with ONE
 * literal database call each, as `lib/diseno/ground/act.ts` does. A refusal is mapped by `errors.ts`; a success
 * answers what the database returned, typed by `shapes.ts`. The routes compute nothing: no resolution, no state.
 *
 * No notice is sent from here: the assign act writes its event 21 rows into the ledger inside its own
 * transaction, and the hourly job (`pages/api/cron/diseno-daily.ts`) sends them.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseDisenoId } from '../reader';
import { CONTRAPARTE_GENERAL_SENTENCE, sendContraparteError } from './errors';

export type ContraparteAct = 'diseno_contraparte_assign' | 'diseno_contraparte_choose' | 'diseno_contraparte_waiting';

/** One literal database call per act, so every call names its database function where it is made. */
function callContraparteAct(session: SupabaseClient, act: ContraparteAct, args: Record<string, unknown>) {
  switch (act) {
    case 'diseno_contraparte_assign':
      return session.rpc('diseno_contraparte_assign', args);
    case 'diseno_contraparte_choose':
      return session.rpc('diseno_contraparte_choose', args);
    case 'diseno_contraparte_waiting':
      return session.rpc('diseno_contraparte_waiting', args);
    default:
      throw new Error('unknown contraparte act');
  }
}

/**
 * Runs one act and sends its answer: 200 with the shaped answer; a refusal as `mapContraparteError` maps it; 500
 * with the general sentence for a throw or an answer that is not of the function's form (the act may have been
 * saved then; the screen reads again).
 */
export async function runContraparteAct<T>(
  res: NextApiResponse,
  session: SupabaseClient,
  act: ContraparteAct,
  args: Record<string, unknown>,
  shape: (raw: unknown) => T | null
): Promise<void> {
  let answer: T | null;
  try {
    const { data, error } = await callContraparteAct(session, act, args);
    if (error) {
      sendContraparteError(res, error);
      return;
    }
    answer = shape(data);
  } catch {
    res.status(500).json({ error: CONTRAPARTE_GENERAL_SENTENCE });
    return;
  }
  if (answer === null) {
    res.status(500).json({ error: CONTRAPARTE_GENERAL_SENTENCE });
    return;
  }
  res.status(200).json(answer);
}

export type WaitingResult = { kind: 'ok'; written: number } | { kind: 'not_found' } | { kind: 'error' };

/**
 * For the promesa save's route: tell the equipo directivo that the person a cargo of a diseño has no contraparte
 * (`diseno_contraparte_waiting`, event 21 `sincontraparte:<diseño>`, once per diseño and person). Call it with the
 * PERSON's own session. The database writes only when nobody resolves and nobody can be chosen, and only for the
 * person a cargo now; it answers how many rows it wrote (0 when there was nothing to tell or it was told before).
 *
 * `not_found`: a malformed id, or the database's `not_found` (signed out, no such diseño, a school that is off, a
 * caller who is not the person a cargo). `error`: any other failure. Never throws; the caller decides whether a
 * failure here matters (for a save it should not: the draft is kept either way).
 */
export async function tellDirectivoWaiting(client: SupabaseClient, disenoId: string): Promise<WaitingResult> {
  const id = parseDisenoId(disenoId);
  if (!id) return { kind: 'not_found' };
  try {
    const { data, error } = await callContraparteAct(client, 'diseno_contraparte_waiting', { p_diseno_id: id });
    if (error) {
      return (error as { code?: unknown }).code === 'P0002' ? { kind: 'not_found' } : { kind: 'error' };
    }
    return typeof data === 'number' && Number.isSafeInteger(data) && data >= 0
      ? { kind: 'ok', written: data }
      : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
