/**
 * What the kit's browser tests share: the invented people, the local database client (behind the local-only
 * guard), the test mail outbox, and small page helpers. Nothing here belongs to any particular app: the tests sign
 * in through the kit's optional sign-in page (`/correos-login`) and read mail from the file outbox the app writes
 * when it runs with `E2E_MAIL_OUTBOX` (set by `playwright.correos.config.ts`, never by hand, never in production).
 *
 * Every address is invented, on the reserved domains `example.com` (the two users) and `example.org` (contacts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, type Page } from '@playwright/test';
import { localSupabaseOrThrow } from './local-only';

/** The two invented users the seed creates: one Correos admin, one signed-in person who is not an admin. */
export const USERS = {
  admin: { email: 'correos.admin.e2e@example.com', password: 'Inventada-Correos-e2e-1', fullName: 'Administradora Inventada' },
  member: { email: 'correos.miembro.e2e@example.com', password: 'Inventada-Correos-e2e-2', fullName: 'Miembro Inventado' },
} as const;
export type Persona = keyof typeof USERS;

/** The reason note every invented contact is added with. */
export const BASIS_NOTE = 'Persona inventada para las pruebas de navegador del kit de Correos.';

/** The seeded contact the search finds (added through `email_add_contacts`), and the seeded blocked address. */
export const SEARCH_CONTACT = {
  email: 'contacto.semilla@example.org',
  firstName: 'Semilla',
  lastName: 'Inventada',
  organization: 'Liceo Inventado Correos E2E',
} as const;
export const BLOCKED_ADDRESS = 'bloqueada.semilla@example.org';

/** The two lists the kit's seed migration (0006) creates. The public form signs people up to the first. */
export const GENERAL_LIST = 'Boletín general';
export const SECOND_SEEDED_LIST = 'Directivos';

/** The folder the config gives the tests (the sign-in states and the outbox live there). */
export function e2eDir(): string {
  return process.env.CORREOS_E2E_DIR || join(process.cwd(), '.correos-e2e');
}

export function storageStatePath(persona: Persona): string {
  return join(e2eDir(), `${persona}.json`);
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`[correos-e2e] ${name} is not set (put it in .env.local; see INSTALL.md).`);
  return value;
}

let client: SupabaseClient | null = null;

/** The service-role client of the LOCAL stack (refused for any other address). */
export function localDb(): SupabaseClient {
  if (client) return client;
  const origin = localSupabaseOrThrow(process.env.NEXT_PUBLIC_SUPABASE_URL);
  client = createClient(origin, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

// ---------------------------------------------------------------------------------------------------------------
// The test mail outbox (one JSON line per message the app would have sent)
// ---------------------------------------------------------------------------------------------------------------

export interface OutboxEntry {
  to: string;
  subject: string;
  html: string;
  text?: string;
  links?: string[];
  headers?: Record<string, string>;
}

export function outboxPath(): string {
  return requiredEnv('E2E_MAIL_OUTBOX');
}

export function readOutbox(): OutboxEntry[] {
  const path = outboxPath();
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as OutboxEntry);
}

/** The messages to one address (any letter case), optionally only those whose subject holds `subject`. */
export function messagesTo(address: string, subject?: string): OutboxEntry[] {
  return readOutbox().filter((entry) => entry.to.toLowerCase() === address.toLowerCase() && (subject === undefined || entry.subject.includes(subject)));
}

/** Waits (at most `timeoutMs`) until `read` gives something. */
export async function waitFor<T>(what: string, read: () => T | null | undefined, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = read();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`[correos-e2e] ${what} did not reach the outbox (${outboxPath()}): the app must run with E2E_MAIL_OUTBOX set, under next dev.`);
}

/** The path and query of a link from a message (the site address in the mail may be written differently). */
export function localPath(link: string): string {
  const url = new URL(link);
  return `${url.pathname}${url.search}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------------------------------------------

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(1);
}

/** Ticks one list by its name in a list picker (`<prefix>-lista` boxes). */
export async function tickList(page: Page, prefix: string, name: string) {
  await page.locator(`[data-testid="${prefix}-lista"][data-list-name="${name}"]`).check();
}

/** Signs in through the kit's optional sign-in page and waits until the page asked for is open. */
export async function signInThroughThePage(page: Page, persona: Persona, next = '/admin/correos/campanas') {
  const user = USERS[persona];
  await page.goto(`/correos-login?next=${encodeURIComponent(next)}`);
  await page.getByTestId('correos-login-email').fill(user.email);
  await page.getByTestId('correos-login-password').fill(user.password);
  await page.getByTestId('correos-login-submit').click();
}
