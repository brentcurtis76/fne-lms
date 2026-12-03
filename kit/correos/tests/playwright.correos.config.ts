/**
 * The Correos kit's browser tests. Run from the app's root:
 *
 *   npx playwright test -c playwright.correos.config.ts
 *
 * What it does:
 *   - reads the app's env files for the names the tests need, the same four `next dev` reads and in its order of
 *     precedence (`.env.development.local`, `.env.local`, `.env.development`, `.env`), never overriding a value
 *     already set, so the check below sees what the app would see;
 *   - refuses to start (a thrown error, before any server starts) when `VERCEL` is set, `VERCEL_ENV` or `NODE_ENV`
 *     is `production`, or `NEXT_PUBLIC_SUPABASE_URL` is not a LOCAL Supabase (127.0.0.1 or localhost): the tests
 *     write invented users and contacts with the service-role key, and must never reach a real mail service;
 *   - starts the app with `next dev` on `CORREOS_E2E_PORT` (default 3000) with an environment built here: no
 *     deployment flag, `RESEND_API_KEY` EMPTY (whatever `.env.local` holds: the sample host reads it as «no key»),
 *     the test mail outbox switched on (`E2E_MAIL_OUTBOX`, a file under `.correos-e2e/`: every message is written
 *     there instead of being sent), `CORREOS_SITE_URL` set to that address, and `CRON_SECRET` (yours, or a local test
 *     value) so the tests can call the per-minute timer route themselves. `next dev` because the outbox refuses to
 *     work in a production build (and a refused outbox sends nothing at all); and `CORREOS_TRUSTED_PROXY_HOPS=1`,
 *     because each test names its own origin in `X-Forwarded-For` (safe only because this run is refused unless local);
 *   - never reuses a server already running on the port (`reuseExistingServer: false`): such a server could hold a
 *     real Resend key and no outbox; Playwright stops with «already used» instead;
 *   - runs `setup` first (the seed and the two sign-ins, `tests/correos-e2e/seed-and-sign-in.setup.ts`), then the
 *     specs, one at a time in one browser (Chromium).
 * Nothing here is used by the app itself. `.correos-e2e/` holds the sign-in states and the outbox: keep it out of git.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
// In the built kit this file sits at the app's root and the guard at `./tests/correos-e2e/local-only` (the kit's
// assembly tool rewrites this one import line accordingly).
import { loadAppEnvFiles, removeDeploymentFlags, testRunEnvironmentOrThrow, testServerEnvironment } from './e2e/local-only';

const ROOT = resolve(__dirname);

// `.env.development.local`, `.env.local`, `.env.development`, `.env`: what `next dev` loads, in its order.
loadAppEnvFiles(ROOT, process.env);

// The guard of tests/correos-e2e/local-only.ts, before any server starts: deployment flags or a Supabase that is
// not local stop the run here with a plain sentence.
testRunEnvironmentOrThrow(process.env);
// Playwright passes its own environment on to the app; nothing of a deployment goes with it.
removeDeploymentFlags(process.env);

const PORT = Number(process.env.CORREOS_E2E_PORT || 3000);
const BASE_URL = `http://localhost:${PORT}`;
const E2E_DIR = join(ROOT, '.correos-e2e');
mkdirSync(E2E_DIR, { recursive: true });

// Set here so that the test processes (which load this file too) and the app see the same values.
process.env.CORREOS_E2E_DIR = E2E_DIR;
process.env.E2E_MAIL_OUTBOX = join(E2E_DIR, 'outbox.jsonl');
process.env.CRON_SECRET = process.env.CRON_SECRET || 'correos-e2e-local-timer-secret';
// The test processes never send mail either.
process.env.RESEND_API_KEY = '';

export default defineConfig({
  testDir: './tests/correos-e2e',
  outputDir: './.correos-e2e/test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { outputFolder: './.correos-e2e/report', open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'es-CL',
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts$/ },
    { name: 'chromium', testMatch: /.*\.spec\.ts$/, dependencies: ['setup'], use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `${BASE_URL}/correos-login`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'ignore',
    stderr: 'pipe',
    // Built explicitly: no deployment flag, an empty Resend key, the outbox, and CORREOS_TRUSTED_PROXY_HOPS=1 so that
    // each test's own `X-Forwarded-For` origin counts (the rightmost entry). Trusting a hop is safe here ONLY because
    // the check above refuses to start anything that is not local; never a setting for the real site without a proxy.
    env: testServerEnvironment(process.env, { outbox: process.env.E2E_MAIL_OUTBOX, siteUrl: BASE_URL, cronSecret: process.env.CRON_SECRET }),
  },
});
