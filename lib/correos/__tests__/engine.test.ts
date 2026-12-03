// @vitest-environment node
/**
 * The sending engine (release 3), with the in-memory model of the sending functions and a recording fake of the
 * group sender (`campaign-fakes.ts`). Scenario ids from SCENARIOS-correos-r3.md. Invented people; no network.
 * Time is the fake's stepping clock: nothing here waits.
 */
import { describe, expect, it } from 'vitest';
import { runCampaignEngine } from '../engine';
import { campaignMessage, campaignPreview, PREVIEW_SEND_ID, PREVIEW_TOKEN, CAMPAIGN_TAG, CAMPAIGN_ID_TAG_NAME } from '../campaign-message';
import { addressesSeen, BASE, FakeCampaignDb, fakeHost, people } from './campaign-fakes';

const OPTIONS = (sleep: (ms: number) => Promise<void>) => ({ sleep });

describe('step 1: a host that cannot send', () => {
  it('K2/S11: not configured, nothing at all is done: no start, no claim, no read', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(5));
    db.addCampaign({ audience: people(2, 50), state: 'scheduled', scheduled_at: '2026-11-25T14:00:00.000Z' });
    const { host, calls, sleep } = fakeHost({ ready: false });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ configured: false, ended: 'not_configured', groups: 0, calls: 0 });
    // Release 4: the only call is the A/B decision (taken in the database; it sends nothing).
    expect(db.rpcs.map((r) => r.name)).toEqual(['email_campaign_abtest_decide']);
    expect(db.reads).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe('the sending loop', () => {
  it('S1 (engine): 250 people in groups of at most 100, each once, each row sent with its own id; the summary holds counts only', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(250));
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ configured: true, ended: 'nothing_pending', groups: 3, calls: 3, accepted: 250 });
    expect(calls.map((c) => c.messages.length)).toEqual([100, 100, 50]);
    const seen = addressesSeen(calls);
    expect(seen).toHaveLength(250);
    expect(new Set(seen).size).toBe(250);
    expect(new Set(calls.map((c) => c.key)).size).toBe(3);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'sent' && s.resend_email_id && s.key)).toBe(true);
    expect(campaign.state).toBe('sent');
    const text = JSON.stringify(summary);
    expect(text).not.toMatch(/@|correos-0|[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it('S9 (engine): a due scheduled campaign is started by the run, one not due is not; then it is sent', async () => {
    const db = new FakeCampaignDb();
    const due = db.addCampaign({ audience: people(3), state: 'scheduled', scheduled_at: '2026-11-25T14:59:00.000Z' });
    const later = db.addCampaign({ audience: people(3, 10), state: 'scheduled', scheduled_at: '2026-11-25T15:30:00.000Z' });
    const nobody = db.addCampaign({ audience: [], state: 'scheduled', scheduled_at: '2026-11-25T14:00:00.000Z' });
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ started: 1, cancelledDue: 1, startFailures: 0, accepted: 3 });
    expect(due.state).toBe('sent');
    expect(later.state).toBe('scheduled');
    expect(nobody.state).toBe('cancelled');
    expect(addressesSeen(calls).sort()).toEqual(people(3).map((p) => p.address).sort());
  });

  it('the timer starts through email_campaign_start_due only, once per due campaign, never email_campaign_start', async () => {
    const db = new FakeCampaignDb();
    const due = db.addCampaign({ audience: people(2), state: 'scheduled', scheduled_at: '2026-11-25T14:59:00.000Z' });
    const nobody = db.addCampaign({ audience: [], state: 'scheduled', scheduled_at: '2026-11-25T14:00:00.000Z' });
    const { host, sleep } = fakeHost();
    await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    const starts = db.rpcs.filter((r) => r.name.startsWith('email_campaign_start'));
    expect(starts.map((r) => r.name)).toEqual(['email_campaign_start_due', 'email_campaign_start_due']);
    expect(starts.map((r) => r.args.p_campaign_id).sort()).toEqual([due.id, nobody.id].sort());
    expect(db.rpcs.some((r) => r.name === 'email_campaign_start')).toBe(false);
  });

  it('a campaign read as due and then saved as a draft before its start answers not_scheduled: no start, no failure, nobody mailed', async () => {
    const db = new FakeCampaignDb();
    const changed = db.addCampaign({ audience: people(3), state: 'scheduled', scheduled_at: '2026-11-25T14:59:00.000Z' });
    const control = db.addCampaign({ audience: people(2, 20), state: 'scheduled', scheduled_at: '2026-11-25T14:58:00.000Z' });
    db.afterDueRead = () => {
      changed.state = 'draft';
      changed.scheduled_at = null;
    };
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_start_due').map((r) => r.args.p_campaign_id).sort()).toEqual([changed.id, control.id].sort());
    expect(summary).toMatchObject({ started: 1, cancelledDue: 0, startFailures: 0, accepted: 2 });
    expect(changed.state).toBe('draft');
    expect(db.rowsOf(changed.id)).toEqual([]);
    expect(addressesSeen(calls).sort()).toEqual(people(2, 20).map((p) => p.address).sort());
  });

  it('a not_scheduled or not_due answer adds neither a start nor a failure; another refusal is a failure', async () => {
    for (const [answer, failures] of [
      [{ ok: false, code: 'not_scheduled', state: 'draft' }, 0],
      [{ ok: false, code: 'not_due', scheduled_at: '2026-11-25T16:00:00.000Z' }, 0],
      [{ ok: false, code: 'not_startable', state: 'stopped' }, 1],
    ] as const) {
      const db = new FakeCampaignDb();
      db.addCampaign({ audience: people(2), state: 'scheduled', scheduled_at: '2026-11-25T14:59:00.000Z' });
      const client = db.client;
      const wrapped = {
        from: client.from,
        rpc: async (name: string, args: Record<string, any>) =>
          name === 'email_campaign_start_due' ? (db.rpcs.push({ name, args }), { data: answer, error: null }) : client.rpc(name, args),
      };
      const { host, calls, sleep } = fakeHost();
      const summary = await runCampaignEngine(wrapped as any, host, OPTIONS(sleep));
      expect(summary).toMatchObject({ started: 0, cancelledDue: 0, startFailures: failures });
      expect(calls).toEqual([]);
    }
  });

  it('S3: a person no longer mailable at the moment of sending is skipped by the claim and never reaches the mail service', async () => {
    const db = new FakeCampaignDb();
    const audience = people(4);
    db.addSending(audience);
    db.unmailable.add(audience[1].address);
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ accepted: 3, skippedAtClaim: 1 });
    expect(addressesSeen(calls)).not.toContain(audience[1].address);
  });

  it('S4: the rows the outbound rule refuses are noted "policy" BEFORE the call and are not in what is sent', async () => {
    const db = new FakeCampaignDb();
    const audience = people(4);
    const campaign = db.addSending(audience);
    const { host, calls, sleep, policyAsked } = fakeHost({ refused: (addresses) => addresses.filter((a) => a === audience[2].address) });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ policy: 1, accepted: 3 });
    expect(policyAsked).toEqual([audience.map((p) => p.address)]);
    const names = db.rpcs.map((r) => (r.name === 'email_campaign_note' ? `note:${r.args.p_outcome}` : r.name));
    expect(names.indexOf('note:policy')).toBeLessThan(names.indexOf('note:accepted'));
    expect(addressesSeen(calls)).not.toContain(audience[2].address);
    expect(db.rowsOf(campaign.id).find((s) => s.address === audience[2].address)).toMatchObject({ state: 'skipped', skip_reason: 'policy' });
  });

  it('S4: a failed policy lookup (the rule throws) refuses the whole group: nobody is mailed', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3));
    const { host, calls, sleep } = fakeHost({
      refused: () => {
        throw new Error('lookup failed');
      },
    });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ policy: 3, accepted: 0, calls: 0 });
    expect(calls).toEqual([]);
    expect(db.count('skipped')).toBe(3);
  });

  it('S4: a host without the rule answers none refused: everyone is sent', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3));
    const { host, sleep } = fakeHost();
    expect((await runCampaignEngine(db.client as any, host, OPTIONS(sleep))).accepted).toBe(3);
  });

  it('a definite refusal notes the group "refused" with the short code, never an address', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(2));
    const { host, answers, sleep } = fakeHost();
    answers.push('refuse');
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ refused: 2, accepted: 0 });
    const note = db.rpcs.find((r) => r.name === 'email_campaign_note');
    expect(note?.args).toMatchObject({ p_outcome: 'refused', p_error: 'validation_error', p_rows: null });
  });

  it('409 on the key: the rows are "unknown" and never tried under any other key', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(2));
    const { host, answers, calls, sleep } = fakeHost();
    answers.push('409');
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ unknown: 2, accepted: 0, calls: 1 });
    expect(calls).toHaveLength(1);
    expect(db.count('unknown')).toBe(2);
  });

  it('an accepted answer without exactly one id per message is noted "unknown", not accepted', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3));
    const { host, answers, sleep } = fakeHost();
    answers.push('bad_ids');
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ unknown: 3, accepted: 0 });
    expect(db.sends.every((s) => s.resend_email_id === null)).toBe(true);
  });
});

describe('S5: killed between the mail service\'s yes and our note', () => {
  it('the note fails after a yes: the run ends; the retry sends the very same group (same rows, same key, same bytes) and no new key', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(150));
    const { host, calls, clock, sleep } = fakeHost();
    db.failNotes.push('accepted');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'note_failed', calls: 1, accepted: 0 });
    expect(db.count('sending')).toBe(100);

    // A run within the five minutes does not touch the group in flight: it takes the next 50.
    clock.now += 60_000;
    const second = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(second).toMatchObject({ accepted: 50, retries: 0 });

    // After five minutes the same group comes back.
    clock.now += 5 * 60_000;
    const third = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(third).toMatchObject({ retries: 1, accepted: 100 });

    expect(calls).toHaveLength(3);
    expect(calls[2].key).toBe(calls[0].key);
    expect(calls[2].payload).toBe(calls[0].payload);
    // Distinct keys per address at the fake: exactly one each.
    const keysPerAddress = new Map<string, Set<string>>();
    for (const call of calls) for (const m of call.messages) keysPerAddress.set(m.to, (keysPerAddress.get(m.to) ?? new Set()).add(call.key));
    expect(keysPerAddress.size).toBe(150);
    expect([...keysPerAddress.values()].every((keys) => keys.size === 1)).toBe(true);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'sent')).toBe(true);
    expect(campaign.state).toBe('sent');
  });

  it('a run that dies inside the call (throws) leaves the group in flight with no note; the retry reuses the key', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(5));
    const { host, answers, calls, clock, sleep } = fakeHost();
    answers.push('throw');
    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', tryLater: 1 });
    expect(db.rpcs.some((r) => r.name === 'email_campaign_note')).toBe(false);
    clock.now += 6 * 60_000;
    await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(calls.map((c) => c.key)).toEqual([calls[0].key, calls[0].key]);
    expect(db.count('sent')).toBe(5);
  });
});

describe('S8: "stop the rest"', () => {
  it('a stop while the first group is in hand: that group goes, no further group of the campaign is sent', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(300));
    db.afterClaim = (self) => {
      self.stop(campaign.id);
      self.afterClaim = null;
    };
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ groups: 1, calls: 1, accepted: 100, ended: 'nothing_pending' });
    expect(calls).toHaveLength(1);
    expect(db.count('cancelled')).toBe(200);
    expect(campaign.state).toBe('stopped');
  });
});

describe('S11: bounded work and pace', () => {
  it('stops after the fixed number of groups (default 30)', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3300));
    const { host, calls, sleep } = fakeHost({ callMs: 1 });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ ended: 'groups', groups: 30, accepted: 3000 });
    expect(calls).toHaveLength(30);
  });

  it('stops claiming when about 40 seconds have passed', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3000));
    const { host, calls, sleep } = fakeHost({ callMs: 4_000 });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary.ended).toBe('time');
    expect(calls.length).toBe(10);
    expect(calls[calls.length - 1].at - calls[0].at).toBeLessThan(40_000);
  });

  it('at least 150 ms between the starts of two calls (under 10 a second)', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(1000));
    const { host, calls, sleep } = fakeHost({ callMs: 10 });
    await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(calls).toHaveLength(10);
    for (let i = 1; i < calls.length; i += 1) expect(calls[i].at - calls[i - 1].at).toBeGreaterThanOrEqual(150);
  });

  it('429 without a wait: no note, the group is left and the run ends; the next run sends the same group under the same key, once', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(120));
    const { host, answers, calls, clock, sleep } = fakeHost();
    answers.push('429');
    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', tryLater: 1, calls: 1 });
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_note')).toEqual([]);
    expect(db.count('sending')).toBe(100);
    clock.now += 6 * 60_000;
    const second = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(second).toMatchObject({ retries: 1, accepted: 120 });
    expect(calls[1].key).toBe(calls[0].key);
    expect(calls[1].payload).toBe(calls[0].payload);
    const seen = addressesSeen(calls.slice(1));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('429 with a long Retry-After: the run ends, nothing noted', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(10));
    const { host, answers, sleep } = fakeHost();
    answers.push({ status: '429', retryAfterSeconds: 60 });
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ ended: 'try_later', accepted: 0 });
    expect(db.count('sending')).toBe(10);
  });

  it('a claim that answers the daily limit ends the run', async () => {
    const db = new FakeCampaignDb();
    db.dailyLimit = 150;
    db.addSending(people(400));
    const { host, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ ended: 'daily_limit_reached', accepted: 150 });
  });

  it('a failing claim ends the run without sending', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3));
    const client = db.client;
    const broken = { ...client, rpc: async (name: string, args: any) => (name === 'email_campaign_claim' ? { data: null, error: { message: 'x' } } : client.rpc(name, args)) };
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(broken as any, host, OPTIONS(sleep));
    expect(summary.ended).toBe('claim_failed');
    expect(calls).toEqual([]);
  });
});

describe('release 5: after a "try later" the group is never sent again in the same run', () => {
  it('a short Retry-After that would fit: exactly ONE call for the group in this run; the group is left in flight for the stale re-claim, same key', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(10));
    const { host, answers, calls, clock, sleep, sleeps } = fakeHost();
    answers.push({ status: '429', retryAfterSeconds: 2 });
    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', tryLater: 1, calls: 1, accepted: 0 });
    expect(calls).toHaveLength(1);
    expect(sleeps).not.toContain(2000);
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_note')).toEqual([]);
    const held = db.rowsOf(campaign.id);
    expect(held.every((s) => s.state === 'sending' && s.key === calls[0].key)).toBe(true);

    // Within the five minutes the group in flight is not touched.
    clock.now += 60_000;
    const early = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(early).toMatchObject({ calls: 0, retries: 0 });
    expect(calls).toHaveLength(1);

    // Once stale: the same group under the same key and the same bytes, once.
    clock.now += 5 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, calls: 1, accepted: 10 });
    expect(calls.map((c) => c.key)).toEqual([calls[0].key, calls[0].key]);
    expect(calls[1].payload).toBe(calls[0].payload);
    expect(campaign.state).toBe('sent');
  });

  it('a person who leaves between the "try later" and the next run is not handed to the mail service again', async () => {
    const db = new FakeCampaignDb();
    const audience = people(5);
    const campaign = db.addSending(audience);
    const fake = fakeHost();
    fake.answers.push({ status: '429', retryAfterSeconds: 2 });
    const sendGroup = fake.host.campaignSender.sendGroup.bind(fake.host.campaignSender);
    fake.host.campaignSender.sendGroup = async (messages, key) => {
      const answer = await sendGroup(messages, key);
      // The person unsubscribes right after the mail service answered "try later".
      if (fake.calls.length === 1) db.unmailable.add(audience[1].address);
      return answer;
    };
    const { host, calls, clock, sleep } = fake;

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1 });
    expect(calls).toHaveLength(1);

    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, closedUnknown: 1, accepted: 4 });
    expect(addressesSeen(calls.slice(1))).not.toContain(audience[1].address);
    expect(calls[1].key).toBe(calls[0].key);
    const left = db.rowsOf(campaign.id).find((s) => s.address === audience[1].address);
    expect(left?.state).toBe('unknown');
  });

  it('a campaign stopped between the "try later" and the next run: the group is not sent again, it is noted unknown', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(5));
    const fake = fakeHost();
    fake.answers.push({ status: '429', retryAfterSeconds: 2 });
    const sendGroup = fake.host.campaignSender.sendGroup.bind(fake.host.campaignSender);
    fake.host.campaignSender.sendGroup = async (messages, key) => {
      const answer = await sendGroup(messages, key);
      if (fake.calls.length === 1) db.stop(campaign.id);
      return answer;
    };
    const { host, calls, clock, sleep } = fake;

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1 });
    expect(calls).toHaveLength(1);

    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, stoppedRetries: 1, calls: 0, unknown: 5 });
    expect(calls).toHaveLength(1);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'unknown')).toBe(true);
  });
});

describe('release 5: a re-claimed group under its old key, against the mail service\'s idempotency', () => {
  it('(i) "try later", one person unsubscribes, re-claim: the smaller group is a first delivery; the others are mailed exactly once, that person never', async () => {
    const db = new FakeCampaignDb();
    const audience = people(5);
    const campaign = db.addSending(audience);
    const { host, answers, calls, delivered, clock, sleep } = fakeHost();
    answers.push('429');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1, accepted: 0 });
    expect(delivered).toEqual([]);

    db.unmailable.add(audience[1].address);
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, closedUnknown: 1, calls: 1, accepted: 4, unknown: 0 });
    expect(calls[1].key).toBe(calls[0].key);
    expect(calls[1].payload).not.toBe(calls[0].payload);

    const mailed = delivered.map((d) => d.to);
    expect(mailed).not.toContain(audience[1].address);
    expect([...mailed].sort()).toEqual(audience.filter((_, i) => i !== 1).map((p) => p.address).sort());
    const rows = db.rowsOf(campaign.id);
    expect(rows.find((s) => s.address === audience[1].address)?.state).toBe('unknown');
    expect(rows.filter((s) => s.state === 'sent')).toHaveLength(4);
  });

  it('(ii) the first run dies after the service accepted (no note), one person unsubscribes, re-claim: a conflict; nobody is mailed again and the rows close as unknown', async () => {
    const db = new FakeCampaignDb();
    const audience = people(5);
    const campaign = db.addSending(audience);
    const { host, answers, calls, delivered, clock, sleep } = fakeHost();
    answers.push('accept_then_die');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1, accepted: 0 });
    expect(db.rpcs.some((r) => r.name === 'email_campaign_note')).toBe(false);
    expect(delivered).toHaveLength(5);

    db.unmailable.add(audience[1].address);
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, closedUnknown: 1, calls: 1, accepted: 0, unknown: 4 });
    expect(calls[1].key).toBe(calls[0].key);
    expect(calls[1].messages).toHaveLength(4);

    // Nobody mailed a second time: the deliveries are still the five of the first request.
    expect(delivered).toHaveLength(5);
    expect(new Set(delivered.map((d) => d.to)).size).toBe(5);
    const rows = db.rowsOf(campaign.id);
    expect(rows.every((s) => s.state === 'unknown' && s.resend_email_id === null)).toBe(true);

    // Never tried again: a later run finds nothing to send.
    clock.now += 6 * 60_000;
    const after = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(after).toMatchObject({ calls: 0, retries: 0, ended: 'nothing_pending' });
    expect(calls).toHaveLength(2);
  });

  it('(iii) the first run dies after the service accepted, nobody unsubscribes, re-claim: same key, same payload, the stored answer; nobody is mailed twice', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(5));
    const { host, answers, calls, delivered, clock, sleep } = fakeHost();
    answers.push('accept_then_die');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1, accepted: 0 });
    expect(delivered).toHaveLength(5);

    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, closedUnknown: 0, calls: 1, accepted: 5, unknown: 0 });
    expect(calls[1].key).toBe(calls[0].key);
    expect(calls[1].payload).toBe(calls[0].payload);

    expect(delivered).toHaveLength(5);
    expect(new Set(delivered.map((d) => d.to)).size).toBe(5);
    // The rows carry the ids of the first (and only) delivery.
    const firstIds = calls[0].messages.map((_, i) => `re_${calls[0].key.slice(-6)}_1_${i}`);
    expect(db.rowsOf(campaign.id).map((s) => s.resend_email_id).sort()).toEqual([...firstIds].sort());
    expect(campaign.state).toBe('sent');
  });
});

describe('ends without sending', () => {
  it('a readiness check that throws: nothing is started, claimed or sent', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(3));
    const due = db.addCampaign({ audience: people(2, 50), state: 'scheduled', scheduled_at: '2026-11-25T14:00:00.000Z' });
    const { host, calls, sleep } = fakeHost();
    host.campaignSender.ready = () => {
      throw new Error('the check itself fails');
    };
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(summary).toMatchObject({ configured: false, ended: 'not_configured', groups: 0, calls: 0 });
    expect(db.rpcs.map((r) => r.name)).toEqual(['email_campaign_abtest_decide']);
    expect(db.reads).toEqual([]);
    expect(calls).toEqual([]);
    expect(due.state).toBe('scheduled');
    expect(db.count('pending')).toBe(3);
  });

  for (const failure of ['error', 'throw'] as const) {
    it(`a read of the campaign's state that fails (${failure}) before the retried-group decision: the run ends, nothing is sent or noted`, async () => {
      const db = new FakeCampaignDb();
      const campaign = db.addSending(people(3));
      const { host, answers, calls, clock, sleep } = fakeHost();
      answers.push('429');
      expect((await runCampaignEngine(db.client as any, host, OPTIONS(sleep))).ended).toBe('try_later');
      const key = calls[0].key;
      const notesBefore = db.rpcs.filter((r) => r.name === 'email_campaign_note').length;

      const client = db.client;
      const broken = {
        ...client,
        // Only the read of the campaign's state fails; the read of its content would still work.
        from: (table: string) => {
          const chain = client.from(table);
          const maybeSingle = chain.maybeSingle;
          let columns = '';
          chain.select = (selected: string) => {
            columns = selected;
            return chain;
          };
          chain.maybeSingle = async () => {
            if (columns !== 'id, state') return maybeSingle();
            if (failure === 'throw') throw new Error('connection lost');
            return { data: null, error: { message: 'connection lost' } };
          };
          return chain;
        },
      };
      clock.now += 6 * 60_000;
      const summary = await runCampaignEngine(broken as any, host, OPTIONS(sleep));
      expect(summary).toMatchObject({ ended: 'content_failed', retries: 1, calls: 0 });
      expect(calls).toHaveLength(1);
      expect(db.rpcs.filter((r) => r.name === 'email_campaign_note')).toHaveLength(notesBefore);
      expect(db.rowsOf(campaign.id).every((s) => s.state === 'sending' && s.key === key)).toBe(true);
    });
  }
});

describe('a slow preparation: no call to the mail service that, with its note, could end past the route\'s 60 s', () => {
  it('the policy check takes 41 s: the mail service is not called, nothing is noted; the group comes back stale under its key and is sent once', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(150));
    let slowMs = 41_000;
    const fake = fakeHost({
      refused: () => {
        fake.clock.now += slowMs;
        slowMs = 0;
        return [];
      },
    });
    const { host, calls, clock, sleep } = fake;

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'no_time_to_send', groups: 1, calls: 0, accepted: 0 });
    expect(calls).toEqual([]);
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_note')).toEqual([]);
    const held = db.rowsOf(campaign.id).filter((s) => s.state === 'sending');
    expect(held).toHaveLength(100);
    const heldKey = held[0].key;
    expect(held.every((s) => s.key === heldKey)).toBe(true);

    // Within the five minutes the held group is not touched: the next run takes the other 50.
    clock.now += 60_000;
    const second = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(second).toMatchObject({ accepted: 50, retries: 0 });

    // Once stale, the same group under the same key, sent once.
    clock.now += 5 * 60_000;
    const third = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(third).toMatchObject({ retries: 1, accepted: 100, calls: 1 });
    expect(calls.map((c) => c.key)).toEqual([calls[0].key, heldKey]);
    const seen = addressesSeen(calls);
    expect(seen).toHaveLength(150);
    expect(new Set(seen).size).toBe(150);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'sent')).toBe(true);
    expect(campaign.state).toBe('sent');
  });

  it('a preparation that still leaves room for the call (15 s) and the note (5 s) is sent in the same run', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(10));
    const fake = fakeHost({
      refused: () => {
        fake.clock.now += 39_000;
        return [];
      },
    });
    const summary = await runCampaignEngine(db.client as any, fake.host, OPTIONS(fake.sleep));
    expect(summary).toMatchObject({ calls: 1, accepted: 10 });
  });

  it('the sender\'s own longer timeout counts, and a slow second group is not sent while the first is kept', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(150));
    let group = 0;
    const fake = fakeHost({
      refused: () => {
        group += 1;
        if (group === 2) fake.clock.now += 25_000;
        return [];
      },
    });
    fake.host.campaignSender.timeoutMs = 30_000;
    const summary = await runCampaignEngine(db.client as any, fake.host, OPTIONS(fake.sleep));
    // 25 s + 30 s + 5 s > 60 s: the second group is not sent (with the default 15 s it would have been).
    expect(summary).toMatchObject({ ended: 'no_time_to_send', groups: 2, calls: 1, accepted: 100 });
    expect(db.rowsOf(campaign.id).filter((s) => s.state === 'sending')).toHaveLength(50);
  });
});

describe('S10: headers, sender, links, tag', () => {
  it('every message carries both unsubscribe headers, the person\'s own links with the send id, and the campaign tag', async () => {
    const db = new FakeCampaignDb();
    const audience = people(3);
    const campaign = db.addSending(audience);
    const { host, calls, sleep } = fakeHost();
    await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    const rows = db.rowsOf(campaign.id);
    for (const message of calls[0].messages) {
      const row = rows.find((r) => r.address === message.to);
      expect(row).toBeTruthy();
      const oneClick = `${BASE}/api/boletin/baja?t=${row?.token}&s=${row?.id}`;
      expect(message.headers).toEqual({ 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
      expect(message.html).toContain(oneClick.replace(/&/g, '&amp;'));
      expect(message.html).toContain(`${BASE}/boletin/preferencias?t=${row?.token}&amp;s=${row?.id}`);
      expect(message.text).toContain(`${BASE}/boletin/preferencias?t=${row?.token}&s=${row?.id}`);
      expect(message.tags).toEqual([CAMPAIGN_TAG, { name: CAMPAIGN_ID_TAG_NAME, value: campaign.id }]);
      expect(JSON.stringify(message.tags)).not.toContain('@');
      expect(message.subject).toBe('Asunto inventado');
      // No other person's token or send id in this message.
      for (const other of rows.filter((r) => r.address !== message.to)) {
        expect(message.html).not.toContain(other.token);
        expect(message.html).not.toContain(other.id);
      }
    }
  });

  it('W2: the preview and a sent message are the same HTML apart from the per-person links', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(1));
    const { host } = fakeHost();
    const content = { subject: campaign.subject, previewLine: campaign.preheader, blocks: (campaign.content as any).blocks };
    const row = db.rowsOf(campaign.id)[0];
    const sent = await campaignMessage(host, campaign.id, content, { send_id: row.id, contact_id: row.contact_id, address: row.address, unsubscribe_token: row.token });
    const preview = await campaignPreview(host, content);
    expect(sent.html.split(row.token).join(PREVIEW_TOKEN).split(row.id).join(PREVIEW_SEND_ID)).toBe(preview.html);
    expect(sent.text.split(row.token).join(PREVIEW_TOKEN).split(row.id).join(PREVIEW_SEND_ID)).toBe(preview.text);
  });

  it('a message is the same bytes every time it is drawn (nothing random or time-dependent)', async () => {
    const { host } = fakeHost();
    const row = { send_id: '00000005-0000-4000-8000-000000000001', contact_id: 'c', address: 'persona.1@example.test', unsubscribe_token: '00000007-0000-4000-8000-000000000001' };
    const content = { subject: 'A', previewLine: 'B', blocks: [{ kind: 'text' as const, body: 'Hola' }] };
    const a = await campaignMessage(host, 'campana-1', content, row);
    const b = await campaignMessage(host, 'campana-1', content, row);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('content that cannot be drawn is never sent: the group is refused with content_invalid', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(2));
    campaign.content = { blocks: [{ kind: 'button', label: 'Sin enlace', link: '' }] };
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(calls).toEqual([]);
    expect(summary.refused).toBe(2);
    expect(db.rpcs.find((r) => r.name === 'email_campaign_note')?.args.p_error).toBe('content_invalid');
  });
});

describe('release 5: a retried group with a policy refusal is not sent, it closes whole as unknown (the stricter reading)', () => {
  it('daily limit 5, the first run dies after the service accepted five, one person is now policy-refused: the day still holds five and another campaign cannot deliver a sixth', async () => {
    const db = new FakeCampaignDb();
    db.dailyLimit = 5;
    const audience = people(5);
    const campaign = db.addSending(audience);
    const nowRefused = new Set<string>();
    const { host, answers, calls, delivered, clock, sleep } = fakeHost({ refused: (addresses) => addresses.filter((a) => nowRefused.has(a)) });
    answers.push('accept_then_die');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1, accepted: 0 });
    expect(delivered).toHaveLength(5);

    nowRefused.add(audience[2].address);
    const other = db.addSending(people(3, 10));
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, calls: 0, policy: 0, accepted: 0, unknown: 5, ended: 'daily_limit_reached' });
    expect(calls).toHaveLength(1);
    const rows = db.rowsOf(campaign.id);
    expect(rows.every((s) => s.state === 'unknown')).toBe(true);
    expect(rows.some((s) => s.state === 'skipped')).toBe(false);

    // The day's count still holds five: the other campaign delivers nothing.
    expect(delivered).toHaveLength(5);
    expect(db.rowsOf(other.id).every((s) => s.state === 'pending')).toBe(true);
    const again = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(again).toMatchObject({ calls: 0, ended: 'daily_limit_reached' });
    expect(delivered).toHaveLength(5);
  });

  it('the first request was refused with "try later", one person is now policy-refused: nothing is submitted, the whole group closes as unknown', async () => {
    const db = new FakeCampaignDb();
    const audience = people(5);
    const campaign = db.addSending(audience);
    const nowRefused = new Set<string>();
    const { host, answers, calls, delivered, clock, sleep } = fakeHost({ refused: (addresses) => addresses.filter((a) => nowRefused.has(a)) });
    answers.push('429');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1 });

    nowRefused.add(audience[3].address);
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, calls: 0, policy: 0, accepted: 0, unknown: 5 });
    expect(calls).toHaveLength(1);
    expect(delivered).toEqual([]);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'unknown')).toBe(true);
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_note').map((r) => r.args.p_outcome)).toEqual(['unknown']);
  });

  it('a retried group whose policy lookup fails: nothing is submitted, the whole group closes as unknown', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addSending(people(4));
    let lookupFails = false;
    const { host, answers, calls, delivered, clock, sleep } = fakeHost({
      refused: () => {
        if (lookupFails) throw new Error('lookup failed');
        return [];
      },
    });
    answers.push('429');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1 });

    lookupFails = true;
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, calls: 0, policy: 0, accepted: 0, unknown: 4 });
    expect(calls).toHaveLength(1);
    expect(delivered).toEqual([]);
    expect(db.rowsOf(campaign.id).every((s) => s.state === 'unknown')).toBe(true);
    expect(db.count('skipped')).toBe(0);
  });

  it('a fresh group with a policy refusal is unchanged (that person skipped, the others mailed), in the same run as a retried group that closes as unknown', async () => {
    const db = new FakeCampaignDb();
    const audience = people(3);
    const retried = db.addSending(audience);
    const nowRefused = new Set<string>();
    const { host, answers, calls, delivered, clock, sleep } = fakeHost({ refused: (addresses) => addresses.filter((a) => nowRefused.has(a)) });
    answers.push('429');

    const first = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(first).toMatchObject({ ended: 'try_later', calls: 1 });

    const freshAudience = people(4, 10);
    const fresh = db.addSending(freshAudience);
    nowRefused.add(audience[0].address);
    nowRefused.add(freshAudience[1].address);
    clock.now += 6 * 60_000;
    const later = await runCampaignEngine(db.client as any, host, OPTIONS(sleep));
    expect(later).toMatchObject({ retries: 1, calls: 1, policy: 1, accepted: 3, unknown: 3 });
    expect(db.rowsOf(retried.id).every((s) => s.state === 'unknown')).toBe(true);
    const freshRows = db.rowsOf(fresh.id);
    expect(freshRows.find((s) => s.address === freshAudience[1].address)).toMatchObject({ state: 'skipped', skip_reason: 'policy' });
    expect(freshRows.filter((s) => s.state === 'sent')).toHaveLength(3);
    expect(addressesSeen(calls.slice(1))).not.toContain(freshAudience[1].address);
    expect(delivered.map((d) => d.to).sort()).toEqual(freshAudience.filter((_, i) => i !== 1).map((p) => p.address).sort());
  });
});
