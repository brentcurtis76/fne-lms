/**
 * The Correos kit's browser tests. Run from the app's root:
 *
 *   npx playwright test -c playwright.correos.config.ts
 *
 * What it does:
 *   - reads `.env.local` (and `.env`) for the names the tests need, without overriding a value already set;
 *   - refuses to start unless `NEXT_PUBLIC_SUPABASE_URL` is a LOCAL Supabase (127.0.0.1 or localhost): the tests
 *     write invented users and contacts with the service-role key;
 *   - starts the app with `next dev` on `CORREOS_E2E_PORT` (default 3000) with the test mail outbox switched on
 *     (`E2E_MAIL_OUTBOX`, a file under `.correos-e2e/`: every message is written there instead of being sent),
 *     `CORREOS_SITE_URL` set to that address, and `CRON_SECRET` (yours, or a local test value) so the tests can call
 *     the per-minute timer route themselves. `next dev` because the outbox refuses to work in a production build;
 *   - runs `setup` first (the seed and the two sign-ins, `tests/correos-e2e/seed-and-sign-in.setup.ts`), then the
 *     specs, one at a time in one browser (Chromium).
 * Nothing here is used by the app itself. `.correos-e2e/` holds the sign-in states and the outbox: keep it out of git.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const ROOT = resolve(__dirname);

/** Loads KEY=VALUE lines of the app's env files into process.env, never overriding a value already set. */
function loadEnvFile(name: string) {
  const path = join(ROOT, name);
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

// The same refusal as tests/correos-e2e/local-only.ts, before the app is even started.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(supabaseUrl)) {
  throw new Error('[correos-e2e] NEXT_PUBLIC_SUPABASE_URL must be a local Supabase (http://127.0.0.1:<port>); these tests never run against a hosted project.');
}

const PORT = Number(process.env.CORREOS_E2E_PORT || 3000);
const BASE_URL = `http://localhost:${PORT}`;
const E2E_DIR = join(ROOT, '.correos-e2e');
mkdirSync(E2E_DIR, { recursive: true });

// Set here so that the test processes (which load this file too) and the app see the same values.
process.env.CORREOS_E2E_DIR = E2E_DIR;
process.env.E2E_MAIL_OUTBOX = join(E2E_DIR, 'outbox.jsonl');
process.env.CRON_SECRET = process.env.CRON_SECRET || 'correos-e2e-local-timer-secret';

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
    env: {
      ...(process.env as Record<string, string>),
      E2E_MAIL_OUTBOX: process.env.E2E_MAIL_OUTBOX,
      CORREOS_SITE_URL: BASE_URL,
      CRON_SECRET: process.env.CRON_SECRET,
    },
  },
});
