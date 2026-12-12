/**
 * «Diseño 2027», release 3: the notices of an act sent AT ONCE (PRD 10, S7: the people told get the notice and the
 * email when the act is done, not at the next hourly run).
 *
 * The writing routes of release 3 (promesas, contrapartes, collaborators, comments) call `sendDisenoNoticesNow`
 * once, after their SUCCESSFUL database act and before their answer. It does exactly what release 1's ground acts do
 * after a successful act (`lib/diseno/ground/act.ts`, `runGroundAct` with `sendNotices`): one dispatcher run with the
 * service client made there, at most `GROUND_DISPATCH_LIMIT` rows within `GROUND_DISPATCH_BUDGET_MS`, waited for at
 * most `GROUND_DISPATCH_DEADLINE_MS` and never past the request's own deadline (`groundRequestDeadline()`, read at
 * the route's first line). Best effort: it never throws, it logs a step name only, and what it does not finish is
 * taken by the ledger's lease and the hourly job. When no time remains it does not start at all (a sending started
 * and not waited for could be cut by the host in the middle of a row).
 *
 * Some routes hand their act to a module that sends the answer itself (`runContraparteAct`, `runColaboracionAct`).
 * `holdDisenoAnswer` lets such a route keep that answer until the sending is over, and send it then exactly as it
 * was written: the route passes `held.res` to the act, calls `sendDisenoNoticesNow` only when `held.succeeded()`,
 * then `held.send()`.
 *
 * Server only.
 */
import type { NextApiResponse } from 'next';
import { createServiceRoleClient } from '@/lib/api-auth';
import { GROUND_DISPATCH_BUDGET_MS, GROUND_DISPATCH_DEADLINE_MS, GROUND_DISPATCH_LIMIT } from '@/lib/diseno/ground/act';
import { dispatchDisenoNotices, newDispatchOwner } from './dispatch';

function logFailure(step: string): void {
  console.error('[diseno-notices-now] step failed', { step });
}

/** How long the answer may wait: the ground's deadline, capped by what remains of the request's; 0 when none. */
function allowance(deadline: number): number {
  const remaining = Number.isFinite(deadline) ? deadline - Date.now() : 0;
  return Math.max(0, Math.min(GROUND_DISPATCH_DEADLINE_MS, remaining));
}

/**
 * Sends what the ledger has waiting, once, best effort, before the route answers. `deadline` is the absolute time
 * (epoch ms) by which the answer must leave (`groundRequestDeadline()` at the route's first line). Never throws.
 */
export async function sendDisenoNoticesNow(deadline: number): Promise<void> {
  const allowanceMs = allowance(deadline);
  if (allowanceMs <= 0) {
    logFailure('no_time');
    return;
  }
  let abandoned = false;
  const sending = (async () => {
    try {
      await dispatchDisenoNotices(createServiceRoleClient(), {
        owner: newDispatchOwner('act'),
        limit: GROUND_DISPATCH_LIMIT,
        budgetMs: GROUND_DISPATCH_BUDGET_MS,
      });
    } catch {
      if (!abandoned) logFailure('dispatch');
    }
    return 'ended' as const;
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'deadline'>((resolve) => {
    timer = setTimeout(() => resolve('deadline'), allowanceMs);
  });
  try {
    if ((await Promise.race([sending, late])) === 'deadline') {
      abandoned = true;
      logFailure('deadline');
    }
  } catch {
    logFailure('dispatch');
  } finally {
    clearTimeout(timer);
  }
}

export interface HeldDisenoAnswer {
  /** Give this to the act in place of the route's own response: its `status(...).json(...)` is kept, not sent. */
  res: NextApiResponse;
  /** True when the act wrote a success answer (2xx); false for a refusal, an error or no answer at all. */
  succeeded(): boolean;
  /** Sends the kept answer exactly as the act wrote it (once); nothing when the act wrote none. */
  send(): void;
}

/**
 * What of the response the act modules (`runContraparteAct`, `runColaboracionAct` and the error senders they call)
 * may use: `status` and `json` are kept; the header calls pass straight to the route's response. An act that needs
 * another member of the response must add it here: the held response carries nothing else, so calling a member it
 * lacks throws (a TypeError) instead of doing nothing.
 */
type HeldSurface = Pick<NextApiResponse, 'status' | 'json' | 'setHeader' | 'getHeader' | 'hasHeader' | 'removeHeader'>;

/**
 * Keeps the answer an act module writes, so that the route can send the notices of a successful act before the
 * answer leaves. `status` and `json` are kept; the header calls pass straight to the route's response.
 */
export function holdDisenoAnswer(res: NextApiResponse): HeldDisenoAnswer {
  let statusCode = 200;
  let kept: { status: number; body: unknown } | null = null;
  let sent = false;
  const surface: HeldSurface = {
    status: (code: number) => {
      statusCode = code;
      return held;
    },
    json: (body: unknown) => {
      kept = { status: statusCode, body };
    },
    setHeader: (name: string, value: number | string | readonly string[]) => {
      res.setHeader(name, value);
      return held;
    },
    getHeader: (name: string) => res.getHeader(name),
    hasHeader: (name: string) => res.hasHeader(name),
    removeHeader: (name: string) => {
      res.removeHeader(name);
    },
  };
  // The act modules take a whole NextApiResponse; the surface above is all of it they use (see HeldSurface).
  const held = surface as unknown as NextApiResponse;
  return {
    res: held,
    succeeded: () => kept !== null && kept.status >= 200 && kept.status < 300,
    send: () => {
      if (sent || kept === null) return;
      sent = true;
      res.status(kept.status).json(kept.body);
    },
  };
}
