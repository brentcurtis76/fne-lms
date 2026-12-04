import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { E2E_USERS, ensureStorageState, storageStatePath } from './helpers/auth';
import fixtures from '../../scripts/ci/e2e-fixtures.json';
import { formatFileSize } from '../../lib/correos/labels';

/**
 * CORREOS r1 phase 2, scenario W1 (second half): CSV import with its result, adding GENERA users, and adding
 * pasantías leads. Each screen also keeps a docente and a visitor out.
 *
 * Invented people only. The import file is built here with per-run addresses (the stack is not reset between
 * local runs, so a fixed file would be all duplicates the second time). GENERA users: the docente persona is
 * staff (an active role at a client school). Pasantías: only the seeded lead who ticked is offered.
 *
 * Requires the seeded local Supabase stack — see .github/workflows/ci.yml gate 4.
 */
const C = fixtures.correos;
const U = fixtures.users;
/** Matches the two «Equipo Directivo» personas only, one at each invented school. */
const DIRECTIVOS_SEARCH = 'e2e-equipo-directivo';
const STAMP = `${Date.now()}`;
const SCREENS = ['/admin/correos/importar', '/admin/correos/usuarios', '/admin/correos/pasantias'];

test.setTimeout(120_000);

async function tickList(page: Page, prefix: string, name: string) {
  await page.locator(`[data-testid="${prefix}-lista"][data-list-name="${name}"]`).check();
}

/** X3: the result's first line is below the fixed top bar (whichever look draws it). */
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

test.describe('Correos import, users and leads — admin', () => {
  test.use({ storageState: storageStatePath('admin') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'admin');
  });

  test('CSV import: the reason is required; the result shows each count and that they add up', async ({ page }) => {
    // 7 rows: 3 new, 1 repeat inside the file (other case), 1 already in the database, 1 blocked, 1 malformed.
    const csv =
      '﻿Correo;Nombre;Apellido;Organización\r\n' +
      `uno.${STAMP}@example.test;"Muñoz, Ana";Pérez;Liceo Inventado\r\n` +
      `dos.${STAMP}@example.test;=HYPERLINK("http://x");Ñandú;<b>Colegio</b>\r\n` +
      `tres.${STAMP}@example.test;José;Árbol;\r\n` +
      `UNO.${STAMP}@EXAMPLE.TEST;;;\r\n` +
      `${C.searchContact.email};;;\r\n` +
      `${C.blockedAddress};;;\r\n` +
      'esto-no-es-un-correo;;;\r\n';

    await page.goto('/admin/correos/importar');
    await expect(page.getByTestId('correos-importar')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-importar-archivo').setInputFiles({
      name: `contactos-${STAMP}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await expect(page.getByTestId('correos-importar-nombre')).toContainText(`contactos-${STAMP}.csv`);
    // X4: the true size (this file is under 1 KB: bytes, not «1 KB»).
    await expect(page.getByTestId('correos-importar-nombre')).toContainText(`(${formatFileSize(Buffer.byteLength(csv, 'utf8'))})`);
    await expect(page.getByTestId('correos-importar-nombre')).toContainText('bytes');
    await tickList(page, 'correos-importar', 'Boletín general');
    // Without the reason the import cannot start, and the screen says what is missing, tied to the button (X2).
    await expect(page.getByTestId('correos-importar-empezar')).toBeDisabled();
    await expect(page.getByTestId('correos-importar-falta')).toHaveText(
      'Para importar falta elegir o escribir: de dónde viene el permiso y la nota sobre el permiso.'
    );
    await expect(page.getByTestId('correos-importar-empezar')).toHaveAttribute('aria-describedby', 'correos-importar-falta');
    await page.getByTestId('correos-importar-motivo-manual_verified').check();
    await page.getByTestId('correos-importar-nota').fill(C.basisNote);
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
    const row = page.getByTestId('correos-contacto-fila').filter({ hasText: `dos.${STAMP}@example.test` });
    await expect(row).toContainText('=HYPERLINK("http://x") Ñandú', { timeout: 30_000 });
    await expect(row).toContainText('<b>Colegio</b>');
  });

  test.describe('at phone width (390 px)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('X2-X4: what is missing is said; the size is true; the result is below the top bar', async ({ page }) => {
      const csv = `correo\ncuatro.${STAMP}@example.test\n`;
      await page.goto('/admin/correos/importar');
      await expect(page.getByTestId('correos-importar')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('correos-importar-falta')).toContainText('el archivo');
      await page.getByTestId('correos-importar-archivo').setInputFiles({
        name: `telefono-${STAMP}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      });
      await expect(page.getByTestId('correos-importar-nombre')).toContainText(`(${Buffer.byteLength(csv, 'utf8')} bytes)`);
      await tickList(page, 'correos-importar', 'Boletín general');
      await page.getByTestId('correos-importar-motivo-manual_verified').check();
      await page.getByTestId('correos-importar-nota').fill(C.basisNote);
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
    await tickList(page, 'correos-importar', 'Boletín general');
    await page.getByTestId('correos-importar-motivo-manual_verified').check();
    await page.getByTestId('correos-importar-nota').fill(C.basisNote);
    await page.getByTestId('correos-importar-empezar').click();
    await expect(page.getByTestId('correos-importar-error')).toContainText('no tiene una columna de correo', { timeout: 30_000 });
  });

  test('GENERA users: staff are offered and added with the stated reason', async ({ page }) => {
    const docente = E2E_USERS.docente;
    await page.goto('/admin/correos/usuarios');
    await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-usuarios-buscar').fill(docente.email);
    const row = page.getByTestId('correos-usuarios-fila').filter({ hasText: docente.email });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByTestId('correos-usuarios-elegir').check();
    await expect(page.getByTestId('correos-usuarios-elegidas')).toContainText('Marcaste 1 persona');
    await tickList(page, 'correos-usuarios', 'Directivos');
    await page.getByTestId('correos-usuarios-motivo-customer_relationship').check();
    await page.getByTestId('correos-usuarios-nota').fill(C.basisNote);
    await page.getByTestId('correos-usuarios-agregar').click();
    await expectResultBelowTopBar(page);
    await expect(page.getByTestId('correos-resultado-total')).toHaveText('1');
    // First run: added; a later local run: already there. Either way it adds up.
    await expect(page.getByTestId('correos-resultado-suma')).toContainText('suman 1, el total');
  });

  // Release 6 changed this on purpose: an id outside the rule is LEFT OUT and counted (200), no longer a 422 that
  // refuses the whole request.
  test('GENERA users: an id outside the rule posted directly is left out and counted, never added', async ({ page }) => {
    const lists = await (await page.request.get('/api/admin/correos/listas')).json();
    const listId = lists.lists.find((list: { name: string }) => list.name === 'Boletín general').id;
    const answer = await page.request.post('/api/admin/correos/usuarios', {
      data: {
        user_ids: ['00000000-0000-4000-8000-000000000000'],
        list_ids: [listId],
        legal_basis: 'manual_verified',
        basis_note: C.basisNote,
      },
    });
    expect(answer.status()).toBe(200);
    const body = await answer.json();
    expect(body.left_out).toBe(1);
    expect(body.asked).toBe(1);
    expect(body.counts.total).toBe(0);
    expect(body.counts.accepted).toBe(0);
  });

  test('GENERA users: the filters narrow, and the box of the tick column ticks the page in view', async ({ page }) => {
    await page.goto('/admin/correos/usuarios');
    await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
    const school = page.getByTestId('correos-usuarios-filtro-colegio');
    const role = page.getByTestId('correos-usuarios-filtro-rol');
    await expect(school).toBeVisible({ timeout: 30_000 });
    await expect(school).toHaveValue('');
    await expect(role).toHaveValue('');

    // Both «Equipo Directivo» personas: one at each invented school.
    await page.getByTestId('correos-usuarios-buscar').fill(DIRECTIVOS_SEARCH);
    const rows = page.getByTestId('correos-usuarios-fila');
    await expect(rows.filter({ hasText: U.directivo.email })).toBeVisible({ timeout: 30_000 });
    await expect(rows.filter({ hasText: U.directivoSecondary.email })).toBeVisible();
    await expect(rows).toHaveCount(2);

    await school.selectOption({ label: fixtures.schoolSecondary.name });
    await expect(rows.filter({ hasText: U.directivo.email })).toHaveCount(0, { timeout: 30_000 });
    await expect(rows.filter({ hasText: U.directivoSecondary.email })).toBeVisible({ timeout: 30_000 });
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId('correos-usuarios-paginas-range')).toContainText('de 1 ');

    await role.selectOption({ label: 'Docente' });
    await expect(page.getByText('Nadie coincide')).toBeVisible({ timeout: 30_000 });
    await role.selectOption({ label: 'Equipo Directivo' });
    await expect(rows.filter({ hasText: U.directivoSecondary.email })).toBeVisible({ timeout: 30_000 });

    // Both back on «Todos»: both personas again.
    await school.selectOption('');
    await role.selectOption('');
    await expect(rows).toHaveCount(2, { timeout: 30_000 });

    const elegidas = page.getByTestId('correos-usuarios-elegidas');
    const box = page.getByTestId('correos-usuarios-todos-pagina');
    await box.check();
    await expect(elegidas).toContainText('Marcaste 2 personas');
    await box.uncheck();
    await expect(elegidas).toContainText('Todavía no marcaste a nadie');
    await rows.first().getByTestId('correos-usuarios-elegir').check();
    await expect(elegidas).toContainText('Marcaste 1 persona');
    expect(await box.evaluate((element) => (element as HTMLInputElement).indeterminate)).toBe(true);
    await box.click();
    await expect(elegidas).toContainText('Marcaste 2 personas');
    await page.getByTestId('correos-usuarios-quitar-marcas').click();
    await expect(elegidas).toContainText('Todavía no marcaste a nadie');
  });

  // Release 7: the person with two roles at two schools, in a real browser (the rule of
  // __tests__/correos/routes-people.test.ts, "both: they must fit the SAME role row"). The person is invented, made
  // here on the local database only with the service key (as look-kit.spec.ts makes its people), and deleted by
  // exact id at the end.
  test('GENERA users: a person with one role at each school is offered under each, but not for a role held at the other', async ({ page }) => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
    if (!url || !key) throw new Error('Supabase URL and service key are required');
    if (!['127.0.0.1', 'localhost', '::1'].includes(new URL(url).hostname.replace(/^\[|\]$/g, ''))) {
      throw new Error('this test refuses a non-local database');
    }
    const service = createClient(url, key, { auth: { persistSession: false } });
    const email = `correos-dos-colegios-${STAMP}@example.test`;
    let userId = '';
    try {
      const created = await service.auth.admin.createUser({ email, email_confirm: true });
      if (created.error) throw new Error(`createUser: ${created.error.message}`);
      userId = created.data.user.id;
      const profile = await service.from('profiles').upsert(
        {
          id: userId,
          email,
          name: 'Persona Dos Colegios',
          first_name: 'Persona',
          last_name: 'Dos Colegios',
          must_change_password: false,
          approval_status: 'approved',
          school_id: fixtures.school.id,
        },
        { onConflict: 'id' }
      );
      if (profile.error) throw new Error(`profile: ${profile.error.message}`);
      // «Docente» at school A only, «Equipo Directivo» at school B only.
      const roles = await service.from('user_roles').insert([
        { user_id: userId, role_type: 'docente', school_id: fixtures.school.id, is_active: true },
        { user_id: userId, role_type: 'equipo_directivo', school_id: fixtures.schoolSecondary.id, is_active: true },
      ]);
      if (roles.error) throw new Error(`roles: ${roles.error.message}`);

      await page.goto('/admin/correos/usuarios');
      await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
      const school = page.getByTestId('correos-usuarios-filtro-colegio');
      const role = page.getByTestId('correos-usuarios-filtro-rol');
      await expect(school).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('correos-usuarios-buscar').fill(email);
      const rows = page.getByTestId('correos-usuarios-fila');
      const person = rows.filter({ hasText: email });
      await expect(person).toBeVisible({ timeout: 30_000 });

      // Offered under each school alone.
      for (const name of [fixtures.school.name, fixtures.schoolSecondary.name]) {
        await school.selectOption({ label: name });
        await expect(person).toBeVisible({ timeout: 30_000 });
        await expect(rows).toHaveCount(1);
      }
      await school.selectOption('');

      // Offered under each role alone.
      for (const label of ['Docente', 'Equipo Directivo']) {
        await role.selectOption({ label });
        await expect(person).toBeVisible({ timeout: 30_000 });
        await expect(rows).toHaveCount(1);
      }

      // A school together with the role held only at the OTHER school: not offered. Each time the right pair
      // offers the person again first, so the empty answer is the new one and not one left over.
      for (const [schoolName, held, notHeld] of [
        [fixtures.school.name, 'Docente', 'Equipo Directivo'],
        [fixtures.schoolSecondary.name, 'Equipo Directivo', 'Docente'],
      ]) {
        await school.selectOption({ label: schoolName });
        await role.selectOption({ label: held });
        await expect(person).toBeVisible({ timeout: 30_000 });
        await role.selectOption({ label: notHeld });
        await expect(page.getByText('Nadie coincide')).toBeVisible({ timeout: 30_000 });
        await expect(rows).toHaveCount(0);
      }
    } finally {
      if (userId) {
        await service.from('user_roles').delete().eq('user_id', userId);
        await service.from('profiles').delete().eq('id', userId);
        await service.auth.admin.deleteUser(userId);
      }
    }
  });

  test('GENERA users: everyone found is ticked and added; the reason is chosen by hand; the result adds up', async ({ page }) => {
    await page.goto('/admin/correos/usuarios');
    await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-usuarios-buscar').fill(DIRECTIVOS_SEARCH);
    const rows = page.getByTestId('correos-usuarios-fila');
    await expect(rows).toHaveCount(2, { timeout: 30_000 });
    const everyone = page.getByTestId('correos-usuarios-todos');
    await expect(everyone).toContainText('Marcar a todas las personas encontradas (2)');
    await everyone.click();
    await expect(page.getByTestId('correos-usuarios-elegidas')).toContainText('Marcaste 2 personas', { timeout: 30_000 });
    await expect(page.getByTestId('correos-usuarios-reuniendo')).toHaveText('');

    // Nothing was chosen for the admin.
    await expect(page.getByTestId('correos-usuarios-motivo-customer_relationship')).not.toBeChecked();
    await expect(page.getByTestId('correos-usuarios-motivo-manual_verified')).not.toBeChecked();
    await expect(page.getByTestId('correos-usuarios-nota')).toHaveValue('');
    await expect(page.getByTestId('correos-usuarios-permiso-para')).toContainText('para las 2 personas marcadas');

    await tickList(page, 'correos-usuarios', 'Directivos');
    await page.getByTestId('correos-usuarios-motivo-customer_relationship').check();
    await page.getByTestId('correos-usuarios-nota').fill(C.basisNote);
    await expect(page.getByTestId('correos-usuarios-agregar')).toContainText('Agregar 2 personas a 1 lista');
    await page.getByTestId('correos-usuarios-agregar').click();
    await expectResultBelowTopBar(page);
    // First run: added; a later local run: already there. Either way it adds up.
    await expect(page.getByTestId('correos-resultado-total')).toHaveText('2');
    await expect(page.getByTestId('correos-resultado-fuera')).toHaveText('0');
    await expect(page.getByTestId('correos-resultado-suma')).toContainText('Las seis cifras suman 2, el total');
  });

  test('GENERA users: a ticked person who may no longer be mailed is left out, and the others are added', async ({ page }) => {
    // Stands in for a person made un-mailable behind the screen's back: two people are ticked, and in the screen's
    // request the LAST of the two ids is REPLACED by the id of nobody (same number of ids). Replaced, not appended:
    // the screen refuses a group answer whose `asked` differs from the number of ids it sent (isGroupAnswer), so an
    // extra id would make the answer "not known" and no result would show. The real route must leave the id of
    // nobody out and count it; the screen must show it. The other person is either added or, on a later local run
    // (the stack is not reset, and the test above adds the same two to «Directivos»), already there.
    await page.route('**/api/admin/correos/usuarios', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const body = request.postDataJSON();
      body.user_ids = [...body.user_ids.slice(0, -1), '00000000-0000-4000-8000-000000000000'];
      return route.continue({ postData: JSON.stringify(body) });
    });
    await page.goto('/admin/correos/usuarios');
    await expect(page.getByTestId('correos-usuarios')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-usuarios-buscar').fill(DIRECTIVOS_SEARCH);
    const rows = page.getByTestId('correos-usuarios-fila');
    await expect(rows).toHaveCount(2, { timeout: 30_000 });
    await rows.nth(0).getByTestId('correos-usuarios-elegir').check();
    await rows.nth(1).getByTestId('correos-usuarios-elegir').check();
    await expect(page.getByTestId('correos-usuarios-elegidas')).toContainText('Marcaste 2 personas');
    await tickList(page, 'correos-usuarios', 'Directivos');
    await page.getByTestId('correos-usuarios-motivo-customer_relationship').check();
    await page.getByTestId('correos-usuarios-nota').fill(C.basisNote);
    await expect(page.getByTestId('correos-usuarios-agregar')).toContainText('Agregar 2 personas a 1 lista');
    await page.getByTestId('correos-usuarios-agregar').click();
    await expectResultBelowTopBar(page);
    await expect(page.getByTestId('correos-resultado-fuera')).toHaveText('1');
    await expect(page.getByTestId('correos-resultado')).toContainText('No se agregaron porque ya no se les puede escribir');
    await expect(page.getByTestId('correos-resultado-total')).toHaveText('2');
    await expect(page.getByTestId('correos-resultado-suma')).toContainText('suman 2, el total');
    const numbers: Record<string, number> = {};
    for (const key of ['aceptadas', 'repetidas', 'bloqueadas', 'bajas', 'invalidas']) {
      const text = (await page.getByTestId(`correos-resultado-${key}`).textContent()) ?? '';
      // Only the digits are kept (the screen may write thousands separators).
      const digits = text.replace(/\D/g, '');
      expect(digits, `the number «${key}» is shown`).not.toBe('');
      numbers[key] = Number(digits);
    }
    // The one person not replaced must become a member (added now, or already there on a later local run): a
    // result where nobody succeeds (for example that person blocked) fails here.
    expect(numbers.aceptadas + numbers.repetidas, 'added or already there').toBe(1);
    expect(numbers.bloqueadas, 'blocked').toBe(0);
    expect(numbers.bajas, 'unsubscribed').toBe(0);
    expect(numbers.invalidas, 'invalid').toBe(0);
  });

  test('pasantías leads: only the lead who ticked is offered; the other cannot be added directly', async ({ page }) => {
    await page.goto('/admin/correos/pasantias');
    await expect(page.getByTestId('correos-pasantias')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('correos-pasantias-buscar').fill('Instituto Inventado Correos');
    const ticked = page.getByTestId('correos-pasantias-fila').filter({ hasText: C.leadTicked.email });
    await expect(ticked).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('correos-pasantias-fila').filter({ hasText: C.leadNotTicked.email })).toHaveCount(0);

    // Only "consent on a form" is offered as the reason, and it is not pre-chosen.
    await expect(page.getByTestId('correos-pasantias-motivo-consent_form')).not.toBeChecked();
    await expect(page.getByTestId('correos-pasantias-motivo-manual_verified')).toHaveCount(0);

    await ticked.getByTestId('correos-pasantias-elegir').check();
    await tickList(page, 'correos-pasantias', 'Boletín general');
    await page.getByTestId('correos-pasantias-motivo-consent_form').check();
    await page.getByTestId('correos-pasantias-nota').fill(C.basisNote);
    await page.getByTestId('correos-pasantias-agregar').click();
    await expectResultBelowTopBar(page);
    await expect(page.getByTestId('correos-resultado-suma')).toContainText('suman 1, el total');

    // The lead's own page shows the tick's notice version as the reason.
    await page.goto('/admin/correos/contactos');
    await page.getByRole('searchbox', { name: 'Buscar personas' }).first().fill(C.leadTicked.email);
    await page.getByTestId('correos-contacto-fila').filter({ hasText: C.leadTicked.email }).getByRole('link').click();
    await expect(page.getByTestId('correos-persona-motivo')).toContainText(C.leadTicked.marketingNoticeVersion, { timeout: 30_000 });

    // An id the source does not offer, posted directly beside the lead who ticked, is left out and counted (release
    // 6 changed this on purpose: it was a 422 that refused the whole request); the lead who ticked is counted.
    const list = await (await page.request.get('/api/admin/correos/listas')).json();
    const listId = list.lists.find((l: { name: string }) => l.name === 'Boletín general').id;
    const leads = await (await page.request.get('/api/admin/correos/pasantias?q=Instituto%20Inventado%20Correos')).json();
    const tickedId = leads.items.find((l: { email: string }) => l.email === C.leadTicked.email).id;
    const answer = await page.request.post('/api/admin/correos/pasantias', {
      data: { lead_ids: [tickedId, '00000000-0000-4000-8000-000000000000'], list_ids: [listId], legal_basis: 'consent_form', basis_note: C.basisNote },
    });
    expect(answer.status()).toBe(200);
    const body = await answer.json();
    expect(body.left_out).toBe(1);
    expect(body.asked).toBe(2);
    expect(body.counts.total).toBe(1);
  });
});

test.describe('Correos import, users and leads — docente', () => {
  test.use({ storageState: storageStatePath('docente') });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await ensureStorageState(browser, 'docente');
  });

  test('is kept out of every screen and every route', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.goto(screen);
      await expect(page).toHaveURL(/\/dashboard(\?|$)/, { timeout: 30_000 });
    }
    for (const url of ['/api/admin/correos/usuarios', '/api/admin/correos/pasantias']) {
      const answer = await page.request.get(url);
      expect(answer.status()).toBe(403);
      expect(await answer.text()).not.toContain('@example');
    }
    const answer = await page.request.post('/api/admin/correos/importar', {
      data: { csv: 'correo\nalguien@example.test\n', list_ids: [], legal_basis: 'manual_verified', basis_note: 'x' },
    });
    expect(answer.status()).toBe(403);
  });
});

test.describe('Correos import, users and leads — visitor', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('is sent to sign in, and the routes answer 401', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.goto(screen);
      await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 30_000 });
    }
    expect((await page.request.get('/api/admin/correos/usuarios')).status()).toBe(401);
  });
});
