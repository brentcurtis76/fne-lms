import { test, expect, type Page, type Request } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BASIS_NOTE, localDb, storageStatePath, tickList } from './support';
import { SITE_NAME } from '../../lib/correos-host/shell';

/**
 * The kit's screen «add the users of your platform» (`/admin/correos/usuarios`) with the SAMPLE host's people file
 * (`lib/correos-host/people.ts`): the people are the app's sign-in accounts, filtered by «Ciudad» and «Plan» (the
 * account's `app_metadata`), offered when their address is confirmed and the account is not suspended, and recorded
 * under the source name `host_users`. If your app replaced the sample's people file, change this spec with it (its
 * seed, filter names and words are the sample's).
 *
 *   S1  both filters by the search, on «Todos» at first; each narrows; both together; with the search; a change of
 *       filter goes back to the first page.
 *   S2  the page box ticks and unticks the page in view; partly ticked shows as such; at phone width one labelled box
 *       above the list, never two.
 *   S3  «everyone found» ticks every person on every page the search and filters show; the counter says how many;
 *       single people can be unticked; one control removes every tick.
 *   S4  the reason and its note are chosen by hand; nothing is chosen beforehand; an add without them adds nobody.
 *   S5  the button names people and lists; above 200 one more question names both; «no» keeps everything.
 *   S6  a large add (620 people, groups of 250) runs in groups with a progress line, everything frozen meanwhile;
 *       the result's numbers add up to the number asked.
 *   S7  a ticked person the check says may not be mailed is left out and counted, the others are added; when the
 *       check could not be made, that group stops, nobody is silently left out, and «Continuar» goes on with the same
 *       people, lists and reason.
 *   S8  a second add of the same people counts them all as already on the list.
 *   S9  the app's own site name (`SITE_NAME` of `lib/correos-host/shell.tsx`), the sample's words and filter names,
 *       and no word of the app the kit came from.
 *
 * THE SEED (beforeAll), on the LOCAL stack only (`localDb()`), invented people only: 620 sign-in accounts
 * `persona.plataforma.NNN@example.com` (no password; confirmed; «Ciudad» and «Plan» in `app_metadata`, set again on
 * every run), one suspended account, and four lists of this run (so the counts of each run are its own). A database
 * the tests have run against keeps these accounts and lists.
 */
const STAMP = `${Date.now()}`;
const BULK = 620;
const SEARCH_ALL = 'persona.plataforma.';
const CITIES = [
  { value: 'arica', label: 'Arica' },
  { value: 'temuco', label: 'Temuco' },
  { value: 'valparaiso', label: 'Valparaíso' },
] as const;
const PLANS = [
  { value: 'basico', label: 'Básico' },
  { value: 'completo', label: 'Completo' },
] as const;
const SUSPENDED = { email: 'cuenta.suspendida.plataforma@example.com', fullName: 'Cuenta Suspendida Inventada' };
const LIST_NAMES = {
  grande: `Usuarios E2E grande ${STAMP}`,
  otra: `Usuarios E2E otra ${STAMP}`,
  fuera: `Usuarios E2E fuera ${STAMP}`,
  grupos: `Usuarios E2E grupos ${STAMP}`,
};
const SCREEN = '/admin/correos/usuarios';
const ROUTE = '/api/admin/correos/usuarios';
const P = 'correos-usuarios';
/** The sample's words (`PEOPLE.screen` of the sample's people file), and the app's site name. */
const WORDS = {
  pageTitle: 'Agregar usuarios de la aplicación',
  title: 'Usuarios de la aplicación',
  emptyDescription: 'Solo aparecen cuentas con un correo válido y confirmado.',
  hiddenOne: 'En esta página hay 1 persona que no se ofrece: no tienen un correo válido y confirmado, o su cuenta está suspendida.',
  /** The site's name, from the app's own frame file (`SITE_NAME` in `lib/correos-host/shell.tsx`, step 5.1). */
  site: SITE_NAME,
};
const PAGE_BOX = 'Marcar a todas las personas de esta página';

const pad = (n: number) => String(n).padStart(3, '0');
const emailOf = (n: number) => `persona.plataforma.${pad(n)}@example.com`;
const cityOf = (n: number) => CITIES[n % 3].value;
const planOf = (n: number) => PLANS[n % 2].value;
/** How many of 1..BULK fit. */
const countOf = (fits: (n: number) => boolean) => Array.from({ length: BULK }, (_, index) => index + 1).filter(fits).length;

test.setTimeout(240_000);

type Account = { id: string; email?: string; email_confirmed_at?: string; banned_until?: string; app_metadata?: Record<string, unknown> };

async function allAccounts(db: SupabaseClient): Promise<Map<string, Account>> {
  const out = new Map<string, Account>();
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`[correos-e2e] could not list the local accounts: ${error.message}`);
    const users = (data?.users ?? []) as Account[];
    if (users.length === 0) return out;
    for (const user of users) out.set((user.email ?? '').toLowerCase(), user);
  }
  throw new Error('[correos-e2e] too many local accounts to list');
}

/** `fn` over `items`, at most `limit` at once. */
async function inTurns<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await fn(item);
      }
    })
  );
}

async function seedAccounts(db: SupabaseClient) {
  const existing = await allAccounts(db);
  const numbers = Array.from({ length: BULK }, (_, index) => index + 1);
  await inTurns(numbers, 8, async (n) => {
    const email = emailOf(n);
    const app_metadata = { ciudad: cityOf(n), plan: planOf(n) };
    const user_metadata = { full_name: `Persona Plataforma ${pad(n)}` };
    const found = existing.get(email);
    if (!found) {
      const { error } = await db.auth.admin.createUser({ email, email_confirm: true, app_metadata, user_metadata });
      if (error) throw new Error(`[correos-e2e] could not create the invented account ${email}: ${error.message}`);
      return;
    }
    const right =
      found.app_metadata?.ciudad === app_metadata.ciudad && found.app_metadata?.plan === app_metadata.plan && !!found.email_confirmed_at && !found.banned_until;
    if (right) return;
    const { error } = await db.auth.admin.updateUserById(found.id, { app_metadata, user_metadata, email_confirm: true, ban_duration: 'none' });
    if (error) throw new Error(`[correos-e2e] could not reset the invented account ${email}: ${error.message}`);
  });
  let suspended = existing.get(SUSPENDED.email)?.id;
  if (!suspended) {
    const { data, error } = await db.auth.admin.createUser({ email: SUSPENDED.email, email_confirm: true, user_metadata: { full_name: SUSPENDED.fullName } });
    if (error || !data.user) throw new Error(`[correos-e2e] could not create the invented suspended account: ${error?.message ?? 'no user'}`);
    suspended = data.user.id;
  }
  const { error: banError } = await db.auth.admin.updateUserById(suspended, { ban_duration: '876000h' });
  if (banError) throw new Error(`[correos-e2e] could not suspend the invented account: ${banError.message}`);
}

async function setSuspended(db: SupabaseClient, email: string, suspended: boolean) {
  const account = (await allAccounts(db)).get(email);
  if (!account) throw new Error(`[correos-e2e] the invented account ${email} is missing`);
  const { error } = await db.auth.admin.updateUserById(account.id, { ban_duration: suspended ? '876000h' : 'none' });
  if (error) throw new Error(`[correos-e2e] could not change the invented account ${email}: ${error.message}`);
}

async function membersOf(db: SupabaseClient, listName: string): Promise<number> {
  const { data: list, error } = await db.from('email_lists').select('id').eq('name', listName).maybeSingle();
  if (error || !list) throw new Error(`[correos-e2e] the list «${listName}» could not be read`);
  const { count, error: countError } = await db.from('email_list_members').select('id', { count: 'exact', head: true }).eq('list_id', list.id);
  if (countError) throw new Error(`[correos-e2e] the members of «${listName}» could not be counted: ${countError.message}`);
  return count ?? 0;
}

async function openScreen(page: Page) {
  await page.goto(SCREEN);
  await expect(page.getByTestId(P)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId(`${P}-filtro-ciudad`)).toBeVisible({ timeout: 30_000 });
}

/**
 * Searches and waits for the answer: `rows` rows, and, when more than a page is found, the pager's total (a page
 * of 25 rows alone cannot tell the searched page from the one before the search).
 */
async function search(page: Page, term: string, rows: number, total?: number) {
  await page.getByTestId(`${P}-buscar`).fill(term);
  if (total !== undefined) await expect(page.getByTestId(`${P}-paginas-range`)).toContainText(` de ${total} usuarios`, { timeout: 30_000 });
  await expect(page.getByTestId(`${P}-fila`)).toHaveCount(rows, { timeout: 30_000 });
}

async function chooseReason(page: Page) {
  await page.getByTestId(`${P}-motivo-customer_relationship`).check();
  await page.getByTestId(`${P}-nota`).fill(BASIS_NOTE);
}

async function tickEveryone(page: Page, found: number) {
  const everyone = page.getByTestId(`${P}-todos`);
  await expect(everyone).toContainText(`Marcar a todas las personas encontradas (${found})`, { timeout: 30_000 });
  await everyone.click();
  await expect(page.getByTestId(`${P}-elegidas`)).toHaveText(`Marcaste ${found} ${found === 1 ? 'persona' : 'personas'}.`, { timeout: 60_000 });
}

/** The result's numbers, digits only. */
async function resultNumbers(page: Page) {
  const out: Record<string, number> = {};
  for (const key of ['aceptadas', 'repetidas', 'bloqueadas', 'bajas', 'invalidas', 'fuera', 'total']) {
    const text = (await page.getByTestId(`correos-resultado-${key}`).textContent()) ?? '';
    const digits = text.replace(/\D/g, '');
    expect(digits, `the number «${key}» is shown`).not.toBe('');
    out[key] = Number(digits);
  }
  return out;
}

test.describe('Correos «Usuarios de la aplicación» (sample host) — admin', () => {
  test.use({ storageState: storageStatePath('admin') });

  test.beforeAll(async () => {
    test.setTimeout(300_000);
    const db = localDb();
    await seedAccounts(db);
    for (const name of Object.values(LIST_NAMES)) {
      const { error } = await db.from('email_lists').insert({ name, is_public: false });
      if (error) throw new Error(`[correos-e2e] could not create the list «${name}»: ${error.message}`);
    }
  });

  test('S9: the app\'s site name and the sample\'s words; the hidden sentence is the sample\'s; no word of the source app', async ({ page }) => {
    await openScreen(page);
    await expect(page).toHaveTitle(`${WORDS.pageTitle} · ${WORDS.site}`);
    await expect(page.getByText(WORDS.site).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: WORDS.title })).toBeVisible();
    await expect(page.getByTestId('correos-nav-usuarios')).toHaveText(WORDS.title);
    await expect(page.getByTestId('correos-nav-usuarios')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Ciudad', { exact: true })).toBeVisible();
    await expect(page.getByText('Plan', { exact: true })).toBeVisible();

    // The suspended account is found by the search but not offered: counted, in the sample's words.
    await page.getByTestId(`${P}-buscar`).fill('cuenta.suspendida.plataforma');
    await expect(page.getByTestId(`${P}-ocultas`)).toHaveText(WORDS.hiddenOne, { timeout: 30_000 });
    await expect(page.getByText('Nadie coincide')).toBeVisible();
    await expect(page.getByText(WORDS.emptyDescription)).toBeVisible();

    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/\bgenera\b|colegio de prueba|nueva educaci/i);
  });

  test('S1: both filters on «Todos» at first; each narrows; both together; with the search; back to page 1', async ({ page }) => {
    await openScreen(page);
    const city = page.getByTestId(`${P}-filtro-ciudad`);
    const plan = page.getByTestId(`${P}-filtro-plan`);
    await expect(city).toHaveValue('');
    await expect(plan).toHaveValue('');

    // persona.plataforma.001 to 009: Temuco = 1, 4, 7; Básico = 2, 4, 6, 8; both = 4.
    await search(page, `${SEARCH_ALL}00`, 9);
    await city.selectOption({ label: 'Temuco' });
    await expect(page.getByTestId(`${P}-fila`)).toHaveCount(3, { timeout: 30_000 });
    for (const n of [1, 4, 7]) await expect(page.getByTestId(`${P}-fila`).filter({ hasText: emailOf(n) })).toBeVisible();
    await plan.selectOption({ label: 'Básico' });
    await expect(page.getByTestId(`${P}-fila`)).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByTestId(`${P}-fila`)).toContainText(emailOf(4));
    await city.selectOption('');
    await expect(page.getByTestId(`${P}-fila`)).toHaveCount(4, { timeout: 30_000 });
    await plan.selectOption('');
    await expect(page.getByTestId(`${P}-fila`)).toHaveCount(9, { timeout: 30_000 });

    // A change of filter goes back to the first page.
    await search(page, SEARCH_ALL, 25, BULK);
    const range = page.getByTestId(`${P}-paginas-range`);
    await expect(range).toHaveText(`Mostrando 1–25 de ${BULK} usuarios`);
    await page.getByTestId(`${P}-paginas-next`).click();
    await expect(range).toHaveText(`Mostrando 26–50 de ${BULK} usuarios`, { timeout: 30_000 });
    await city.selectOption({ label: 'Temuco' });
    await expect(range).toHaveText(`Mostrando 1–25 de ${countOf((n) => n % 3 === 1)} usuarios`, { timeout: 30_000 });
  });

  test('S2: the page box ticks and unticks the page in view, and shows a partly ticked page', async ({ page }) => {
    await openScreen(page);
    await search(page, SEARCH_ALL, 25, BULK);
    const counter = page.getByTestId(`${P}-elegidas`);
    const box = page.getByTestId(`${P}-todos-pagina`);
    await expect(page.getByRole('checkbox', { name: PAGE_BOX })).toHaveCount(1);
    await box.check();
    await expect(counter).toHaveText('Marcaste 25 personas.');
    await box.uncheck();
    await expect(counter).toHaveText('Todavía no marcaste a nadie.');
    await page.getByTestId(`${P}-fila`).first().getByTestId(`${P}-elegir`).check();
    await expect(counter).toHaveText('Marcaste 1 persona.');
    expect(await box.evaluate((element) => (element as HTMLInputElement).indeterminate)).toBe(true);
    await box.click();
    await expect(counter).toHaveText('Marcaste 25 personas.');
    await page.getByTestId(`${P}-quitar-marcas`).click();
    await expect(counter).toHaveText('Todavía no marcaste a nadie.');
  });

  test.describe('at phone width (390 px)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('S2: one labelled box above the list, never two', async ({ page }) => {
      await openScreen(page);
      await search(page, `${SEARCH_ALL}00`, 9);
      await expect(page.getByRole('checkbox', { name: PAGE_BOX })).toHaveCount(1);
      await expect(page.getByTestId(`${P}-todos-pagina-movil`)).toBeVisible();
      await expect(page.getByTestId(`${P}-todos-pagina`)).toBeHidden();
      await expect(page.getByTestId(`${P}-todos-pagina-movil-caja`)).toContainText(PAGE_BOX);
      await page.getByTestId(`${P}-todos-pagina-movil`).check();
      await expect(page.getByTestId(`${P}-elegidas`)).toHaveText('Marcaste 9 personas.');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(1);
    });
  });

  test('S3: everyone found on every page; the counter; untick one; remove every tick', async ({ page }) => {
    await openScreen(page);
    await search(page, SEARCH_ALL, 25, BULK);
    await page.getByTestId(`${P}-filtro-ciudad`).selectOption({ label: 'Temuco' });
    const temuco = countOf((n) => n % 3 === 1);
    await tickEveryone(page, temuco);
    await expect(page.getByTestId(`${P}-reuniendo`)).toHaveText('');
    // Every row of the first page is ticked, and so is a row of a later page.
    await expect(page.getByTestId(`${P}-todos-pagina`)).toBeChecked();
    await page.getByTestId(`${P}-paginas-next`).click();
    await expect(page.getByTestId(`${P}-paginas-range`)).toHaveText(`Mostrando 26–50 de ${temuco} usuarios`, { timeout: 30_000 });
    await expect(page.getByTestId(`${P}-todos-pagina`)).toBeChecked();
    await page.getByTestId(`${P}-fila`).first().getByTestId(`${P}-elegir`).uncheck();
    await expect(page.getByTestId(`${P}-elegidas`)).toHaveText(`Marcaste ${temuco - 1} personas.`);
    await page.getByTestId(`${P}-quitar-marcas`).click();
    await expect(page.getByTestId(`${P}-elegidas`)).toHaveText('Todavía no marcaste a nadie.');
  });

  test('S4: the reason is chosen by hand, nothing beforehand; without it nobody is added', async ({ page }) => {
    const db = localDb();
    await openScreen(page);
    await search(page, `${SEARCH_ALL}00`, 9);
    await page.getByTestId(`${P}-fila`).first().getByTestId(`${P}-elegir`).check();
    await tickList(page, P, LIST_NAMES.otra);
    for (const basis of ['consent_form', 'customer_relationship', 'manual_verified']) {
      await expect(page.getByTestId(`${P}-motivo-${basis}`)).not.toBeChecked();
    }
    await expect(page.getByTestId(`${P}-nota`)).toHaveValue('');
    const posts: Request[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(ROUTE)) posts.push(request);
    });
    await page.getByTestId(`${P}-agregar`).click();
    await expect(page.getByTestId(`${P}-error`)).toBeVisible({ timeout: 30_000 });
    // A basis without its note is refused too.
    await page.getByTestId(`${P}-motivo-customer_relationship`).check();
    await page.getByTestId(`${P}-agregar`).click();
    await expect(page.getByTestId(`${P}-error`)).toBeVisible();
    expect(posts).toHaveLength(0);
    expect(await membersOf(db, LIST_NAMES.otra)).toBe(0);
    // The route refuses an add without them too, before anything is written.
    const { data: list } = await db.from('email_lists').select('id').eq('name', LIST_NAMES.otra).single();
    const accounts = await allAccounts(db);
    const answer = await page.request.post(ROUTE, { data: { user_ids: [accounts.get(emailOf(1))!.id], list_ids: [list!.id] } });
    expect(answer.status()).toBe(400);
    expect(await membersOf(db, LIST_NAMES.otra)).toBe(0);
  });

  test('S5, S6, S8: a large add asks once more, runs in groups frozen, adds up; the second add finds everyone there', async ({ page }) => {
    await openScreen(page);
    await search(page, SEARCH_ALL, 25, BULK);
    await tickEveryone(page, BULK);
    await tickList(page, P, LIST_NAMES.grande);
    await tickList(page, P, LIST_NAMES.otra);
    await chooseReason(page);
    const button = page.getByTestId(`${P}-agregar`);
    await expect(button).toHaveText(`Agregar ${BULK} personas a 2 listas`);

    // Hold the first group's request until the frozen screen has been looked at.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posts = 0;
    await page.route(`**${ROUTE}`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts += 1;
      if (posts === 1) await held;
      return route.continue();
    });

    // S5: one more question names both numbers; «no» keeps everything and sends nothing.
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`¿Agregar a ${BULK} personas?`);
    await expect(dialog).toContainText(`Vas a agregar ${BULK} personas a 2 listas.`);
    await page.getByTestId(`${P}-confirmar-cancel`).click();
    await expect(dialog).toHaveCount(0);
    expect(posts).toBe(0);
    await expect(page.getByTestId(`${P}-elegidas`)).toHaveText(`Marcaste ${BULK} personas.`);
    await expect(page.locator(`[data-testid="${P}-lista"][data-list-name="${LIST_NAMES.grande}"]`)).toBeChecked();
    await expect(page.locator(`[data-testid="${P}-lista"][data-list-name="${LIST_NAMES.otra}"]`)).toBeChecked();
    await expect(page.getByTestId(`${P}-motivo-customer_relationship`)).toBeChecked();
    await expect(page.getByTestId(`${P}-nota`)).toHaveValue(BASIS_NOTE);

    // S6: in groups (250, 250, 120), with a progress line, everything frozen meanwhile.
    await button.click();
    await page.getByTestId(`${P}-confirmar-confirm`).click();
    await expect(page.getByTestId(`${P}-progreso-texto`)).toHaveText(`Agregando: 0 de ${BULK} personas`, { timeout: 30_000 });
    await expect(page.getByTestId(`${P}-buscar`)).toBeDisabled();
    await expect(page.getByTestId(`${P}-todos`)).toBeDisabled();
    await expect(page.getByTestId(`${P}-quitar-marcas`)).toBeDisabled();
    await expect(page.getByTestId(`${P}-nota`)).toBeDisabled();
    await expect(button).toBeDisabled();
    release();
    await expect(page.getByTestId('correos-resultado')).toBeVisible({ timeout: 180_000 });
    expect(posts).toBe(3);
    const first = await resultNumbers(page);
    expect(first.total).toBe(BULK);
    expect(first.fuera).toBe(0);
    expect(first.aceptadas + first.repetidas, 'added now (or, on a retry, already there)').toBe(BULK);
    expect(first.bloqueadas + first.bajas + first.invalidas).toBe(0);
    await expect(page.getByTestId('correos-resultado-suma')).toHaveText(`Las seis cifras suman ${BULK}, el total.`);
    expect(await membersOf(localDb(), LIST_NAMES.grande)).toBe(BULK);

    // S8: the same people again: all already on the list. The reason is asked again (nothing carried over).
    await page.getByTestId(`${P}-otra-vez`).click();
    await expect(page.getByTestId(`${P}-motivo-customer_relationship`)).not.toBeChecked();
    await expect(page.getByTestId(`${P}-nota`)).toHaveValue('');
    await tickEveryone(page, BULK);
    await chooseReason(page);
    await expect(button).toHaveText(`Agregar ${BULK} personas a 2 listas`);
    await button.click();
    await page.getByTestId(`${P}-confirmar-confirm`).click();
    await expect(page.getByTestId('correos-resultado')).toBeVisible({ timeout: 180_000 });
    const second = await resultNumbers(page);
    expect(second.total).toBe(BULK);
    expect(second.repetidas).toBe(BULK);
    expect(second.aceptadas).toBe(0);
    expect(second.fuera).toBe(0);
  });

  test('S7: a ticked person who may no longer be mailed is left out and counted; the others are added', async ({ page }) => {
    const db = localDb();
    const banned = emailOf(12);
    try {
      await openScreen(page);
      // persona.plataforma.010 to 019.
      await search(page, `${SEARCH_ALL}01`, 10);
      await page.getByTestId(`${P}-todos-pagina`).check();
      await expect(page.getByTestId(`${P}-elegidas`)).toHaveText('Marcaste 10 personas.');
      // Behind the screen's back, one of them is suspended: the check at the moment of adding leaves them out.
      await setSuspended(db, banned, true);
      await tickList(page, P, LIST_NAMES.fuera);
      await chooseReason(page);
      await page.getByTestId(`${P}-agregar`).click();
      await expect(page.getByTestId('correos-resultado')).toBeVisible({ timeout: 60_000 });
      const numbers = await resultNumbers(page);
      expect(numbers.fuera).toBe(1);
      expect(numbers.total).toBe(10);
      expect(numbers.aceptadas + numbers.repetidas).toBe(9);
      await expect(page.getByTestId('correos-resultado')).toContainText('No se agregaron porque ya no se les puede escribir');
      await expect(page.getByTestId('correos-resultado-suma')).toHaveText('Las seis cifras suman 10, el total.');
      expect(await membersOf(db, LIST_NAMES.fuera)).toBe(9);
    } finally {
      await setSuspended(db, banned, false);
    }
  });

  test('S7: when the check could not be made the group stops, nothing is lost, and «Continuar» sends the same group', async ({ page }) => {
    const basico = countOf((n) => n % 2 === 0);
    const bodies: Record<string, unknown>[] = [];
    await page.route(`**${ROUTE}`, async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      bodies.push(request.postDataJSON());
      // The second group, once: the answer the route gives when the check could not be made (nothing written).
      if (bodies.length === 2) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'No pudimos comprobar a quién se puede escribir. De este grupo no se agregó a nadie. Inténtalo de nuevo en un momento.',
            code: 'check_failed',
            written: 'nothing',
          }),
        });
      }
      return route.continue();
    });
    await openScreen(page);
    await search(page, SEARCH_ALL, 25, BULK);
    await page.getByTestId(`${P}-filtro-plan`).selectOption({ label: 'Básico' });
    await tickEveryone(page, basico);
    await tickList(page, P, LIST_NAMES.grupos);
    await chooseReason(page);
    await page.getByTestId(`${P}-agregar`).click();
    await page.getByTestId(`${P}-confirmar-confirm`).click();

    const stopped = page.getByTestId(`${P}-detenido`);
    await expect(stopped).toBeVisible({ timeout: 60_000 });
    await expect(stopped).toContainText(`Se detuvo: se procesaron 250 de ${basico} personas.`);
    await expect(stopped).toContainText(`Un grupo de ${basico - 250} personas no se agregó: No pudimos comprobar a quién se puede escribir.`);
    await expect(page.getByTestId(`${P}-buscar`)).toBeDisabled();
    await page.getByTestId(`${P}-continuar`).click();
    await expect(page.getByTestId('correos-resultado')).toBeVisible({ timeout: 60_000 });
    expect(bodies).toHaveLength(3);
    // The same people, lists and reason as the group that stopped.
    expect(bodies[2]).toEqual(bodies[1]);
    expect((bodies[1].user_ids as string[]).length).toBe(basico - 250);
    const numbers = await resultNumbers(page);
    expect(numbers.total).toBe(basico);
    expect(numbers.fuera).toBe(0);
    expect(numbers.aceptadas + numbers.repetidas).toBe(basico);
    expect(await membersOf(localDb(), LIST_NAMES.grupos)).toBe(basico);
  });

  test('the route: an id of nobody is left out and counted; an id that is not well formed is refused (400)', async ({ page }) => {
    const db = localDb();
    const { data: list } = await db.from('email_lists').select('id').eq('name', LIST_NAMES.fuera).single();
    const reason = { legal_basis: 'customer_relationship', basis_note: BASIS_NOTE };
    const nobody = await page.request.post(ROUTE, { data: { user_ids: ['00000000-0000-4000-8000-000000000000'], list_ids: [list!.id], ...reason } });
    expect(nobody.status()).toBe(200);
    expect(await nobody.json()).toMatchObject({ left_out: 1, asked: 1, counts: { total: 0, accepted: 0 } });
    const malformed = await page.request.post(ROUTE, { data: { user_ids: ['no-es-un-id'], list_ids: [list!.id], ...reason } });
    expect(malformed.status()).toBe(400);
  });
});

test.describe('Correos «Usuarios de la aplicación» — signed in, not an admin', () => {
  test.use({ storageState: storageStatePath('member') });

  test('is kept out of the screen and the route', async ({ page }) => {
    await page.goto(SCREEN);
    await expect(page).toHaveURL(/^[^?]*:\d+\/(\?|$)/, { timeout: 30_000 });
    const list = await page.request.get(`${ROUTE}?page=1`);
    expect(list.status()).toBe(403);
    expect(await list.text()).not.toContain('@example');
    const add = await page.request.post(ROUTE, { data: { user_ids: [], list_ids: [], legal_basis: 'manual_verified', basis_note: 'x' } });
    expect(add.status()).toBe(403);
  });
});

test.describe('Correos «Usuarios de la aplicación» — visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is sent to sign in, and the route answers 401', async ({ page }) => {
    await page.goto(SCREEN);
    await expect(page).toHaveURL(/\/correos-login\?next=/, { timeout: 30_000 });
    const answer = await page.request.get(`${ROUTE}?page=1`);
    expect(answer.status()).toBe(401);
  });
});
