/**
 * The sending engine: one bounded run, called by the host's per-minute timer.
 *
 *   1. The host's sender is not ready (no key, no valid sender): nothing at all is done, nothing is claimed.
 *   2. Every scheduled campaign that is due is started (`email_campaign_start`; one that came due with nobody to
 *      mail is cancelled by that function). One campaign failing does not stop the others.
 *   3. Then, group by group (`email_campaign_claim`, at most 100 rows, stale after 5 minutes):
 *        - the host's outbound rule is asked; on a fresh group (first try) the rows it refuses are noted `policy`
 *          BEFORE the call and are not sent; a retried group with any refusal is not sent at all (release 5, below);
 *        - every other person's message is drawn (the same renderer as the preview) and the group is sent ONCE,
 *          under the group's key;
 *        - accepted with exactly one id per message: noted `accepted` with each row's id; any other accepted answer
 *          is noted `unknown`. Definitely refused: `refused` with the short code. 409 on the key: `unknown` (those
 *          rows are never tried under another key). Try later (429, a transport error, a timeout, a sender that
 *          throws), whatever wait the service asks for: no note, no wait, and the run ends. The group is never
 *          sent a second time in the same run (release 5); it stays claimed and comes back only as a retry (see
 *          "A retried group" below).
 *        - a note that fails ends the run: the group comes back later as a retry with the same key.
 *   4. Bounds: claiming stops after `maxMillis` (40 s) or `maxGroups` (30) groups, whichever first; at least
 *      `minGapMs` (150 ms) between the starts of two calls to the mail service; a claim that answers nothing
 *      pending or the daily limit ends the run.
 *      Immediately before each call to the mail service the engine checks that the call (the sender's own
 *      timeout, else `sendTimeoutMs`, 15 s) and its note (`noteMarginMs`, 5 s) still fit inside `runLimitMs`
 *      (60 s, the timer route's limit). When they do not (a slow preparation), the mail service is NOT called:
 *      the group is left exactly like a "try later" (no note; once stale after 5 minutes, a later claim hands
 *      back the very same group and key) and the run ends `no_time_to_send`. With the defaults, 40 s + 15 s +
 *      5 s = 60 s: a call started before claiming stops still ends, with its note, inside the route's limit.
 *   5. The result holds counts only: no address, no token, no key.
 *
 * Release 4, the A/B test:
 *   - After starting due campaigns and before claiming, every run asks `email_campaign_abtest_decide` with the
 *     run's own clock. A failing call does not stop the run: it is reported (`decideFailed`) and claiming goes
 *     on. What was decided (campaign, winner, how) is in the summary.
 *   - A due scheduled A/B campaign whose audience is too small for A/B (`ab_too_small`) stays scheduled; the run
 *     names it in `abTooSmall` and counts it as a refused start (`startFailures`), as release 3 counts any other
 *     refused start.
 *   - A group of an A/B campaign carries `version`: 'B' is drawn with `subject_b`, `preheader_b` and
 *     `content_b` (or A's body when null); 'A' or no version exactly as release 3. A 'B' group of a campaign
 *     without a subject B is never drawn as A: it is refused (`version_b_missing`), nobody is mailed.
 *   - A RETRIED group (`retry: true`) is sent again only if its campaign was not stopped: the engine reads the
 *     campaign's `state` first. For a stopped campaign the mail service is not called and the group is noted
 *     `unknown` (the first try may have gone out; release 3's outcome for "cannot tell"), never sent or failed.
 *
 * Release 5, a retried group (one left by "try later", `no_time_to_send`, `not_configured`, a failed note or a
 * run that died) is sent again only after it was checked again, never straight away in the same run:
 *   - it comes back only through `email_campaign_claim` once stale (5 minutes after its last claim), as
 *     `retry: true`, under the very same key, with the very same rows that are still in flight;
 *   - that claim first closes as unknown every row whose person may no longer be mailed through the campaign's
 *     lists (the view `email_mailable_members`: unsubscribed, suppressed, erased, left the list, unconfirmed),
 *     and closes the whole group as unknown once its first try is 12 hours old;
 *   - the engine then reads the campaign's state (stopped: noted unknown, not sent) and asks the host's
 *     outbound rule again. Unlike a fresh group, a retried group with ANY row the rule now refuses (or with a
 *     failed lookup, which refuses everyone) is NOT submitted: the whole group is noted `unknown`, the note a
 *     conflict gets. Its first request may already have been delivered (the run died after the mail service
 *     accepted), and a `policy` skip would leave the day's count (skipped rows do not count) and report as
 *     skipped a person possibly mailed. This is the price of the stricter reading: when the first request was
 *     in fact never accepted ("try later"), these people are not mailed by this campaign at all, and the
 *     report shows every one of them as unknown.
 *   The key never changes. The payload sent under it may: the claim may have removed people, and the messages
 *   are drawn again (the stored content cannot change once started, but the rows' details and the host's brand
 *   are read again). The mail service's idempotency decides what happens:
 *     - the first request was NOT accepted (try later: 429, 5xx, 401/403, a timeout or transport error that
 *       never reached it, a sender that threw before it): the key is free, so the later request, smaller or not,
 *       is a first delivery: the people still mailable are mailed once, the people removed are not mailed;
 *     - the first request WAS accepted (the run died, or the answer was lost, before the note): the same payload
 *       gets the stored answer (accepted, the first ids, nothing delivered again); any other payload gets 409,
 *       which the engine notes `unknown` for every row still in flight. Nobody is mailed a second time, and
 *       those rows are closed: never `sent`, never tried again.
 *   The mail service keeps a key for 24 hours; the claim closes a group as unknown once its first try is 12
 *   hours old, so a retry never comes after the key is forgotten. The daily limit counts a
 *   row by its first try (set once, at the first claim), so a retry adds nothing to the day's count and is
 *   handed back even when the limit is reached. No row of a retried group leaves the day's count: the claim
 *   closes rows as unknown (never skipped), and the engine never notes one `policy` (skipped), so every row it
 *   closes keeps its daily charge. `tryLater` counts "try later" answers, now at most one per run;
 *   `calls` counts one call per group per run.
 *
 * The time comes from the host's clock (or `options.now`), and the pace's waits go through `options.sleep`, so
 * a test waits for nothing. Server only (it is handed the service-role client).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { campaignMessage, campaignVersionContent, readVersion, type CampaignVersion, type GroupRow, type StoredCampaignVersions } from './campaign-message';
import type { CampaignGroupResult, CampaignHost, CampaignMessage, EmailContent } from './types';
import { validateContent } from './validate';

export const ENGINE_DEFAULTS = Object.freeze({
  groupSize: 100,
  staleAfter: '5 minutes',
  maxMillis: 40_000,
  maxGroups: 30,
  minGapMs: 150,
  /** The most due scheduled campaigns started in one run. */
  maxStarts: 20,
  /** The hard limit of the run (the timer route's 60 s): no call to the mail service may end past it. */
  runLimitMs: 60_000,
  /** The longest call to the mail service, when the host's sender does not say (the host's own is 15 s). */
  sendTimeoutMs: 15_000,
  /** The time kept after a call for its note. */
  noteMarginMs: 5_000,
});

export interface EngineOptions {
  groupSize?: number;
  staleAfter?: string;
  maxMillis?: number;
  maxGroups?: number;
  minGapMs?: number;
  maxStarts?: number;
  runLimitMs?: number;
  sendTimeoutMs?: number;
  noteMarginMs?: number;
  /** The clock; defaults to the host's. */
  now?: () => Date;
  /** How the run waits for the pace between two calls (`minGapMs`). Defaults to a timer. */
  sleep?: (ms: number) => Promise<void>;
}

export type EngineEnd =
  | 'not_configured'
  | 'nothing_pending'
  | 'daily_limit_reached'
  | 'time'
  | 'groups'
  | 'try_later'
  | 'no_time_to_send'
  | 'note_failed'
  | 'claim_failed'
  | 'content_failed'
  | 'render_failed';

/** What one run did, in counts only. */
export interface EngineSummary {
  configured: boolean;
  ended: EngineEnd;
  /** Due scheduled campaigns started, cancelled because nobody was left, and refused or failed. */
  started: number;
  cancelledDue: number;
  startFailures: number;
  /** Groups handed out by the claim, and how many of those were retries of an earlier try. */
  groups: number;
  retries: number;
  /** Calls to the mail service. */
  calls: number;
  /** Rows noted, by outcome. */
  accepted: number;
  refused: number;
  unknown: number;
  policy: number;
  /** Rows the claim itself skipped (checked again) or closed as unknown (12 hours, or no longer mailable). */
  skippedAtClaim: number;
  closedUnknown: number;
  /** "Try later" answers. */
  tryLater: number;
  /** A/B (release 4): the decisions this run took, and whether the decide call failed (claiming went on). */
  decided: { campaign_id: string; winner: CampaignVersion; how: string }[];
  decideFailed: boolean;
  /** A/B: due scheduled campaigns refused because the audience is too small for A/B (they stay scheduled). */
  abTooSmall: string[];
  /** Retried groups of a stopped campaign: not sent, noted unknown. */
  stoppedRetries: number;
}

/** The engine's read of a campaign: content of both versions (fixed once started). */
const CAMPAIGN_COLUMNS = 'id, subject, preheader, content, subject_b, preheader_b, content_b';

type Rpc = Pick<SupabaseClient, 'rpc' | 'from'>;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A short code with nothing but letters, digits and `_` (the mail service's own code, never its message). */
export function shortCode(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
  return cleaned || 'refused';
}

/** One database call whose throw is a failure like any other (each call names its function literally). */
async function safely(run: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ data: any; error: unknown }> {
  try {
    const { data, error } = await run();
    return { data, error };
  } catch (error) {
    return { data: null, error: error ?? new Error('rpc failed') };
  }
}

function readRows(value: unknown): GroupRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows: GroupRow[] = [];
  for (const raw of value) {
    const row = raw as Partial<GroupRow> | null;
    if (!row || typeof row.send_id !== 'string' || typeof row.address !== 'string' || typeof row.unsubscribe_token !== 'string') return null;
    rows.push({ send_id: row.send_id, contact_id: String(row.contact_id ?? ''), address: row.address, unsubscribe_token: row.unsubscribe_token });
  }
  return rows;
}

function idsHold(result: Extract<CampaignGroupResult, { status: 'accepted' }>, count: number): boolean {
  const ids = result.ids;
  if (!Array.isArray(ids) || ids.length !== count) return false;
  if (!ids.every((id) => typeof id === 'string' && id.trim().length > 0)) return false;
  return new Set(ids).size === ids.length;
}

export async function runCampaignEngine(db: Rpc, host: CampaignHost, options: EngineOptions = {}): Promise<EngineSummary> {
  const settings = { ...ENGINE_DEFAULTS, ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) } as typeof ENGINE_DEFAULTS &
    EngineOptions;
  const clock = options.now ?? (() => host.now());
  const sleep = options.sleep ?? defaultSleep;
  const iso = () => clock().toISOString();
  const startedAt = clock().getTime();
  const elapsed = () => clock().getTime() - startedAt;

  const summary: EngineSummary = {
    configured: false,
    ended: 'not_configured',
    started: 0,
    cancelledDue: 0,
    startFailures: 0,
    groups: 0,
    retries: 0,
    calls: 0,
    accepted: 0,
    refused: 0,
    unknown: 0,
    policy: 0,
    skippedAtClaim: 0,
    closedUnknown: 0,
    tryLater: 0,
    decided: [],
    decideFailed: false,
    abTooSmall: [],
    stoppedRetries: 0,
  };

  // The A/B decisions that are due, with the run's own clock: asked once per run. The decision is taken in the
  // database and sends nothing, so it is asked also when the mail sender is unavailable. A failure does not stop the run.
  const decide = async () => {
    const decided = await safely(() => db.rpc('email_campaign_abtest_decide', { p_now: iso() }));
    if (decided.error || !decided.data || decided.data.ok !== true) summary.decideFailed = true;
    else if (Array.isArray(decided.data.decided)) {
      for (const d of decided.data.decided as Record<string, unknown>[]) {
        const winner = readVersion(d?.winner);
        if (d && typeof d.campaign_id === 'string' && winner) summary.decided.push({ campaign_id: d.campaign_id, winner, how: String(d.how ?? '') });
      }
    }
  };

  // 1. Not configured: only the due A/B decisions; no start, no claim, no send.
  let ready = false;
  try {
    ready = host.campaignSender.ready();
  } catch {
    ready = false;
  }
  if (!ready) {
    await decide();
    return summary;
  }
  summary.configured = true;

  // 2. Due scheduled campaigns.
  try {
    const { data, error } = await db
      .from('email_campaigns')
      .select('id')
      .eq('state', 'scheduled')
      .lte('scheduled_at', iso())
      .order('scheduled_at', { ascending: true })
      .limit(settings.maxStarts);
    if (error) summary.startFailures += 1;
    for (const row of (data ?? []) as { id: string }[]) {
      // Starts it only if it is still scheduled and due at this moment (a save may have made it a draft since the read).
      const started = await safely(() => db.rpc('email_campaign_start_due', { p_campaign_id: row.id, p_now: iso() }));
      if (started.error || !started.data) summary.startFailures += 1;
      else if (started.data.ok === true && started.data.started === true) summary.started += 1;
      else if (started.data.cancelled === true) summary.cancelledDue += 1;
      // No longer scheduled or not due any more (not_scheduled, not_due): left alone, not a failure.
      else if (started.data.ok !== true && started.data.code !== 'not_scheduled' && started.data.code !== 'not_due') {
        summary.startFailures += 1;
        // A/B with an audience too small for two versions: it stays scheduled; named once per run.
        if (started.data.code === 'ab_too_small' && !summary.abTooSmall.includes(row.id)) summary.abTooSmall.push(row.id);
      }
    }
  } catch {
    summary.startFailures += 1;
  }

  // 2b. A/B: the decisions that are due (the run's one decide call when the sender is ready).
  await decide();

  // 3. Group by group.
  const campaignRows = new Map<string, StoredCampaignVersions>();
  let lastCallAt: number | null = null;

  const note = async (key: string, outcome: 'accepted' | 'refused' | 'policy' | 'unknown', rows: unknown, error: string | null) => {
    const result = await safely(() => db.rpc('email_campaign_note', { p_batch_key: key, p_outcome: outcome, p_rows: rows, p_error: error, p_now: iso() }));
    return !result.error && result.data && result.data.ok === true ? (result.data as { changed?: number }) : null;
  };

  const senderTimeout = host.campaignSender.timeoutMs;
  const callMs = Math.max(settings.sendTimeoutMs, typeof senderTimeout === 'number' && Number.isFinite(senderTimeout) ? senderTimeout : 0);
  /** Whether a call to the mail service started now, and its note, still end inside the run's hard limit. */
  const roomForACall = () => elapsed() + callMs + settings.noteMarginMs <= settings.runLimitMs;

  /** One call under the group's key, after the pace; null (and no call) when the call no longer fits. */
  const send = async (messages: CampaignMessage[], key: string): Promise<CampaignGroupResult | null> => {
    if (lastCallAt !== null) {
      const wait = settings.minGapMs - (clock().getTime() - lastCallAt);
      if (wait > 0) await sleep(wait);
    }
    if (!roomForACall()) return null;
    lastCallAt = clock().getTime();
    summary.calls += 1;
    try {
      return await host.campaignSender.sendGroup(messages, key);
    } catch {
      return { status: 'try_later' };
    }
  };

  for (;;) {
    if (summary.groups >= settings.maxGroups) {
      summary.ended = 'groups';
      break;
    }
    if (elapsed() >= settings.maxMillis || !roomForACall()) {
      summary.ended = 'time';
      break;
    }

    const claimed = await safely(() => db.rpc('email_campaign_claim', { p_now: iso(), p_group_size: settings.groupSize, p_stale_after: settings.staleAfter }));
    const claim = claimed.data as Record<string, any> | null;
    if (claimed.error || !claim || typeof claim !== 'object') {
      summary.ended = 'claim_failed';
      break;
    }
    summary.skippedAtClaim += Number(claim.skipped) || 0;
    summary.closedUnknown += Number(claim.closed_unknown) || 0;
    if (claim.outcome === 'nothing_pending' || claim.outcome === 'daily_limit_reached') {
      summary.ended = claim.outcome;
      break;
    }
    const rows = readRows(claim.rows);
    const key = typeof claim.batch_key === 'string' ? claim.batch_key : '';
    const campaignId = typeof claim.campaign_id === 'string' ? claim.campaign_id : '';
    if (claim.outcome !== 'group' || !rows || !key || !campaignId) {
      summary.ended = 'claim_failed';
      break;
    }
    summary.groups += 1;
    if (claim.retry === true) summary.retries += 1;
    if (rows.length === 0) continue;

    // A retried group goes out again only if its campaign was not stopped since (stop is final). Its first try
    // may have gone out, so it is noted unknown: neither sent nor failed, and never tried again.
    if (claim.retry === true) {
      let state: unknown;
      try {
        const { data, error } = await db.from('email_campaigns').select('id, state').eq('id', campaignId).maybeSingle();
        if (error || !data) {
          summary.ended = 'content_failed';
          break;
        }
        state = (data as { state?: unknown }).state;
      } catch {
        summary.ended = 'content_failed';
        break;
      }
      if (state === 'stopped') {
        const noted = await note(key, 'unknown', null, null);
        if (!noted) {
          summary.ended = 'note_failed';
          break;
        }
        summary.stoppedRetries += 1;
        summary.unknown += Number(noted.changed) || 0;
        continue;
      }
    }

    // The campaign's content (it cannot change once the campaign has started), for the group's version.
    let stored = campaignRows.get(campaignId);
    if (!stored) {
      try {
        const { data, error } = await db.from('email_campaigns').select(CAMPAIGN_COLUMNS).eq('id', campaignId).maybeSingle();
        if (error || !data) {
          summary.ended = 'content_failed';
          break;
        }
        stored = data as StoredCampaignVersions;
      } catch {
        summary.ended = 'content_failed';
        break;
      }
      campaignRows.set(campaignId, stored);
    }
    // No version key (a campaign without A/B) or 'A': exactly release 3. Anything else than 'A' or 'B' is not drawn.
    const version: CampaignVersion | null = claim.version === undefined || claim.version === null ? 'A' : readVersion(claim.version);
    const content: EmailContent | null = version ? campaignVersionContent(stored, version) : null;
    if (!content) {
      // Version B without a subject of its own (or an unknown version): never sent, never replaced by A.
      const noted = await note(key, 'refused', null, 'version_b_missing');
      if (!noted) {
        summary.ended = 'note_failed';
        break;
      }
      summary.refused += Number(noted.changed) || 0;
      continue;
    }
    if (validateContent(content, host.brand).length > 0) {
      // Content that cannot be drawn is never sent: the group is definitely refused here.
      const noted = await note(key, 'refused', null, 'content_invalid');
      if (!noted) {
        summary.ended = 'note_failed';
        break;
      }
      summary.refused += Number(noted.changed) || 0;
      continue;
    }

    // The host's outbound rule, before anything is sent (S4). A rule that throws refuses the whole group.
    let refused: Set<string>;
    try {
      const answer = await host.refusedAddresses(rows.map((row) => row.address));
      if (!Array.isArray(answer)) throw new Error('no answer');
      refused = new Set(answer.map((address) => String(address).trim().toLowerCase()));
    } catch {
      refused = new Set(rows.map((row) => row.address.trim().toLowerCase()));
    }
    const policyRows = rows.filter((row) => refused.has(row.address.trim().toLowerCase()));
    const toSend = rows.filter((row) => !refused.has(row.address.trim().toLowerCase()));
    if (policyRows.length > 0 && claim.retry === true) {
      // A retried group whose first request may have gone out: a `policy` skip would release the day's charge of a
      // message possibly delivered and report that person as skipped. The stricter reading: nothing is submitted,
      // the whole group closes as unknown (as a conflict closes it), every row keeps its daily charge.
      const noted = await note(key, 'unknown', null, null);
      if (!noted) {
        summary.ended = 'note_failed';
        break;
      }
      summary.unknown += Number(noted.changed) || 0;
      continue;
    }
    if (policyRows.length > 0) {
      const noted = await note(key, 'policy', policyRows.map((row) => ({ send_id: row.send_id })), null);
      if (!noted) {
        summary.ended = 'note_failed';
        break;
      }
      summary.policy += Number(noted.changed) || 0;
    }
    if (toSend.length === 0) continue;

    // Every person's message, in the order the claim returned the rows.
    let messages: CampaignMessage[];
    try {
      messages = [];
      for (const row of toSend) messages.push(await campaignMessage(host, campaignId, content, row));
    } catch {
      summary.ended = 'render_failed';
      break;
    }

    // One call per group per run (release 5): whatever the answer, this group is not sent again in this run.
    let stop: EngineEnd | null = null;
    const result = await send(messages, key);
    if (result === null) {
      // Not called: the group is left as a "try later" leaves it (no note), and comes back stale, same key.
      stop = 'no_time_to_send';
    } else if (result.status === 'accepted') {
      const noted = idsHold(result, toSend.length)
        ? await note(key, 'accepted', toSend.map((row, index) => ({ send_id: row.send_id, resend_email_id: result.ids[index].trim() })), null)
        : await note(key, 'unknown', null, null);
      if (!noted) stop = 'note_failed';
      else if (idsHold(result, toSend.length)) summary.accepted += Number(noted.changed) || 0;
      else summary.unknown += Number(noted.changed) || 0;
    } else if (result.status === 'refused') {
      const noted = await note(key, 'refused', null, shortCode(result.code));
      if (!noted) stop = 'note_failed';
      else summary.refused += Number(noted.changed) || 0;
    } else if (result.status === 'conflict') {
      const noted = await note(key, 'unknown', null, null);
      if (!noted) stop = 'note_failed';
      else summary.unknown += Number(noted.changed) || 0;
    } else if (result.status === 'not_configured') {
      // The group is left as it is: a later run hands it back under the same key.
      stop = 'not_configured';
    } else {
      // Try later, whatever wait the mail service asked for: no note, no wait, no second call in this run. The
      // group stays claimed under its key and comes back only through the stale re-claim, which checks every
      // person of it again (and the engine then checks the campaign's state, above) before anything is sent.
      summary.tryLater += 1;
      stop = 'try_later';
    }
    if (stop) {
      summary.ended = stop;
      break;
    }
  }

  return summary;
}
