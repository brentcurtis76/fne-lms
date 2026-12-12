/**
 * «Diseño 2027», the ground (release 1): one database act called with the CALLER's session (the functions
 * read `auth.uid()` and check the caller again themselves), and its refusal mapped by `errors.ts`.
 *
 * Release 2: an act whose route asks for it (`sendNotices`: assign and confirm, whose database acts may write
 * notices of events 1 and 2) runs the notice dispatcher once after a SUCCESSFUL act, best effort, as the switch
 * route does (`pages/api/diseno/legados/[schoolId].ts`: at most 25 rows, 20 seconds, the route's
 * `maxDuration: 60`). The answer is sent when it has finished, or at the latest after
 * `GROUND_DISPATCH_DEADLINE_MS`, and is exactly the answer of release 1: a failure or an overrun of the sending
 * is only logged, and what it does not finish is taken by the hourly job.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/api-auth';
import { dispatchDisenoNotices, newDispatchOwner } from '@/lib/diseno/notices/dispatch';
import { BAD_REQUEST_SENTENCE, GENERAL_SENTENCE, sendGroundError } from './errors';

export const GROUND_DISPATCH_LIMIT = 25;
export const GROUND_DISPATCH_BUDGET_MS = 20_000;
/**
 * The longest the answer waits for the sending. The budget above only stops the dispatcher from STARTING another
 * row; a claim, a delivery or a release that never settles would otherwise hold the answer until the host cuts
 * the function at `maxDuration: 60`, after the act was saved. 25 seconds leaves the budget plus 5 seconds for the
 * row in hand. When the deadline wins the saved answer goes out as it is; the unfinished row is taken up again
 * by the ledger's lease and the hourly job. A route that passes `deadline` shortens this wait further.
 */
export const GROUND_DISPATCH_DEADLINE_MS = 25_000;

/**
 * The whole request's allowance, from the route's very first line (before its guard): the host cuts the function
 * at `maxDuration: 60`, and 5 seconds are kept for answering. The wait for the sending never reaches past it.
 */
export const GROUND_REQUEST_DEADLINE_MS = 55_000;

/** The absolute time (epoch ms) by which a sending route must answer; read at the route's very start. */
export function groundRequestDeadline(): number {
  return Date.now() + GROUND_REQUEST_DEADLINE_MS;
}

export interface GroundActOptions {
  /** After a successful act, send what the ledger has waiting (best effort, bounded) before answering. */
  sendNotices?: boolean;
  /**
   * With `sendNotices`: the absolute time (epoch ms, `groundRequestDeadline()`) by which the answer must leave.
   * The wait is then at most what remains of it (and never more than `GROUND_DISPATCH_DEADLINE_MS`); when nothing
   * remains the sending is not started. Without it the wait is `GROUND_DISPATCH_DEADLINE_MS`, as before.
   */
  deadline?: number;
}

/**
 * How long the answer may wait for the sending: `GROUND_DISPATCH_DEADLINE_MS`, capped by what remains of the
 * request's deadline when one is given; 0 when none remains.
 */
function sendingAllowance(deadline: number | undefined): number {
  if (deadline === undefined) return GROUND_DISPATCH_DEADLINE_MS;
  const remaining = Number.isFinite(deadline) ? deadline - Date.now() : 0;
  return Math.max(0, Math.min(GROUND_DISPATCH_DEADLINE_MS, remaining));
}

function logDispatchFailure(): void {
  console.error('[diseno-ground] step failed', { step: 'dispatch' });
}

/**
 * One dispatcher run, waited for at most `allowanceMs` (> 0); never throws, logs a step name only.
 * The abandoned sending is not cancelled (its database and email calls run on and are recovered by the ledger);
 * its late failure is caught and not logged again, so it never becomes an unhandled rejection.
 */
async function sendWaitingNotices(allowanceMs: number): Promise<void> {
  let abandoned = false;
  const sending = (async () => {
    try {
      await dispatchDisenoNotices(createServiceRoleClient(), {
        owner: newDispatchOwner('ground'),
        limit: GROUND_DISPATCH_LIMIT,
        budgetMs: GROUND_DISPATCH_BUDGET_MS,
      });
    } catch {
      if (!abandoned) logDispatchFailure();
    }
    return 'ended' as const;
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'deadline'>((resolve) => {
    timer = setTimeout(() => resolve('deadline'), allowanceMs);
  });
  try {
    if ((await Promise.race([sending, deadline])) === 'deadline') {
      abandoned = true;
      logDispatchFailure();
    }
  } finally {
    clearTimeout(timer);
  }
}

export type GroundAct =
  | 'diseno_prepare_year'
  | 'diseno_confirm_stage'
  | 'diseno_course_open'
  | 'diseno_course_set_disposition'
  | 'diseno_assign'
  | 'diseno_confirm_year';

/** One literal database call per act, so every call names its database function where it is made. */
function callGroundAct(session: SupabaseClient, act: GroundAct, args: Record<string, unknown>) {
  switch (act) {
    case 'diseno_prepare_year':
      return session.rpc('diseno_prepare_year', args);
    case 'diseno_confirm_stage':
      return session.rpc('diseno_confirm_stage', args);
    case 'diseno_course_open':
      return session.rpc('diseno_course_open', args);
    case 'diseno_course_set_disposition':
      return session.rpc('diseno_course_set_disposition', args);
    case 'diseno_assign':
      return session.rpc('diseno_assign', args);
    case 'diseno_confirm_year':
      return session.rpc('diseno_confirm_year', args);
    default:
      throw new Error('unknown ground act');
  }
}

export async function runGroundAct(
  res: NextApiResponse,
  session: SupabaseClient,
  act: GroundAct,
  args: Record<string, unknown>,
  options: GroundActOptions = {}
): Promise<void> {
  let answer: { ok: true; id: string | null };
  try {
    const { data, error } = await callGroundAct(session, act, args);
    if (error) {
      sendGroundError(res, error);
      return;
    }
    answer = { ok: true, id: typeof data === 'string' ? data : null };
  } catch {
    res.status(500).json({ error: GENERAL_SENTENCE });
    return;
  }
  if (options.sendNotices) {
    const allowance = sendingAllowance(options.deadline);
    // No time left: the sending is not started at all. Started and not waited for, it would run on after the
    // answer, where the host may freeze or cut it in the middle of a row (an email sealed and never sent becomes
    // 'unknown' for good); not started, every row stays pending and the hourly job sends it whole.
    if (allowance > 0) await sendWaitingNotices(allowance);
    else logDispatchFailure();
  }
  res.status(200).json(answer);
}

export function sendBadRequest(res: NextApiResponse): void {
  res.status(400).json({ error: BAD_REQUEST_SENTENCE });
}
