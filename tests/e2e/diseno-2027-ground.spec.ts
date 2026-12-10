/**
 * «Diseño 2027», release 1 (the ground), in a real browser against the local stack.
 *
 * Scenarios (handoffs SCENARIOS.md): S20 (off), S23 (the switch and event 23), S1 / S2 / S24 (on: the 2027 tab,
 * «Preparar 2027», the stage, the people a cargo, «Confirmar asignación 2027»; the consultor reads it), S20b (off
 * again, what was prepared is kept).
 *
 * The scenario's people map to the seeded fixtures by role: the primary school (on in the test) and the secondary
 * school (always off); `directivo` and `directivoSecondary` are the equipo directivo of each, `docente` a docente of
 * the primary school, `consultorAssigned` the consultor assigned to it, `admin` the FNE admin.
 *
 * DATABASE ACCESS. The Diseño 2027 tables, the switch and the notice ledger grant nothing to the service role (only
 * their own functions and the admin's row rules reach them), so a supabase service client cannot read them. Like
 * assessment-delivery.spec.ts, this spec reads and cleans through a direct connection (SUPABASE_DB_URL), and refuses
 * anything but a local stack.
 *
 * THE 2026 CONTEXT. The seed (scripts/ci/seed-e2e.mjs) gives the primary school no contexto transversal.
 * assessment-delivery.spec.ts adds one (one course, a docente a cargo) and leaves it. So the spec reads what the
 * database holds when it reaches the «on» test: with a 2026 context it proves S1 / S2 in full; without one it proves
 * the "no 2026 context" state instead. The annotation `diseno-2027-branch` says which ran.
 *
 * WHAT IT LEAVES. Every fixture school's switch is off at the end (afterAll, also after a failure); the event 23
 * ledger rows of both fixture schools and their bell notifications are removed (before and after). The 2027 rows
 * (school year, courses, assignments, ground log) cannot be removed while the school exists: their own guard refuses
 * it, the table owner included. Nothing outside Diseño 2027 reads them, so they stay; a second run therefore needs a
 * fresh local stack, and the «on» test says so plainly if it finds a 2027 year already there.
 */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { E2E_SCHOOL, E2E_SCHOOL_SECONDARY, E2E_USERS, ensureStorageState, type FixtureKey } from './helpers/auth';

const PRIMARY = E2E_SCHOOL.id;
const SECONDARY = E2E_SCHOOL_SECONDARY.id;
const FIXTURE_SCHOOLS = [PRIMARY, SECONDARY];
const DESIGN_YEAR = 2027;

const CONTEXT_PATH = '/school/transversal-context';
const STATUS_PATH = '/api/school/diseno-2027/status';
const LEGADOS_PATH = '/diseno/legados';
const LEGADOS_API = '/api/diseno/legados';
const NOT_FOUND_BODY = { error: 'No encontrado' };
const NOT_FOUND_TEXT = 'This page could not be found';

/** Event 23 (lib/diseno/notices/render.ts), word for word. */
const EVENT_23_TYPE = 'diseno_activado';
const EVENT_23_TITLE = 'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';
const EVENT_23_DESCRIPTION = `Diseño 2027 está activo en ${E2E_SCHOOL.name}: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.`;

/** The roles a course accepts (utils/roleUtils.ts TEACHING_ELIGIBLE_ROLES): who the 2027 tab offers. */
const TEACHING_ELIGIBLE = ['docente', 'admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad'];

const DB_URL = process.env.SUPABASE_DB_URL ?? '';

function assertLocalStack(): void {
  const api = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (!DB_URL || !api) throw new Error('SUPABASE_DB_URL and NEXT_PUBLIC_SUPABASE_URL must name the local stack');
  if (![DB_URL, api].every((url) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname))) {
    throw new Error('Synthetic local stack only');
  }
}

async function sql<T = Record<string, unknown>>(query: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    return (await client.query(query, values)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Text compared without any whitespace, so a line break laid out differently does not count as a change. */
const squash = (text: string) => text.replace(/\s+/g, '');

/** Switches off both fixture schools and removes event 23's ledger rows and bells for them. */
async function resetSwitchesAndNotices(): Promise<void> {
  await sql(
    `UPDATE public.diseno_school_switch
        SET enabled = false, disabled_at = now()
      WHERE school_id = ANY($1::int[]) AND enabled`,
    [FIXTURE_SCHOOLS]
  );
  await sql(
    `DELETE FROM public.user_notifications u
      WHERE u.idempotency_key IN (SELECT n.idempotency_key FROM public.diseno_notice n
                                   WHERE n.school_id = ANY($1::int[]) AND n.event_type = $2
                                     AND n.idempotency_key IS NOT NULL)
         OR (u.title = $3 AND u.user_id IN (SELECT ur.user_id FROM public.user_roles ur
                                             WHERE ur.school_id = ANY($1::int[])))`,
    [FIXTURE_SCHOOLS, EVENT_23_TYPE, EVENT_23_TITLE]
  );
  await sql('DELETE FROM public.diseno_notice WHERE school_id = ANY($1::int[]) AND event_type = $2', [
    FIXTURE_SCHOOLS,
    EVENT_23_TYPE,
  ]);
}

async function switchStates(): Promise<Record<number, boolean>> {
  const rows = await sql<{ school_id: number; enabled: boolean }>(
    'SELECT school_id, enabled FROM public.diseno_school_switch WHERE school_id = ANY($1::int[])',
    [FIXTURE_SCHOOLS]
  );
  const states: Record<number, boolean> = { [PRIMARY]: false, [SECONDARY]: false };
  for (const row of rows) states[row.school_id] = row.enabled;
  return states;
}

/** Today's rows of the primary school's contexto transversal, its courses and its docentes a cargo. */
async function todaysRows(): Promise<unknown> {
  const [row] = await sql(
    `SELECT
       (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY to_jsonb(c)::text), '[]'::jsonb)
          FROM public.school_transversal_context c WHERE c.school_id = $1) AS contexts,
       (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY to_jsonb(s)::text), '[]'::jsonb)
          FROM public.school_course_structure s WHERE s.school_id = $1) AS courses,
       (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY to_jsonb(a)::text), '[]'::jsonb)
          FROM public.school_course_docente_assignments a
          JOIN public.school_course_structure s ON s.id = a.course_structure_id
         WHERE s.school_id = $1) AS docentes`,
    [PRIMARY]
  );
  return row;
}

async function userId(key: FixtureKey): Promise<string> {
  const [row] = await sql<{ id: string }>('SELECT id::text AS id FROM auth.users WHERE email = $1', [E2E_USERS[key].email]);
  if (!row) throw new Error(`fixture ${key} is not seeded`);
  return row.id;
}

async function activeDirectivos(schoolId: number): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT DISTINCT user_id::text AS id FROM public.user_roles
      WHERE school_id = $1 AND role_type = 'equipo_directivo' AND is_active IS TRUE ORDER BY 1`,
    [schoolId]
  );
  return rows.map((r) => r.id);
}

async function ledgerFor(schoolId: number) {
  return sql<{ recipient: string; event_no: number; channel: string; bell_status: string }>(
    `SELECT recipient_id::text AS recipient, event_no, channel, bell_status
       FROM public.diseno_notice WHERE school_id = $1 AND event_type = $2 ORDER BY 1`,
    [schoolId, EVENT_23_TYPE]
  );
}

async function bellsFor(users: string[]) {
  return sql<{ id: string; n: number }>(
    `SELECT user_id::text AS id, count(*)::int AS n FROM public.user_notifications
      WHERE title = $1 AND user_id = ANY($2::uuid[]) GROUP BY 1 ORDER BY 1`,
    [EVENT_23_TITLE, users]
  );
}

async function yearRows() {
  return sql<{ id: string; status: string; stage_confirmed: boolean; programme_stage: number }>(
    'SELECT id::text AS id, status, stage_confirmed, programme_stage FROM public.diseno_school_year WHERE school_id = $1 AND year = $2',
    [PRIMARY, DESIGN_YEAR]
  );
}

async function activeAssignments(schoolYearId: string) {
  return sql<{ course: string; person: string }>(
    `SELECT course_year_id::text AS course, person_id::text AS person FROM public.diseno_assignment
      WHERE school_year_id = $1 AND is_active AND course_year_id IS NOT NULL ORDER BY 1`,
    [schoolYearId]
  );
}

/**
 * Opens the Contexto Transversal page and waits for the page's one status question and for today's banner.
 * Returns the status the page got (200 on, 404 off or not the caller's).
 */
async function openContexto(page: Page, query = ''): Promise<number> {
  const status = page.waitForResponse(
    (r) => r.url().includes(STATUS_PATH) && r.request().method() === 'GET',
    { timeout: 60_000 }
  );
  await page.goto(`${CONTEXT_PATH}${query}`);
  const answer = await status;
  await expect(page.getByText(/^(Contexto Estructural|Cuestionario pendiente)$/).first()).toBeVisible({ timeout: 60_000 });
  return answer.status();
}

async function expectNotFound(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), `${path} must be not found`).toBe(404);
  await expect(page.getByText(NOT_FOUND_TEXT)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Legados', exact: true })).toHaveCount(0);
}

/**
 * The «Gestor de Cambio» group opens by itself on the Contexto Transversal page (its child is the current page), so
 * its sibling entry being visible means the group's children are drawn; then «Legados» is there or not.
 */
async function expectLegadosEntry(page: Page, shown: boolean): Promise<void> {
  const sidebar = page.getByTestId('global-sidebar');
  await expect(sidebar.locator(`a[href="${CONTEXT_PATH}"]`)).toBeVisible({ timeout: 60_000 });
  const entry = sidebar.locator(`a[href="${LEGADOS_PATH}"]`);
  if (shown) {
    await expect(entry).toBeVisible({ timeout: 60_000 });
    await expect(entry).toContainText('Legados');
  } else {
    await expect(entry).toHaveCount(0);
  }
  // S24: nothing leads to a «Diseño 2027» entry in release 1.
  await expect(sidebar.getByText('Diseño 2027', { exact: true })).toHaveCount(0);
}

const yearTabs = (page: Page) => page.getByRole('tablist', { name: 'Año del contexto transversal' });
const panel2027 = (page: Page) => page.getByRole('tabpanel', { name: '2027', exact: true });

function legadosRow(page: Page, schoolId: number): Locator {
  return page.locator(`[data-testid="legados-fila"][data-school-id="${schoolId}"]`);
}

test.describe('Diseño 2027, release 1: the switch, the 2027 tab and «Legados»', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  const sessions = new Map<FixtureKey, { context: BrowserContext; page: Page }>();
  async function as(browser: Browser, key: FixtureKey): Promise<Page> {
    const known = sessions.get(key);
    if (known) return known.page;
    const storageState = await ensureStorageState(browser, key);
    const context = await browser.newContext({ storageState });
    const page = await context.newPage();
    sessions.set(key, { context, page });
    return page;
  }

  let ids: Record<'admin' | 'directivo' | 'docente', string>;
  let before2026: unknown;
  let offText = '';
  let assignmentsAfterConfirm = 0;

  test.beforeAll(async () => {
    assertLocalStack();
    await resetSwitchesAndNotices();
    ids = { admin: await userId('admin'), directivo: await userId('directivo'), docente: await userId('docente') };
    before2026 = await todaysRows();
  });

  test.afterAll(async () => {
    try {
      if (DB_URL) await resetSwitchesAndNotices();
    } finally {
      for (const { context } of sessions.values()) await context.close().catch(() => undefined);
      sessions.clear();
    }
  });

  test('S20 off: no tabs, the status route and «Legados» are not found, no menu entry', async ({ browser }) => {
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });

    const directivo = await as(browser, 'directivo');
    expect(await openContexto(directivo)).toBe(404);
    await expect(yearTabs(directivo)).toHaveCount(0);
    await expect(directivo.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expect(directivo.getByRole('button', { name: 'Preparar 2027' })).toHaveCount(0);
    await expectLegadosEntry(directivo, false);

    const status = await directivo.request.get(`${STATUS_PATH}?school_id=${PRIMARY}`);
    expect(status.status()).toBe(404);
    expect(await status.json()).toEqual(NOT_FOUND_BODY);

    // Today's page as it is with the switch off: kept to compare the 2026 tab with it later (S1).
    await directivo.waitForLoadState('networkidle');
    offText = squash(await directivo.getByRole('main').innerText());
    expect(offText.length).toBeGreaterThan(0);

    for (const key of ['directivo', 'docente', 'consultorAssigned'] as const) {
      const page = await as(browser, key);
      await expectNotFound(page, LEGADOS_PATH);
      const list = await page.request.get(LEGADOS_API);
      expect(list.status(), `${key}: GET ${LEGADOS_API}`).toBe(404);
      expect(await list.json()).toEqual(NOT_FOUND_BODY);
    }
  });

  test('S23 the admin switches the primary school on: event 23 to its equipo directivo only, one bell each', async ({
    browser,
    request,
  }) => {
    const admin = await as(browser, 'admin');
    await admin.goto(LEGADOS_PATH);
    await expect(admin.getByRole('heading', { name: 'Legados', exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(admin.getByText('Los colegios y el estado de Diseño 2027 en cada uno.')).toBeVisible();
    await expect(admin.getByRole('columnheader', { name: 'Diseño 2027', exact: true })).toBeVisible({ timeout: 60_000 });

    const row = legadosRow(admin, PRIMARY);
    await expect(row).toContainText(E2E_SCHOOL.name);
    await expect(row.getByText('Inactivo', { exact: true })).toBeVisible();
    await expect(legadosRow(admin, SECONDARY)).toContainText(E2E_SCHOOL_SECONDARY.name);
    await expect(legadosRow(admin, SECONDARY).getByText('Inactivo', { exact: true })).toBeVisible();

    const toggle = admin.getByRole('switch', { name: `Diseño 2027 en ${E2E_SCHOOL.name}`, exact: true });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    const dialog = admin.getByRole('dialog', { name: `¿Activar Diseño 2027 en ${E2E_SCHOOL.name}?`, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      'El equipo directivo del colegio recibirá un aviso y un correo para preparar el Contexto Transversal 2027.'
    );
    const put = admin.waitForResponse(
      (r) => r.url().endsWith(`${LEGADOS_API}/${PRIMARY}`) && r.request().method() === 'PUT',
      { timeout: 90_000 }
    );
    await dialog.getByRole('button', { name: 'Activar', exact: true }).click();
    const answer = await put;
    expect(answer.status()).toBe(200);
    expect(await answer.json()).toEqual({ enabled: true, changed: true });
    await expect(dialog).toHaveCount(0);
    await expect(row.getByText('Activo', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(toggle).toBeChecked();
    expect(await switchStates()).toEqual({ [PRIMARY]: true, [SECONDARY]: false });

    // The ledger: event 23 for every active equipo directivo of the school, and for nobody else.
    const directivos = await activeDirectivos(PRIMARY);
    expect(directivos).toContain(ids.directivo);
    const ledger = await ledgerFor(PRIMARY);
    expect(ledger.map((r) => r.recipient)).toEqual(directivos);
    for (const r of ledger) expect(r).toMatchObject({ event_no: 23, channel: 'notice_email' });
    expect(ledger.map((r) => r.recipient)).not.toContain(ids.admin);
    expect(ledger.map((r) => r.recipient)).not.toContain(ids.docente);
    expect(await ledgerFor(SECONDARY)).toEqual([]);

    // The PUT ran the delivery before answering: one bell each, with the exact words.
    expect(ledger.every((r) => r.bell_status === 'created')).toBe(true);
    expect(await bellsFor(directivos)).toEqual(directivos.map((id) => ({ id, n: 1 })));
    expect(await bellsFor([ids.admin, ids.docente])).toEqual([]);
    const [bell] = await sql<{ description: string; related_url: string }>(
      'SELECT description, related_url FROM public.user_notifications WHERE user_id = $1 AND title = $2',
      [ids.directivo, EVENT_23_TITLE]
    );
    expect(bell).toEqual({ description: EVENT_23_DESCRIPTION, related_url: CONTEXT_PATH });

    // A second delivery run (the hourly job, called with its secret) adds nothing.
    expect((await request.get('/api/cron/diseno-daily')).status()).toBe(401);
    const cron = await request.get('/api/cron/diseno-daily', {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(cron.status()).toBe(200);
    expect(await bellsFor(directivos)).toEqual(directivos.map((id) => ({ id, n: 1 })));
    expect((await ledgerFor(PRIMARY)).map((r) => r.recipient)).toEqual(directivos);

    // The directivo's own session cannot flip a switch, on either school.
    const directivo = await as(browser, 'directivo');
    const off = await directivo.request.put(`${LEGADOS_API}/${PRIMARY}`, { data: { enabled: false } });
    expect(off.status()).toBe(404);
    expect(await off.json()).toEqual(NOT_FOUND_BODY);
    const on = await directivo.request.put(`${LEGADOS_API}/${SECONDARY}`, { data: { enabled: true } });
    expect(on.status()).toBe(404);
    expect(await on.json()).toEqual(NOT_FOUND_BODY);
    expect(await switchStates()).toEqual({ [PRIMARY]: true, [SECONDARY]: false });
    expect(await ledgerFor(SECONDARY)).toEqual([]);
  });

  test('S1 S2 S24 on: the directivo prepares and confirms 2027; the consultor reads it; the other school sees nothing', async ({
    browser,
  }) => {
    const [context] = await sql<{ implementation_year_2026: number | null }>(
      `SELECT implementation_year_2026 FROM public.school_transversal_context
        WHERE school_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [PRIMARY]
    );
    const hasContext = context !== undefined;
    test.info().annotations.push({
      type: 'diseno-2027-branch',
      description: hasContext ? 'primary school has a 2026 context: full S1/S2' : 'no 2026 context: S1/S2 not reachable',
    });
    expect(
      await yearRows(),
      'the primary school already has a 2027 year from an earlier run: its rows cannot be removed, use a fresh local stack'
    ).toEqual([]);

    const directivo = await as(browser, 'directivo');
    expect(await openContexto(directivo)).toBe(200);
    await expect(yearTabs(directivo)).toBeVisible();
    const tab2026 = directivo.getByRole('tab', { name: '2026', exact: true });
    const tab2027 = directivo.getByRole('tab', { name: '2027 · en preparación', exact: true });
    await expect(tab2026).toHaveAttribute('aria-selected', 'true');
    await expect(tab2027).toHaveAttribute('aria-selected', 'false');
    // The 2026 tab is today's page: its text is the page's text with the switch off (S20 kept it).
    const part2026 = directivo.getByTestId('contexto-2026');
    await expect
      .poll(async () => offText.includes(squash(await part2026.innerText())), { timeout: 30_000 })
      .toBe(true);
    await expectLegadosEntry(directivo, false);

    await tab2027.click();
    await expect(tab2027).toHaveAttribute('aria-selected', 'true');
    await expect(part2026).toBeHidden();
    const panel = panel2027(directivo);
    await expect(panel).toBeVisible();

    if (!hasContext) {
      await expect(panel.getByText('Todavía no se puede preparar 2027', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(
        panel.getByText(
          'Este colegio aún no tiene su contexto transversal 2026. Cuando el equipo directivo lo complete, se podrá preparar 2027 a partir de él.'
        )
      ).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Preparar 2027' })).toHaveCount(0);
      const prepare = await directivo.request.post('/api/school/diseno-2027/prepare', { data: { school_id: PRIMARY } });
      expect(prepare.status()).toBe(400);
      expect((await prepare.json()).code).toBe('no_context');
      expect(await yearRows()).toEqual([]);
    } else {
      // S1: nothing is copied or assigned until «Preparar 2027».
      await expect(panel.getByText('2027 aún no está en preparación', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(
        panel.getByText(
          'Al preparar 2027 se copian los cursos de 2026 y se propone la etapa del programa un año más arriba. Después elige quién queda a cargo de cada curso. Nada cambia en 2026 ni en sus registros.'
        )
      ).toBeVisible();
      expect(await yearRows()).toEqual([]);
      await panel.getByRole('button', { name: 'Preparar 2027', exact: true }).click();
      await expect(
        panel.getByText('Estás preparando 2027 a partir de 2026. Nada cambia en 2026 ni en sus registros.')
      ).toBeVisible({ timeout: 30_000 });

      const [year] = await yearRows();
      expect(year).toMatchObject({ status: 'preparing', stage_confirmed: false });
      if (context.implementation_year_2026 !== null) {
        expect(year.programme_stage).toBe(Math.min(context.implementation_year_2026 + 1, 5));
        await expect(
          panel.getByText(`En 2026 el colegio está en el año ${context.implementation_year_2026} del programa.`)
        ).toBeVisible();
      }
      expect(await activeAssignments(year.id)).toEqual([]);
      await expect(panel.getByText(`Para 2027 se propone el año ${year.programme_stage}; falta confirmarlo.`)).toBeVisible();
      await expect(panel.getByText('Etapa sin confirmar', { exact: true })).toBeVisible();
      const confirmButton = panel.getByRole('button', { name: 'Confirmar asignación 2027', exact: true });
      await expect(confirmButton).toBeDisabled();
      await expect(panel.getByText('Para confirmar, primero confirme la etapa del programa.')).toBeVisible();

      // The 2026 courses, each with its 2026 person offered as «Sigue a cargo» when that person may still be chosen.
      const courses = await sql<{ id: string; person2026: string | null }>(
        `SELECT cy.id::text AS id,
                (SELECT CASE WHEN count(*) = 1 THEN min(a.docente_id::text) END
                   FROM public.school_course_docente_assignments a
                  WHERE a.course_structure_id = cy.legacy_course_id AND a.is_active) AS person2026
           FROM public.diseno_course_year cy WHERE cy.school_year_id = $1 ORDER BY 1`,
        [year.id]
      );
      const [{ n: courses2026 }] = await sql<{ n: number }>(
        'SELECT count(*)::int AS n FROM public.school_course_structure WHERE school_id = $1',
        [PRIMARY]
      );
      expect(courses.length).toBe(courses2026);
      expect(courses.length, 'the 2026 context of the primary school has no course to assign').toBeGreaterThan(0);
      const eligible = new Set(
        (
          await sql<{ id: string }>(
            `SELECT DISTINCT user_id::text AS id FROM public.user_roles
              WHERE school_id = $1 AND is_active IS TRUE AND role_type::text = ANY($2::text[])`,
            [PRIMARY, TEACHING_ELIGIBLE]
          )
        ).map((r) => r.id)
      );
      await expect(panel.locator('[data-testid^="d27-curso-"]')).toHaveCount(courses.length);
      for (const course of courses) {
        const row = panel.getByTestId(`d27-curso-${course.id}`);
        const select = row.getByRole('combobox');
        if (course.person2026 && eligible.has(course.person2026)) {
          await expect(row.getByText('Sigue a cargo', { exact: true })).toBeVisible();
          await expect(select).toHaveValue(course.person2026);
        } else {
          await expect(row.getByText('Falta elegir', { exact: true })).toBeVisible();
          await expect(select).toHaveValue('');
        }
      }

      // The stage is confirmed by hand.
      await panel.getByRole('button', { name: 'Confirmar etapa', exact: true }).click();
      await expect(panel.getByText('Etapa confirmada', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(panel.getByText(`Para 2027 quedó confirmado el año ${year.programme_stage}.`)).toBeVisible();
      await expect(confirmButton).toBeEnabled();
      expect((await yearRows())[0]).toMatchObject({ stage_confirmed: true, status: 'preparing' });

      // A person for every course: the offered one kept, the first candidate where none is offered.
      const chosen = new Map<string, string>();
      for (const course of courses) {
        const select = panel.getByTestId(`d27-curso-${course.id}`).getByRole('combobox');
        if ((await select.inputValue()) === '') {
          const options = await select
            .locator('option:not([disabled])')
            .evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value));
          expect(options.length, 'no candidate to put a cargo of a 2027 course').toBeGreaterThan(0);
          await select.selectOption(options[0]);
        }
        chosen.set(course.id, await select.inputValue());
      }
      await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(panel.getByText('Cambios guardados.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(panel.getByText(`${courses.length} de ${courses.length} cursos con persona a cargo`)).toBeVisible();
      expect(await activeAssignments(year.id)).toEqual(
        [...chosen.entries()].map(([course, person]) => ({ course, person })).sort((a, b) => a.course.localeCompare(b.course))
      );

      // Reload: the choices are kept.
      expect(await openContexto(directivo)).toBe(200);
      await expect(tab2026).toHaveAttribute('aria-selected', 'true');
      await tab2027.click();
      await expect(panel.getByText('Etapa confirmada', { exact: true })).toBeVisible({ timeout: 30_000 });
      for (const [courseId, person] of chosen) {
        await expect(panel.getByTestId(`d27-curso-${courseId}`).getByRole('combobox')).toHaveValue(person);
      }

      // «Confirmar asignación 2027», through its dialog.
      await confirmButton.click();
      const dialog = directivo.getByRole('dialog', { name: 'Confirmar asignación 2027', exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(
        'Se guardarán las personas elegidas y la asignación 2027 quedará confirmada. Nada cambia en 2026 ni en sus registros. Después podrá seguir cambiando a las personas a cargo.'
      );
      await dialog.getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
      await expect(panel.getByText('Asignación 2027 confirmada.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(directivo.getByRole('tab', { name: '2027', exact: true })).toBeVisible();
      await expect(panel.getByText(/^La asignación 2027 quedó confirmada el /)).toBeVisible();
      expect((await yearRows())[0]).toMatchObject({ status: 'confirmed', stage_confirmed: true });
      const confirmed = await activeAssignments(year.id);
      expect(confirmed).toHaveLength(courses.length);
      expect(confirmed.map((a) => a.person)).toEqual(confirmed.map((a) => chosen.get(a.course)));
      assignmentsAfterConfirm = confirmed.length;
    }

    // S2: today's contexto transversal, courses and docentes a cargo are exactly as they were.
    expect(await todaysRows()).toEqual(before2026);
    await expect(directivo.getByTestId('global-sidebar').getByText('Diseño 2027', { exact: true })).toHaveCount(0);

    // The assigned consultor: the tabs, read-only; «Legados» in the menu, with only that school and no switch.
    const consultor = await as(browser, 'consultorAssigned');
    expect(await openContexto(consultor, `?school_id=${PRIMARY}`)).toBe(200);
    await expect(yearTabs(consultor)).toBeVisible();
    const consultorTab = consultor.getByRole('tab', { name: hasContext ? '2027' : '2027 · en preparación', exact: true });
    await expect(consultorTab).toBeVisible({ timeout: 30_000 });
    await consultorTab.click();
    const readerPanel = panel2027(consultor);
    if (hasContext) {
      await expect(readerPanel.getByText(/^La asignación 2027 quedó confirmada el /)).toBeVisible({ timeout: 30_000 });
      await expect(readerPanel.locator('[data-testid^="d27-curso-"]')).toHaveCount(assignmentsAfterConfirm);
    } else {
      await expect(readerPanel.getByText('Todavía no se puede preparar 2027', { exact: true })).toBeVisible({ timeout: 30_000 });
    }
    await expect(readerPanel.getByRole('combobox')).toHaveCount(0);
    await expect(readerPanel.getByRole('button')).toHaveCount(0);
    await expectLegadosEntry(consultor, true);

    await consultor.goto(LEGADOS_PATH);
    await expect(consultor.getByRole('heading', { name: 'Legados', exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(consultor.getByTestId('legados-fila')).toHaveCount(1, { timeout: 30_000 });
    await expect(legadosRow(consultor, PRIMARY)).toContainText(E2E_SCHOOL.name);
    await expect(legadosRow(consultor, PRIMARY).getByText('Activo', { exact: true })).toBeVisible();
    await expect(consultor.getByRole('switch')).toHaveCount(0);
    await expect(consultor.getByRole('columnheader', { name: 'Diseño 2027', exact: true })).toHaveCount(0);

    // The equipo directivo of the secondary school (still off): no tabs.
    const other = await as(browser, 'directivoSecondary');
    expect(await openContexto(other)).toBe(404);
    await expect(yearTabs(other)).toHaveCount(0);
    await expect(other.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
  });

  test('S20b the admin switches the school off again: no tabs, what was prepared is kept', async ({ browser }) => {
    const yearBefore = await yearRows();
    const ledgerBefore = await ledgerFor(PRIMARY);

    const admin = await as(browser, 'admin');
    await admin.goto(LEGADOS_PATH);
    const row = legadosRow(admin, PRIMARY);
    await expect(row.getByText('Activo', { exact: true })).toBeVisible({ timeout: 60_000 });
    const toggle = admin.getByRole('switch', { name: `Diseño 2027 en ${E2E_SCHOOL.name}`, exact: true });
    await expect(toggle).toBeChecked();
    await toggle.click();
    const dialog = admin.getByRole('dialog', { name: `¿Desactivar Diseño 2027 en ${E2E_SCHOOL.name}?`, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('El colegio deja de ver Diseño 2027. Lo que ya se preparó se conserva y no se avisa a nadie.');
    const put = admin.waitForResponse(
      (r) => r.url().endsWith(`${LEGADOS_API}/${PRIMARY}`) && r.request().method() === 'PUT',
      { timeout: 90_000 }
    );
    await dialog.getByRole('button', { name: 'Desactivar', exact: true }).click();
    const answer = await put;
    expect(answer.status()).toBe(200);
    expect(await answer.json()).toEqual({ enabled: false, changed: true });
    await expect(row.getByText('Inactivo', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(toggle).not.toBeChecked();
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });

    // All of S20 holds for the primary school again.
    const directivo = await as(browser, 'directivo');
    expect(await openContexto(directivo)).toBe(404);
    await expect(yearTabs(directivo)).toHaveCount(0);
    await expect(directivo.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expectLegadosEntry(directivo, false);
    const status = await directivo.request.get(`${STATUS_PATH}?school_id=${PRIMARY}`);
    expect(status.status()).toBe(404);
    for (const key of ['directivo', 'docente', 'consultorAssigned'] as const) {
      await expectNotFound(await as(browser, key), LEGADOS_PATH);
    }

    // Nothing was told, and what was prepared is still there.
    expect(await ledgerFor(PRIMARY)).toEqual(ledgerBefore);
    expect(await yearRows()).toEqual(yearBefore);
    if (yearBefore.length === 1) {
      expect(await activeAssignments(yearBefore[0].id)).toHaveLength(assignmentsAfterConfirm);
    }
    expect(await todaysRows()).toEqual(before2026);
  });
});
