/**
 * «Diseño 2027», release 2 (the informe and the legado), in a real browser against the local stack.
 *
 * Scenarios (handoffs SCENARIOS.md, part R2 and "In every release"): S20 (off), S3 and S19a (loading), S6a (a
 * course without legado), S4, S26 and S25's notice (delivery and notices), S5a, S25 and S24 (reading), S3b (a new
 * version and withdrawing), S27 and S11a (the copied address), S21 (phone width), S20b (off again).
 *
 * PEOPLE. The scenario's people map to the seeded fixtures by role (scripts/ci/e2e-fixtures.json):
 *   - `docente` (a cargo of the primary school's 2026 course) is the person who leaves the course (Tomás): the
 *     loading proposes them as the informe's person; in 2027 the course goes to somebody else.
 *   - `inactiveConsultor` (an active docente role at the primary school; its consultor role is inactive) is the
 *     person a cargo in 2027 (Marta). This spec assigns the 2027 course to them through the product's own route.
 *   - `consultorAssigned` is the assigned consultor (Sofía), through ONE marked consultant_assignments row this spec
 *     inserts and removes (the fixture has none on purpose, other specs rely on that).
 *   - `consultorOtherSchool` is the consultor of the other school (Mario); `gcLeader` (lider_comunidad of the
 *     primary school) is a person of the school who is neither a cargo nor of the informe (Diego's place).
 *   - `admin` loads and withdraws (Nora); `directivo` prepares and confirms 2027 (Ana).
 *
 * THE GROUND. The primary school's 2026 context is arranged exactly as diseno-2027-ground.spec.ts and
 * assessment-delivery.spec.ts arrange it, only when the school has none. The 2027 year is prepared, its stage
 * confirmed, the course assigned and the year confirmed through the product's routes as the directivo (the screens
 * themselves are proved by diseno-2027-ground.spec.ts); whatever of that already exists is continued from.
 *
 * WAITING. Nothing waits for the network to go quiet and nothing waits a fixed time. Each click that asks the
 * server waits for the answers the page really asks for, then for what the page draws from them.
 *
 * BODIES. Of an answer caught from the page, the spec reads the body only where the page reads it on that status
 * too (CargarInforme, subida.ts, LegadosColegio `readSchool` and RetirarInforme read every 200 body they get). Every
 * other answer the spec looks at is its own request, made with the signed-in context.
 *
 * DATABASE ACCESS. The Diseño 2027 tables grant nothing to the service role, so, like diseno-2027-ground.spec.ts,
 * the spec reads, arranges and cleans through a direct connection to the local stack only (`sql()`); the private
 * bucket is cleaned with the service client of the local stack only (`storageClient()`).
 *
 * WHAT STAYS. The rows of an informe, its versions, the diseños and their deliveries, like the 2027 rows of
 * release 1, cannot be removed while the school exists (their identity guard refuses it, the table owner
 * included). They stay, and every test reads the state first and continues from it: each run loads the next
 * version of the same informe and withdraws it again, so a later run finds the course and the vía «Sin legado».
 * The annotation `diseno-2027-informe-branch` says whether this run delivered the legado for the first time.
 *
 * WHAT IT LEAVES. Every fixture school's switch off; the marked consultant_assignments row removed; every notice
 * ledger row of events 1, 2, 3, 23 and 24 of the fixture schools, and their bells, removed; every stored file of an
 * informe version that is not current, and every piece of this run's uploads, removed from the bucket; every
 * upload row of this run that no version uses removed. All of it in afterAll, also after a failure.
 */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type Response } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { E2E_SCHOOL, E2E_SCHOOL_SECONDARY, E2E_USERS, ensureStorageState, type FixtureKey } from './helpers/auth';
import { subjectShortLabel } from '../../lib/diseno/shared/courseName';

const PRIMARY = E2E_SCHOOL.id;
const SECONDARY = E2E_SCHOOL_SECONDARY.id;
const FIXTURE_SCHOOLS = [PRIMARY, SECONDARY];
const INFORME_YEAR = 2026;
const DESIGN_YEAR = 2027;
const TEST_TIMEOUT = 90_000;
const LONG_TEST_TIMEOUT = 150_000;

const HOME_PATH = '/diseno';
const LEGADOS_PATH = '/diseno/legados';
const SCHOOL_LEGADOS_PATH = `/diseno/legados/${PRIMARY}`;
const LEGADOS_API = '/api/diseno/legados';
const SCHOOL_LEGADOS_API = `/api/diseno/legados/colegio/${PRIMARY}`;
const MENU_API = '/api/diseno/menu';
const UPLOAD_API = '/api/diseno/informes/subida';
const PROPOSAL_API = '/api/diseno/informes/propuesta';
const INFORMES_API = '/api/diseno/informes';
const D27_API = '/api/school/diseno-2027';
const CRON_PATH = '/api/cron/diseno-daily';
const NOT_FOUND_BODY = { error: 'No encontrado' };
const NOT_FOUND_TEXT = 'This page could not be found';

/**
 * The home's sentence under «Diseño 2027» (components/gestor-nuevo/diseno/DisenoInicio.tsx): release 3's for a
 * person with a course a cargo (each card of «Mis cursos» gets its release 3 extras, `diseno_home_more()` lists the
 * same diseños as `diseno_home()`), release 2's for a person with only «Mi informe 2026» and nothing of release 3.
 */
const HOME_SENTENCE = {
  aCargo: 'Recibes el legado de tu curso y diseñas el año con quienes participan en él.',
  soloInforme: 'El legado de los cursos que tienes a cargo en 2027 y tu informe 2026.',
} as const;
type HomeState = keyof typeof HOME_SENTENCE;

const fileAddress = (versionId: string) => `/api/diseno/informes/${versionId}/archivo`;
const textAddress = (versionId: string) => `/api/diseno/informes/${versionId}/texto`;
const withdrawAddress = (informeId: string) => `/api/diseno/informes/${informeId}/retirar`;

/** The route's own sentence for a file that is not a PDF (lib/diseno/informes/errors.ts, CargarInforme FRASES). */
const NOT_PDF = 'El archivo no es un PDF. Solo se pueden cargar informes en PDF.';

/** The notice types of release 2 (lib/diseno/notices/render.ts) and release 1's event 23. */
const R2_TYPES = ['diseno_legado_entregado', 'diseno_sin_legado', 'diseno_informe_version', 'diseno_informe_disponible'];
const EVENT_23_TYPE = 'diseno_activado';
const EVENT_23_TITLE = 'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';

/** The fixed synthetic rows assessment-delivery.spec.ts writes for the primary school's 2026 context. */
const deliveryId = (n: number) => `de110000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Invented texts of the informes this spec loads. */
const TITLE_V1 = 'Informe sintético del curso';
const TITLE_V2 = 'Informe sintético del curso, segunda versión';
const TITLE_VIA = 'Informe sintético de la vía';
const AUTHOR = 'Autora Sintética Uno';
const WRITTEN_ON = '2026-11-30';

// ── The local stack, the database and the bucket ────────────────────────────────────────────────────────────────

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/**
 * The local stack's database, as explicit connection fields (the same rule as diseno-2027-ground.spec.ts):
 * SUPABASE_DB_URL must be `postgres(ql)://user:password@<localhost | 127.0.0.1>[:port]/database` with no query
 * string and no fragment at all, and NEXT_PUBLIC_SUPABASE_URL must name localhost or 127.0.0.1.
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

/** The service client of the local stack, for the private bucket only; the local-stack check comes first. */
function storageClient() {
  assertLocalStack();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY must be set for the bucket clean-up');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const BUCKET = 'diseno-informes';

// ── Arranging and reading ───────────────────────────────────────────────────────────────────────────────────────

/** The primary school's 2026 context: left as it is, or arranged exactly as diseno-2027-ground.spec.ts does. */
async function ensure2026Context(teacher: string): Promise<'kept' | 'arranged'> {
  const [{ n }] = await sql<{ n: number }>(
    'SELECT count(*)::int AS n FROM public.school_transversal_context WHERE school_id = $1',
    [PRIMARY]
  );
  if (n > 0) return 'kept';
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

async function userId(key: FixtureKey): Promise<string> {
  const [row] = await sql<{ id: string }>('SELECT id::text AS id FROM auth.users WHERE email = $1', [E2E_USERS[key].email]);
  if (!row) throw new Error(`fixture ${key} is not seeded`);
  return row.id;
}

async function personName(id: string): Promise<string> {
  const [row] = await sql<{ name: string }>('SELECT public.diseno_person_name($1::uuid) AS name', [id]);
  return row.name;
}

/** The 2026 course of the primary school the docente is a cargo of (the course the informe is about). */
async function courseKeyOf(teacher: string): Promise<string> {
  const rows = await sql<{ id: string }>(
    `SELECT s.id::text AS id FROM public.school_course_structure s
       JOIN public.school_course_docente_assignments a ON a.course_structure_id = s.id AND a.is_active
      WHERE s.school_id = $1 AND a.docente_id = $2 ORDER BY (s.id = $3::uuid) DESC, s.id LIMIT 1`,
    [PRIMARY, teacher, deliveryId(2)]
  );
  if (!rows[0]) throw new Error('the docente fixture is a cargo of no 2026 course of the primary school');
  return rows[0].id;
}

/** The consultor's assignment to the primary school (S19a, S27): one marked row, removed again. */
const ASSIGNMENT_MARK = { e2e: 'diseno-2027-informe' };

async function removeMarkedAssignments(): Promise<void> {
  await sql('DELETE FROM public.consultant_assignments WHERE assignment_data @> $1::jsonb', [JSON.stringify(ASSIGNMENT_MARK)]);
}

/**
 * School scope, active, started a minute ago, no end, the fixture admin as the one who assigned it. A direct insert
 * sends nothing (the table has no trigger); `notification_sent` is true so nothing may take it as unsent.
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

/** Bells first (by the ledger's idempotency keys, and event 23's by its title), then the ledger rows. */
async function removeNotices(types: string[]): Promise<void> {
  await sql(
    `DELETE FROM public.user_notifications u
      WHERE u.idempotency_key IN (SELECT n.idempotency_key FROM public.diseno_notice n
                                   WHERE n.school_id = ANY($1::int[]) AND n.event_type = ANY($2::text[])
                                     AND n.idempotency_key IS NOT NULL)`,
    [FIXTURE_SCHOOLS, types]
  );
  if (types.includes(EVENT_23_TYPE)) {
    await sql(
      `DELETE FROM public.user_notifications u
        WHERE u.title = $2 AND u.user_id IN (SELECT ur.user_id FROM public.user_roles ur WHERE ur.school_id = ANY($1::int[]))`,
      [FIXTURE_SCHOOLS, EVENT_23_TITLE]
    );
  }
  await sql('DELETE FROM public.diseno_notice WHERE school_id = ANY($1::int[]) AND event_type = ANY($2::text[])', [
    FIXTURE_SCHOOLS,
    types,
  ]);
}

async function switchOffBySql(): Promise<void> {
  await sql(
    `UPDATE public.diseno_school_switch SET enabled = false, disabled_at = now()
      WHERE school_id = ANY($1::int[]) AND enabled`,
    [FIXTURE_SCHOOLS]
  );
}

interface LedgerRow {
  id: string;
  event_no: number;
  event_type: string;
  occurrence: string;
  recipient: string;
  entitlement: string;
  entitlement_ref: string;
  channel: string;
  title: string | null;
  description: string | null;
  idempotency_key: string | null;
}

async function ledger(): Promise<LedgerRow[]> {
  return sql<LedgerRow>(
    `SELECT id::text AS id, event_no, event_type, occurrence, recipient_id::text AS recipient, entitlement,
            entitlement_ref, channel, title, description, idempotency_key
       FROM public.diseno_notice
      WHERE school_id = $1 AND event_type = ANY($2::text[])
      ORDER BY event_no, occurrence, recipient_id`,
    [PRIMARY, R2_TYPES]
  );
}

async function bellsOf(user: string, keys: string[]): Promise<{ title: string; description: string | null }[]> {
  return sql<{ title: string; description: string | null }>(
    `SELECT title, description FROM public.user_notifications
      WHERE user_id = $1 AND idempotency_key = ANY($2::text[]) ORDER BY title`,
    [user, keys]
  );
}

async function activeAdmins(): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT DISTINCT user_id::text AS id FROM public.user_roles WHERE role_type = 'admin' AND is_active IS TRUE ORDER BY 1`
  );
  return rows.map((r) => r.id);
}

async function activeDirectivos(): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT DISTINCT user_id::text AS id FROM public.user_roles
      WHERE school_id = $1 AND role_type = 'equipo_directivo' AND is_active IS TRUE ORDER BY 1`,
    [PRIMARY]
  );
  return rows.map((r) => r.id);
}

interface YearRow {
  id: string;
  status: 'preparing' | 'confirmed';
  stage_confirmed: boolean;
  programme_stage: number;
}

async function yearRow(): Promise<YearRow | null> {
  const [row] = await sql<YearRow>(
    `SELECT id::text AS id, status, stage_confirmed, programme_stage FROM public.diseno_school_year
      WHERE school_id = $1 AND year = $2`,
    [PRIMARY, DESIGN_YEAR]
  );
  return row ?? null;
}

async function courseYearOf(schoolYearId: string, courseKey: string): Promise<{ id: string; disposition: string } | null> {
  const [row] = await sql<{ id: string; disposition: string }>(
    `SELECT id::text AS id, disposition FROM public.diseno_course_year
      WHERE school_year_id = $1 AND legacy_course_key = $2::uuid`,
    [schoolYearId, courseKey]
  );
  return row ?? null;
}

async function activePersonOf(courseYearId: string): Promise<string | null> {
  const [row] = await sql<{ person: string | null }>(
    `SELECT person_id::text AS person FROM public.diseno_assignment WHERE course_year_id = $1 AND is_active`,
    [courseYearId]
  );
  return row?.person ?? null;
}

async function disenoOf(courseYearId: string): Promise<{ id: string; label: string } | null> {
  const [row] = await sql<{ id: string; label: string }>(
    'SELECT id::text AS id, subject_label AS label FROM public.diseno WHERE course_year_id = $1',
    [courseYearId]
  );
  return row ?? null;
}

/** Every active assignment of the confirmed design year with a person, and how many diseños its subject has. */
async function disenosPerAssignment(schoolYearId: string): Promise<{ assignment: string; n: number }[]> {
  return sql<{ assignment: string; n: number }>(
    `SELECT a.id::text AS assignment,
            (SELECT count(*)::int FROM public.diseno d
              WHERE (a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
                 OR (a.area IS NOT NULL AND d.school_id = a.school_id AND d.year = a.year AND d.area = a.area)) AS n
       FROM public.diseno_assignment a
       LEFT JOIN public.diseno_course_year cy ON cy.id = a.course_year_id
      WHERE a.school_year_id = $1 AND a.is_active AND a.person_id IS NOT NULL
        AND public.diseno_has_school_tie_for(a.person_id, a.school_id)
        AND (a.course_year_id IS NULL OR cy.disposition IN ('continues', 'opens'))
        AND (a.area IS NULL OR EXISTS (SELECT 1 FROM public.ab_via_assignment_rules r
                                        WHERE r.area = a.area AND r.target = 'school_responsible'))
      ORDER BY 1`,
    [schoolYearId]
  );
}

interface InformeRow {
  id: string;
  current: number | null;
  last: number | null;
  label: string;
}

async function courseInforme(courseKey: string): Promise<InformeRow | null> {
  const [row] = await sql<InformeRow>(
    `SELECT i.id::text AS id, i.current_version_no AS current, i.subject_label AS label,
            (SELECT max(v.version_no) FROM public.diseno_informe_version v WHERE v.informe_id = i.id) AS last
       FROM public.diseno_informe i
      WHERE i.school_id = $1 AND i.year = $2 AND i.subject_kind = 'course' AND i.legacy_course_key = $3::uuid`,
    [PRIMARY, INFORME_YEAR, courseKey]
  );
  return row ?? null;
}

async function viaInforme(area: string): Promise<InformeRow | null> {
  const [row] = await sql<InformeRow>(
    `SELECT i.id::text AS id, i.current_version_no AS current, i.subject_label AS label,
            (SELECT max(v.version_no) FROM public.diseno_informe_version v WHERE v.informe_id = i.id) AS last
       FROM public.diseno_informe i
      WHERE i.school_id = $1 AND i.year = $2 AND i.subject_kind = 'via' AND i.area = $3`,
    [PRIMARY, INFORME_YEAR, area]
  );
  return row ?? null;
}

/** Informes of the primary school's 2026 that this spec loads (the course and the school vías) with a current version. */
async function currentInformes(courseKey: string): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT id::text AS id FROM public.diseno_informe
      WHERE school_id = $1 AND year = $2 AND current_version_no IS NOT NULL
        AND (legacy_course_key = $3::uuid OR subject_kind = 'via') ORDER BY 1`,
    [PRIMARY, INFORME_YEAR, courseKey]
  );
  return rows.map((r) => r.id);
}

async function activeInformePersons(informeId: string): Promise<{ id: string; name: string }[]> {
  return sql<{ id: string; name: string }>(
    `SELECT person_id::text AS id, person_name AS name FROM public.diseno_informe_person
      WHERE informe_id = $1 AND active AND person_id IS NOT NULL ORDER BY person_id`,
    [informeId]
  );
}

async function deliveriesOf(informeId: string): Promise<{ id: string; diseno: string; person: string }[]> {
  return sql<{ id: string; diseno: string; person: string }>(
    `SELECT id::text AS id, diseno_id::text AS diseno, person_key::text AS person FROM public.diseno_delivery
      WHERE informe_id = $1 ORDER BY delivered_at, id`,
    [informeId]
  );
}

/** The counts that must not move once the school is off or the inheritance step runs again. */
async function rowCounts(): Promise<Record<string, number>> {
  const [row] = await sql<Record<string, number>>(
    `SELECT (SELECT count(*)::int FROM public.diseno_informe WHERE school_id = $1) AS informes,
            (SELECT count(*)::int FROM public.diseno_informe_version v JOIN public.diseno_informe i ON i.id = v.informe_id
              WHERE i.school_id = $1) AS versions,
            (SELECT count(*)::int FROM public.diseno WHERE school_id = $1) AS disenos,
            (SELECT count(*)::int FROM public.diseno_delivery WHERE school_id = $1) AS deliveries`,
    [PRIMARY]
  );
  return row;
}

// ── The files the test makes ────────────────────────────────────────────────────────────────────────────────────

/** The least size of the page's content stream, so that every PDF the test makes is about 70 KB. */
const PDF_STREAM_MIN_BYTES = 70 * 1024;
const PDF_FILLER = '% relleno para que el archivo no sea diminuto\n';

/**
 * A real one-page PDF of about 70 KB, with one line of text (Helvetica), its `/Length` and cross-reference table
 * exact. A file of a few hundred bytes is not a realistic informe, so the content stream carries comment lines after
 * its text operators (a `%` comment is legal there and draws nothing) until the file is big enough to be a realistic
 * file. Still well under one piece of the upload.
 */
function makePdf(line: string): Buffer {
  let content = `BT /F1 18 Tf 24 100 Td (${line.replace(/[()\\]/g, '')}) Tj ET\n`;
  while (Buffer.byteLength(content, 'latin1') < PDF_STREAM_MIN_BYTES) content += PDF_FILLER;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const FALSE_PDF = {
  name: 'informe-falso.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('Este archivo no es un PDF: solo lleva su nombre y su tipo.\n', 'utf8'),
};
const WORD_FILE = {
  name: 'informe.docx',
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('word/document.xml sintético', 'utf8')]),
};
const pdfFile = (name: string, line: string) => ({ name, mimeType: 'application/pdf', buffer: makePdf(line) });

// ── Waiting for what the page asks and draws ───────────────────────────────────────────────────────────────────

/** The next answer to `method path` in this page (the path without its query). Registered before the action. */
function answer(page: Page, path: string | RegExp, method = 'GET'): Promise<Response> {
  const waiting = page.waitForResponse((r) => {
    if (r.request().method() !== method) return false;
    const pathname = new URL(r.url()).pathname;
    return typeof path === 'string' ? pathname === path : path.test(pathname);
  });
  waiting.catch(() => undefined);
  return waiting;
}

async function expectNotFound(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), `${path} must be not found`).toBe(404);
  await expect(page.getByText(NOT_FOUND_TEXT)).toBeVisible();
  await expect(page.getByTestId('diseno-inicio')).toHaveCount(0);
  await expect(page.getByTestId('curso')).toHaveCount(0);
  await expect(page.getByTestId('legados-colegio')).toHaveCount(0);
}

async function expectRouteNotFound(response: { status(): number; json(): Promise<unknown> }, what: string): Promise<void> {
  expect(response.status(), what).toBe(404);
  expect(await response.json(), what).toEqual(NOT_FOUND_BODY);
}

/**
 * The menu as the sidebar asks it on an ordinary page: the menu route answers 404 and the sidebar holds no
 * «Diseño 2027» entry. The sidebar reads the body of that answer only on 200 (lib/diseno/menuClient.ts), so only
 * its status is read here.
 */
async function expectNoMenuEntry(page: Page): Promise<void> {
  const menu = answer(page, MENU_API);
  await page.goto('/dashboard');
  expect((await menu).status(), `GET ${MENU_API} from the sidebar`).toBe(404);
  await expect(page.getByTestId('global-sidebar').locator(`a[href="${HOME_PATH}"]`)).toHaveCount(0);
  await expect(page.getByTestId('global-sidebar').getByText('Diseño 2027', { exact: true })).toHaveCount(0);
  await expectRouteNotFound(await page.request.get(MENU_API), `GET ${MENU_API}`);
}

/**
 * Opens the home; the menu answer is 200 and «Diseño 2027» shows in the sidebar's «Gestor de Cambio» group. The
 * sentence under the title is the one for the person's state (HOME_SENTENCE), and the other one is absent.
 */
async function openHome(page: Page, state: HomeState): Promise<void> {
  const menu = answer(page, MENU_API);
  const response = await page.goto(HOME_PATH);
  expect(response?.status(), `${HOME_PATH}`).toBe(200);
  expect((await menu).status(), `GET ${MENU_API} from the sidebar`).toBe(200);
  await expect(page.getByTestId('diseno-inicio')).toBeVisible();
  const other: HomeState = state === 'aCargo' ? 'soloInforme' : 'aCargo';
  await expect(page.getByText(HOME_SENTENCE[state], { exact: true })).toBeVisible();
  await expect(page.getByText(HOME_SENTENCE[other], { exact: true })).toHaveCount(0);
  const entry = page.getByTestId('global-sidebar').locator(`a[href="${HOME_PATH}"]`);
  await expect(entry).toBeVisible();
  await expect(entry).toContainText('Diseño 2027');
}

async function openLegados(page: Page): Promise<void> {
  const list = answer(page, LEGADOS_API);
  await page.goto(LEGADOS_PATH);
  expect((await list).status(), `GET ${LEGADOS_API}`).toBe(200);
  await expect(page.getByRole('heading', { name: 'Legados', exact: true })).toBeVisible();
  await expect(page.getByText('Los colegios y el estado de Diseño 2027 en cada uno.')).toBeVisible();
}

async function openSchoolLegados(page: Page): Promise<void> {
  const response = await page.goto(SCHOOL_LEGADOS_PATH);
  expect(response?.status(), SCHOOL_LEGADOS_PATH).toBe(200);
  await expectSchoolLegadosDrawn(page);
}

async function expectSchoolLegadosDrawn(page: Page): Promise<void> {
  await expect(page.getByTestId('legados-colegio')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Legados', exact: true })).toBeVisible();
  await expect(page.getByText('Los informes que cada curso deja a quien lo recibe el año siguiente.')).toBeVisible();
  await expect(page.getByRole('heading', { name: `Cursos ${INFORME_YEAR}`, exact: true })).toBeVisible();
}

const courseRow = (page: Page, courseKey: string) =>
  page.locator(`[data-testid="legado-fila"][data-subject="course:${courseKey}"]`);
const viaRow = (page: Page, area: string) => page.locator(`[data-testid="legado-fila"][data-subject="via:${area}"]`);

/** The admin switches the primary school on or off on «Legados», through its dialog (as release 1's spec does). */
async function switchPrimary(admin: Page, on: boolean): Promise<void> {
  await openLegados(admin);
  const row = admin.locator(`[data-testid="legados-fila"][data-school-id="${PRIMARY}"]`);
  const toggle = admin.getByRole('switch', { name: `Diseño 2027 en ${E2E_SCHOOL.name}`, exact: true });
  if ((await toggle.isChecked()) === on) return;
  await toggle.click();
  const dialog = admin.getByRole('dialog', {
    name: `¿${on ? 'Activar' : 'Desactivar'} Diseño 2027 en ${E2E_SCHOOL.name}?`,
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const put = answer(admin, `${LEGADOS_API}/${PRIMARY}`, 'PUT');
  const relist = answer(admin, LEGADOS_API);
  await dialog.getByRole('button', { name: on ? 'Activar' : 'Desactivar', exact: true }).click();
  // Only the status: the page never reads this body (LegadosLista `writeSwitch`).
  expect((await put).status()).toBe(200);
  expect((await relist).status()).toBe(200);
  await expect(dialog).toHaveCount(0);
  await expect(row.getByText(on ? 'Activo' : 'Inactivo', { exact: true })).toBeVisible();
  expect((await switchStates())[PRIMARY]).toBe(on);
}

interface LoadAnswer {
  informeId: string;
  versionId: string;
  versionNo: number;
}

interface LoadOptions {
  button: 'Cargar informe' | 'Cargar nueva versión';
  file: { name: string; mimeType: string; buffer: Buffer };
  title: string;
  isCourse: boolean;
  /** Hold the first piece until the progress has been seen. */
  holdFirstPiece?: boolean;
}

/** Opens «Cargar informe» on a row and waits for the proposal; returns the dialog and the proposal as the route gives it. */
async function openLoadDialog(
  page: Page,
  row: Locator,
  button: LoadOptions['button']
): Promise<{ dialog: Locator; label: string; proposal: { sources: unknown[]; persons: { personId: string; name: string | null; isCurrent: boolean }[] } }> {
  const proposal = answer(page, PROPOSAL_API);
  await row.getByRole('button', { name: button, exact: true }).click();
  const dialog = page.getByTestId('cargar-informe');
  await expect(dialog.getByTestId('guia-g04')).toBeVisible();
  await expect(dialog).toBeVisible();
  // The dialog's title is «<button> · <the row's label>» (CargarInforme); its text, not its drawn case.
  const heading = dialog.getByRole('heading', { name: new RegExp(`^${button} · `) });
  await expect(heading).toBeVisible();
  const label = ((await heading.textContent()) ?? '').trim().slice(`${button} · `.length);
  expect(label, 'the subject\'s label').not.toBe('');
  await expect(row).toContainText(label);
  const asked = await proposal;
  expect(asked.status(), `GET ${PROPOSAL_API}`).toBe(200);
  // The spec's own request of the same address: what the dialog was offered.
  const own = await page.request.get(new URL(asked.url()).pathname + new URL(asked.url()).search);
  expect(own.status()).toBe(200);
  const body = (await own.json()) as { sources: unknown[]; persons: { personId: string; name: string | null; isCurrent: boolean }[] };
  seen.push({ where: `GET ${PROPOSAL_API}`, text: JSON.stringify(body) });

  // The proposal is shown: the registros (or the sentence for none) and the people, as offered.
  const registros = dialog.getByTestId('cargar-registros');
  await expect(registros).toBeVisible();
  await expect(
    registros.getByText(
      body.sources.length > 0
        ? 'La plataforma propone los registros completados de 2026. Confirme o cambie la selección.'
        : 'No hay registros completados de 2026 que proponer.',
      { exact: true }
    )
  ).toBeVisible();
  await expect(registros.getByRole('checkbox')).toHaveCount(body.sources.length);
  for (const box of await registros.getByRole('checkbox').all()) await expect(box).toBeChecked();
  const personas = dialog.getByTestId('cargar-personas');
  if (body.persons.length === 0) {
    await expect(personas.getByText('No hay personas que proponer.', { exact: true })).toBeVisible();
  }
  for (const person of body.persons) {
    const box = personas.getByRole('checkbox', { name: person.name ?? 'Sin nombre', exact: true });
    await expect(box).toBeChecked();
    if (person.isCurrent) {
      await expect(box).toBeDisabled();
      // The kit's Checkbox ties its help to the box (aria-describedby), one per person: read it from the box itself.
      await expect(box).toHaveAccessibleDescription('A cargo hoy: no se puede quitar.');
    }
  }
  return { dialog, label, proposal: body };
}

/**
 * A field of the kit's `Field` by its accessible name. The kit ties its `<label>` to the control (`htmlFor`/`id`) and
 * draws a required field's mark, a star kept from screen readers by its ARIA attribute, inside that label. The
 * accessible name leaves the star out («Título»), but `getByLabel` matches the label's whole text content
 * («Título*»), so a field is found by its role and accessible name instead.
 */
const textField = (scope: Locator, name: string) => scope.getByRole('textbox', { name, exact: true });

/** Fills the form (title, what it covers, one author, the date), leaving the proposed registros and people as offered. */
async function fillForm(dialog: Locator, title: string, isCourse: boolean): Promise<void> {
  await textField(dialog, 'Título').fill(title);
  if (isCourse) {
    const whole = dialog.getByRole('checkbox', { name: 'Todo el curso', exact: true });
    await whole.check();
    await expect(whole).toBeChecked();
  }
  await textField(dialog, 'Autor 1').fill(AUTHOR);
  // A date input has no role of its own in the ARIA mapping; Playwright names it a textbox.
  await textField(dialog, 'Fecha en que se escribió').fill(WRITTEN_ON);
}

/** Sends the filled form with `file` and waits until the informe is loaded and the list read again. */
async function sendLoad(page: Page, dialog: Locator, label: string, options: LoadOptions): Promise<LoadAnswer> {
  await dialog.getByTestId('cargar-archivo').setInputFiles(options.file);
  await expect(dialog.getByTestId('cargar-archivo-elegido')).toContainText(options.file.name);

  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const firstPiece = (url: URL) => /^\/api\/diseno\/informes\/subida\/[^/]+\/0$/.test(url.pathname);
  if (options.holdFirstPiece) {
    await page.route(firstPiece, async (route) => {
      await gate;
      await route.continue();
    });
  }
  try {
    const loaded = answer(page, INFORMES_API, 'POST');
    const relist = answer(page, SCHOOL_LEGADOS_API);
    await dialog.getByTestId('cargar-enviar').click();
    if (options.holdFirstPiece) {
      const progress = dialog.getByTestId('cargar-progreso');
      await expect(progress).toBeVisible();
      await expect(progress.getByText('Subiendo el archivo: 0 de 1 partes', { exact: true })).toBeVisible();
      await expect(progress.getByRole('progressbar', { name: 'Subida del archivo' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Cancelar subida', exact: true })).toBeVisible();
      release();
    }
    const response = await loaded;
    expect(response.status(), `POST ${INFORMES_API}`).toBe(200);
    // CargarInforme `enviar` reads this body on every status.
    const body = (await response.json()) as LoadAnswer;
    expect(body.versionNo, 'the loading answered its version').toEqual(expect.any(Number));
    expect((await relist).status(), `GET ${SCHOOL_LEGADOS_API}`).toBe(200);
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('legados-colegio-hecho')).toHaveText(
      `Se cargó la versión ${body.versionNo} del informe de ${label}.`
    );
    return body;
  } finally {
    release();
    if (options.holdFirstPiece) await page.unroute(firstPiece);
  }
}

// ── What every answer the spec saw must not hold ───────────────────────────────────────────────────────────────

const seen: { where: string; text: string }[] = [];
const uploadIds = new Set<string>();
const STORAGE_TRACES: RegExp[] = [
  new RegExp(BUCKET, 'i'),
  /\b\d+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf/i,
  /storage\/v1/i,
  /object_?name/i,
  /partes\//i,
];

function expectNoStorageTrace(where: string, text: string): void {
  for (const trace of STORAGE_TRACES) expect(trace.test(text), `${where} holds ${trace}`).toBe(false);
}

/** Paths whose 200 answers CargarInforme, subida.ts, LegadosColegio and RetirarInforme read: kept for the search. */
const READ_BY_PAGE =
  /^\/api\/diseno\/(informes(\/subida(\/[^/]+\/([0-9]|terminar))?)?|informes\/propuesta|informes\/[^/]+\/retirar|legados\/colegio\/\d+)$/;

function collectAnswers(page: Page, pending: Promise<unknown>[]): void {
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() !== 200 || !READ_BY_PAGE.test(url.pathname)) return;
    const method = response.request().method();
    pending.push(
      response
        .text()
        .then((text) => {
          seen.push({ where: `${method} ${url.pathname}`, text });
          if (method === 'POST' && url.pathname === UPLOAD_API) {
            const id = (JSON.parse(text) as { uploadId?: unknown }).uploadId;
            if (typeof id === 'string') uploadIds.add(id);
          }
        })
        .catch(() => undefined)
    );
  });
}

async function keepNextData(page: Page, where: string): Promise<void> {
  const data = await page.locator('#__NEXT_DATA__').textContent();
  if (data) seen.push({ where: `${where} (page data)`, text: data });
}

function keepHeaders(where: string, headers: Record<string, string>): void {
  seen.push({ where: `${where} (headers)`, text: JSON.stringify(headers) });
}

async function expectNoSideways(page: Page, what: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
      message: `${what}: no sideways scroll at 390 px`,
    })
    .toBeLessThanOrEqual(0);
}

const PHONE = { width: 390, height: 844 };

test.describe('Diseño 2027, release 2: the informe and the legado', () => {
  test.describe.configure({ mode: 'serial' });

  const sessions = new Map<string, { context: BrowserContext; page: Page }>();
  const states = new Map<FixtureKey, string>();
  const pendingBodies: Promise<unknown>[] = [];

  async function stateOf(browser: Browser, key: FixtureKey): Promise<string> {
    const known = states.get(key);
    if (known) return known;
    const file = await ensureStorageState(browser, key);
    states.set(key, file);
    return file;
  }

  async function as(browser: Browser, key: FixtureKey): Promise<Page> {
    const known = sessions.get(key);
    if (known) return known.page;
    const context = await browser.newContext({ storageState: await stateOf(browser, key) });
    const page = await context.newPage();
    if (key === 'admin' || key === 'consultorAssigned') collectAnswers(page, pendingBodies);
    sessions.set(key, { context, page });
    return page;
  }

  async function onPhone(browser: Browser, key: FixtureKey): Promise<Page> {
    const name = `${key}:phone`;
    const known = sessions.get(name);
    if (known) return known.page;
    const context = await browser.newContext({ storageState: await stateOf(browser, key), viewport: PHONE });
    const page = await context.newPage();
    sessions.set(name, { context, page });
    return page;
  }

  let ids: Record<'admin' | 'directivo' | 'docente' | 'marta' | 'consultor' | 'other' | 'leader', string>;
  let names: Record<'docente' | 'marta', string>;
  let courseKey = '';
  let runStart = '';
  let schoolYearId = '';
  let courseYearId = '';
  let diseno: { id: string; label: string } = { id: '', label: '' };
  /** Whether this run's loading writes the first delivery of the course's informe to the person a cargo. */
  let firstDelivery = false;
  let personsBeforeLoad: string[] = [];
  let deliveredBeforeLoad = false;
  let courseLoad: LoadAnswer | null = null;
  let courseLoad2: LoadAnswer | null = null;
  let viaArea = '';
  let viaLoad: LoadAnswer | null = null;
  let informeLabel = '';

  test.beforeAll(async () => {
    // A failed earlier run may have left the marked assignment, a switch on or notices behind.
    await removeMarkedAssignments();
    await switchOffBySql();
    await removeNotices([...R2_TYPES, EVENT_23_TYPE]);
    ids = {
      admin: await userId('admin'),
      directivo: await userId('directivo'),
      docente: await userId('docente'),
      marta: await userId('inactiveConsultor'),
      consultor: await userId('consultorAssigned'),
      other: await userId('consultorOtherSchool'),
      leader: await userId('gcLeader'),
    };
    const context = await ensure2026Context(ids.docente);
    courseKey = await courseKeyOf(ids.docente);
    names = { docente: await personName(ids.docente), marta: await personName(ids.marta) };
    await insertMarkedAssignment(ids.consultor, ids.admin);
    const [{ now }] = await sql<{ now: string }>("SELECT (now() - interval '1 second')::text AS now");
    runStart = now;
    test.info().annotations.push({ type: 'diseno-2027-2026-context', description: context });
  });

  test.afterAll(async () => {
    const steps: (() => Promise<unknown>)[] = [
      // A ceiling, not a wait: every kept body is one the page itself reads, so this ends at once.
      () => Promise.race([Promise.all(pendingBodies), new Promise((resolve) => setTimeout(resolve, 10_000))]),
      removeMarkedAssignments,
      switchOffBySql,
      () => removeNotices([...R2_TYPES, EVENT_23_TYPE]),
      async () => {
        // Stored files of versions that are not current (withdrawn or replaced), and of uploads no version used,
        // of the uploads the fixture admin and consultor made for the primary school. A current version keeps its
        // file (it is read by whoever reads it).
        const objects = await sql<{ name: string }>(
          `SELECT u.object_name AS name FROM public.diseno_informe_upload u
            WHERE u.school_id = $1 AND u.uploaded_by_key = ANY($2::uuid[])
              AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_version v
                                JOIN public.diseno_informe i ON i.id = v.informe_id
                               WHERE v.upload_id = u.id AND i.current_version_no = v.version_no)`,
          [PRIMARY, [ids.admin, ids.consultor]]
        );
        const pieces: string[] = [];
        for (const id of uploadIds) {
          for (const owner of [ids.admin, ids.consultor]) {
            for (const name of ['inicio', '0', '1', '2', '3', '4', '5']) pieces.push(`partes/${owner}/${PRIMARY}/${id}/${name}`);
          }
        }
        const names = [...objects.map((o) => o.name), ...pieces];
        if (names.length > 0) {
          const { error } = await storageClient().storage.from(BUCKET).remove(names);
          if (error) throw new Error(`bucket clean-up: ${error.message}`);
        }
      },
      () =>
        sql(
          `DELETE FROM public.diseno_informe_upload u
            WHERE u.school_id = $1 AND u.created_at >= $2::timestamptz AND u.status = 'validated'
              AND u.uploaded_by_key = ANY($3::uuid[])
              AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_version v WHERE v.upload_id = u.id)`,
          [PRIMARY, runStart, [ids.admin, ids.consultor]]
        ),
    ];
    const failures: unknown[] = [];
    for (const step of steps) {
      try {
        await step();
      } catch (error) {
        failures.push(error);
      }
    }
    for (const { context } of sessions.values()) await context.close().catch(() => undefined);
    sessions.clear();
    if (failures.length > 0) throw failures[0];
  });

  test('S20 off: no page, no menu entry and no route of the informe for the docente, the directivo and the consultor', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    const knownVersion = await sql<{ id: string }>(
      `SELECT v.id::text AS id FROM public.diseno_informe_version v JOIN public.diseno_informe i ON i.id = v.informe_id
        WHERE i.school_id = $1 ORDER BY v.loaded_at DESC LIMIT 1`,
      [PRIMARY]
    );
    const versions = [randomUUID(), ...knownVersion.map((v) => v.id)];
    const proposal = `${PROPOSAL_API}?schoolId=${PRIMARY}&subjectKind=course&legacyCourseKey=${courseKey}&year=${INFORME_YEAR}`;

    for (const key of ['docente', 'directivo', 'consultorAssigned'] as const) {
      const page = await as(browser, key);
      await expectNotFound(page, HOME_PATH);
      await expectNotFound(page, SCHOOL_LEGADOS_PATH);
      await expectNotFound(page, `${HOME_PATH}/${randomUUID()}`);
      await expectNoMenuEntry(page);
    }
    for (const key of ['docente', 'directivo', 'consultorAssigned', 'admin'] as const) {
      const page = await as(browser, key);
      await expectRouteNotFound(
        await page.request.post(UPLOAD_API, { data: { schoolId: PRIMARY, size: 400 } }),
        `${key}: POST ${UPLOAD_API}`
      );
      await expectRouteNotFound(await page.request.get(proposal), `${key}: GET ${PROPOSAL_API}`);
      for (const version of versions) {
        await expectRouteNotFound(await page.request.get(fileAddress(version)), `${key}: GET the file route`);
      }
    }
  });

  test('the ground: the school on, 2027 prepared, the course assigned to a new person and confirmed; S26 event 2 and S6a', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    // A failed earlier run may have left the course's informe current: then switching on delivers it, and the
    // diseño gets no event 2 in this run.
    const leftover = ((await courseInforme(courseKey))?.current ?? null) !== null;
    const admin = await as(browser, 'admin');
    await switchPrimary(admin, true);

    // A failed earlier run may have left a current version: withdrawn through the product's route.
    for (const informeId of await currentInformes(courseKey)) {
      const withdrawn = await admin.request.post(withdrawAddress(informeId), {
        data: { reason: 'Retiro sintético antes de la prueba' },
      });
      expect(withdrawn.status(), 'withdrawing an earlier run\'s version').toBe(200);
    }

    // 2027, through the product's routes as the directivo, from whatever state it is in.
    const directivo = await as(browser, 'directivo');
    const post = async (path: string, data: Record<string, unknown>) => {
      const response = await directivo.request.post(`${D27_API}/${path}`, { data: { school_id: PRIMARY, ...data } });
      expect(response.status(), `POST ${D27_API}/${path}`).toBe(200);
    };
    let year = await yearRow();
    if (!year) {
      await post('prepare', {});
      year = await yearRow();
    }
    expect(year, 'the 2027 year exists').not.toBeNull();
    schoolYearId = year!.id;
    if (!year!.stage_confirmed) await post('stage', { school_year_id: schoolYearId, stage: year!.programme_stage });
    const courseYear = await courseYearOf(schoolYearId, courseKey);
    expect(courseYear, 'the 2026 course has its 2027 course').not.toBeNull();
    expect(courseYear!.disposition, 'the course continues in 2027').toBe('continues');
    courseYearId = courseYear!.id;
    if ((await activePersonOf(courseYearId)) !== ids.marta) {
      await post('assign', { school_year_id: schoolYearId, course_year_id: courseYearId, person_id: ids.marta });
    }
    if ((await yearRow())!.status !== 'confirmed') await post('confirm', { school_year_id: schoolYearId });
    expect(await yearRow()).toMatchObject({ status: 'confirmed', stage_confirmed: true });
    expect(await activePersonOf(courseYearId)).toBe(ids.marta);

    // S26: one diseño for every active assignment; the course's diseño has no legado yet.
    for (const row of await disenosPerAssignment(schoolYearId)) expect(row.n, `diseños of ${row.assignment}`).toBe(1);
    diseno = (await disenoOf(courseYearId))!;
    expect(diseno, 'the course\'s diseño').not.toBeNull();
    const informe = await courseInforme(courseKey);
    personsBeforeLoad = informe ? (await activeInformePersons(informe.id)).map((p) => p.id) : [];
    deliveredBeforeLoad = informe ? (await deliveriesOf(informe.id)).length > 0 : false;
    firstDelivery = !informe || !(await deliveriesOf(informe.id)).some((d) => d.diseno === diseno.id && d.person === ids.marta);
    test.info().annotations.push({
      type: 'diseno-2027-informe-branch',
      description: firstDelivery ? 'first delivery of the legado in this run' : 'the legado was delivered by an earlier run',
    });

    // Event 2: to the person a cargo once (and, on a stack where release 1 confirmed the docente first, to the
    // docente), and to the loaders of the diseño (every active admin and the assigned consultor).
    const rows = (await ledger()).filter((r) => r.event_no === 2 && r.occurrence.startsWith(`nolegado:${diseno.id}`));
    const aCargo = rows.filter((r) => r.entitlement === 'a_cargo');
    if (!leftover) expect(aCargo.map((r) => r.recipient)).toContain(ids.marta);
    for (const r of aCargo) {
      expect([ids.marta, ids.docente]).toContain(r.recipient);
      expect(r.occurrence).toBe(`nolegado:${diseno.id}:${r.recipient}`);
      expect(r.channel).toBe('notice_email');
    }
    const loaders = rows.filter((r) => r.entitlement === 'fne_loader');
    const admins = await activeAdmins();
    for (const r of loaders) {
      expect([...admins, ids.consultor], 'an event 2 loader').toContain(r.recipient);
      expect(r).toMatchObject({ occurrence: `nolegado:${diseno.id}`, channel: 'notice' });
    }
    if (!leftover) {
      for (const id of [...admins.filter((a) => a !== ids.admin), ids.consultor]) {
        expect(loaders.map((r) => r.recipient), 'every loader is told').toContain(id);
      }
      const martaBells = await bellsOf(ids.marta, rows.map((r) => r.idempotency_key).filter((k): k is string => !!k));
      expect(martaBells.map((b) => b.title)).toEqual([`Estás a cargo del ${diseno.label} en ${DESIGN_YEAR}`]);
    }
    expect(rows.every((r) => [ids.marta, ids.docente, ...admins, ids.consultor].includes(r.recipient))).toBe(true);

    // S6a: the person a cargo opens the diseño of a course without legado.
    const marta = await as(browser, 'inactiveConsultor');
    // Marta is a cargo of the course: release 3's sentence, and her card says the course as release 3's cards do.
    await openHome(marta, 'aCargo');
    const card = marta
      .getByTestId('mis-cursos-item')
      .filter({ hasText: `${subjectShortLabel(diseno.label, 'course')} · ${DESIGN_YEAR}` });
    await expect(card).toBeVisible();
    await expect(card.getByText('Aún sin legado', { exact: true })).toBeVisible();
    const page = await marta.goto(`${HOME_PATH}/${diseno.id}?vista=legado`);
    expect(page?.status()).toBe(200);
    await expect(marta.getByTestId('curso-sin-legado')).toBeVisible();
    await expect(marta.getByText('Este curso aún no tiene legado', { exact: true })).toBeVisible();
    await expect(marta.getByTestId('visor-pdf')).toHaveCount(0);

    // A clean ledger from here: the next tests count exactly what the loading and the job write.
    await removeNotices(R2_TYPES);
  });

  test('S3 S6a S19a loading: refusals, the proposal, the progress, «Entregado» without a reload; the consultor loads a vía; the other school\'s consultor reaches nothing', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const before = await courseInforme(courseKey);
    const countsBefore = await rowCounts();

    // «Legados» → the school's link → its page, every course and vía «Sin legado».
    const admin = await as(browser, 'admin');
    await openLegados(admin);
    await admin.getByRole('link', { name: E2E_SCHOOL.name, exact: true }).click();
    await expect(admin).toHaveURL(new RegExp(`${SCHOOL_LEGADOS_PATH}$`));
    await expectSchoolLegadosDrawn(admin);
    await keepNextData(admin, SCHOOL_LEGADOS_PATH);
    await expect(admin.getByRole('heading', { name: 'Vías del colegio', exact: true })).toBeVisible();
    const row = courseRow(admin, courseKey);
    await expect(row).toBeVisible();
    await expect(row.getByTestId('legado-estado')).toHaveText('Sin legado');
    const vias = admin.locator('[data-testid="legado-fila"][data-subject^="via:"]');
    expect(await vias.count(), 'the school vías are listed').toBeGreaterThan(0);
    for (const via of await vias.all()) await expect(via.getByTestId('legado-estado')).toHaveText('Sin legado');
    viaArea = ((await vias.first().getAttribute('data-subject')) ?? '').replace(/^via:/, '');
    expect(viaArea).not.toBe('');

    // «Cargar informe»: the Word file is refused by its type, before anything is sent.
    const { dialog, label } = await openLoadDialog(admin, row, 'Cargar informe');
    const uploads: string[] = [];
    const watchUploads = (request: { url(): string }) => {
      if (new URL(request.url()).pathname.startsWith(UPLOAD_API)) uploads.push(request.url());
    };
    admin.on('request', watchUploads);
    await fillForm(dialog, TITLE_V1, true);
    await dialog.getByTestId('cargar-archivo').setInputFiles(WORD_FILE);
    await expect(dialog.getByText(NOT_PDF).first()).toBeVisible();
    await dialog.getByTestId('cargar-enviar').click();
    await expect(dialog.getByTestId('cargar-resumen')).toContainText(NOT_PDF);
    expect(uploads, 'nothing is sent for a Word file').toEqual([]);
    admin.off('request', watchUploads);

    // The file that only carries a PDF's name and type goes up and is refused by its bytes, with the route's sentence.
    await dialog.getByTestId('cargar-archivo').setInputFiles(FALSE_PDF);
    const finished = answer(admin, /^\/api\/diseno\/informes\/subida\/[^/]+\/terminar$/, 'POST');
    await dialog.getByTestId('cargar-enviar').click();
    const refusal = await finished;
    expect(refusal.status(), 'the false PDF is refused at the last step').toBe(415);
    // subida.ts `enviar` reads every body.
    expect(await refusal.json()).toMatchObject({ error: NOT_PDF, code: 'not_pdf' });
    await expect(dialog.getByTestId('cargar-resumen')).toContainText(NOT_PDF);
    expect(await rowCounts(), 'nothing was loaded').toEqual(countsBefore);
    expect(await courseInforme(courseKey)).toEqual(before);

    // The real PDF, with the progress shown while its piece is on its way.
    courseLoad = await sendLoad(admin, dialog, label, {
      button: 'Cargar informe',
      file: pdfFile('informe-curso.pdf', 'Informe sintetico del curso'),
      title: TITLE_V1,
      isCourse: true,
      holdFirstPiece: true,
    });
    expect(courseLoad.versionNo).toBe((before?.last ?? 0) + 1);
    await expect(row.getByTestId('legado-estado')).toContainText('Entregado');
    // «a <names>»: every person the informe was ever delivered to, joined; the person a cargo is among them.
    await expect(row.getByTestId('legado-estado')).toContainText(names.marta);
    await expect(row.getByTestId('legado-vigente')).toContainText(TITLE_V1);
    await expect(row.getByTestId('legado-vigente')).toContainText(`Autores: ${AUTHOR}`);
    await expect(row.getByTestId('legado-vigente')).toContainText('Cubre: Todo el curso');
    const informe = (await courseInforme(courseKey))!;
    expect(informe).toMatchObject({ id: courseLoad.informeId, current: courseLoad.versionNo });
    informeLabel = informe.label;
    const [text] = await sql<{ text: string }>('SELECT text FROM public.diseno_informe_text WHERE version_id = $1', [
      courseLoad.versionId,
    ]);
    expect(text?.text ?? '', 'the text was taken from the PDF').toContain('Informe sintetico del curso');

    // The assigned consultor: the same page, no «Retirar», no earlier versions; loads a school vía the same way.
    const consultor = await as(browser, 'consultorAssigned');
    await openSchoolLegados(consultor);
    await keepNextData(consultor, SCHOOL_LEGADOS_PATH);
    await expect(courseRow(consultor, courseKey).getByTestId('legado-estado')).toContainText('Entregado');
    await expect(consultor.getByRole('button', { name: 'Retirar', exact: true })).toHaveCount(0);
    await expect(consultor.getByRole('button', { name: /^Versiones anteriores/ })).toHaveCount(0);
    const via = viaRow(consultor, viaArea);
    await expect(via.getByTestId('legado-estado')).toHaveText('Sin legado');
    const viaBefore = await viaInforme(viaArea);
    const opened = await openLoadDialog(consultor, via, 'Cargar informe');
    await fillForm(opened.dialog, TITLE_VIA, false);
    viaLoad = await sendLoad(consultor, opened.dialog, opened.label, {
      button: 'Cargar informe',
      file: pdfFile('informe-via.pdf', 'Informe sintetico de la via'),
      title: TITLE_VIA,
      isCourse: false,
    });
    expect(viaLoad.versionNo).toBe((viaBefore?.last ?? 0) + 1);
    await expect(via.getByTestId('legado-estado')).toHaveText(/^(Legado cargado|Entregado)/);
    await expect(consultor.getByRole('button', { name: 'Retirar', exact: true })).toHaveCount(0);
    await expect(consultor.getByRole('button', { name: /^Versiones anteriores/ })).toHaveCount(0);

    // The consultor of the other school: not found on the page, 404 on the routes.
    const other = await as(browser, 'consultorOtherSchool');
    await expectNotFound(other, SCHOOL_LEGADOS_PATH);
    await expectRouteNotFound(await other.request.get(SCHOOL_LEGADOS_API), `GET ${SCHOOL_LEGADOS_API}`);
    await expectRouteNotFound(
      await other.request.post(UPLOAD_API, { data: { schoolId: PRIMARY, size: 400 } }),
      `POST ${UPLOAD_API}`
    );
    await expectRouteNotFound(
      await other.request.get(
        `${PROPOSAL_API}?schoolId=${PRIMARY}&subjectKind=course&legacyCourseKey=${courseKey}&year=${INFORME_YEAR}`
      ),
      `GET ${PROPOSAL_API}`
    );
    await expectRouteNotFound(await other.request.get(fileAddress(courseLoad.versionId)), 'GET the file route');
  });

  test('S4 S26 S25 delivery and notices: one diseño, one delivery, exactly the rows the scenarios name, once', async ({
    browser,
    request,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(courseLoad, 'the loading test loaded the course').not.toBeNull();
    expect(viaLoad, 'the loading test loaded the vía').not.toBeNull();
    const cronSecret = process.env.CRON_SECRET ?? '';
    expect(cronSecret, 'CRON_SECRET must be set for the hourly job').not.toBe('');
    const runJob = async () => {
      const job = await request.get(CRON_PATH, { headers: { Authorization: `Bearer ${cronSecret}` } });
      expect(job.status(), `GET ${CRON_PATH}`).toBe(200);
    };
    await runJob();

    const informeId = courseLoad!.informeId;
    const viaId = viaLoad!.informeId;
    const persons = (await activeInformePersons(informeId)).map((p) => p.id);
    expect(persons, 'the docente a cargo in 2026 is the informe\'s person').toContain(ids.docente);
    expect(persons, 'the person a cargo in 2027 is not the informe\'s person').not.toContain(ids.marta);
    const viaPersons = (await activeInformePersons(viaId)).map((p) => p.id);

    // One diseño per confirmed assignment, one delivery where an informe exists.
    for (const row of await disenosPerAssignment(schoolYearId)) expect(row.n, `diseños of ${row.assignment}`).toBe(1);
    const deliveries = await deliveriesOf(informeId);
    expect(deliveries.map((d) => ({ diseno: d.diseno, person: d.person }))).toEqual([{ diseno: diseno.id, person: ids.marta }]);

    // Exactly the rows the scenarios name, and none for anybody else.
    type Expected = { event_no: number; occurrence: string; recipient: string; entitlement: string };
    const expected: Expected[] = [];
    for (const p of persons) {
      expected.push({ event_no: 24, occurrence: `informe:${informeId}`, recipient: p, entitlement: 'informe_person' });
    }
    const n = courseLoad!.versionNo;
    if (n >= 2) {
      for (const p of personsBeforeLoad.filter((id) => persons.includes(id) && id !== ids.admin)) {
        expected.push({ event_no: 3, occurrence: `informe:${informeId}:v${n}`, recipient: p, entitlement: 'informe_person' });
      }
      if (deliveredBeforeLoad) {
        const overseers = [...new Set([...(await activeAdmins()), ...(await activeDirectivos()), ids.consultor])];
        const told = new Set(expected.filter((e) => e.event_no === 3).map((e) => e.recipient));
        if (!told.has(ids.marta)) {
          expected.push({ event_no: 3, occurrence: `informe:${informeId}:v${n}`, recipient: ids.marta, entitlement: 'a_cargo' });
        }
        for (const o of overseers.filter((id) => id !== ids.admin && id !== ids.marta && !told.has(id))) {
          expected.push({ event_no: 3, occurrence: `informe:${informeId}:v${n}`, recipient: o, entitlement: 'legado_reader' });
        }
      }
    }
    if (firstDelivery) {
      const delivery = `delivery:${deliveries[0].id}`;
      expected.push({ event_no: 1, occurrence: delivery, recipient: ids.marta, entitlement: 'a_cargo' });
      for (const p of persons.filter((id) => id !== ids.marta)) {
        expected.push({ event_no: 1, occurrence: delivery, recipient: p, entitlement: 'informe_person' });
      }
    }
    const sortKey = (e: Expected) => `${e.event_no}|${e.occurrence}|${e.recipient}|${e.entitlement}`;
    const all = await ledger();
    const ofCourse = all.filter(
      (r) => r.occurrence.startsWith(`informe:${informeId}`) || deliveries.some((d) => r.occurrence === `delivery:${d.id}`)
    );
    expect(
      ofCourse.map((r) => ({ event_no: r.event_no, occurrence: r.occurrence, recipient: r.recipient, entitlement: r.entitlement })).sort(
        (a, b) => sortKey(a).localeCompare(sortKey(b))
      )
    ).toEqual([...expected].sort((a, b) => sortKey(a).localeCompare(sortKey(b))));

    // The vía's informe: event 24 to its own people (if it has any), nothing about the course.
    const viaDeliveries = await deliveriesOf(viaId);
    const ofVia = all.filter(
      (r) => r.occurrence.startsWith(`informe:${viaId}`) || viaDeliveries.some((d) => r.occurrence === `delivery:${d.id}`)
    );
    for (const p of viaPersons) {
      expect(ofVia.some((r) => r.event_no === 24 && r.recipient === p), `event 24 to the vía informe's person ${p}`).toBe(true);
    }
    expect(all.length, 'no ledger row about anything but the two informes').toBe(ofCourse.length + ofVia.length);
    expect(all.some((r) => r.event_no === 2), 'no event 2 once the course has its legado').toBe(false);
    for (const nobody of [ids.leader, ids.other, ids.directivo]) {
      expect(ofCourse.filter((r) => r.recipient === nobody && r.event_no !== 3), `nothing to ${nobody}`).toEqual([]);
    }
    expect(all.filter((r) => r.recipient === ids.leader || r.recipient === ids.other)).toEqual([]);

    // The bells: the person a cargo has ONE with the exact title; the informe's person one of event 24.
    const keys = all.map((r) => r.idempotency_key).filter((k): k is string => !!k);
    const martaBells = await bellsOf(ids.marta, keys);
    if (firstDelivery) {
      expect(martaBells).toEqual([
        {
          title: `Recibiste el legado del ${diseno.label}`,
          description: `${names.docente} te deja el legado del ${diseno.label} en ${E2E_SCHOOL.name}: ya puedes leerlo en Diseño 2027.`,
        },
      ]);
      const leaver = await bellsOf(ids.docente, keys);
      expect(leaver.filter((b) => b.title === `Tu legado del ${informeLabel} fue entregado a ${names.marta}`)).toHaveLength(1);
    } else if (n >= 2 && deliveredBeforeLoad) {
      expect(martaBells.map((b) => b.title)).toEqual([`El legado del ${diseno.label} tiene una versión nueva`]);
    }
    const available = (await bellsOf(ids.docente, keys)).filter(
      (b) => b.title === `Tu informe ${INFORME_YEAR} del ${informeLabel} está disponible`
    );
    expect(available, 'event 24 told the informe\'s person once').toHaveLength(1);

    // No notice text holds a level or the informe's title.
    const texts = [
      ...all.flatMap((r) => [r.title ?? '', r.description ?? '']),
      ...(await sql<{ t: string }>(
        `SELECT coalesce(title, '') || ' ' || coalesce(description, '') AS t FROM public.user_notifications
          WHERE idempotency_key = ANY($1::text[])`,
        [keys]
      )).map((r) => r.t),
    ];
    for (const t of texts) {
      expect(t).not.toContain(TITLE_V1);
      expect(t).not.toContain(TITLE_VIA);
      expect(t).not.toMatch(/\bnivel\b/i);
    }

    // Again: a second run of the job and a second confirmation add no diseño, delivery or row.
    const countsBefore = await rowCounts();
    const ledgerBefore = (await ledger()).map((r) => r.id).sort();
    const directivo = await as(browser, 'directivo');
    const again = await directivo.request.post(`${D27_API}/confirm`, { data: { school_id: PRIMARY, school_year_id: schoolYearId } });
    expect(again.status(), 'a second confirmation').toBe(200);
    await runJob();
    expect(await rowCounts()).toEqual(countsBefore);
    expect((await ledger()).map((r) => r.id).sort()).toEqual(ledgerBefore);
    expect(await bellsOf(ids.marta, keys)).toEqual(martaBells);
  });

  test('S5a S25 S24 S6a S11a reading: the legado inside the page from the platform only, «Descargar», «Mi informe 2026», nobody else', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    expect(courseLoad).not.toBeNull();
    const versionId = courseLoad!.versionId;
    const marta = await as(browser, 'inactiveConsultor');
    const appOrigin = new URL(String(test.info().project.use.baseURL ?? process.env.E2E_APP_ORIGIN)).origin;
    const requests: string[] = [];
    const context = sessions.get('inactiveConsultor')!.context;
    const listen = (request: { url(): string }) => requests.push(request.url());
    context.on('request', listen);

    // The home: «Diseño 2027» in the menu, «Mis cursos» with the course and its legado received.
    await openHome(marta, 'aCargo');
    await expect(marta.getByRole('heading', { name: 'Mis cursos', exact: true })).toBeVisible();
    await expect(marta.getByText('1 curso a tu cargo', { exact: true })).toBeVisible();
    const card = marta
      .getByTestId('mis-cursos-item')
      .filter({ hasText: `${subjectShortLabel(diseno.label, 'course')} · ${DESIGN_YEAR}` });
    await expect(card.getByText('Legado recibido', { exact: true })).toBeVisible();
    await expect(marta.getByRole('heading', { name: 'Mi informe 2026', exact: true })).toHaveCount(0);
    await keepNextData(marta, HOME_PATH);
    await card.getByTestId('mis-cursos-abrir').click();
    await expect(marta).toHaveURL(new RegExp(`${HOME_PATH}/${diseno.id}$`));
    await marta.getByTestId('curso-tab-legado').click();
    await expect(marta).toHaveURL(new RegExp(`${HOME_PATH}/${diseno.id}\\?vista=legado$`));

    // The course page: three tabs as links, «Legado» the current one, the PDF drawn inside the page.
    const tabs = marta.getByRole('navigation', { name: 'Secciones del diseño' });
    await expect(tabs.getByRole('link')).toHaveCount(3);
    await expect(tabs.getByRole('link', { name: 'Legado', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(marta.getByTestId('curso-legado-titulo')).toHaveText(TITLE_V1);
    await expect(marta.getByTestId('curso-legado')).toContainText(/Entregado el .*?, \d{2}:\d{2}/);
    await expect(marta.getByTestId('curso-legado-deja')).toHaveText(
      `Lo deja ${names.docente}, a cargo del ${informeLabel} en ${INFORME_YEAR}`
    );
    const viewer = marta.getByTestId('visor-pdf');
    await expect(viewer).toHaveAttribute('aria-label', `Informe: ${TITLE_V1}`);
    await expect(viewer.locator('canvas').first()).toBeVisible();
    await expect(viewer.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');
    await keepNextData(marta, `${HOME_PATH}/<diseño>`);

    // «Descargar»: a PDF attachment.
    const download = viewer.getByTestId('visor-descargar');
    await expect(download).toHaveText('Descargar');
    await expect(download).toHaveAttribute('href', `${fileAddress(versionId)}?descargar=1`);
    const saved = marta.waitForEvent('download');
    await download.click();
    expect((await saved).suggestedFilename()).toBe('informe.pdf');
    const attachment = await marta.request.get(`${fileAddress(versionId)}?descargar=1`);
    expect(attachment.status()).toBe(200);
    expect(attachment.headers()['content-type']).toContain('application/pdf');
    expect(attachment.headers()['content-disposition']).toMatch(/^attachment;/);
    expect((await attachment.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    keepHeaders('GET the file route ?descargar=1', attachment.headers());

    // Where the page's requests went: the file only from the platform's file route, the viewer's worker from the
    // platform; nothing to a storage address. The platform's frame itself also asks the stack's API and the font
    // and icon hosts named in pages/_document.tsx and styles/globals.css on every page; nothing else.
    context.off('request', listen);
    const web = requests.filter((u) => /^https?:/.test(u)).map((u) => new URL(u));
    const allowedHosts = new Set([
      new URL(appOrigin).host,
      new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').host,
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'cdnjs.cloudflare.com',
    ]);
    for (const u of web) expect(allowedHosts.has(u.host), `a request to ${u.host}`).toBe(true);
    for (const u of web) expect(u.pathname, `${u.href}`).not.toMatch(/\/storage\/v1\//);
    const fileRequests = web.filter((u) => /archivo|\.pdf$/.test(u.pathname));
    expect(fileRequests.length, 'the viewer asked the file route').toBeGreaterThan(0);
    for (const u of fileRequests) {
      expect(u.origin).toBe(appOrigin);
      expect(u.pathname).toBe(fileAddress(versionId));
    }
    const workers = web.filter((u) => /pdf\.worker/.test(u.pathname));
    expect(workers.length, 'the viewer\'s worker was fetched').toBeGreaterThan(0);
    for (const u of workers) expect(u.origin, 'the worker comes from the platform').toBe(appOrigin);
    const inline = await marta.request.get(fileAddress(versionId));
    expect(inline.status()).toBe(200);
    keepHeaders('GET the file route', inline.headers());

    // The legado itself shows nothing but the informe: no link or button to promesas, rutas or people, its one link
    // the file. (The page around it has its tabs, «Hacer una promesa» and the aside: release 3's spec covers them.)
    const legado = marta.getByTestId('curso-legado');
    await expect(legado).toHaveCount(1);
    for (const href of await legado.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))) {
      expect(href).toMatch(/^\/api\/diseno\/informes\/[0-9a-f-]{36}\/archivo\?descargar=1$/);
    }
    await expect(legado.getByText(/promesa|ruta/i)).toHaveCount(0);
    await expect(legado.getByRole('button')).toHaveText(['Anterior', 'Siguiente']);

    // The phone: the course page with the viewer has no sideways scroll.
    const phone = await onPhone(browser, 'inactiveConsultor');
    await phone.goto(`${HOME_PATH}/${diseno.id}?vista=legado`);
    await expect(phone.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');
    await expectNoSideways(phone, 'the course page with the legado');

    // The informe's person (a cargo in 2026, of nothing in 2027): «Mi informe 2026» with «Leer» and «Descargar»,
    // and no access to the 2027 course data, even if they previously held its assignment.
    const docente = await as(browser, 'docente');
    // No course a cargo, no collaboration, nothing waiting: release 2's sentence.
    await openHome(docente, 'soloInforme');
    await expect(docente.getByTestId('mi-informe')).toContainText('Todo el curso');
    await expect(docente.getByRole('heading', { name: 'Mis cursos', exact: true })).toHaveCount(0);
    await expect(docente.getByRole('heading', { name: 'Mi informe 2026', exact: true })).toBeVisible();
    const item = docente.getByTestId('mi-informe-item').filter({ hasText: TITLE_V1 });
    await expect(item).toContainText(`${informeLabel} · ${INFORME_YEAR} · ${E2E_SCHOOL.name}`);
    await expect(item.getByTestId('mi-informe-descargar')).toHaveAttribute('href', `${fileAddress(versionId)}?descargar=1`);
    await item.getByRole('button', { name: 'Leer', exact: true }).click();
    await expect(item.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');
    await expect(item.getByRole('button', { name: 'Cerrar', exact: true })).toBeVisible();
    for (const href of await docente.getByTestId('diseno-inicio').locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))) {
      expect(href).toMatch(/^(\/diseno\/[0-9a-f-]{36}|\/api\/diseno\/informes\/[0-9a-f-]{36}\/archivo\?descargar=1)$/);
    }
    await expect(docente.getByTestId('diseno-inicio').getByText(/promesa|ruta/i)).toHaveCount(0);
    // The ground spec can keep the 2026 teacher in charge until this spec assigns Marta.
    // When run on its own, this spec can instead assign Marta before the diseño even exists.
    // Derive the expected page from the fixture history, independently of the page and its RPC.
    const previousOwners = await sql(
      `SELECT 1 FROM public.diseno_assignment a JOIN public.diseno d ON d.course_year_id = a.course_year_id
        WHERE d.id = $1 AND a.person_id = $2 AND a.end_reason = 'replaced' AND a.ended_at >= d.opened_at`,
      [diseno.id, ids.docente]
    );
    const coursePath = `${HOME_PATH}/${diseno.id}`;
    if (previousOwners.length > 0) {
      expect((await docente.goto(coursePath))?.status()).toBe(200);
      await expect(docente.getByTestId('diseno-volver')).toContainText('Ya no puedes ver este diseño.');
      await expect(docente.getByTestId('diseno-ir-panel')).toHaveAttribute('href', '/dashboard');
      await expect(docente.getByTestId('curso')).toHaveCount(0);
      const payload = JSON.parse(await docente.locator('#__NEXT_DATA__').innerText());
      expect(payload.props.pageProps).toEqual({ returnToPanel: true });
    } else {
      await expectNotFound(docente, coursePath);
    }
    const promisesPath = `/api/diseno/cursos/${diseno.id}/promesas`;
    await expectRouteNotFound(await docente.request.get(promisesPath), 'the 2026 teacher cannot read the 2027 promises');

    // The assigned consultor reads the course's diseño and its legado (S19a).
    const consultor = await as(browser, 'consultorAssigned');
    expect((await consultor.goto(`${HOME_PATH}/${diseno.id}?vista=legado`))?.status()).toBe(200);
    await expect(consultor.getByTestId('curso-legado-titulo')).toHaveText(TITLE_V1);
    await expect(consultor.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');

    // S11a: a person of the school who is neither a cargo nor of the informe, and the consultor of the other school,
    // find neither the diseño nor its file, also by the address copied from the person a cargo.
    for (const key of ['gcLeader', 'consultorOtherSchool'] as const) {
      const page = await as(browser, key);
      await expectNotFound(page, `${HOME_PATH}/${diseno.id}`);
      await expectNotFound(page, HOME_PATH);
      expect((await page.request.get(fileAddress(versionId))).status(), `${key}: the copied address`).toBe(404);
      expect((await page.request.get(`${fileAddress(versionId)}?descargar=1`)).status()).toBe(404);
      expect(
        (await page.request.get(fileAddress(versionId), { headers: { Range: 'bytes=0-9' } })).status(),
        `${key}: a part of the copied address`
      ).toBe(404);
    }
  });

  test('S3b a new version for the same course, then withdrawn: version 2 of the ONE informe, event 3, gone at once', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    expect(courseLoad).not.toBeNull();
    const before = (await courseInforme(courseKey))!;
    expect(before.current).toBe(courseLoad!.versionNo);
    const ledgerBefore = new Set((await ledger()).map((r) => r.id));

    const admin = await as(browser, 'admin');
    await openSchoolLegados(admin);
    const row = courseRow(admin, courseKey);
    const { dialog, label } = await openLoadDialog(admin, row, 'Cargar nueva versión');
    await expect(dialog.getByTestId('cargar-aviso-version')).toHaveText(
      `Este curso ya tiene un informe cargado (versión ${before.current}). La nueva versión reemplaza a la vigente para todas las personas que leen el informe, y se les avisará.`
    );
    await fillForm(dialog, TITLE_V2, true);
    courseLoad2 = await sendLoad(admin, dialog, label, {
      button: 'Cargar nueva versión',
      file: pdfFile('informe-curso-v2.pdf', 'Segunda version sintetica'),
      title: TITLE_V2,
      isCourse: true,
    });
    const n = courseLoad2.versionNo;
    expect(courseLoad2.informeId, 'the same informe').toBe(before.id);
    expect(n).toBe(before.current! + 1);
    const [{ count }] = await sql<{ count: number }>(
      `SELECT count(*)::int AS count FROM public.diseno_informe
        WHERE school_id = $1 AND year = $2 AND legacy_course_key = $3::uuid`,
      [PRIMARY, INFORME_YEAR, courseKey]
    );
    expect(count, 'one informe for the course and year').toBe(1);
    await expect(row.getByTestId('legado-vigente')).toContainText(TITLE_V2);
    await expect(row.getByTestId('legado-vigente')).toContainText(`Versión ${n} · escrito el `);
    const earlier = row.getByRole('button', { name: `Versiones anteriores (${n - 1})`, exact: true });
    await expect(earlier).toBeVisible();
    await earlier.click();
    await expect(row.getByTestId('legado-version').filter({ hasText: `Versión ${n - 1} · ${TITLE_V1}` })).toContainText(
      'Reemplazada por una versión posterior.'
    );

    // Event 3: to the informe's people and to the readers of the legado it reached, once; the acting admin excluded.
    const persons = (await activeInformePersons(before.id)).map((p) => p.id);
    const overseers = [...new Set([...(await activeAdmins()), ...(await activeDirectivos()), ids.consultor])];
    const occurrence = `informe:${before.id}:v${n}`;
    const expected = [
      ...persons.filter((p) => p !== ids.admin).map((p) => ({ recipient: p, entitlement: 'informe_person' })),
      ...(persons.includes(ids.marta) ? [] : [{ recipient: ids.marta, entitlement: 'a_cargo' }]),
      ...overseers
        .filter((o) => o !== ids.admin && o !== ids.marta && !persons.includes(o))
        .map((o) => ({ recipient: o, entitlement: 'legado_reader' })),
    ].sort((a, b) => a.recipient.localeCompare(b.recipient));
    const added = (await ledger()).filter((r) => !ledgerBefore.has(r.id));
    expect(added.every((r) => r.event_no === 3 && r.occurrence === occurrence), 'the new version wrote only event 3').toBe(true);
    expect(
      added.map((r) => ({ recipient: r.recipient, entitlement: r.entitlement })).sort((a, b) => a.recipient.localeCompare(b.recipient))
    ).toEqual(expected);

    // The person a cargo now reads version 2.
    const marta = await as(browser, 'inactiveConsultor');
    expect((await marta.goto(`${HOME_PATH}/${diseno.id}?vista=legado`))?.status()).toBe(200);
    await expect(marta.getByTestId('curso-legado-titulo')).toHaveText(TITLE_V2);
    await expect(marta.getByTestId('visor-descargar')).toHaveAttribute('href', `${fileAddress(courseLoad2.versionId)}?descargar=1`);
    await expect(marta.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');
    expect((await marta.request.get(fileAddress(courseLoad2.versionId))).status()).toBe(200);
    expect((await marta.request.get(fileAddress(courseLoad!.versionId))).status(), 'the earlier version: admins only').toBe(404);
    expect((await admin.request.get(fileAddress(courseLoad!.versionId))).status(), 'the earlier version for an admin').toBe(200);

    // The admin withdraws it with a reason: «Sin legado» again, and the address of a moment ago answers 404.
    await row.getByRole('button', { name: 'Retirar', exact: true }).click();
    const withdraw = admin.getByTestId('retirar-informe');
    await expect(withdraw).toBeVisible();
    await expect(withdraw).toContainText(`Retirar el informe de ${label}`);
    await expect(withdraw.getByTestId('retirar-aviso')).toContainText(`Se retira la versión ${n}.`);
    await textField(withdraw, 'Motivo').fill('Retiro sintético de la prueba');
    const posted = answer(admin, withdrawAddress(before.id), 'POST');
    const relist = answer(admin, SCHOOL_LEGADOS_API);
    await withdraw.getByRole('button', { name: 'Retirar informe', exact: true }).click();
    expect((await posted).status()).toBe(200);
    expect((await relist).status()).toBe(200);
    await expect(withdraw).toHaveCount(0);
    await expect(admin.getByTestId('legados-colegio-hecho')).toHaveText(`Se retiró la versión ${n} del informe de ${label}.`);
    await expect(row.getByTestId('legado-estado')).toHaveText('Sin legado');
    await expect(row.getByRole('button', { name: 'Cargar informe', exact: true })).toBeVisible();
    expect((await courseInforme(courseKey))!.current).toBeNull();
    expect((await marta.request.get(fileAddress(courseLoad2.versionId))).status(), 'the address of a moment ago').toBe(404);
    expect((await marta.request.get(`${fileAddress(courseLoad2.versionId)}?descargar=1`)).status()).toBe(404);
    expect((await marta.goto(`${HOME_PATH}/${diseno.id}?vista=legado`))?.status()).toBe(200);
    await expect(marta.getByText('Este curso aún no tiene legado', { exact: true })).toBeVisible();
    await expect(marta.getByTestId('visor-pdf')).toHaveCount(0);
  });

  test('S27 S11a the copied address: the consultor\'s file and byte range answer nothing once the assignment is removed; no storage trace anywhere', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(viaLoad).not.toBeNull();
    const address = fileAddress(viaLoad!.versionId);
    const consultor = await as(browser, 'consultorAssigned');

    const whole = await consultor.request.get(address);
    expect(whole.status(), 'the file while assigned').toBe(200);
    expect(whole.headers()['content-type']).toContain('application/pdf');
    expect(whole.headers()['content-security-policy']).toBe('sandbox');
    expect(whole.headers()['cache-control']).toBe('private, no-store, max-age=0');
    keepHeaders('GET the file route (consultor)', whole.headers());
    const part = await consultor.request.get(address, { headers: { Range: 'bytes=0-9' } });
    expect(part.status(), 'a byte range while assigned').toBe(206);
    expect(part.headers()['content-range']).toMatch(/^bytes 0-9\/\d+$/);
    expect((await part.body()).toString('latin1')).toBe((await whole.body()).subarray(0, 10).toString('latin1'));
    keepHeaders('GET the file route, a range (consultor)', part.headers());

    // The assignment is removed; the same two requests from the same signed-in browser answer nothing.
    await removeMarkedAssignments();
    expect((await consultor.request.get(address)).status(), 'the copied address').toBe(404);
    expect((await consultor.request.get(address, { headers: { Range: 'bytes=0-9' } })).status(), 'the copied range').toBe(404);
    expect((await consultor.request.get(`${address}?descargar=1`)).status()).toBe(404);
    expect((await consultor.request.get(textAddress(viaLoad!.versionId))).status(), 'the text route').toBe(404);
    expect((await consultor.request.get(textAddress(courseLoad2!.versionId))).status()).toBe(404);
    await expectNotFound(consultor, SCHOOL_LEGADOS_PATH);
    await expectNotFound(consultor, `${HOME_PATH}/${diseno.id}`);

    // A person of the school with no part in the course, and the consultor of the other school: the address copied
    // from the person a cargo (withdrawn now) and the earlier one give nothing either.
    for (const key of ['gcLeader', 'consultorOtherSchool'] as const) {
      const page = await as(browser, key);
      for (const version of [courseLoad!.versionId, courseLoad2!.versionId, viaLoad!.versionId]) {
        expect((await page.request.get(fileAddress(version))).status(), `${key}: ${version}`).toBe(404);
        expect((await page.request.get(textAddress(version))).status()).toBe(404);
      }
    }

    // No answer the spec saw holds the bucket's name, an object name or a storage address.
    await Promise.all(pendingBodies);
    const admin = await as(browser, 'admin');
    const list = await admin.request.get(SCHOOL_LEGADOS_API);
    expect(list.status()).toBe(200);
    seen.push({ where: `GET ${SCHOOL_LEGADOS_API} (admin)`, text: await list.text() });
    const text = await admin.request.get(textAddress(viaLoad!.versionId));
    expect(text.status(), 'the text route for an admin').toBe(200);
    seen.push({ where: 'GET the text route (admin)', text: await text.text() });
    keepHeaders('GET the text route (admin)', text.headers());
    expect(seen.length, 'the spec kept answers to search').toBeGreaterThan(5);
    for (const { where, text: body } of seen) expectNoStorageTrace(where, body);
  });

  test('S21 phone: the home, the course page and «Legados» of the school have no sideways scroll at 390 px', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    const marta = await onPhone(browser, 'inactiveConsultor');
    expect((await marta.goto(HOME_PATH))?.status()).toBe(200);
    await expect(marta.getByTestId('mis-cursos')).toBeVisible();
    await expectNoSideways(marta, 'the home');
    expect((await marta.goto(`${HOME_PATH}/${diseno.id}`))?.status()).toBe(200);
    await expect(marta.getByTestId('curso')).toBeVisible();
    await expectNoSideways(marta, 'the course page');

    const admin = await onPhone(browser, 'admin');
    expect((await admin.goto(SCHOOL_LEGADOS_PATH))?.status()).toBe(200);
    await expectSchoolLegadosDrawn(admin);
    await expectNoSideways(admin, '«Legados» of the school');
  });

  test('S20b the admin switches the school off again: nothing of the informe for the person a cargo, the rows kept', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    // The vía's version goes too, through the product's route, so that no stored file stays current.
    const admin = await as(browser, 'admin');
    if (viaLoad) {
      const withdrawn = await admin.request.post(withdrawAddress(viaLoad.informeId), { data: { reason: 'Retiro sintético de la prueba' } });
      expect(withdrawn.status(), 'withdrawing the vía\'s version').toBe(200);
    }
    const countsBefore = await rowCounts();
    const ledgerBefore = (await ledger()).map((r) => r.id).sort();

    await switchPrimary(admin, false);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });

    // All of test 1 holds again for the person a cargo.
    const marta = await as(browser, 'inactiveConsultor');
    await expectNotFound(marta, HOME_PATH);
    await expectNotFound(marta, `${HOME_PATH}/${diseno.id}`);
    await expectNoMenuEntry(marta);
    for (const version of [courseLoad?.versionId, courseLoad2?.versionId, viaLoad?.versionId].filter((v): v is string => !!v)) {
      await expectRouteNotFound(await marta.request.get(fileAddress(version)), 'the file address, school off');
      await expectRouteNotFound(await admin.request.get(fileAddress(version)), 'the file address for an admin, school off');
    }
    await expectNotFound(admin, SCHOOL_LEGADOS_PATH);
    await expectRouteNotFound(
      await admin.request.post(UPLOAD_API, { data: { schoolId: PRIMARY, size: 400 } }),
      `POST ${UPLOAD_API}, school off`
    );

    // The rows are still there, and nothing was told.
    expect(await rowCounts()).toEqual(countsBefore);
    expect((await ledger()).map((r) => r.id).sort()).toEqual(ledgerBefore);
    expect(await activePersonOf(courseYearId)).toBe(ids.marta);
  });
});
