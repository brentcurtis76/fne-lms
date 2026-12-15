/**
 * «Diseño 2027», release 3 (making promesas), in a real browser against the local stack.
 *
 * Scenarios (handoffs SCENARIOS.md, part R3 and "In every release"): S20 (off), S5b and S24 (the course page and
 * its ruta), S7 and S9 (people), S13 (no contraparte), S29, S10 and S11b (who reads a draft and a promesa), S8
 * (comments), S12 and S12b (propose, accept, condiciones, return), S14 (who reads a promesa once made), S15a
 * (revoke in time), S19b (the consultora writes nothing), S18 (the combined informe), S6b (the «sin registro»
 * wording), S21 (phone width), S20b (off again).
 *
 * PEOPLE. The fixtures (scripts/ci/e2e-fixtures.json) play these parts:
 *   - `inactiveConsultor` (an active docente role at the primary school) is the person a cargo in 2027 (Marta), as in
 *     release 2's spec; for this spec they also get one more docente role row in the invented community «Uno».
 *   - `directivo` is the equipo directivo (Ana); `admin` loads the informe and switches the school (Nora);
 *     `consultorAssigned` is the assigned consultora (Sofía), through ONE marked consultant_assignments row this spec
 *     inserts and removes; `consultorOtherSchool` is the consultor of the other school (Mario).
 * The others are invented for this run (their e-mail starts with `e2e-d27p-`, their name ends with the run's word,
 * the account carries the spec's mark): Irene (docente, community «Uno»), Bruno (docente, no community), Lucía
 * (docente; from test 9 also lider_comunidad of «Uno»), Raúl (docente, provider of the condiciones), Teresa (docente,
 * provider of the first promesa's second condición), Carla (docente, community «Uno»), Diego (docente, community
 * «Dos») and Hugo (docente of the other school). The two communities have fixed ids and the spec's mark in their
 * description.
 *
 * THE GROUND. The primary school's 2026 context is arranged exactly as release 2's spec arranges it, only when the
 * school has none. 2027 is prepared, its stage confirmed, the course assigned to Marta and the year confirmed
 * through the product's routes as the directivo; the course's informe is loaded through «Legados» as the admin. The
 * ruta needs a published rubric for the course's grade: the spec arranges ONE synthetic rubric (a template and its
 * snapshot, fixed ids, six prácticas) for a course vía that has no ruta yet, and removes it at the end.
 *
 * WRITES. Every promesa, collaborator, comment and contraparte this spec makes goes through the screens. The spec's
 * own requests only read, or check that a route refuses; the clean-up closes this run's open promesas through the
 * act route (a promesa row can never be removed).
 *
 * WAITING. Nothing waits for the network to go quiet and nothing waits a fixed time. A click that asks the server
 * waits for the status of that answer and then for what the page draws; the form's saves are awaited through its
 * «Guardado» line and then the database is read until it holds what was typed.
 *
 * BODIES. Of an answer caught from the page, the spec reads only the status, except CargarInforme's POST of the
 * informe (the page reads it). Every other body the spec looks at is its own request with the signed-in context.
 *
 * DATABASE ACCESS. As in release 2's spec: a direct connection to the local stack only (`sql()`), and the service
 * client of the local stack only, for the invented accounts and the private bucket.
 *
 * WHAT IT LEAVES. Every fixture school's switch off; this run's promesas closed (revoked or deleted: they stay as
 * rows); the course informe withdrawn; the invented people, their roles, the two communities, Marta's extra role,
 * the marked consultant_assignments row and the synthetic rubric removed; every notice ledger row of releases 1 to 3
 * of the fixture schools, and their bells, removed; the stored files of this run's uploads that no current version
 * uses removed from the bucket. All of it in afterAll, also after a failure; beforeAll first removes what a failed
 * earlier run may have left.
 *
 * RUN IT ALONE OR WITH --workers=1: it switches the same school as the two earlier Diseño 2027 specs.
 */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { E2E_SCHOOL, E2E_SCHOOL_SECONDARY, E2E_USERS, ensureStorageState, type FixtureKey } from './helpers/auth';
import { subjectShortLabel } from '../../lib/diseno/shared/courseName';

const PRIMARY = E2E_SCHOOL.id;
const SECONDARY = E2E_SCHOOL_SECONDARY.id;
const FIXTURE_SCHOOLS = [PRIMARY, SECONDARY];
const INFORME_YEAR = 2026;
const DESIGN_YEAR = 2027;
/** The combined informe counts the registros of the year before the diseño's (the screens ask that year). */
const REGISTROS_YEAR = DESIGN_YEAR - 1;
const TEST_TIMEOUT = 90_000;
const LONG_TEST_TIMEOUT = 150_000;
/** A ceiling for a wait on work the server does after a click (a save, the notices it sends), never a pause. */
const SERVER_WAIT = 20_000;

const HOME_PATH = '/diseno';
const COMUNIDAD_PATH = '/diseno/comunidad';
const COLEGIO_PATH = '/diseno/colegio';
const COLEGIO_BOARD = `${COLEGIO_PATH}?colegio=${PRIMARY}`;
const LEGADOS_PATH = '/diseno/legados';
const SCHOOL_LEGADOS_PATH = `/diseno/legados/${PRIMARY}`;
const LEGADOS_API = '/api/diseno/legados';
const SCHOOL_LEGADOS_API = `/api/diseno/legados/colegio/${PRIMARY}`;
const MENU_API = '/api/diseno/menu';
const PROPOSAL_API = '/api/diseno/informes/propuesta';
const INFORMES_API = '/api/diseno/informes';
const D27_API = '/api/school/diseno-2027';
const CONTRAPARTES_API = `/api/diseno/contrapartes/${PRIMARY}`;
const NOT_FOUND_BODY = { error: 'No encontrado' };
const NOT_FOUND_TEXT = 'This page could not be found';

const coursePath = (disenoId: string, vista?: 'legado' | 'ruta') =>
  vista ? `${HOME_PATH}/${disenoId}?vista=${vista}` : `${HOME_PATH}/${disenoId}`;
const formPath = (disenoId: string) => `${HOME_PATH}/${disenoId}/promesas/nueva`;
const promesaPath = (promesaId: string) => `${HOME_PATH}/promesas/${promesaId}`;
const fileAddress = (versionId: string) => `/api/diseno/informes/${versionId}/archivo`;
const withdrawAddress = (informeId: string) => `/api/diseno/informes/${informeId}/retirar`;
const peopleApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/personas`;
const commentsApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/comentarios`;
const rutaApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/ruta`;
const coursePromesasApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/promesas`;
const contraparteApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/contraparte`;
const promesaApi = (promesaId: string) => `/api/diseno/promesas/${promesaId}`;
const actApi = (promesaId: string) => `/api/diseno/promesas/${promesaId}/acto`;
const commentApi = (commentId: string) => `/api/diseno/comentarios/${commentId}`;

/** The notice types of release 3 (lib/diseno/notices/render.ts DISENO_RELEASE_3_EVENTS). */
const R3_TYPES = [
  'diseno_colaborador',
  'diseno_comentario',
  'diseno_promesa_propuesta',
  'diseno_condicion_pedida',
  'diseno_condicion_respondida',
  'diseno_promesa_devuelta',
  'diseno_promesa_hecha',
  'diseno_recordatorios',
  'diseno_promesa_revocada',
  'diseno_contraparte',
];
/** Release 2's types (the informe this spec loads writes them) and release 1's event 23 (switching on writes it). */
const R2_TYPES = ['diseno_legado_entregado', 'diseno_sin_legado', 'diseno_informe_version', 'diseno_informe_disponible'];
const EVENT_23_TYPE = 'diseno_activado';
const EVENT_23_TITLE = 'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';
const ALL_TYPES = [...R3_TYPES, ...R2_TYPES, EVENT_23_TYPE];

/** The fixed synthetic rows assessment-delivery.spec.ts writes for the primary school's 2026 context. */
const deliveryId = (n: number) => `de110000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ── This run's invented things ──────────────────────────────────────────────────────────────────────────────────

const MARK = { e2e: 'diseno-2027-promesas' };
const EMAIL_PREFIX = 'e2e-d27p-';
/** Six small letters: the people's names end with it, so a search finds this run's people only. */
const RUN = Array.from(randomBytes(6), (b) => String.fromCharCode(97 + (b % 26))).join('');
const PASSWORD = `Promesas-${randomBytes(12).toString('base64url')}!a1`;

const COMMUNITY_ONE = 'd27e3000-0000-4000-8000-0000000000c1';
const COMMUNITY_TWO = 'd27e3000-0000-4000-8000-0000000000c2';

type PersonKey = 'irene' | 'bruno' | 'lucia' | 'raul' | 'teresa' | 'carla' | 'diego' | 'hugo';
const PEOPLE: Record<PersonKey, { first: string; school: number; community: string | null }> = {
  irene: { first: 'Irene', school: PRIMARY, community: COMMUNITY_ONE },
  bruno: { first: 'Bruno', school: PRIMARY, community: null },
  lucia: { first: 'Lucia', school: PRIMARY, community: null },
  raul: { first: 'Raul', school: PRIMARY, community: null },
  teresa: { first: 'Teresa', school: PRIMARY, community: null },
  carla: { first: 'Carla', school: PRIMARY, community: COMMUNITY_ONE },
  diego: { first: 'Diego', school: PRIMARY, community: COMMUNITY_TWO },
  hugo: { first: 'Hugo', school: SECONDARY, community: null },
};
const PERSON_KEYS = Object.keys(PEOPLE) as PersonKey[];
const isPersonKey = (who: string): who is PersonKey => (PERSON_KEYS as string[]).includes(who);
const lastNameOf = () => `Sintetica ${RUN}`;
const emailOf = (key: PersonKey) => `${EMAIL_PREFIX}${key}-${RUN}@example.com`;

/** The synthetic rubric: one template, one snapshot, one proceso, six prácticas (fixed ids). */
const RUBRIC_TEMPLATE_ID = 'd27e3000-0000-4000-8000-000000000101';
const RUBRIC_SNAPSHOT_ID = 'd27e3000-0000-4000-8000-000000000102';
const rubricModuleId = (n: number) => `d27e3000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const RUBRIC_NAME = 'Rúbrica sintética de promesas';
const PROCESO_NAME = 'Proceso sintético';
const PRACTICA_NAMES = [
  'Práctica sintética uno',
  'Práctica sintética dos',
  'Práctica sintética tres',
  'Práctica sintética cuatro',
  'Práctica sintética cinco',
  'Práctica sintética seis',
];

/** Invented texts. */
const INFORME_TITLE = 'Informe sintético del curso para promesas';
const AUTHOR = 'Autora Sintética Dos';
const WRITTEN_ON = '2026-11-30';
const COND_ONE = 'Una hora semanal de planificación conjunta';
const COND_TWO = 'La sala de computación los martes';
/** The first promesa's second condición (S12: two condiciones, two providers). */
const COND_ONE_B = 'El préstamo de los cuadernos de registro del ciclo';
const RETURN_REASON = 'Ajusta la evidencia para que se pueda observar en clases.';
const REVOKE_REASON = 'Cambió la planificación del semestre.';
const COMMENT_IRENE = 'Comentario sintético sobre el primer hito.';
const REPLY_MARTA = 'Respuesta sintética de la persona a cargo.';
const COMMENT_BRUNO = 'Comentario sintético de un colaborador.';

/** The form's and the promesa page's own words (components/gestor-nuevo/diseno/formulario/textos.ts, promesa/textos.ts). */
const GUARDADO = 'Guardado';
const SIN_CONTRAPARTE = 'Tu colegio aún no te ha asignado una contraparte';
const SIN_CONTRAPARTE_SIGUE =
  'Tu borrador queda guardado. Al guardarlo le avisamos al equipo directivo; cuando te asignen una contraparte, podrás proponer la promesa.';
const SIN_REGISTRO =
  'Este curso no tiene registro de esta práctica. Lee la descripción de cada nivel y elige dónde está hoy.';
const RUTA_SIN_REGISTRO = 'Este curso no tiene registro 2026. Lee la descripción de cada nivel para ver dónde está hoy.';
const REASON_REQUIRED = 'Escribe por qué revocas la promesa.';
/** The conversation's words while it reads its answer (conversacion/Conversacion.tsx `LoadingBlock`). */
const COMMENTS_LOADING = 'Cargando los comentarios';
const PROTECTED_SENTENCE = 'Aún no hay suficientes registros para mostrar esta práctica sin identificar a nadie.';

// ── The local stack, the database, the service client ───────────────────────────────────────────────────────────

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** The local stack's database as explicit fields (the rule of the two earlier Diseño 2027 specs). */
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

async function sql<T = Record<string, unknown>>(query: string, values: unknown[] = []): Promise<T[]> {
  const client = new pg.Client(assertLocalStack());
  await client.connect();
  try {
    return (await client.query(query, values)).rows as T[];
  } finally {
    await client.end();
  }
}

/** The service client of the local stack (accounts and the private bucket); the local-stack check comes first. */
function serviceClient() {
  assertLocalStack();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY must be set');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const BUCKET = 'diseno-informes';

// ── Arranging and reading ───────────────────────────────────────────────────────────────────────────────────────

/** The primary school's 2026 context: left as it is, or arranged exactly as release 2's spec does. */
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

/** The 2026 course of the primary school the docente is a cargo of (the course of the informe and of Marta's 2027). */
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

async function removeMarkedAssignments(): Promise<void> {
  await sql('DELETE FROM public.consultant_assignments WHERE assignment_data @> $1::jsonb', [JSON.stringify(MARK)]);
}

/** School scope, active, started a minute ago, no end (as release 2's spec inserts its own). */
async function insertMarkedAssignment(consultantId: string, assignedBy: string): Promise<void> {
  await sql(
    `INSERT INTO public.consultant_assignments
       (consultant_id, school_id, assigned_by, is_active, starts_at, ends_at, assignment_type, assignment_data,
        notification_sent)
     VALUES ($1::uuid, $2, $3::uuid, true, now() - interval '1 minute', NULL, 'monitoring', $4::jsonb, true)`,
    [consultantId, PRIMARY, assignedBy, JSON.stringify(MARK)]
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

async function switchOffBySql(): Promise<void> {
  await sql(
    `UPDATE public.diseno_school_switch SET enabled = false, disabled_at = now()
      WHERE school_id = ANY($1::int[]) AND enabled`,
    [FIXTURE_SCHOOLS]
  );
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

interface NoticeRow {
  event_no: number;
  event_type: string;
  occurrence: string;
  recipient: string;
  entitlement: string;
  channel: string;
  bell_status: string;
  idempotency_key: string | null;
}

async function r3Ledger(): Promise<NoticeRow[]> {
  return sql<NoticeRow>(
    `SELECT event_no, event_type, occurrence, recipient_id::text AS recipient, entitlement, channel, bell_status,
            idempotency_key
       FROM public.diseno_notice
      WHERE school_id = $1 AND event_type = ANY($2::text[])
      ORDER BY created_at, id`,
    [PRIMARY, R3_TYPES]
  );
}

/** The ledger row a writing route sent at once: waited for until its bell is created, then returned. */
async function noticeFor(what: string, match: (row: NoticeRow) => boolean): Promise<NoticeRow> {
  await expect
    .poll(async () => (await r3Ledger()).filter(match).map((r) => r.bell_status), { message: what, timeout: SERVER_WAIT })
    .toContain('created');
  const row = (await r3Ledger()).find((r) => match(r) && r.bell_status === 'created');
  if (!row) throw new Error(`${what}: no row`);
  return row;
}

async function bellTitle(user: string, key: string | null): Promise<string | null> {
  if (!key) return null;
  const [row] = await sql<{ title: string }>(
    'SELECT title FROM public.user_notifications WHERE user_id = $1 AND idempotency_key = $2',
    [user, key]
  );
  return row?.title ?? null;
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

async function courseYearOf(schoolYearId: string, courseKey: string): Promise<{ id: string; disposition: string; grade: number | null } | null> {
  const [row] = await sql<{ id: string; disposition: string; grade: number | null }>(
    `SELECT id::text AS id, disposition, grade_id AS grade FROM public.diseno_course_year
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

/** The course's 2027 diseño when an earlier run or spec already opened it; null on a fresh stack. */
async function existingDiseno(courseKey: string): Promise<{ id: string; grade: number | null } | null> {
  const [row] = await sql<{ id: string; grade: number | null }>(
    `SELECT d.id::text AS id, cy.grade_id AS grade FROM public.diseno d
       JOIN public.diseno_course_year cy ON cy.id = d.course_year_id
      WHERE d.school_id = $1 AND d.year = $2 AND cy.legacy_course_key = $3::uuid`,
    [PRIMARY, DESIGN_YEAR, courseKey]
  );
  return row ?? null;
}

/** Informes of the primary school's 2026 for the course and the school vías with a current version. */
async function currentInformes(courseKey: string): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT id::text AS id FROM public.diseno_informe
      WHERE school_id = $1 AND year = $2 AND current_version_no IS NOT NULL
        AND (legacy_course_key = $3::uuid OR subject_kind = 'via') ORDER BY 1`,
    [PRIMARY, INFORME_YEAR, courseKey]
  );
  return rows.map((r) => r.id);
}

interface PromesaRow {
  state: string;
  round: number;
  deleted: boolean;
  nivel_partida: number | null;
  nivel_prometido: number | null;
  fecha: string | null;
  evidencia: string | null;
  hitos: number;
  providers: string[];
}

async function promesaRow(id: string): Promise<PromesaRow | null> {
  const [row] = await sql<PromesaRow>(
    `SELECT p.state, p.proposal_round AS round, (p.deleted_at IS NOT NULL) AS deleted, p.nivel_partida,
            t.nivel_prometido, t.fecha::text AS fecha, t.evidencia,
            (SELECT count(*)::int FROM public.diseno_hito h
              WHERE h.terms_id = t.id AND h.removed_at IS NULL AND h.nombre IS NOT NULL AND h.mes_inicio IS NOT NULL
                AND h.fecha_fin IS NOT NULL AND h.evidencia IS NOT NULL) AS hitos,
            (SELECT coalesce(array_agg(c.provider_id::text ORDER BY c.created_at), '{}'::text[])
               FROM public.diseno_condicion c
              WHERE c.terms_id = t.id AND c.removed_at IS NULL AND c.provider_id IS NOT NULL) AS providers
       FROM public.diseno_promesa p
       LEFT JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
      WHERE p.id = $1::uuid`,
    [id]
  );
  return row ?? null;
}

async function condicionOf(promesaId: string): Promise<{ id: string; answer: string }> {
  const [row] = await sql<{ id: string; answer: string }>(
    `SELECT c.id::text AS id, c.answer FROM public.diseno_condicion c
       JOIN public.diseno_promesa p ON p.id = c.promesa_id AND p.current_terms_id = c.terms_id
      WHERE c.promesa_id = $1::uuid AND c.removed_at IS NULL ORDER BY c.created_at LIMIT 1`,
    [promesaId]
  );
  if (!row) throw new Error('the promesa has no condición');
  return row;
}

/** Every condición of the promesa's current terms with its provider (no order is relied on: one save may write several). */
async function condicionesOf(promesaId: string): Promise<{ id: string; answer: string | null; provider: string | null }[]> {
  return sql<{ id: string; answer: string | null; provider: string | null }>(
    `SELECT c.id::text AS id, c.answer, c.provider_id::text AS provider FROM public.diseno_condicion c
       JOIN public.diseno_promesa p ON p.id = c.promesa_id AND p.current_terms_id = c.terms_id
      WHERE c.promesa_id = $1::uuid AND c.removed_at IS NULL`,
    [promesaId]
  );
}

/** The drafts the board counts for the diseño, said as the board says them (tableros/textos.ts `stateWord`). */
async function draftsWords(disenoId: string): Promise<string> {
  const [{ n }] = await sql<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.diseno_promesa WHERE diseno_id = $1::uuid AND state = 'borrador' AND deleted_at IS NULL`,
    [disenoId]
  );
  return n === 1 ? '1 borrador' : `${n} borradores`;
}

// ── The invented people, communities and rubric ─────────────────────────────────────────────────────────────────

async function createPerson(key: PersonKey): Promise<string> {
  const created = await serviceClient().auth.admin.createUser({
    email: emailOf(key),
    password: PASSWORD,
    email_confirm: true,
    user_metadata: MARK,
  });
  if (created.error) throw new Error(`createUser(${key}): ${created.error.message}`);
  const id = created.data.user.id;
  const first = PEOPLE[key].first;
  await sql(
    `INSERT INTO public.profiles
       (id, email, name, first_name, last_name, must_change_password, approval_status, can_run_qa_tests, learning_preferences)
     VALUES ($1::uuid, $2, $3, $4, $5, false, 'approved', false, '{}'::jsonb)
     ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name, must_change_password = false, approval_status = 'approved'`,
    [id, emailOf(key), `${first} ${lastNameOf()}`, first, lastNameOf()]
  );
  await sql(
    `INSERT INTO public.user_roles (user_id, role_type, is_active, school_id, community_id)
     VALUES ($1::uuid, 'docente', true, $2, $3::uuid)`,
    [id, PEOPLE[key].school, PEOPLE[key].community]
  );
  return id;
}

/** Every invented account of this spec (this run's and any an earlier run left), with its rows. */
async function removePeople(): Promise<void> {
  const rows = await sql<{ id: string }>('SELECT id::text AS id FROM auth.users WHERE email LIKE $1', [`${EMAIL_PREFIX}%@example.com`]);
  const failures: string[] = [];
  for (const { id } of rows) {
    for (const query of [
      'DELETE FROM public.user_notifications WHERE user_id = $1::uuid',
      'DELETE FROM public.user_notification_category_prefs WHERE user_id = $1::uuid',
      'DELETE FROM public.user_roles WHERE user_id = $1::uuid',
      'DELETE FROM public.profiles WHERE id = $1::uuid',
    ]) {
      try {
        await sql(query, [id]);
      } catch (error) {
        failures.push(`${query}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const { error } = await serviceClient().auth.admin.deleteUser(id);
    if (error) failures.push(`deleteUser: ${error.message}`);
  }
  if (failures.length > 0) throw new Error(failures.join('; '));
}

async function removeMartaRoles(marta: string): Promise<void> {
  await sql('DELETE FROM public.user_roles WHERE user_id = $1::uuid AND community_id = ANY($2::uuid[])', [
    marta,
    [COMMUNITY_ONE, COMMUNITY_TWO],
  ]);
}

/** The two communities, with the primary school's generation when it has one (the school asks for it). */
async function arrangeCommunities(): Promise<void> {
  for (const [id, name] of [
    [COMMUNITY_ONE, 'Comunidad Sintetica Promesas Uno'],
    [COMMUNITY_TWO, 'Comunidad Sintetica Promesas Dos'],
  ]) {
    await sql(
      `INSERT INTO public.growth_communities (id, school_id, generation_id, name, description)
       SELECT $1::uuid, $2, (SELECT g.id FROM public.generations g WHERE g.school_id = $2 ORDER BY g.id LIMIT 1), $3, $4
       ON CONFLICT (id) DO NOTHING`,
      [id, PRIMARY, name, JSON.stringify(MARK)]
    );
  }
}

async function removeCommunities(): Promise<void> {
  await sql('DELETE FROM public.user_roles WHERE community_id = ANY($1::uuid[])', [[COMMUNITY_ONE, COMMUNITY_TWO]]);
  await sql('DELETE FROM public.growth_communities WHERE id = ANY($1::uuid[])', [[COMMUNITY_ONE, COMMUNITY_TWO]]);
}

function rubricSnapshot(area: string) {
  return {
    template: { name: RUBRIC_NAME, area },
    objectives: [
      {
        name: PROCESO_NAME,
        display_order: 1,
        modules: PRACTICA_NAMES.map((name, i) => ({
          id: rubricModuleId(i + 1),
          name,
          display_order: i + 1,
          indicators: [
            {
              name: 'Indicador sintético',
              category: 'profundidad',
              display_order: 1,
              level_0_descriptor: 'Aún no ocurre en el curso.',
              level_1_descriptor: 'Ocurre a veces, por iniciativa de una persona.',
              level_2_descriptor: 'Ocurre con frecuencia en algunas asignaturas.',
              level_3_descriptor: 'Ocurre de forma regular en casi todas las asignaturas.',
              level_4_descriptor: 'Ocurre siempre y el curso lo sostiene por sí mismo.',
            },
          ],
        })),
      },
    ],
  };
}

async function removeRubric(): Promise<void> {
  await sql('DELETE FROM public.assessment_instances WHERE template_snapshot_id = $1::uuid', [RUBRIC_SNAPSHOT_ID]);
  await sql('DELETE FROM public.assessment_template_snapshots WHERE template_id = $1::uuid', [RUBRIC_TEMPLATE_ID]);
  await sql('DELETE FROM public.assessment_templates WHERE id = $1::uuid', [RUBRIC_TEMPLATE_ID]);
}

/**
 * A course vía whose ruta can rest on the synthetic rubric: one the diseño has no basis for yet (or whose basis is
 * already this rubric's snapshot) and for which no other published rubric of the grade exists.
 */
async function chooseRubricArea(disenoId: string | null, grade: number | null, courseKey: string): Promise<string> {
  const areas = await sql<{ area: string }>(
    `SELECT r.area FROM public.ab_via_assignment_rules r WHERE r.target = 'course_docente'
      ORDER BY COALESCE(array_position(ARRAY['personalizacion', 'aprendizaje', 'evaluacion', 'trabajo_docente',
                                             'familias']::text[], r.area), 99), r.area`
  );
  const basis = disenoId
    ? await sql<{ area: string; snapshot: string }>(
        'SELECT area, template_snapshot_id::text AS snapshot FROM public.diseno_ruta_basis WHERE diseno_id = $1::uuid',
        [disenoId]
      )
    : [];
  for (const { area } of areas) {
    const fixed = basis.find((b) => b.area === area);
    if (fixed) {
      if (fixed.snapshot === RUBRIC_SNAPSHOT_ID) return area;
      continue;
    }
    const [{ n }] = await sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.assessment_templates t
        WHERE t.status = 'published' AND t.is_archived IS NOT TRUE AND t.area = $1
          AND t.grade_id IS NOT DISTINCT FROM $2::int AND t.id <> $3::uuid`,
      [area, grade, RUBRIC_TEMPLATE_ID]
    );
    // A completed registro of the course for the vía would be the ruta's basis instead (diseno_ruta_basis_fix).
    const [{ r }] = await sql<{ r: number }>(
      `SELECT count(*)::int AS r FROM public.assessment_instances i
         JOIN public.assessment_template_snapshots s ON s.id = i.template_snapshot_id
         JOIN public.assessment_templates t ON t.id = s.template_id
        WHERE i.status = 'completed' AND i.course_structure_id = $1::uuid AND t.area = $2`,
      [courseKey, area]
    );
    if (n === 0 && r === 0) return area;
  }
  throw new Error('no course vía of the 2027 diseño is free for the synthetic rubric');
}

async function arrangeRubric(courseKey: string): Promise<{ area: string; grade: number | null }> {
  const diseno = await existingDiseno(courseKey);
  const [course] = await sql<{ grade: number | null }>(
    'SELECT grade_id AS grade FROM public.school_course_structure WHERE id = $1::uuid',
    [courseKey]
  );
  const grade = diseno ? diseno.grade : course?.grade ?? null;
  const area = await chooseRubricArea(diseno?.id ?? null, grade, courseKey);
  await sql(
    `INSERT INTO public.assessment_templates (id, area, version, name, status, is_archived, grade_id)
     VALUES ($1::uuid, $2, '1.0', $3, 'draft', false, $4)`,
    [RUBRIC_TEMPLATE_ID, area, RUBRIC_NAME, grade]
  );
  await sql(
    `INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data)
     VALUES ($1::uuid, $2::uuid, '1.0', $3::jsonb)`,
    [RUBRIC_SNAPSHOT_ID, RUBRIC_TEMPLATE_ID, JSON.stringify(rubricSnapshot(area))]
  );
  await sql("UPDATE public.assessment_templates SET status = 'published' WHERE id = $1::uuid", [RUBRIC_TEMPLATE_ID]);
  return { area, grade };
}

// ── The files the test makes ────────────────────────────────────────────────────────────────────────────────────

const PDF_STREAM_MIN_BYTES = 70 * 1024;
const PDF_FILLER = '% relleno para que el archivo no sea diminuto\n';

/** A real one-page PDF of about 70 KB (as release 2's spec makes them). */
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

const PAGE_IDS = ['diseno-inicio', 'curso', 'promesa', 'formulario-promesa', 'colegio-tablero', 'colegio-elegir', 'comunidad-tablero'];

async function expectNotFound(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), `${path} must be not found`).toBe(404);
  await expect(page.getByText(NOT_FOUND_TEXT)).toBeVisible();
  for (const id of PAGE_IDS) await expect(page.getByTestId(id)).toHaveCount(0);
}

async function expectRouteNotFound(response: { status(): number; json(): Promise<unknown> }, what: string): Promise<void> {
  expect(response.status(), what).toBe(404);
  expect(await response.json(), what).toEqual(NOT_FOUND_BODY);
}

/**
 * The menu as the sidebar asks it on an ordinary page: the menu route answers 404 and the sidebar holds none of the
 * three entries. The sidebar reads that body only on 200, so only its status is read here.
 */
async function expectNoMenuEntries(page: Page): Promise<void> {
  const menu = answer(page, MENU_API);
  await page.goto('/dashboard');
  expect((await menu).status(), `GET ${MENU_API} from the sidebar`).toBe(404);
  const sidebar = page.getByTestId('global-sidebar');
  for (const href of [HOME_PATH, COMUNIDAD_PATH, COLEGIO_PATH]) await expect(sidebar.locator(`a[href="${href}"]`)).toHaveCount(0);
  for (const label of ['Diseño 2027', 'Diseño 2027 de mi comunidad', 'Diseño 2027 del colegio']) {
    await expect(sidebar.getByText(label, { exact: true })).toHaveCount(0);
  }
  await expectRouteNotFound(await page.request.get(MENU_API), `GET ${MENU_API}`);
}

/** Release 3's route families, read with GET (each has one; the ids may be made up). */
function release3Reads(disenoId: string, promesaId: string): string[] {
  return [
    peopleApi(disenoId),
    `${peopleApi(disenoId)}/buscar?q=ab`,
    commentsApi(disenoId),
    `${commentsApi(disenoId)}?promesa=${promesaId}`,
    contraparteApi(disenoId),
    rutaApi(disenoId),
    coursePromesasApi(disenoId),
    `${coursePromesasApi(disenoId)}?formulario=1`,
    promesaApi(promesaId),
    `${CONTRAPARTES_API}?year=${DESIGN_YEAR}`,
    `${CONTRAPARTES_API}/candidatos?realizador=${randomUUID()}&year=${DESIGN_YEAR}`,
    '/api/diseno/comunidad',
    `/api/diseno/colegio?schoolId=${PRIMARY}&year=${DESIGN_YEAR}`,
    `/api/diseno/informe-combinado/colegio?schoolId=${PRIMARY}&year=${REGISTROS_YEAR}`,
    `/api/diseno/informe-combinado/comunidad?schoolId=${PRIMARY}&communityId=${COMMUNITY_ONE}&year=${REGISTROS_YEAR}`,
    `/api/diseno/informe-combinado/comunidades?schoolId=${PRIMARY}`,
    `/api/diseno/informe-combinado/pdf?ambito=colegio&schoolId=${PRIMARY}&year=${REGISTROS_YEAR}`,
  ];
}

/** Test 1 and test 16: no page, no menu entry and no route of release 3, with well-formed bodies on the writes. */
async function expectReleaseOff(page: Page, who: string, disenoId: string, promesaId: string, commentId: string): Promise<void> {
  await expectNotFound(page, COMUNIDAD_PATH);
  await expectNotFound(page, COLEGIO_PATH);
  await expectNotFound(page, COLEGIO_BOARD);
  await expectNotFound(page, promesaPath(promesaId));
  await expectNotFound(page, formPath(disenoId));
  await expectNoMenuEntries(page);
  for (const path of release3Reads(disenoId, promesaId)) {
    await expectRouteNotFound(await page.request.get(path), `${who}: GET ${path}`);
  }
  const writes: [string, () => Promise<{ status(): number; json(): Promise<unknown> }>][] = [
    [
      'POST the act route',
      () =>
        page.request.post(actApi(promesaId), {
          data: { act: 'proponer', expectedState: 'borrador', expectedRound: 0, expectedTermsId: null, expectedRevision: 1 },
        }),
    ],
    ['PUT the promesa', () => page.request.put(promesaApi(promesaId), { data: { expectedState: 'borrador', expectedRevision: 1, fields: {} } })],
    ['POST a promesa', () => page.request.post(coursePromesasApi(disenoId), { data: { fields: { practica_key: 'x:y' } } })],
    ['POST people', () => page.request.post(peopleApi(disenoId), { data: { personIds: [randomUUID()] } })],
    ['POST a comment', () => page.request.post(commentsApi(disenoId), { data: { body: 'Comentario sintético' } })],
    ['PATCH a comment', () => page.request.patch(commentApi(commentId), { data: { body: 'Comentario sintético' } })],
    ['POST resolver', () => page.request.post(`${commentApi(commentId)}/resolver`)],
    ['POST the contraparte', () => page.request.post(contraparteApi(disenoId), { data: { personId: randomUUID() } })],
    [
      'POST a contraparte assignment',
      () => page.request.post(CONTRAPARTES_API, { data: { year: DESIGN_YEAR, realizadorId: randomUUID(), contraparteId: null } }),
    ],
  ];
  for (const [what, send] of writes) await expectRouteNotFound(await send(), `${who}: ${what}`);
}

/** The admin switches the primary school on or off on «Legados», through its dialog (as the earlier specs do). */
async function switchPrimary(admin: Page, on: boolean): Promise<void> {
  const list = answer(admin, LEGADOS_API);
  await admin.goto(LEGADOS_PATH);
  expect((await list).status(), `GET ${LEGADOS_API}`).toBe(200);
  const row = admin.locator(`[data-testid="legados-fila"][data-school-id="${PRIMARY}"]`);
  const toggle = admin.getByRole('switch', { name: `Diseño 2027 en ${E2E_SCHOOL.name}`, exact: true });
  await expect(toggle).toBeVisible();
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

/** A field of the kit's `Field` by its role and accessible name (the required star stays out of the name). */
const textField = (scope: Locator, name: string) => scope.getByRole('textbox', { name, exact: true });

interface LoadAnswer {
  informeId: string;
  versionId: string;
  versionNo: number;
}

/** «Cargar informe» on the course's row of «Legados», as the admin, until the row says «Entregado». */
async function loadCourseInforme(admin: Page, courseKey: string): Promise<LoadAnswer> {
  expect((await admin.goto(SCHOOL_LEGADOS_PATH))?.status()).toBe(200);
  await expect(admin.getByTestId('legados-colegio')).toBeVisible();
  const row = admin.locator(`[data-testid="legado-fila"][data-subject="course:${courseKey}"]`);
  await expect(row.getByTestId('legado-estado')).toHaveText('Sin legado');
  const proposal = answer(admin, PROPOSAL_API);
  await row.getByRole('button', { name: 'Cargar informe', exact: true }).click();
  const dialog = admin.getByTestId('cargar-informe');
  await expect(dialog).toBeVisible();
  const heading = dialog.getByRole('heading', { name: /^Cargar informe · / });
  await expect(heading).toBeVisible();
  const label = ((await heading.textContent()) ?? '').trim().slice('Cargar informe · '.length);
  expect((await proposal).status(), `GET ${PROPOSAL_API}`).toBe(200);
  await expect(dialog.getByTestId('cargar-registros')).toBeVisible();
  await textField(dialog, 'Título').fill(INFORME_TITLE);
  const whole = dialog.getByRole('checkbox', { name: 'Todo el curso', exact: true });
  await whole.check();
  await expect(whole).toBeChecked();
  await textField(dialog, 'Autor 1').fill(AUTHOR);
  await textField(dialog, 'Fecha en que se escribió').fill(WRITTEN_ON);
  const file = { name: 'informe-promesas.pdf', mimeType: 'application/pdf', buffer: makePdf('Informe sintetico para promesas') };
  await dialog.getByTestId('cargar-archivo').setInputFiles(file);
  await expect(dialog.getByTestId('cargar-archivo-elegido')).toContainText(file.name);
  const loaded = answer(admin, INFORMES_API, 'POST');
  const relist = answer(admin, SCHOOL_LEGADOS_API);
  await dialog.getByTestId('cargar-enviar').click();
  const response = await loaded;
  expect(response.status(), `POST ${INFORMES_API}`).toBe(200);
  // CargarInforme `enviar` reads this body on every status.
  const body = (await response.json()) as LoadAnswer;
  expect((await relist).status(), `GET ${SCHOOL_LEGADOS_API}`).toBe(200);
  await expect(dialog).toHaveCount(0);
  await expect(admin.getByTestId('legados-colegio-hecho')).toHaveText(`Se cargó la versión ${body.versionNo} del informe de ${label}.`);
  await expect(row.getByTestId('legado-estado')).toContainText('Entregado');
  return body;
}

async function expectNoSideways(page: Page, what: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
      message: `${what}: no sideways scroll at 390 px`,
    })
    .toBeLessThanOrEqual(0);
}

const PHONE = { width: 390, height: 844 };

// ── Promesas: the form, the view, the acts ──────────────────────────────────────────────────────────────────────

interface RutaPractica {
  practicaKey: string;
  practicaName: string;
  nivelRegistro: number | null;
  ocupada: boolean;
}

interface RutaAnswer {
  sinRegistro: boolean;
  vias: { area: string; viaName: string; procesos: { procesoName: string | null; practicas: RutaPractica[] }[] }[];
}

/** The promesa's id once the form's first save has given the address its `?promesa=`. */
async function promesaIdFromUrl(page: Page): Promise<string> {
  await expect(page).toHaveURL(/[?&]promesa=[0-9a-f-]{36}/, { timeout: SERVER_WAIT });
  const id = new URL(page.url()).searchParams.get('promesa');
  if (!id) throw new Error('the address has no promesa');
  return id;
}

/** «Guardar borrador», then what the screen shows once the save has ended (Resumen `statusText` with its mark). */
async function saveDraft(page: Page): Promise<void> {
  await page.getByTestId('guardar-borrador').click();
  const estado = page.getByTestId('estado-guardado');
  await expect(estado).toHaveText(GUARDADO, { timeout: SERVER_WAIT });
  await expect(estado.locator('svg')).toHaveCount(1);
  await expect(page.getByTestId('guardar-borrador')).toBeEnabled();
}

interface DraftInput {
  partida: number;
  prometido: number;
  fecha: string;
  evidencia: string;
  condicion: { texto: string; providerName: string } | null;
  hito: { nombre: string; mes: string; fin: string; evidencia: string };
}

/** Cards 2 to 5 of a new promesa whose práctica is chosen; answers the promesa's id. */
async function fillNewDraft(page: Page, draft: DraftInput): Promise<string> {
  const form = page.getByTestId('formulario-promesa');
  const niveles = form.getByTestId('tarjeta-2');
  await niveles.locator(`[data-testid="partida-opcion"][data-nivel="${draft.partida}"]`).getByRole('radio').check();
  const promesaId = await promesaIdFromUrl(page);
  await niveles.locator(`[data-testid="prometido-opcion"][data-nivel="${draft.prometido}"]`).getByRole('radio').check();
  await form.getByTestId('campo-fecha').fill(draft.fecha);
  await form.getByTestId('campo-evidencia').fill(draft.evidencia);
  if (draft.condicion) {
    const card = form.getByTestId('tarjeta-4');
    await card.getByTestId('condicion-agregar').click();
    const item = card.getByTestId('condicion').last();
    await item.getByTestId('condicion-texto').fill(draft.condicion.texto);
    await item.getByTestId('condicion-buscar-campo').fill(draft.condicion.providerName);
    await item.getByTestId('condicion-buscar-persona').filter({ hasText: draft.condicion.providerName }).click();
    await expect(item.getByTestId('condicion-persona-nombre')).toHaveText(draft.condicion.providerName);
  }
  const card5 = form.getByTestId('tarjeta-5');
  await card5.getByTestId('hito-agregar').click();
  const hito = card5.getByTestId('hito').last();
  await hito.getByTestId('hito-nombre').fill(draft.hito.nombre);
  await hito.getByTestId('hito-mes').fill(draft.hito.mes);
  await hito.getByTestId('hito-fin').fill(draft.hito.fin);
  await hito.getByTestId('hito-evidencia').fill(draft.hito.evidencia);
  await saveDraft(page);
  return promesaId;
}

/** «+ Agregar condición» on card 4 of an open draft: one more condición, its text and the person who gives it. */
async function addCondicion(page: Page, condicion: { texto: string; providerName: string }): Promise<void> {
  const card = page.getByTestId('formulario-promesa').getByTestId('tarjeta-4');
  const before = await card.getByTestId('condicion').count();
  await card.getByTestId('condicion-agregar').click();
  await expect(card.getByTestId('condicion')).toHaveCount(before + 1);
  const item = card.getByTestId('condicion').last();
  await item.getByTestId('condicion-texto').fill(condicion.texto);
  await item.getByTestId('condicion-buscar-campo').fill(condicion.providerName);
  await item.getByTestId('condicion-buscar-persona').filter({ hasText: condicion.providerName }).click();
  await expect(item.getByTestId('condicion-persona-nombre')).toHaveText(condicion.providerName);
}

interface ViewMeta {
  state: string;
  proposal_round: number;
  terms_id: string | null;
  revision: number;
}

/** The promesa's view as the person reads it (own request); null when the route answers anything but 200. */
async function viewOf(page: Page, promesaId: string): Promise<ViewMeta | null> {
  const response = await page.request.get(promesaApi(promesaId));
  if (response.status() !== 200) return null;
  return (await response.json()) as ViewMeta;
}

/** The act body the page itself sends (lib/diseno/promesas/client.ts `actBody`), from a view. */
function actBody(view: ViewMeta, act: string, extra: Record<string, unknown> = {}) {
  return {
    act,
    expectedState: view.state,
    expectedRound: view.proposal_round,
    expectedTermsId: view.terms_id,
    expectedRevision: view.revision,
    ...extra,
  };
}

/** Clean-up only: closes every open promesa of the diseño through the act route, as the person a cargo. */
async function closeOpenPromesas(marta: Page, disenoId: string): Promise<void> {
  const open = () =>
    sql<{ id: string; state: string }>(
      `SELECT id::text AS id, state FROM public.diseno_promesa
        WHERE diseno_id = $1::uuid AND deleted_at IS NULL AND state IN ('borrador', 'propuesta', 'devuelta', 'prometida')
        ORDER BY created_at`,
      [disenoId]
    );
  const act = async (id: string, name: string, extra: Record<string, unknown> = {}) => {
    const view = await viewOf(marta, id);
    if (!view) throw new Error(`the person a cargo cannot read promesa ${id}`);
    const response = await marta.request.post(actApi(id), { data: actBody(view, name, extra) });
    expect(response.status(), `${name} on ${id}`).toBe(200);
  };
  for (const promesa of await open()) {
    if (promesa.state === 'prometida') {
      await act(promesa.id, 'revocar', { reason: 'Cierre sintético de la prueba.' });
      continue;
    }
    if (promesa.state !== 'borrador') await act(promesa.id, 'retirar');
    await act(promesa.id, 'eliminar');
  }
  expect(await open(), 'every open promesa of the diseño is closed').toEqual([]);
}

/** R4's controls (avances, closing a hito, renegotiating, declaring, reclamo): the course page draws none of them. */
async function expectNoRelease4(page: Page, what: string): Promise<void> {
  const r4 = /avance|cerrar (el )?hito|renegoci|cumplimiento|reclam|satisfac|reconoc|reparaci|gantt/i;
  await expect(page.getByRole('button', { name: r4 }), `${what}: no release 4 button`).toHaveCount(0);
  await expect(page.getByRole('link', { name: r4 }), `${what}: no release 4 link`).toHaveCount(0);
}

test.describe('Diseño 2027, release 3: making promesas', () => {
  test.describe.configure({ mode: 'serial' });

  const sessions = new Map<string, { context: BrowserContext; page: Page }>();
  const states = new Map<FixtureKey, string>();

  async function stateOf(browser: Browser, key: FixtureKey): Promise<string> {
    const known = states.get(key);
    if (known) return known;
    const file = await ensureStorageState(browser, key);
    states.set(key, file);
    return file;
  }

  async function signIn(browser: Browser, key: PersonKey, viewport?: { width: number; height: number }): Promise<{ context: BrowserContext; page: Page }> {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...(viewport ? { viewport } : {}) });
    const page = await context.newPage();
    try {
      await page.goto('/login');
      await page.getByPlaceholder('tu@email.com').fill(emailOf(key));
      await page.locator('input[type="password"]').fill(PASSWORD);
      await page.getByRole('button', { name: /iniciar sesión/i }).click();
      await expect(page).toHaveURL(/\/dashboard(\?|$)/, { timeout: 60_000 });
    } catch (error) {
      await context.close();
      throw error;
    }
    return { context, page };
  }

  async function openFixture(browser: Browser, key: FixtureKey, viewport?: { width: number; height: number }) {
    const context = await browser.newContext({ storageState: await stateOf(browser, key), ...(viewport ? { viewport } : {}) });
    return { context, page: await context.newPage() };
  }

  async function open(browser: Browser, who: FixtureKey | PersonKey, name: string, viewport?: { width: number; height: number }): Promise<Page> {
    const known = sessions.get(name);
    if (known) return known.page;
    const session = isPersonKey(who) ? await signIn(browser, who, viewport) : await openFixture(browser, who, viewport);
    sessions.set(name, session);
    return session.page;
  }

  /** A fixture's signed-in page, or an invented person's (signed in through the login form once). */
  const as = (browser: Browser, who: FixtureKey | PersonKey) => open(browser, who, who);
  const onPhone = (browser: Browser, who: FixtureKey | PersonKey) => open(browser, who, `${who}:phone`, PHONE);

  let ids: Record<'admin' | 'directivo' | 'docente' | 'marta' | 'consultor' | 'other', string>;
  const pid = {} as Record<PersonKey, string>;
  const names = {} as Record<PersonKey | 'marta', string>;
  let courseKey = '';
  let runStart = '';
  let rubric: { area: string; grade: number | null } = { area: '', grade: null };
  let schoolYearId = '';
  let courseYearId = '';
  let diseno: { id: string; label: string } = { id: '', label: '' };
  /** The course as the screens and the notices say it («5° A»; a label with no grade stem stays as it is). */
  let short = '';
  let informe: LoadAnswer | null = null;
  let ruta: RutaAnswer | null = null;
  /** Three prácticas of the synthetic rubric that have no open promesa, for the three promesas of this run. */
  let practicas: RutaPractica[] = [];
  let p1 = '';
  let p2 = '';
  let p3 = '';
  let ireneComment = '';
  let brunoComment = '';

  test.beforeAll(async () => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    ids = {
      admin: await userId('admin'),
      directivo: await userId('directivo'),
      docente: await userId('docente'),
      marta: await userId('inactiveConsultor'),
      consultor: await userId('consultorAssigned'),
      other: await userId('consultorOtherSchool'),
    };
    // What a failed earlier run may have left.
    await removeMarkedAssignments();
    await switchOffBySql();
    await removeNotices(ALL_TYPES);
    await removePeople();
    await removeMartaRoles(ids.marta);
    await removeCommunities();
    await removeRubric();

    const context = await ensure2026Context(ids.docente);
    courseKey = await courseKeyOf(ids.docente);
    rubric = await arrangeRubric(courseKey);
    await arrangeCommunities();
    for (const key of PERSON_KEYS) {
      pid[key] = await createPerson(key);
      names[key] = await personName(pid[key]);
    }
    await sql(
      `INSERT INTO public.user_roles (user_id, role_type, is_active, school_id, community_id)
       VALUES ($1::uuid, 'docente', true, $2, $3::uuid)`,
      [ids.marta, PRIMARY, COMMUNITY_ONE]
    );
    names.marta = await personName(ids.marta);
    await insertMarkedAssignment(ids.consultor, ids.admin);
    const [{ now }] = await sql<{ now: string }>("SELECT (now() - interval '1 second')::text AS now");
    runStart = now;
    test.info().annotations.push({ type: 'diseno-2027-2026-context', description: context });
    test.info().annotations.push({ type: 'diseno-2027-rubric-area', description: rubric.area });
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const steps: (() => Promise<unknown>)[] = [
      async () => {
        // A run that stopped half-way: its open promesas and the course informe are closed while the school is on.
        if (!(await switchStates())[PRIMARY] || !diseno.id) return;
        await closeOpenPromesas(await as(browser, 'inactiveConsultor'), diseno.id);
      },
      async () => {
        if (!(await switchStates())[PRIMARY] || !courseKey) return;
        const admin = await as(browser, 'admin');
        for (const informeId of await currentInformes(courseKey)) {
          const withdrawn = await admin.request.post(withdrawAddress(informeId), { data: { reason: 'Retiro sintético al terminar la prueba' } });
          expect(withdrawn.status(), 'withdrawing the course informe').toBe(200);
        }
      },
      switchOffBySql,
      () => removeNotices(ALL_TYPES),
      async () => {
        if (!runStart) return;
        // Stored files of this run's uploads that no current version uses, and the pieces of those uploads.
        const uploads = await sql<{ id: string; name: string | null; current: boolean }>(
          `SELECT u.id::text AS id, u.object_name AS name,
                  EXISTS (SELECT 1 FROM public.diseno_informe_version v JOIN public.diseno_informe i ON i.id = v.informe_id
                           WHERE v.upload_id = u.id AND i.current_version_no = v.version_no) AS current
             FROM public.diseno_informe_upload u
            WHERE u.school_id = $1 AND u.uploaded_by_key = $2::uuid AND u.created_at >= $3::timestamptz`,
          [PRIMARY, ids.admin, runStart]
        );
        const objects: string[] = [];
        for (const upload of uploads) {
          if (upload.name && !upload.current) objects.push(upload.name);
          for (const piece of ['inicio', '0', '1', '2', '3', '4', '5']) objects.push(`partes/${ids.admin}/${PRIMARY}/${upload.id}/${piece}`);
        }
        if (objects.length > 0) {
          const { error } = await serviceClient().storage.from(BUCKET).remove(objects);
          if (error) throw new Error(`bucket clean-up: ${error.message}`);
        }
      },
      () =>
        runStart
          ? sql(
              `DELETE FROM public.diseno_informe_upload u
                WHERE u.school_id = $1 AND u.created_at >= $2::timestamptz AND u.status = 'validated'
                  AND u.uploaded_by_key = $3::uuid
                  AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_version v WHERE v.upload_id = u.id)`,
              [PRIMARY, runStart, ids.admin]
            )
          : Promise.resolve(),
      removeMarkedAssignments,
      removePeople,
      () => (ids ? removeMartaRoles(ids.marta) : Promise.resolve()),
      removeCommunities,
      removeRubric,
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

  test('S20 off: no board, no promesa page, no form, no menu entry and no route of release 3', async ({ browser }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    // Use a signed-in director of the other school as the unknown-page control.
    const outsider = await as(browser, 'directivoSecondary');
    await expectNotFound(outsider, promesaPath(randomUUID()));
    await expectNotFound(outsider, HOME_PATH);
    for (const path of ['05.mp4', '05.webm', '05.vtt']) {
      await expectRouteNotFound(await outsider.request.get('/api/diseno/guias/' + path), 'guides unavailable with Diseño off');
    }
    // The course's real diseño when an earlier run opened it, else a made-up one: the answer is the same.
    const disenoId = (await existingDiseno(courseKey))?.id ?? randomUUID();
    for (const key of ['inactiveConsultor', 'directivo', 'consultorAssigned'] as const) {
      await expectReleaseOff(await as(browser, key), key, disenoId, randomUUID(), randomUUID());
    }
  });

  test('the ground: the school on, 2027 confirmed with Marta a cargo, the informe delivered, the ruta on the synthetic rubric', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const admin = await as(browser, 'admin');
    await switchPrimary(admin, true);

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
    expect(courseYear!.grade, 'the synthetic rubric is for the course\'s grade').toBe(rubric.grade);
    courseYearId = courseYear!.id;
    if ((await activePersonOf(courseYearId)) !== ids.marta) {
      await post('assign', { school_year_id: schoolYearId, course_year_id: courseYearId, person_id: ids.marta });
    }
    if ((await yearRow())!.status !== 'confirmed') await post('confirm', { school_year_id: schoolYearId });
    expect(await yearRow()).toMatchObject({ status: 'confirmed', stage_confirmed: true });
    expect(await activePersonOf(courseYearId)).toBe(ids.marta);
    diseno = (await disenoOf(courseYearId))!;
    expect(diseno, 'the course\'s diseño').not.toBeNull();
    short = subjectShortLabel(diseno.label, 'course');

    // The vía of the synthetic rubric has no ruta yet, or this rubric's.
    const basis = await sql<{ snapshot: string }>(
      'SELECT template_snapshot_id::text AS snapshot FROM public.diseno_ruta_basis WHERE diseno_id = $1::uuid AND area = $2',
      [diseno.id, rubric.area]
    );
    for (const b of basis) expect(b.snapshot, 'the vía rests on the synthetic rubric').toBe(RUBRIC_SNAPSHOT_ID);

    // What a failed earlier run left open is closed, through the act route as the person a cargo.
    const marta = await as(browser, 'inactiveConsultor');
    await closeOpenPromesas(marta, diseno.id);

    // The informe: an earlier current version withdrawn through the product's route, then loaded on «Legados».
    for (const informeId of await currentInformes(courseKey)) {
      const withdrawn = await admin.request.post(withdrawAddress(informeId), { data: { reason: 'Retiro sintético antes de la prueba' } });
      expect(withdrawn.status(), 'withdrawing an earlier version').toBe(200);
    }
    informe = await loadCourseInforme(admin, courseKey);
    const [{ n }] = await sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.diseno_delivery WHERE informe_id = $1::uuid AND diseno_id = $2::uuid AND person_key = $3::uuid`,
      [informe.informeId, diseno.id, ids.marta]
    );
    expect(n, 'the legado was delivered to the person a cargo').toBeGreaterThan(0);

    // The ruta as the person a cargo reads it (own request): the synthetic rubric's six prácticas.
    const read = await marta.request.get(rutaApi(diseno.id));
    expect(read.status(), `GET ${rutaApi(diseno.id)}`).toBe(200);
    ruta = (await read.json()) as RutaAnswer;
    const via = ruta.vias.find((v) => v.area === rubric.area);
    expect(via, 'the vía of the synthetic rubric').toBeDefined();
    const all = via!.procesos.flatMap((p) => p.practicas);
    expect(all.map((p) => p.practicaName)).toEqual(PRACTICA_NAMES);
    expect(via!.procesos.map((p) => p.procesoName)).toEqual([PROCESO_NAME]);
    practicas = all.filter((p) => !p.ocupada).slice(0, 3);
    expect(practicas.length, 'three prácticas without an open promesa').toBe(3);

    // A clean release 3 ledger from here.
    await removeNotices(R3_TYPES);
  });

  test('Guides: the library loads only the requested example, plays all 16 and offers timed Spanish text', async ({ browser }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const page = await as(browser, 'inactiveConsultor');
    const media: string[] = [];
    const record = (request: Request) => {
      if (request.url().includes('/api/diseno/guias/')) media.push(request.url());
    };
    page.on('request', record);
    try {
      expect((await page.goto(HOME_PATH))?.status()).toBe(200);
      await expect(page.getByTestId('guia-g01')).toBeVisible();
      await page.getByTestId('guias-abrir').click();
      const library = page.getByTestId('guias-biblioteca');
      await expect(library.getByRole('button', { name: /Ver video/ })).toHaveCount(16);
      expect(media).toEqual([]);
      if (!process.env.DISENO_GUIDES_KEY) {
        // Public CI cannot access the private recordings, even for an eligible viewer.
        for (const ext of ['mp4', 'webm', 'vtt']) {
          expect((await page.request.get('/api/diseno/guias/05.' + ext)).status()).toBe(404);
        }
        await page.keyboard.press('Escape');
        await expect(library).toHaveCount(0);
        return;
      }
      const format = await page.evaluate(() =>
        document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001F, mp4a.40.2"') ? 'mp4' : 'webm',
      );
      for (let i = 1; i <= 16; i++) {
        const id = String(i).padStart(2, '0');
        media.length = 0;
        await library.getByTestId('guia-g' + id).click();
        const player = library.locator('video');
        await expect(player).toHaveCount(1);
        await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: SERVER_WAIT }).toBeGreaterThan(0);
        expect(await player.evaluate((v: HTMLVideoElement) => v.currentSrc)).toContain('/guias/' + id + '.' + format);
        await library.getByTestId('guia-texto-g' + id).click();
        await expect(library.getByTestId('guia-frase-g' + id + '-1')).toBeVisible();
        expect(media.some(url => url.endsWith(id + '.vtt'))).toBe(true);
        expect(media.every(url => url.includes('/guias/' + id + '.'))).toBe(true);
        if (id === '05') {
          await library.getByTestId('guia-frase-g05-5').click();
          await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(20);
        }
        await library.getByTestId('guia-cerrar-g' + id).click();
        await expect(player).toHaveCount(0);
      }
      await page.keyboard.press('Escape');
      await expect(library).toHaveCount(0);
      for (const ext of ['mp4', 'webm']) {
        const url = '/api/diseno/guias/05.' + ext;
        const head = await page.request.head(url);
        expect(head.status()).toBe(200);
        expect(head.headers()['cache-control']).toContain('private');
        const size = Number(head.headers()['content-length']);
        for (const range of ['0-1', '-2', String(size - 2) + '-']) {
          const result = await page.request.get(url, { headers: { Range: 'bytes=' + range } });
          expect(result.status()).toBe(206);
          expect(await result.body()).toHaveLength(2);
        }
        expect((await page.request.get(url, { headers: { Range: 'bytes=' + size + '-' } })).status()).toBe(416);
      }
      expect((await page.request.get('/api/diseno/guias/17.mp4')).status()).toBe(404);
    } finally {
      page.off('request', record);
    }
  });

  test('S5b S24 S6b the course page: three tabs as links, «Hacer una promesa» only for Marta, the ruta, the legado, every link answers', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    expect(ruta, 'the ground read the ruta').not.toBeNull();
    const marta = await as(browser, 'inactiveConsultor');
    const hrefs = new Set<string>();
    const keepLinks = async () => {
      for (const href of await marta.getByTestId('curso').locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))) {
        if (href.startsWith('/')) hrefs.add(href);
      }
    };

    // «Promesas», the first tab, at the diseño's own address.
    expect((await marta.goto(coursePath(diseno.id)))?.status()).toBe(200);
    const tabs = marta.getByRole('navigation', { name: 'Secciones del diseño' });
    await expect(tabs.getByRole('link')).toHaveText(['Promesas', 'Legado', 'Ruta']);
    await expect(marta.getByTestId('curso-tab-promesas')).toHaveAttribute('aria-current', 'page');
    await expect(marta.getByTestId('curso-tab-promesas')).toHaveAttribute('href', coursePath(diseno.id));
    await expect(marta.getByTestId('curso-tab-legado')).toHaveAttribute('href', coursePath(diseno.id, 'legado'));
    await expect(marta.getByTestId('curso-tab-ruta')).toHaveAttribute('href', coursePath(diseno.id, 'ruta'));
    const hacer = marta.getByTestId('curso-hacer-promesa');
    await expect(hacer).toHaveText('Hacer una promesa');
    await expect(marta.getByTestId('guia-g02')).toBeVisible();
    await expect(hacer).toHaveAttribute('href', formPath(diseno.id));
    await expect(marta.getByTestId('curso-vista')).toHaveAttribute('data-vista', 'promesas');
    await expect(marta.getByTestId('curso-aside')).toBeVisible();
    await keepLinks();

    // «Legado»: release 2's reader, behind its tab.
    await marta.getByTestId('curso-tab-legado').click();
    await expect(marta).toHaveURL(new RegExp(`${HOME_PATH}/${diseno.id}\\?vista=legado$`));
    await expect(marta.getByTestId('curso-tab-legado')).toHaveAttribute('aria-current', 'page');
    await expect(marta.getByTestId('guia-g01')).toBeVisible();
    await expect(marta.getByTestId('curso-legado-titulo')).toHaveText(INFORME_TITLE);
    await expect(marta.getByTestId('visor-pagina')).toHaveText('Página 1 de 1');
    await keepLinks();

    // «Ruta»: the prácticas of the synthetic rubric, «sin registro», and no «Registro 2026» (no registro exists).
    await marta.getByTestId('curso-tab-ruta').click();
    await expect(marta).toHaveURL(new RegExp(`${HOME_PATH}/${diseno.id}\\?vista=ruta$`));
    await expect(marta.getByTestId('ruta-linea')).toHaveText(`El mapa de las vías del ${short}. Tú eliges el tramo del camino.`);
    if (ruta!.sinRegistro) await expect(marta.getByTestId('ruta-sin-registro')).toHaveText(RUTA_SIN_REGISTRO);
    const via = marta.locator(`[data-testid="ruta-via"][data-area="${rubric.area}"]`);
    const opener = via.getByTestId('ruta-via-abrir');
    if ((await opener.getAttribute('aria-expanded')) !== 'true') await opener.click();
    await expect(via.getByTestId('ruta-practica-nombre')).toHaveText(PRACTICA_NAMES);
    await expect(via.getByTestId('ruta-registro')).toHaveCount(0);
    for (const practica of practicas) {
      const row = via.locator(`[data-testid="ruta-practica"][data-practica-key="${practica.practicaKey}"]`);
      await expect(row.getByTestId('ruta-prometer')).toHaveText('Prometer en esta práctica');
    }
    const first = via.locator(`[data-testid="ruta-practica"][data-practica-key="${practicas[0].practicaKey}"]`);
    await first.getByTestId('ruta-practica-abrir').click();
    await expect(first.getByTestId('ruta-nivel')).toHaveCount(5);
    await expect(first.getByTestId('ruta-niveles')).toContainText('Ocurre a veces, por iniciativa de una persona.');
    await keepLinks();

    // Every link the page drew answers the person a cargo.
    expect(hrefs.size, 'the page drew links').toBeGreaterThan(3);
    for (const href of hrefs) expect((await marta.request.get(href)).status(), `GET ${href}`).toBe(200);

    // The directivo and the consultora read the page, with no «Hacer una promesa» and no «Prometer».
    for (const key of ['directivo', 'consultorAssigned'] as const) {
      const page = await as(browser, key);
      expect((await page.goto(coursePath(diseno.id)))?.status(), `${key}: the course page`).toBe(200);
      await expect(page.getByTestId('curso')).toBeVisible();
      await expect(page.getByTestId('curso-hacer-promesa')).toHaveCount(0);
      expect((await page.goto(coursePath(diseno.id, 'ruta')))?.status()).toBe(200);
      await expect(page.getByTestId('ruta')).toBeVisible();
      await expect(page.getByTestId('ruta-prometer')).toHaveCount(0);
      await expectNotFound(page, formPath(diseno.id));
    }
  });

  test('S7 S9 people: Marta adds Irene and Bruno through the pop-up, both are told at once and read the legado; Hugo cannot be found or added', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(informe).not.toBeNull();
    const marta = await as(browser, 'inactiveConsultor');
    expect((await marta.goto(coursePath(diseno.id)))?.status()).toBe(200);
    const personas = marta.getByTestId('personas');
    await expect(personas).toBeVisible();
    await personas.getByTestId('personas-agregar').click();
    const dialog = marta.getByTestId('agregar-personas');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: `Agregar personas al ${short}`, exact: true })).toBeVisible();

    // Hugo, of the other school: nobody is found.
    await dialog.getByTestId('agregar-buscar').fill(names.hugo);
    await expect(dialog.getByTestId('agregar-sin-resultados')).toHaveText('No encontramos a nadie con ese nombre o correo en tu colegio.');

    // Irene, then Bruno: both chosen, «Agregar al curso».
    for (const key of ['irene', 'bruno'] as const) {
      await dialog.getByTestId('agregar-buscar').fill(names[key]);
      const candidate = dialog.locator(`[data-testid="agregar-candidato"][data-person-id="${pid[key]}"]`);
      await expect(candidate).toContainText(names[key]);
      await candidate.getByRole('checkbox').check();
      await expect(candidate.getByRole('checkbox')).toBeChecked();
    }
    await expect(dialog.getByTestId('agregar-cuenta')).toContainText('2 seleccionadas');
    const added = answer(marta, peopleApi(diseno.id), 'POST');
    await dialog.getByTestId('agregar-confirmar').click();
    expect((await added).status(), `POST ${peopleApi(diseno.id)}`).toBe(200);
    await expect(dialog).toHaveCount(0);
    const colaboran = personas.getByTestId('personas-colaboran');
    for (const key of ['irene', 'bruno'] as const) {
      await expect(colaboran.locator(`[data-testid="persona"][data-person-id="${pid[key]}"]`)).toContainText(names[key]);
    }
    const rows = await sql<{ person: string }>(
      `SELECT person_id::text AS person FROM public.diseno_collaborator WHERE diseno_id = $1::uuid AND removed_at IS NULL ORDER BY person_id`,
      [diseno.id]
    );
    expect(rows.map((r) => r.person)).toEqual([pid.irene, pid.bruno].sort());

    // Event 4, sent at once: a notice with its e-mail to each, and the bell with the exact words.
    for (const key of ['irene', 'bruno'] as const) {
      const row = await noticeFor(`event 4 to ${key}`, (r) => r.event_no === 4 && r.recipient === pid[key] && r.occurrence.startsWith('collab:'));
      expect(row.channel).toBe('notice_email');
      expect(await bellTitle(pid[key], row.idempotency_key)).toBe(`${names.marta} te sumó al Diseño 2027 del ${short}`);
    }

    // A forged add of Hugo (Marta's own request) is refused with the route's status.
    const forged = await marta.request.post(peopleApi(diseno.id), { data: { personIds: [pid.hugo] } });
    expect(forged.status(), 'a person of the other school').toBe(400);
    expect(await forged.json()).toMatchObject({ code: 'person_not_eligible' });
    const still = await sql<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.diseno_collaborator WHERE diseno_id = $1::uuid AND person_id = $2::uuid',
      [diseno.id, pid.hugo]
    );
    expect(still[0].n).toBe(0);

    // Both open the course page and the legado, and its file from their own browser.
    for (const key of ['irene', 'bruno'] as const) {
      const page = await as(browser, key);
      expect((await page.goto(coursePath(diseno.id)))?.status(), `${key}: the course page`).toBe(200);
      await expect(page.getByTestId('curso')).toBeVisible();
      await expect(page.getByTestId('curso-hacer-promesa')).toHaveCount(0);
      expect((await page.goto(coursePath(diseno.id, 'legado')))?.status(), `${key}: the legado`).toBe(200);
      await expect(page.getByTestId('curso-legado-titulo')).toHaveText(INFORME_TITLE);
      expect((await page.request.get(fileAddress(informe!.versionId))).status(), `${key}: the legado's file`).toBe(200);
    }
  });

  test('S13 S6b no contraparte: Marta writes a draft through the six cards, cannot propose, the directivos are told; Ana assigns Lucía; Marta can propose', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    // Two eligible leaders are a choice, not a missing appointment. Restore the no-leader fixture before drafting.
    const leaders = [pid.lucia, pid.teresa];
    try {
      await sql(
        `INSERT INTO public.user_roles (user_id, role_type, is_active, school_id, community_id)
         SELECT id, 'lider_comunidad', true, $2, $3 FROM unnest($1::uuid[]) AS leader(id)`,
        [leaders, PRIMARY, COMMUNITY_ONE]
      );
      expect((await marta.goto(HOME_PATH))?.status()).toBe(200);
      await expect(marta.getByTestId('mis-cursos-contraparte').filter({ hasText: 'Abre el diseño para elegir tu contraparte.' }).first()).toBeVisible();
    } finally {
      await sql(
        "DELETE FROM public.user_roles WHERE user_id = ANY($1::uuid[]) AND community_id = $2 AND role_type = 'lider_comunidad'",
        [leaders, COMMUNITY_ONE]
      );
    }
    expect((await marta.goto(coursePath(diseno.id, 'ruta')))?.status()).toBe(200);
    const via = marta.locator(`[data-testid="ruta-via"][data-area="${rubric.area}"]`);
    const opener = via.getByTestId('ruta-via-abrir');
    if ((await opener.getAttribute('aria-expanded')) !== 'true') await opener.click();
    await via.locator(`[data-testid="ruta-practica"][data-practica-key="${practicas[0].practicaKey}"]`).getByTestId('ruta-prometer').click();
    await expect(marta).toHaveURL(new RegExp(`/promesas/nueva\\?practica=`));
    const form = marta.getByTestId('formulario-promesa');
    await expect(form.getByRole('heading', { name: 'Nueva promesa', exact: true })).toBeVisible();
    await expect(form.getByTestId('practica-practica')).toHaveValue(practicas[0].practicaKey);
    for (const no of [1, 2, 3, 4, 5, 6]) await expect(form.getByTestId(`tarjeta-${no}`)).toBeVisible();
    // S6b: no registro of this práctica, the levels placed by their descriptions.
    await expect(form.getByTestId('tarjeta-2').getByTestId('nivel-sin-registro')).toContainText(SIN_REGISTRO);
    // S13: no contraparte, said on card 6 and instead of the button.
    await expect(form.getByTestId('tarjeta-6').getByTestId('contraparte-ninguna')).toContainText(SIN_CONTRAPARTE);
    await expect(form.getByTestId('guia-g07')).toBeVisible();
    await expect(form.getByTestId('guia-g03')).toHaveCount(0);

    p1 = await fillNewDraft(marta, {
      partida: 1,
      prometido: 3,
      fecha: '2027-11-30',
      evidencia: 'Registros de clases observadas por el equipo.',
      condicion: { texto: COND_ONE, providerName: names.raul },
      hito: { nombre: 'Primer hito sintético', mes: '2027-04', fin: '2027-06-30', evidencia: 'Planificaciones compartidas' },
    });
    await expect
      .poll(async () => promesaRow(p1), { timeout: SERVER_WAIT })
      .toMatchObject({
        state: 'borrador',
        deleted: false,
        nivel_partida: 1,
        nivel_prometido: 3,
        fecha: '2027-11-30',
        evidencia: 'Registros de clases observadas por el equipo.',
        hitos: 1,
        providers: [pid.raul],
      });
    const resumen = marta.getByTestId('resumen');
    await form.getByTestId('guia-g05').click();
    await expect(form.locator('video')).toBeVisible();
    await form.getByTestId('guia-g06').click();
    await expect(form.locator('video')).toHaveCount(1);
    await expect(form.getByTestId('guia-g05')).toHaveAttribute('aria-expanded', 'false');
    await form.getByTestId('guia-cerrar-g06').click();
    await expect(form.getByTestId('condicion-texto')).toHaveValue(COND_ONE);
    await expect(form.getByTestId('hito-nombre')).toHaveValue('Primer hito sintético');
    const blocked = resumen.getByTestId('proponer-sin-contraparte');
    await expect(blocked).toContainText(SIN_CONTRAPARTE);
    await expect(blocked).toContainText(SIN_CONTRAPARTE_SIGUE);
    await expect(marta.getByTestId('proponer')).toHaveCount(0);

    // Event 21: every active equipo directivo is told, with its e-mail; Ana's bell has the exact words.
    const directivos = await activeDirectivos();
    expect(directivos).toContain(ids.directivo);
    const waiting = (r: NoticeRow) => r.event_no === 21 && r.occurrence === `sincontraparte:${diseno.id}`;
    const anaRow = await noticeFor('event 21 to the directivo', (r) => waiting(r) && r.recipient === ids.directivo);
    expect(anaRow.channel).toBe('notice_email');
    expect(await bellTitle(ids.directivo, anaRow.idempotency_key)).toBe(`${names.marta} necesita una contraparte para sus promesas`);
    expect((await r3Ledger()).filter(waiting).map((r) => r.recipient).sort()).toEqual(directivos);

    // Ana, on the tab «Contrapartes» of the school board, assigns Lucía.
    const ana = await as(browser, 'directivo');
    expect((await ana.goto(COLEGIO_BOARD))?.status()).toBe(200);
    await ana.getByTestId('tab-contrapartes').click();
    await expect(ana).toHaveURL(/vista=contrapartes/);
    const row = ana.locator(`[data-testid="contraparte-fila"][data-persona="${ids.marta}"]`);
    await expect(row).toContainText(names.marta);
    await expect(row).toContainText('No puede proponer');
    await expect(ana.getByTestId('guia-g08')).toBeVisible();
    await row.getByTestId('contraparte-asignar').click();
    const dialog = ana.getByTestId('asignar-dialogo');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('asignar-select').selectOption(pid.lucia);
    const assigned = answer(ana, CONTRAPARTES_API, 'POST');
    await dialog.getByTestId('asignar-confirmar').click();
    expect((await assigned).status(), `POST ${CONTRAPARTES_API}`).toBe(200);
    await expect(dialog).toHaveCount(0);
    await expect(ana.getByTestId('contrapartes-hecho')).toHaveText(`Listo: ${names.lucia} es ahora la contraparte de ${names.marta}.`);
    await expect(row.getByTestId('contraparte-de')).toContainText(names.lucia);
    await expect(row.getByTestId('contraparte-de')).toContainText('asignada por el equipo directivo');

    // Event 21 «assigned»: to Marta and to Lucía.
    const toMarta = await noticeFor('event 21 to Marta', (r) => r.event_no === 21 && r.recipient === ids.marta);
    expect(await bellTitle(ids.marta, toMarta.idempotency_key)).toBe(`Tu contraparte es ${names.lucia}`);
    const toLucia = await noticeFor('event 21 to Lucía', (r) => r.event_no === 21 && r.recipient === pid.lucia);
    expect(await bellTitle(pid.lucia, toLucia.idempotency_key)).toBe(`Eres contraparte de ${names.marta}`);

    // Marta's draft, opened again: the contraparte named and «Proponer promesa» offered.
    expect((await marta.goto(`${formPath(diseno.id)}?promesa=${p1}`))?.status()).toBe(200);
    await expect(form.getByTestId('tarjeta-6').getByTestId('contraparte-nombre')).toHaveText(names.lucia);
    await expect(marta.getByTestId('proponer')).toHaveText('Proponer promesa');
    await expect(marta.getByTestId('proponer-sin-contraparte')).toHaveCount(0);
    await expect(marta.getByTestId('guia-g03')).toBeVisible();
    await expect(marta.getByTestId('guia-g07')).toHaveCount(0);
  });

  test('S29 S10 S11b a draft: Irene and Bruno read it; Ana, Sofía and Nora see the count on the board and nothing else; Carla and Diego find nothing', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    expect((await promesaRow(p1))?.state).toBe('borrador');
    for (const key of ['irene', 'bruno'] as const) {
      const page = await as(browser, key);
      expect((await page.goto(promesaPath(p1)))?.status(), `${key}: the draft`).toBe(200);
      await expect(page.getByTestId('promesa-estado')).toContainText('Borrador');
      await expect(page.getByTestId('promesa-frase')).toBeVisible();
      expect((await page.request.get(promesaApi(p1))).status(), `${key}: the draft's route`).toBe(200);
    }
    const drafts = await draftsWords(diseno.id);
    for (const key of ['directivo', 'consultorAssigned', 'admin'] as const) {
      const page = await as(browser, key);
      expect((await page.goto(COLEGIO_BOARD))?.status(), `${key}: the school board`).toBe(200);
      const row = page.locator(`[data-testid="colegio-fila"][data-diseno="${diseno.id}"]`);
      await expect(row.getByTestId('colegio-fila-promesas')).toContainText(drafts);
      await expect(page.getByTestId('colegio-tablero')).not.toContainText(practicas[0].practicaName);
      await page.getByTestId('tab-contrapartes').click();
      const assigned = page.locator(`[data-testid="contraparte-fila"][data-persona="${ids.marta}"]`);
      await expect(assigned.getByTestId('contraparte-de')).toContainText(names.lucia);
      for (const action of ['contraparte-cambiar', 'contraparte-quitar']) {
        await expect(assigned.getByTestId(action)).toHaveCount(key === 'consultorAssigned' ? 0 : 1);
      }
      await expectNotFound(page, promesaPath(p1));
      await expectRouteNotFound(await page.request.get(promesaApi(p1)), `${key}: GET the draft`);
      await expectRouteNotFound(await page.request.get(`${commentsApi(diseno.id)}?promesa=${p1}`), `${key}: the draft's comments`);
    }
    for (const key of ['carla', 'diego'] as const) {
      const page = await as(browser, key);
      await expectNotFound(page, promesaPath(p1));
      await expectRouteNotFound(await page.request.get(promesaApi(p1)), `${key}: GET the draft`);
      await expectNotFound(page, coursePath(diseno.id));
    }
  });

  test('S8 comments: Irene comments on a hito of the draft; Marta is told, answers and marks it «Resuelto»; Irene cannot edit or propose', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const irene = await as(browser, 'irene');
    expect((await irene.goto(promesaPath(p1)))?.status()).toBe(200);
    const thread = irene.locator(`[data-testid="conversacion"][data-promesa="${p1}"]`);
    await expect(thread.getByRole('heading', { name: /^Comentarios/ })).toBeVisible();
    await thread.getByTestId('conversacion-escribir-sobre').selectOption({ label: 'Hito 1' });
    await thread.getByTestId('conversacion-escribir-texto').fill(COMMENT_IRENE);
    const written = answer(irene, commentsApi(diseno.id), 'POST');
    await thread.getByTestId('conversacion-escribir-enviar').click();
    expect((await written).status(), `POST ${commentsApi(diseno.id)}`).toBe(200);
    const mine = thread.getByTestId('comentario').filter({ hasText: COMMENT_IRENE });
    await expect(mine.getByTestId('comentario-sobre').first()).toHaveText('Sobre: Hito 1');
    const [comment] = await sql<{ id: string; part: string | null }>(
      `SELECT id::text AS id, part FROM public.diseno_comment WHERE promesa_id = $1::uuid AND author_id = $2::uuid ORDER BY created_at DESC LIMIT 1`,
      [p1, pid.irene]
    );
    expect(comment).toMatchObject({ part: 'hito' });
    ireneComment = comment.id;

    // Irene has no button that edits, proposes or declares, and the form, the save and the act refuse her.
    await expect(irene.getByTestId('promesa-actos')).toHaveCount(0);
    await expect(irene.getByTestId('acto-editar')).toHaveCount(0);
    await expect(irene.getByTestId('acto-proponer')).toHaveCount(0);
    // The one «Editar» she has is her own comment's (it edits her words, not the promesa); no other button or link.
    const acting = /declar|proponer|editar/i;
    await expect(mine.getByTestId('comentario-editar')).toHaveText('Editar');
    await expect(irene.getByRole('button', { name: acting }).and(irene.locator(':not([data-testid="comentario-editar"])'))).toHaveCount(0);
    await expect(irene.getByRole('link', { name: acting })).toHaveCount(0);
    await expectNotFound(irene, `${formPath(diseno.id)}?promesa=${p1}`);
    const marta = await as(browser, 'inactiveConsultor');
    const view = await viewOf(marta, p1);
    expect(view).not.toBeNull();
    await expectRouteNotFound(
      await irene.request.put(promesaApi(p1), {
        data: { expectedState: view!.state, expectedRevision: view!.revision, fields: { evidencia: 'Un texto ajeno' } },
      }),
      'Irene: PUT the draft'
    );
    await expectRouteNotFound(await irene.request.post(actApi(p1), { data: actBody(view!, 'proponer') }), 'Irene: propose');
    expect((await promesaRow(p1))?.evidencia).toBe('Registros de clases observadas por el equipo.');

    // Bruno comments on the whole draft too.
    const bruno = await as(browser, 'bruno');
    expect((await bruno.goto(promesaPath(p1)))?.status()).toBe(200);
    const brunoThread = bruno.locator(`[data-testid="conversacion"][data-promesa="${p1}"]`);
    await brunoThread.getByTestId('conversacion-escribir-texto').fill(COMMENT_BRUNO);
    const brunoWritten = answer(bruno, commentsApi(diseno.id), 'POST');
    await brunoThread.getByTestId('conversacion-escribir-enviar').click();
    expect((await brunoWritten).status()).toBe(200);
    await expect(brunoThread.getByTestId('comentario').filter({ hasText: COMMENT_BRUNO })).toBeVisible();
    const [brunoRow] = await sql<{ id: string }>(
      'SELECT id::text AS id FROM public.diseno_comment WHERE promesa_id = $1::uuid AND author_id = $2::uuid LIMIT 1',
      [p1, pid.bruno]
    );
    brunoComment = brunoRow.id;

    // Event 5 to Marta, with its e-mail and the bell's exact words.
    const told = await noticeFor('event 5 to Marta', (r) => r.event_no === 5 && r.occurrence === `comment:${ireneComment}` && r.recipient === ids.marta);
    expect(told.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, told.idempotency_key)).toBe(`${names.irene} comentó una promesa del ${short}`);

    // Marta answers and marks it «Resuelto».
    expect((await marta.goto(promesaPath(p1)))?.status()).toBe(200);
    const martaThread = marta.locator(`[data-testid="conversacion"][data-promesa="${p1}"]`);
    const ireneItem = martaThread.locator(`[data-testid="comentario"][data-comment-id="${ireneComment}"]`);
    await expect(ireneItem.getByTestId('comentario-autor').first()).toHaveText(names.irene);
    await ireneItem.getByTestId('comentario-responder').click();
    const reply = ireneItem.getByTestId('comentario-respuesta-form');
    await reply.getByTestId('comentario-respuesta-form-texto').fill(REPLY_MARTA);
    const replied = answer(marta, commentsApi(diseno.id), 'POST');
    await reply.getByTestId('comentario-respuesta-form-enviar').click();
    expect((await replied).status()).toBe(200);
    await expect(ireneItem.getByTestId('comentario').filter({ hasText: REPLY_MARTA })).toBeVisible();
    const resolver = ireneItem.getByTestId('comentario-resolver');
    await expect(resolver).toHaveText('Marcar como resuelto');
    const resolved = answer(marta, `${commentApi(ireneComment)}/resolver`, 'POST');
    await resolver.click();
    expect((await resolved).status()).toBe(200);
    await expect(ireneItem.getByTestId('comentario-resuelto').first()).toHaveText('Resuelto');
    await expect(ireneItem.getByTestId('comentario-resuelto-por').first()).toContainText(`Marcado como resuelto por ${names.marta}`);
    const [state] = await sql<{ resolved: boolean }>(
      'SELECT resolved_at IS NOT NULL AS resolved FROM public.diseno_comment WHERE id = $1::uuid',
      [ireneComment]
    );
    expect(state.resolved).toBe(true);
  });

  test('S12 S12b propose, accept, two condiciones: «Propuesta» until Raúl and Teresa have answered; a second promesa returned with a reason, sent again, accepted', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');

    // S12: the first promesa gets a second condición, given by Teresa, before Marta proposes it from the form.
    expect((await marta.goto(`${formPath(diseno.id)}?promesa=${p1}`))?.status()).toBe(200);
    await addCondicion(marta, { texto: COND_ONE_B, providerName: names.teresa });
    await saveDraft(marta);
    const bothProviders = [pid.raul, pid.teresa].sort();
    await expect.poll(async () => [...((await promesaRow(p1))?.providers ?? [])].sort(), { timeout: SERVER_WAIT }).toEqual(bothProviders);
    await marta.getByTestId('proponer').click();
    await expect(marta).toHaveURL(new RegExp(`${promesaPath(p1)}$`), { timeout: SERVER_WAIT });
    await expect(marta.getByTestId('promesa-estado')).toContainText('Propuesta');
    expect(await promesaRow(p1)).toMatchObject({ state: 'propuesta', round: 1 });
    const condiciones1 = await condicionesOf(p1);
    expect(condiciones1.map((c) => c.provider).sort()).toEqual(bothProviders);
    const cond1 = condiciones1.find((c) => c.provider === pid.raul)!;
    const condTeresa = condiciones1.find((c) => c.provider === pid.teresa)!;
    const proposed = await noticeFor('event 6 to Lucía', (r) => r.event_no === 6 && r.occurrence === `propose:${p1}:1` && r.recipient === pid.lucia);
    expect(proposed.channel).toBe('notice_email');
    expect(await bellTitle(pid.lucia, proposed.idempotency_key)).toBe(`${names.marta} te propone una promesa`);
    const asked = await noticeFor('event 7 to Raúl', (r) => r.event_no === 7 && r.occurrence === `ask:${cond1.id}:1` && r.recipient === pid.raul);
    expect(await bellTitle(pid.raul, asked.idempotency_key)).toBe(`${names.marta} necesita algo de ti para cumplir una promesa`);
    const askedTeresa = await noticeFor('event 7 to Teresa', (r) => r.event_no === 7 && r.occurrence === `ask:${condTeresa.id}:1` && r.recipient === pid.teresa);
    expect(await bellTitle(pid.teresa, askedTeresa.idempotency_key)).toBe(`${names.marta} necesita algo de ti para cumplir una promesa`);

    // Lucía finds it under «Esperan tu respuesta» and accepts: it stays «Propuesta» while no provider has answered.
    const lucia = await as(browser, 'lucia');
    expect((await lucia.goto(HOME_PATH))?.status()).toBe(200);
    const esperan = lucia.getByTestId('esperan');
    await expect(esperan.getByRole('heading', { name: 'Esperan tu respuesta', exact: true })).toBeVisible();
    const item = esperan.getByTestId('esperan-promesa').filter({ hasText: `${names.marta} te propone una promesa: «${practicas[0].practicaName}»` });
    await item.getByTestId('esperan-promesa-abrir').click();
    await expect(lucia).toHaveURL(new RegExp(`${promesaPath(p1)}$`));
    await expect(lucia.getByTestId('promesa-te-propone')).toBeVisible();
    const accepted = answer(lucia, actApi(p1), 'POST');
    await expect(lucia.getByTestId('guia-g09')).toBeVisible();
    await expect(lucia.getByTestId('guia-g10')).toHaveCount(0);
    await lucia.getByTestId('acto-aceptar').click();
    expect((await accepted).status()).toBe(200);
    await expect(lucia.getByTestId('promesa-aviso')).toHaveText('Aceptaste la promesa.');
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Propuesta');
    expect((await lucia.goto(HOME_PATH))?.status()).toBe(200);
    await expect(lucia.getByTestId('diseno-volver')).toContainText('No tienes tareas pendientes');
    await expect(lucia.getByTestId('diseno-ir-panel')).toHaveAttribute('href', '/dashboard');
    await expect(lucia.getByTestId('esperan-promesa')).toHaveCount(0);
    expect((await promesaRow(p1))?.state).toBe('propuesta');

    // Raúl answers «Cuenta conmigo»: still «Propuesta», Teresa has not answered.
    const raul = await as(browser, 'raul');
    expect((await raul.goto(HOME_PATH))?.status()).toBe(200);
    const pedido = raul.getByTestId('esperan-promesa').filter({ hasText: `${names.marta} necesita algo de ti: «${COND_ONE}»` });
    await pedido.getByTestId('esperan-promesa-abrir').click();
    await expect(raul).toHaveURL(new RegExp(`${promesaPath(p1)}$`));
    const condicion = raul.locator(`[data-testid="condicion"][data-condicion-id="${cond1.id}"]`);
    await expect(condicion.getByTestId('condicion-tu-respuesta')).toBeVisible();
    const answered = answer(raul, actApi(p1), 'POST');
    await expect(raul.getByTestId('guia-g10')).toBeVisible();
    await expect(raul.getByTestId('guia-g09')).toHaveCount(0);
    await condicion.getByTestId('acto-cuenta-conmigo').click();
    expect((await answered).status()).toBe(200);
    await expect(raul.getByTestId('promesa-aviso')).toHaveText('Respondiste «Cuenta conmigo».');
    await expect(raul.getByTestId('promesa-estado')).toContainText('Propuesta');
    expect((await promesaRow(p1))?.state).toBe('propuesta');

    // Teresa, the second provider, answers «Cuenta conmigo»: «Prometida».
    const teresa = await as(browser, 'teresa');
    expect((await teresa.goto(HOME_PATH))?.status()).toBe(200);
    const pedidoTeresa = teresa.getByTestId('esperan-promesa').filter({ hasText: `${names.marta} necesita algo de ti: «${COND_ONE_B}»` });
    await pedidoTeresa.getByTestId('esperan-promesa-abrir').click();
    await expect(teresa).toHaveURL(new RegExp(`${promesaPath(p1)}$`));
    const condicionTeresa = teresa.locator(`[data-testid="condicion"][data-condicion-id="${condTeresa.id}"]`);
    await expect(condicionTeresa.getByTestId('condicion-tu-respuesta')).toBeVisible();
    const answeredTeresa = answer(teresa, actApi(p1), 'POST');
    await condicionTeresa.getByTestId('acto-cuenta-conmigo').click();
    expect((await answeredTeresa).status()).toBe(200);
    await expect(teresa.getByTestId('promesa-aviso')).toHaveText('Respondiste «Cuenta conmigo».');
    await expect(teresa.getByTestId('promesa-estado')).toContainText('Prometida');
    expect((await promesaRow(p1))?.state).toBe('prometida');

    // A second promesa, with a condición of Raúl: proposed; Raúl answers; Lucía returns it with a reason.
    expect((await marta.goto(`${formPath(diseno.id)}?practica=${encodeURIComponent(practicas[1].practicaKey)}`))?.status()).toBe(200);
    await expect(marta.getByTestId('practica-practica')).toHaveValue(practicas[1].practicaKey);
    p2 = await fillNewDraft(marta, {
      partida: 0,
      prometido: 2,
      fecha: '2027-10-29',
      evidencia: 'Muestras de trabajos del curso.',
      condicion: { texto: COND_TWO, providerName: names.raul },
      hito: { nombre: 'Hito sintético de la segunda promesa', mes: '2027-05', fin: '2027-07-30', evidencia: 'Trabajos revisados' },
    });
    await expect.poll(async () => (await promesaRow(p2))?.hitos, { timeout: SERVER_WAIT }).toBe(1);
    await expect.poll(async () => (await promesaRow(p2))?.providers, { timeout: SERVER_WAIT }).toEqual([pid.raul]);
    await marta.getByTestId('proponer').click();
    await expect(marta).toHaveURL(new RegExp(`${promesaPath(p2)}$`), { timeout: SERVER_WAIT });
    const cond2 = await condicionOf(p2);
    expect((await raul.goto(promesaPath(p2)))?.status()).toBe(200);
    const condicion2 = raul.locator(`[data-testid="condicion"][data-condicion-id="${cond2.id}"]`);
    const answered2 = answer(raul, actApi(p2), 'POST');
    await condicion2.getByTestId('acto-cuenta-conmigo').click();
    expect((await answered2).status()).toBe(200);
    await expect(raul.getByTestId('promesa-estado')).toContainText('Propuesta');

    expect((await lucia.goto(promesaPath(p2)))?.status()).toBe(200);
    await lucia.getByTestId('respuesta-comentario').fill(RETURN_REASON);
    const returned = answer(lucia, actApi(p2), 'POST');
    await lucia.getByTestId('acto-devolver').click();
    expect((await returned).status()).toBe(200);
    await expect(lucia.getByTestId('promesa-aviso')).toHaveText('Devolviste la promesa con tu comentario.');
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Devuelta');
    const back = await noticeFor('event 9 to Marta', (r) => r.event_no === 9 && r.occurrence === `return:${p2}:1` && r.recipient === ids.marta);
    expect(await bellTitle(ids.marta, back.idempotency_key)).toBe(`${names.lucia} te devolvió tu promesa con un comentario`);

    // Marta reads the reason on the form, adjusts the evidence and sends it again.
    expect((await marta.goto(`${formPath(diseno.id)}?promesa=${p2}`))?.status()).toBe(200);
    const form = marta.getByTestId('formulario-promesa');
    await expect(form.getByRole('heading', { name: 'Ajustar la promesa', exact: true })).toBeVisible();
    await expect(form.getByTestId('devuelta-comentario')).toHaveText(`«${RETURN_REASON}»`);
    await expect(form.getByTestId('tarjeta-4').getByTestId('condicion-respuesta')).toContainText('Cuenta conmigo');
    await form.getByTestId('campo-evidencia').fill('Muestras de trabajos del curso, observadas en clases.');
    await saveDraft(marta);
    await expect.poll(async () => (await promesaRow(p2))?.evidencia, { timeout: SERVER_WAIT }).toBe('Muestras de trabajos del curso, observadas en clases.');
    await marta.getByTestId('proponer').click();
    await expect(marta).toHaveURL(new RegExp(`${promesaPath(p2)}$`), { timeout: SERVER_WAIT });
    await expect(marta.getByTestId('promesa-estado')).toContainText('Propuesta');
    expect(await promesaRow(p2)).toMatchObject({ state: 'propuesta', round: 2 });
    await noticeFor('event 6, round 2, to Lucía', (r) => r.event_no === 6 && r.occurrence === `propose:${p2}:2` && r.recipient === pid.lucia);
    // S12b: Raúl's condición did not change: his answer stands and he is not asked again.
    expect((await condicionOf(p2))).toEqual({ id: cond2.id, answer: 'cuenta_conmigo' });
    expect((await r3Ledger()).filter((r) => r.occurrence === `ask:${cond2.id}:2`)).toEqual([]);

    // Lucía accepts: «Prometida» at once.
    expect((await lucia.goto(promesaPath(p2)))?.status()).toBe(200);
    const accepted2 = answer(lucia, actApi(p2), 'POST');
    await lucia.getByTestId('acto-aceptar').click();
    expect((await accepted2).status()).toBe(200);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Prometida');
    expect((await promesaRow(p2))?.state).toBe('prometida');
  });

  test('S10 S29 S14 S11b made: Carla reads it without comments or legado; Ana, Sofía and Nora read it; Diego, Hugo and Mario find nothing; Lucía\'s community board', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    expect((await promesaRow(p1))?.state).toBe('prometida');
    // Event 10: Marta is told, the audience is told (Carla), Diego is not.
    const made = await noticeFor('event 10 to Marta', (r) => r.event_no === 10 && r.occurrence === `made:${p1}` && r.recipient === ids.marta);
    expect(await bellTitle(ids.marta, made.idempotency_key)).toBe('Tu promesa quedó hecha');
    const audience = await noticeFor('event 10 to Carla', (r) => r.event_no === 10 && r.occurrence === `made:${p1}` && r.recipient === pid.carla);
    expect(audience.channel).toBe('notice');
    expect(await bellTitle(pid.carla, audience.idempotency_key)).toBe(`${names.marta} hizo una promesa para el ${short}`);
    expect((await r3Ledger()).filter((r) => r.recipient === pid.diego || r.recipient === pid.hugo)).toEqual([]);

    // Carla: the promesa, no comments, no legado.
    const carla = await as(browser, 'carla');
    // The page's own reading of the comments is awaited first: until it ends, no thread is drawn for anybody.
    const carlaComments = answer(carla, commentsApi(diseno.id));
    expect((await carla.goto(promesaPath(p1)))?.status()).toBe(200);
    await expect(carla.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(carla.getByTestId('promesa-frase')).toBeVisible();
    expect((await carlaComments).status(), 'the page\'s reading of the comments for Carla').toBe(404);
    await expect(carla.getByText(COMMENTS_LOADING)).toHaveCount(0);
    await expect(carla.getByTestId('conversacion')).toHaveCount(0);
    await expect(carla.getByText(COMMENT_IRENE)).toHaveCount(0);
    await expectRouteNotFound(await carla.request.get(`${commentsApi(diseno.id)}?promesa=${p1}`), 'Carla: the comments');
    await expectNotFound(carla, coursePath(diseno.id, 'legado'));
    expect((await carla.request.get(fileAddress(informe!.versionId))).status(), 'Carla: the legado\'s file').toBe(404);

    expect((await carla.goto(COMUNIDAD_PATH))?.status()).toBe(200);
    await expect(carla.getByTestId('comunidad-tablero')).toBeVisible();
    await expect(carla.getByTestId('tab-informe')).toHaveCount(0);

    // The overseers read it now.
    for (const key of ['directivo', 'consultorAssigned', 'admin'] as const) {
      const page = await as(browser, key);
      expect((await page.goto(promesaPath(p1)))?.status(), `${key}: the promesa`).toBe(200);
      await expect(page.getByTestId('promesa-estado')).toContainText('Prometida');
      expect((await page.request.get(promesaApi(p1))).status()).toBe(200);
    }

    // Another community, the other school: nothing, by any address.
    for (const key of ['diego', 'hugo', 'directivoSecondary', 'consultorOtherSchool'] as const) {
      const page = await as(browser, key);
      for (const promesa of [p1, p2]) {
        await expectNotFound(page, promesaPath(promesa));
        await expectRouteNotFound(await page.request.get(promesaApi(promesa)), `${key}: GET the promesa`);
      }
      await expectNotFound(page, coursePath(diseno.id));
    }

    // Lucía, now also lider_comunidad of the community «Uno», reads it on «Diseño 2027 de mi comunidad».
    await sql(
      `INSERT INTO public.user_roles (user_id, role_type, is_active, school_id, community_id)
       VALUES ($1::uuid, 'lider_comunidad', true, $2, $3::uuid)`,
      [pid.lucia, PRIMARY, COMMUNITY_ONE]
    );
    const lucia = await as(browser, 'lucia');
    expect((await lucia.goto(COMUNIDAD_PATH))?.status()).toBe(200);
    await expect(lucia.getByTestId('tab-informe')).toBeVisible();
    const board = lucia.getByTestId('comunidad-tablero');
    await expect(board).toBeVisible();
    // One open promesa per práctica: exactly one «Prometida» row for each (an earlier run's revoked ones may be listed).
    for (const practica of [practicas[0], practicas[1]]) {
      await expect(board.getByTestId('comunidad-promesa').filter({ hasText: practica.practicaName }).filter({ hasText: 'Prometida' })).toHaveCount(1);
    }
  });

  test('S15a revoke in time: no reason, no request; with a reason «Revocada», and the contraparte and the provider are told', async ({ browser }) => {
    test.setTimeout(TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    expect((await marta.goto(promesaPath(p1)))?.status()).toBe(200);
    await marta.getByTestId('acto-revocar').click();
    const dialog = marta.getByTestId('revocar-dialogo');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Revocar a tiempo', exact: true })).toBeVisible();
    const sent: string[] = [];
    const watch = (request: Request) => {
      if (new URL(request.url()).pathname === actApi(p1)) sent.push(request.method());
    };
    marta.on('request', watch);
    await dialog.getByTestId('revocar-confirmar').click();
    await expect(dialog.getByText(REASON_REQUIRED)).toBeVisible();
    expect(sent, 'nothing is sent without a reason').toEqual([]);
    marta.off('request', watch);
    expect((await promesaRow(p1))?.state).toBe('prometida');

    await dialog.getByTestId('revocar-motivo').fill(REVOKE_REASON);
    const revoked = answer(marta, actApi(p1), 'POST');
    await dialog.getByTestId('revocar-confirmar').click();
    expect((await revoked).status()).toBe(200);
    await expect(dialog).toHaveCount(0);
    await expect(marta.getByTestId('promesa-aviso')).toHaveText('Revocaste la promesa.');
    await expect(marta.getByTestId('promesa-estado')).toContainText('Revocada');
    expect((await promesaRow(p1))?.state).toBe('revocada');

    for (const [who, id] of [
      ['Lucía', pid.lucia],
      ['Raúl', pid.raul],
    ] as const) {
      const row = await noticeFor(`event 17 to ${who}`, (r) => r.event_no === 17 && r.occurrence === `revoke:${p1}` && r.recipient === id);
      expect(row.channel).toBe('notice_email');
      expect(await bellTitle(id, row.idempotency_key)).toBe(`${names.marta} revocó a tiempo una promesa`);
    }
  });

  test('S9 S27 remove: Marta removes Bruno; the course page, the legado\'s file, a draft and the comments answer nothing to him; his comment stays with his name', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    // A draft (the third práctica) that Bruno reads while he collaborates.
    const marta = await as(browser, 'inactiveConsultor');
    expect((await marta.goto(`${formPath(diseno.id)}?practica=${encodeURIComponent(practicas[2].practicaKey)}`))?.status()).toBe(200);
    await expect(marta.getByTestId('practica-practica')).toHaveValue(practicas[2].practicaKey);
    await marta.getByTestId('tarjeta-2').locator('[data-testid="partida-opcion"][data-nivel="2"]').getByRole('radio').check();
    p3 = await promesaIdFromUrl(marta);
    await saveDraft(marta);
    await expect.poll(async () => (await promesaRow(p3))?.nivel_partida, { timeout: SERVER_WAIT }).toBe(2);
    const bruno = await as(browser, 'bruno');
    expect((await bruno.goto(promesaPath(p3)))?.status(), 'Bruno reads the draft while he collaborates').toBe(200);
    const address = fileAddress(informe!.versionId);
    expect((await bruno.request.get(address)).status(), 'the legado\'s file while he collaborates').toBe(200);

    // «Quitar», confirmed.
    expect((await marta.goto(coursePath(diseno.id)))?.status()).toBe(200);
    const row = marta.getByTestId('personas-colaboran').locator(`[data-testid="persona"][data-person-id="${pid.bruno}"]`);
    await row.getByTestId('persona-quitar').click();
    const confirm = marta.getByTestId('personas-confirmar');
    await expect(confirm).toContainText(`¿Quitar a ${names.bruno} del ${short}?`);
    const removed = answer(marta, `${peopleApi(diseno.id)}/${pid.bruno}`, 'DELETE');
    await marta.getByTestId('personas-confirmar-confirm').click();
    expect((await removed).status()).toBe(200);
    await expect(row).toHaveCount(0);
    const [ended] = await sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.diseno_collaborator
        WHERE diseno_id = $1::uuid AND person_id = $2::uuid AND removed_at IS NULL`,
      [diseno.id, pid.bruno]
    );
    expect(ended.n).toBe(0);
    await noticeFor('event 4 «removed» to Bruno', (r) => r.event_no === 4 && r.recipient === pid.bruno && r.occurrence.startsWith('collabend:'));

    // From his signed-in browser, with the addresses he had.
    await expectNotFound(bruno, coursePath(diseno.id));
    await expectNotFound(bruno, coursePath(diseno.id, 'legado'));
    expect((await bruno.request.get(address)).status(), 'the kept file address').toBe(404);
    expect((await bruno.request.get(address, { headers: { Range: 'bytes=0-9' } })).status(), 'a part of it').toBe(404);
    await expectNotFound(bruno, promesaPath(p3));
    await expectRouteNotFound(await bruno.request.get(promesaApi(p3)), 'Bruno: GET the draft');
    await expectRouteNotFound(await bruno.request.get(`${commentsApi(diseno.id)}?promesa=${p1}`), 'Bruno: the promesa\'s comments');
    await expectRouteNotFound(await bruno.request.get(commentsApi(diseno.id)), 'Bruno: the course\'s conversation');

    // His comment stays, with his name, for Marta.
    expect((await marta.goto(promesaPath(p1)))?.status()).toBe(200);
    const kept = marta.locator(`[data-testid="comentario"][data-comment-id="${brunoComment}"]`);
    await expect(kept.getByTestId('comentario-autor').first()).toHaveText(names.bruno);
    await expect(kept.getByTestId('comentario-texto').first()).toHaveText(COMMENT_BRUNO);
  });

  test('S19b the consultora: no button that writes on the course page, a promesa, the people or the comments, and every writing route refuses her', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    const sofia = await as(browser, 'consultorAssigned');
    const courseComments = answer(sofia, commentsApi(diseno.id));
    expect((await sofia.goto(coursePath(diseno.id)))?.status()).toBe(200);
    await expect(sofia.getByTestId('personas')).toBeVisible();
    expect((await courseComments).status(), 'the course page\'s reading of the conversation for Sofía').toBe(404);
    await expect(sofia.getByText(COMMENTS_LOADING)).toHaveCount(0);
    for (const id of ['curso-hacer-promesa', 'personas-agregar', 'persona-quitar', 'personas-salir', 'conversacion', 'conversacion-escribir', 'contraparte-elegir-boton']) {
      await expect(sofia.getByTestId(id), `course page: ${id}`).toHaveCount(0);
    }
    expect((await sofia.goto(coursePath(diseno.id, 'ruta')))?.status()).toBe(200);
    await expect(sofia.getByTestId('ruta')).toBeVisible();
    await expect(sofia.getByTestId('ruta-prometer')).toHaveCount(0);
    const promesaComments = answer(sofia, commentsApi(diseno.id));
    expect((await sofia.goto(promesaPath(p2)))?.status()).toBe(200);
    await expect(sofia.getByTestId('promesa-estado')).toContainText('Prometida');
    expect((await promesaComments).status(), 'the promesa page\'s reading of the comments for Sofía').toBe(404);
    await expect(sofia.getByText(COMMENTS_LOADING)).toHaveCount(0);
    for (const id of ['promesa-actos', 'promesa-tu-respuesta', 'condicion-tu-respuesta', 'conversacion', 'acto-revocar']) {
      await expect(sofia.getByTestId(id), `promesa page: ${id}`).toHaveCount(0);
    }
    await expectNotFound(sofia, formPath(diseno.id));

    const view = await viewOf(sofia, p2);
    expect(view, 'the consultora reads the made promesa').not.toBeNull();
    const refusals: [string, () => Promise<{ status(): number; json(): Promise<unknown> }>][] = [
      ['add people', () => sofia.request.post(peopleApi(diseno.id), { data: { personIds: [pid.carla] } })],
      ['remove a person', () => sofia.request.delete(`${peopleApi(diseno.id)}/${pid.irene}`)],
      ['write a comment', () => sofia.request.post(commentsApi(diseno.id), { data: { body: 'Comentario sintético de consultoría' } })],
      ['comment a promesa', () => sofia.request.post(commentsApi(diseno.id), { data: { promesaId: p2, body: 'Comentario sintético' } })],
      ['edit a comment', () => sofia.request.patch(commentApi(ireneComment), { data: { body: 'Texto ajeno' } })],
      ['delete a comment', () => sofia.request.delete(commentApi(ireneComment))],
      ['resolve a comment', () => sofia.request.post(`${commentApi(brunoComment)}/resolver`)],
      ['create a promesa', () => sofia.request.post(coursePromesasApi(diseno.id), { data: { fields: { practica_key: practicas[2].practicaKey } } })],
      ['save a promesa', () => sofia.request.put(promesaApi(p3), { data: { expectedState: 'borrador', expectedRevision: 1, fields: { nivel_partida: 1 } } })],
      ['revoke a promesa', () => sofia.request.post(actApi(p2), { data: actBody(view!, 'revocar', { reason: 'Motivo ajeno' }) })],
      ['accept a promesa', () => sofia.request.post(actApi(p2), { data: actBody(view!, 'aceptar') })],
      ['choose a contraparte', () => sofia.request.post(contraparteApi(diseno.id), { data: { personId: pid.lucia } })],
      [
        'assign a contraparte',
        () => sofia.request.post(CONTRAPARTES_API, { data: { year: DESIGN_YEAR, realizadorId: ids.marta, contraparteId: null } }),
      ],
    ];
    for (const [what, send] of refusals) await expectRouteNotFound(await send(), `Sofía: ${what}`);
    expect((await promesaRow(p2))?.state).toBe('prometida');
    const [{ n }] = await sql<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.diseno_comment WHERE diseno_id = $1::uuid AND author_id = $2::uuid',
      [diseno.id, ids.consultor]
    );
    expect(n, 'no comment of the consultora').toBe(0);
  });

  test('S18 the combined informe: «Informe de mi comunidad» for Lucía, no name or course, the PDF an attachment, no registro text in any answer', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    const lucia = await as(browser, 'lucia');
    expect((await lucia.goto(COMUNIDAD_PATH))?.status()).toBe(200);
    await lucia.getByTestId('tab-informe').click();
    await expect(lucia).toHaveURL(/vista=informe/);
    const informeCombinado = lucia.getByTestId('informe-combinado');
    await expect(informeCombinado.getByTestId('informe-titulo')).toHaveText(`Registros ${REGISTROS_YEAR}`);

    // The same answer, asked by the spec itself.
    const own = await lucia.request.get(
      `/api/diseno/informe-combinado/comunidad?schoolId=${PRIMARY}&communityId=${COMMUNITY_ONE}&year=${REGISTROS_YEAR}`
    );
    expect(own.status()).toBe(200);
    const text = await own.text();
    const body = JSON.parse(text) as { practicas: { practica_name: string; protected: boolean | null }[] };
    const shown = informeCombinado.getByTestId('informe-practica');
    if (body.practicas.length === 0) {
      await expect(informeCombinado.getByTestId('informe-vacio')).toContainText(`Aún no hay registros de ${REGISTROS_YEAR} para mostrar`);
      test.info().annotations.push({ type: 'diseno-2027-informe-combinado', description: 'no registro of the year: the empty informe' });
    } else {
      await expect(shown).toHaveCount(body.practicas.length);
      for (const practica of body.practicas.filter((p) => p.protected !== false)) {
        const row = shown.filter({ hasText: practica.practica_name }).first();
        await expect(row.getByTestId('informe-protegida')).toHaveText(PROTECTED_SENTENCE);
        await expect(row.getByTestId('informe-cifras')).toHaveCount(0);
      }
      test.info().annotations.push({
        type: 'diseno-2027-informe-combinado',
        description: `${body.practicas.filter((p) => p.protected !== false).length} protected of ${body.practicas.length}`,
      });
    }
    // No name and no course on the page or in the answer; no registro text, answer or score in the answer.
    const pageText = (await informeCombinado.textContent()) ?? '';
    for (const word of [names.marta, names.irene, names.lucia, names.carla, diseno.label, short, INFORME_TITLE]) {
      expect(pageText, `the informe holds ${word}`).not.toContain(word);
      expect(text, `the answer holds ${word}`).not.toContain(word);
    }
    const keys = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) {
          keys.add(key);
          walk(inner);
        }
      }
    };
    walk(body);
    for (const key of keys) expect(key, 'a key of the answer').not.toMatch(/score|puntaje|answer|respuesta|response|texto|comment|instance|assignee|person|email|name_of|course/i);
    expect(text).not.toContain('@');

    // «Descargar PDF»: a PDF attachment, by the spec's own request of the link's address.
    const link = informeCombinado.getByTestId('informe-pdf');
    await expect(link).toHaveText('Descargar PDF');
    const href = (await link.getAttribute('href')) ?? '';
    expect(href).toBe(`/api/diseno/informe-combinado/pdf?ambito=comunidad&schoolId=${PRIMARY}&communityId=${COMMUNITY_ONE}&year=${REGISTROS_YEAR}`);
    const pdf = await lucia.request.get(href);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    expect(pdf.headers()['content-disposition']).toMatch(/^attachment;/);
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('S21 phone: the course page, the form with its legado behind «Ver el legado», the promesa page and both boards have no sideways scroll at 390 px', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    const marta = await onPhone(browser, 'inactiveConsultor');
    expect((await marta.goto(coursePath(diseno.id)))?.status()).toBe(200);
    await expect(marta.getByTestId('curso')).toBeVisible();
    await expectNoSideways(marta, 'the course page');

    expect((await marta.goto(`${formPath(diseno.id)}?promesa=${p3}`))?.status()).toBe(200);
    await expect(marta.getByTestId('formulario-promesa')).toBeVisible();
    const ver = marta.getByTestId('legado-ver');
    await expect(ver).toHaveText('Ver el legado');
    await expect(ver).toHaveAttribute('aria-expanded', 'false');
    await expect(marta.getByTestId('legado-lector')).toHaveCount(0);
    await marta.getByTestId('guia-g05').click();
    await expect(marta.locator('video')).toBeVisible();
    await expectNoSideways(marta, 'the open guide');
    await marta.getByTestId('guia-cerrar-g05').click();
    await expectNoSideways(marta, 'the form');
    await ver.click();
    await expect(ver).toHaveAttribute('aria-expanded', 'true');
    await expect(marta.getByTestId('legado-lector')).toHaveAttribute('data-montaje', 'abierto');
    await expect(marta.getByTestId('legado-lector').getByTestId('curso-legado-titulo')).toHaveText(INFORME_TITLE);
    await expectNoSideways(marta, 'the form with the legado open');

    expect((await marta.goto(promesaPath(p2)))?.status()).toBe(200);
    await expect(marta.getByTestId('promesa')).toBeVisible();
    await expectNoSideways(marta, 'the promesa page');

    const ana = await onPhone(browser, 'directivo');
    expect((await ana.goto(COLEGIO_BOARD))?.status()).toBe(200);
    await expect(ana.getByTestId('colegio-tablero')).toBeVisible();
    await expectNoSideways(ana, 'the school board');

    const lucia = await onPhone(browser, 'lucia');
    expect((await lucia.goto(COMUNIDAD_PATH))?.status()).toBe(200);
    await expect(lucia.getByTestId('comunidad-tablero')).toBeVisible();
    await expectNoSideways(lucia, 'the community board');
  });

  test('S24 release 4 on a «Prometida» promesa: Marta can give account, renegotiate and declare her hito, not yet the cumplimiento; Lucía follows without acting; the course page draws none of it', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect((await promesaRow(p2))?.state).toBe('prometida');
    const marta = await as(browser, 'inactiveConsultor');
    expect((await marta.goto(promesaPath(p2)))?.status()).toBe(200);
    await expect(marta.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(marta.getByTestId('acto-avance')).toHaveText('Dar cuenta de un avance');
    await expect(marta.getByTestId('acto-renegociar')).toHaveText('Renegociar');
    await expect(marta.getByTestId('carta-gantt')).toBeVisible();
    await expect(marta.getByTestId('seguimiento-hito-declarar')).toHaveCount(1);
    // Its one hito is open: the view offers no «Declarar cumplimiento» yet, so the page draws the button disabled with
    // its reason (PromesaPagina `cumplimientoEspera`: the person a cargo, «Prometida», a hito not «Cerrado»); and the
    // agreed date has not passed.
    await expect(marta.getByTestId('acto-declarar-cumplimiento')).toBeDisabled();
    await expect(marta.getByTestId('declarar-cumplimiento-motivo')).toHaveText('Disponible cuando cierres tus hitos');
    await expect(marta.getByTestId('acto-abrir-reclamo')).toHaveCount(0);
    const lucia = await as(browser, 'lucia');
    expect((await lucia.goto(promesaPath(p2)))?.status()).toBe(200);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(lucia.getByTestId('carta-gantt')).toBeVisible();
    await expect(lucia.getByTestId('seguimiento-hitos')).toBeVisible();
    for (const id of ['promesa-actos', 'seguimiento-hito-declarar', 'acto-abrir-reclamo', 'renegociacion-propuesta']) {
      await expect(lucia.getByTestId(id), `Lucía: ${id}`).toHaveCount(0);
    }
    await expect(marta.getByTestId('acto-revocar')).toHaveText('Revocar a tiempo');
    for (const vista of [undefined, 'legado', 'ruta'] as const) {
      expect((await marta.goto(coursePath(diseno.id, vista)))?.status()).toBe(200);
      await expect(marta.getByTestId('curso')).toBeVisible();
      await expectNoRelease4(marta, `the course page (${vista ?? 'promesas'})`);
    }
  });

  test('S20b the admin switches the school off again: nothing of release 3 for Marta, Lucía and Irene; the rows are kept', async ({ browser }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    // This run's promesas are closed and the informe withdrawn first, through the product's routes.
    const marta = await as(browser, 'inactiveConsultor');
    await closeOpenPromesas(marta, diseno.id);
    const admin = await as(browser, 'admin');
    for (const informeId of await currentInformes(courseKey)) {
      const withdrawn = await admin.request.post(withdrawAddress(informeId), { data: { reason: 'Retiro sintético de la prueba' } });
      expect(withdrawn.status(), 'withdrawing the course informe').toBe(200);
    }
    const counts = async () =>
      (
        await sql<{ promesas: number; collaborators: number; comments: number; assignments: number }>(
          `SELECT (SELECT count(*)::int FROM public.diseno_promesa WHERE diseno_id = $1::uuid) AS promesas,
                  (SELECT count(*)::int FROM public.diseno_collaborator WHERE diseno_id = $1::uuid) AS collaborators,
                  (SELECT count(*)::int FROM public.diseno_comment WHERE diseno_id = $1::uuid) AS comments,
                  (SELECT count(*)::int FROM public.diseno_contraparte_assignment WHERE school_id = $2 AND realizador_id = $3::uuid) AS assignments`,
          [diseno.id, PRIMARY, ids.marta]
        )
      )[0];
    const before = await counts();
    expect(before.promesas).toBeGreaterThanOrEqual(3);

    await switchPrimary(admin, false);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    for (const key of ['inactiveConsultor', 'lucia', 'irene'] as const) {
      const page = await as(browser, key);
      await expectReleaseOff(page, key, diseno.id, p2, ireneComment);
      await expectNotFound(page, coursePath(diseno.id));
      await expectNotFound(page, promesaPath(p1));
    }
    expect(await counts()).toEqual(before);
    expect(await activePersonOf(courseYearId)).toBe(ids.marta);
  });
});
