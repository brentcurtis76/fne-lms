import { test, expect, type Page } from '@playwright/test';
import { formatFileSize } from '../../lib/correos/labels';
import { BASIS_NOTE, BLOCKED_ADDRESS, GENERAL_LIST, SEARCH_CONTACT, storageStatePath, tickList } from './support';

/**
 * The CSV import with its result, as the invented admin; the signed-in non-admin and a visitor are kept out.
 *
 * Invented people only. The import file is built here with per-run addresses (the database is not reset between
 * runs, so a fixed file would be all duplicates the second time).
 */
const STAMP = `${Date.now()}`;
const SCREENS = ['/admin/correos/importar'];

test.setTimeout(120_000);

/** The result's first line is below any fixed top bar of the frame. */
async function expectResultBelowTopBar(page: Page) {
  const result = page.getByTestId('correos-resultado');
  await expect(result).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const box = document.querySelector('[data-testid="correos-resultado"]')!.getBoundingClientRect();
        const bars = Array.from(document.querySelectorAll('div.sticky.top-0')).map((bar) => bar.getBoundingClientRect().bottom);
        return box.top - Math.max(0, ...bars);
      })
    )
    .toBeGreaterThanOrEqual(0);
}

test.describe('Correos import — admin', () => {
  test.use({ storageState: storageStatePath('admin') });

  test('CSV import: the reason is required; the result shows each count and that they add up', async ({ page }) => {
    // 7 rows: 3 new, 1 repeat inside the file (other case), 1 already in the database, 1 blocked, 1 malformed.
    const csv =
      '﻿Correo;Nombre;Apellido;Organización\r\n' +
      `uno.${STAMP}@example.org;"Muñoz, Ana";Pérez;Liceo Inventado\r\n` +
      `dos.${STAMP}@example.org;=HYPERLINK("http://x");Ñandú;<b>Colegio</b>\r\n` +
      `tres.${STAMP}@example.org;José;Árbol;\r\n` +
      `UNO.${STAMP}@EXAMPLE.ORG;;;\r\n` +
      `${SEARCH_CONTACT.email};;;\r\n` +
      `${BLOCKED_ADDRESS};;;\r\n` +
      'esto-no-es-un-correo;;;\r\n';

    await page.goto('/admin/correos/importar');
    await expect(page.getByTestId('correos-importar')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-importar-archivo').setInputFiles({
      name: `contactos-${STAMP}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await expect(page.getByTestId('correos-importar-nombre')).toContainText(`contactos-${STAMP}.csv`);
    // The true size (this file is under 1 KB: bytes, not «1 KB»).
    await expect(page.getByTestId('correos-importar-nombre')).toContainText(`(${formatFileSize(Buffer.byteLength(csv, 'utf8'))})`);
    await expect(page.getByTestId('correos-importar-nombre')).toContainText('bytes');
    await tickList(page, 'correos-importar', GENERAL_LIST);
    // Without the reason the import cannot start, and the screen says what is missing, tied to the button.
    await expect(page.getByTestId('correos-importar-empezar')).toBeDisabled();
    await expect(page.getByTestId('correos-importar-falta')).toHaveText(
      'Para importar falta elegir o escribir: de dónde viene el permiso y la nota sobre el permiso.'
    );
    await expect(page.getByTestId('correos-importar-empezar')).toHaveAttribute('aria-describedby', 'correos-importar-falta');
    await page.getByTestId('correos-importar-motivo-manual_verified').check();
    await page.getByTestId('correos-importar-nota').fill(BASIS_NOTE);
    await expect(page.getByTestId('correos-importar-empezar')).toBeEnabled();
    await expect(page.getByTestId('correos-importar-falta')).toHaveCount(0);
    await page.getByTestId('correos-importar-empezar').click();

    const result = page.getByTestId('correos-resultado');
    await expectResultBelowTopBar(page);
    await expect(page.getByTestId('correos-resultado-aceptadas')).toHaveText('3');
    await expect(page.getByTestId('correos-resultado-repetidas')).toHaveText('2');
    await expect(page.getByTestId('correos-resultado-bloqueadas')).toHaveText('1');
    await expect(page.getByTestId('correos-resultado-bajas')).toHaveText('0');
    await expect(page.getByTestId('correos-resultado-invalidas')).toHaveText('1');
    await expect(page.getByTestId('correos-resultado-total')).toHaveText('7');
    await expect(page.getByTestId('correos-resultado-suma')).toContainText('suman 7, el total');
    await expect(result).toContainText('Se dieron de baja por decisión propia, no se volvieron a agregar');

    // A formula-looking cell and HTML are shown as the plain text they are.
    await page.goto('/admin/correos/contactos');
    await page.getByRole('searchbox', { name: 'Buscar personas' }).first().fill(`dos.${STAMP}`);
    const row = page.getByTestId('correos-contacto-fila').filter({ hasText: `dos.${STAMP}@example.org` });
    await expect(row).toContainText('=HYPERLINK("http://x") Ñandú', { timeout: 30_000 });
    await expect(row).toContainText('<b>Colegio</b>');
  });

  test.describe('at phone width (390 px)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('what is missing is said; the size is true; the result is below the top bar', async ({ page }) => {
      const csv = `correo\ncuatro.${STAMP}@example.org\n`;
      await page.goto('/admin/correos/importar');
      await expect(page.getByTestId('correos-importar')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('correos-importar-falta')).toContainText('el archivo');
      await page.getByTestId('correos-importar-archivo').setInputFiles({
        name: `telefono-${STAMP}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      });
      await expect(page.getByTestId('correos-importar-nombre')).toContainText(`(${Buffer.byteLength(csv, 'utf8')} bytes)`);
      await tickList(page, 'correos-importar', GENERAL_LIST);
      await page.getByTestId('correos-importar-motivo-manual_verified').check();
      await page.getByTestId('correos-importar-nota').fill(BASIS_NOTE);
      await page.getByTestId('correos-importar-empezar').click();
      await expectResultBelowTopBar(page);
      await expect(page.getByTestId('correos-resultado-aceptadas')).toHaveText('1');
    });
  });

  test('CSV import: a file without an address column is refused whole', async ({ page }) => {
    await page.goto('/admin/correos/importar');
    await page.getByTestId('correos-importar-archivo').setInputFiles({
      name: 'sin-correo.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('nombre,apellido\nAna,Inventada\n', 'utf8'),
    });
    await tickList(page, 'correos-importar', GENERAL_LIST);
    await page.getByTestId('correos-importar-motivo-manual_verified').check();
    await page.getByTestId('correos-importar-nota').fill(BASIS_NOTE);
    await page.getByTestId('correos-importar-empezar').click();
    await expect(page.getByTestId('correos-importar-error')).toContainText('no tiene una columna de correo', { timeout: 30_000 });
  });
});

test.describe('Correos import — signed in, not an admin', () => {
  test.use({ storageState: storageStatePath('member') });

  test('is kept out of the screen and the route', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.goto(screen);
      await expect(page).toHaveURL(/^[^?]*:\d+\/(\?|$)/, { timeout: 30_000 });
    }
    const answer = await page.request.post('/api/admin/correos/importar', {
      data: { csv: 'correo\nalguien@example.org\n', list_ids: [], legal_basis: 'manual_verified', basis_note: 'x' },
    });
    expect(answer.status()).toBe(403);
    expect(await answer.text()).not.toContain('@example');
  });
});

test.describe('Correos import — visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is sent to sign in, and the route answers 401', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.goto(screen);
      await expect(page).toHaveURL(/\/correos-login\?next=/, { timeout: 30_000 });
    }
    const answer = await page.request.post('/api/admin/correos/importar', {
      data: { csv: 'correo\nalguien@example.org\n', list_ids: [], legal_basis: 'manual_verified', basis_note: 'x' },
    });
    expect(answer.status()).toBe(401);
  });
});
