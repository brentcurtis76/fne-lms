// @vitest-environment node
/**
 * The sending engine, release 4 (the A/B test), with the in-memory model of the sending functions and the
 * recording fake of the group sender (`campaign-fakes.ts`). Scenario ids from SCENARIOS-correos-r4.md. Invented
 * people; no network. Time is the fake's stepping clock: nothing here waits.
 */
import { describe, expect, it } from 'vitest';
import { runCampaignEngine } from '../engine';
import { CAMPAIGN_ID_TAG_NAME, CAMPAIGN_TAG, campaignContent, campaignMessage } from '../campaign-message';
import { addressesSeen, BASE, CONTENT, FakeCampaignDb, fakeHost, people, PATHS } from './campaign-fakes';

const HOUR = 3600_000;

/** The text of a message's body without markup (to look for a block's words). */
const textOf = (call: { messages: { text: string }[] }) => call.messages.map((m) => m.text).join('\n');

describe('B5: each test slice gets its own version; headers, links and tags as A', () => {
  it('slice A: subject A, preview line A, body A; slice B: subject B, preview line B, body B', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addAbSending(people(40));
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, { sleep });
    // 10% of 40: 4 A, 4 B; the 32 of the rest wait for the decision (C1).
    expect(summary).toMatchObject({ accepted: 8, ended: 'nothing_pending' });
    const groupsA = calls.filter((c) => c.messages[0].subject === 'Asunto inventado');
    const groupsB = calls.filter((c) => c.messages[0].subject === 'Asunto B inventado');
    expect(groupsA.flatMap((c) => c.messages)).toHaveLength(4);
    expect(groupsB.flatMap((c) => c.messages)).toHaveLength(4);
    // One version per group.
    for (const c of calls) expect(new Set(c.messages.map((m) => m.subject)).size).toBe(1);
    expect(textOf(groupsA[0])).toContain('Novedades inventadas');
    expect(textOf(groupsA[0])).not.toContain('Otra versión inventada');
    expect(textOf(groupsB[0])).toContain('Otra versión inventada');
    expect(textOf(groupsB[0])).not.toContain('Novedades inventadas');
    expect(groupsB[0].messages[0].html).toContain('Línea B inventada');
    expect(groupsA[0].messages[0].html).toContain('Una línea inventada');
    // Each person's message carries both headers, their own links with the send id, and the tags.
    const rows = db.rowsOf(campaign.id);
    for (const c of calls) {
      for (const m of c.messages) {
        const row = rows.find((r) => r.address === m.to)!;
        expect(m.headers).toEqual({
          'List-Unsubscribe': `<${BASE}${PATHS.oneClick}?t=${row.token}&s=${row.id}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        });
        expect(m.html).toContain(`${BASE}${PATHS.preferencesPage}?t=${row.token}&amp;s=${row.id}`);
        expect(m.tags).toEqual([{ ...CAMPAIGN_TAG }, { name: CAMPAIGN_ID_TAG_NAME, value: campaign.id }]);
      }
    }
    // Every row of the test slices has its version and went out; nobody of the rest got anything.
    expect(rows.filter((r) => r.slice !== 'rest').every((r) => r.state === 'sent' && r.version)).toBe(true);
    expect(rows.filter((r) => r.slice === 'rest').every((r) => r.state === 'pending')).toBe(true);
  });

  it('"same body as A" (content_b null): version B goes out with subject B and A\'s body', async () => {
    const db = new FakeCampaignDb();
    db.addAbSending(people(20), { content_b: null });
    const { host, calls, sleep } = fakeHost();
    await runCampaignEngine(db.client as any, host, { sleep });
    const b = calls.filter((c) => c.messages[0].subject === 'Asunto B inventado');
    expect(b.flatMap((c) => c.messages)).toHaveLength(2);
    expect(textOf(b[0])).toContain('Novedades inventadas');
    expect(b[0].messages[0].html).toContain('Línea B inventada');
  });

  it('a version A message of an A/B campaign is byte for byte the message release 3 draws', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addAbSending(people(10));
    const { host, calls, sleep } = fakeHost();
    await runCampaignEngine(db.client as any, host, { sleep });
    const a = calls.find((c) => c.messages[0].subject === 'Asunto inventado')!;
    const row = db.rowsOf(campaign.id).find((r) => r.address === a.messages[0].to)!;
    const expected = await campaignMessage(host, campaign.id, campaignContent({ subject: campaign.subject, preheader: campaign.preheader, content: CONTENT }), {
      send_id: row.id,
      contact_id: row.contact_id,
      address: row.address,
      unsubscribe_token: row.token,
    });
    expect(a.messages[0]).toEqual(expected);
  });

  it('a B group of a campaign without a subject B is never sent (and never as A): refused version_b_missing', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addAbSending(people(20), { subject_b: null });
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, { sleep });
    expect(calls.flatMap((c) => c.messages).every((m) => m.subject === 'Asunto inventado')).toBe(true);
    expect(addressesSeen(calls)).toHaveLength(2);
    const bRows = db.rowsOf(campaign.id).filter((r) => r.slice === 'test_b');
    expect(bRows.every((r) => r.state === 'failed' && r.error === 'version_b_missing')).toBe(true);
    expect(addressesSeen(calls).some((a) => bRows.some((r) => r.address === a))).toBe(false);
    expect(summary.refused).toBe(2);
  });
});

describe('the decision on every timer run (C1, C4 at the engine, D1, D2)', () => {
  it('the decide call is made on every run, with the run\'s own clock, after the starts and before the first claim', async () => {
    const db = new FakeCampaignDb();
    db.addCampaign({ audience: people(2), state: 'scheduled', scheduled_at: '2026-11-25T14:59:00.000Z' });
    const { host, clock, sleep } = fakeHost();
    const at = new Date(clock.now).toISOString();
    await runCampaignEngine(db.client as any, host, { sleep });
    const names = db.rpcs.map((r) => r.name);
    const decide = names.indexOf('email_campaign_abtest_decide');
    expect(decide).toBeGreaterThan(names.indexOf('email_campaign_start_due'));
    expect(decide).toBeLessThan(names.indexOf('email_campaign_claim'));
    expect(names.filter((n) => n === 'email_campaign_abtest_decide')).toHaveLength(1);
    expect(db.rpcs[decide].args).toEqual({ p_now: at });
    // A fixed clock passed in is the clock the decision is asked with.
    const fixed = new Date('2026-12-01T10:00:00.000Z');
    await runCampaignEngine(db.client as any, host, { sleep, now: () => fixed });
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_abtest_decide').map((r) => r.args.p_now)).toEqual([at, fixed.toISOString()]);
  });

  it('a decide call that fails does not stop the run: it is reported and the run still claims and sends', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(5));
    db.failDecide = true;
    const { host, calls, sleep } = fakeHost();
    const summary = await runCampaignEngine(db.client as any, host, { sleep });
    expect(summary).toMatchObject({ decideFailed: true, decided: [], accepted: 5, ended: 'nothing_pending' });
    expect(addressesSeen(calls)).toHaveLength(5);
  });

  it('C1/D1/D2: the rest waits during the test and the wait; after the wait the run decides once and the rest gets only the winner', async () => {
    const db = new FakeCampaignDb();
    const audience = people(100);
    const campaign = db.addAbSending(audience, { wouldWin: { winner: 'B', how: 'clicks' } });
    const { host, calls, clock, sleep } = fakeHost();

    // The test goes out.
    const first = await runCampaignEngine(db.client as any, host, { sleep });
    expect(first).toMatchObject({ accepted: 20, decided: [] });
    const testAddresses = new Set(addressesSeen(calls));
    expect(testAddresses.size).toBe(20);

    // During the wait (3 hours later): nothing more goes out, nothing is decided.
    clock.now += 3 * HOUR;
    const waiting = await runCampaignEngine(db.client as any, host, { sleep });
    expect(waiting).toMatchObject({ accepted: 0, decided: [], ended: 'nothing_pending' });
    expect(addressesSeen(calls)).toHaveLength(20);

    // After the wait: one decision, then the rest (80) with B's subject and body only.
    clock.now += 2 * HOUR;
    const deciding = await runCampaignEngine(db.client as any, host, { sleep });
    expect(deciding.decided).toEqual([{ campaign_id: campaign.id, winner: 'B', how: 'clicks' }]);
    expect(deciding.accepted).toBe(80);
    const restCalls = calls.filter((c) => c.messages.some((m) => !testAddresses.has(m.to)));
    expect(restCalls.flatMap((c) => c.messages).every((m) => m.subject === 'Asunto B inventado' && m.text.includes('Otra versión inventada'))).toBe(true);

    // D2: nobody of a test slice got a second email; nobody got two; everybody got exactly one.
    const seen = addressesSeen(calls);
    expect(seen).toHaveLength(100);
    expect(new Set(seen).size).toBe(100);
    expect(campaign.state).toBe('sent');

    // A later run decides nothing again.
    const later = await runCampaignEngine(db.client as any, host, { sleep });
    expect(later.decided).toEqual([]);
    expect(addressesSeen(calls)).toHaveLength(100);
  });

  it('with the mail sender unavailable the run still decides, once, with its own clock; it starts, claims and sends nothing', async () => {
    const db = new FakeCampaignDb();
    const campaign = db.addAbSending(people(100), { wouldWin: { winner: 'B', how: 'clicks' } });
    const { host, calls, clock, sleep } = fakeHost();
    await runCampaignEngine(db.client as any, host, { sleep });
    expect(addressesSeen(calls)).toHaveLength(20);
    // A scheduled campaign that is due during the outage.
    const due = db.addCampaign({ audience: people(2, 200), state: 'scheduled', scheduled_at: '2026-11-25T16:00:00.000Z' });

    // The outage, after the wait: the sender is not configured.
    const down = fakeHost({ ready: false });
    down.clock.now = clock.now + 5 * HOUR;
    const at = new Date(down.clock.now).toISOString();
    db.rpcs = [];
    db.reads = [];
    const outage = await runCampaignEngine(db.client as any, down.host, { sleep: down.sleep });
    expect(outage).toMatchObject({
      configured: false,
      ended: 'not_configured',
      started: 0,
      groups: 0,
      calls: 0,
      accepted: 0,
      decideFailed: false,
      decided: [{ campaign_id: campaign.id, winner: 'B', how: 'clicks' }],
    });
    expect(db.rpcs).toEqual([{ name: 'email_campaign_abtest_decide', args: { p_now: at } }]);
    expect(db.reads).toEqual([]);
    expect(down.calls).toEqual([]);
    expect(due.state).toBe('scheduled');
    expect(db.rowsOf(campaign.id).filter((r) => r.slice === 'rest').every((r) => r.state === 'pending')).toBe(true);
    expect(addressesSeen(calls)).toHaveLength(20);

    // Back up: the run does not decide again; the rest gets only the winner.
    clock.now = down.clock.now;
    const before = calls.length;
    const back = await runCampaignEngine(db.client as any, host, { sleep });
    expect(back.decided).toEqual([]);
    expect(db.rpcs.filter((r) => r.name === 'email_campaign_abtest_decide')).toHaveLength(2);
    const dueAddresses = new Set(due.audience.map((p) => p.address));
    const rest = calls.slice(before).flatMap((c) => c.messages).filter((m) => !dueAddresses.has(m.to));
    expect(rest).toHaveLength(80);
    expect(rest.every((m) => m.subject === 'Asunto B inventado')).toBe(true);
    const seen = addressesSeen(calls).filter((a) => !dueAddresses.has(a));
    expect(seen).toHaveLength(100);
    expect(new Set(seen).size).toBe(100);
  });

  it('with the mail sender unavailable a failed decide call is reported, asked once, and nothing else is done', async () => {
    const db = new FakeCampaignDb();
    db.addSending(people(5));
    db.failDecide = true;
    const { host, calls, sleep } = fakeHost({ ready: false });
    const summary = await runCampaignEngine(db.client as any, host, { sleep });
    expect(summary).toMatchObject({ configured: false, ended: 'not_configured', decideFailed: true, decided: [], calls: 0 });
    expect(db.rpcs.map((r) => r.name)).toEqual(['email_campaign_abtest_decide']);
    expect(db.reads).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('a normal run (sender ready) calls decide exactly once, also when there is nothing to send', async () => {
    for (const fill of [(db: FakeCampaignDb) => db.addAbSending(people(40)), (_db: FakeCampaignDb) => undefined]) {
      const db = new FakeCampaignDb();
      fill(db);
      const { host, sleep } = fakeHost();
      const summary = await runCampaignEngine(db.client as any, host, { sleep });
      expect(summary.configured).toBe(true);
      expect(db.rpcs.filter((r) => r.name === 'email_campaign_abtest_decide')).toHaveLength(1);
    }
  });
});

describe('point 3: a due scheduled A/B campaign too small for A/B', () => {
  it('stays scheduled, nothing is sent, and the run names the refusal once', async () => {
    const db = new FakeCampaignDb();
    const small = db.addCampaign({ audience: people(1), state: 'scheduled', scheduled_at: '2026-11-25T14:00:00.000Z', abtest_on: true, subject_b: 'Asunto B inventado' });
    const { host, calls, sleep } = fakeHost();
    for (let run = 0; run < 2; run += 1) {
      const summary = await runCampaignEngine(db.client as any, host, { sleep });
      expect(summary).toMatchObject({ started: 0, startFailures: 1, abTooSmall: [small.id] });
      expect(small.state).toBe('scheduled');
      expect(db.rowsOf(small.id)).toEqual([]);
    }
    expect(calls).toEqual([]);
  });
});

describe('point 4 (D5, D6): a retried group', () => {
  async function leftInFlight(abtest: boolean) {
    const db = new FakeCampaignDb();
    const campaign = abtest ? db.addAbSending(people(30)) : db.addSending(people(3));
    const { host, calls, answers, clock, sleep } = fakeHost();
    answers.push('429');
    const first = await runCampaignEngine(db.client as any, host, { sleep });
    expect(first.ended).toBe('try_later');
    expect(calls).toHaveLength(1);
    return { db, campaign, host, calls, clock, sleep, key: calls[0].key };
  }

  it('of a campaign that was stopped: the mail service is not called again; the rows are noted unknown, not sent and not failed', async () => {
    for (const abtest of [false, true]) {
      const { db, campaign, host, calls, clock, sleep, key } = await leftInFlight(abtest);
      db.stop(campaign.id);
      clock.now += 6 * 60_000;
      const summary = await runCampaignEngine(db.client as any, host, { sleep });
      expect(summary).toMatchObject({ retries: 1, stoppedRetries: 1, calls: 0 });
      expect(calls).toHaveLength(1);
      const group = db.rowsOf(campaign.id).filter((r) => r.key === key);
      expect(group.length).toBeGreaterThan(0);
      expect(group.every((r) => r.state === 'unknown')).toBe(true);
      const note = db.rpcs.find((r) => r.name === 'email_campaign_note' && r.args.p_batch_key === key);
      expect(note?.args).toMatchObject({ p_outcome: 'unknown', p_rows: null });
      // No decision after a stop, and nothing else goes out.
      expect(summary.decided).toEqual([]);
      expect(db.rowsOf(campaign.id).filter((r) => r.state === 'sent')).toEqual([]);
    }
  });

  it('of a campaign still going out: sent again with the same rows and the same key, as release 3', async () => {
    for (const abtest of [false, true]) {
      const { db, campaign, host, calls, clock, sleep, key } = await leftInFlight(abtest);
      clock.now += 6 * 60_000;
      const summary = await runCampaignEngine(db.client as any, host, { sleep });
      expect(summary.retries).toBe(1);
      expect(summary.stoppedRetries).toBe(0);
      expect(calls[1].key).toBe(key);
      expect(calls[1].payload).toBe(calls[0].payload);
      expect(db.rowsOf(campaign.id).filter((r) => r.key === key).every((r) => r.state === 'sent')).toBe(true);
    }
  });
});
