/**
 * «Diseño 2027», release 1 (the ground), in a real browser against the local stack.
 *
 * Scenarios (handoffs SCENARIOS.md): S20 (off), S23 (the switch and event 23), S1 / S2 / S24 (on: the 2027 tab,
 * «Preparar 2027», the stage, the people a cargo, «Confirmar asignación 2027»; the consultor reads it), S20b (off
 * again, what was prepared is kept).
 *
 * The scenario's people map to the seeded fixtures by role: the primary school (on in the test) and the secondary
 * school (always off); `directivo` and `directivoSecondary` are the equipo directivo of each, `docente` a docente of
 * the primary school, `consultorAssigned` the consultor, `admin` the FNE admin. The consultor fixture has an active
 * consultor role and no consultant_assignments row (other specs rely on that): S24 first checks what such a person
 * sees, then inserts one marked assignment to the primary school and checks the assigned consultor.
 *
 * WAITING. Nothing waits for the network to go quiet (the signed-in frame never does) and nothing waits a fixed
 * time. Every page load and every click that asks the server waits for the answers the page really asks for
 * (`waitForResponse` on their paths), and then for what the page draws from them; every assertion keeps the
 * default expect timeout, so a wrong locator fails in seconds with its name. Each test has 90 seconds.
 *
 * DATABASE ACCESS. The Diseño 2027 tables, the switch and the notice ledger grant nothing to the service role (only
 * their own functions and the admin's row rules reach them), so a supabase service client cannot read them. Like
 * assessment-delivery.spec.ts, this spec reads, arranges and cleans through a direct connection (SUPABASE_DB_URL).
 * `sql()`, the one function that opens a connection, refuses anything but a local stack before it makes the client.
 *
 * THE 2026 CONTEXT. The seed (scripts/ci/seed-e2e.mjs) gives the primary school no contexto transversal. When the
 * primary school has none, `beforeAll` arranges it with the same rows, ids and values that
 * assessment-delivery.spec.ts writes (one context, one course, the docente a cargo), so the two specs agree in
 * either order; when it has one, it is left as it is. S1 / S2 therefore always run in full.
 *
 * REPEATED RUNS. The 2027 rows (school year, courses, assignments, ground log) cannot be removed while the school
 * exists: their own guard refuses it, the table owner included. Nothing outside Diseño 2027 reads them, so they
 * stay, and the walk test reads the state first and continues from it: no 2027 year (a fresh stack) runs the whole
 * walk from «Preparar 2027»; a year still in preparation continues from where it stopped; a confirmed year is
 * checked as confirmed. The annotation `diseno-2027-branch` says which ran.
 *
 * WHAT IT LEAVES. Every fixture school's switch is off at the end (afterAll, also after a failure); the event 23
 * ledger rows of both fixture schools and their bell notifications are removed before and after; S24's marked
 * consultant_assignments row is removed in beforeAll (a failed run's leftover) and in afterAll, always.
 *
 * BODIES. Of an answer caught from the page, the spec reads the body only where the page reads it on that status
 * too: the browser never finishes an answer whose body nobody reads, so waiting on it would never end.
 */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type Response } from '@playwright/test';
import pg from 'pg';
import { E2E_SCHOOL, E2E_SCHOOL_SECONDARY, E2E_USERS, ensureStorageState, type FixtureKey } from './helpers/auth';

const PRIMARY = E2E_SCHOOL.id;
const SECONDARY = E2E_SCHOOL_SECONDARY.id;
const FIXTURE_SCHOOLS = [PRIMARY, SECONDARY];
const DESIGN_YEAR = 2027;
const TEST_TIMEOUT = 90_000;

const CONTEXT_PATH = '/school/transversal-context';
const CONTEXT_API = '/api/school/transversal-context';
const QUESTIONS_API = '/api/school/transversal-context/questions';
const CUSTOM_API = '/api/school/transversal-context/custom-responses';
const VIA_API = '/api/school/transversal-context/via-responsibles';
const COMPLETION_API = '/api/school/completion-status';
const D27_API = '/api/school/diseno-2027';
const STATUS_PATH = `${D27_API}/status`;
const LEGADOS_PATH = '/diseno/legados';
const LEGADOS_API = '/api/diseno/legados';
const NOT_FOUND_BODY = { error: 'No encontrado' };
const NOT_FOUND_TEXT = 'This page could not be found';

/** Event 23 (lib/diseno/notices/render.ts), word for word. */
const EVENT_23_TYPE = 'diseno_activado';
const EVENT_23_TITLE = 'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';
const EVENT_23_DESCRIPTION = `Diseño 2027 está activo en ${E2E_SCHOOL.name}: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.`;

/** The 2027 tab's name (Contexto2027Pestanas). */
const TAB_PREPARING = '2027 · en preparación';
const TAB_CONFIRMED = '2027';

/** The fixed synthetic rows assessment-delivery.spec.ts writes for the primary school's 2026 context. */
const deliveryId = (n: number) => `de110000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ── The local stack and the database ───────────────────────────────────────────────────────────────────────────

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/**
 * The local stack's database, as explicit connection fields. SUPABASE_DB_URL must be
 * `postgres(ql)://user:password@<localhost | 127.0.0.1>[:port]/database` with no query string and no fragment at
 * all (every query parameter is refused, since some can change the target or the transport), and
 * NEXT_PUBLIC_SUPABASE_URL must name localhost or 127.0.0.1. The client is built from these fields only, so the
 * target checked here is the target used.
 */
function assertLocalStack(): { host: string; port: number; user: string; password: string; database: string; ssl: false } {
  const db = process.env.SUPABASE_DB_URL ?? '';
  const api = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (!db || !api) throw new Error('SUPABASE_DB_URL and NEXT_PUBLIC_SUPABASE_URL must name the local stack');
  if (!LOCAL_HOSTS.includes(new URL(api).hostname)) throw new Error('Synthetic local stack only');
  const url = new URL(db);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error('Synthetic local stack only: SUPABASE_DB_URL must be postgres(ql)://… on localhost or 127.0.0.1');
  }
  if (db.includes('?') || url.search !== '' || url.hash !== '') {
    throw new Error('Synthetic local stack only: SUPABASE_DB_URL may carry no query parameter or fragment at all');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  const user = decodeURIComponent(url.username);
  if (!user || !database || database.includes('/')) {
    throw new Error('Synthetic local stack only: SUPABASE_DB_URL must name a user and one database');
  }
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    user,
    password: decodeURIComponent(url.password),
    database,
    ssl: false,
  };
}

/** The only way this spec reaches the database: the local-stack check comes first, before any client exists. */
async function sql<T = Record<string, unknown>>(query: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client(assertLocalStack());
  await client.connect();
  try {
    return (await client.query(query, values)).rows as T[];
  } finally {
    await client.end();
  }
}

/** The primary school's 2026 context: left as it is, or arranged exactly as assessment-delivery.spec.ts does. */
async function ensure2026Context(): Promise<'kept' | 'arranged'> {
  const [{ n }] = await sql<{ n: number }>(
    'SELECT count(*)::int AS n FROM public.school_transversal_context WHERE school_id = $1',
    [PRIMARY]
  );
  if (n > 0) return 'kept';
  const teacher = await userId('docente');
  await sql(
    `INSERT INTO school_transversal_context
       (id,school_id,total_students,grade_levels,courses_per_level,implementation_year_2026,period_system)
     VALUES($1,$2,100,ARRAY['1_basico'],'{"1_basico":1}',2,'semestral') ON CONFLICT(id) DO NOTHING`,
    [deliveryId(1), PRIMARY]
  );
  await sql(
    "INSERT INTO ab_grades(id,name,sort_order,is_always_gt) VALUES(991171,'Nivel sintético de entrega',991171,true) ON CONFLICT(id) DO NOTHING"
  );
  await sql(
    `INSERT INTO school_course_structure(id,school_id,context_id,grade_level,course_name,grade_id)
     VALUES($1,$2,$3,'1_basico','Curso sintético de entrega',991171) ON CONFLICT(id) DO NOTHING`,
    [deliveryId(2), PRIMARY, deliveryId(1)]
  );
  await sql(
    `INSERT INTO school_course_docente_assignments(course_structure_id,docente_id,is_active)
     SELECT $1::uuid,$2::uuid,true
      WHERE NOT EXISTS (SELECT 1 FROM school_course_docente_assignments
                         WHERE course_structure_id = $1::uuid AND is_active)`,
    [deliveryId(2), teacher]
  );
  return 'arranged';
}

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

/**
 * The consultor's assignment to the primary school (S24). The fixture `consultorAssigned` holds an active consultor
 * role and, on purpose, no consultant_assignments row (other specs rely on that), so this spec inserts ONE row for
 * S24 and removes it again. The row carries this mark in `assignment_data`; only rows with the mark are removed.
 * The table has no trigger; its notice is sent only by the admin route for an individual assignment, so a direct
 * insert sends nothing. `notification_sent` is set true all the same, so nothing may ever take it as unsent.
 */
const ASSIGNMENT_MARK = { e2e: 'diseno-2027-ground' };

async function removeMarkedAssignments(): Promise<void> {
  await sql('DELETE FROM public.consultant_assignments WHERE assignment_data @> $1::jsonb', [
    JSON.stringify(ASSIGNMENT_MARK),
  ]);
}

/** The consultor's active consultant_assignments rows for the primary school, marked or not. */
async function activeAssignmentsOf(consultantId: string): Promise<{ id: string; marked: boolean }[]> {
  return sql<{ id: string; marked: boolean }>(
    `SELECT id::text AS id, (assignment_data @> $3::jsonb) AS marked FROM public.consultant_assignments
      WHERE consultant_id = $1 AND school_id = $2 AND is_active IS TRUE`,
    [consultantId, PRIMARY, JSON.stringify(ASSIGNMENT_MARK)]
  );
}

/**
 * Inserts the one marked row: school scope (no student, generation or community), active, started a minute ago,
 * no end, the fixture admin as the one who assigned it.
 */
async function insertMarkedAssignment(consultantId: string, assignedBy: string): Promise<void> {
  await sql(
    `INSERT INTO public.consultant_assignments
       (consultant_id, school_id, assigned_by, is_active, starts_at, ends_at, assignment_type, assignment_data,
        notification_sent)
     VALUES ($1::uuid, $2, $3::uuid, true, now() - interval '1 minute', NULL, 'monitoring', $4::jsonb, true)`,
    [consultantId, PRIMARY, assignedBy, JSON.stringify(ASSIGNMENT_MARK)]
  );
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

interface YearRow {
  id: string;
  status: 'preparing' | 'confirmed';
  stage_confirmed: boolean;
  programme_stage: number;
  confirmed_at: Date | null;
}

async function yearRows(): Promise<YearRow[]> {
  return sql<YearRow>(
    `SELECT id::text AS id, status, stage_confirmed, programme_stage, confirmed_at
       FROM public.diseno_school_year WHERE school_id = $1 AND year = $2`,
    [PRIMARY, DESIGN_YEAR]
  );
}

async function activeAssignments(schoolYearId: string): Promise<{ course: string; person: string | null }[]> {
  const rows = await sql<{ course: string; person: string | null }>(
    `SELECT course_year_id::text AS course, person_id::text AS person FROM public.diseno_assignment
      WHERE school_year_id = $1 AND is_active AND course_year_id IS NOT NULL`,
    [schoolYearId]
  );
  return rows.sort((a, b) => (a.course < b.course ? -1 : a.course > b.course ? 1 : 0));
}

/** The 2027 courses of a year, each with the one active docente of its 2026 course (null when not exactly one). */
async function courseYears(schoolYearId: string): Promise<{ id: string; person2026: string | null }[]> {
  return sql<{ id: string; person2026: string | null }>(
    `SELECT cy.id::text AS id,
            (SELECT CASE WHEN count(*) = 1 THEN min(a.docente_id::text) END
               FROM public.school_course_docente_assignments a
              WHERE a.course_structure_id = cy.legacy_course_id AND a.is_active) AS person2026
       FROM public.diseno_course_year cy WHERE cy.school_year_id = $1`,
    [schoolYearId]
  );
}

// ── What the 2027 tab reads (lib/diseno/ground/shapes.ts, the fields this spec uses) ─────────────────────────────

interface PersonRef {
  id: string;
  name: string;
}
interface Assigned {
  id: string;
  personId: string | null;
  personName: string;
}
interface CourseRow {
  id: string;
  disposition: 'continues' | 'opens' | 'closes';
  person2026: PersonRef | null;
  assignment: Assigned | null;
}
interface ViaRow {
  area: string;
  person2026: PersonRef | null;
  assignment: Assigned | null;
}
interface YearAnswer {
  has2026Context: boolean;
  canWrite: boolean;
  year: {
    id: string;
    status: 'preparing' | 'confirmed';
    programmeStage: number;
    stageConfirmed: boolean;
    stage2026: number | null;
    confirmedAt: string | null;
  } | null;
  courses: CourseRow[];
  vias: ViaRow[];
}
interface CandidatesAnswer {
  courses: PersonRef[];
  vias: PersonRef[];
}
interface Loaded {
  year: YearAnswer;
  candidates: CandidatesAnswer | null;
}

/** The person the tab shows in a row's select (Contexto2027 `effective`, before any unsaved choice). */
function shownChoice(row: CourseRow | ViaRow, pool: PersonRef[]): string {
  if (row.assignment?.personId) return row.assignment.personId;
  if (!row.assignment && row.person2026 && pool.some((p) => p.id === row.person2026!.id)) return row.person2026.id;
  return '';
}

// ── Waiting for what the page asks and draws ───────────────────────────────────────────────────────────────────

/** The next answer to `method path` in this page (the path without its query). Registered before the action. */
function answer(page: Page, path: string, method = 'GET'): Promise<Response> {
  const waiting = page.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path);
  waiting.catch(() => undefined);
  return waiting;
}

/**
 * One load of the 2027 tab: GET year, and for a writer with a year GET candidates (Contexto2027 `load`). Their
 * bodies are read here because the page reads them too, on every status (Contexto2027 `call`); an answer whose
 * body the page never reads is never finished in the browser, and reading it here would wait for ever.
 */
function nextLoad(page: Page, withCandidates: boolean): Promise<Loaded> {
  const year = answer(page, `${D27_API}/year`);
  const candidates = withCandidates ? answer(page, `${D27_API}/candidates`) : null;
  const loaded = (async () => {
    const y = await year;
    expect(y.status(), `GET ${D27_API}/year`).toBe(200);
    const yearBody = (await y.json()) as YearAnswer;
    let candidatesBody: CandidatesAnswer | null = null;
    if (candidates) {
      const c = await candidates;
      expect(c.status(), `GET ${D27_API}/candidates`).toBe(200);
      candidatesBody = (await c.json()) as CandidatesAnswer;
    }
    return { year: yearBody, candidates: candidatesBody };
  })();
  loaded.catch(() => undefined);
  return loaded;
}

/** Today's status banner, drawn once the page has its context answer (both of its words). */
const banner = (page: Page) => page.getByText(/^(Contexto Estructural|Cuestionario pendiente)$/).first();

/**
 * Today's 2026 content: the outermost element that holds the banner and not the page's title. With the switch off
 * it is the plain box under the title; on, the same box carries `contexto-2026` and the tabpanel wiring.
 */
function content2026(page: Page): Locator {
  return page
    .locator('div')
    .filter({ has: page.getByText(/^(Contexto Estructural|Cuestionario pendiente)$/) })
    .filter({ hasNot: page.locator('h1', { hasText: 'Contexto Transversal' }) })
    .first();
}

const normalise = (text: string) => text.replace(/\s+/g, ' ').trim();

interface OpenOptions {
  query?: string;
  /** Also wait for everything today's 2026 content of a writer draws (questions, answers, badges, vías). */
  full?: boolean;
  /** The switch is on for the school: wait for the 2027 tab's load, as a writer or as a reader. */
  on?: 'writer' | 'reader';
  /** A writer's 2027 tab asks for candidates only when a 2027 year exists. */
  yearExists?: boolean;
}

/**
 * Opens the Contexto Transversal page and waits for what it asks: the status question, the 2026 context and, as
 * asked, the rest of today's content and the 2027 tab's load. Returns the status answer and the 2027 load.
 */
async function openContexto(page: Page, options: OpenOptions = {}): Promise<{ status: number; loaded: Loaded | null }> {
  const status = answer(page, STATUS_PATH);
  const context = answer(page, CONTEXT_API);
  const rest = options.full ? [QUESTIONS_API, CUSTOM_API, COMPLETION_API, VIA_API].map((path) => answer(page, path)) : [];
  const loaded = options.on ? nextLoad(page, options.on === 'writer' && options.yearExists === true) : null;

  await page.goto(`${CONTEXT_PATH}${options.query ?? ''}`);
  const statusAnswer = await status;
  expect((await context).status(), `GET ${CONTEXT_API}`).toBe(200);
  await expect(banner(page)).toBeVisible();
  if (options.full) {
    const [questions, custom, completion, via] = await Promise.all(rest);
    expect(questions.status(), `GET ${QUESTIONS_API}`).toBe(200);
    expect(custom.status(), `GET ${CUSTOM_API}`).toBe(200);
    expect(completion.status(), `GET ${COMPLETION_API}`).toBe(200);
    // The completion badges are set last by today's page, after the questions and the answers.
    await expect(page.getByText('Preguntas de Contexto', { exact: true })).toBeVisible();
    if (via.ok()) {
      // ViaResponsiblesSection `load` reads this body on every status, so it is finished in the browser.
      const vias = ((await via.json()) as { vias?: unknown[] }).vias ?? [];
      if (vias.length > 0) await expect(page.getByTestId('via-responsibles-section')).toBeVisible();
    } else {
      await expect(page.getByTestId('via-responsibles-error')).toBeVisible();
    }
  }
  return { status: statusAnswer.status(), loaded: loaded ? await loaded : null };
}

async function expectNotFound(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), `${path} must be not found`).toBe(404);
  await expect(page.getByText(NOT_FOUND_TEXT)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Legados', exact: true })).toHaveCount(0);
}

async function openLegados(page: Page): Promise<void> {
  const list = answer(page, LEGADOS_API);
  await page.goto(LEGADOS_PATH);
  expect((await list).status(), `GET ${LEGADOS_API}`).toBe(200);
  await expect(page.getByRole('heading', { name: 'Legados', exact: true })).toBeVisible();
  await expect(page.getByText('Los colegios y el estado de Diseño 2027 en cada uno.')).toBeVisible();
}

/**
 * The «Gestor de Cambio» group opens by itself on the Contexto Transversal page (its child is the current page), so
 * its sibling entry being visible means the group's children are drawn; then «Legados» is there or not.
 */
async function expectLegadosEntry(page: Page, shown: boolean): Promise<void> {
  const sidebar = page.getByTestId('global-sidebar');
  await expect(sidebar.locator(`a[href="${CONTEXT_PATH}"]`)).toBeVisible();
  const entry = sidebar.locator(`a[href="${LEGADOS_PATH}"]`);
  if (shown) {
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Legados');
  } else {
    await expect(entry).toHaveCount(0);
  }
  // S24: nothing leads to a «Diseño 2027» entry in release 1.
  await expect(sidebar.getByText('Diseño 2027', { exact: true })).toHaveCount(0);
}

const yearTabs = (page: Page) => page.getByRole('tablist', { name: 'Año del contexto transversal' });
const tab2026 = (page: Page) => yearTabs(page).getByRole('tab', { name: '2026', exact: true });
const tab2027 = (page: Page) => yearTabs(page).getByRole('tab', { name: /^2027/ });
/** The 2027 panel, found by its test id; its tie to the tab is asserted apart (expectTiedTo). */
const panel2027 = (page: Page) => page.getByTestId('contexto-2027');

/** The panel is the one the tab controls and is named by that tab. */
async function expectTiedTo(panel: Locator, tab: Locator): Promise<void> {
  const tabId = await tab.getAttribute('id');
  const controls = await tab.getAttribute('aria-controls');
  expect(tabId, 'the tab has an id').toBeTruthy();
  expect(controls, 'the tab names the panel it controls').toBeTruthy();
  await expect(panel).toHaveAttribute('role', 'tabpanel');
  await expect(panel).toHaveAttribute('id', controls!);
  await expect(panel).toHaveAttribute('aria-labelledby', tabId!);
}

function legadosRow(page: Page, schoolId: number): Locator {
  return page.locator(`[data-testid="legados-fila"][data-school-id="${schoolId}"]`);
}

test.describe('Diseño 2027, release 1: the switch, the 2027 tab and «Legados»', () => {
  test.describe.configure({ mode: 'serial' });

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
  let context2026: 'kept' | 'arranged';
  let before2026: unknown;
  let offText = '';
  let assignmentsAfterConfirm = 0;

  test.beforeAll(async () => {
    // A failed earlier run may have left S24's marked assignment behind.
    await removeMarkedAssignments();
    context2026 = await ensure2026Context();
    await resetSwitchesAndNotices();
    ids = { admin: await userId('admin'), directivo: await userId('directivo'), docente: await userId('docente') };
    before2026 = await todaysRows();
  });

  test.afterAll(async () => {
    try {
      await removeMarkedAssignments();
    } finally {
      try {
        await resetSwitchesAndNotices();
      } finally {
        for (const { context } of sessions.values()) await context.close().catch(() => undefined);
        sessions.clear();
      }
    }
  });

  test('S20 off: no tabs, the status route and «Legados» are not found, no menu entry', async ({ browser }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });

    const directivo = await as(browser, 'directivo');
    const opened = await openContexto(directivo, { full: true });
    expect(opened.status).toBe(404);
    // The fixtures use today's look; the 2026 comparison below reads today's layout.
    await expect(directivo.locator('html')).not.toHaveAttribute('data-look', 'nuevo');
    await expect(yearTabs(directivo)).toHaveCount(0);
    await expect(directivo.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expect(panel2027(directivo)).toHaveCount(0);
    await expect(directivo.getByTestId('contexto-2026')).toHaveCount(0);
    await expect(directivo.getByRole('button', { name: 'Preparar 2027' })).toHaveCount(0);
    await expectLegadosEntry(directivo, false);

    // Today's 2026 content as it is with the switch off, every part of it drawn: kept for S1.
    const content = content2026(directivo);
    await expect(content).toBeVisible();
    expect(await content.getAttribute('data-testid')).toBeNull();
    offText = normalise(await content.innerText());
    expect(offText).not.toBe('');
    expect(offText).toContain('Preguntas de Contexto');

    const status = await directivo.request.get(`${STATUS_PATH}?school_id=${PRIMARY}`);
    expect(status.status()).toBe(404);
    expect(await status.json()).toEqual(NOT_FOUND_BODY);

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
    test.setTimeout(TEST_TIMEOUT);
    const cronSecret = process.env.CRON_SECRET ?? '';
    expect(cronSecret, 'CRON_SECRET must be set for the cron call').not.toBe('');

    const admin = await as(browser, 'admin');
    await openLegados(admin);
    await expect(admin.getByRole('columnheader', { name: 'Diseño 2027', exact: true })).toBeVisible();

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
    const put = answer(admin, `${LEGADOS_API}/${PRIMARY}`, 'PUT');
    const relist = answer(admin, LEGADOS_API);
    await dialog.getByRole('button', { name: 'Activar', exact: true }).click();
    const switched = await put;
    // Only the status: the page never reads this body (LegadosLista `writeSwitch`), so waiting on it never ends.
    // "Changed" is proved by what follows: the row turns «Activo» and the database read says on.
    expect(switched.status()).toBe(200);
    expect((await relist).status()).toBe(200);
    await expect(dialog).toHaveCount(0);
    await expect(row.getByText('Activo', { exact: true })).toBeVisible();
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
    const cron = await request.get('/api/cron/diseno-daily', { headers: { Authorization: `Bearer ${cronSecret}` } });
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

  test('S1 S2 on: the directivo sees 2026 as before, prepares and confirms 2027, from whatever state it finds', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    // The state first: the 2027 rows of an earlier run cannot be removed, so the walk continues from them.
    const yearBefore = await yearRows();
    const branch: 'whole walk' | 'continued' | 'already confirmed' =
      yearBefore.length === 0 ? 'whole walk' : yearBefore[0].status === 'preparing' ? 'continued' : 'already confirmed';
    test.info().annotations.push({
      type: 'diseno-2027-branch',
      description: `${branch}; 2026 context ${context2026 === 'arranged' ? 'arranged by this spec' : 'already there'}`,
    });

    const directivo = await as(browser, 'directivo');
    const opened = await openContexto(directivo, { full: true, on: 'writer', yearExists: branch !== 'whole walk' });
    expect(opened.status).toBe(200);
    let { year: answer2027, candidates } = opened.loaded!;
    expect(answer2027).toMatchObject({ has2026Context: true, canWrite: true });

    // The tabs, «2026» selected.
    await expect(yearTabs(directivo)).toBeVisible();
    await expect(tab2026(directivo)).toHaveAttribute('aria-selected', 'true');
    await expect(tab2027(directivo)).toHaveAttribute('aria-selected', 'false');
    await expect(tab2027(directivo)).toHaveAccessibleName(branch === 'already confirmed' ? TAB_CONFIRMED : TAB_PREPARING);

    // S1: the 2026 tab is today's content, the same box with the same text as with the switch off.
    const content = content2026(directivo);
    await expect(content).toHaveAttribute('data-testid', 'contexto-2026');
    expect(offText, 'the S20 test kept the 2026 text').not.toBe('');
    expect(normalise(await content.innerText())).toBe(offText);
    await expectTiedTo(content, tab2026(directivo));
    await expectLegadosEntry(directivo, false);

    // With «2026» selected, the 2027 panel is mounted and not visible (the real style sheet), nor any text in it.
    const panel = panel2027(directivo);
    const marker = panel.getByText(branch === 'whole walk' ? '2027 aún no está en preparación' : 'Etapa del programa en 2027', {
      exact: true,
    });
    await expect(panel).toHaveCount(1);
    await expect(marker).toHaveCount(1);
    await expect(panel).toBeHidden();
    await expect(marker).toBeHidden();
    await expect(content).toBeVisible();
    await expect(banner(directivo)).toBeVisible();

    // The 2027 tab: 2026 hidden, 2027 shown; back; and 2027 again.
    await tab2027(directivo).click();
    await expect(tab2027(directivo)).toHaveAttribute('aria-selected', 'true');
    await expect(tab2026(directivo)).toHaveAttribute('aria-selected', 'false');
    await expect(content).toBeHidden();
    await expect(banner(directivo)).toBeHidden();
    await expect(panel).toBeVisible();
    await expect(marker).toBeVisible();
    await expectTiedTo(panel, tab2027(directivo));
    await expect(panel).toHaveAccessibleName(branch === 'already confirmed' ? TAB_CONFIRMED : TAB_PREPARING);
    await tab2026(directivo).click();
    await expect(tab2026(directivo)).toHaveAttribute('aria-selected', 'true');
    await expect(content).toBeVisible();
    await expect(panel).toBeHidden();
    await expect(marker).toBeHidden();
    await tab2027(directivo).click();
    await expect(panel).toBeVisible();

    const confirmButton = panel.getByRole('button', { name: 'Confirmar asignación 2027', exact: true });

    if (branch === 'whole walk') {
      // S1: nothing is copied or assigned until «Preparar 2027» (a plain database read: no 2027 row before).
      expect(yearBefore).toEqual([]);
      await expect(
        panel.getByText(
          'Al preparar 2027 se copian los cursos de 2026 y se propone la etapa del programa un año más arriba. Después elige quién queda a cargo de cada curso. Nada cambia en 2026 ni en sus registros.'
        )
      ).toBeVisible();
      const prepared = answer(directivo, `${D27_API}/prepare`, 'POST');
      const loaded = nextLoad(directivo, true);
      await panel.getByRole('button', { name: 'Preparar 2027', exact: true }).click();
      expect((await prepared).status(), `POST ${D27_API}/prepare`).toBe(200);
      ({ year: answer2027, candidates } = await loaded);
      await expect(
        panel.getByText('Estás preparando 2027 a partir de 2026. Nada cambia en 2026 ni en sus registros.')
      ).toBeVisible();

      const [year] = await yearRows();
      expect(year).toMatchObject({ status: 'preparing', stage_confirmed: false });
      const [context] = await sql<{ implementation_year_2026: number | null }>(
        `SELECT implementation_year_2026 FROM public.school_transversal_context
          WHERE school_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [PRIMARY]
      );
      if (context.implementation_year_2026 !== null) {
        expect(year.programme_stage).toBe(Math.min(context.implementation_year_2026 + 1, 5));
        await expect(
          panel.getByText(`En 2026 el colegio está en el año ${context.implementation_year_2026} del programa.`)
        ).toBeVisible();
      }
      expect(await activeAssignments(year.id)).toEqual([]);
      const [{ n: courses2026 }] = await sql<{ n: number }>(
        'SELECT count(*)::int AS n FROM public.school_course_structure WHERE school_id = $1',
        [PRIMARY]
      );
      expect(answer2027.courses.length, 'one 2027 course for each 2026 course').toBe(courses2026);
    }

    if (branch !== 'already confirmed') {
      // The stage, proposed one higher, confirmed by hand (unless an earlier run already did).
      let [year] = await yearRows();
      expect(year.status).toBe('preparing');
      if (!year.stage_confirmed) {
        await expect(panel.getByText(`Para 2027 se propone el año ${year.programme_stage}; falta confirmarlo.`)).toBeVisible();
        await expect(panel.getByText('Etapa sin confirmar', { exact: true })).toBeVisible();
        await expect(confirmButton).toBeDisabled();
        await expect(panel.getByText('Para confirmar, primero confirme la etapa del programa.')).toBeVisible();
        const staged = answer(directivo, `${D27_API}/stage`, 'POST');
        const loaded = nextLoad(directivo, true);
        await panel.getByRole('button', { name: 'Confirmar etapa', exact: true }).click();
        expect((await staged).status(), `POST ${D27_API}/stage`).toBe(200);
        ({ year: answer2027, candidates } = await loaded);
        [year] = await yearRows();
      }
      await expect(panel.getByText('Etapa confirmada', { exact: true })).toBeVisible();
      await expect(panel.getByText(`Para 2027 quedó confirmado el año ${year.programme_stage}.`)).toBeVisible();
      await expect(confirmButton).toBeEnabled();
      expect(year).toMatchObject({ stage_confirmed: true, status: 'preparing' });

      // Every 2027 course, each with its 2026 person offered as «Sigue a cargo» when that person may be chosen.
      const dbCourses = await courseYears(year.id);
      expect(answer2027.courses.map((c) => c.id).sort()).toEqual(dbCourses.map((c) => c.id).sort());
      expect(answer2027.courses.length, 'the primary school has no 2027 course to assign').toBeGreaterThan(0);
      for (const c of answer2027.courses) {
        expect(c.person2026?.id ?? null, `the 2026 person of ${c.id}`).toBe(dbCourses.find((d) => d.id === c.id)!.person2026);
      }
      const coursePool = candidates!.courses;
      const viaPool = candidates!.vias;
      await expect(panel.locator('[data-testid^="d27-curso-"]')).toHaveCount(answer2027.courses.length);
      const open = answer2027.courses.filter((c) => c.disposition !== 'closes');
      for (const c of answer2027.courses) {
        const row = panel.getByTestId(`d27-curso-${c.id}`);
        if (c.disposition === 'closes') {
          await expect(row.getByText('No sigue en 2027', { exact: true })).toBeVisible();
          await expect(row.getByRole('combobox')).toHaveCount(0);
          continue;
        }
        const shown = shownChoice(c, coursePool);
        await expect(row.getByRole('combobox')).toHaveValue(shown);
        const tag = row.getByTestId(`d27-tag-${c.id}`);
        if (shown === '') await expect(tag).toHaveText('Falta elegir');
        else if (shown === c.person2026?.id) await expect(tag).toHaveText('Sigue a cargo');
        else await expect(tag).toHaveCount(0);
      }

      // A person for every open course: the shown one kept, the first candidate where none is shown.
      const chosen = new Map<string, string>();
      for (const c of open) {
        const select = panel.getByTestId(`d27-curso-${c.id}`).getByRole('combobox');
        if (shownChoice(c, coursePool) === '') {
          const options = await select
            .locator('option:not([disabled])')
            .evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value));
          expect(options.length, 'no candidate to put a cargo of a 2027 course').toBeGreaterThan(0);
          await select.selectOption(options[0]);
          await expect(select).toHaveValue(options[0]);
        }
        chosen.set(c.id, await select.inputValue());
      }
      const pendingRows =
        open.filter((c) => chosen.get(c.id) !== c.assignment?.personId).length +
        answer2027.vias.filter((v) => {
          const shown = shownChoice(v, viaPool);
          return shown !== '' && shown !== v.assignment?.personId;
        }).length;
      const guardar = panel.getByRole('button', { name: 'Guardar', exact: true });
      if (pendingRows > 0) {
        await expect(guardar).toBeEnabled();
        const loaded = nextLoad(directivo, true);
        await guardar.click();
        ({ year: answer2027, candidates } = await loaded);
        await expect(panel.getByText('Cambios guardados.', { exact: true })).toBeVisible();
      } else {
        await expect(guardar).toBeDisabled();
      }
      await expect(panel.getByTestId('d27-cuenta')).toHaveText(`${open.length} de ${open.length} cursos con persona a cargo`);
      const expectedAssignments = open
        .map((c) => ({ course: c.id, person: chosen.get(c.id)! }))
        .sort((a, b) => (a.course < b.course ? -1 : a.course > b.course ? 1 : 0));
      expect(await activeAssignments(year.id)).toEqual(expectedAssignments);

      // Reload: the choices are kept.
      const reopened = await openContexto(directivo, { full: true, on: 'writer', yearExists: true });
      expect(reopened.status).toBe(200);
      ({ year: answer2027, candidates } = reopened.loaded!);
      await expect(tab2026(directivo)).toHaveAttribute('aria-selected', 'true');
      await tab2027(directivo).click();
      await expect(panel).toBeVisible();
      await expect(panel.getByText('Etapa confirmada', { exact: true })).toBeVisible();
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
      const confirmed = answer(directivo, `${D27_API}/confirm`, 'POST');
      const loaded = nextLoad(directivo, true);
      await dialog.getByRole('button', { name: 'Confirmar asignación', exact: true }).click();
      expect((await confirmed).status(), `POST ${D27_API}/confirm`).toBe(200);
      ({ year: answer2027, candidates } = await loaded);
      await expect(dialog).toHaveCount(0);
      await expect(panel.getByText('Asignación 2027 confirmada.', { exact: true })).toBeVisible();
      const [after] = await yearRows();
      expect((await activeAssignments(after.id)).map((a) => a.person)).toEqual(expectedAssignments.map((a) => a.person));
    }

    // The confirmed state (S1 end): the tab reads «2027», the date, the people can still be changed, and after a
    // reload the saved choices are shown.
    const expectConfirmed = async (loaded2027: Loaded) => {
      const [year] = await yearRows();
      expect(year).toMatchObject({ status: 'confirmed', stage_confirmed: true });
      expect(year.confirmed_at).not.toBeNull();
      await expect(tab2027(directivo)).toHaveAccessibleName(TAB_CONFIRMED);
      await expect(panel).toHaveAccessibleName(TAB_CONFIRMED);
      const date = year.confirmed_at!.toLocaleDateString('es-CL', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago',
      });
      await expect(panel.getByTestId('contexto-2027-aviso')).toHaveText(
        `La asignación 2027 quedó confirmada el ${date}. Nada cambió en 2026 ni en sus registros.`
      );
      await expect(confirmButton).toHaveCount(0);
      await expect(
        panel.getByText('Las personas a cargo se pueden seguir cambiando: cada cambio se guarda con «Guardar».')
      ).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Guardar', exact: true })).toBeVisible();
      const saved = new Map((await activeAssignments(year.id)).map((a) => [a.course, a.person]));
      const pool = loaded2027.candidates!.courses;
      for (const c of loaded2027.year.courses.filter((row) => row.disposition !== 'closes')) {
        expect(c.assignment?.personId ?? null, `the saved person of ${c.id}`).toBe(saved.get(c.id) ?? null);
        const select = panel.getByTestId(`d27-curso-${c.id}`).getByRole('combobox');
        await expect(select).toBeEnabled();
        await expect(select).toHaveValue(shownChoice(c, pool));
      }
      return year;
    };

    if (branch === 'already confirmed') {
      const confirmedYear = await expectConfirmed({ year: answer2027, candidates });
      const choicesBeforeReload = await activeAssignments(confirmedYear.id);
      const reopened = await openContexto(directivo, { full: true, on: 'writer', yearExists: true });
      expect(reopened.status).toBe(200);
      await expect(tab2026(directivo)).toHaveAttribute('aria-selected', 'true');
      await tab2027(directivo).click();
      await expect(panel).toBeVisible();
      await expectConfirmed(reopened.loaded!);
      // The page after the reload agrees with the saved choices, and those are the choices captured before it.
      expect(await activeAssignments(confirmedYear.id), 'the saved choices stayed across the reload').toEqual(choicesBeforeReload);
    } else {
      await expectConfirmed({ year: answer2027, candidates });
    }

    const [year] = await yearRows();
    assignmentsAfterConfirm = (await activeAssignments(year.id)).length;

    // S2: today's contexto transversal, courses and docentes a cargo are exactly as they were.
    expect(await todaysRows()).toEqual(before2026);
    await expect(directivo.getByTestId('global-sidebar').getByText('Diseño 2027', { exact: true })).toHaveCount(0);
  });

  test('S24 on: a consultor without an assignment sees nothing; once assigned, reads the confirmed 2027 tab and sees «Legados»; the other school sees nothing', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    const [year] = await yearRows();
    expect(year?.status, 'the walk test confirmed 2027').toBe('confirmed');
    const courses = await courseYears(year.id);
    expect((await switchStates())[PRIMARY], 'the primary school is on').toBe(true);

    // First, as seeded: an active consultor role and no current assignment to the primary school.
    const consultorId = await userId('consultorAssigned');
    expect(await activeAssignmentsOf(consultorId), 'the consultor fixture has no assignment to the primary school').toEqual(
      []
    );
    const consultor = await as(browser, 'consultorAssigned');
    // The page reads neither the status body on a 404 (statusClient) nor the list body on a 404 (Sidebar): only
    // their statuses are read here.
    const menuAskedBefore = answer(consultor, LEGADOS_API);
    const unassigned = await openContexto(consultor, { query: `?school_id=${PRIMARY}` });
    expect(unassigned.status, 'the status answer for a consultor without an assignment').toBe(404);
    expect((await menuAskedBefore).status(), `GET ${LEGADOS_API} from the menu`).toBe(404);
    await expect(yearTabs(consultor)).toHaveCount(0);
    await expect(consultor.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expect(panel2027(consultor)).toHaveCount(0);
    await expectLegadosEntry(consultor, false);
    const statusUnassigned = await consultor.request.get(`${STATUS_PATH}?school_id=${PRIMARY}`);
    expect(statusUnassigned.status(), `GET ${STATUS_PATH} without an assignment`).toBe(404);
    const yearUnassigned = await consultor.request.get(`${D27_API}/year?school_id=${PRIMARY}`);
    expect(yearUnassigned.status(), `GET ${D27_API}/year without an assignment`).toBe(404);
    const listUnassigned = await consultor.request.get(LEGADOS_API);
    expect(listUnassigned.status(), `GET ${LEGADOS_API} without an assignment`).toBe(404);
    expect(await listUnassigned.json()).toEqual(NOT_FOUND_BODY);

    // Then the assignment, as the product means it (one marked row, removed in afterAll), and the page afresh.
    await insertMarkedAssignment(consultorId, ids.admin);
    expect(await activeAssignmentsOf(consultorId)).toEqual([{ id: expect.any(String), marked: true }]);

    // The assigned consultor: the tabs, the 2027 panel read-only, «Legados» in the menu.
    const menuAsked = answer(consultor, LEGADOS_API);
    const opened = await openContexto(consultor, { query: `?school_id=${PRIMARY}`, on: 'reader' });
    expect(opened.status).toBe(200);
    expect(opened.loaded!.year).toMatchObject({ canWrite: false });
    expect((await menuAsked).status()).toBe(200);
    await expect(yearTabs(consultor)).toBeVisible();
    await expect(tab2026(consultor)).toHaveAttribute('aria-selected', 'true');
    await expect(tab2027(consultor)).toHaveAccessibleName(TAB_CONFIRMED);
    const panel = panel2027(consultor);
    const marker = panel.getByText('Etapa del programa en 2027', { exact: true });
    await expect(marker).toHaveCount(1);
    await expect(panel).toBeHidden();
    await expect(marker).toBeHidden();
    await tab2027(consultor).click();
    await expect(panel).toBeVisible();
    await expect(marker).toBeVisible();
    await expectTiedTo(panel, tab2027(consultor));
    await expect(panel.getByText(/^La asignación 2027 quedó confirmada el /)).toBeVisible();
    await expect(panel.locator('[data-testid^="d27-curso-"]')).toHaveCount(courses.length);
    await expect(panel.getByRole('combobox')).toHaveCount(0);
    await expect(panel.getByRole('button')).toHaveCount(0);
    await expectLegadosEntry(consultor, true);

    // «Legados»: only that school, no switch.
    await openLegados(consultor);
    await expect(consultor.getByTestId('legados-fila')).toHaveCount(1);
    await expect(legadosRow(consultor, PRIMARY)).toContainText(E2E_SCHOOL.name);
    await expect(legadosRow(consultor, PRIMARY).getByText('Activo', { exact: true })).toBeVisible();
    await expect(consultor.getByRole('switch')).toHaveCount(0);
    await expect(consultor.getByRole('columnheader', { name: 'Diseño 2027', exact: true })).toHaveCount(0);

    // The equipo directivo of the secondary school (still off): no tabs.
    const other = await as(browser, 'directivoSecondary');
    expect((await openContexto(other)).status).toBe(404);
    await expect(yearTabs(other)).toHaveCount(0);
    await expect(other.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expect(panel2027(other)).toHaveCount(0);
  });

  test('S20b the admin switches the school off again: no tabs, what was prepared is kept', async ({ browser }) => {
    test.setTimeout(TEST_TIMEOUT);
    const yearBefore = await yearRows();
    const ledgerBefore = await ledgerFor(PRIMARY);

    const admin = await as(browser, 'admin');
    await openLegados(admin);
    const row = legadosRow(admin, PRIMARY);
    await expect(row.getByText('Activo', { exact: true })).toBeVisible();
    const toggle = admin.getByRole('switch', { name: `Diseño 2027 en ${E2E_SCHOOL.name}`, exact: true });
    await expect(toggle).toBeChecked();
    await toggle.click();
    const dialog = admin.getByRole('dialog', { name: `¿Desactivar Diseño 2027 en ${E2E_SCHOOL.name}?`, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('El colegio deja de ver Diseño 2027. Lo que ya se preparó se conserva y no se avisa a nadie.');
    const put = answer(admin, `${LEGADOS_API}/${PRIMARY}`, 'PUT');
    const relist = answer(admin, LEGADOS_API);
    await dialog.getByRole('button', { name: 'Desactivar', exact: true }).click();
    const switched = await put;
    // Only the status (see S23): the row turning «Inactivo» and the database read prove the change.
    expect(switched.status()).toBe(200);
    expect((await relist).status()).toBe(200);
    await expect(row.getByText('Inactivo', { exact: true })).toBeVisible();
    await expect(toggle).not.toBeChecked();
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });

    // All of S20 holds for the primary school again.
    const directivo = await as(browser, 'directivo');
    expect((await openContexto(directivo)).status).toBe(404);
    await expect(yearTabs(directivo)).toHaveCount(0);
    await expect(directivo.getByRole('tab', { name: /^2027/ })).toHaveCount(0);
    await expect(panel2027(directivo)).toHaveCount(0);
    await expectLegadosEntry(directivo, false);
    const status = await directivo.request.get(`${STATUS_PATH}?school_id=${PRIMARY}`);
    expect(status.status()).toBe(404);
    for (const key of ['directivo', 'docente', 'consultorAssigned'] as const) {
      await expectNotFound(await as(browser, key), LEGADOS_PATH);
    }

    // Nothing was told, and what was prepared is still there.
    expect(await ledgerFor(PRIMARY)).toEqual(ledgerBefore);
    expect(await yearRows()).toEqual(yearBefore);
    expect(yearBefore).toHaveLength(1);
    expect(await activeAssignments(yearBefore[0].id)).toHaveLength(assignmentsAfterConfirm);
    expect(await todaysRows()).toEqual(before2026);
  });
});
