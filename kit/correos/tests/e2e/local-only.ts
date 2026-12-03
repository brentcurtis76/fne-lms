/**
 * The browser tests' one guard: they write to the database with the service-role key (invented users, contacts, a
 * block), so they run against a LOCAL Supabase only. Never against a hosted project.
 *
 * `localSupabaseOrigin` accepts an address only when it is plainly a local stack: `http:`, host `127.0.0.1` or
 * `localhost`, a port, and nothing else (no user or password part, no path, no query, no fragment: a query or a
 * user part can steer a client elsewhere). The database client is then built from the origin this function
 * returns, never from the string it was given. A percent sign anywhere is refused too: a plain local address
 * needs none, and an encoded character is how a hidden host or parameter slips past a text check.
 * `guardSelfCheck` proves, before anything connects, that the guard refuses each bad shape below; a guard that
 * cannot be shown to refuse is no guard.
 *
 * `testRunEnvironmentOrThrow` is the Playwright config's check before it starts any server: no deployment flag
 * (`VERCEL`, `VERCEL_ENV=production`, `NODE_ENV=production`) and a local Supabase address. `loadAppEnvFiles` reads,
 * before that check, the same env files `next dev` reads, in its order of precedence (NEXT_DEV_ENV_FILES), so that
 * a setting the app would see is seen by the check too. `testServerEnvironment` builds the app's environment for the
 * test run: no deployment flag, no Resend key (an empty `RESEND_API_KEY` is «no key» to the sample host), the test
 * outbox switched on, and one trusted proxy hop for the public form's limiter (see there).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

/** The local stack's origin (`http://127.0.0.1:54321`), or null when the address is not plainly a local stack. */
export function localSupabaseOrigin(address: string | undefined): string | null {
  if (typeof address !== 'string' || address.trim() !== address || address === '') return null;
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') return null;
  if (parsed.username !== '' || parsed.password !== '' || address.includes('@')) return null;
  if (address.includes('?') || address.includes('#') || parsed.search !== '' || parsed.hash !== '') return null;
  if (address.includes('%')) return null;
  if (parsed.pathname !== '/' && parsed.pathname !== '') return null;
  if (!/^https?:\/\/[^/]+\/?$/.test(address)) return null;
  if (!LOCAL_HOSTS.has(parsed.hostname)) return null;
  if (!/^\d{2,5}$/.test(parsed.port)) return null;
  return `http://${parsed.hostname}:${parsed.port}`;
}

/** Each of these must be refused, or nothing runs. */
const MUST_REFUSE = [
  'https://abcdefghijklmnop.supabase.co',
  'http://abcdefghijklmnop.supabase.co',
  'https://127.0.0.1:54321',
  'http://127.0.0.1.example.org:54321',
  'http://localhost.example.org:54321',
  'http://otro.example.org@127.0.0.1:54321',
  'http://127.0.0.1:54321@otro.example.org',
  'http://127.0.0.1:54321?host=otro.example.org',
  'http://127.0.0.1:54321/?%68ost=otro.example.org',
  'http://%31%32%37.0.0.1:54321',
  'http://127.0.0.1:54321/%2e%2e',
  'http://127.0.0.1:54321/#otro',
  'http://127.0.0.1:54321/rest/v1',
  'http://127.0.0.1',
  'http://192.0.2.1:54321',
  ' http://127.0.0.1:54321',
  '',
];

/** Throws when the guard accepts any address it must refuse, or refuses the plain local one. */
export function guardSelfCheck(): void {
  const accepted = MUST_REFUSE.filter((address) => localSupabaseOrigin(address) !== null);
  const plain = localSupabaseOrigin('http://127.0.0.1:54321');
  if (accepted.length > 0 || plain !== 'http://127.0.0.1:54321' || localSupabaseOrigin('http://localhost:54321/') !== 'http://localhost:54321') {
    throw new Error(`[correos-e2e] the local-only guard failed its self-check (${accepted.length} bad address(es) accepted).`);
  }
}

/** The local stack's origin from `NEXT_PUBLIC_SUPABASE_URL`; throws (nothing connects) when it is not local. */
export function localSupabaseOrThrow(address: string | undefined): string {
  guardSelfCheck();
  const origin = localSupabaseOrigin(address);
  if (!origin) {
    throw new Error(
      '[correos-e2e] refusing to run: NEXT_PUBLIC_SUPABASE_URL is not a local Supabase (http://127.0.0.1:<port> or http://localhost:<port>). These tests write invented rows with the service-role key; they never run against a hosted project.'
    );
  }
  return origin;
}

/** Environment names set by the hosting platform (`VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, …). */
const DEPLOYMENT_FLAG = /^VERCEL($|_)/;

/**
 * Why the browser tests must not start in this environment, or null. Refused: `VERCEL` set (any value),
 * `VERCEL_ENV=production`, `NODE_ENV=production`, or a Supabase address that is not plainly local.
 */
export function testRunEnvironmentProblem(env: Record<string, string | undefined>): string | null {
  if (typeof env.VERCEL === 'string' && env.VERCEL !== '') {
    return 'VERCEL is set (in the environment or in one of the env files of the app: .env.development.local, .env.local, .env.development, .env): the browser tests never run with deployment settings. Remove it and run again.';
  }
  if (env.VERCEL_ENV === 'production') return 'VERCEL_ENV is production: the browser tests never run with production settings. Remove it and run again.';
  if (env.NODE_ENV === 'production') return 'NODE_ENV is production: the browser tests never run with production settings. Remove it and run again.';
  if (!localSupabaseOrigin(env.NEXT_PUBLIC_SUPABASE_URL)) {
    return 'NEXT_PUBLIC_SUPABASE_URL is not a local Supabase (http://127.0.0.1:<port> or http://localhost:<port>); these tests write invented rows with the service-role key and never run against a hosted project.';
  }
  return null;
}

/** The Playwright config's check, before any server starts: throws a plain sentence when the run must not start. */
export function testRunEnvironmentOrThrow(env: Record<string, string | undefined>): void {
  guardSelfCheck();
  const problem = testRunEnvironmentProblem(env);
  if (problem) throw new Error(`[correos-e2e] refusing to start: ${problem}`);
}

/** Deletes every deployment flag from `env` (the test runner's own environment, which Playwright passes on). */
export function removeDeploymentFlags(env: Record<string, string | undefined>): void {
  for (const name of Object.keys(env)) if (DEPLOYMENT_FLAG.test(name)) delete env[name];
}

/**
 * The env files `next dev` loads, highest precedence first (`.env.development.local`, `.env.local`,
 * `.env.development`, `.env`). A value already in the environment wins over all of them, and an earlier file wins
 * over a later one, as in Next.
 */
export const NEXT_DEV_ENV_FILES = ['.env.development.local', '.env.local', '.env.development', '.env'];

/** KEY=VALUE lines of one env file's text (comments, blank lines and other lines skipped; one pair of quotes taken off). */
export function parseEnvText(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out.push([match[1], value]);
  }
  return out;
}

/**
 * Loads the app's env files from `root` into `env` in `next dev`'s order of precedence (NEXT_DEV_ENV_FILES), never
 * overriding a value already set. Returns the files it read.
 */
export function loadAppEnvFiles(root: string, env: Record<string, string | undefined>): string[] {
  const read: string[] = [];
  for (const name of NEXT_DEV_ENV_FILES) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    read.push(name);
    for (const [key, value] of parseEnvText(readFileSync(path, 'utf8'))) {
      if (env[key] === undefined) env[key] = value;
    }
  }
  return read;
}

/**
 * The app's environment for a test run, built from `env`: every deployment flag and `NODE_ENV` left out, `RESEND_API_KEY` empty
 * (the sample host reads an empty key as «no key», and `next dev` does not replace a variable that is already
 * set, even to an empty value, with the one in `.env.local`), `CORREOS_TRUSTED_PROXY_HOPS` 1, the outbox, the site
 * address and the timer secret.
 */
export function testServerEnvironment(
  env: Record<string, string | undefined>,
  run: { outbox: string; siteUrl: string; cronSecret: string }
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    // NODE_ENV too: `next dev` sets its own (development).
    if (typeof value === 'string' && !DEPLOYMENT_FLAG.test(name) && name !== 'NODE_ENV') out[name] = value;
  }
  out.RESEND_API_KEY = '';
  // The tests give each test its own origin through `X-Forwarded-For` (one entry), so that no test counts against
  // another's five sign-ups a minute; the sample host's limiter reads that header only when it trusts a proxy hop,
  // and then takes the rightmost entry, the tests' own. Set to 1 whatever the env files say. Safe ONLY because this
  // environment is for a local run: the config refuses to start (testRunEnvironmentOrThrow, before any server)
  // unless the Supabase is local and no deployment flag is set, and `next dev` answers on this machine. Never a
  // setting for the real site unless a proxy stands in front (INSTALL.md, «Behind a proxy»).
  out.CORREOS_TRUSTED_PROXY_HOPS = '1';
  out.E2E_MAIL_OUTBOX = run.outbox;
  out.CORREOS_SITE_URL = run.siteUrl;
  out.CRON_SECRET = run.cronSecret;
  return out;
}
