/**
 * Correos release 3: the proof of the sending engine against a REAL local database (stand "correos" only).
 *
 *   npx tsx scripts/correos/prueba-envio.ts <the stand's ci.env> <summary.json>
 *
 * It refuses any database but the local stand "correos" (API http://127.0.0.1:57721, database 127.0.0.1:57722),
 * uses the stand's service-role key, and an IN-PROCESS fake mail service (nothing leaves this process: no mail of
 * any kind, no network but the local stand). Every person is invented (`@correos-prueba.invalid`). It shows what
 * the pgTAP tests could not (they run in one session):
 *
 *   1. S1: 12,000 contacts on two lists (2,000 on both); the engine run again and again until done: the fake holds
 *      exactly 12,000 messages, no address twice, every row sent with its key and id;
 *      (a) the same with TWO engine runs started together on two clients, repeatedly;
 *      (b) with a run that dies after the fake's yes and before the note: the fake has seen that key twice and no
 *          other key for those rows.
 *   2. Two claims at the same moment on two database connections never return the same row; with a daily limit of
 *      N the two together never pass N (three rounds, three days).
 *   3. A webhook event arriving while its Resend id is being saved (one connection notes `accepted`, the other
 *      calls the event function at the same moment), 100 times: applied exactly once, never lost.
 *   4. The same svix id sent twice at the same moment, 100 times: one `applied`, one `repeat`.
 *   5. S7 (clock passed in): 23:59 and 00:01 Chile time, two campaigns, oldest first. S9: not before T, started
 *      by a run at T plus one minute. S6: a group left for 12 hours (and stale) closes as unknown and the campaign ends.
 *
 * The summary holds counts only. The stand is left with this run's invented rows (named in the summary) and the
 * daily limit it had before; the stand is meant to be removed after the proof (`ground.sh down`).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { runCampaignEngine, type EngineSummary } from '../../lib/correos/engine';
import type { Brand, CampaignGroupResult, CampaignHost, CampaignMessage } from '../../lib/correos/types';

const ALLOWED_API = 'http://127.0.0.1:57721';
const ALLOWED_DB_HOST = '127.0.0.1';
const ALLOWED_DB_PORT = '57722';

// ---------------------------------------------------------------------------------------------------------
// Where: the local stand only
// ---------------------------------------------------------------------------------------------------------

const [envPath, summaryPath] = process.argv.slice(2);
if (!envPath || !summaryPath || !/ground-correos\/ci\.env$/.test(envPath)) {
  console.error('Usage: npx tsx scripts/correos/prueba-envio.ts <ground-correos/ci.env> <summary.json>');
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(envPath, 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
);
const API = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const DB_URL = env.SUPABASE_DB_URL;
const dbUrl = (() => {
  try {
    return new URL(DB_URL);
  } catch {
    return null;
  }
})();
if (API !== ALLOWED_API || !dbUrl || dbUrl.hostname !== ALLOWED_DB_HOST || dbUrl.port !== ALLOWED_DB_PORT || !SERVICE_KEY) {
  console.error('Refusing: this proof runs only against the local stand "correos" (127.0.0.1:57721 / :57722).');
  process.exit(2);
}

// ---------------------------------------------------------------------------------------------------------
// The in-process fake mail service, the brand, the host
// ---------------------------------------------------------------------------------------------------------

const BRAND: Brand = {
  name: 'Colegio Prueba',
  logo: { url: 'https://prueba.example.test/logo.png', description: 'Logo inventado', width: 120, height: 40 },
  accentColor: '#1a7f5a',
  onAccentColor: '#ffffff',
  textColor: '#222222',
  mutedTextColor: '#666666',
  pageBackgroundColor: '#f4f4f4',
  sheetBackgroundColor: '#ffffff',
  ruleColor: '#dddddd',
  fontStack: 'Arial, sans-serif',
  footerLines: ['Colegio Prueba (inventado)', 'Dirección inventada'],
  sender: { name: 'Boletín Prueba', address: 'boletin@prueba.example.test' },
  language: 'es',
};
const PATHS = { confirmPage: '/boletin/confirmar', preferencesPage: '/boletin/preferencias', oneClick: '/api/boletin/baja' };

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** Behaves as Resend does with an idempotency key: the same key and payload give the first answer again. */
class FakeMail {
  byKey = new Map<string, { hash: string; ids: string[]; addresses: string[] }>();
  callsPerKey = new Map<string, number>();
  calls = 0;
  conflicts = 0;
  withoutHeaders = 0;
  withoutTag = 0;
  answer: (key: string) => 'normal' | 'try_later' = () => 'normal';
  constructor(private label: string) {}

  async sendGroup(messages: CampaignMessage[], key: string): Promise<CampaignGroupResult> {
    this.calls += 1;
    this.callsPerKey.set(key, (this.callsPerKey.get(key) ?? 0) + 1);
    if (this.answer(key) === 'try_later') return { status: 'try_later' };
    const hash = sha(JSON.stringify(messages));
    const held = this.byKey.get(key);
    if (held) {
      if (held.hash === hash) return { status: 'accepted', ids: held.ids };
      this.conflicts += 1;
      return { status: 'conflict' };
    }
    for (const m of messages) {
      if (!m.headers['List-Unsubscribe'] || m.headers['List-Unsubscribe-Post'] !== 'List-Unsubscribe=One-Click') this.withoutHeaders += 1;
      if (!m.tags.some((t) => t.name === 'correos' && t.value === 'campana')) this.withoutTag += 1;
    }
    const ids = messages.map((_, i) => `re_${this.label}_${key.slice(-16)}_${i}`);
    this.byKey.set(key, { hash, ids, addresses: messages.map((m) => m.to) });
    return { status: 'accepted', ids };
  }

  /** Every message the service holds (one per accepted key and position). */
  addresses(): string[] {
    return [...this.byKey.values()].flatMap((v) => v.addresses);
  }

  keysPerAddress(): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>();
    for (const [key, v] of this.byKey) for (const a of v.addresses) map.set(a, (map.get(a) ?? new Set()).add(key));
    return map;
  }
}

function hostFor(mail: FakeMail, now: () => Date): CampaignHost {
  return {
    brand: BRAND,
    baseUrl: 'https://prueba.example.test',
    paths: PATHS,
    campaignSender: { ready: () => true, sendGroup: (messages, key) => mail.sendGroup(messages, key) },
    refusedAddresses: async () => [],
    now,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------------------------------------

const clientA = createClient(API, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const clientB = createClient(API, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = new pg.Client({ connectionString: DB_URL });
const connA = new pg.Client({ connectionString: DB_URL });
const connB = new pg.Client({ connectionString: DB_URL });

const RUN = Date.now().toString(36);
const summary: Record<string, unknown> = { run: RUN, startedAt: new Date().toISOString(), steps: {} };
const steps = summary.steps as Record<string, unknown>;
const failures: string[] = [];

function check(step: string, name: string, ok: boolean) {
  if (!ok) failures.push(`${step}: ${name}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}: ${name}`);
}

async function rpcA(name: string, args: Record<string, unknown>) {
  const { data, error } = await clientA.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return data as any;
}

/** A function called on one pg connection as the service role. */
async function fn(conn: pg.Client, sql: string, params: unknown[]) {
  const result = await conn.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : null;
}

// ---------------------------------------------------------------------------------------------------------
// Invented people, lists, campaigns
// ---------------------------------------------------------------------------------------------------------

let actor = '';
const address = (n: number) => `persona.${String(n).padStart(5, '0')}.${RUN}@correos-prueba.invalid`;

async function addPeople(listId: string, from: number, count: number) {
  const rows = Array.from({ length: count }, (_, i) => ({ email: address(from + i) }));
  const result = await admin.query(
    `select public.email_add_contacts($1::jsonb, $2::uuid[], 'manual', 'manual_verified', 'Prueba local inventada', now(), null, $3::uuid) as r`,
    [JSON.stringify(rows), [listId], actor]
  );
  return result.rows[0].r;
}

async function makeList(label: string): Promise<string> {
  const result = await admin.query(`insert into public.email_lists (name, is_public) values ($1, false) returning id`, [`Prueba envío ${label} ${RUN}`]);
  return result.rows[0].id;
}

async function makeCampaign(label: string, lists: string[]): Promise<string> {
  const content = {
    blocks: [
      { kind: 'text', title: `Prueba ${label}`, body: 'Un texto **inventado** con [un enlace](https://prueba.example.test/x).' },
      { kind: 'button', label: 'Ver más', link: 'https://prueba.example.test/mas' },
    ],
  };
  const result = await admin.query(
    `insert into public.email_campaigns (subject, preheader, content, target_list_ids) values ($1, $2, $3::jsonb, $4::uuid[]) returning id`,
    [`Asunto inventado ${label}`, 'Línea inventada', JSON.stringify(content), lists]
  );
  return result.rows[0].id;
}

async function rowsOf(campaignId: string) {
  const result = await admin.query(
    `select s.id, s.contact_id, s.state, s.provider_batch_key, s.resend_email_id, s.first_try_at, c.email
       from public.email_campaign_sends s join public.email_contacts c on c.id = s.contact_id
      where s.campaign_id = $1`,
    [campaignId]
  );
  return result.rows as { id: string; contact_id: string; state: string; provider_batch_key: string | null; resend_email_id: string | null; first_try_at: Date | null; email: string }[];
}

async function campaignState(id: string): Promise<string> {
  return (await admin.query(`select state from public.email_campaigns where id = $1`, [id])).rows[0].state;
}

async function nothingInFlight(): Promise<boolean> {
  const r = await admin.query(`select count(*)::int n from public.email_campaign_sends where state = 'sending'`);
  return r.rows[0].n === 0;
}

/** Run the engine (on one client, or two at once) until a run finds nothing pending. */
async function runUntilDone(clients: any[], mail: FakeMail, now: () => Date, maxRounds = 200) {
  const ends: Record<string, number> = {};
  let runs = 0;
  for (let round = 0; round < maxRounds; round += 1) {
    const results: EngineSummary[] = await Promise.all(clients.map((client) => runCampaignEngine(client, hostFor(mail, now))));
    runs += results.length;
    for (const r of results) ends[r.ended] = (ends[r.ended] ?? 0) + 1;
    if (results.every((r) => r.ended === 'nothing_pending') && (await nothingInFlight())) break;
  }
  return { runs, ends };
}

/** S1's checks for one campaign of 12,000. */
async function checkTwelveThousand(step: string, campaignId: string, mail: FakeMail) {
  const rows = await rowsOf(campaignId);
  const seen = mail.addresses();
  const distinct = new Set(seen);
  const held = new Map<string, { key: string; id: string }>();
  for (const [key, v] of mail.byKey) v.addresses.forEach((a, i) => held.set(a, { key, id: v.ids[i] }));
  const everyRowMatches = rows.every((r) => {
    const h = held.get(r.email);
    return r.state === 'sent' && h && h.key === r.provider_batch_key && h.id === r.resend_email_id;
  });
  const report = await rpcA('email_campaign_report', { p_campaign_id: campaignId, p_now: new Date().toISOString() });
  const keysPerAddress = mail.keysPerAddress();
  const out = {
    rows: rows.length,
    distinctPeople: new Set(rows.map((r) => r.contact_id)).size,
    rowsSent: rows.filter((r) => r.state === 'sent').length,
    fakeMessages: seen.length,
    fakeDistinctAddresses: distinct.size,
    fakeKeys: mail.byKey.size,
    fakeCalls: mail.calls,
    fakeConflicts: mail.conflicts,
    addressesUnderMoreThanOneKey: [...keysPerAddress.values()].filter((k) => k.size > 1).length,
    messagesWithoutBothHeaders: mail.withoutHeaders,
    messagesWithoutTag: mail.withoutTag,
    campaignState: await campaignState(campaignId),
    report: { people: report.counts.people, sent: report.counts.sent, waiting: report.counts.waiting, in_flight: report.counts.in_flight, failed: report.counts.failed, unknown: report.counts.unknown },
  };
  check(step, 'the campaign has 12,000 rows, one per person', out.rows === 12000 && out.distinctPeople === 12000);
  check(step, 'the fake holds exactly 12,000 messages, no address twice', out.fakeMessages === 12000 && out.fakeDistinctAddresses === 12000);
  check(step, 'every row is sent with its group key and the id the fake gave', out.rowsSent === 12000 && everyRowMatches);
  check(step, 'no address under two keys, no conflict', out.addressesUnderMoreThanOneKey === 0 && out.fakeConflicts === 0);
  check(step, 'every message carries both unsubscribe headers and the campaign tag', out.messagesWithoutBothHeaders === 0 && out.messagesWithoutTag === 0);
  check(step, 'the report equals the rows and the campaign is sent', out.report.sent === 12000 && out.report.people === 12000 && out.campaignState === 'sent');
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------------------------------------

async function step1(listA: string, listB: string) {
  const at = () => new Date();

  // S1: one engine at a time, again and again.
  {
    const id = await makeCampaign('S1', [listA, listB]);
    const audience = await rpcA('email_campaign_audience_count', { p_list_ids: [listA, listB], p_now: at().toISOString() });
    const started = await rpcA('email_campaign_start', { p_campaign_id: id, p_now: at().toISOString() });
    await admin.query('analyze public.email_campaign_sends');
    check('S1', 'W4/S2: the number before the start equals the people the start fixed (12,000, the 2,000 on both lists once)', audience === 12000 && started.people === 12000);
    const mail = new FakeMail('s1');
    const t0 = Date.now();
    const runs = await runUntilDone([clientA], mail, at);
    steps.S1 = { ...(await checkTwelveThousand('S1', id, mail)), ...runs, seconds: Math.round((Date.now() - t0) / 1000) };
  }

  // S1 (a): two engine runs started together on two clients, repeatedly.
  {
    const id = await makeCampaign('S1a', [listA, listB]);
    await rpcA('email_campaign_start', { p_campaign_id: id, p_now: at().toISOString() });
    await admin.query('analyze public.email_campaign_sends');
    const mail = new FakeMail('s1a');
    const t0 = Date.now();
    const runs = await runUntilDone([clientA, clientB], mail, at);
    steps.S1a = { ...(await checkTwelveThousand('S1a', id, mail)), ...runs, seconds: Math.round((Date.now() - t0) / 1000) };
  }

  // S1 (b): a run dies after the fake's yes and before the note; later runs finish the work.
  {
    const id = await makeCampaign('S1b', [listA, listB]);
    await rpcA('email_campaign_start', { p_campaign_id: id, p_now: at().toISOString() });
    await admin.query('analyze public.email_campaign_sends');
    const mail = new FakeMail('s1b');
    let offset = 0;
    const clock = () => new Date(Date.now() + offset);
    let accepted = 0;
    let deadKey = '';
    const dying = {
      from: (table: string) => clientA.from(table),
      rpc: (name: string, args: Record<string, any>) => {
        if (name === 'email_campaign_note' && args.p_outcome === 'accepted') {
          accepted += 1;
          if (accepted === 3) {
            deadKey = args.p_batch_key;
            throw new Error('the run dies here, after the yes and before the note');
          }
        }
        return clientA.rpc(name, args);
      },
    };
    const t0 = Date.now();
    const first = await runCampaignEngine(dying as any, hostFor(mail, clock));
    const inFlightAfterDeath = (await admin.query(`select count(*)::int n from public.email_campaign_sends where campaign_id = $1 and state = 'sending'`, [id])).rows[0].n;
    // Other runs go on (the dead group is not stale yet), then the clock passes the five minutes.
    const before = await runUntilDone([clientA, clientB], mail, clock, 3);
    offset = 6 * 60_000;
    const after = await runUntilDone([clientA, clientB], mail, clock);
    const deadAddresses = mail.byKey.get(deadKey)?.addresses ?? [];
    const keysPerAddress = mail.keysPerAddress();
    const out = {
      ...(await checkTwelveThousand('S1b', id, mail)),
      firstRunEnded: first.ended,
      inFlightAfterDeath,
      deadKeyCalls: mail.callsPerKey.get(deadKey) ?? 0,
      deadGroupSize: deadAddresses.length,
      deadGroupAddressesUnderAnotherKey: deadAddresses.filter((a) => (keysPerAddress.get(a)?.size ?? 0) !== 1).length,
      runsBeforeStale: before.runs,
      runsAfterStale: after.runs,
      seconds: Math.round((Date.now() - t0) / 1000),
    };
    check('S1b', 'the dying run ended at the note and left its group in flight', first.ended === 'note_failed' && inFlightAfterDeath === 100);
    check('S1b/S5', 'the fake has seen the dead group\'s key twice and no other key for those rows', out.deadKeyCalls === 2 && out.deadGroupSize === 100 && out.deadGroupAddressesUnderAnotherKey === 0);
    steps.S1b = out;
  }
}

async function step2(listC: string) {
  const id = await makeCampaign('claims', [listC]);
  const startAt = '2026-12-10T12:00:00.000Z';
  const started = await rpcA('email_campaign_start', { p_campaign_id: id, p_now: startAt });
  await admin.query('analyze public.email_campaign_sends');
  const N = 250;
  await rpcA('email_settings_set_daily_limit', { p_daily_limit: N, p_now: startAt });
  const rounds: unknown[] = [];
  const allKeys: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  for (const day of ['2026-12-10T15:00:00.000Z', '2026-12-11T15:00:00.000Z', '2026-12-12T15:00:00.000Z']) {
    let total = 0;
    let groupsA = 0;
    let groupsB = 0;
    let lastOutcomes: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const claim = (conn: pg.Client) => fn(conn, `select public.email_campaign_claim($1::timestamptz, 100, '5 minutes'::interval)`, [day]);
      const [a, b]: any[] = await Promise.all([claim(connA), claim(connB)]);
      for (const [answer, who] of [[a, 'A'], [b, 'B']] as const) {
        if (answer.outcome !== 'group') continue;
        if (who === 'A') groupsA += 1;
        else groupsB += 1;
        allKeys.push(answer.batch_key);
        for (const row of answer.rows) {
          if (seen.has(row.send_id)) duplicates += 1;
          seen.add(row.send_id);
          total += 1;
        }
      }
      lastOutcomes = [a.outcome, b.outcome];
      if (a.outcome !== 'group' && b.outcome !== 'group') break;
    }
    rounds.push({ day: day.slice(0, 10), claimed: total, groupsA, groupsB, lastOutcomes });
    check('claims', `${day.slice(0, 10)}: the two connections together claimed exactly the limit N=${N}`, total === N);
    check('claims', `${day.slice(0, 10)}: both connections were handed groups and the last answer is the daily limit`, groupsA > 0 && groupsB > 0 && lastOutcomes.includes('daily_limit_reached'));
  }
  check('claims', 'two claims at the same moment never returned the same row', duplicates === 0);
  // Close what was claimed (unknown) and stop the rest, so nothing is left in flight for the next steps.
  for (const key of allKeys) await rpcA('email_campaign_note', { p_batch_key: key, p_outcome: 'unknown', p_rows: null, p_error: null, p_now: '2026-12-12T16:00:00.000Z' });
  const stop = await rpcA('email_campaign_stop', { p_campaign_id: id, p_now: '2026-12-12T16:00:00.000Z' });
  steps.claims = { people: started.people, dailyLimit: N, rounds, duplicates, distinctRowsClaimed: seen.size, stoppedAfter: stop.cancelled };
}

async function step3(listD: string) {
  const id = await makeCampaign('race', [listD]);
  const day = '2026-12-13T15:00:00.000Z';
  await rpcA('email_settings_set_daily_limit', { p_daily_limit: 100000, p_now: day });
  const started = await rpcA('email_campaign_start', { p_campaign_id: id, p_now: '2026-12-13T12:00:00.000Z' });
  let applied = 0;
  let kept = 0;
  let lost = 0;
  let appliedTwiceOrWrong = 0;
  const firstRows: string[] = [];
  for (let r = 0; r < 100; r += 1) {
    const claim: any = await fn(connA, `select public.email_campaign_claim($1::timestamptz, 2, '5 minutes'::interval)`, [day]);
    if (claim.outcome !== 'group') break;
    const rows = claim.rows.map((row: any, i: number) => ({ send_id: row.send_id, resend_email_id: `re_race_${RUN}_${r}_${i}` }));
    const target = rows[0];
    firstRows.push(target.send_id);
    const svix = `msg_race_${RUN}_${r}`;
    const [note, event]: any[] = await Promise.all([
      fn(connA, `select public.email_campaign_note($1, 'accepted', $2::jsonb, null, $3::timestamptz)`, [claim.batch_key, JSON.stringify(rows), day]),
      fn(connB, `select public.email_campaign_webhook_event($1, 'delivered', $2, $3::timestamptz, '{}'::jsonb, null, $3::timestamptz)`, [svix, target.resend_email_id, day]),
    ]);
    if (event.outcome === 'applied') applied += 1;
    else if (event.outcome === 'kept') kept += 1;
    const check1 = await admin.query(
      `select e.applied_at, e.send_id, s.delivered_at from public.email_webhook_events e join public.email_campaign_sends s on s.id = $2 where e.svix_id = $1`,
      [svix, target.send_id]
    );
    const row = check1.rows[0];
    if (!row || !row.applied_at || !row.delivered_at) lost += 1;
    else if (row.send_id !== target.send_id) appliedTwiceOrWrong += 1;
    if (event.outcome === 'kept' && note.events_applied !== 1) appliedTwiceOrWrong += 1;
    if (event.outcome === 'applied' && note.events_applied !== 0) appliedTwiceOrWrong += 1;
  }
  check('race', '100 events raced against the note that saves their id: every one applied exactly once, none lost', applied + kept === 100 && lost === 0 && appliedTwiceOrWrong === 0);
  steps.race = { people: started.people, rounds: applied + kept, appliedDirectly: applied, keptThenAppliedByTheNote: kept, lost, appliedTwiceOrWrong, campaignState: await campaignState(id) };
  return firstRows;
}

async function step4(sendIds: string[]) {
  const ids = (await admin.query(`select id, resend_email_id from public.email_campaign_sends where id = any($1::uuid[])`, [sendIds])).rows;
  let pairsOk = 0;
  const outcomes: Record<string, number> = {};
  for (let r = 0; r < ids.length; r += 1) {
    const svix = `msg_twice_${RUN}_${r}`;
    const call = (conn: pg.Client) =>
      fn(conn, `select public.email_campaign_webhook_event($1, 'opened', $2, $3::timestamptz, '{}'::jsonb, null, $3::timestamptz)`, [svix, ids[r].resend_email_id, '2026-12-13T16:00:00.000Z']);
    const [a, b]: any[] = await Promise.all([call(connA), call(connB)]);
    const pair = [a.outcome, b.outcome].sort().join('+');
    outcomes[pair] = (outcomes[pair] ?? 0) + 1;
    if (pair === 'applied+repeat') pairsOk += 1;
  }
  const stored = (await admin.query(`select count(*)::int n from public.email_webhook_events where svix_id like $1`, [`msg_twice_${RUN}_%`])).rows[0].n;
  check('twice', `the same svix id twice at the same moment: one applied, one repeat (${ids.length} times), one event stored each`, pairsOk === ids.length && ids.length === 100 && stored === 100);
  steps.twice = { rounds: ids.length, outcomes, eventsStored: stored };
}

const chileFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const chile = (iso: string) => chileFormat.format(new Date(iso)).replace(',', '');

async function step5(lists: { e: string; f: string; g: string; h: string }) {
  const fixed = (iso: string) => () => new Date(iso);

  // S7: the daily limit across midnight in Chile, two campaigns, oldest first.
  {
    const before = '2026-12-16T02:59:00.000Z';
    const after = '2026-12-16T03:01:00.000Z';
    check('S7', 'the clock: 02:59Z is 23:59 of 15 Dec and 03:01Z is 00:01 of 16 Dec in Chile', chile(before) === '2026-12-15 23:59' && chile(after) === '2026-12-16 00:01');
    const N = 30;
    await rpcA('email_settings_set_daily_limit', { p_daily_limit: N, p_now: before });
    const e1 = await makeCampaign('S7-1', [lists.e]);
    const e2 = await makeCampaign('S7-2', [lists.f]);
    await rpcA('email_campaign_start', { p_campaign_id: e1, p_now: '2026-12-15T20:00:00.000Z' });
    await rpcA('email_campaign_start', { p_campaign_id: e2, p_now: '2026-12-15T20:01:00.000Z' });
    const mail = new FakeMail('s7');
    const r1 = await runCampaignEngine(clientA as any, hostFor(mail, fixed(before)));
    const r2 = await runCampaignEngine(clientA as any, hostFor(mail, fixed('2026-12-16T02:59:40.000Z')));
    const r3 = await runCampaignEngine(clientA as any, hostFor(mail, fixed(after)));
    const r4 = await runCampaignEngine(clientA as any, hostFor(mail, fixed('2026-12-17T03:01:00.000Z')));
    const days = (
      await admin.query(
        `select to_char(first_try_at at time zone 'America/Santiago', 'YYYY-MM-DD') d, campaign_id = $1 as first, count(*)::int n
           from public.email_campaign_sends where campaign_id in ($1, $2) and state = 'sent' group by 1, 2 order by 1, 2 desc`,
        [e1, e2]
      )
    ).rows.map((r) => ({ chileDay: r.d, campaign: r.first ? 'older' : 'newer', sent: r.n }));
    const order = (
      await admin.query(
        `select (select max(first_try_at) from public.email_campaign_sends where campaign_id = $1) <= (select min(first_try_at) from public.email_campaign_sends where campaign_id = $2) as ok`,
        [e1, e2]
      )
    ).rows[0].ok;
    const perDay = new Map<string, number>();
    for (const d of days) perDay.set(d.chileDay, (perDay.get(d.chileDay) ?? 0) + d.sent);
    check('S7', 'no Chile day holds more than N=30 campaign emails (30, 30, 20), with two campaigns', [...perDay.values()].every((n) => n <= N) && perDay.get('2026-12-15') === 30 && perDay.get('2026-12-16') === 30 && perDay.get('2026-12-17') === 20);
    check('S7', '23:59 and 00:01 are different days: the run at 00:01 sends again', r1.accepted === 30 && r2.accepted === 0 && r3.accepted === 30 && r4.accepted === 20);
    check('S7', 'oldest first: every email of the older campaign left before any of the newer one', order === true);
    steps.S7 = { dailyLimit: N, runs: [r1, r2, r3, r4].map((r) => ({ ended: r.ended, accepted: r.accepted })), days, olderFirst: order, states: [await campaignState(e1), await campaignState(e2)] };
    await rpcA('email_settings_set_daily_limit', { p_daily_limit: 100000, p_now: after });
  }

  // S9: scheduled for T: not before T, started by the run at T plus one minute.
  {
    const T = '2026-12-20T15:00:00.000Z';
    const f = await makeCampaign('S9', [lists.g]);
    const scheduled = await rpcA('email_campaign_schedule', { p_campaign_id: f, p_at: T, p_now: '2026-12-20T12:00:00.000Z' });
    const mail = new FakeMail('s9');
    const early = await runCampaignEngine(clientA as any, hostFor(mail, fixed('2026-12-20T14:59:00.000Z')));
    const stateEarly = await campaignState(f);
    const callsEarly = mail.calls;
    const onTime = await runCampaignEngine(clientA as any, hostFor(mail, fixed('2026-12-20T15:01:00.000Z')));
    const startedAt = (await admin.query(`select send_started_at from public.email_campaigns where id = $1`, [f])).rows[0].send_started_at as Date;
    check('S9', 'not started by a run one minute before T', early.started === 0 && stateEarly === 'scheduled' && callsEarly === 0);
    check('S9', 'started and sent by the run at T plus one minute', onTime.started === 1 && onTime.accepted === 5 && startedAt.toISOString() === '2026-12-20T15:01:00.000Z' && (await campaignState(f)) === 'sent');
    steps.S9 = { scheduled: scheduled.ok === true, runEarly: { started: early.started, state: stateEarly, calls: callsEarly }, runOnTime: { started: onTime.started, accepted: onTime.accepted }, startedAt: startedAt.toISOString() };
  }

  // S6: a group left unknown for 12 hours is closed as unknown and the campaign can finish.
  {
    const g = await makeCampaign('S6', [lists.h]);
    await rpcA('email_campaign_start', { p_campaign_id: g, p_now: '2026-12-22T10:00:00.000Z' });
    const mail = new FakeMail('s6');
    mail.answer = () => 'try_later';
    const runs: { at: string; ended: string; retries: number; closedUnknown: number }[] = [];
    for (const at of ['2026-12-22T10:00:00.000Z', '2026-12-22T10:06:00.000Z', '2026-12-22T21:59:00.000Z', '2026-12-22T22:05:00.000Z']) {
      const r = await runCampaignEngine(clientA as any, hostFor(mail, fixed(at)));
      runs.push({ at, ended: r.ended, retries: r.retries, closedUnknown: r.closedUnknown });
    }
    const report = await rpcA('email_campaign_report', { p_campaign_id: g, p_now: '2026-12-22T22:02:00.000Z' });
    const keys = [...mail.callsPerKey.keys()];
    check('S6', 'tried at 10:00, retried under the same key, closed as unknown by the claim 12 hours after the first try', keys.length === 1 && mail.callsPerKey.get(keys[0]) === 3 && runs[3].closedUnknown === 5 && runs[3].ended === 'nothing_pending');
    check('S6', 'the report shows 5 unknown and the campaign ended (sent with errors)', report.counts.unknown === 5 && report.state === 'sent_with_errors');
    steps.S6 = { runs, keys: keys.length, callsUnderTheKey: mail.callsPerKey.get(keys[0]), reportUnknown: report.counts.unknown, state: report.state };
  }
}

// ---------------------------------------------------------------------------------------------------------

async function main() {
  await admin.connect();
  await connA.connect();
  await connB.connect();
  await connA.query('set role service_role');
  await connB.query('set role service_role');

  const original = (await admin.query('select daily_limit from public.email_settings where id')).rows[0]?.daily_limit;
  const busy = (await admin.query(`select count(*)::int n from public.email_campaigns where state in ('sending', 'scheduled')`)).rows[0].n;
  if (busy > 0) throw new Error('The stand already holds a campaign that is sending or scheduled; reset it first.');
  actor = (await admin.query('select id from public.profiles order by created_at limit 1')).rows[0]?.id;
  if (!actor) throw new Error('The stand has no profile to act as.');
  summary.dailyLimitBefore = original;

  const t0 = Date.now();
  const listA = await makeList('A');
  const listB = await makeList('B');
  const a = await addPeople(listA, 1, 7000);
  const b = await addPeople(listB, 5001, 7000);
  const listC = await makeList('C');
  await addPeople(listC, 1, 1000);
  const listD = await makeList('D');
  await addPeople(listD, 1001, 200);
  const lists = { e: await makeList('E'), f: await makeList('F'), g: await makeList('G'), h: await makeList('H') };
  await addPeople(lists.e, 2001, 40);
  await addPeople(lists.f, 2041, 40);
  await addPeople(lists.g, 2081, 5);
  await addPeople(lists.h, 2086, 5);
  for (const table of ['email_contacts', 'email_list_members', 'email_lists', 'email_suppression', 'email_campaign_sends']) await admin.query(`analyze public.${table}`);
  steps.load = { listA: a, listB: b, seconds: Math.round((Date.now() - t0) / 1000) };
  await rpcA('email_settings_set_daily_limit', { p_daily_limit: 1000000, p_now: new Date().toISOString() });

  try {
    await step1(listA, listB);
    await step2(listC);
    const raced = await step3(listD);
    await step4(raced);
    await step5(lists);
  } finally {
    await rpcA('email_settings_set_daily_limit', { p_daily_limit: original, p_now: new Date().toISOString() });
    const left = (
      await admin.query(
        `select
           (select count(*)::int from public.email_lists where name like $1) lists,
           (select count(*)::int from public.email_contacts where email like $2) contacts,
           (select count(*)::int from public.email_list_members m join public.email_contacts c on c.id = m.contact_id where c.email like $2) memberships,
           (select count(*)::int from public.email_campaigns where subject like 'Asunto inventado %' and target_list_ids && (select array_agg(id) from public.email_lists where name like $1)) campaigns,
           (select count(*)::int from public.email_campaign_sends s join public.email_contacts c on c.id = s.contact_id where c.email like $2) send_rows,
           (select count(*)::int from public.email_webhook_events where svix_id like $3) webhook_events,
           (select count(*)::int from public.email_campaign_sends where state = 'sending') rows_in_flight,
           (select daily_limit from public.email_settings where id) daily_limit_after`,
        [`Prueba envío % ${RUN}`, `%.${RUN}@correos-prueba.invalid`, `msg_%_${RUN}_%`]
      )
    ).rows[0];
    summary.leftOnTheStand = left;
    summary.failures = failures;
    summary.verdict = failures.length === 0 ? 'PASS' : 'FAIL';
    summary.finishedAt = new Date().toISOString();
    writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
    await Promise.all([admin.end(), connA.end(), connB.end()]);
  }
  console.log(failures.length === 0 ? 'PROOF PASS' : `PROOF FAIL (${failures.length})`);
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('PROOF ERROR', error instanceof Error ? error.message.replace(/[^\s]+@[^\s]+/g, '[address]') : 'unknown');
  process.exit(1);
});
