import { test, expect, type Frame, type FrameLocator, type Page } from '@playwright/test';
import { ensureStorageState, storageStatePath } from './helpers/auth';

/**
 * CORREOS r9, part 9a — typing inside the email (scenarios I1 to I13), as an admin, with invented words only.
 *
 * I6, THE MEASURE: for each of the four starting designs, at 1280 wide, a new email with that design and a subject;
 * every block's top edge (from the first block) and height in the editable picture; then «Correo real», and the same
 * in the email the server drew (found by its structure: the rows of blocks `td[data-part="blocks"]`, one table per
 * block, and the header-picture rows `td[data-part="header-picture"]`; nothing is added to the sent HTML); each
 * pair within `TOLERANCE_PX`, in the email's own pixels (each is read inside its own frame, before any scaling).
 *
 * Then: typing inside the email reaches the form and is kept after saving and reloading (I2, I7); typing in the form
 * reaches the picture; bold with the toolbar inside the picture (I3); a block selected by click and by keyboard, and
 * Escape (I4, I12); at 390 neither the picture nor its switch (I11).
 *
 * Requires the seeded local Supabase stack. Nothing is sent; the one campaign saved carries a per-run stamp.
 */
const STAMP = `${Date.now()}`;

/** Lead 55's tolerance for I6: the most a block's top edge or height may differ between the picture and the real email. */
const TOLERANCE_PX = 6;

const DESIGNS = [
  { key: 'boletin', testId: 'correos-diseno-boletin' },
  { key: 'invitacion', testId: 'correos-diseno-invitacion' },
  { key: 'comunicado', testId: 'correos-diseno-comunicado' },
  { key: 'en-blanco', testId: 'correos-diseno-en-blanco' },
] as const;

test.setTimeout(180_000);

type Measured = { kind: string; top: number; height: number };

/** A new email with a starting design, at computer width, with a subject. */
async function newEmail(page: Page, designTestId: string, subject: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin/correos/campanas/nueva');
  await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId(designTestId).click();
  await expect(page.getByTestId('correos-editor-asunto')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('correos-editor-asunto').fill(subject);
}

/** The picture's frame, once its blocks are there and its pictures have loaded. */
async function pictureFrame(page: Page): Promise<FrameLocator> {
  await expect(page.getByTestId('correos-editor-en-correo')).toBeVisible({ timeout: 30_000 });
  const frame = page.frameLocator('[data-testid="correos-editor-en-correo-marco"]');
  await expect(frame.getByTestId('correos-editor-en-correo-hoja')).toBeVisible({ timeout: 30_000 });
  return frame;
}

async function framesOf(page: Page, testId: string): Promise<Frame> {
  const handle = await page.getByTestId(testId).elementHandle();
  const frame = await handle!.contentFrame();
  if (!frame) throw new Error(`no frame in ${testId}`);
  return frame;
}

async function picturesLoaded(frame: Frame) {
  await frame.waitForFunction(() => Array.from(document.images).every((image) => image.complete && image.naturalWidth > 0), undefined, { timeout: 30_000 });
}

/** Every block of the picture the email draws: kind, top edge from the first block, height, in the email's pixels. */
async function measurePicture(page: Page): Promise<Measured[]> {
  const frame = await framesOf(page, 'correos-editor-en-correo-marco');
  await picturesLoaded(frame);
  return frame.evaluate(() => {
    const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-bloque"]')).filter((element) => element.getAttribute('data-drawn') === 'yes');
    const rects = blocks.map((element) => ({ kind: element.getAttribute('data-kind') ?? '', rect: element.getBoundingClientRect() }));
    const first = rects[0]?.rect.top ?? 0;
    return rects.map(({ kind, rect }) => ({ kind, top: rect.top - first, height: rect.height }));
  });
}

/** The same in the real email, found by its structure only. */
async function measureRealEmail(page: Page): Promise<Measured[]> {
  const frame = await framesOf(page, 'correos-editor-correo');
  await picturesLoaded(frame);
  return frame.evaluate(() => {
    const rects: { kind: string; rect: DOMRect }[] = [];
    for (const cell of Array.from(document.querySelectorAll<HTMLElement>('td[data-part="blocks"], td[data-part="header-picture"]'))) {
      if (cell.getAttribute('data-part') === 'header-picture') {
        rects.push({ kind: 'header-picture', rect: cell.getBoundingClientRect() });
        continue;
      }
      for (const child of Array.from(cell.children)) rects.push({ kind: child.getAttribute('data-block') ?? child.tagName, rect: child.getBoundingClientRect() });
    }
    const first = rects[0]?.rect.top ?? 0;
    return rects.map(({ kind, rect }) => ({ kind, top: rect.top - first, height: rect.height }));
  });
}

test.describe('Correos r9 — typing inside the email (admin)', () => {
  test.describe.configure({ mode: 'default' });
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  for (const design of DESIGNS) {
    test(`I6: ${design.key} — every block of the picture within ${TOLERANCE_PX} px of the real email`, async ({ page }, testInfo) => {
      await newEmail(page, design.testId, `Medida ${design.key} ${STAMP}`);
      const frame = await pictureFrame(page);
      if (design.key === 'en-blanco') {
        // «En blanco» opens with one empty text block, which the server will not draw: a few words first.
        await frame.getByTestId('correos-editor-en-correo-texto').first().click();
        await page.keyboard.type('Unas palabras inventadas para medir.');
      }
      // The picture is the default at computer width; wait for the live request to have drawn this content.
      await expect(page.getByTestId('correos-editor-vista-viva-aviso')).not.toContainText(/Preparando|no tiene tus últimos/, { timeout: 30_000 });
      const picture = await measurePicture(page);
      const pictureScale = ((await page.getByTestId('correos-editor-en-correo-marco').boundingBox())!.width || 600) / 600;

      await page.getByTestId('correos-editor-modo-real').click();
      const real = page.getByTestId('correos-editor-correo');
      await expect(real).toHaveAttribute('srcdoc', /data-part="blocks"/, { timeout: 30_000 });
      const email = await measureRealEmail(page);
      const realScale = ((await real.boundingBox())!.width || 600) / 600;

      const rows = picture.map((mine, index) => {
        const theirs = email[index];
        return {
          kind: mine.kind,
          emailKind: theirs?.kind,
          top: [Math.round(mine.top * 10) / 10, theirs ? Math.round(theirs.top * 10) / 10 : null],
          height: [Math.round(mine.height * 10) / 10, theirs ? Math.round(theirs.height * 10) / 10 : null],
          topDiff: theirs ? Math.abs(mine.top - theirs.top) : Infinity,
          heightDiff: theirs ? Math.abs(mine.height - theirs.height) : Infinity,
        };
      });
      const largest = Math.max(0, ...rows.map((row) => Math.max(row.topDiff, row.heightDiff)));
      await testInfo.attach(`medida-${design.key}.json`, { body: JSON.stringify({ largest, pictureScale, realScale, rows }, null, 2), contentType: 'application/json' });
      console.log(`[I6] ${design.key}: ${rows.length} blocks, largest difference ${largest.toFixed(2)} px`);

      expect(email.length, 'as many blocks drawn in the real email as in the picture').toBe(picture.length);
      expect(picture.length).toBeGreaterThan(0);
      for (const row of rows) {
        // The email marks each block with its kind (`data-block`), the same names as the picture's.
        expect(row.kind, 'the same kind in the same place').toBe(row.emailKind);
        expect(row.topDiff, `${row.kind}: top edge ${JSON.stringify(row.top)}`).toBeLessThanOrEqual(TOLERANCE_PX);
        expect(row.heightDiff, `${row.kind}: height ${JSON.stringify(row.height)}`).toBeLessThanOrEqual(TOLERANCE_PX);
      }
    });
  }

  test('I2, I3, I7: typing inside the email reaches the form, bold with its toolbar, the form reaches the picture, kept after saving and reloading', async ({ page }) => {
    const subject = `Escrito en el correo ${STAMP}`;
    await newEmail(page, 'correos-diseno-comunicado', subject);
    const frame = await pictureFrame(page);
    const pictureText = frame.getByTestId('correos-editor-en-correo-texto').first();
    const formText = page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto');

    // Typing inside the email: the form shows it at once.
    await pictureText.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Escrito dentro del correo.');
    await expect(formText).toContainText('Escrito dentro del correo.');
    // Bold with the toolbar above the picture, on the words that have the caret.
    await page.keyboard.type(' ');
    await page.getByTestId('correos-editor-en-correo-texto-negrita').click();
    await page.keyboard.type('Negrita inventada');
    await page.getByTestId('correos-editor-en-correo-texto-negrita').click();
    await expect(pictureText.locator('strong')).toHaveText('Negrita inventada');
    await expect(formText.locator('strong')).toHaveText('Negrita inventada');
    // Undo inside the email takes the last words away, redo brings them back.
    await page.keyboard.type(' fin');
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(formText).not.toContainText('Negrita inventada fin');
    await page.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(formText).toContainText('fin');

    // Typing in the form: the picture shows it at once.
    await formText.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Escrito en el formulario.');
    await expect(pictureText).toContainText('Escrito en el formulario.');

    // Nothing is stored before «Guardar» (still the new-email page, no campaign with this subject).
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/nueva$/);
    const listed = await page.request.get('/api/admin/correos/campanas');
    expect(JSON.stringify(await listed.json())).not.toContain(subject);

    // Saved, reloaded: the words typed in the email are there, in both sides.
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
    await page.reload();
    const again = await pictureFrame(page);
    await expect(page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto')).toContainText('Escrito dentro del correo.', { timeout: 30_000 });
    await expect(page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto').locator('strong')).toHaveText('Negrita inventada');
    await expect(again.getByTestId('correos-editor-en-correo-texto').first()).toContainText('Escrito dentro del correo.');
    await expect(again.getByTestId('correos-editor-en-correo-texto').first()).toContainText('Escrito en el formulario.');
  });

  test('I4, I12: a block selected by click and by keyboard, its card marked, Escape clears it', async ({ page }) => {
    await newEmail(page, 'correos-diseno-invitacion', `Seleccion ${STAMP}`);
    const frame = await pictureFrame(page);
    const blocks = frame.getByTestId('correos-editor-en-correo-bloque');
    const cards = page.getByTestId('correos-bloque');
    const count = await blocks.count();
    expect(count).toBeGreaterThan(1);

    // By click: outlined, named, its card in the form marked and in view.
    await blocks.nth(1).click({ position: { x: 4, y: 4 } });
    await expect(blocks.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect(blocks.nth(1)).toHaveAttribute('aria-label', new RegExp(`^Bloque 2 de ${count}: .*, seleccionado$`));
    await expect(cards.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect(cards.nth(1).getByTestId('correos-bloque-seleccionado')).toBeInViewport();
    // Another block moves it.
    await blocks.nth(0).click({ position: { x: 4, y: 4 } });
    await expect(blocks.nth(0)).toHaveAttribute('data-selected', 'true');
    await expect(blocks.nth(1)).toHaveAttribute('data-selected', 'false');
    // Escape clears it.
    await page.keyboard.press('Escape');
    await expect(blocks.nth(0)).toHaveAttribute('data-selected', 'false');
    await expect(page.getByTestId('correos-bloque-seleccionado')).toHaveCount(0);

    // By keyboard: Tab reaches the blocks in order; Enter selects; Escape leaves.
    await blocks.nth(0).focus();
    await page.keyboard.press('Enter');
    await expect(blocks.nth(0)).toHaveAttribute('data-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(blocks.nth(0)).toHaveAttribute('data-selected', 'false');
    const order: string[] = [];
    // From the first block on, Tab passes each block (and the text inside it) in order, up to the last block.
    for (let i = 0; i < 4 * count && order.length < count - 1; i += 1) {
      await page.keyboard.press('Tab');
      const label = await frame.locator(':focus').evaluateAll((found) => found[0]?.getAttribute('aria-label') ?? null);
      if (label && label.startsWith('Bloque ') && !order.includes(label)) order.push(label);
    }
    expect(order.length).toBeGreaterThan(1);
    expect(order.map((label) => Number(/^Bloque (\d+)/.exec(label)![1]))).toEqual(order.map((_, index) => index + 2));
    await page.keyboard.press('Enter');
    await expect(frame.locator(':focus')).toHaveAttribute('data-selected', 'true');
    // A click outside the picture clears it.
    await page.getByTestId('correos-editor-asunto').click();
    await expect(frame.locator('[data-selected="true"]')).toHaveCount(0);
  });

  test('I11: at 390 composing stays in the form: the real email below it, no picture and no switch', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/correos/campanas/nueva');
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-diseno-comunicado').click();
    await page.getByTestId('correos-editor-asunto').fill(`Telefono ${STAMP}`);
    await expect(page.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', /data-part="blocks"/, { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-en-correo')).toHaveCount(0);
    await expect(page.getByTestId('correos-editor-modo')).toHaveCount(0);
    const save = (await page.getByTestId('correos-editor-guardar').boundingBox())!;
    const live = (await page.getByTestId('correos-editor-vista-viva').boundingBox())!;
    expect(live.y, 'the email is below the form').toBeGreaterThan(save.y);
  });
});
