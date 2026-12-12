import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient } from '../../../lib/api-auth';
import { authorizeCronRequest, isAllowedCronMethod } from '../../../lib/zoom/cron-auth';
import { dispatchDisenoNotices, newDispatchOwner } from '../../../lib/diseno/notices/dispatch';
import { runDiscardStep } from '../../../lib/diseno/informes/cleaner';

/**
 * Diseño 2027's hourly job (`vercel.json`, `0 * * * *`). GET or POST only (else 405); the shared cron verifier
 * (`CRON_SECRET` bearer or `x-cron-key`, else 401 with nothing read or written).
 *
 * Every step commits on its own and is safe to repeat at any moment; no date marker decides whether to work:
 *   (a) `diseno_sweep(200)` again and again until it returns 0 or the time budget is spent (release 1's body
 *       returns 0; later releases give it work);
 *   (b) the notice dispatcher, for the event types this code can word, until nothing is due or the budget is spent
 *       (it leaves the last DISCARD_RESERVE_MS of the budget to the next step);
 *   (c) from release 2, the discard step (lib/diseno/informes/cleaner.ts): the files of uploads the database hands
 *       over through `diseno_uploads_to_discard`, and pieces of uploads older than 24 hours, both bounded;
 *   (d) one `diseno_job_log('hourly', …)` row with the counts and the outcome.
 * A run that fails is continued by the next hourly run; there is no retry loop. The answer and the log line carry
 * counts only.
 */
export const config = { maxDuration: 60 };

const SWEEP_UNITS = 200;
const BUDGET_MS = 50_000;
const DISPATCH_LIMIT = 1000;
const DISCARD_RESERVE_MS = 8_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!isAllowedCronMethod(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  if (!authorizeCronRequest(req).ok) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  const startedAt = new Date();
  const deadline = startedAt.getTime() + BUDGET_MS;
  const counts = {
    swept: 0,
    sweepCalls: 0,
    claimed: 0,
    processed: 0,
    bellsCreated: 0,
    emailsSent: 0,
    discardClaimed: 0,
    discarded: 0,
    piecesRemoved: 0,
    errors: 0,
  };
  let outcome: 'ok' | 'partial' | 'failed' = 'ok';

  let client;
  try {
    client = createServiceRoleClient();
  } catch {
    console.error('[diseno-daily] run failed');
    return res.status(500).json({ error: 'Error interno del servidor' });
  }

  // (a) The catch-up step.
  try {
    for (;;) {
      if (Date.now() >= deadline) {
        outcome = 'partial';
        break;
      }
      const { data, error } = await client.rpc('diseno_sweep', { p_limit: SWEEP_UNITS });
      if (error) throw error;
      counts.sweepCalls += 1;
      const units = typeof data === 'number' && Number.isFinite(data) ? data : 0;
      counts.swept += units;
      if (units <= 0) break;
    }
  } catch {
    counts.errors += 1;
    outcome = 'failed';
  }

  // (b) The notices.
  const remaining = deadline - DISCARD_RESERVE_MS - Date.now();
  if (remaining > 0) {
    const summary = await dispatchDisenoNotices(client, {
      owner: newDispatchOwner('hourly'),
      limit: DISPATCH_LIMIT,
      budgetMs: remaining,
    });
    counts.claimed = summary.claimed;
    counts.processed = summary.processed;
    counts.bellsCreated = summary.bellsCreated;
    counts.emailsSent = summary.emailsSent;
    counts.errors += summary.errors;
    if (summary.claimed > summary.processed && outcome === 'ok') outcome = 'partial';
    if (summary.errors > 0 && outcome === 'ok') outcome = 'partial';
  } else if (outcome === 'ok') {
    outcome = 'partial';
  }

  // (c) The discard step.
  if (Date.now() < deadline) {
    const discard = await runDiscardStep(client, { deadline });
    counts.discardClaimed = discard.discardClaimed;
    counts.discarded = discard.discarded;
    counts.piecesRemoved = discard.piecesRemoved;
    counts.errors += discard.errors;
    if ((discard.errors > 0 || !discard.complete) && outcome === 'ok') outcome = 'partial';
  } else if (outcome === 'ok') {
    outcome = 'partial';
  }

  // (d) The log.
  try {
    const { error } = await client.rpc('diseno_job_log', {
      p_job: 'hourly',
      p_started_at: startedAt.toISOString(),
      p_counts: counts,
      p_outcome: outcome,
    });
    if (error) counts.errors += 1;
  } catch {
    counts.errors += 1;
  }

  if (outcome !== 'ok' || counts.claimed > 0 || counts.swept > 0 || counts.discardClaimed > 0 || counts.piecesRemoved > 0) {
    console.info('[diseno-daily] run', JSON.stringify({ outcome, ...counts }));
  }
  return res.status(200).json({ ok: outcome !== 'failed', outcome, ...counts });
}
