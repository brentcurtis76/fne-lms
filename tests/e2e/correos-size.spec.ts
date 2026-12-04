import { test, expect } from '@playwright/test';
import { ensureStorageState, storageStatePath } from './helpers/auth';
import fixtures from '../../scripts/ci/e2e-fixtures.json';
import { formatCount } from '../../lib/correos/labels';

/**
 * CORREOS release 6, the size proof (scenario S). Run BY HAND by the lead, on the local stand only; it is NOT in
 * CI's mandatory list, and it is skipped unless CORREOS_SIZE_N is set.
 *
 *   node scripts/ci/seed-correos-many.mjs --count 5000
 *   CORREOS_SIZE_N=5000 npx playwright test tests/e2e/correos-size.spec.ts --project=chromium
 *
 * It expects exactly N invented people seeded by `scripts/ci/seed-correos-many.mjs` (addresses
 * carga-correos-<number>@example.test) and nobody else whose address matches the search. It searches for them,
 * presses the control for everyone, confirms the extra yes, waits for the add in groups to finish, checks that the
 * result's numbers add up to N and prints the seconds taken. The list is CORREOS_SIZE_LIST (default «Boletín
 * general»). Running it twice is harmless: the second time everyone is «already on the list».
 */
const N = Number(process.env.CORREOS_SIZE_N ?? '0');
const LIST = process.env.CORREOS_SIZE_LIST || 'Boletín general';
const SEARCH = 'carga-correos-';
/** Generous: 20 ms a person on top of two minutes, for collecting and for adding. */
const WAIT_MS = 120_000 + Math.max(0, N) * 20;

test.describe('Correos size proof (by hand only)', () => {
  test.skip(!(N > 0), 'Set CORREOS_SIZE_N to the number of people seeded by scripts/ci/seed-correos-many.mjs.');
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  test('everyone found is ticked and added in groups; the result adds up to N', async ({ page }) => {
    test.setTimeout(WAIT_MS * 2 + 60_000);
    await page.goto('/admin/correos/usuarios');
    await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-usuarios-buscar').fill(SEARCH);
    const everyone = page.getByTestId('correos-usuarios-todos');
    await expect(everyone).toContainText(`(${formatCount(N)})`, { timeout: 60_000 });

    const collectStart = Date.now();
    await everyone.click();
    await expect(page.getByTestId('correos-usuarios-elegidas')).toContainText(`Marcaste ${formatCount(N)} ${N === 1 ? 'persona' : 'personas'}.`, {
      timeout: WAIT_MS,
    });
    const collectSeconds = (Date.now() - collectStart) / 1000;

    await page.locator(`[data-testid="correos-usuarios-lista"][data-list-name="${LIST}"]`).check();
    await page.getByTestId('correos-usuarios-motivo-manual_verified').check();
    await page.getByTestId('correos-usuarios-nota').fill(fixtures.correos.basisNote);

    const addStart = Date.now();
    await page.getByTestId('correos-usuarios-agregar').click();
    if (N > 200) {
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(`Vas a agregar ${formatCount(N)} personas a 1 lista.`);
      await dialog.getByRole('button', { name: 'Sí, agregar' }).click();
    }
    if (N > 250) await expect(page.getByTestId('correos-usuarios-progreso')).toBeVisible({ timeout: 60_000 });
    const result = page.getByTestId('correos-resultado');
    await expect(result.or(page.getByTestId('correos-usuarios-detenido'))).toBeVisible({ timeout: WAIT_MS });
    await expect(page.getByTestId('correos-usuarios-detenido')).toHaveCount(0);
    const addSeconds = (Date.now() - addStart) / 1000;

    await expect(page.getByTestId('correos-resultado-total')).toHaveText(formatCount(N));
    await expect(page.getByTestId('correos-resultado-suma')).toContainText(`suman ${formatCount(N)}, el total`);
    const numbers: Record<string, string> = {};
    for (const key of ['aceptadas', 'repetidas', 'bloqueadas', 'bajas', 'invalidas', 'fuera', 'total']) {
      numbers[key] = (await page.getByTestId(`correos-resultado-${key}`).textContent()) ?? '';
    }
    console.log(
      `[correos-size] N=${N} collecting ${collectSeconds.toFixed(1)} s, adding ${addSeconds.toFixed(1)} s, result ${JSON.stringify(numbers)}`
    );
  });
});
