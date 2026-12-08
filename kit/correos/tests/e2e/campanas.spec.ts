import { test, expect, type Locator, type Page } from '@playwright/test';
import { BASIS_NOTE, BLOCKED_ADDRESS, expectNoSidewaysScroll, messagesTo as outboxTo, readOutbox, storageStatePath, USERS, waitFor } from './support';

/**
 * Release 8: a text body is written in the rich editor (a writing surface with a toolbar, test id unchanged), no
 * longer in a textarea. Replaces what the surface holds with plain words, typed as a person types them.
 */
async function writeRich(page: Page, surface: Locator, words: string) {
  await surface.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(words);
}

/** The first text written in the rich editor with its toolbar: words, bold words, a link, then two bullets. */
async function writeFormattedText(page: Page, block: Locator, link: string) {
  await writeRich(page, block.getByTestId('correos-bloque-texto'), 'Un texto ');
  await block.getByTestId('correos-texto-negrita').click();
  await page.keyboard.type('inventado');
  await block.getByTestId('correos-texto-negrita').click();
  await page.keyboard.type(' con un enlace');
  for (let i = 0; i < 'un enlace'.length; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  await block.getByTestId('correos-texto-enlace').click();
  await block.getByTestId('correos-texto-enlace-campo').fill(link);
  await block.getByTestId('correos-texto-enlace-poner').click();
  await block.getByTestId('correos-bloque-texto').press('End');
  await page.keyboard.press('Enter');
  await block.getByTestId('correos-texto-vinetas').click();
  await page.keyboard.type('uno');
  await page.keyboard.press('Enter');
  await page.keyboard.type('dos');
}

/**
 * The campaign screens as the invented admin, with invented people only: a campaign with the three kinds of block,
 * moved up and down, saved and reopened the same; the preview in the real template, desktop and phone width; a test
 * to the admin's own address, read from the mail outbox; an invented list of three invented people, the number,
 * «Enviar ahora» asked once; then the per-minute timer route called with CRON_SECRET; progress and the report agree
 * with the outbox; both unsubscribe headers on every message. The list, the editor and the report at 390 px without
 * sideways scrolling, and the list with a long draft subject at 1280 and 390 px likewise.
 *
 * The A/B test: a campaign with subject B and its own body; the preview of version B and a test of version B to the
 * admin's own address (from the outbox, subject B); an invented list of thirty invented people, the people per
 * version and the size hint; «Enviar ahora»; the timer route sends the two test groups and the rest waits; the
 * admin picks B by hand; the timer route sends the rest subject B only; the outbox has each person once, the test
 * groups with their own subjects; the report shows both versions side by side, the hand pick and totals equal to
 * the outbox; 390 px for the editor's A/B part and the report. A list of one person: the message, no «Programar»,
 * «Enviar sin prueba A/B» works and sends nothing.
 *
 * The signed-in non-admin gets no page and no route; a visitor is sent to sign in.
 *
 * No real mail is sent: the app records every message in the outbox file (`E2E_MAIL_OUTBOX`). Everything this
 * spec reads it creates itself first, with a per-run stamp (a list, its people and a campaign are never deleted).
 */
const STAMP = `${Date.now()}`;
const ADMIN_EMAIL = USERS.admin.email;
const CRON_SECRET = process.env.CRON_SECRET ?? '';
// A 1 x 1 PNG, invented.
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test.setTimeout(240_000);

function messagesTo(address: string, subject: string) {
  return outboxTo(address, subject);
}

/** Invented people on a new invented list, made through the admin routes. */
async function inventedList(page: Page, name: string, emails: string[]): Promise<string> {
  const list = await page.request.post('/api/admin/correos/listas', { data: { name, is_public: false } });
  expect(list.status()).toBe(201);
  const listId = ((await list.json()) as { id: string }).id;
  for (const email of emails) {
    const added = await page.request.post('/api/admin/correos/contactos', {
      data: { email, first_name: 'Persona', last_name: 'Inventada', list_ids: [listId], legal_basis: 'manual_verified', basis_note: BASIS_NOTE },
    });
    expect(added.status(), await added.text()).toBeLessThan(300);
  }
  return listId;
}

interface AbReport {
  state: string;
  counts: { people: number; sent: number };
  abtest?: { phase: string | null; winner: string | null; decided_how: string | null; slices: Record<'test_a' | 'test_b' | 'rest', { people: number; sent: number }> };
}

async function readReport(page: Page, campaignId: string): Promise<AbReport> {
  const answer = await page.request.get(`/api/admin/correos/campanas/${campaignId}/informe`);
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { report: AbReport }).report;
}

/** The per-minute timer route, called as the scheduler calls it, until `done` holds (at most `runs` times). */
async function runTimerUntil(page: Page, campaignId: string, done: (report: AbReport) => boolean, runs = 8): Promise<AbReport> {
  let report = await readReport(page, campaignId);
  for (let run = 0; run < runs && !done(report); run += 1) {
    const ran = await page.request.get('/api/cron/correos-envios', { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    expect(ran.status()).toBe(200);
    report = await readReport(page, campaignId);
  }
  return report;
}

/**
 * The A/B part of the report fits its boxes: in each version's box (and the rest's), neither the box nor any
 * scrolling wrapper inside it is wider than it shows, and every drawn heading and cell lies inside its box and
 * inside the window. At desktop width the three column headings of both versions are drawn and checked by name.
 */
async function expectAbReportFits(page: Page, headingsShown: boolean) {
  const found = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const problems: string[] = [];
    const headings: Record<string, string[]> = {};
    const widths: string[] = [];
    for (const id of ['correos-informe-version-a', 'correos-informe-version-b', 'correos-informe-resto']) {
      const box = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!box) {
        problems.push(`${id}: missing`);
        continue;
      }
      const boxRect = box.getBoundingClientRect();
      widths.push(`${id}: box ${box.clientWidth}, table ${box.querySelector('table')?.scrollWidth ?? 0}`);
      if (box.scrollWidth > box.clientWidth + 1) problems.push(`${id}: box ${box.scrollWidth} > ${box.clientWidth}`);
      if (boxRect.right > viewport + 1) problems.push(`${id}: box ends at ${boxRect.right} beyond ${viewport}`);
      box.querySelectorAll<HTMLElement>('*').forEach((inner) => {
        const style = getComputedStyle(inner);
        if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && inner.scrollWidth > inner.clientWidth + 1) {
          problems.push(`${id}: scrolling wrapper ${inner.scrollWidth} > ${inner.clientWidth}`);
        }
      });
      headings[id] = [];
      box.querySelectorAll<HTMLElement>('th, td').forEach((cell) => {
        const rect = cell.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) return; // not drawn (the headings on a phone are for screen readers)
        if (cell.tagName === 'TH') headings[id].push((cell.textContent ?? '').trim().toLowerCase());
        if (rect.left < boxRect.left - 1 || rect.right > boxRect.right + 1 || rect.right > viewport + 1) {
          problems.push(`${id}: «${(cell.textContent ?? '').trim().slice(0, 30)}» at ${Math.round(rect.left)}–${Math.round(rect.right)}, box ${Math.round(boxRect.left)}–${Math.round(boxRect.right)}`);
        }
      });
    }
    return { problems, headings, widths: `window ${viewport}: ${widths.join('; ')}` };
  });
  console.log(`[correos-campanas] A/B report widths, ${found.widths}`);
  expect(found.problems, 'the A/B report is wider than its boxes').toEqual([]);
  if (headingsShown) {
    for (const id of ['correos-informe-version-a', 'correos-informe-version-b']) {
      expect(found.headings[id], `the column headings of ${id}`).toEqual(['qué', 'cantidad', 'porcentaje']);
    }
  }
}

test.describe('Correos campaigns — admin', () => {
  // The admin's tests of this file run one after the other in one worker (one sign-in for all of them): run
  // side by side, their sign-ins and the other correos specs' raced over the one admin account and a page could
  // find its session gone. A failure does not skip the next test.
  test.describe.configure({ mode: 'default' });
  test.use({ storageState: storageStatePath('admin') });

  test('a campaign from the first word to the report, with the outbox as witness', async ({ page }) => {
    expect(CRON_SECRET, 'CRON_SECRET of the local stand').not.toBe('');

    // An invented list with three invented people, made through the admin routes (nothing seeded is used).
    const listName = `Campaña E2E ${STAMP}`;
    const list = await page.request.post('/api/admin/correos/listas', { data: { name: listName, is_public: false } });
    expect(list.status()).toBe(201);
    const listId = ((await list.json()) as { id: string }).id;
    const people = [1, 2, 3].map((n) => `campana.${STAMP}.${n}@example.org`);
    for (const email of people) {
      const added = await page.request.post('/api/admin/correos/contactos', {
        data: { email, first_name: 'Persona', last_name: 'Inventada', list_ids: [listId], legal_basis: 'manual_verified', basis_note: BASIS_NOTE },
      });
      expect(added.status(), await added.text()).toBeLessThan(300);
    }

    // The section tab «Campañas» (here from the lists screen) leads to the campaigns list.
    await page.goto('/admin/correos/listas');
    const entry = page.getByTestId('correos-nav-campanas');
    await expect(entry).toBeVisible({ timeout: 30_000 });
    await entry.click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas$/, { timeout: 30_000 });
    await expect(page.getByTestId('correos-campanas')).toBeVisible();

    // W1: a new campaign; the first save creates it.
    const subject = `Campaña inventada ${STAMP}`;
    await page.getByTestId('correos-campanas-nueva').click();
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    // Release 8 (8e): a new email first asks for a starting design; «En blanco» opens the editor as before.
    await page.getByTestId('correos-diseno-en-blanco').click();
    await page.getByTestId('correos-editor-asunto').fill(subject);
    await page.getByTestId('correos-editor-vista-previa').fill('Una línea inventada');
    await page.getByTestId('correos-bloque-titulo').fill('Hola');
    await writeFormattedText(page, page.getByTestId('correos-bloque').first(), 'https://example.org/a');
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
    await page.getByTestId('correos-bloque-boton-enlace').fill('https://example.org/mas');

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
    await expect(page.getByTestId('correos-bloque-boton-enlace')).toHaveValue('https://example.org/mas');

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

    // W3: a test to the admin's own address. The field beside the button offers that address.
    const testField = page.getByTestId('correos-campana-prueba-destino');
    await expect(testField).toHaveValue(ADMIN_EMAIL, { timeout: 30_000 });
    await expect(page.getByLabel('Enviar la prueba a')).toBeVisible();
    const before = messagesTo(ADMIN_EMAIL, subject).length;
    await page.getByTestId('correos-campana-prueba').click();
    // With the outbox on, the sample host records the message and answers «sent».
    await expect(page.getByTestId('correos-campana-prueba-resultado')).toContainText('Prueba enviada', { timeout: 30_000 });
    const testMessage = await waitFor('the test message', () => {
      const all = messagesTo(ADMIN_EMAIL, subject);
      return all.length > before ? all[all.length - 1] : null;
    });
    expect(testMessage.subject).toContain('[PRUEBA]');
    for (const email of people) expect(messagesTo(email, subject)).toHaveLength(0);

    // A test to a typed, invented address (the sample host gives the rule for it: `typedTestAddresses: true`):
    // exactly that address, once, and nobody else; the screen names the address the server answered.
    const typedAddress = `prueba.${STAMP}@example.org`;
    const outboxBeforeTyped = readOutbox().length;
    await testField.fill(typedAddress);
    await page.getByTestId('correos-campana-prueba').click();
    const typedMessage = await waitFor('the test to a typed address', () => messagesTo(typedAddress, subject)[0] ?? null);
    expect(typedMessage.subject).toContain('[PRUEBA]');
    const testResult = page.getByTestId('correos-campana-prueba-resultado');
    await expect(testResult).toContainText(typedAddress, { timeout: 30_000 });
    expect(messagesTo(typedAddress, subject)).toHaveLength(1);
    expect(readOutbox().slice(outboxBeforeTyped).filter((entry) => entry.subject.includes(subject)).map((entry) => entry.to)).toEqual([typedAddress]);
    for (const email of people) expect(messagesTo(email, subject)).toHaveLength(0);
    // The browser remembers the address the test went to: after a reload the field offers it.
    await page.reload();
    await expect(testField).toHaveValue(typedAddress, { timeout: 30_000 });

    // A malformed address is refused by the server, announced, and nothing new is in the outbox.
    const outboxBeforeBad = readOutbox().length;
    await testField.fill(`persona.${STAMP}@sin-punto`);
    await testField.press('Enter');
    await expect(testResult).toContainText('Escribe una sola dirección de correo válida', { timeout: 30_000 });
    await expect(testResult).toHaveAttribute('role', 'alert');
    // A blocked address is refused without saying why it is blocked; nothing is sent to it.
    await testField.fill(BLOCKED_ADDRESS);
    await page.getByTestId('correos-campana-prueba').click();
    await expect(testResult).toContainText('dada de baja o bloqueada', { timeout: 30_000 });
    expect(readOutbox().slice(outboxBeforeBad).filter((entry) => entry.subject.includes(subject))).toHaveLength(0);
    expect(messagesTo(BLOCKED_ADDRESS, subject)).toHaveLength(0);

    // At 390 wide the field and the button stack and nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(testField).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 900 });

    // «Guardar y enviar prueba» in the editor, right after an edit that was not saved: the test carries it.
    await page.getByTestId('correos-campana-tab-contenido').click();
    await expect(page.getByTestId('correos-bloque-titulo')).toHaveValue('Hola', { timeout: 30_000 });
    await page.getByTestId('correos-bloque-titulo').fill(`Hola otra vez ${STAMP}`);
    const editorField = page.getByTestId('correos-editor-prueba-destino');
    await editorField.fill(ADMIN_EMAIL);
    const beforeEditorTest = messagesTo(ADMIN_EMAIL, subject).length;
    await page.getByRole('button', { name: 'Guardar y enviar prueba' }).click();
    const editorTest = await waitFor('the test from the editor', () => {
      const all = messagesTo(ADMIN_EMAIL, subject);
      return all.length > beforeEditorTest ? all[all.length - 1] : null;
    });
    expect(editorTest.subject).toContain('[PRUEBA]');
    expect(editorTest.html).toContain(`Hola otra vez ${STAMP}`);
    await expect(page.getByTestId('correos-editor-prueba-resultado')).toContainText('Los cambios se guardaron.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-prueba-resultado')).toContainText('Prueba enviada.');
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

  test('an A/B campaign: version B written, previewed and tested, the test groups, the hand pick, the rest and the report', async ({ page }) => {
    test.setTimeout(420_000);
    expect(CRON_SECRET, 'CRON_SECRET of the local stand').not.toBe('');

    // Thirty invented people on an invented list (nothing seeded is used).
    const listName = `Campaña A/B E2E ${STAMP}`;
    const people = Array.from({ length: 30 }, (_, n) => `campana.ab.${STAMP}.${n + 1}@example.org`);
    await inventedList(page, listName, people);

    // A1, A2: a new campaign; the A/B switch is off by default and shows no field of version B.
    const subjectA = `Versión A inventada ${STAMP}`;
    const subjectB = `Versión B inventada ${STAMP}`;
    await page.goto('/admin/correos/campanas/nueva');
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    // Release 8 (8e): a new email first asks for a starting design; «En blanco» opens the editor as before.
    await page.getByTestId('correos-diseno-en-blanco').click();
    const abSwitch = page.getByRole('switch', { name: /Prueba A\/B/ });
    await expect(abSwitch).not.toBeChecked();
    await expect(page.getByTestId('correos-editor-asunto-b')).toHaveCount(0);
    await page.getByTestId('correos-editor-asunto').fill(subjectA);
    await page.getByTestId('correos-bloque-titulo').fill('Hola');
    await writeRich(page, page.getByTestId('correos-bloque-texto'), 'Un texto de la versión A inventado');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
    const campaignId = /campanas\/([0-9a-f-]{36})/.exec(page.url())![1];

    // On: the defaults, subject B required, then an own body that starts as a copy of A's blocks.
    await abSwitch.check();
    await expect(page.getByTestId('correos-editor-ab-porcentaje')).toHaveValue('10');
    await expect(page.getByTestId('correos-editor-ab-espera')).toHaveValue('4');
    await expect(page.getByTestId('correos-editor-ab-plan')).toHaveText(
      'El 10 % recibe la versión A y otro 10 % la versión B. 4 horas después del último correo de prueba, la versión con más clics se envía sola al resto.'
    );
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page.getByTestId('correos-editor-asunto-b')).toHaveAttribute('aria-invalid', 'true', { timeout: 30_000 });
    await page.getByTestId('correos-editor-asunto-b').fill(subjectB);
    await page.getByTestId('correos-editor-ab-propio').check();
    const bBlocks = page.getByTestId('correos-editor-bloques-b');
    await expect(bBlocks.getByTestId('correos-b-bloque-texto')).toContainText(/de la versión A/);
    await writeRich(page, bBlocks.getByTestId('correos-b-bloque-texto'), 'Un texto propio de la versión B inventado');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page.getByTestId('correos-editor-resultado')).toContainText('Cambios guardados', { timeout: 30_000 });

    // Reopened: the same, and at 390 px the editor's A/B part does not scroll sideways.
    await page.goto(`/admin/correos/campanas/${campaignId}`);
    await expect(abSwitch).toBeChecked({ timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-asunto-b')).toHaveValue(subjectB);
    await expect(page.getByTestId('correos-editor-ab-propio')).toBeChecked();
    await expect(page.getByTestId('correos-b-bloque-texto')).toContainText(/propio de la versión B/);
    await expect(page.getByTestId('correos-bloque-texto')).toContainText(/de la versión A/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId('correos-editor-ab-campos')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-editor-ab-campos').scrollIntoViewIfNeeded();
    await expectNoSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expect(abSwitch).toBeChecked({ timeout: 30_000 });

    // A6: the preview of version B, and a test of version B to the admin's own address only.
    await page.getByTestId('correos-campana-tab-vista-previa').click();
    await expect(page.getByTestId('correos-campana-preview-asunto')).toHaveText(subjectA, { timeout: 30_000 });
    await page.getByTestId('correos-campana-version-b').click();
    await expect(page.getByTestId('correos-campana-preview-asunto')).toHaveText(subjectB, { timeout: 30_000 });
    await expect(page.getByTestId('correos-campana-marco')).toHaveAttribute('srcdoc', /propio de la versión B/);
    const before = messagesTo(ADMIN_EMAIL, subjectB).length;
    await page.getByTestId('correos-campana-prueba').click();
    await expect(page.getByTestId('correos-campana-prueba-resultado')).toContainText(/versión B/, { timeout: 30_000 });
    const testB = await waitFor('the test of version B', () => {
      const all = messagesTo(ADMIN_EMAIL, subjectB);
      return all.length > before ? all[all.length - 1] : null;
    });
    expect(testB.subject).toContain('[PRUEBA]');
    expect(testB.html).toContain('propio de la versión B');
    for (const email of people) expect(messagesTo(email, STAMP)).toHaveLength(0);

    // A4: the list, the people per version and the hint; then «Enviar ahora», asked once.
    await page.getByTestId('correos-campana-tab-envio').click();
    await page.locator(`[data-testid="correos-envio-lista"][data-list-name="${listName}"]`).check({ timeout: 30_000 });
    await page.getByTestId('correos-envio-continuar').click();
    await expect(page.getByTestId('correos-envio-numero')).toHaveText('Se enviará a 30 personas.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-envio-ab-grupos')).toContainText('3 personas reciben la versión A, 3 personas la versión B y 24 personas esperan la versión ganadora.');
    await expect(page.getByTestId('correos-envio-ab-orientacion')).toHaveText('Con 3 personas por versión, el resultado de la prueba será solo una orientación.');
    await page.getByTestId('correos-envio-enviar').click();
    await expect(page.getByText('¿Enviar ahora a 30 personas?')).toBeVisible();
    await page.getByTestId('correos-envio-confirmar-confirm').click();
    await expect(page).toHaveURL(new RegExp(`/admin/correos/campanas/${campaignId}/progreso$`), { timeout: 30_000 });

    // The timer route sends the two test groups; the rest waits for the winner.
    const tested = await runTimerUntil(page, campaignId, (report) => report.abtest?.phase === 'waiting');
    expect(tested.abtest?.phase).toBe('waiting');
    expect(tested.abtest?.slices.test_a.sent).toBe(3);
    expect(tested.abtest?.slices.test_b.sent).toBe(3);
    expect(tested.abtest?.slices.rest.sent).toBe(0);
    const testA = people.filter((email) => messagesTo(email, subjectA).length > 0);
    const testBPeople = people.filter((email) => messagesTo(email, subjectB).length > 0);
    expect(testA).toHaveLength(3);
    expect(testBPeople).toHaveLength(3);
    expect(testA.filter((email) => testBPeople.includes(email))).toHaveLength(0);
    for (const email of people) expect(messagesTo(email, STAMP).length).toBeLessThanOrEqual(1);

    // C8: progress shows the test is over, when the decision comes and who waits; the admin picks B by hand.
    await page.reload();
    await expect(page.getByTestId('correos-progreso-ab-fase')).toHaveText('La prueba terminó. Se espera el resultado antes de enviar al resto.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-progreso-ab-decision')).toContainText('(hora de Chile)');
    await expect(page.getByTestId('correos-progreso-ab-resto')).toHaveText('Esperan la versión ganadora: 24 personas.');
    await page.getByTestId('correos-progreso-elegir-b').click();
    await expect(page.getByText('La versión B se enviará al resto de las personas. Esta decisión no se puede cambiar.')).toBeVisible();
    await page.getByTestId('correos-progreso-confirmar-confirm').click();
    await expect(page.getByTestId('correos-progreso-resultado')).toContainText('Elegiste la versión B.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-progreso-elegir-a')).toHaveCount(0);
    await expect(page.getByTestId('correos-progreso-elegir-b')).toHaveCount(0);

    // The timer route again: the rest gets subject B only; nobody twice.
    const done = await runTimerUntil(page, campaignId, (report) => report.state === 'sent');
    expect(done.state).toBe('sent');
    expect(done.abtest?.winner).toBe('B');
    expect(done.abtest?.decided_how).toBe('hand');
    const got = people.map((email) => messagesTo(email, STAMP));
    for (const messages of got) {
      expect(messages).toHaveLength(1);
      expect(messages[0].subject).not.toContain('[PRUEBA]');
      expect(messages[0].headers?.['List-Unsubscribe']).toMatch(/^<https?:\/\/.+>/);
    }
    const withA = people.filter((email) => messagesTo(email, subjectA).length > 0);
    expect(withA.sort()).toEqual(testA.sort());
    expect(people.filter((email) => messagesTo(email, subjectB).length > 0)).toHaveLength(27);
    for (const email of people.filter((one) => !testA.includes(one) && !testBPeople.includes(one))) {
      expect(messagesTo(email, subjectB)[0].html).toContain('propio de la versión B');
    }
    const outboxCount = got.flat().length;

    // E1 to E4: the report side by side, the hand pick, the rest apart, totals equal to the outbox.
    await page.getByTestId('correos-campana-tab-informe').click();
    const cell = (row: string) => page.getByTestId(row).getByTestId('correos-informe-cantidad');
    await expect(cell('correos-informe-a-sent')).toHaveText('3', { timeout: 30_000 });
    await expect(cell('correos-informe-b-sent')).toHaveText('3');
    await expect(cell('correos-informe-resto-sent')).toHaveText('24');
    await expect(cell('correos-informe-sent')).toHaveText(String(outboxCount));
    await expect(page.getByTestId('correos-informe-a-opened')).toContainText('aproximado');
    await expect(page.getByTestId('correos-informe-ab-resultado')).toContainText('La versión B fue elegida a mano por');
    // The sample host's admin-name adapter reads the name from the user's metadata, never the address.
    await expect(page.getByTestId('correos-informe-ab-resultado')).toContainText(USERS.admin.fullName);
    await expect(page.getByTestId('correos-informe-ab-resultado')).not.toContainText('@');
    await expect(page.getByTestId('correos-informe-ab-orientacion')).toHaveText('Con tan pocas personas por versión, este resultado es solo una orientación.');
    await expect(page.getByTestId('correos-informe-resto')).toContainText('Resto de las personas, versión B');
    await expect(page.getByTestId('correos-informe-version-b')).toContainText('Ganadora');

    // 1280 wide: both versions' three columns are readable without scrolling sideways inside their boxes.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expect(cell('correos-informe-b-sent')).toHaveText('3', { timeout: 30_000 });
    await expectAbReportFits(page, true);
    await expectNoSidewaysScroll(page);

    // 390 wide: the report never scrolls sideways, and the versions stack and fit.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(cell('correos-informe-b-sent')).toHaveText('3', { timeout: 30_000 });
    await expectAbReportFits(page, false);
    await expectNoSidewaysScroll(page);
    await page.setViewportSize({ width: 1280, height: 900 });

    // The list marks the campaign.
    await page.goto('/admin/correos/campanas');
    const row = page.locator(`[data-testid="correos-campana-fila"][data-subject="${subjectA}"]`);
    await expect(row.getByTestId('correos-campana-fila-ab')).toBeVisible({ timeout: 30_000 });
  });

  test('A5: a list of one person is too small for A/B: no «Programar», and «Enviar sin prueba A/B» works without sending', async ({ page }) => {
    const listName = `Campaña A/B pequeña E2E ${STAMP}`;
    const person = `campana.ab.sola.${STAMP}@example.org`;
    const listId = await inventedList(page, listName, [person]);
    const subject = `Campaña A/B pequeña inventada ${STAMP}`;
    const created = await page.request.post('/api/admin/correos/campanas', {
      data: {
        subject,
        previewLine: 'Una línea inventada',
        blocks: [{ kind: 'text', body: 'Un texto inventado.' }],
        listIds: [listId],
        abtestOn: true,
        subjectB: `Versión B pequeña inventada ${STAMP}`,
        previewLineB: '',
        blocksB: null,
        abtestShare: 10,
        abtestWaitHours: 4,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const campaignId = ((await created.json()) as { id: string }).id;

    await page.goto(`/admin/correos/campanas/${campaignId}/envio`);
    await page.getByTestId('correos-envio-continuar').click({ timeout: 30_000 });
    await expect(page.getByTestId('correos-envio-numero')).toHaveText('Se enviará a 1 persona.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-envio-ab-pequena')).toContainText('Estas listas tienen muy pocas personas para una prueba A/B.');
    await expect(page.getByTestId('correos-envio-enviar')).toHaveCount(0);
    await expect(page.getByTestId('correos-envio-modo-programar')).toHaveCount(0);
    await page.getByTestId('correos-envio-sin-ab').click();
    await expect(page.getByText('¿Enviar sin prueba A/B?')).toBeVisible();
    await page.getByTestId('correos-envio-confirmar-confirm').click();
    await expect(page.getByTestId('correos-envio-enviar')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('correos-envio-modo-programar')).toBeVisible();
    await expect(page.getByTestId('correos-envio-ab-pequena')).toHaveCount(0);

    const read = await page.request.get(`/api/admin/correos/campanas/${campaignId}`);
    const campaign = ((await read.json()) as { campaign: { abtestOn: boolean; state: string; subjectB: string | null } }).campaign;
    expect(campaign.abtestOn).toBe(false);
    expect(campaign.subjectB).toBeNull();
    expect(campaign.state).toBe('draft');
    expect(messagesTo(person, STAMP)).toHaveLength(0);
  });

  /**
   * Release 9: the two new ways of composing, as a stranger checks them after installing the kit. A word typed inside
   * the email on the right reaches the form at once; a block moved by its handle with the keyboard (Space, ArrowDown,
   * Space) takes its new place in the form and in the email. Nothing is saved.
   */
  test('release 9: a word typed inside the email reaches the form; a block moved by its handle with the keyboard', async ({ page }) => {
    const formKinds = () => page.getByTestId('correos-bloque').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-kind')));
    const frame = page.frameLocator('[data-testid="correos-editor-en-correo-marco"]');
    const pictureKinds = () => frame.getByTestId('correos-editor-en-correo-bloque').evaluateAll((blocks) => blocks.map((block) => block.getAttribute('data-kind')));

    await page.setViewportSize({ width: 1280, height: 1600 });
    await page.goto('/admin/correos/campanas/nueva');
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    // «Invitación»: a text, a highlighted box and a button.
    await page.getByTestId('correos-diseno-invitacion').click();
    await page.getByTestId('correos-editor-asunto').fill(`Editor del kit ${STAMP}`);
    await expect(page.getByTestId('correos-editor-en-correo')).toBeVisible({ timeout: 30_000 });
    await expect.poll(formKinds).toEqual(['text', 'highlight', 'button']);

    // Typing inside the email.
    const pictureText = frame.getByTestId('correos-editor-en-correo-texto').first();
    await pictureText.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Palabra inventada');
    await expect(page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto')).toContainText('Palabra inventada');

    // Moving the first block one place down with the keyboard, by its handle in the form. No fixed wait: the arrow
    // goes once the drag is ready (the live region, which a screen reader hears, names the block over its own place,
    // so the blocks are measured; and one turn of the page's timers has passed, since the keyboard sensor starts
    // listening in a timer it queues at the pick-up), and the drop once the live region names the new place.
    const heard = (words: string) => page.locator('[id^="DndLiveRegion-"]').filter({ hasText: words });
    const handle = page.getByTestId('correos-bloque-arrastrar').first();
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    await expect(heard('movido a la posición 1 de 3.')).toHaveCount(1);
    await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    await page.keyboard.press('ArrowDown');
    await expect(heard('movido a la posición 2 de 3.')).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect.poll(formKinds).toEqual(['highlight', 'text', 'button']);
    await expect.poll(pictureKinds).toEqual(['highlight', 'text', 'button']);
    await expect(page.getByTestId('correos-bloque').nth(1).getByTestId('correos-bloque-texto')).toContainText('Palabra inventada');
  });
});

test.describe('Correos campaigns — signed in, not an admin', () => {
  test.use({ storageState: storageStatePath('member') });

  test('gets no page and no route', async ({ page }) => {
    for (const screen of ['/admin/correos/campanas', '/admin/correos/campanas/nueva', '/admin/correos/limite-diario']) {
      await page.goto(screen);
      await expect(page).toHaveURL(/^[^?]*:\d+\/(\?|$)/, { timeout: 30_000 });
    }
    for (const url of ['/api/admin/correos/campanas', '/api/admin/correos/ajustes']) {
      const answer = await page.request.get(url);
      expect(answer.status()).toBe(403);
    }
    const timer = await page.request.get('/api/cron/correos-envios');
    expect(timer.status()).toBe(401);
  });
});

test.describe('Correos campaigns — visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is sent to sign in, and the routes answer 401', async ({ page }) => {
    await page.goto('/admin/correos/campanas');
    await expect(page).toHaveURL(/\/correos-login\?next=/, { timeout: 30_000 });
    const answer = await page.request.get('/api/admin/correos/campanas');
    expect(answer.status()).toBe(401);
  });
});
