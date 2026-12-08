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

  test('I2, I3 (fix 2): the toolbar inside the email follows a background changed in the form at once', async ({ page }) => {
    await newEmail(page, 'correos-diseno-comunicado', `Fondo cambiado ${STAMP}`);
    const frame = await pictureFrame(page);
    // The first text block, in the form and in the picture (the same order on both sides).
    const card = page.locator('[data-testid="correos-bloque"][data-kind="text"]').first();
    const formText = card.getByTestId('correos-bloque-texto');
    const pictureText = frame.locator('[data-testid="correos-editor-en-correo-bloque"][data-kind="text"]').first().getByTestId('correos-editor-en-correo-texto');
    const colours = page.getByTestId('correos-editor-en-correo-texto-colores');
    const colourButton = page.getByTestId('correos-editor-en-correo-texto-color');

    await card.getByTestId('correos-bloque-fondo-azul').click();
    await pictureText.click();
    await page.keyboard.press('ControlOrMeta+A');
    await colourButton.click();
    // On «Azul» white reads, so the toolbar offers it.
    await expect(colours.getByTestId('correos-editor-en-correo-texto-color-blanco')).toBeVisible();
    await colourButton.click();

    // The block turns white in the form; the text in the email keeps the toolbar (no new click inside the email).
    await card.getByTestId('correos-bloque-fondo-blanco').click();
    await colourButton.click();
    await expect(colours.getByTestId('correos-editor-en-correo-texto-color-azul')).toBeVisible();
    await expect(colours.getByTestId('correos-editor-en-correo-texto-color-blanco')).toHaveCount(0);
    // A colour chosen now is kept on both sides.
    await colours.getByTestId('correos-editor-en-correo-texto-color-azul').click();
    await expect(pictureText.locator('[data-correos-color="azul"]').first()).toBeVisible();
    await expect(formText.locator('[data-correos-color="azul"]').first()).toBeVisible();
    await expect(pictureText.locator('[data-correos-color="blanco"]')).toHaveCount(0);
    await expect(formText.locator('[data-correos-color="blanco"]')).toHaveCount(0);
  });

  test('I7 (fix 2): while a first save is on its way nothing can be typed or dragged; a failed save gives everything back', async ({ page }) => {
    const subject = `Guardado lento ${STAMP}`;
    await newEmail(page, 'correos-diseno-invitacion', subject);
    await page.setViewportSize({ width: 1280, height: 1600 });
    const frame = await pictureFrame(page);
    const pictureText = frame.getByTestId('correos-editor-en-correo-texto').first();
    const formText = page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto');
    const save = page.getByTestId('correos-editor-guardar');
    const startKinds = await formKinds(page);

    // The create request is held until the test lets it go: the first one then fails, the second goes through.
    let release: () => void = () => undefined;
    let creates = 0;
    await page.route('**/api/admin/correos/campanas', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      creates += 1;
      const failing = creates === 1;
      await new Promise<void>((resolve) => (release = resolve));
      if (failing) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Fallo inventado.' }) });
      return route.continue();
    });
    const locked = async () => {
      await expect(save).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByTestId('correos-editor-asunto')).toBeDisabled();
      await expect(formText).toHaveAttribute('contenteditable', 'false');
      await expect(pictureText).toHaveAttribute('contenteditable', 'false');
      await expect(page.getByTestId('correos-bloque-arrastrar').first()).toBeDisabled();
    };

    // A save that fails: locked while it is on its way, everything back after it, nothing lost.
    await save.click();
    await expect.poll(() => creates).toBe(1);
    await locked();
    release();
    await expect(page.getByTestId('correos-editor-resultado')).toContainText('No se guardó.');
    await expect(pictureText).toHaveAttribute('contenteditable', 'true');
    await expect(page.getByTestId('correos-editor-asunto')).toHaveValue(subject);
    await pictureText.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Conservado');
    await expect(formText).toContainText('Conservado');

    // A save that goes through, slowly: words typed and a block dragged meanwhile go nowhere.
    await save.click();
    await expect.poll(() => creates).toBe(2);
    await locked();
    await pictureText.click();
    await page.keyboard.type(' Perdido');
    await dragCard(page, 0, 1);
    await expect(pictureText).not.toContainText('Perdido');
    await expect(formText).not.toContainText('Perdido');
    expect(await formKinds(page)).toEqual(startKinds);
    release();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
    await page.unroute('**/api/admin/correos/campanas');
    await page.reload();
    const again = await pictureFrame(page);
    await expect(page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto')).toContainText('Conservado', { timeout: 30_000 });
    await expect(again.getByTestId('correos-editor-en-correo-texto').first()).not.toContainText('Perdido');
    expect(await formKinds(page)).toEqual(startKinds);
  });
});

/**
 * CORREOS r9, part 9b — dragging blocks into a new order (scenarios G1 to G7), as an admin, with invented words only.
 * Real pointer drags (the mouse moves in steps past the handle's start distance) and real keys; the order is read from
 * the form's cards, from the picture's blocks and from the real email the server drew (`data-block` of its rows).
 */
const formKinds = (page: Page) => page.getByTestId('correos-bloque').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-kind')));
const pictureKinds = (page: Page) =>
  page.frameLocator('[data-testid="correos-editor-en-correo-marco"]').getByTestId('correos-editor-en-correo-bloque').evaluateAll((blocks) => blocks.map((block) => block.getAttribute('data-kind')));

/** A mouse drag from the middle of `from` to `toY` (page pixels), in real steps; `toX` to leave the list sideways. */
async function mouseDrag(page: Page, from: { x: number; y: number; width: number; height: number }, toY: number, toX?: number) {
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Past the start distance first (a click stays a click), then to the place, in steps.
  await page.mouse.move(x, y + 12, { steps: 4 });
  await page.mouse.move(toX ?? x, toY, { steps: 20 });
  await page.mouse.move(toX ?? x, toY + 1, { steps: 2 });
  await page.mouse.up();
}

/** The middle of a card's box (page pixels). */
async function middleOf(page: Page, index: number): Promise<number> {
  const box = (await page.getByTestId('correos-bloque').nth(index).boundingBox())!;
  return box.y + box.height / 2;
}

/** A drag that puts the card at `from` onto the place of the card at `to`: the dragged card's middle ends on the other's. */
async function dragCard(page: Page, from: number, to: number) {
  const handle = (await page.getByTestId('correos-bloque-arrastrar').nth(from).boundingBox())!;
  const shift = (await middleOf(page, to)) - (await middleOf(page, from));
  await mouseDrag(page, handle, handle.y + handle.height / 2 + shift);
}

/**
 * How many of dnd-kit's live regions say `words` (the words a screen reader hears during a drag). Each sortable list
 * has its own: the form's on the page, the picture's inside the picture's frame.
 */
async function heard(page: Page, words: string): Promise<number> {
  const regions = '[id^="DndLiveRegion-"]';
  const onPage = await page.locator(regions).filter({ hasText: words }).count();
  const inPicture = await page.frameLocator('[data-testid="correos-editor-en-correo-marco"]').locator(regions).filter({ hasText: words }).count();
  return onPage + inPicture;
}

/**
 * A keyboard drag on a handle: Space picks up, the arrows move, then Space drops or Escape puts back. No fixed wait:
 * - ready: the live region names the block over its own place (the drag has measured the blocks, which the arrows
 *   need), and one turn of the page's timers has passed (dnd-kit's keyboard sensor starts listening in a timer it
 *   queues at the pick-up, and the page's timers run in the order they were queued); an arrow pressed earlier would
 *   be ignored;
 * - after each arrow: the live region names the new place, so the arrow was taken before the next key.
 */
async function keyboardDrag(page: Page, handle: ReturnType<Page['getByTestId']>, arrows: ('ArrowDown' | 'ArrowUp')[], finish: 'Space' | 'Escape') {
  const name = (await handle.getAttribute('aria-label')) ?? '';
  const named = /bloque (\d+) de (\d+)/.exec(name);
  expect(named, `the handle names its place: ${name}`).not.toBeNull();
  let place = Number(named![1]);
  const count = Number(named![2]);
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(handle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => heard(page, `movido a la posición ${place} de ${count}.`)).toBe(1);
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  for (const arrow of arrows) {
    place += arrow === 'ArrowDown' ? 1 : -1;
    await page.keyboard.press(arrow);
    await expect.poll(() => heard(page, `movido a la posición ${place} de ${count}.`)).toBe(1);
  }
  await page.keyboard.press(finish);
  // Dropped or put back: the handle is no longer held (dnd-kit marks only the held one).
  await expect(handle).not.toHaveAttribute('aria-pressed', 'true');
}

test.describe('Correos r9 — dragging blocks (admin)', () => {
  test.describe.configure({ mode: 'default' });
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  /** «Invitación»: text, highlighted box, button (three kinds, so the order reads plainly), tall enough to see whole. */
  async function invitation(page: Page, subject: string) {
    await newEmail(page, 'correos-diseno-invitacion', subject);
    await page.setViewportSize({ width: 1280, height: 1600 });
    await pictureFrame(page);
    await expect.poll(() => formKinds(page)).toEqual(['text', 'highlight', 'button']);
  }

  test('G1, G7: a mouse drag by the form’s handle reorders the form, the picture and the real email; kept after «Guardar» and a reload', async ({ page }) => {
    await invitation(page, `Arrastre con raton ${STAMP}`);
    await dragCard(page, 0, 1);
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'text', 'button']);
    // The focus is on the moved block's handle.
    await expect(page.getByTestId('correos-bloque-arrastrar').nth(1)).toBeFocused();

    await page.getByTestId('correos-editor-modo-real').click();
    await expect.poll(async () => (await measureRealEmail(page)).map((row) => row.kind), { timeout: 30_000 }).toEqual(['highlight', 'text', 'button']);

    await page.getByTestId('correos-editor-guardar').click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
    await page.reload();
    await pictureFrame(page);
    await expect.poll(() => formKinds(page), { timeout: 30_000 }).toEqual(['highlight', 'text', 'button']);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'text', 'button']);
  });

  test('G4: a keyboard drag (Space, ArrowDown, Space) reorders; Escape puts the block back', async ({ page }) => {
    await invitation(page, `Arrastre con teclado ${STAMP}`);
    await keyboardDrag(page, page.getByTestId('correos-bloque-arrastrar').first(), ['ArrowDown'], 'Space');
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect(page.getByTestId('correos-bloque-arrastrar').nth(1)).toBeFocused();
    await expect(page.getByTestId('correos-bloque-arrastrar').nth(1)).toHaveAccessibleName('Arrastrar el bloque 2 de 3: texto');

    // Escape: picked up, moved two places, put back.
    await keyboardDrag(page, page.getByTestId('correos-bloque-arrastrar').first(), ['ArrowDown', 'ArrowDown'], 'Escape');
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect(page.getByTestId('correos-bloque-arrastrar').first()).toBeFocused();

    // The real email follows the order.
    await page.getByTestId('correos-editor-modo-real').click();
    await expect.poll(async () => (await measureRealEmail(page)).map((row) => row.kind), { timeout: 30_000 }).toEqual(['highlight', 'text', 'button']);
  });

  test('G5: a block dropped far outside the list goes back to its place', async ({ page }) => {
    await invitation(page, `Arrastre fuera ${STAMP}`);
    const handleLocator = page.getByTestId('correos-bloque-arrastrar').first();
    const handle = (await handleLocator.boundingBox())!;
    const lastMiddle = await middleOf(page, 2);
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    // Picked up for real (the handle is held), then down to the last card's height but far to the right (over the
    // picture), and released there.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 12, { steps: 4 });
    await expect(handleLocator).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(1250, lastMiddle, { steps: 20 });
    await page.mouse.up();
    await expect(handleLocator).not.toHaveAttribute('aria-pressed', 'true');
    // The drop is over when the live region says the block went back to its place.
    await expect.poll(() => heard(page, 'soltado fuera de la lista. Volvió a la posición 1 de 3.')).toBe(1);
    expect(await formKinds(page)).toEqual(['text', 'highlight', 'button']);
    expect(await pictureKinds(page)).toEqual(['text', 'highlight', 'button']);

    // Selecting words with the mouse inside a card (down the card, across the next one) starts no drag.
    const text = (await page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto').boundingBox())!;
    await page.mouse.move(text.x + 10, text.y + 10);
    await page.mouse.down();
    await page.mouse.move(text.x + 10, (await middleOf(page, 1)) + 20, { steps: 15 });
    await page.mouse.up();
    await expect(page.locator('[data-drag-handle][aria-pressed="true"]')).toHaveCount(0);
    expect(await formKinds(page)).toEqual(['text', 'highlight', 'button']);
  });

  test('G2: dragging a block by its handle inside the picture reorders the same list', async ({ page }) => {
    await invitation(page, `Arrastre en el correo ${STAMP}`);
    const frame = page.frameLocator('[data-testid="correos-editor-en-correo-marco"]');
    const blocks = frame.getByTestId('correos-editor-en-correo-bloque');
    // The handle shows on the block under the pointer (or the selected one); never on the logo or the footer.
    const first = (await blocks.nth(0).boundingBox())!;
    await page.mouse.move(first.x + first.width / 2, first.y + 8);
    const handle = blocks.nth(0).getByTestId('correos-editor-en-correo-arrastrar');
    await expect(handle).toBeVisible();
    await expect(frame.locator('[data-part="logo"] [data-drag-handle], [data-part="footer"] [data-drag-handle]')).toHaveCount(0);
    const box = (await handle.boundingBox())!;
    const second = (await blocks.nth(1).boundingBox())!;
    const shift = second.y + second.height / 2 - (first.y + first.height / 2);
    await mouseDrag(page, box, box.y + box.height / 2 + shift);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'text', 'button']);
    // The moved block is the selected one, its card in the form marked.
    await expect(blocks.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('correos-bloque').nth(1)).toHaveAttribute('data-selected', 'true');

    // And by keyboard inside the picture: its handle, Space, ArrowUp, Space.
    const moved = blocks.nth(1).getByTestId('correos-editor-en-correo-arrastrar');
    await keyboardDrag(page, moved, ['ArrowUp'], 'Space');
    await expect.poll(() => formKinds(page)).toEqual(['text', 'highlight', 'button']);
    await expect.poll(() => pictureKinds(page)).toEqual(['text', 'highlight', 'button']);
  });

  test('G7: typing in a text, moving its block, then Ctrl+Z in that text undoes the typing only', async ({ page }) => {
    await invitation(page, `Deshacer tras mover ${STAMP}`);
    const text = page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto');
    await text.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Zeta');
    await expect(text).toContainText('Zeta');
    await keyboardDrag(page, page.getByTestId('correos-bloque-arrastrar').first(), ['ArrowDown', 'ArrowDown'], 'Space');
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'button', 'text']);
    const moved = page.getByTestId('correos-bloque').nth(2).getByTestId('correos-bloque-texto');
    await expect(moved).toContainText('Zeta');
    await moved.click();
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(moved).not.toContainText('Zeta');
    // The order stays, the content is whole (in the form and in the picture).
    await expect(moved).toContainText('Nombre del evento');
    expect(await formKinds(page)).toEqual(['highlight', 'button', 'text']);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'button', 'text']);
    await expect(page.frameLocator('[data-testid="correos-editor-en-correo-marco"]').getByTestId('correos-editor-en-correo-texto').last()).not.toContainText('Zeta');
  });

  test(`I6 with a block selected (its handle showing): every block still within ${TOLERANCE_PX} px of the real email`, async ({ page }) => {
    await newEmail(page, 'correos-diseno-boletin', `Medida con seleccion ${STAMP}`);
    const frame = await pictureFrame(page);
    const blocks = frame.getByTestId('correos-editor-en-correo-bloque');
    await blocks.nth(2).click({ position: { x: 4, y: 4 } });
    await expect(blocks.nth(2)).toHaveAttribute('data-selected', 'true');
    await expect(blocks.nth(2).getByTestId('correos-editor-en-correo-arrastrar')).toBeVisible();
    await expect(page.getByTestId('correos-editor-vista-viva-aviso')).not.toContainText(/Preparando|no tiene tus últimos/, { timeout: 30_000 });
    const picture = await measurePicture(page);
    await page.getByTestId('correos-editor-modo-real').click();
    await expect(page.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', /data-part="blocks"/, { timeout: 30_000 });
    const email = await measureRealEmail(page);
    expect(email.length).toBe(picture.length);
    picture.forEach((mine, index) => {
      expect(mine.kind).toBe(email[index].kind);
      expect(Math.abs(mine.top - email[index].top), `${mine.kind}: top edge`).toBeLessThanOrEqual(TOLERANCE_PX);
      expect(Math.abs(mine.height - email[index].height), `${mine.kind}: height`).toBeLessThanOrEqual(TOLERANCE_PX);
    });
  });
});

/**
 * CORREOS r9, part 9c — the leftovers of release 8 (scenarios L1, L2, L4, L5), as an admin, with invented words and an
 * invented 1 x 1 picture only.
 */
// A 1 x 1 PNG, invented.
const PICTURE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test.describe('Correos r9 — leftovers of release 8 (admin)', () => {
  test.describe.configure({ mode: 'default' });
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  test('L4: a chosen design shows at once without a subject (picture, real email, narrow), the missing subject said quietly; the focus is on the subject', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/correos/campanas/nueva');
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-diseno-comunicado').click();
    await expect(page.getByTestId('correos-editor-asunto')).toBeFocused({ timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-asunto')).toHaveValue('');
    // The editable picture draws the design at once.
    const frame = await pictureFrame(page);
    await expect(frame.getByTestId('correos-editor-en-correo-bloque').first()).toBeVisible();
    await expect(page.getByTestId('correos-editor-vista-viva-sin-asunto')).toHaveText('Falta el asunto: escríbelo para poder guardar el correo.', { timeout: 30_000 });
    // The real email too, with no subject typed.
    await page.getByTestId('correos-editor-modo-real').click();
    await expect(page.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', /data-part="blocks"/, { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-vista-viva-asunto')).toContainText('todavía sin asunto');
    await expect(page.getByTestId('correos-editor-vista-viva-sin-asunto')).toBeVisible();
    // The subject typed: said no more, and shown above the email.
    await page.getByTestId('correos-editor-asunto').fill(`Asunto tardio ${STAMP}`);
    await expect(page.getByTestId('correos-editor-vista-viva-asunto')).toContainText(`Asunto tardio ${STAMP}`, { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-vista-viva-sin-asunto')).toHaveCount(0);

    // The narrow layout draws at once as well.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/correos/campanas/nueva');
    await expect(page.getByTestId('correos-campana-nueva')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-diseno-invitacion').click();
    await expect(page.getByTestId('correos-editor-asunto')).toBeFocused({ timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', /data-part="blocks"/, { timeout: 30_000 });
    await expect(page.getByTestId('correos-editor-vista-viva-sin-asunto')).toBeVisible();
  });

  test('L1: before the first save a side cannot get a picture, and says why; after it the picture is uploaded and saved', async ({ page }) => {
    await newEmail(page, 'correos-diseno-comunicado', `Columnas con imagen ${STAMP}`);
    await page.getByTestId('correos-agregar-columnas').click();
    const columns = page.getByTestId('correos-bloque').last();
    for (const side of ['izquierda', 'derecha']) {
      await expect(columns.getByTestId(`correos-columna-${side}-con-imagen`)).toBeDisabled();
      await expect(columns.getByTestId(`correos-columna-${side}-imagen-por-que`)).toHaveText('Guarda la campaña una vez para agregar imágenes.');
    }
    await expect(columns.getByTestId('correos-columna-izquierda-imagen-archivo')).toHaveCount(0);
    // A text on the right, and the first save.
    await columns.getByTestId('correos-columna-derecha-con-texto').check();
    await columns.getByTestId('correos-columna-derecha-texto').click();
    await page.keyboard.type('Texto inventado a la derecha');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });

    // Saved once: the left side takes a picture, uploaded, described, saved.
    const saved = page.getByTestId('correos-bloque').last();
    await expect(saved).toHaveAttribute('data-kind', 'columns', { timeout: 30_000 });
    const box = saved.getByTestId('correos-columna-izquierda-con-imagen');
    await expect(box).toBeEnabled();
    await expect(saved.getByTestId('correos-columna-izquierda-imagen-por-que')).toHaveCount(0);
    await box.check();
    await saved.getByTestId('correos-columna-izquierda-imagen-archivo').setInputFiles({ name: 'inventada.png', mimeType: 'image/png', buffer: PICTURE_PNG });
    await expect(saved.getByTestId('correos-columna-izquierda').locator('img')).toBeVisible({ timeout: 30_000 });
    await saved.getByTestId('correos-columna-izquierda-imagen-descripcion').fill('Un punto inventado');
    await page.getByTestId('correos-editor-guardar').click();
    await expect(page.getByText('Cambios guardados.')).toBeVisible({ timeout: 30_000 });
  });

  test('L2: the sample preview page calls the wide view «Computador», as the editor does', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/correos/vista-previa');
    await expect(page.getByTestId('correos-vista-previa')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('correos-ancho-escritorio')).toHaveText('Computador');
    await expect(page.getByTestId('correos-ancho-telefono')).toHaveText('Teléfono');
  });

  test('L5: in the real email at 375 px the stacked columns share their left edge and a column picture is as wide as its column; side by side at 600', async ({ page }) => {
    await newEmail(page, 'correos-diseno-boletin', `Columnas en telefono ${STAMP}`);
    await page.getByTestId('correos-editor-modo-real').click();
    const email = page.getByTestId('correos-editor-correo');
    await expect(email).toHaveAttribute('srcdoc', /data-side="right"/, { timeout: 30_000 });
    const measureColumns = async () => {
      const frame = await framesOf(page, 'correos-editor-correo');
      await picturesLoaded(frame);
      return frame.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[data-block="columns"]')).map((block) => {
          const left = block.querySelector<HTMLElement>('td[data-side="left"]')!.getBoundingClientRect();
          const right = block.querySelector<HTMLElement>('td[data-side="right"]')!.getBoundingClientRect();
          const pictures = Array.from(block.querySelectorAll<HTMLElement>('[data-part="column-picture"] img')).map((image) => ({
            image: image.getBoundingClientRect().width,
            column: image.closest<HTMLElement>('td[data-side]')!.getBoundingClientRect().width,
          }));
          return { left: { x: left.left, y: left.top, width: left.width }, right: { x: right.left, y: right.top, width: right.width }, pictures };
        })
      );
    };

    // Side by side at 600.
    const wide = await measureColumns();
    expect(wide.length).toBeGreaterThan(0);
    for (const block of wide) expect(block.right.x).toBeGreaterThan(block.left.x + block.left.width);

    // Stacked at 375.
    await page.getByTestId('correos-editor-ancho-telefono').click();
    await expect(email).toHaveAttribute('data-width', '375');
    await expect.poll(async () => (await measureColumns()).every((block) => block.right.y > block.left.y)).toBe(true);
    const narrow = await measureColumns();
    let pictures = 0;
    for (const block of narrow) {
      expect(Math.abs(block.right.x - block.left.x), 'both columns start at the same left edge').toBeLessThanOrEqual(1);
      for (const picture of block.pictures) {
        expect(Math.abs(picture.image - picture.column), 'the picture is as wide as its column').toBeLessThanOrEqual(1);
        pictures += 1;
      }
    }
    expect(pictures).toBeGreaterThan(0);
    console.log(`[L5] ${narrow.length} column blocks at 375: ${JSON.stringify(narrow.map((block) => ({ left: block.left, right: block.right, pictures: block.pictures })))}`);
  });
});

/**
 * CORREOS r9, fix 5 — the first press on a control outside the picture is never lost while a block is selected.
 * A press outside the picture clears the selection on mouse-down (I4); if clearing it changed the height of anything
 * in the form, the control would move away from under the pointer before mouse-up and the click would be lost. These
 * run on a page that is NOT scrolled (a short email on a tall window), where nothing hides such a shift.
 */
test.describe('Correos r9 — fix 5: the first click is not lost while a block is selected (admin)', () => {
  test.describe.configure({ mode: 'default' });
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  /** «En blanco» on a tall window: one text block, its text typed into inside the picture, so that block is selected. */
  async function blankSelected(page: Page, width: number, subject: string) {
    await newEmail(page, 'correos-diseno-en-blanco', subject);
    await page.setViewportSize({ width, height: 1900 });
    const frame = await pictureFrame(page);
    const block = frame.getByTestId('correos-editor-en-correo-bloque').first();
    await frame.getByTestId('correos-editor-en-correo-texto').first().click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Escrito antes de guardar.');
    await expect(page.getByTestId('correos-bloque').first().getByTestId('correos-bloque-texto')).toContainText('Escrito antes de guardar.');
    await expect(block).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('correos-bloque-seleccionado')).toBeVisible();
    // A short email on a tall window: the page is not scrolled.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    return block;
  }

  test('at 1280 x 1900: the first press on «Guardar» saves; the button does not move when the press clears the selection', async ({ page }) => {
    const block = await blankSelected(page, 1280, `Primer clic ${STAMP}`);
    const save = page.getByTestId('correos-editor-guardar');
    const before = (await save.boundingBox())!;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    // The press outside the picture cleared the selection (I4) ...
    await expect(block).toHaveAttribute('data-selected', 'false');
    await expect(page.getByTestId('correos-bloque-seleccionado')).toHaveCount(0);
    // ... and «Guardar» is still where the press began.
    const during = (await save.boundingBox())!;
    expect(during.y, 'the button’s top edge').toBe(before.y);
    expect(during.height, 'the button’s height').toBe(before.height);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/admin\/correos\/campanas\/[0-9a-f-]{36}\?guardada=1$/, { timeout: 30_000 });
  });

  test('at 1536 x 1900: the first real click on «Agregar» below the selected card adds the block', async ({ page }) => {
    await blankSelected(page, 1536, `Primer clic agregar ${STAMP}`);
    expect(await formKinds(page)).toEqual(['text']);
    const add = (await page.getByTestId('correos-agregar-linea').boundingBox())!;
    await page.mouse.click(add.x + add.width / 2, add.y + add.height / 2);
    await expect.poll(() => formKinds(page)).toEqual(['text', 'divider']);
    await expect(page.getByTestId('correos-bloque-seleccionado')).toHaveCount(0);
  });

  test('a keyboard drag that goes down twice and up once leaves the block at place 2, in the form and in the picture', async ({ page }) => {
    await newEmail(page, 'correos-diseno-invitacion', `Teclado abajo y arriba ${STAMP}`);
    await page.setViewportSize({ width: 1280, height: 1600 });
    const frame = await pictureFrame(page);
    await expect.poll(() => formKinds(page)).toEqual(['text', 'highlight', 'button']);

    // In the form's list: Space on the first block's handle, ArrowDown, ArrowDown, ArrowUp, Space.
    await keyboardDrag(page, page.getByTestId('correos-bloque-arrastrar').first(), ['ArrowDown', 'ArrowDown', 'ArrowUp'], 'Space');
    await expect.poll(() => formKinds(page)).toEqual(['highlight', 'text', 'button']);
    await expect.poll(() => pictureKinds(page)).toEqual(['highlight', 'text', 'button']);

    // In the picture: the selected first block's own handle, the same keys.
    const blocks = frame.getByTestId('correos-editor-en-correo-bloque');
    await blocks.nth(0).click({ position: { x: 4, y: 4 } });
    await expect(blocks.nth(0)).toHaveAttribute('data-selected', 'true');
    const handle = blocks.nth(0).getByTestId('correos-editor-en-correo-arrastrar');
    await expect(handle).toBeVisible();
    await keyboardDrag(page, handle, ['ArrowDown', 'ArrowDown', 'ArrowUp'], 'Space');
    await expect.poll(() => pictureKinds(page)).toEqual(['text', 'highlight', 'button']);
    await expect.poll(() => formKinds(page)).toEqual(['text', 'highlight', 'button']);
  });
});
