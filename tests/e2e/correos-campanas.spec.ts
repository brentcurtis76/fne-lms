import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { ensureStorageState, storageStatePath } from './helpers/auth';
import { E2E_MAIL_OUTBOX } from '../../playwright.config';
import fixtures from '../../scripts/ci/e2e-fixtures.json';

/**
 * CORREOS r3 — the campaign screens as an admin, with invented people only: W1 (a campaign with the three kinds
 * of block, moved up and down, saved and reopened the same), W2 (the preview in the real template, desktop and
 * phone width), W3 (a test to the admin's own address, read from the mail outbox), W4 (an invented list of three
 * invented people, the number, «Enviar ahora» asked once), then the per-minute timer route called with the
 * stand's CRON_SECRET, S12 and R6 (progress and the report agree with the outbox), S10 (both unsubscribe
 * headers on every message). The list, the editor and the report at 390 px without sideways scrolling, and the
 * list with a long draft subject at 1280 and 390 px likewise. W5 on the
 * screen side: a docente sees no «Correos» entry and gets no page and no route; a visitor is sent to sign in.
 *
 * No real mail is sent: the app records every message in the local outbox (`E2E_MAIL_OUTBOX`) and has no mail key.
 * Everything this spec reads it creates itself first, with a per-run stamp (a list, its people and a campaign
 * are never deleted), so it depends on no other spec's data. Requires the seeded local Supabase stack.
 */
const STAMP = `${Date.now()}`;
const ADMIN_EMAIL = fixtures.users.admin.email;
const CRON_SECRET = process.env.CRON_SECRET ?? '';
// A 1 x 1 PNG, invented.
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test.setTimeout(240_000);

interface OutboxEntry {
  to: string;
  subject: string;
  html: string;
  headers?: Record<string, string>;
}

function readOutbox(): OutboxEntry[] {
  if (!existsSync(E2E_MAIL_OUTBOX)) return [];
  return readFileSync(E2E_MAIL_OUTBOX, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as OutboxEntry);
}

function messagesTo(address: string, subject: string): OutboxEntry[] {
  return readOutbox().filter((entry) => entry.to.toLowerCase() === address.toLowerCase() && entry.subject.includes(subject));
}

async function waitFor<T>(what: string, read: () => T | null, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = read();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`[correos-campanas] ${what} did not reach ${E2E_MAIL_OUTBOX}: the app must run with E2E_MAIL_OUTBOX set.`);
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(1);
}

/**
 * The sidebar's «Correos» links, after opening the admin group that holds it when it is closed. It first waits
 * for that group to be drawn: right after the page loads the admin groups are not there yet, and a closed group
 * draws none of its entries, so deciding before then would leave the group closed.
 */
async function sidebarCorreosLinks(page: Page) {
  const links = page.locator('[data-testid="global-sidebar"] a[href="/admin/correos/campanas"]');
  const group = page.getByTestId('sidebar-item-personas').first();
  await expect(group).toBeVisible({ timeout: 30_000 });
  if ((await links.count()) === 0) await group.click();
  return links;
}

test.describe('Correos campaigns — admin', () => {
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  test('a campaign from the first word to the report, with the outbox as witness', async ({ page }) => {
    expect(CRON_SECRET, 'CRON_SECRET of the local stand').not.toBe('');

    // An invented list with three invented people, made through the admin routes (nothing seeded is used).
    const listName = `Campaña E2E ${STAMP}`;
    const list = await page.request.post('/api/admin/correos/listas', { data: { name: listName, is_public: false } });
    expect(list.status()).toBe(201);
    const listId = ((await list.json()) as { id: string }).id;
    const people = [1, 2, 3].map((n) => `campana.${STAMP}.${n}@example.test`);
    for (const email of people) {
      const added = await page.request.post('/api/admin/correos/contactos', {
        data: { email, first_name: 'Persona', last_name: 'Inventada', list_ids: [listId], legal_basis: 'manual_verified', basis_note: fixtures.correos.basisNote },
      });
      expect(added.status(), await added.text()).toBeLessThan(300);
    }

    // The sidebar's one entry leads to the campaigns list.
    await page.goto('/dashboard');
    const entry = await sidebarCorreosLinks(page);
    await expect(entry.first()).toBeVisible({ timeout: 30_000 });
    await entry.first().click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas$/, { timeout: 30_000 });
    await expect(page.getByTestId('correos-campanas')).toBeVisible();

    // W1: a new campaign; the first save creates it.
    const subject = `Campaña inventada ${STAMP}`;
    await page.getByTestId('correos-campanas-nueva').click();
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-editor-asunto').fill(subject);
    await page.getByTestId('correos-editor-vista-previa').fill('Una línea inventada');
    await page.getByTestId('correos-bloque-titulo').fill('Hola');
    await page.getByTestId('correos-bloque-texto').fill('Un texto **inventado** con [un enlace](https://example.test/a)\n\n- uno\n- dos');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
    const campaignId = /campanas\/([0-9a-f-]{36})/.exec(page.url())![1];
    await expect(page.getByTestId('correos-editor-resultado')).toContainText('Campaña guardada');

    // A button without a link is refused beside its field, in plain Spanish.
    await page.getByTestId('correos-agregar-boton').click();
    await page.getByTestId('correos-bloque-boton-texto').fill('Ver más');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page.getByTestId('correos-bloque-boton-enlace')).toHaveAttribute('aria-invalid', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor')).toContainText('necesita un enlace');
    await page.getByTestId('correos-bloque-boton-enlace').fill('https://example.test/mas');

    // A picture, uploaded, with its description.
    await page.getByTestId('correos-agregar-imagen').click();
    await page.getByTestId('correos-bloque-imagen-archivo').setInputFiles({ name: 'inventada.png', mimeType: 'image/png', buffer: PICTURE });
    const blocks = page.getByTestId('correos-bloque');
    await expect(blocks.nth(2).locator('img')).toHaveCount(1, { timeout: 30_000 });
    await page.getByTestId('correos-bloque-imagen-descripcion').fill('Un punto inventado');

    // Up and down: text, button, picture -> text, picture, button.
    await page.getByRole('button', { name: 'Subir el bloque 3' }).click();
    await expect(blocks.nth(1)).toHaveAttribute('data-kind', 'picture');
    await page.getByRole('button', { name: 'Bajar el bloque 1' }).click();
    await page.getByRole('button', { name: 'Subir el bloque 2' }).click();
    await expect(blocks).toHaveCount(3);
    const kinds = async () => blocks.evaluateAll((cards) => cards.map((card) => card.getAttribute('data-kind')));
    expect(await kinds()).toEqual(['text', 'picture', 'button']);
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page.getByTestId('correos-editor-resultado')).toContainText('Cambios guardados', { timeout: 30_000 });

    // Reopening gives the same content.
    await page.goto(`/admin/correos/campanas/${campaignId}`);
    await expect(blocks).toHaveCount(3, { timeout: 30_000 });
    expect(await kinds()).toEqual(['text', 'picture', 'button']);
    await expect(page.getByTestId('correos-editor-asunto')).toHaveValue(subject);
    await expect(page.getByTestId('correos-bloque-titulo')).toHaveValue('Hola');
    await expect(page.getByTestId('correos-bloque-imagen-descripcion')).toHaveValue('Un punto inventado');
    await expect(page.getByTestId('correos-bloque-boton-enlace')).toHaveValue('https://example.test/mas');

    // 390 wide: the editor, loaded at that width as a phone would.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(blocks).toHaveCount(3, { timeout: 30_000 });
    await expectNoSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expect(blocks).toHaveCount(3, { timeout: 30_000 });

    // W2: the preview, in a frame that cannot run scripts, at desktop and phone width.
    await page.getByTestId('correos-campana-tab-vista-previa').click();
    const frame = page.getByTestId('correos-campana-marco');
    await expect(frame).toBeVisible({ timeout: 30_000 });
    await expect(frame).toHaveAttribute('sandbox', '');
    await expect(frame).toHaveAttribute('srcdoc', /inventado/);
    await expect(frame).toHaveAttribute('srcdoc', /Ver más/);
    await expect(frame).toHaveAttribute('srcdoc', /Un punto inventado/);
    await page.getByTestId('correos-campana-ancho-telefono').click();
    await expect(frame).toHaveAttribute('style', /width: 375px/);

    // W3: a test to the admin's own address only.
    const before = messagesTo(ADMIN_EMAIL, subject).length;
    await page.getByTestId('correos-campana-prueba').click();
    // The stand has no mail key: release 1's single-message path records the message in the outbox and then
    // answers «not configured», which the screen says plainly. With a key it says «Prueba enviada».
    await expect(page.getByTestId('correos-campana-prueba-resultado')).toContainText(/Prueba enviada|no está configurado/, { timeout: 30_000 });
    const testMessage = await waitFor('the test message', () => {
      const all = messagesTo(ADMIN_EMAIL, subject);
      return all.length > before ? all[all.length - 1] : null;
    });
    expect(testMessage.subject).toContain('[PRUEBA]');
    for (const email of people) expect(messagesTo(email, subject)).toHaveLength(0);

    // W4: the lists, then the number from the route, then «Enviar ahora» asked once with the number.
    await page.getByTestId('correos-campana-tab-envio').click();
    await expect(page.getByTestId('correos-envio-continuar')).toBeDisabled({ timeout: 30_000 });
    await expect(page.getByTestId('correos-envio-por-que')).toContainText('Elige al menos una lista');
    await page.locator(`[data-testid="correos-envio-lista"][data-list-name="${listName}"]`).check();
    await page.getByTestId('correos-envio-continuar').click();
    await expect(page.getByTestId('correos-envio-numero')).toHaveText('Se enviará a 3 personas.', { timeout: 30_000 });
    await page.getByTestId('correos-envio-enviar').click();
    await expect(page.getByText('¿Enviar ahora a 3 personas?')).toBeVisible();
    await page.getByTestId('correos-envio-confirmar-confirm').click();
    await expect(page).toHaveURL(new RegExp(`/admin/correos/campanas/${campaignId}/progreso$`), { timeout: 30_000 });

    // The per-minute timer route, called as the scheduler calls it, until the campaign is done.
    const refused = await page.request.get('/api/cron/correos-envios');
    expect(refused.status()).toBe(401);
    let state = '';
    for (let run = 0; run < 6 && state !== 'sent'; run += 1) {
      const ran = await page.request.get('/api/cron/correos-envios', { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
      expect(ran.status()).toBe(200);
      const report = await page.request.get(`/api/admin/correos/campanas/${campaignId}/informe`);
      state = ((await report.json()) as { report: { state: string } }).report.state;
    }
    expect(state).toBe('sent');

    // S10: each person got exactly one message, with both unsubscribe headers.
    const sent = people.map((email) => messagesTo(email, subject));
    for (const messages of sent) {
      expect(messages).toHaveLength(1);
      expect(messages[0].subject).not.toContain('[PRUEBA]');
      expect(messages[0].headers?.['List-Unsubscribe']).toMatch(/^<https?:\/\/.+>/);
      expect(messages[0].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    }
    const outboxCount = sent.flat().length;

    // S12: progress agrees with the outbox.
    await page.reload();
    await expect(page.getByTestId('correos-progreso-sent')).toHaveText(String(outboxCount), { timeout: 30_000 });
    await expect(page.getByTestId('correos-progreso-waiting')).toHaveText('0');
    await expect(page.getByTestId('correos-progreso-estado')).toHaveText('Enviada');
    await expect(page.getByTestId('correos-progreso-detener')).toHaveCount(0);

    // R6: the report agrees with the outbox.
    await page.getByTestId('correos-campana-tab-informe').click();
    const sentRow = page.getByTestId('correos-informe-sent');
    await expect(sentRow.getByTestId('correos-informe-cantidad')).toHaveText(String(outboxCount), { timeout: 30_000 });
    await expect(sentRow.getByTestId('correos-informe-porcentaje')).toHaveText('100,0 %');
    await expect(page.getByTestId('correos-informe-personas')).toHaveText('3 personas');
    await expect(page.getByTestId('correos-informe-opened')).toContainText('aproximado');

    // 390 wide: the report and the list.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(sentRow.getByTestId('correos-informe-cantidad')).toHaveText(String(outboxCount), { timeout: 30_000 });
    await expectNoSidewaysScroll(page);
    await page.goto('/admin/correos/campanas');
    const row = page.locator(`[data-testid="correos-campana-fila"][data-subject="${subject}"]`);
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByTestId('correos-campana-fila-estado')).toHaveText('Enviada');
    await expect(row.getByTestId('correos-campana-fila-personas')).toHaveText('3', { timeout: 30_000 });
    await expectNoSidewaysScroll(page);

    // A started campaign's content opens read-only.
    await page.goto(`/admin/correos/campanas/${campaignId}`);
    await expect(page.getByTestId('correos-editor-solo-lectura')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-guardar')).toHaveCount(0);
  });

  test('the list with a draft whose subject is long: the page never scrolls sideways at 1280 or 390', async ({ page }) => {
    // An invented draft with a subject of about 150 characters, made through the admin route (no list, nobody mailed).
    const subject = `Campaña inventada de asunto largo ${STAMP} para ver que la lista de campañas no se ensancha hacia el lado cuando el asunto ocupa muchas letras`;
    expect(subject.length).toBeGreaterThanOrEqual(140);
    const created = await page.request.post('/api/admin/correos/campanas', {
      data: { subject, previewLine: 'Una línea inventada', blocks: [{ kind: 'text', body: 'Un texto inventado.' }], listIds: [] },
    });
    expect(created.status(), await created.text()).toBe(201);

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/admin/correos/campanas');
      const row = page.locator(`[data-testid="correos-campana-fila"][data-subject="${subject}"]`);
      await expect(row).toBeVisible({ timeout: 30_000 });
      // The draft's hidden text is still there for a screen reader.
      await expect(row.getByTestId('correos-campana-fila-personas')).toContainText('Todavía no se fija');
      await expectNoSidewaysScroll(page);
    }
  });
});

test.describe('Correos campaigns — docente', () => {
  test.use({ storageState: storageStatePath('docente') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'docente');
  });

  test('sees no «Correos» entry, gets no page and no route', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByTestId('global-sidebar').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('a[href^="/admin/correos"]')).toHaveCount(0);
    await expect(page.locator('nav, aside').getByText('Correos', { exact: true })).toHaveCount(0);
    for (const screen of ['/admin/correos/campanas', '/admin/correos/campanas/nueva', '/admin/correos/limite-diario']) {
      await page.goto(screen);
      await expect(page).toHaveURL(/\/dashboard(\?|$)/, { timeout: 30_000 });
    }
    for (const url of ['/api/admin/correos/campanas', '/api/admin/correos/ajustes']) {
      const answer = await page.request.get(url);
      expect(answer.status()).toBe(403);
    }
  });
});

test.describe('Correos campaigns — visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is sent to sign in, and the routes answer 401', async ({ page }) => {
    await page.goto('/admin/correos/campanas');
    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 30_000 });
    const answer = await page.request.get('/api/admin/correos/campanas');
    expect(answer.status()).toBe(401);
  });
});
