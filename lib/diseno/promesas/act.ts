/**
 * «Diseño 2027», promesas (releases 3 and 4): the writes. One database function called with the CALLER's session (the
 * functions read `auth.uid()`, lock the diseño and the promesa, and check the caller again themselves), over a
 * CLOSED union with ONE literal database call each, as `lib/diseno/ground/act.ts` and
 * `lib/diseno/contrapartes/act.ts` do. A refusal is mapped by `errors.ts` and sent; a success is returned to the
 * route, NOT sent, so that the route keeps one place between the successful call and its answer (the notices of
 * a later part go there). The routes compute nothing: no state, no right to act.
 *
 * No notice is sent from here: the acts write their ledger rows inside their own database transaction, and the
 * hourly job (`pages/api/cron/diseno-daily.ts`) sends them.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PromesaState } from '../shared';
import { tellDirectivoWaiting, type WaitingResult } from '../contrapartes/act';
import { PROMESA_GENERAL_SENTENCE, sendPromesaError } from './errors';
import type { ActRequest, PromesaFields } from './requests';
import { shapeActAnswer, shapeSaveAnswer, type PromesaActAnswer, type PromesaSaveAnswer } from './shapes';

export type PromesaWrite = 'diseno_promesa_save' | 'diseno_promesa_act';

/** One literal database call per write, so every call names its database function where it is made. */
function callPromesaWrite(session: SupabaseClient, write: PromesaWrite, args: Record<string, unknown>) {
  switch (write) {
    case 'diseno_promesa_save':
      return session.rpc('diseno_promesa_save', args);
    case 'diseno_promesa_act':
      return session.rpc('diseno_promesa_act', args);
    default:
      throw new Error('unknown promesa write');
  }
}

async function runWrite<T>(
  res: NextApiResponse,
  session: SupabaseClient,
  write: PromesaWrite,
  args: Record<string, unknown>,
  shape: (raw: unknown) => T | null,
  /** The act, so that a refusal gets the act's own sentence where it has one. */
  act?: string
): Promise<T | null> {
  let answer: T | null;
  try {
    const { data, error } = await callPromesaWrite(session, write, args);
    if (error) {
      sendPromesaError(res, error, act);
      return null;
    }
    answer = shape(data);
  } catch {
    res.status(500).json({ error: PROMESA_GENERAL_SENTENCE });
    return null;
  }
  if (answer === null) {
    // Saved, perhaps, but not of the function's form: the screen reads again.
    res.status(500).json({ error: PROMESA_GENERAL_SENTENCE });
  }
  return answer;
}

export interface SaveArgs {
  disenoId: string;
  /** null: a creation (a new draft). */
  promesaId: string | null;
  /** The state the screen read (null on a creation). */
  expectedState: PromesaState | null;
  /** The revision the screen read: REQUIRED on an existing promesa, never sent on a creation. */
  expectedRevision: number | null;
  fields: PromesaFields;
}

/**
 * `diseno_promesa_save(p_diseno_id, p_promesa_id, p_expected_state, p_fields)`. On a creation `p_fields` carries no
 * `expected_revision`; on a save it carries the one the screen read. The answer is the promesa id with its revision
 * by the database's own rule (a creation leaves it at 1; a save raises it by exactly 1 under the row lock). Returns
 * null when the refusal (or a 500) has been sent.
 */
export async function runPromesaSave(
  res: NextApiResponse,
  session: SupabaseClient,
  args: SaveArgs
): Promise<PromesaSaveAnswer | null> {
  const creation = args.promesaId === null;
  const fields: Record<string, unknown> = { ...args.fields };
  delete fields.expected_revision;
  if (!creation) fields.expected_revision = args.expectedRevision;
  const revision = creation ? 1 : (args.expectedRevision ?? -1) + 1;
  return runWrite(
    res,
    session,
    'diseno_promesa_save',
    {
      p_diseno_id: args.disenoId,
      p_promesa_id: args.promesaId,
      p_expected_state: creation ? null : args.expectedState,
      p_fields: fields,
    },
    (raw) => shapeSaveAnswer(raw, revision)
  );
}

/**
 * `diseno_promesa_act(p_promesa_id, p_act, p_expected_state, p_expected_round, p_expected_terms_id, p_payload)`:
 * sends the act as the screen asked it and returns what the database answered (new state, round, terms, revision,
 * and the new promesa's id after «Hacer una nueva promesa»). Release 4's acts go through the same call with their
 * own payload keys. Returns null when the refusal (or a 500) has been sent.
 */
export async function runPromesaAct(
  res: NextApiResponse,
  session: SupabaseClient,
  promesaId: string,
  request: ActRequest
): Promise<PromesaActAnswer | null> {
  return runWrite(
    res,
    session,
    'diseno_promesa_act',
    {
      p_promesa_id: promesaId,
      p_act: request.act,
      p_expected_state: request.expectedState,
      p_expected_round: request.expectedRound,
      p_expected_terms_id: request.expectedTermsId,
      p_payload: { ...request.payload },
    },
    shapeActAnswer,
    request.act
  );
}

/**
 * After a successful creation or save by the person a cargo of a diseño with NO contraparte (PRD 3.2 point 3, S13):
 * tell the equipo directivo, once, through the contrapartes server's `tellDirectivoWaiting` with the person's own
 * session (the database writes event 21 once per diseño and person). Its failure never fails the save: it is only
 * logged, as the ground's dispatch logs.
 */
export async function tellWaitingAfterSave(session: SupabaseClient, disenoId: string): Promise<WaitingResult> {
  let result: WaitingResult;
  try {
    result = await tellDirectivoWaiting(session, disenoId);
  } catch {
    result = { kind: 'error' };
  }
  if (result.kind !== 'ok') {
    console.error('[diseno-promesas] step failed', { step: 'waiting', kind: result.kind });
  }
  return result;
}
