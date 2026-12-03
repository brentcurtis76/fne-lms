/**
 * Correos release 4: the proof of the A/B test against a REAL local database (stand "correos" only), beside
 * release 3's `prueba-envio.ts` (unchanged). Kept out of the unit suite.
 *
 *   npx tsx scripts/correos/prueba-abtest.ts <the stand's ci.env> <summary.json>
 *
 * It refuses any database but the local stand "correos" (API http://127.0.0.1:57721, database 127.0.0.1:57722),
 * uses the stand's service-role key and an IN-PROCESS fake mail service (nothing leaves this process: no mail of
 * any kind, no network but the local stand). Every person is invented (`@correos-prueba.invalid`). The clock is
 * passed in everywhere (fixed moments in 2027); nothing waits. It shows what the pgTAP tests could not:
 *
 *   1. 12,000 contacts, A/B at 10%: the engine run again and again: 1,200 get A, 1,200 get B, nobody of the rest
 *      gets anything before the decision; after the wait the decision is taken once; then the 9,600 get only the
 *      winner; the fake holds exactly 12,000 messages, no address twice, nobody of a test slice twice.
 *   2. Two decides at the same moment on two connections, repeatedly: exactly one decides; the rest carry one winner.
 *   3. A hand pick against a decide at the same moment, repeatedly: exactly one wins; the stored reason matches the
 *      stored winner.
 *   4. A stop against a claim at the same moment, repeatedly: after the stop no new group is claimed, at most the
 *      group already in hand goes out, and no decision is taken afterwards.
 *   5. A retried group of a stopped campaign (the run died before its note): the fake holds no new message.
 *   6. A click on the unsubscribe link through the real webhook function: stored once, counted neither in the
 *      decision's numbers nor in the report.
 *
 * The summary holds counts only. The stand is left with this run's invented rows (counted in the summary) and the
 * daily limit it had before; the stand is meant to be removed after the proof (`ground.sh down`).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { campaignLinks, campaignOneClickUrl } from '../../lib/correos/campaign-message';
import { runCampaignEngine, type EngineSummary } from '../../lib/correos/engine';
import type { Brand, CampaignGroupResult, CampaignHost, CampaignMessage } from '../../lib/correos/types';
import { recordCampaignEvent } from '../../lib/correos/webhook';

const ALLOWED_API = 'http://127.0.0.1:57721';
const ALLOWED_DB_HOST = '127.0.0.1';
const ALLOWED_DB_PORT = '57722';

// ---------------------------------------------------------------------------------------------------------
// Where: the local stand only
// ---------------------------------------------------------------------------------------------------------

type DbParams = { host: string; port: number; user: string; password: string; database: string };

/**
 * The database URL's connection fields, or null when the URL is not plainly the local stand. A URL that carries a
 * query string or a fragment is refused outright (a query can override the host or the port the client connects
 * to), and the clients are built from these explicit fields, never from the string.
 */
function localDbParams(url: string | undefined): DbParams | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') return null;
  if (url.includes('?') || url.includes('#') || parsed.search !== '' || parsed.hash !== '') return null;
  if (parsed.hostname !== ALLOWED_DB_HOST || parsed.port !== ALLOWED_DB_PORT) return null;
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const user = decodeURIComponent(parsed.username);
  if (!database || database.includes('/') || !user) return null;
  return { host: ALLOWED_DB_HOST, port: Number(ALLOWED_DB_PORT), user, password: decodeURIComponent(parsed.password), database };
}

// The guard's self-check, before anything is read or connected: these must all be refused. The samples carry a
// user but no password (the guard accepts an empty password), so no credential appears in this file.
{
  const mustRefuse = [
    'postgresql://postgres@127.0.0.1:57722/postgres?host=otro.example.invalid&port=5432',
    'postgresql://postgres@otro.example.invalid:57722/postgres',
    'postgresql://postgres@127.0.0.1:5432/postgres',
    'postgresql://postgres@127.0.0.1:57722/postgres?hostaddr=192.0.2.1',
    'postgresql://postgres@127.0.0.1:57722/postgres?service=otro',
  ];
  const accepted = mustRefuse.filter((url) => localDbParams(url) !== null);
  const plain = localDbParams('postgresql://postgres@127.0.0.1:57722/postgres');
  if (accepted.length > 0 || !plain || plain.host !== ALLOWED_DB_HOST || plain.port !== Number(ALLOWED_DB_PORT)) {
    console.error(`Guard self-check failed: ${accepted.length} URL(s) that are not the local stand were accepted.`);
    process.exit(2);
  }
  console.log(`Guard self-check: ${mustRefuse.length} URLs that are not plainly the local stand refused (query override, other host, other port, hostaddr, service).`);
}

const [envPath, summaryPath] = process.argv.slice(2);
if (!envPath || !summaryPath || !/ground-correos\/ci\.env$/.test(envPath)) {
  console.error('Usage: npx tsx scripts/correos/prueba-abtest.ts <ground-correos/ci.env> <summary.json>');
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
const DB = localDbParams(env.SUPABASE_DB_URL);
if (API !== ALLOWED_API || !DB || !SERVICE_KEY) {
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
const SITE = 'https://prueba.example.test';
const PATHS = { confirmPage: '/boletin/confirmar', preferencesPage: '/boletin/preferencias', oneClick: '/api/boletin/baja' };
const LINKS = { baseUrl: SITE, paths: PATHS };

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** Behaves as Resend does with an idempotency key; remembers each message's subject and body text. */
class FakeMail {
  byKey = new Map<string, { hash: string; ids: string[]; addresses: string[]; subjects: string[]; texts: string[] }>();
  callsPerKey = new Map<string, number>();
  calls = 0;
  conflicts = 0;
  withoutHeaders = 0;
  withoutTag = 0;
  constructor(private label: string) {}

  async sendGroup(messages: CampaignMessage[], key: string): Promise<CampaignGroupResult> {
    this.calls += 1;
    this.callsPerKey.set(key, (this.callsPerKey.get(key) ?? 0) + 1);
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
    const ids = messages.map((_, i) => `re_${this.label}_${RUN}_${key.slice(-16)}_${i}`);
    this.byKey.set(key, { hash, ids, addresses: messages.map((m) => m.to), subjects: messages.map((m) => m.subject), texts: messages.map((m) => m.text) });
    return { status: 'accepted', ids };
  }

  messages(): { address: string; subject: string; text: string; id: string }[] {
    return [...this.byKey.values()].flatMap((v) => v.addresses.map((address, i) => ({ address, subject: v.subjects[i], text: v.texts[i], id: v.ids[i] })));
  }
}

function hostFor(mail: FakeMail, now: () => Date): CampaignHost {
  return {
    brand: BRAND,
    baseUrl: SITE,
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
// Explicit fields only (host 127.0.0.1, port 57722): nothing in a connection string can redirect the client.
const admin = new pg.Client({ ...DB });
const connA = new pg.Client({ ...DB });
const connB = new pg.Client({ ...DB });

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

/** A function called on one pg connection as the service role; its single value. */
async function fn(conn: pg.Client, sql: string, params: unknown[]) {
  const result = await conn.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : null;
}

const at = (iso: string, plusMinutes = 0) => new Date(Date.parse(iso) + plusMinutes * 60_000).toISOString();
const fixed = (iso: string) => () => new Date(iso);

// ---------------------------------------------------------------------------------------------------------
// Invented people, lists, campaigns
// ---------------------------------------------------------------------------------------------------------

let actor = '';
let nextPerson = 1;
const address = (n: number) => `persona.${String(n).padStart(5, '0')}.${RUN}@correos-prueba.invalid`;

/** A new list with `count` new invented people. */
async function listWith(label: string, count: number): Promise<string> {
  const id = (await admin.query(`insert into public.email_lists (name, is_public) values ($1, false) returning id`, [`Prueba AB ${label} ${RUN}`])).rows[0].id;
  for (let done = 0; done < count; done += 4000) {
    const size = Math.min(4000, count - done);
    const rows = Array.from({ length: size }, (_, i) => ({ email: address(nextPerson + i) }));
    nextPerson += size;
    await admin.query(
      `select public.email_add_contacts($1::jsonb, $2::uuid[], 'manual', 'manual_verified', 'Prueba local inventada', now(), null, $3::uuid)`,
      [JSON.stringify(rows), [id], actor]
    );
  }
  return id;
}

const CONTENT_A = {
  blocks: [
    { kind: 'text', title: 'Versión A inventada', body: 'Texto **A** inventado con [un enlace](https://prueba.example.test/a).' },
    { kind: 'button', label: 'Ver A', link: 'https://prueba.example.test/mas-a' },
  ],
};
const CONTENT_B = {
  blocks: [
    { kind: 'text', title: 'Versión B inventada', body: 'Texto **B** inventado con [otro enlace](https://prueba.example.test/b).' },
    { kind: 'button', label: 'Ver B', link: 'https://prueba.example.test/mas-b' },
  ],
};
const subjectA = (label: string) => `Asunto A inventado ${label} ${RUN}`;
const subjectB = (label: string) => `Asunto B inventado ${label} ${RUN}`;

async function makeAbCampaign(label: string, list: string, share: number, waitHours = 4): Promise<string> {
  const result = await admin.query(
    `insert into public.email_campaigns (subject, preheader, content, target_list_ids, abtest_on, subject_b, preheader_b, content_b, abtest_share, abtest_wait_hours)
     values ($1, 'Línea A inventada', $2::jsonb, $3::uuid[], true, $4, 'Línea B inventada', $5::jsonb, $6, $7) returning id`,
    [subjectA(label), JSON.stringify(CONTENT_A), [list], subjectB(label), JSON.stringify(CONTENT_B), share, waitHours]
  );
  return result.rows[0].id;
}

async function campaignRow(id: string) {
  return (
    await admin.query(`select state, abtest_winner, abtest_decided_how, abtest_decided_by, abtest_decided_at, abtest_numbers from public.email_campaigns where id = $1`, [id])
  ).rows[0] as { state: string; abtest_winner: string | null; abtest_decided_how: string | null; abtest_decided_by: string | null; abtest_decided_at: Date | null; abtest_numbers: any };
}

async function rowsOf(campaignId: string) {
  return (
    await admin.query(
      `select s.id, s.state, s.abtest_slice, s.abtest_version, s.provider_batch_key, s.resend_email_id, s.clicked_at, c.email, c.unsubscribe_token
         from public.email_campaign_sends s join public.email_contacts c on c.id = s.contact_id where s.campaign_id = $1`,
      [campaignId]
    )
  ).rows as { id: string; state: string; abtest_slice: string; abtest_version: string | null; provider_batch_key: string | null; resend_email_id: string | null; clicked_at: Date | null; email: string; unsubscribe_token: string }[];
}

/** Run the engine at one fixed moment until a run finds nothing pending (or the rounds run out). */
async function runAt(iso: string, mail: FakeMail, maxRounds = 50) {
  const results: EngineSummary[] = [];
  for (let round = 0; round < maxRounds; round += 1) {
    const r = await runCampaignEngine(clientA as any, hostFor(mail, fixed(iso)));
    results.push(r);
    if (r.ended === 'nothing_pending' || r.ended === 'daily_limit_reached') break;
  }
  return results;
}

/** Claim and note (accepted) every claimable group at one moment, directly; for the race steps. */
async function sendTestRowsDirectly(iso: string, label: string) {
  let groups = 0;
  for (let i = 0; i < 20; i += 1) {
    const claim: any = await fn(connA, `select public.email_campaign_claim($1::timestamptz, 100, '5 minutes'::interval)`, [iso]);
    if (claim.outcome !== 'group') break;
    groups += 1;
    const rows = claim.rows.map((row: any, n: number) => ({ send_id: row.send_id, resend_email_id: `re_${label}_${RUN}_${groups}_${n}` }));
    await fn(connA, `select public.email_campaign_note($1, 'accepted', $2::jsonb, null, $3::timestamptz)`, [claim.batch_key, JSON.stringify(rows), iso]);
  }
  return groups;
}

// ---------------------------------------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------------------------------------

/** 1. 12,000 people, 10%: the slices, the wait, one decision, the rest only the winner. */
async function step1() {
  const T0 = '2027-01-05T12:00:00.000Z';
  const list = await listWith('12000', 12000);
  for (const table of ['email_contacts', 'email_list_members', 'email_lists']) await admin.query(`analyze public.${table}`);
  const id = await makeAbCampaign('S1', list, 10, 4);
  const started = await rpcA('email_campaign_start', { p_campaign_id: id, p_now: T0 });
  await admin.query('analyze public.email_campaign_sends');
  check('1', 'the start fixed 12,000 people: 1,200 A, 1,200 B, 9,600 waiting', started.people === 12000 && started.abtest?.test_a === 1200 && started.abtest?.test_b === 1200 && started.abtest?.rest === 9600);

  const mail = new FakeMail('s1');
  const decisions: EngineSummary['decided'] = [];
  const decideFailures = { count: 0 };
  const keep = (rs: EngineSummary[]) => {
    for (const r of rs) {
      decisions.push(...r.decided);
      if (r.decideFailed) decideFailures.count += 1;
    }
    return rs;
  };

  // The test goes out at T0 (the engine, again and again, at the same moment).
  const testRuns = keep(await runAt(T0, mail));
  const afterTest = mail.messages();
  const rows = await rowsOf(id);
  const bySlice = (slice: string) => new Set(rows.filter((r) => r.abtest_slice === slice).map((r) => r.email));
  const sliceA = bySlice('test_a');
  const sliceB = bySlice('test_b');
  const rest = bySlice('rest');
  const isA = (m: { subject: string; text: string }) => m.subject === subjectA('S1') && m.text.includes('Versión A inventada') && !m.text.includes('Versión B inventada');
  const isB = (m: { subject: string; text: string }) => m.subject === subjectB('S1') && m.text.includes('Versión B inventada') && !m.text.includes('Versión A inventada');
  check('1', 'after the test: 1,200 messages A to slice A, 1,200 messages B to slice B, nothing to the rest', afterTest.length === 2400 && afterTest.filter((m) => sliceA.has(m.address)).every(isA) && afterTest.filter((m) => sliceB.has(m.address)).every(isB) && afterTest.filter((m) => sliceA.has(m.address)).length === 1200 && afterTest.filter((m) => sliceB.has(m.address)).length === 1200 && afterTest.every((m) => !rest.has(m.address)));

  // Webhook events through the real function: every test email delivered; 20 clicks on B, 10 on A, 300 opens on each.
  const sent = await rowsOf(id);
  const idOf = new Map(sent.map((r) => [r.email, r.resend_email_id as string]));
  let events = 0;
  const event = async (svix: string, type: string, emailId: string, detail: Record<string, string> = {}) => {
    await fn(connA, `select public.email_campaign_webhook_event($1, $2, $3, $4::timestamptz, $5::jsonb, null, $4::timestamptz)`, [svix, type, emailId, at(T0, 30), JSON.stringify(detail)]);
    events += 1;
  };
  const listA = [...sliceA];
  const listB = [...sliceB];
  for (const [n, a] of [...listA, ...listB].entries()) await event(`msg_s1_d_${RUN}_${n}`, 'delivered', idOf.get(a)!);
  for (let n = 0; n < 300; n += 1) {
    await event(`msg_s1_oa_${RUN}_${n}`, 'opened', idOf.get(listA[n])!);
    await event(`msg_s1_ob_${RUN}_${n}`, 'opened', idOf.get(listB[n])!);
  }
  for (let n = 0; n < 10; n += 1) await event(`msg_s1_ca_${RUN}_${n}`, 'clicked', idOf.get(listA[n])!);
  for (let n = 0; n < 20; n += 1) await event(`msg_s1_cb_${RUN}_${n}`, 'clicked', idOf.get(listB[n])!);
  // Clicks on the unsubscribe and preferences links (B side, 50 each) must not count.
  for (let n = 0; n < 50; n += 1) {
    await event(`msg_s1_ub_${RUN}_${n}`, 'clicked', idOf.get(listB[100 + n])!, { link: 'unsubscribe' });
    await event(`msg_s1_pb_${RUN}_${n}`, 'clicked', idOf.get(listB[200 + n])!, { link: 'preferences' });
  }

  // During the wait (T0 + 3 h 59): nothing decided, nobody of the rest gets anything.
  const waitRuns = keep(await runAt(at(T0, 239), mail));
  const duringWait = mail.messages().length;
  const rowAfterWait = await campaignRow(id);
  check('1', 'during the wait nobody of the rest receives anything and nothing is decided', duringWait === 2400 && rowAfterWait.abtest_winner === null && decisions.length === 0);

  // After the wait (T0 + 4 h + 1 min): the decision once, then the rest, again and again until done.
  const decideRuns = keep(await runAt(at(T0, 241), mail));
  // A later run decides nothing again.
  const laterRuns = keep(await runAt(at(T0, 300), mail, 2));
  const row = await campaignRow(id);
  const all = mail.messages();
  const restMessages = all.filter((m) => rest.has(m.address));
  const winnerIs = row.abtest_winner === 'B' ? isB : isA;
  const perAddress = new Map<string, number>();
  for (const m of all) perAddress.set(m.address, (perAddress.get(m.address) ?? 0) + 1);
  const finalRows = await rowsOf(id);
  const report = await rpcA('email_campaign_report', { p_campaign_id: id, p_now: at(T0, 300) });
  const out = {
    people: started.people,
    slices: started.abtest,
    testMessages: afterTest.length,
    events,
    messagesDuringWait: duringWait,
    decisions: decisions.length,
    decided: decisions.map((d) => ({ winner: d.winner, how: d.how })),
    decideFailures: decideFailures.count,
    storedWinner: row.abtest_winner,
    storedHow: row.abtest_decided_how,
    storedNumbers: row.abtest_numbers,
    restMessages: restMessages.length,
    restMessagesOfTheWinner: restMessages.filter(winnerIs).length,
    fakeMessages: all.length,
    fakeDistinctAddresses: perAddress.size,
    addressesTwice: [...perAddress.values()].filter((n) => n > 1).length,
    testSliceTwice: [...sliceA, ...sliceB].filter((a) => (perAddress.get(a) ?? 0) !== 1).length,
    messagesWithoutBothHeaders: mail.withoutHeaders,
    messagesWithoutTag: mail.withoutTag,
    fakeConflicts: mail.conflicts,
    rowsSent: finalRows.filter((r) => r.state === 'sent').length,
    restRowsWithWinner: finalRows.filter((r) => r.abtest_slice === 'rest' && r.abtest_version === row.abtest_winner).length,
    campaignState: row.state,
    reportPhase: report.abtest?.phase,
    reportClicked: report.counts.clicked,
    runs: { test: testRuns.length, wait: waitRuns.length, decideAndRest: decideRuns.length, later: laterRuns.length },
  };
  check('1', 'the decision is taken once (B by clicks: 20 of 1,200 against 10; the 100 unsubscribe and preferences clicks do not count)', out.decisions === 1 && out.storedWinner === 'B' && out.storedHow === 'clicks' && row.abtest_numbers?.B?.clicked === 20 && row.abtest_numbers?.A?.clicked === 10);
  check('1', 'the 9,600 of the rest got only the winner', out.restMessages === 9600 && out.restMessagesOfTheWinner === 9600 && out.restRowsWithWinner === 9600);
  check('1', 'the fake holds exactly 12,000 messages, no address twice, nobody of a test slice a second time', out.fakeMessages === 12000 && out.fakeDistinctAddresses === 12000 && out.addressesTwice === 0 && out.testSliceTwice === 0 && out.fakeConflicts === 0);
  check('1', 'every message carries both unsubscribe headers and the tag; every row sent; the campaign is sent', out.messagesWithoutBothHeaders === 0 && out.messagesWithoutTag === 0 && out.rowsSent === 12000 && out.campaignState === 'sent');
  check('1', 'the report does not count the unsubscribe and preferences clicks', out.reportClicked === 30);
  check('1', 'no decide call failed', out.decideFailures === 0);
  steps.step1 = out;
}

/** A campaign of 20 people at 25% (5 A, 5 B, 10 waiting) whose test went out at `sentAt`; wait 1 hour. */
async function readyForDecision(label: string, sentAt: string) {
  const list = await listWith(label, 20);
  const id = await makeAbCampaign(label, list, 25, 1);
  await rpcA('email_campaign_start', { p_campaign_id: id, p_now: sentAt });
  const groups = await sendTestRowsDirectly(sentAt, label);
  return { id, groups };
}

/** 2. Two decides at the same moment on two connections, repeatedly. */
async function step2() {
  const rounds = 15;
  let exactlyOne = 0;
  let oneWinnerOnRows = 0;
  const pairs: Record<string, number> = {};
  for (let r = 0; r < rounds; r += 1) {
    const sentAt = at('2027-02-01T12:00:00.000Z', r * 600);
    const { id, groups } = await readyForDecision(`S2-${r}`, sentAt);
    const when = at(sentAt, 61);
    const decide = (conn: pg.Client) => fn(conn, `select public.email_campaign_abtest_decide($1::timestamptz)`, [when]);
    const [a, b]: any[] = await Promise.all([decide(connA), decide(connB)]);
    const mine = (x: any) => (x?.decided ?? []).filter((d: any) => d.campaign_id === id).length;
    const key = `${mine(a)}+${mine(b)}`;
    pairs[key] = (pairs[key] ?? 0) + 1;
    if (mine(a) + mine(b) === 1 && groups === 2) exactlyOne += 1;
    const row = await campaignRow(id);
    const restVersions = new Set((await rowsOf(id)).filter((s) => s.abtest_slice === 'rest').map((s) => s.abtest_version));
    if (row.abtest_winner && restVersions.size === 1 && restVersions.has(row.abtest_winner)) oneWinnerOnRows += 1;
    // Stopped, so its rest does not go out in the next round's claims.
    await rpcA('email_campaign_stop', { p_campaign_id: id, p_now: at(when, 1) });
  }
  check('2', `two decides at the same moment: exactly one decided, ${rounds} times`, exactlyOne === rounds);
  check('2', 'every campaign holds one stored winner and its rest rows carry that one winner', oneWinnerOnRows === rounds);
  steps.step2 = { rounds, exactlyOne, pairs, oneWinnerStored: oneWinnerOnRows };
}

/** 3. A hand pick against a decide at the same moment, repeatedly. */
async function step3() {
  const rounds = 15;
  let exactlyOne = 0;
  let reasonMatches = 0;
  const outcomes: Record<string, number> = {};
  for (let r = 0; r < rounds; r += 1) {
    const sentAt = at('2027-03-01T12:00:00.000Z', r * 600);
    const { id } = await readyForDecision(`S3-${r}`, sentAt);
    const when = at(sentAt, 61);
    const [pick, decide]: any[] = await Promise.all([
      fn(connA, `select public.email_campaign_abtest_pick($1::uuid, 'B', $2::uuid, $3::timestamptz)`, [id, actor, when]),
      fn(connB, `select public.email_campaign_abtest_decide($1::timestamptz)`, [when]),
    ]);
    const decided = (decide?.decided ?? []).filter((d: any) => d.campaign_id === id);
    const pickWon = pick?.ok === true;
    const key = pickWon ? 'pick won' : `decide won, pick refused ${pick?.code}`;
    outcomes[key] = (outcomes[key] ?? 0) + 1;
    if ((pickWon && decided.length === 0) || (!pickWon && decided.length === 1 && pick?.code === 'already_decided')) exactlyOne += 1;
    const row = await campaignRow(id);
    const restVersions = new Set((await rowsOf(id)).filter((s) => s.abtest_slice === 'rest').map((s) => s.abtest_version));
    // No events: a decide answers "nothing to compare: A"; the hand pick stores B by hand with who.
    const matches =
      (pickWon
        ? row.abtest_winner === 'B' && row.abtest_decided_how === 'hand' && row.abtest_decided_by === actor
        : row.abtest_winner === decided[0]?.winner && row.abtest_decided_how === decided[0]?.how && row.abtest_decided_by === null) &&
      restVersions.size === 1 &&
      restVersions.has(row.abtest_winner as string);
    if (matches) reasonMatches += 1;
    await rpcA('email_campaign_stop', { p_campaign_id: id, p_now: at(when, 1) });
  }
  check('3', `a hand pick against a decide at the same moment: exactly one wins, ${rounds} times`, exactlyOne === rounds);
  check('3', 'the stored reason matches the stored winner every time', reasonMatches === rounds);
  steps.step3 = { rounds, exactlyOne, outcomes, reasonMatches };
}

/** 4. A stop against a claim at the same moment, repeatedly. */
async function step4() {
  const rounds = 10;
  let held = 0;
  let noClaimAfterStop = 0;
  let noDecisionAfter = 0;
  const outcomes: Record<string, number> = {};
  for (let r = 0; r < rounds; r += 1) {
    const T = at('2027-04-01T12:00:00.000Z', r * 600);
    const list = await listWith(`S4-${r}`, 100);
    const id = await makeAbCampaign(`S4-${r}`, list, 10, 1);
    await rpcA('email_campaign_start', { p_campaign_id: id, p_now: T });
    const [stop, claim]: any[] = await Promise.all([
      fn(connA, `select public.email_campaign_stop($1::uuid, $2::timestamptz)`, [id, T]),
      fn(connB, `select public.email_campaign_claim($1::timestamptz, 5, '5 minutes'::interval)`, [T]),
    ]);
    const inHand = claim?.outcome === 'group' && claim.campaign_id === id ? claim.rows.length : 0;
    const key = `stop ${stop?.ok === true ? 'ok' : stop?.code}, claim ${inHand > 0 ? 'got a group' : claim?.outcome}`;
    outcomes[key] = (outcomes[key] ?? 0) + 1;
    // The group in hand (if any) goes out; it is the only one.
    if (inHand > 0) {
      const rows = claim.rows.map((row: any, n: number) => ({ send_id: row.send_id, resend_email_id: `re_s4_${RUN}_${r}_${n}` }));
      await fn(connA, `select public.email_campaign_note($1, 'accepted', $2::jsonb, null, $3::timestamptz)`, [claim.batch_key, JSON.stringify(rows), T]);
    }
    const after: any = await fn(connB, `select public.email_campaign_claim($1::timestamptz, 100, '5 minutes'::interval)`, [at(T, 1)]);
    const decided: any = await fn(connA, `select public.email_campaign_abtest_decide($1::timestamptz)`, [at(T, 24 * 60)]);
    const rows = await rowsOf(id);
    const sent = rows.filter((s) => s.state === 'sent').length;
    if (sent === inHand && inHand <= 5 && rows.filter((s) => s.state === 'sending' || s.state === 'pending').length === 0) held += 1;
    if (after.outcome !== 'group' || after.campaign_id !== id) noClaimAfterStop += 1;
    const row = await campaignRow(id);
    if (!(decided?.decided ?? []).some((d: any) => d.campaign_id === id) && row.abtest_winner === null && row.state === 'stopped') noDecisionAfter += 1;
  }
  check('4', `a stop against a claim at the same moment: at most the group in hand went out, nothing pending, ${rounds} times`, held === rounds);
  check('4', 'after the stop no new group is claimed', noClaimAfterStop === rounds);
  check('4', 'no decision is taken afterwards', noDecisionAfter === rounds);
  steps.step4 = { rounds, outcomes, atMostTheGroupInHand: held, noClaimAfterStop, noDecisionAfter };
}

/** 5. A retried group of a stopped campaign: the run died before its note; after the stop nothing more goes out. */
async function step5() {
  const T = '2027-05-01T12:00:00.000Z';
  const list = await listWith('S5', 30);
  const id = await makeAbCampaign('S5', list, 10, 1);
  await rpcA('email_campaign_start', { p_campaign_id: id, p_now: T });
  const mail = new FakeMail('s5');
  let deadKey = '';
  const dying = {
    from: (table: string) => clientA.from(table),
    rpc: (name: string, args: Record<string, any>) => {
      if (name === 'email_campaign_note' && args.p_outcome === 'accepted' && !deadKey) {
        deadKey = args.p_batch_key;
        throw new Error('the run dies here, after the yes and before the note');
      }
      return clientA.rpc(name, args);
    },
  };
  const first = await runCampaignEngine(dying as any, hostFor(mail, fixed(T)));
  const callsBefore = mail.calls;
  const stop = await rpcA('email_campaign_stop', { p_campaign_id: id, p_now: at(T, 1) });
  const later = await runCampaignEngine(clientA as any, hostFor(mail, fixed(at(T, 7))));
  const much = await runCampaignEngine(clientA as any, hostFor(mail, fixed(at(T, 24 * 60))));
  const rows = await rowsOf(id);
  const dead = rows.filter((s) => s.provider_batch_key === deadKey);
  const row = await campaignRow(id);
  const out = {
    firstRunEnded: first.ended,
    deadGroupSize: dead.length,
    stopInFlight: stop.in_flight,
    callsBefore,
    callsAfter: mail.calls,
    deadKeyCalls: mail.callsPerKey.get(deadKey) ?? 0,
    laterRun: { retries: later.retries, stoppedRetries: later.stoppedRetries, calls: later.calls, unknown: later.unknown },
    deadGroupStates: [...new Set(dead.map((s) => s.state))],
    sentRows: rows.filter((s) => s.state === 'sent').length,
    winner: row.abtest_winner,
    decidedLater: much.decided.length,
    state: row.state,
  };
  check('5', 'the dying run left its group in flight after the fake said yes', first.ended === 'note_failed' && dead.length === 3 && stop.in_flight === 3);
  check('5', 'the retried group of the stopped campaign: the fake holds no new message, the rows are unknown (not sent, not failed)', mail.calls === callsBefore && out.deadKeyCalls === 1 && later.stoppedRetries === 1 && later.calls === 0 && out.deadGroupStates.length === 1 && out.deadGroupStates[0] === 'unknown' && out.sentRows === 0);
  check('5', 'no decision afterwards', out.winner === null && out.decidedLater === 0);
  steps.step5 = out;
}

/** 6. A click on the unsubscribe link through the real webhook function. */
async function step6() {
  const T = '2027-06-01T12:00:00.000Z';
  const list = await listWith('S6', 40);
  const id = await makeAbCampaign('S6', list, 10, 1);
  await rpcA('email_campaign_start', { p_campaign_id: id, p_now: T });
  const mail = new FakeMail('s6');
  await runAt(T, mail);
  const rows = (await rowsOf(id)).filter((s) => s.abtest_slice === 'test_b' && s.state === 'sent');
  const host = { baseUrl: SITE, paths: PATHS };
  const now = new Date(at(T, 10));
  const verdicts: string[] = [];
  const send = async (svix: string, type: string, emailId: string, click?: string) =>
    verdicts.push(
      await recordCampaignEvent(
        clientA as any,
        svix,
        { type: `email.${type}`, created_at: at(T, 5), data: { email_id: emailId, tags: { correos: 'campana' }, ...(click ? { click: { link: click } } : {}) } },
        now,
        LINKS
      )
    );
  for (const [n, s] of rows.entries()) await send(`msg_s6_d_${RUN}_${n}`, 'delivered', s.resend_email_id!);
  const [u, p, o] = rows;
  const unsubscribeUrl = campaignOneClickUrl(host, u.unsubscribe_token, u.id);
  const preferencesUrl = campaignLinks(host, p.unsubscribe_token, p.id).preferencesUrl;
  await send(`msg_s6_u_${RUN}`, 'clicked', u.resend_email_id!, unsubscribeUrl);
  await send(`msg_s6_u_${RUN}`, 'clicked', u.resend_email_id!, unsubscribeUrl);
  await send(`msg_s6_p_${RUN}`, 'clicked', p.resend_email_id!, `${preferencesUrl}&utm_source=prueba`);
  await send(`msg_s6_o_${RUN}`, 'clicked', o.resend_email_id!, 'https://prueba.example.test/b');
  const stored = (await admin.query(`select svix_id, detail, applied_at from public.email_webhook_events where svix_id = any($1::text[])`, [[`msg_s6_u_${RUN}`, `msg_s6_p_${RUN}`, `msg_s6_o_${RUN}`]])).rows;
  const detailOf = (svix: string) => stored.find((e) => e.svix_id === svix)?.detail;
  const after = await rowsOf(id);
  const clickedAt = (sendId: string) => after.find((s) => s.id === sendId)?.clicked_at ?? null;
  const numbers = (await admin.query(`select public.email_campaign_abtest_numbers($1::uuid) n`, [id])).rows[0].n;
  const report = await rpcA('email_campaign_report', { p_campaign_id: id, p_now: at(T, 20) });
  const storedText = JSON.stringify(stored.map((e) => e.detail));
  const out = {
    verdicts,
    eventsStored: stored.length,
    unsubscribeDetail: detailOf(`msg_s6_u_${RUN}`),
    preferencesDetail: detailOf(`msg_s6_p_${RUN}`),
    ordinaryDetail: detailOf(`msg_s6_o_${RUN}`),
    allApplied: stored.every((e) => e.applied_at !== null),
    tokenOrUrlStored: storedText.includes(u.unsubscribe_token) || storedText.includes('http'),
    clickStamped: { unsubscribe: clickedAt(u.id) !== null, preferences: clickedAt(p.id) !== null, ordinary: clickedAt(o.id) !== null },
    decisionNumbersB: numbers?.B,
    reportClicked: report.counts.clicked,
    reportSliceBClicked: report.abtest?.slices?.test_b?.clicked,
  };
  check('6', 'the unsubscribe click is stored once (the second delivery is a repeat), with the kind only', out.verdicts.filter((v) => v === 'repeat').length === 1 && out.eventsStored === 3 && JSON.stringify(out.unsubscribeDetail) === '{"link":"unsubscribe"}' && JSON.stringify(out.preferencesDetail) === '{"link":"preferences"}' && JSON.stringify(out.ordinaryDetail) === '{}' && out.allApplied && !out.tokenOrUrlStored);
  check('6', 'the unsubscribe and preferences clicks count neither in the decision\'s numbers nor in the report; the ordinary click does', !out.clickStamped.unsubscribe && !out.clickStamped.preferences && out.clickStamped.ordinary && out.decisionNumbersB?.clicked === 1 && out.reportClicked === 1 && out.reportSliceBClicked === 1);
  await rpcA('email_campaign_stop', { p_campaign_id: id, p_now: at(T, 30) });
  steps.step6 = out;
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
  await rpcA('email_settings_set_daily_limit', { p_daily_limit: 1000000, p_now: new Date().toISOString() });

  const t0 = Date.now();
  const seconds: Record<string, number> = {};
  summary.seconds = seconds;
  try {
    for (const [name, step] of [['1', step1], ['2', step2], ['3', step3], ['4', step4], ['5', step5], ['6', step6]] as const) {
      const started = Date.now();
      try {
        await step();
      } catch (error) {
        // A step that throws is a failed step: the summary says FAIL, never PASS.
        failures.push(`step ${name}: threw`);
        console.log(`FAIL step ${name}: threw`);
        throw error;
      } finally {
        seconds[name] = Math.round((Date.now() - started) / 1000);
      }
    }
  } finally {
    await rpcA('email_settings_set_daily_limit', { p_daily_limit: original, p_now: new Date().toISOString() });
    const left = (
      await admin.query(
        `select
           (select count(*)::int from public.email_lists where name like $1) lists,
           (select count(*)::int from public.email_contacts where email like $2) contacts,
           (select count(*)::int from public.email_list_members m join public.email_contacts c on c.id = m.contact_id where c.email like $2) memberships,
           (select count(*)::int from public.email_campaigns where subject like $4) campaigns,
           (select count(*)::int from public.email_campaigns where subject like $4 and state in ('sending', 'scheduled')) campaigns_still_open,
           (select count(*)::int from public.email_campaign_sends s join public.email_contacts c on c.id = s.contact_id where c.email like $2) send_rows,
           (select count(*)::int from public.email_webhook_events where svix_id like $3) webhook_events,
           (select count(*)::int from public.email_campaign_sends where state = 'sending') rows_in_flight,
           (select daily_limit from public.email_settings where id) daily_limit_after`,
        [`Prueba AB % ${RUN}`, `%.${RUN}@correos-prueba.invalid`, `msg_%_${RUN}%`, `Asunto A inventado % ${RUN}`]
      )
    ).rows[0];
    summary.leftOnTheStand = left;
    summary.totalSeconds = Math.round((Date.now() - t0) / 1000);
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
