// Stand-ins for the sending engine's tests: a small in-memory model of the sending functions (start, claim, note,
// stop) that follows the rules of migration 20261125200100 closely enough for the engine's decisions, a recording
// fake of the group sender that can be told how to answer, and a stepping clock. Every person is invented; no
// network, no database.
//
// Release 4 (A/B, migration 20261203200100, as far as the engine sees it): a campaign can be A/B (`addAbSending`):
// its rows carry a slice (test_a, test_b, rest) and a version; rest rows are not claimable before a winner; a
// group holds one version and the claim names it; `email_campaign_abtest_decide` decides (the winner the test
// sets, else A by tie) once the test rows are final and the wait since the last sent test row is over.
import type { CampaignGroupResult, CampaignHost, CampaignMessage } from '../types';
import { AURORA } from './fixtures';

export const BASE = 'https://aurora.example.test';
export const PATHS = { confirmPage: '/boletin/confirmar', preferencesPage: '/boletin/preferencias', oneClick: '/api/boletin/baja' };

type SendState = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'unknown' | 'cancelled';

export interface FakeSend {
  id: string;
  campaign_id: string;
  contact_id: string;
  address: string;
  token: string;
  state: SendState;
  key: string | null;
  claimed_at: number | null;
  first_try_at: number | null;
  resend_email_id: string | null;
  skip_reason: string | null;
  error: string | null;
  /** Release 4: the slice and version (null without A/B; a rest row gets the winner's version when decided). */
  slice?: 'test_a' | 'test_b' | 'rest' | null;
  version?: 'A' | 'B' | null;
  sent_at?: number | null;
}

export interface FakeCampaign {
  id: string;
  state: 'draft' | 'scheduled' | 'sending' | 'sent' | 'sent_with_errors' | 'stopped' | 'cancelled';
  subject: string;
  preheader: string;
  content: unknown;
  scheduled_at: string | null;
  send_started_at: number | null;
  /** Who the start would create rows for. */
  audience: { address: string; token: string }[];
  /** Release 4, A/B. */
  abtest_on?: boolean;
  subject_b?: string | null;
  preheader_b?: string | null;
  content_b?: unknown;
  abtest_share?: number;
  abtest_wait_hours?: number;
  abtest_winner?: 'A' | 'B' | null;
  abtest_decided_how?: string | null;
  /** What the fake decide will answer for this campaign (the database's rule is tested in pgTAP). */
  wouldWin?: { winner: 'A' | 'B'; how: string };
}

const uuid = (prefix: number, n: number) => `${String(prefix).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const CONTENT = {
  blocks: [
    { kind: 'text', title: 'Novedades inventadas', body: 'Un texto **inventado** con [un enlace](https://aurora.example.test/x).' },
    { kind: 'button', label: 'Ver más', link: 'https://aurora.example.test/mas' },
  ],
};

/** Version B's own body (release 4). */
export const CONTENT_B = {
  blocks: [
    { kind: 'text', title: 'Otra versión inventada', body: 'El texto **B** inventado con [otro enlace](https://aurora.example.test/b).' },
    { kind: 'button', label: 'Ver la B', link: 'https://aurora.example.test/mas-b' },
  ],
};

export function people(count: number, from = 1, domain = 'example.test') {
  return Array.from({ length: count }, (_, i) => ({ address: `persona.${from + i}@${domain}`, token: uuid(7, from + i) }));
}

export class FakeCampaignDb {
  campaigns: FakeCampaign[] = [];
  sends: FakeSend[] = [];
  rpcs: { name: string; args: Record<string, any> }[] = [];
  reads: string[] = [];
  dailyLimit = 100000;
  /** Addresses that are no longer mailable (left, blocked): the claim skips them (S3). */
  unmailable = new Set<string>();
  /** Make the next notes of these outcomes fail (a database error). */
  failNotes: string[] = [];
  /** Called after each claim that hands out a group (to stop a campaign "while the group is in hand"). */
  afterClaim: ((db: FakeCampaignDb, claim: any) => void) | null = null;
  /** Release 4: make the decide call answer an error. */
  failDecide = false;
  private keys = 0;
  private sendIds = 0;

  addCampaign(partial: Partial<FakeCampaign> & { audience: FakeCampaign['audience'] }): FakeCampaign {
    const campaign: FakeCampaign = {
      id: uuid(1, this.campaigns.length + 1),
      state: 'draft',
      subject: 'Asunto inventado',
      preheader: 'Una línea inventada',
      content: CONTENT,
      scheduled_at: null,
      send_started_at: null,
      ...partial,
    };
    this.campaigns.push(campaign);
    return campaign;
  }

  /** A campaign already started: its rows exist and are pending. */
  addSending(audience: FakeCampaign['audience'], startedAt = 0): FakeCampaign {
    const campaign = this.addCampaign({ audience, state: 'sending', send_started_at: startedAt });
    this.createRows(campaign);
    return campaign;
  }

  /** Release 4: an A/B campaign already started: test slices of floor(N * share / 100) (at least 1), the rest waiting. */
  addAbSending(audience: FakeCampaign['audience'], partial: Partial<FakeCampaign> = {}, startedAt = 0): FakeCampaign {
    const campaign = this.addCampaign({
      audience,
      state: 'sending',
      send_started_at: startedAt,
      abtest_on: true,
      subject_b: 'Asunto B inventado',
      preheader_b: 'Línea B inventada',
      content_b: CONTENT_B,
      abtest_share: 10,
      abtest_wait_hours: 4,
      abtest_winner: null,
      ...partial,
    });
    this.createRows(campaign);
    return campaign;
  }

  private createRows(campaign: FakeCampaign) {
    const n = campaign.audience.length;
    const slice = campaign.abtest_on ? Math.max(1, Math.floor((n * (campaign.abtest_share ?? 10)) / 100)) : 0;
    campaign.audience.forEach((person, index) => {
      this.sendIds += 1;
      const ab = !campaign.abtest_on
        ? {}
        : index < slice
          ? { slice: 'test_a' as const, version: 'A' as const }
          : index < 2 * slice
            ? { slice: 'test_b' as const, version: 'B' as const }
            : { slice: 'rest' as const, version: null };
      this.sends.push({
        id: uuid(5, this.sendIds),
        campaign_id: campaign.id,
        contact_id: uuid(6, this.sendIds),
        address: person.address,
        token: person.token,
        state: 'pending',
        key: null,
        claimed_at: null,
        first_try_at: null,
        resend_email_id: null,
        skip_reason: null,
        error: null,
        sent_at: null,
        ...ab,
      });
    });
  }

  private finish(campaignId: string) {
    const campaign = this.campaigns.find((c) => c.id === campaignId);
    if (!campaign || campaign.state !== 'sending') return;
    // Release 4: an A/B campaign without a winner is never closed.
    if (campaign.abtest_on && !campaign.abtest_winner) return;
    const rows = this.sends.filter((s) => s.campaign_id === campaignId);
    if (rows.some((s) => s.state === 'pending' || s.state === 'sending')) return;
    campaign.state = rows.some((s) => s.state === 'failed' || s.state === 'unknown') ? 'sent_with_errors' : 'sent';
  }

  stop(campaignId: string) {
    const campaign = this.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return;
    campaign.state = 'stopped';
    for (const s of this.sends) if (s.campaign_id === campaignId && s.state === 'pending') s.state = 'cancelled';
  }

  private groupRows(key: string) {
    return this.sends
      .filter((s) => s.key === key && s.state === 'sending')
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((s) => ({ send_id: s.id, contact_id: s.contact_id, address: s.address, unsubscribe_token: s.token }));
  }

  private claim(nowIso: string, size: number, staleAfter: string) {
    const now = Date.parse(nowIso);
    const staleMs = Number(/^(\d+) minutes$/.exec(staleAfter)?.[1] ?? 'NaN') * 60_000;
    if (!Number.isFinite(staleMs) || size < 1 || size > 100) throw new Error('arguments');
    let closed = 0;
    for (const s of this.sends) {
      if (s.state === 'sending' && (s.claimed_at as number) < now - staleMs && (s.first_try_at as number) <= now - 12 * 3600_000) {
        s.state = 'unknown';
        closed += 1;
        this.finish(s.campaign_id);
      }
    }
    const stale = this.sends
      .filter((s) => s.state === 'sending' && (s.claimed_at as number) < now - staleMs)
      .sort((a, b) => (a.first_try_at as number) - (b.first_try_at as number) || ((a.key as string) < (b.key as string) ? -1 : 1))[0];
    const used = this.sends.filter((s) => s.first_try_at !== null && s.state !== 'skipped' && s.state !== 'cancelled').length;
    if (stale) {
      const key = stale.key as string;
      for (const s of this.sends) {
        if (s.key === key && s.state === 'sending') {
          if (this.unmailable.has(s.address)) {
            s.state = 'unknown';
            closed += 1;
          } else s.claimed_at = now;
        }
      }
      const rows = this.groupRows(key);
      if (rows.length > 0) {
        return { outcome: 'group', retry: true, batch_key: key, campaign_id: stale.campaign_id, rows, skipped: 0, closed_unknown: closed, daily_limit: this.dailyLimit, went_today: used, ...this.versionOf(key) };
      }
    }
    let room = this.dailyLimit - used;
    let anyPending = false;
    let skipped = 0;
    // Release 4: a rest row of an undecided A/B campaign is not claimable.
    const claimable = (s: FakeSend) => s.state === 'pending' && !(s.slice === 'rest' && !s.version);
    const campaigns = this.campaigns
      .filter((c) => c.state === 'sending' && this.sends.some((s) => s.campaign_id === c.id && claimable(s)))
      .sort((a, b) => (a.send_started_at as number) - (b.send_started_at as number));
    for (const campaign of campaigns) {
      anyPending = true;
      if (room <= 0) break;
      const pending = this.sends.filter((s) => s.campaign_id === campaign.id && claimable(s)).sort((a, b) => (a.id < b.id ? -1 : 1));
      const taken: FakeSend[] = [];
      // One version per group (release 4): the version of the first claimable row.
      const groupVersion = pending.find((s) => !this.unmailable.has(s.address))?.version ?? null;
      for (const s of pending) {
        if (taken.length >= Math.min(size, room)) break;
        if ((s.version ?? null) !== groupVersion) continue;
        if (this.unmailable.has(s.address)) {
          s.state = 'skipped';
          s.skip_reason = 'left_all';
          skipped += 1;
          continue;
        }
        taken.push(s);
      }
      if (taken.length > 0) {
        this.keys += 1;
        const key = `correos-${String(this.keys).padStart(32, '0')}`;
        for (const s of taken) {
          s.state = 'sending';
          s.key = key;
          s.claimed_at = now;
          s.first_try_at = now;
        }
        room -= taken.length;
        return { outcome: 'group', retry: false, batch_key: key, campaign_id: campaign.id, rows: this.groupRows(key), skipped, closed_unknown: closed, daily_limit: this.dailyLimit, went_today: used + taken.length, ...this.versionOf(key) };
      }
      this.finish(campaign.id);
    }
    return { outcome: anyPending && room <= 0 ? 'daily_limit_reached' : 'nothing_pending', skipped, closed_unknown: closed, daily_limit: this.dailyLimit, went_today: used };
  }

  /** The claim's `version` key: only for a group of an A/B campaign (release 4). */
  private versionOf(key: string): { version?: 'A' | 'B' } {
    const row = this.sends.find((s) => s.key === key);
    return row && row.version ? { version: row.version } : {};
  }

  /** email_campaign_abtest_decide, as far as the engine sees it (the rule itself is the database's, tested in pgTAP). */
  private decide(nowIso: string) {
    const now = Date.parse(nowIso);
    const decided: { campaign_id: string; winner: 'A' | 'B'; how: string; rest_released: number }[] = [];
    for (const campaign of this.campaigns) {
      if (!campaign.abtest_on || campaign.state !== 'sending' || campaign.abtest_winner) continue;
      const tests = this.sends.filter((s) => s.campaign_id === campaign.id && (s.slice === 'test_a' || s.slice === 'test_b'));
      if (tests.some((s) => s.state === 'pending' || s.state === 'sending')) continue;
      const lastSent = Math.max(0, ...tests.map((s) => s.sent_at ?? 0));
      if (now < lastSent + (campaign.abtest_wait_hours ?? 4) * 3600_000) continue;
      const { winner, how } = campaign.wouldWin ?? { winner: 'A' as const, how: 'tie' };
      campaign.abtest_winner = winner;
      campaign.abtest_decided_how = how;
      let released = 0;
      for (const s of this.sends) {
        if (s.campaign_id === campaign.id && s.slice === 'rest' && !s.version) {
          s.version = winner;
          if (s.state === 'pending') released += 1;
        }
      }
      decided.push({ campaign_id: campaign.id, winner, how, rest_released: released });
      this.finish(campaign.id);
    }
    return { ok: true, decided };
  }

  private note(key: string, outcome: string, rows: any, error: string | null, nowIso?: string) {
    const group = this.sends.filter((s) => s.key === key);
    if (group.length === 0) return { ok: false, code: 'group_not_found' };
    let changed = 0;
    if (outcome === 'accepted') {
      for (const r of rows as { send_id: string; resend_email_id: string }[]) {
        const s = group.find((g) => g.id === r.send_id && g.state === 'sending');
        if (s) {
          s.state = 'sent';
          s.resend_email_id = r.resend_email_id;
          s.sent_at = nowIso ? Date.parse(nowIso) : null;
          changed += 1;
        }
      }
    } else if (outcome === 'policy') {
      for (const r of rows as { send_id: string }[]) {
        const s = group.find((g) => g.id === r.send_id && g.state === 'sending');
        if (s) {
          s.state = 'skipped';
          s.skip_reason = 'policy';
          changed += 1;
        }
      }
    } else {
      for (const s of group) {
        if (s.state !== 'sending') continue;
        s.state = outcome === 'refused' ? 'failed' : 'unknown';
        s.error = outcome === 'refused' ? error : null;
        changed += 1;
      }
    }
    this.finish(group[0].campaign_id);
    return { ok: true, outcome, changed };
  }

  private start(id: string, nowIso: string) {
    const campaign = this.campaigns.find((c) => c.id === id);
    if (!campaign) return { ok: false, code: 'campaign_not_found' };
    if (campaign.state === 'sending' || campaign.state === 'sent') return { ok: true, started: false, already_started: true };
    if (campaign.state === 'scheduled' && Date.parse(campaign.scheduled_at as string) > Date.parse(nowIso)) return { ok: false, code: 'not_due' };
    if (campaign.audience.length === 0) {
      campaign.state = 'cancelled';
      return { ok: false, code: 'nobody', cancelled: true };
    }
    // Release 4: an A/B campaign needs at least one person per version; a scheduled one stays scheduled.
    if (campaign.abtest_on && campaign.audience.length < 2) return { ok: false, code: 'ab_too_small', people: campaign.audience.length };
    campaign.state = 'sending';
    campaign.send_started_at = Date.parse(nowIso);
    this.createRows(campaign);
    return { ok: true, started: true, people: campaign.audience.length };
  }

  /** Called right after the timer's read of the due campaigns (to save a campaign "between the read and the start"). */
  afterDueRead: ((db: FakeCampaignDb) => void) | null = null;

  /** email_campaign_start_due (migration 20261125200400): only a campaign still scheduled and due is started. */
  private startDue(id: string, nowIso: string) {
    const campaign = this.campaigns.find((c) => c.id === id);
    if (!campaign) return { ok: false, code: 'campaign_not_found' };
    if (campaign.send_started_at !== null) return this.start(id, nowIso);
    if (campaign.state !== 'scheduled' || campaign.scheduled_at === null) return { ok: false, code: 'not_scheduled', state: campaign.state };
    if (Date.parse(campaign.scheduled_at) > Date.parse(nowIso)) return { ok: false, code: 'not_due', scheduled_at: campaign.scheduled_at };
    return this.start(id, nowIso);
  }

  get client() {
    const self = this;
    return {
      async rpc(name: string, args: Record<string, any>) {
        self.rpcs.push({ name, args: JSON.parse(JSON.stringify(args)) });
        if (name === 'email_campaign_claim') {
          const data = self.claim(args.p_now, args.p_group_size, args.p_stale_after);
          if (data.outcome === 'group') self.afterClaim?.(self, data);
          return { data: JSON.parse(JSON.stringify(data)), error: null };
        }
        if (name === 'email_campaign_note') {
          const index = self.failNotes.indexOf(args.p_outcome);
          if (index >= 0) {
            self.failNotes.splice(index, 1);
            return { data: null, error: { message: 'connection lost' } };
          }
          return { data: self.note(args.p_batch_key, args.p_outcome, args.p_rows, args.p_error, args.p_now), error: null };
        }
        if (name === 'email_campaign_abtest_decide') {
          if (self.failDecide) return { data: null, error: { message: 'connection lost' } };
          return { data: self.decide(args.p_now), error: null };
        }
        if (name === 'email_campaign_start_due') return { data: self.startDue(args.p_campaign_id, args.p_now), error: null };
        return { data: null, error: { message: `unexpected rpc ${name}` } };
      },
      from(table: string) {
        const filters: Record<string, unknown> = {};
        let lte: string | null = null;
        const chain: any = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters[column] = value;
            return chain;
          },
          lte: (_column: string, value: string) => {
            lte = value;
            return chain;
          },
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            self.reads.push(`${table}:one`);
            const c = self.campaigns.find((x) => x.id === filters.id);
            if (!c) return { data: null, error: null };
            // Release 4: the state (read before a retry) and version B's fields come with the row.
            const ab = c.abtest_on === undefined ? {} : { subject_b: c.subject_b ?? null, preheader_b: c.preheader_b ?? null, content_b: c.content_b ?? null };
            return { data: { id: c.id, state: c.state, subject: c.subject, preheader: c.preheader, content: c.content, ...ab }, error: null };
          },
          then: (resolve: (v: unknown) => unknown) => {
            self.reads.push(`${table}:due`);
            const due = self.campaigns
              .filter((c) => c.state === filters.state && c.scheduled_at !== null && Date.parse(c.scheduled_at) <= Date.parse(lte as string))
              .map((c) => ({ id: c.id }));
            self.afterDueRead?.(self);
            return Promise.resolve({ data: due, error: null }).then(resolve);
          },
        };
        return chain;
      },
    };
  }

  rowsOf(campaignId: string) {
    return this.sends.filter((s) => s.campaign_id === campaignId);
  }

  count(state: SendState) {
    return this.sends.filter((s) => s.state === state).length;
  }
}

/**
 * How the fake mail service answers a call whose key it has not accepted before. 'accept_then_die': the service
 * accepts and delivers, then the answer never reaches the engine (the sender throws, as a run that dies after the
 * yes and before its note).
 */
export type SenderAnswer = 'yes' | 'refuse' | '409' | '429' | 'throw' | 'bad_ids' | 'accept_then_die' | { status: '429'; retryAfterSeconds: number };

export interface SenderCall {
  key: string;
  messages: CampaignMessage[];
  at: number;
  payload: string;
}

/**
 * The recording fake of the group sender, and a stepping clock.
 *
 * The fake keeps the mail service's idempotency rule (Resend's): a key whose request was ACCEPTED answers, for the
 * same payload, its stored result and delivers nothing again, and for any other payload a conflict (409); a key
 * whose request was not accepted (try later, refused, a throw before acceptance) is free, and its next request is
 * a first delivery. Such a replay or conflict takes no scripted answer. `calls` holds every request; `delivered`
 * holds every message the service actually delivered, once per delivery.
 */
export function fakeHost(options: { refused?: (addresses: string[]) => string[] | Promise<string[]>; ready?: boolean; callMs?: number } = {}) {
  const clock = { now: Date.parse('2026-11-25T15:00:00.000Z') };
  const calls: SenderCall[] = [];
  const delivered: { key: string; to: string }[] = [];
  const acceptedByKey = new Map<string, { payload: string; result: CampaignGroupResult }>();
  const answers: SenderAnswer[] = [];
  const policyAsked: string[][] = [];
  const accept = (key: string, payload: string, messages: CampaignMessage[], result: CampaignGroupResult) => {
    acceptedByKey.set(key, { payload, result });
    for (const message of messages) delivered.push({ key, to: message.to });
    return result;
  };
  const host: CampaignHost = {
    brand: AURORA,
    baseUrl: BASE,
    paths: PATHS,
    campaignSender: {
      ready: () => options.ready ?? true,
      async sendGroup(messages, key): Promise<CampaignGroupResult> {
        const payload = JSON.stringify(messages);
        calls.push({ key, messages, at: clock.now, payload });
        clock.now += options.callMs ?? 50;
        const held = acceptedByKey.get(key);
        if (held) return held.payload === payload ? held.result : { status: 'conflict' };
        const answer = answers.length > 0 ? answers.shift() : 'yes';
        const ids = messages.map((_, i) => `re_${key.slice(-6)}_${calls.length}_${i}`);
        if (answer === 'yes') return accept(key, payload, messages, { status: 'accepted', ids });
        if (answer === 'accept_then_die') {
          accept(key, payload, messages, { status: 'accepted', ids });
          throw new Error('the run dies after the yes');
        }
        if (answer === 'bad_ids') return accept(key, payload, messages, { status: 'accepted', ids: messages.slice(1).map((_, i) => `re_short_${i}`) });
        if (answer === 'refuse') return { status: 'refused', code: 'validation_error' };
        if (answer === '409') return { status: 'conflict' };
        if (answer === '429') return { status: 'try_later' };
        if (answer === 'throw') throw new Error('the run dies here');
        return { status: 'try_later', retryAfterSeconds: (answer as { retryAfterSeconds: number }).retryAfterSeconds };
      },
    },
    async refusedAddresses(addresses) {
      policyAsked.push([...addresses]);
      return options.refused ? options.refused(addresses) : [];
    },
    now: () => new Date(clock.now),
  };
  const sleeps: number[] = [];
  const sleep = async (ms: number) => {
    sleeps.push(ms);
    clock.now += ms;
  };
  return { host, calls, delivered, answers, clock, sleep, sleeps, policyAsked };
}

/** Every address the fake was handed, over all calls. */
export function addressesSeen(calls: SenderCall[]): string[] {
  return calls.flatMap((call) => call.messages.map((m) => m.to));
}
