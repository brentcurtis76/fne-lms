/**
 * «Diseño 2027», release 4 (realising and closing a promesa), in a real browser against the local stack.
 *
 * Scenarios (handoffs SCENARIOS.md, part R4 and "In every release"): S20 (off), S15b (hitos, avances, the Gantt,
 * the condición alert, renegotiation A7a, cumplimiento, satisfacción, reconocimientos, reclamo, reparación and the
 * promesa born from it), S22 (events 13, 14, 15, 16, 19, 20 and 22 to the right people and nobody else), S16 (the
 * person a cargo changes), the home's waiting list (U5), S21 (phone width and the other look), S24 (nothing leads
 * nowhere), S20b (off again).
 *
 * PEOPLE. The fixtures play these parts:
 *   - `inactiveConsultor` (an active docente role at the primary school) is the person a cargo in 2027 (Marta), as in
 *     the earlier Diseño 2027 specs; for this spec they also get one more docente role row in the invented community
 *     «Uno», so the people of «Uno» are the audience of Marta's promesas.
 *   - `directivo` is the equipo directivo (Ana); `admin` switches the school (Nora).
 * The others are invented for this run (their e-mail starts with `e2e-d27s-`, their name ends with the run's word,
 * the account carries the spec's mark): Lucía (docente, the contraparte), Raúl (docente, provider of the condición),
 * Irene (docente, collaborator of the course, no community), Carla (docente, community «Uno»: the audience) and Elena
 * (docente, the person who takes the course over in test 8). The community has a fixed id and the spec's mark.
 *
 * THE GROUND. The primary school's 2026 context is arranged as release 2's spec arranges it, only when the school has
 * none. 2027 is prepared, its stage confirmed, the course assigned to Marta and the year confirmed through the
 * product's routes as the directivo; Lucía is assigned as Marta's contraparte and Irene added to the course through
 * the product's routes. The ruta rests on ONE synthetic rubric (fixed ids, six prácticas) for a course vía with no
 * ruta yet, removed at the end. Three promesas are written through the form and proposed from it; the contraparte's
 * acceptance and the provider's «Cuenta conmigo» that make them «Prometida» are the people's own requests to the act
 * route (release 3's spec proves those screens).
 *
 * WRITES. Every act this spec proves goes through the screens. The spec's own requests arrange the second promesa
 * up to «Cumplimiento declarado» (test 7), read, or check that a route refuses; the clean-up closes this run's open
 * promesas through the act route (a promesa row can never be removed).
 *
 * WAITING. Nothing waits for the network to go quiet and nothing waits a fixed time. A click that asks the server
 * waits for the status of that answer, then for the page's own sentence (`promesa-aviso`), then for what the page
 * draws once it has read the view again.
 *
 * BODIES. Of an answer caught from the page, the spec reads only the status. Every body it looks at is its own
 * request with the signed-in context.
 *
 * DATABASE ACCESS. A direct connection to the local stack only (`sql()`), and the service client of the local stack
 * only, for the invented accounts.
 *
 * WHAT IT LEAVES. Every fixture school's switch off; this run's promesas closed (they stay as rows); the course a
 * cargo of Marta again; the invented people, their roles, the community, Marta's extra role and the synthetic rubric
 * removed; every notice ledger row of releases 1 to 4 of the fixture schools, and their bells, removed. All of it in
 * afterAll, also after a failure; beforeAll first removes what a failed earlier run may have left.
 *
 * RUN IT ALONE OR WITH --workers=1: it switches the same school as the earlier Diseño 2027 specs.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { E2E_SCHOOL, E2E_SCHOOL_SECONDARY, E2E_USERS, ensureStorageState, type FixtureKey } from './helpers/auth';
import { subjectShortLabel } from '../../lib/diseno/shared/courseName';
import { LEVEL_NAMES } from '../../lib/diseno/shared/levels';

const PRIMARY = E2E_SCHOOL.id;
const SECONDARY = E2E_SCHOOL_SECONDARY.id;
const FIXTURE_SCHOOLS = [PRIMARY, SECONDARY];
const DESIGN_YEAR = 2027;
const TEST_TIMEOUT = 90_000;
const LONG_TEST_TIMEOUT = 150_000;
const LONGEST_TEST_TIMEOUT = 210_000;
/** A ceiling for a wait on work the server does after a click (a save, the notices it sends), never a pause. */
const SERVER_WAIT = 20_000;

const HOME_PATH = '/diseno';
const LEGADOS_PATH = '/diseno/legados';
const LEGADOS_API = '/api/diseno/legados';
const D27_API = '/api/school/diseno-2027';
const CONTRAPARTES_API = `/api/diseno/contrapartes/${PRIMARY}`;
const NOT_FOUND_BODY = { error: 'No encontrado' };
const NOT_FOUND_TEXT = 'This page could not be found';

const coursePath = (disenoId: string, vista?: 'legado' | 'ruta') =>
  vista ? `${HOME_PATH}/${disenoId}?vista=${vista}` : `${HOME_PATH}/${disenoId}`;
const formPath = (disenoId: string) => `${HOME_PATH}/${disenoId}/promesas/nueva`;
const promesaPath = (promesaId: string) => `${HOME_PATH}/promesas/${promesaId}`;
const peopleApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/personas`;
const rutaApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/ruta`;
const cierresApi = (disenoId: string) => `/api/diseno/cursos/${disenoId}/cierres`;
const promesaApi = (promesaId: string) => `/api/diseno/promesas/${promesaId}`;
const actApi = (promesaId: string) => `/api/diseno/promesas/${promesaId}/acto`;
const reconocimientosApi = (promesaId: string) => `/api/diseno/promesas/${promesaId}/reconocimientos`;

/** The notice types of release 4 (lib/diseno/notices/render.ts DISENO_RELEASE_4_EVENTS). */
const R4_TYPES = [
  'diseno_hito',
  'diseno_avance',
  'diseno_condicion_alerta',
  'diseno_renegociacion',
  'diseno_cumplimiento',
  'diseno_reclamo',
  'diseno_cambio_a_cargo',
];
/** Release 3's types (the ground and the renegotiation write events 4, 6, 7, 8, 10 and 21). */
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
/** Release 2's types (an assignment in a confirmed year writes them) and release 1's event 23 (switching on). */
const R2_TYPES = ['diseno_legado_entregado', 'diseno_sin_legado', 'diseno_informe_version', 'diseno_informe_disponible'];
const EVENT_23_TYPE = 'diseno_activado';
const EVENT_23_TITLE = 'Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027';
const ALL_TYPES = [...R4_TYPES, ...R3_TYPES, ...R2_TYPES, EVENT_23_TYPE];

/** The fixed synthetic rows assessment-delivery.spec.ts writes for the primary school's 2026 context. */
const deliveryId = (n: number) => `de110000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ── This run's invented things ──────────────────────────────────────────────────────────────────────────────────

const MARK = { e2e: 'diseno-2027-seguimiento' };
const EMAIL_PREFIX = 'e2e-d27s-';
/** Six small letters: the people's names end with it, so a search finds this run's people only. */
const RUN = Array.from(randomBytes(6), (b) => String.fromCharCode(97 + (b % 26))).join('');
const PASSWORD = `Seguimiento-${randomBytes(12).toString('base64url')}!a1`;

const COMMUNITY_ONE = 'd27e4000-0000-4000-8000-0000000000c1';

type PersonKey = 'lucia' | 'raul' | 'irene' | 'carla' | 'elena';
const PEOPLE: Record<PersonKey, { first: string; community: string | null }> = {
  lucia: { first: 'Lucia', community: null },
  raul: { first: 'Raul', community: null },
  irene: { first: 'Irene', community: null },
  carla: { first: 'Carla', community: COMMUNITY_ONE },
  elena: { first: 'Elena', community: null },
};
const PERSON_KEYS = Object.keys(PEOPLE) as PersonKey[];
const isPersonKey = (who: string): who is PersonKey => (PERSON_KEYS as string[]).includes(who);
const lastNameOf = () => `Sintetica ${RUN}`;
const emailOf = (key: PersonKey) => `${EMAIL_PREFIX}${key}-${RUN}@example.com`;

/** The synthetic rubric: one template, one snapshot, one proceso, six prácticas (fixed ids). */
const RUBRIC_TEMPLATE_ID = 'd27e4000-0000-4000-8000-000000000101';
const RUBRIC_SNAPSHOT_ID = 'd27e4000-0000-4000-8000-000000000102';
const rubricModuleId = (n: number) => `d27e4000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const RUBRIC_NAME = 'Rúbrica sintética de seguimiento';
const PROCESO_NAME = 'Proceso sintético de seguimiento';
const PRACTICA_NAMES = [
  'Práctica de seguimiento uno',
  'Práctica de seguimiento dos',
  'Práctica de seguimiento tres',
  'Práctica de seguimiento cuatro',
  'Práctica de seguimiento cinco',
  'Práctica de seguimiento seis',
];

/** Invented texts. */
const COND = 'Dos horas al mes de planificación con el equipo';
const COND_NUEVA = 'Tres horas al mes de planificación con el equipo';
const COND_OTRA = 'Una tarde libre al mes para revisar trabajos';
const HITO_UNO = 'Primer hito de seguimiento';
const HITO_DOS = 'Segundo hito de seguimiento';
const HITO_P2 = 'Hito único de la segunda promesa';
const HITO_P3 = 'Hito único de la tercera promesa';
const AVANCE = 'Avance sintético: el curso ya planifica en parejas.';
const AVANCE_LINK = 'https://example.org/avance-sintetico';
const AVANCE_RESPUESTA = 'Respuesta sintética de la contraparte al avance.';
const HITO_NOTA = 'Nota sintética: el hito se cumplió con el curso completo.';
const HITO_LINK = 'https://example.org/hito-sintetico';
const HITO_DEVOLUCION = 'Comentario sintético: falta un registro de la segunda semana.';
const HITO_NOTA_2 = 'Nota sintética: se agregó el registro que faltaba.';
const HITO_RECONOCIMIENTO = 'Reconocimiento sintético del primer hito.';
const HITO_DOS_NOTA = 'Nota sintética del segundo hito.';
const HITO_DOS_RECONOCIMIENTO = 'Reconocimiento sintético del segundo hito.';
const ALERTA = 'Comentario sintético: las horas de planificación no se han dado.';
const ALERTA_RESPUESTA = 'Respuesta sintética: desde esta semana están en el horario.';
const MOTIVO_1 = 'Motivo sintético: el calendario del segundo semestre se movió.';
const MOTIVO_2 = 'Motivo sintético: hace falta otra condición.';
const MOTIVO_3 = 'Motivo sintético: una semana menos para cerrar.';
const MOTIVO_4 = 'Motivo sintético: otra fecha que se retira.';
const NO_PUEDO = 'Comentario sintético: ese mes no tengo tardes libres.';
const RECHAZO = 'Comentario sintético: mejor seguir con la fecha acordada.';
const QUE_FUNCIONO = 'Funcionó planificar en parejas cada semana.';
const QUE_NO_FUNCIONO = 'No funcionó dejar la revisión para el final.';
const QUE_RECOMIENDO = 'Recomiendo fijar las horas desde marzo.';
const SATISFACCION = 'Reconocimiento sintético de la promesa cumplida.';
const AUDIENCIA_RECONOCIMIENTO = 'Reconocimiento sintético de la comunidad.';
const RECLAMO = 'Reclamo sintético: faltó el material de legado de la segunda parte.';
const REPARACION_1 = 'Reparación sintética: entregaré el material que faltó.';
const REPARACION_DEVUELTA = 'Comentario sintético: falta decir cuándo.';
const REPARACION_2 = 'Reparación sintética: entregaré el material en dos semanas y haré una nueva promesa.';
const MOTIVO_ELENA = 'Motivo sintético de la nueva persona a cargo.';

/** The page's own sentences after an act (components/gestor-nuevo/diseno/promesa/textos.ts ACT_DONE, ACT_DONE_R4). */
const DONE = {
  avance: 'Diste cuenta de un avance.',
  responder_avance: 'Respondiste el avance.',
  declarar_hito: 'Declaraste el cumplimiento del hito.',
  hito_devolver: 'Devolviste el hito con tu comentario.',
  hito_satisfaccion: 'Declaraste tu satisfacción con el hito.',
  alerta_condicion: 'Avisaste que la condición no se está cumpliendo.',
  responder_alerta: 'Respondiste el aviso.',
  renegociar: 'Propusiste la renegociación. Tu promesa sigue en pie hasta que respondan.',
  aceptar_renegociacion: 'Aceptaste los nuevos términos.',
  rechazar_renegociacion: 'La promesa sigue con sus términos actuales.',
  retirar_renegociacion: 'Retiraste la renegociación. Tu promesa sigue con sus términos actuales.',
  cuenta_conmigo: 'Respondiste «Cuenta conmigo».',
  no_puedo: 'Respondiste «No puedo».',
  declarar_cumplimiento: 'Declaraste el cumplimiento de la promesa.',
  declarar_satisfaccion: 'Declaraste tu satisfacción. La promesa quedó «Cumplida».',
  abrir_reclamo: 'Abriste un reclamo.',
  proponer_reparacion: 'Propusiste una reparación.',
  devolver_reparacion: 'Devolviste la reparación con tu comentario.',
  aceptar_reparacion: 'Aceptaste la reparación.',
  reconocimiento: 'Dejaste tu reconocimiento.',
} as const;

// ── The local stack, the database, the service client ───────────────────────────────────────────────────────────

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** The local stack's database as explicit fields (the rule of the earlier Diseño 2027 specs). */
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

/** The service client of the local stack (accounts only); the local-stack check comes first. */
function serviceClient() {
  assertLocalStack();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY must be set');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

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

/** The 2026 course of the primary school the docente is a cargo of (the course of Marta's 2027). */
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
  email_status: string;
  idempotency_key: string | null;
  title: string | null;
  description: string | null;
}

async function ledger(types: string[] = R4_TYPES): Promise<NoticeRow[]> {
  return sql<NoticeRow>(
    `SELECT event_no, event_type, occurrence, recipient_id::text AS recipient, entitlement, channel, bell_status,
            email_status, idempotency_key, title, description
       FROM public.diseno_notice
      WHERE school_id = $1 AND event_type = ANY($2::text[])
      ORDER BY created_at, id`,
    [PRIMARY, types]
  );
}

/** The ledger row a writing route sent at once: waited for until its bell is created, then returned. */
async function noticeFor(what: string, match: (row: NoticeRow) => boolean, types: string[] = R4_TYPES): Promise<NoticeRow> {
  await expect
    .poll(async () => (await ledger(types)).filter(match).map((r) => r.bell_status), { message: what, timeout: SERVER_WAIT })
    .toContain('created');
  const row = (await ledger(types)).find((r) => match(r) && r.bell_status === 'created');
  if (!row) throw new Error(`${what}: no row`);
  return row;
}

const uniqueSorted = (ids: string[]) => [...new Set(ids)].sort();

/** Exactly these people, and nobody else, have a ledger row of the occurrence. */
async function expectRecipients(what: string, match: (row: NoticeRow) => boolean, expected: string[], types: string[] = R4_TYPES): Promise<void> {
  await expect
    .poll(async () => uniqueSorted((await ledger(types)).filter(match).map((r) => r.recipient)), { message: what, timeout: SERVER_WAIT })
    .toEqual(uniqueSorted(expected));
}

async function bellTitle(user: string, key: string | null): Promise<string | null> {
  if (!key) return null;
  const [row] = await sql<{ title: string }>(
    'SELECT title FROM public.user_notifications WHERE user_id = $1 AND idempotency_key = $2',
    [user, key]
  );
  return row?.title ?? null;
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

async function activeAssignmentOf(courseYearId: string): Promise<{ id: string; person: string | null } | null> {
  const [row] = await sql<{ id: string; person: string | null }>(
    `SELECT id::text AS id, person_id::text AS person FROM public.diseno_assignment WHERE course_year_id = $1 AND is_active`,
    [courseYearId]
  );
  return row ?? null;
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

interface PromesaRow {
  state: string;
  deleted: boolean;
  fecha: string | null;
  hitos: number;
  providers: string[];
  nace_de: string | null;
}

async function promesaRow(id: string): Promise<PromesaRow | null> {
  const [row] = await sql<PromesaRow>(
    `SELECT p.state, (p.deleted_at IS NOT NULL) AS deleted, t.fecha::text AS fecha, p.nace_de::text AS nace_de,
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

/** The condiciones of the terms in force. */
async function condicionesOf(promesaId: string): Promise<{ id: string; texto: string; answer: string; alert: string }[]> {
  return sql<{ id: string; texto: string; answer: string; alert: string }>(
    `SELECT c.id::text AS id, c.texto, c.answer, c.alert_state AS alert FROM public.diseno_condicion c
       JOIN public.diseno_promesa p ON p.id = c.promesa_id AND p.current_terms_id = c.terms_id
      WHERE c.promesa_id = $1::uuid AND c.removed_at IS NULL ORDER BY c.created_at`,
    [promesaId]
  );
}

/** The open renegotiation's terms and its condiciones (none when no renegotiation is open). */
async function proposedTermsOf(promesaId: string): Promise<{ id: string; condiciones: { id: string; texto: string; answer: string }[] } | null> {
  const [terms] = await sql<{ id: string }>(
    `SELECT id::text AS id FROM public.diseno_promesa_terms WHERE promesa_id = $1::uuid AND status = 'proposed'`,
    [promesaId]
  );
  if (!terms) return null;
  const condiciones = await sql<{ id: string; texto: string; answer: string }>(
    `SELECT id::text AS id, texto, answer FROM public.diseno_condicion
      WHERE terms_id = $1::uuid AND removed_at IS NULL ORDER BY created_at`,
    [terms.id]
  );
  return { id: terms.id, condiciones };
}

/** The status of the renegotiation terms of a promesa, newest last. */
async function renegotiationStatuses(promesaId: string): Promise<{ id: string; status: string }[]> {
  return sql<{ id: string; status: string }>(
    `SELECT id::text AS id, status FROM public.diseno_promesa_terms
      WHERE promesa_id = $1::uuid AND kind = 'renegotiation' ORDER BY terms_no`,
    [promesaId]
  );
}

/** The hitos of the terms in force, with their keys. */
async function hitosOf(promesaId: string): Promise<{ key: string; nombre: string; state: string; terms: string }[]> {
  return sql<{ key: string; nombre: string; state: string; terms: string }>(
    `SELECT h.hito_key::text AS key, h.nombre, h.state, h.terms_id::text AS terms FROM public.diseno_hito h
       JOIN public.diseno_promesa p ON p.id = h.promesa_id AND p.current_terms_id = h.terms_id
      WHERE h.promesa_id = $1::uuid AND h.removed_at IS NULL ORDER BY h.mes_inicio, h.created_at`,
    [promesaId]
  );
}

async function hitoNamed(promesaId: string, nombre: string): Promise<{ key: string; state: string; terms: string }> {
  const hito = (await hitosOf(promesaId)).find((h) => h.nombre === nombre);
  if (!hito) throw new Error(`no hito «${nombre}»`);
  return hito;
}

/** The people the database tells as the audience of a promesa (`diseno_promesa_audience`). */
async function audienceOf(promesaId: string): Promise<string[]> {
  const rows = await sql<{ id: string }>('SELECT person_id::text AS id FROM public.diseno_promesa_audience($1::uuid)', [promesaId]);
  return rows.map((r) => r.id);
}

/** The diseño's active collaborators. */
async function collaboratorsOf(disenoId: string): Promise<string[]> {
  const rows = await sql<{ id: string }>(
    `SELECT person_id::text AS id FROM public.diseno_collaborator
      WHERE diseno_id = $1::uuid AND removed_at IS NULL AND public.diseno_is_collaborator_for(person_id, diseno_id)`,
    [disenoId]
  );
  return rows.map((r) => r.id);
}

// ── The invented people, the community and the rubric ───────────────────────────────────────────────────────────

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
    [id, PRIMARY, PEOPLE[key].community]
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
  await sql('DELETE FROM public.user_roles WHERE user_id = $1::uuid AND community_id = $2::uuid', [marta, COMMUNITY_ONE]);
}

/** The community, with the primary school's generation when it has one (the school asks for it). */
async function arrangeCommunity(): Promise<void> {
  await sql(
    `INSERT INTO public.growth_communities (id, school_id, generation_id, name, description)
     SELECT $1::uuid, $2, (SELECT g.id FROM public.generations g WHERE g.school_id = $2 ORDER BY g.id LIMIT 1), $3, $4
     ON CONFLICT (id) DO NOTHING`,
    [COMMUNITY_ONE, PRIMARY, 'Comunidad Sintetica Seguimiento Uno', JSON.stringify(MARK)]
  );
}

async function removeCommunity(): Promise<void> {
  await sql('DELETE FROM public.user_roles WHERE community_id = $1::uuid', [COMMUNITY_ONE]);
  await sql('DELETE FROM public.growth_communities WHERE id = $1::uuid', [COMMUNITY_ONE]);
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

// ── Waiting for what the page asks and draws ───────────────────────────────────────────────────────────────────

/** The next answer to `method path` in this page (the path without its query). Registered before the action. */
function answer(page: Page, path: string, method = 'GET') {
  const waiting = page.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path);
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
 * Tests 1 and 13: with the school off, release 4's two new routes and the act route answer the one 404 for the
 * person, with well-formed bodies (own requests), and the promesa page is not found.
 */
async function expectRelease4Off(page: Page, who: string, disenoId: string, promesaId: string): Promise<void> {
  await expectNotFound(page, promesaPath(promesaId));
  await expectRouteNotFound(
    await page.request.post(reconocimientosApi(promesaId), { data: { texto: 'Reconocimiento sintético', hitoKey: null } }),
    `${who}: POST the reconocimientos route`
  );
  await expectRouteNotFound(await page.request.get(cierresApi(disenoId)), `${who}: GET the closings route`);
  await expectRouteNotFound(
    await page.request.post(actApi(promesaId), {
      data: { act: 'avance', expectedState: 'prometida', expectedRound: 1, expectedTermsId: randomUUID(), texto: 'Avance sintético' },
    }),
    `${who}: POST an avance to the act route`
  );
  await expectRouteNotFound(
    await page.request.post(actApi(promesaId), {
      data: { act: 'abrir_reclamo', expectedState: 'cumplimiento_declarado', expectedRound: 1, expectedTermsId: randomUUID(), texto: 'Reclamo sintético' },
    }),
    `${who}: POST a reclamo to the act route`
  );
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
  ocupada: boolean;
}

interface RutaAnswer {
  vias: { area: string; procesos: { procesoName: string | null; practicas: RutaPractica[] }[] }[];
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
  await expect(estado).toHaveText('Guardado', { timeout: SERVER_WAIT });
  await expect(estado.locator('svg')).toHaveCount(1);
  await expect(page.getByTestId('guardar-borrador')).toBeEnabled();
}

interface HitoInput {
  nombre: string;
  mes: string;
  fin: string;
  evidencia: string;
}

interface DraftInput {
  partida: number;
  prometido: number;
  fecha: string;
  evidencia: string;
  condicion: { texto: string; providerName: string } | null;
  hitos: HitoInput[];
}

/** Cards 2 to 5 of a new promesa whose práctica is chosen, with one or more hitos; answers the promesa's id. */
async function fillNewDraft(page: Page, draft: DraftInput): Promise<string> {
  const form = page.getByTestId('formulario-promesa');
  const niveles = form.getByTestId('tarjeta-2');
  await niveles.locator(`[data-testid="partida-opcion"][data-nivel="${draft.partida}"]`).getByRole('radio').check();
  const promesaId = await promesaIdFromUrl(page);
  if (draft.condicion) {
    await form.getByTestId('proponer').click();
    await expect(form.getByTestId('proponer-error')).toContainText('elige el nivel de partida y un nivel prometido más alto');
    await expect(form.getByTestId('tarjeta-2-error')).toBeVisible();
  }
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
  for (const [i, h] of draft.hitos.entries()) {
    await card5.getByTestId('hito-agregar').click();
    await expect(card5.getByTestId('hito')).toHaveCount(i + 1);
    const hito = card5.getByTestId('hito').last();
    await hito.getByTestId('hito-nombre').fill(h.nombre);
    await hito.getByTestId('hito-mes').fill(h.mes);
    await hito.getByTestId('hito-fin').fill(h.fin);
    await hito.getByTestId('hito-evidencia').fill(h.evidencia);
  }
  await saveDraft(page);
  return promesaId;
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

/** One act through the act route, as the signed-in person (own request), from the view they read now. */
async function actAs(page: Page, promesaId: string, act: string, extra: Record<string, unknown> = {}): Promise<void> {
  const view = await viewOf(page, promesaId);
  if (!view) throw new Error(`the person cannot read promesa ${promesaId}`);
  const response = await page.request.post(actApi(promesaId), { data: actBody(view, act, extra) });
  expect(response.status(), `${act} on ${promesaId}`).toBe(200);
}

async function openPromesa(page: Page, promesaId: string): Promise<void> {
  expect((await page.goto(promesaPath(promesaId)))?.status(), `the promesa page ${promesaId}`).toBe(200);
  await expect(page.getByTestId('promesa')).toBeVisible();
}

/** A click that sends an act: the act's status, then the page's own sentence (the view is read again after it). */
async function acted(page: Page, promesaId: string, click: () => Promise<void>, done: string): Promise<void> {
  const sent = answer(page, actApi(promesaId), 'POST');
  await click();
  expect((await sent).status(), `the act on ${promesaId}`).toBe(200);
  await expect(page.getByTestId('promesa-aviso')).toHaveText(done, { timeout: SERVER_WAIT });
}

/** The home's «Esperan tu respuesta»: the entry of this kind with these words, opened. */
async function openFromHome(page: Page, kind: string, title: string, promesaId: string): Promise<void> {
  expect((await page.goto(HOME_PATH))?.status(), 'the home').toBe(200);
  const esperan = page.getByTestId('esperan');
  await expect(esperan.getByRole('heading', { name: 'Esperan tu respuesta', exact: true })).toBeVisible();
  const item = esperan.locator(`[data-testid="esperan-promesa"][data-kind="${kind}"]`).filter({ hasText: title });
  await expect(item, `the ${kind} entry: ${title}`).toHaveCount(1);
  await expect(item.getByTestId('esperan-promesa-abrir')).toHaveAttribute('href', promesaPath(promesaId));
  await item.getByTestId('esperan-promesa-abrir').click();
  await expect(page).toHaveURL(new RegExp(`${promesaPath(promesaId)}$`));
  await expect(page.getByTestId('promesa')).toBeVisible();
}

/** A participant whose last task cleared gets a neutral destination, without a record. */
async function expectNotWaiting(page: Page, kind: string, title: string): Promise<void> {
  expect((await page.goto(HOME_PATH))?.status()).toBe(200);
  await expect(page.getByTestId('diseno-volver')).toContainText('No tienes tareas pendientes');
  await expect(page.getByTestId('diseno-ir-panel')).toHaveAttribute('href', '/dashboard');
  await expect(page.locator(`[data-testid="esperan-promesa"][data-kind="${kind}"]`).filter({ hasText: title })).toHaveCount(0);
}

/** S24: every link inside the promesa page answers (own requests for the platform's, a new tab for the evidence's). */
async function expectLinksAnswer(page: Page, what: string): Promise<void> {
  const links = await page
    .getByTestId('promesa')
    .locator('a[href]')
    .evaluateAll((nodes) => nodes.map((n) => ({ href: n.getAttribute('href') ?? '', target: n.getAttribute('target'), rel: n.getAttribute('rel') })));
  for (const link of links) {
    if (link.href.startsWith('/') && !link.href.startsWith('//')) {
      expect((await page.request.get(link.href)).status(), `${what}: ${link.href}`).toBe(200);
    } else {
      expect(link.href, `${what}: an outside link is an https address`).toMatch(/^https:\/\//);
      expect(link.target, `${what}: ${link.href} opens in a new tab`).toBe('_blank');
      expect(link.rel ?? '', `${what}: ${link.href}`).toContain('noopener');
    }
  }
}

/** Every R4 ledger row says no level (S22: no notice or e-mail contains a level). */
function expectNoLevel(rows: NoticeRow[]): void {
  const words = [/nivel/i, ...Object.values(LEVEL_NAMES).map((name) => new RegExp(name, 'i'))];
  for (const row of rows) {
    for (const text of [row.title ?? '', row.description ?? '']) {
      for (const word of words) expect(text, `event ${row.event_no} to ${row.recipient}`).not.toMatch(word);
    }
  }
}

test.describe('Diseño 2027, release 4: realising and closing a promesa', () => {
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

  let ids: Record<'admin' | 'directivo' | 'docente' | 'marta', string>;
  const pid = {} as Record<PersonKey, string>;
  const names = {} as Record<PersonKey | 'marta', string>;
  let courseKey = '';
  let rubric: { area: string; grade: number | null } = { area: '', grade: null };
  let schoolYearId = '';
  let courseYearId = '';
  let diseno: { id: string; label: string } = { id: '', label: '' };
  /** The course as the screens and the notices say it («5° A»; a label with no grade stem stays as it is). */
  let short = '';
  /** Three prácticas of the synthetic rubric that have no open promesa, for the three promesas of this run. */
  let practicas: RutaPractica[] = [];
  let p1 = '';
  let p2 = '';
  let p3 = '';
  /** The promesa born from the second one's reparación. */
  let p2n = '';

  /** As the directivo, through the product's own route (as release 2's spec assigns the course). */
  async function assignCourse(browser: Browser, personId: string): Promise<void> {
    const directivo = await as(browser, 'directivo');
    const response = await directivo.request.post(`${D27_API}/assign`, {
      data: { school_id: PRIMARY, school_year_id: schoolYearId, course_year_id: courseYearId, person_id: personId },
    });
    expect(response.status(), `POST ${D27_API}/assign`).toBe(200);
  }

  /**
   * Closes this run's open promesas (and what an earlier run of this spec left that the person a cargo can close)
   * through the act route: a promesa made is revoked, a closing waits for the contraparte's answer, a draft is
   * withdrawn and deleted.
   */
  async function closeOpenPromesas(browser: Browser): Promise<void> {
    if (!diseno.id) return;
    const marta = await as(browser, 'inactiveConsultor');
    const openRows = () =>
      sql<{ id: string; state: string; contraparte: string | null }>(
        `SELECT id::text AS id, state, contraparte_id::text AS contraparte FROM public.diseno_promesa
          WHERE diseno_id = $1::uuid AND deleted_at IS NULL
            AND state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo')
          ORDER BY created_at`,
        [diseno.id]
      );
    for (let pass = 0; pass < 3; pass += 1) {
      const rows = await openRows();
      if (rows.length === 0) return;
      for (const promesa of rows) {
        const ours = pid.lucia !== undefined && promesa.contraparte === pid.lucia;
        if (promesa.state === 'prometida' || promesa.state === 'en_renegociacion') {
          await actAs(marta, promesa.id, 'revocar', { reason: 'Cierre sintético de la prueba.' });
        } else if (promesa.state === 'borrador') {
          await actAs(marta, promesa.id, 'eliminar');
        } else if (promesa.state === 'propuesta' || promesa.state === 'devuelta') {
          await actAs(marta, promesa.id, 'retirar');
        } else if (ours && promesa.state === 'cumplimiento_declarado') {
          await actAs(await as(browser, 'lucia'), promesa.id, 'declarar_satisfaccion', { reconocimiento: 'Cierre sintético de la prueba.' });
        } else if (ours && promesa.state === 'en_reclamo') {
          const [pending] = await sql<{ n: number }>(
            `SELECT count(*)::int AS n FROM public.diseno_reparacion WHERE promesa_id = $1::uuid AND decision = 'pending'`,
            [promesa.id]
          );
          if (pending.n === 0) {
            await actAs(marta, promesa.id, 'proponer_reparacion', { texto: 'Reparación sintética de cierre.', nuevaPromesaFollows: false });
          }
          await actAs(await as(browser, 'lucia'), promesa.id, 'aceptar_reparacion');
        }
      }
    }
  }

  test.beforeAll(async () => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    ids = {
      admin: await userId('admin'),
      directivo: await userId('directivo'),
      docente: await userId('docente'),
      marta: await userId('inactiveConsultor'),
    };
    // What a failed earlier run may have left.
    await switchOffBySql();
    await removeNotices(ALL_TYPES);
    await removePeople();
    await removeMartaRoles(ids.marta);
    await removeCommunity();
    await removeRubric();

    const context = await ensure2026Context(ids.docente);
    courseKey = await courseKeyOf(ids.docente);
    rubric = await arrangeRubric(courseKey);
    await arrangeCommunity();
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
    test.info().annotations.push({ type: 'diseno-2027-2026-context', description: context });
    test.info().annotations.push({ type: 'diseno-2027-rubric-area', description: rubric.area });
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const steps: (() => Promise<unknown>)[] = [
      async () => {
        // A run that stopped half-way: the course a cargo of Marta again while the school is on.
        if (!(await switchStates())[PRIMARY] || !courseYearId || !schoolYearId) return;
        if ((await activeAssignmentOf(courseYearId))?.person !== ids.marta) await assignCourse(browser, ids.marta);
      },
      async () => {
        if (!(await switchStates())[PRIMARY]) return;
        await closeOpenPromesas(browser);
      },
      switchOffBySql,
      () => removeNotices(ALL_TYPES),
      removePeople,
      () => (ids ? removeMartaRoles(ids.marta) : Promise.resolve()),
      removeCommunity,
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

  test('S20 off: the reconocimientos route, the closings route and the act route answer the one 404 for the person a cargo and the contraparte', async ({
    browser,
  }) => {
    test.setTimeout(TEST_TIMEOUT);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    // The course's real diseño when an earlier run opened it, else a made-up one; a made-up promesa: the answer is the same.
    const disenoId = (await existingDiseno(courseKey))?.id ?? randomUUID();
    for (const key of ['inactiveConsultor', 'lucia'] as const) {
      await expectRelease4Off(await as(browser, key), key, disenoId, randomUUID());
    }
  });

  test('the ground: the school on, 2027 confirmed with Marta a cargo, Lucía contraparte, Irene collaborator, three promesas «Prometida»', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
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
    if ((await activeAssignmentOf(courseYearId))?.person !== ids.marta) {
      await post('assign', { school_year_id: schoolYearId, course_year_id: courseYearId, person_id: ids.marta });
    }
    if ((await yearRow())!.status !== 'confirmed') await post('confirm', { school_year_id: schoolYearId });
    expect(await yearRow()).toMatchObject({ status: 'confirmed', stage_confirmed: true });
    expect((await activeAssignmentOf(courseYearId))?.person).toBe(ids.marta);
    diseno = (await disenoOf(courseYearId))!;
    expect(diseno, 'the course\'s diseño').not.toBeNull();
    short = subjectShortLabel(diseno.label, 'course');

    // The vía of the synthetic rubric has no ruta yet, or this rubric's.
    const basis = await sql<{ snapshot: string }>(
      'SELECT template_snapshot_id::text AS snapshot FROM public.diseno_ruta_basis WHERE diseno_id = $1::uuid AND area = $2',
      [diseno.id, rubric.area]
    );
    for (const b of basis) expect(b.snapshot, 'the vía rests on the synthetic rubric').toBe(RUBRIC_SNAPSHOT_ID);

    // Lucía, Marta's contraparte (Ana, the product's route); Irene, a collaborator of the course (Marta, the product's route).
    const contraparte = await directivo.request.post(CONTRAPARTES_API, {
      data: { year: DESIGN_YEAR, realizadorId: ids.marta, contraparteId: pid.lucia },
    });
    expect(contraparte.status(), `POST ${CONTRAPARTES_API}`).toBe(200);
    const marta = await as(browser, 'inactiveConsultor');
    const added = await marta.request.post(peopleApi(diseno.id), { data: { personIds: [pid.irene] } });
    expect(added.status(), `POST ${peopleApi(diseno.id)}`).toBe(200);
    expect(await collaboratorsOf(diseno.id)).toContain(pid.irene);

    // What a failed earlier run left open is closed, through the act route.
    await closeOpenPromesas(browser);

    // The ruta as the person a cargo reads it (own request): the synthetic rubric's six prácticas.
    const read = await marta.request.get(rutaApi(diseno.id));
    expect(read.status(), `GET ${rutaApi(diseno.id)}`).toBe(200);
    const ruta = (await read.json()) as RutaAnswer;
    const via = ruta.vias.find((v) => v.area === rubric.area);
    expect(via, 'the vía of the synthetic rubric').toBeDefined();
    const all = via!.procesos.flatMap((p) => p.practicas);
    expect(all.map((p) => p.practicaName)).toEqual(PRACTICA_NAMES);
    practicas = all.filter((p) => !p.ocupada).slice(0, 3);
    expect(practicas.length, 'three prácticas without an open promesa').toBe(3);

    // Three promesas through the form, each proposed from it.
    const draft = async (practica: RutaPractica, input: DraftInput): Promise<string> => {
      expect((await marta.goto(`${formPath(diseno.id)}?practica=${encodeURIComponent(practica.practicaKey)}`))?.status()).toBe(200);
      await expect(marta.getByTestId('practica-practica')).toHaveValue(practica.practicaKey);
      const id = await fillNewDraft(marta, input);
      await expect.poll(async () => (await promesaRow(id))?.hitos, { timeout: SERVER_WAIT }).toBe(input.hitos.length);
      if (input.condicion) {
        // Hold the real read after the write. The banner, controls and status must change together.
        await openPromesa(marta, id);
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        await marta.route(promesaApi(id), async (route) => {
          await gate;
          await route.continue();
        }, { times: 1 });
        const read = marta.waitForRequest((r) => new URL(r.url()).pathname === promesaApi(id) && r.method() === 'GET');
        const propose = marta.getByTestId('acto-proponer');
        try {
          await propose.click();
          await read;
          await expect(propose).toBeDisabled();
          await expect(marta.getByTestId('acto-eliminar')).toBeDisabled();
          await expect(marta.getByTestId('promesa-aviso')).toHaveCount(0);
        } finally {
          release();
        }
        await expect(marta.getByTestId('promesa-aviso')).toHaveText('Propusiste la promesa.');
        await expect(marta.getByTestId('acto-eliminar')).toHaveCount(0);
        await expect(propose).toHaveCount(0);
        await expect(marta.getByTestId('condicion-respuesta')).toHaveText('Espera respuesta');
        await expect(marta.getByTestId('historia-linea').filter({ hasText: 'propuso la promesa' })).toHaveCount(1);
      } else {
        await marta.getByTestId('proponer').click();
      }
      await expect(marta).toHaveURL(new RegExp(`${promesaPath(id)}$`), { timeout: SERVER_WAIT });
      await expect(marta.getByTestId('promesa-estado')).toContainText('Propuesta');
      return id;
    };
    p1 = await draft(practicas[0], {
      partida: 1,
      prometido: 3,
      fecha: '2027-11-30',
      evidencia: 'Planificaciones compartidas del curso.',
      condicion: { texto: COND, providerName: names.raul },
      hitos: [
        { nombre: HITO_UNO, mes: '2027-03', fin: '2027-05-31', evidencia: 'Planificaciones de marzo a mayo' },
        { nombre: HITO_DOS, mes: '2027-06', fin: '2027-09-30', evidencia: 'Registros de junio a septiembre' },
      ],
    });
    await expect.poll(async () => (await promesaRow(p1))?.providers, { timeout: SERVER_WAIT }).toEqual([pid.raul]);
    p2 = await draft(practicas[1], {
      partida: 0,
      prometido: 2,
      fecha: '2027-10-29',
      evidencia: 'Trabajos del curso revisados.',
      condicion: null,
      hitos: [{ nombre: HITO_P2, mes: '2027-04', fin: '2027-07-30', evidencia: 'Trabajos revisados' }],
    });
    p3 = await draft(practicas[2], {
      partida: 1,
      prometido: 2,
      fecha: '2027-11-15',
      evidencia: 'Pautas de observación del curso.',
      condicion: null,
      hitos: [{ nombre: HITO_P3, mes: '2027-05', fin: '2027-08-31', evidencia: 'Pautas aplicadas' }],
    });

    // Lucía accepts each and Raúl answers «Cuenta conmigo» (their own requests): the three are «Prometida».
    const lucia = await as(browser, 'lucia');
    for (const id of [p1, p2, p3]) await actAs(lucia, id, 'aceptar');
    const raul = await as(browser, 'raul');
    const [cond] = await condicionesOf(p1);
    await actAs(raul, p1, 'cuenta_conmigo', { condicionId: cond.id });
    expect(await promesaRow(p1)).toMatchObject({ state: 'prometida', hitos: 2, providers: [pid.raul] });
    expect((await promesaRow(p2))?.state).toBe('prometida');
    expect((await promesaRow(p3))?.state).toBe('prometida');

    // A clean ledger from here.
    await removeNotices([...R4_TYPES, ...R3_TYPES]);
  });

  test('S15b S22 avances and hitos: an avance answered once; a hito declared, returned, declared again and closed with a reconocimiento; events 13 and 14 to the right people only', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    await openPromesa(marta, p1);
    await expect(marta.getByTestId('promesa-estado')).toContainText('Prometida');
    // The Gantt draws both hitos and the closing.
    const gantt = marta.getByTestId('carta-gantt');
    await expect(gantt.getByRole('heading', { name: 'Carta Gantt 2027', exact: true })).toBeVisible();
    await expect(gantt.getByTestId('carta-gantt-fila')).toHaveCount(2);
    await expect(marta.getByTestId('seguimiento-hitos-cuenta')).toHaveText('0 de 2 cerrados');
    await expect(marta.getByTestId('dato-hitos')).toContainText('0 de 2 cerrados');

    // S62: a second tab advances the revision while an unsent note is open.
    await marta.getByTestId('acto-avance').click();
    const pending = marta.getByTestId('avance-dialogo');
    await pending.getByTestId('avance-texto').fill(AVANCE);
    const other = await marta.context().newPage();
    try {
      await openPromesa(other, p1);
      await other.getByTestId('acto-claustro').click();
      await other.getByTestId('claustro-fecha').fill('2027-03-18');
      const saved = answer(other, actApi(p1), 'POST');
      await other.getByTestId('claustro-guardar').click();
      expect((await saved).status()).toBe(200);
      await expect(other.getByTestId('dato-claustro')).toContainText('18 de marzo');
      const stale = answer(marta, actApi(p1), 'POST');
      await pending.getByTestId('avance-confirmar').click();
      expect((await stale).status()).toBe(409);
      await expect(pending.getByTestId('avance-error')).toContainText('Alguien cambió esta promesa');
      await expect(pending.getByTestId('avance-texto')).toHaveValue(AVANCE);
      await expect(marta.getByTestId('dato-claustro')).toContainText('18 de marzo');
      await pending.getByTestId('avance-cancelar').click();
    } finally {
      await other.close();
    }

    // Marta writes an avance with a link.
    await marta.getByTestId('acto-avance').click();
    const avanceDialog = marta.getByTestId('avance-dialogo');
    await expect(avanceDialog.getByTestId('guia-g11')).toBeVisible();
    await expect(avanceDialog).toBeVisible();
    await avanceDialog.getByTestId('avance-texto').fill(AVANCE);
    await avanceDialog.getByTestId('avance-enlaces-url-0').fill(AVANCE_LINK);
    await avanceDialog.getByTestId('avance-enlaces-label-0').fill('Registro del avance');
    await acted(marta, p1, () => avanceDialog.getByTestId('avance-confirmar').click(), DONE.avance);
    await expect(avanceDialog).toHaveCount(0);
    const avanceItem = marta.getByTestId('seguimiento-avance').filter({ hasText: AVANCE });
    await expect(avanceItem).toHaveCount(1);
    await expect(avanceItem.getByTestId('seguimiento-avance-enlaces').getByRole('link')).toHaveAttribute('href', AVANCE_LINK);
    await expect(marta.getByTestId('seguimiento-avances-cuenta')).toHaveText('1 nota');
    const [avance] = await sql<{ id: string }>(
      'SELECT id::text AS id FROM public.diseno_avance WHERE promesa_id = $1::uuid ORDER BY created_at DESC LIMIT 1',
      [p1]
    );

    // Event 14: a notice to the contraparte and the collaborators, nobody else.
    const isAvance = (r: NoticeRow) => r.event_no === 14 && r.occurrence === `avance:${avance.id}`;
    const toLucia14 = await noticeFor('event 14 to Lucía', (r) => isAvance(r) && r.recipient === pid.lucia);
    expect(toLucia14).toMatchObject({ channel: 'notice', email_status: 'not_applicable' });
    expect(await bellTitle(pid.lucia, toLucia14.idempotency_key)).toBe(`${names.marta} dio cuenta de un avance`);
    const collaborators = (await collaboratorsOf(diseno.id)).filter((id) => id !== ids.marta);
    expect(collaborators).toContain(pid.irene);
    await expectRecipients('event 14', isAvance, [pid.lucia, ...collaborators]);
    const toIrene14 = await noticeFor('event 14 to Irene', (r) => isAvance(r) && r.recipient === pid.irene);
    expect(await bellTitle(pid.irene, toIrene14.idempotency_key)).toBe(`${names.marta} dio cuenta de un avance`);

    // Lucía answers it, once.
    const lucia = await as(browser, 'lucia');
    await openPromesa(lucia, p1);
    const luciaAvance = lucia.getByTestId('seguimiento-avance').filter({ hasText: AVANCE });
    await luciaAvance.getByTestId('seguimiento-avance-responder').click();
    await luciaAvance.getByTestId('avance-respuesta-texto').fill(AVANCE_RESPUESTA);
    await acted(lucia, p1, () => luciaAvance.getByTestId('avance-respuesta-enviar').click(), DONE.responder_avance);
    await expect(luciaAvance.getByTestId('seguimiento-avance-respuesta')).toContainText(AVANCE_RESPUESTA);
    await expect(luciaAvance.getByTestId('seguimiento-avance-responder')).toHaveCount(0);

    // Marta declares the first hito: the form's sentences without a note and a link, then with them.
    const hito1 = await hitoNamed(p1, HITO_UNO);
    await openPromesa(marta, p1);
    const martaHito = marta.getByTestId('seguimiento-hito').filter({ hasText: HITO_UNO });
    await expect(martaHito).toHaveAttribute('data-state', 'pendiente');
    await martaHito.getByTestId('seguimiento-hito-declarar').click();
    const declarar = marta.getByTestId('declarar-hito-dialogo');
    await expect(declarar).toBeVisible();
    await declarar.getByTestId('declarar-hito-confirmar').click();
    await expect(declarar.getByText('Escribe qué se hizo.', { exact: true })).toBeVisible();
    await expect(declarar.getByTestId('declarar-hito-enlaces-error')).toHaveText('Agrega al menos un enlace a la evidencia.');
    await declarar.getByTestId('declarar-hito-nota').fill(HITO_NOTA);
    await declarar.getByTestId('declarar-hito-enlaces-url-0').fill(HITO_LINK);
    await acted(marta, p1, () => declarar.getByTestId('declarar-hito-confirmar').click(), DONE.declarar_hito);
    await expect(declarar).toHaveCount(0);
    await expect(martaHito).toHaveAttribute('data-state', 'cumplimiento_declarado');
    await expect(martaHito.getByTestId('seguimiento-hito-estado')).toHaveText('Cumplimiento declarado');

    // Event 13 «declarado»: the contraparte only, with its e-mail.
    const declared = (r: NoticeRow) => r.event_no === 13 && r.occurrence.startsWith(`hito:${hito1.key}:`) && r.occurrence.includes(':declarar_hito:');
    const toLucia13 = await noticeFor('event 13 declared to Lucía', (r) => declared(r) && r.recipient === pid.lucia);
    expect(toLucia13.channel).toBe('notice_email');
    expect(await bellTitle(pid.lucia, toLucia13.idempotency_key)).toBe(`${names.marta} declaró cumplido un hito`);
    await expectRecipients('event 13 declared', declared, [pid.lucia]);

    // Lucía finds it under «Esperan tu respuesta» and returns it with a comment.
    const hitoWaits = `${names.marta} declaró cumplido un hito de su promesa: «${practicas[0].practicaName}»`;
    await openFromHome(lucia, 'hito', hitoWaits, p1);
    const respuesta = lucia.getByTestId('respuesta-hito');
    await expect(respuesta.getByTestId('respuesta-hito-linea')).toContainText(HITO_UNO);
    await respuesta.getByTestId('respuesta-hito-devolver').click();
    const devolver = lucia.getByTestId('devolver-hito-dialogo');
    await expect(devolver).toBeVisible();
    await devolver.getByTestId('devolver-hito-comentario').fill(HITO_DEVOLUCION);
    await acted(lucia, p1, () => devolver.getByTestId('devolver-hito-confirmar').click(), DONE.hito_devolver);
    const luciaHito = lucia.getByTestId('seguimiento-hito').filter({ hasText: HITO_UNO });
    await expect(luciaHito).toHaveAttribute('data-state', 'devuelto');
    await expect(lucia.getByTestId('respuesta-hito')).toHaveCount(0);
    const returned = (r: NoticeRow) => r.event_no === 13 && r.occurrence.startsWith(`hito:${hito1.key}:`) && r.occurrence.includes(':hito_devolver:');
    const toMarta13 = await noticeFor('event 13 returned to Marta', (r) => returned(r) && r.recipient === ids.marta);
    expect(toMarta13.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, toMarta13.idempotency_key)).toBe(`${names.lucia} te devolvió un hito con un comentario`);
    await expectRecipients('event 13 returned', returned, [ids.marta]);

    // Marta reads the comment and declares again.
    await openPromesa(marta, p1);
    await expect(martaHito.getByTestId('seguimiento-hito-devuelto')).toContainText(HITO_DEVOLUCION);
    await martaHito.getByTestId('seguimiento-hito-declarar').click();
    await expect(declarar).toBeVisible();
    await declarar.getByTestId('declarar-hito-nota').fill(HITO_NOTA_2);
    await declarar.getByTestId('declarar-hito-enlaces-url-0').fill(HITO_LINK);
    await acted(marta, p1, () => declarar.getByTestId('declarar-hito-confirmar').click(), DONE.declarar_hito);
    await expect(martaHito).toHaveAttribute('data-state', 'cumplimiento_declarado');

    // Lucía declares her satisfacción with a reconocimiento: the hito is closed.
    await openFromHome(lucia, 'hito', hitoWaits, p1);
    await respuesta.getByTestId('respuesta-hito-texto').fill(HITO_RECONOCIMIENTO);
    await acted(lucia, p1, () => respuesta.getByTestId('respuesta-hito-satisfaccion').click(), DONE.hito_satisfaccion);
    await expect(luciaHito).toHaveAttribute('data-state', 'cerrado');
    await expect(luciaHito.getByTestId('seguimiento-hito-reconocimiento')).toContainText(`«${HITO_RECONOCIMIENTO}»`);
    await expect(lucia.getByTestId('seguimiento-hitos-cuenta')).toHaveText('1 de 2 cerrados');
    expect((await hitoNamed(p1, HITO_UNO)).state).toBe('cerrado');
    // Lucía is only a contraparte here, and of three promesas «Prometida» with nothing else declared: her home is empty.
    await expectNotWaiting(lucia, 'hito', hitoWaits);

    // Event 13 «reconocido»: the realizador with its e-mail, the audience with a notice, nobody else.
    const recognised = (r: NoticeRow) => r.event_no === 13 && r.occurrence.startsWith(`hito:${hito1.key}:`) && r.occurrence.includes(':hito_satisfaccion:');
    const toMartaR = await noticeFor('event 13 recognised to Marta', (r) => recognised(r) && r.recipient === ids.marta);
    expect(toMartaR.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, toMartaR.idempotency_key)).toBe(`${names.lucia} reconoció tu hito`);
    const audience = await audienceOf(p1);
    expect(audience, 'Carla is in the audience').toContain(pid.carla);
    expect(audience, 'Irene, a collaborator with no community, is not').not.toContain(pid.irene);
    await expectRecipients('event 13 recognised', recognised, [ids.marta, ...audience].filter((id) => id !== pid.lucia));
    const toCarla = await noticeFor('event 13 recognised to Carla', (r) => recognised(r) && r.recipient === pid.carla);
    expect(toCarla).toMatchObject({ channel: 'notice', email_status: 'not_applicable' });
    expect(await bellTitle(pid.carla, toCarla.idempotency_key)).toBe(`${names.lucia} reconoció un hito de ${names.marta}`);

    // Carla, of the audience, reads the hito closed with its reconocimiento.
    const carla = await as(browser, 'carla');
    await openPromesa(carla, p1);
    const carlaHito = carla.getByTestId('seguimiento-hito').filter({ hasText: HITO_UNO });
    await expect(carlaHito).toHaveAttribute('data-state', 'cerrado');
    await expect(carlaHito.getByTestId('seguimiento-hito-estado')).toHaveText('Cerrado');
    await expect(carlaHito.getByTestId('seguimiento-hito-reconocimiento')).toContainText(`«${HITO_RECONOCIMIENTO}»`);
    await expect(carla.getByTestId('promesa-actos')).toHaveCount(0);
    await expect(carla.getByTestId('seguimiento-avance-responder')).toHaveCount(0);
  });

  test('S15b S22 the condición alert: Marta warns that Raúl\'s condición is not met; Raúl finds it waiting and answers; Marta reads it resolved; event 15', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const [cond] = await condicionesOf(p1);
    const marta = await as(browser, 'inactiveConsultor');
    await openPromesa(marta, p1);
    const condicion = marta.locator(`[data-testid="condicion"][data-condicion-id="${cond.id}"]`);
    await condicion.getByTestId('alerta-avisar').click();
    const avisar = marta.getByTestId('avisar-dialogo');
    await expect(avisar.getByTestId('guia-g12')).toBeVisible();
    await expect(avisar.getByRole('heading', { name: 'Esta condición no se está cumpliendo', exact: true })).toBeVisible();
    await avisar.getByTestId('avisar-comentario').fill(ALERTA);
    await acted(marta, p1, () => avisar.getByTestId('avisar-confirmar').click(), DONE.alerta_condicion);
    const alerta = condicion.getByTestId('alerta-condicion');
    await expect(alerta).toHaveAttribute('data-alerta', 'not_met');
    await expect(alerta.getByTestId('alerta-badge')).toHaveText('No se está cumpliendo');
    await expect(alerta.getByTestId('alerta-comentario')).toHaveText(`«${ALERTA}»`);
    await expect(alerta.getByTestId('alerta-espera')).toBeVisible();
    await expect(condicion.getByTestId('alerta-avisar')).toHaveCount(0);

    // Event 15: the provider and the contraparte, each with its e-mail, nobody else.
    const alerted = (r: NoticeRow) => r.event_no === 15 && r.occurrence.startsWith(`alert:${cond.id}:`);
    const toRaul = await noticeFor('event 15 to Raúl', (r) => alerted(r) && r.recipient === pid.raul);
    expect(toRaul.channel).toBe('notice_email');
    expect(await bellTitle(pid.raul, toRaul.idempotency_key)).toBe(`${names.marta} avisa que una condición no se está cumpliendo`);
    await expectRecipients('event 15', alerted, [pid.raul, pid.lucia]);
    expect((await noticeFor('event 15 to Lucía', (r) => alerted(r) && r.recipient === pid.lucia)).channel).toBe('notice_email');

    // Raúl finds it under «Esperan tu respuesta» and answers that it is resolved.
    const raul = await as(browser, 'raul');
    const alertWaits = `${names.marta} te avisa que una condición aún no se cumple: «${COND}»`;
    await openFromHome(raul, 'alerta', alertWaits, p1);
    const raulCondicion = raul.locator(`[data-testid="condicion"][data-condicion-id="${cond.id}"]`);
    const tuRespuesta = raulCondicion.getByTestId('alerta-tu-respuesta');
    await expect(tuRespuesta.getByTestId('guia-g12')).toBeVisible();
    await tuRespuesta.getByTestId('alerta-respuesta-comentario').fill(ALERTA_RESPUESTA);
    await acted(raul, p1, () => tuRespuesta.getByTestId('alerta-resuelta').click(), DONE.responder_alerta);
    await expect(raulCondicion.getByTestId('alerta-condicion')).toHaveAttribute('data-alerta', 'resolved');
    await expect(raulCondicion.getByTestId('alerta-tu-respuesta')).toHaveCount(0);
    expect((await condicionesOf(p1))[0].alert).toBe('resolved');
    // Raúl is only the provider of one condición, already answered and its alert resolved: his home is empty.
    await expectNotWaiting(raul, 'alerta', alertWaits);

    // Marta reads the state.
    await openPromesa(marta, p1);
    const resolved = condicion.getByTestId('alerta-condicion');
    await expect(resolved).toHaveAttribute('data-alerta', 'resolved');
    await expect(resolved.getByTestId('alerta-badge')).toHaveText('Resuelta');
    await expect(resolved.getByTestId('alerta-respuesta')).toHaveText(`«${ALERTA_RESPUESTA}»`);
    for (const key of ['lucia', 'carla', 'irene'] as const) {
      const page = await as(browser, key);
      await openPromesa(page, p1);
      await expect(page.getByTestId('alerta-badge')).toHaveText('Resuelta');
      const detail = await page.request.get(promesaApi(p1));
      expect(detail.status()).toBe(200);
      const body = await detail.text();
      const history = await page.getByTestId('promesa-historia').innerText();
      for (const text of [ALERTA, ALERTA_RESPUESTA]) {
        expect(body.includes(text), key).toBe(key === 'lucia');
        expect(history.includes(text), key).toBe(key === 'lucia');
      }
    }
  });

  test('S15b S22 renegotiation (A7a): the old terms stand until Lucía accepts and Raúl says «Cuenta conmigo»; «No puedo» ends a round and Marta is told; Lucía refuses one; Marta withdraws one', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    const lucia = await as(browser, 'lucia');
    const raul = await as(browser, 'raul');

    /** Marta opens «Renegociar», sets the new date (and a condición's new text), writes the reason and proposes. */
    const propose = async (fecha: string, motivo: string, condicionTexto: string | null): Promise<string> => {
      await openPromesa(marta, p1);
      await marta.getByTestId('acto-renegociar').click();
      const dialog = marta.getByTestId('renegociar-dialogo');
      await expect(dialog.getByTestId('guia-g13')).toBeVisible();
      await expect(dialog).toBeVisible();
      await dialog.getByTestId('renegociar-fecha').fill(fecha);
      if (condicionTexto) await dialog.getByTestId('renegociar-condicion').first().getByTestId('renegociar-condicion-texto').fill(condicionTexto);
      await dialog.getByTestId('renegociar-motivo').fill(motivo);
      await acted(marta, p1, () => dialog.getByTestId('renegociar-proponer').click(), DONE.renegociar);
      await expect(dialog).toHaveCount(0);
      await expect(marta.getByTestId('promesa-estado')).toContainText('En renegociación');
      const terms = await proposedTermsOf(p1);
      expect(terms, 'the open renegotiation').not.toBeNull();
      // Event 16 «propuesta» to the contraparte, with its e-mail.
      const proposed = await noticeFor('event 16 proposed to Lucía', (r) => r.event_no === 16 && r.occurrence === `reneg:${terms!.id}` && r.recipient === pid.lucia);
      expect(proposed.channel).toBe('notice_email');
      expect(await bellTitle(pid.lucia, proposed.idempotency_key)).toBe(`${names.marta} te propone renegociar una promesa`);
      await expectRecipients('event 16 proposed', (r) => r.event_no === 16 && r.occurrence === `reneg:${terms!.id}`, [pid.lucia]);
      return terms!.id;
    };
    const renegotiationWaits = `${names.marta} te propone renegociar su promesa: «${practicas[0].practicaName}»`;

    // Round 1: a new date and the condición's new text; the page still says the old terms are in force.
    const before = await promesaRow(p1);
    const t1 = await propose('2027-11-26', MOTIVO_1, COND_NUEVA);
    const propuesta = marta.getByTestId('renegociacion-propuesta');
    await expect(propuesta.getByRole('heading', { name: 'Renegociación propuesta', exact: true })).toBeVisible();
    await expect(propuesta).toContainText('Mientras tanto, la promesa sigue con sus términos actuales.');
    await expect(propuesta.getByTestId('renegociacion-motivo')).toContainText(MOTIVO_1);
    await expect(propuesta.getByTestId('renegociacion-fecha')).toHaveAttribute('data-cambio', 'si');
    await expect(propuesta.getByTestId('renegociacion-evidencia')).toHaveAttribute('data-cambio', 'no');
    await expect(marta.getByTestId('promesa-condiciones')).toContainText(COND);
    expect((await promesaRow(p1))?.fecha).toBe(before!.fecha);
    const [newCond] = (await proposedTermsOf(p1))!.condiciones;
    expect(newCond).toMatchObject({ texto: COND_NUEVA, answer: 'pending' });
    // The changed condición is asked of Raúl again (event 7).
    const asked = await noticeFor(
      'event 7 to Raúl',
      (r) => r.event_no === 7 && r.occurrence.startsWith(`ask:${newCond.id}:`) && r.recipient === pid.raul,
      R3_TYPES
    );
    expect(asked.channel).toBe('notice_email');

    // Lucía accepts from «Esperan tu respuesta»: still «En renegociación», Raúl has not answered.
    await openFromHome(lucia, 'renegociacion', renegotiationWaits, p1);
    const luciaPropuesta = lucia.getByTestId('renegociacion-propuesta');
    await acted(lucia, p1, () => luciaPropuesta.getByTestId('renegociacion-aceptar').click(), DONE.aceptar_renegociacion);
    await expect(luciaPropuesta.getByTestId('renegociacion-estado')).toContainText('ya aceptó los nuevos términos.');
    await expect(luciaPropuesta.getByTestId('renegociacion-estado')).toContainText('Falta la respuesta de 1 condición.');
    await expect(lucia.getByTestId('promesa-estado')).toContainText('En renegociación');
    await expect(luciaPropuesta.getByTestId('renegociacion-aceptar')).toHaveCount(0);
    expect((await promesaRow(p1))?.state).toBe('en_renegociacion');
    const accepted = await noticeFor('event 16 accepted to Marta', (r) => r.event_no === 16 && r.occurrence === `reneg:${t1}:answer` && r.recipient === ids.marta);
    expect(accepted.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, accepted.idempotency_key)).toBe(`${names.lucia} respondió a tu renegociación`);

    // Raúl answers «Cuenta conmigo» on the new terms: «Prometida» with them.
    const conditionWaits = `${names.marta} necesita algo de ti para renegociar: «${COND_NUEVA}»`;
    await openFromHome(raul, 'renegociacion', conditionWaits, p1);
    const raulCond = raul.locator(`[data-testid="renegociacion-condicion"][data-condicion-id="${newCond.id}"]`);
    await expect(raulCond.getByTestId('renegociacion-condicion-cambio')).toHaveText('Cambió');
    await acted(raul, p1, () => raulCond.getByTestId('renegociacion-cuenta-conmigo').click(), DONE.cuenta_conmigo);
    await expect(raul.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(raul.getByTestId('renegociacion-propuesta')).toHaveCount(0);
    await expect(raul.getByTestId('promesa-condiciones')).toContainText(COND_NUEVA);
    expect(await promesaRow(p1)).toMatchObject({ state: 'prometida', fecha: '2027-11-26' });
    expect((await condicionesOf(p1)).map((c) => c.texto)).toEqual([COND_NUEVA]);
    expect((await renegotiationStatuses(p1)).find((t) => t.id === t1)?.status).not.toBe('proposed');
    const reader = await as(browser, 'carla');
    await openPromesa(reader, p1);
    await expect(reader.getByTestId('motivo-vigente')).toContainText(MOTIVO_1);
    await expect(reader.getByTestId('promesa-historia')).not.toContainText(ALERTA);
    await expect(reader.getByTestId('promesa-historia')).not.toContainText(ALERTA_RESPUESTA);
    // The closed hito stays closed under the new terms.
    expect((await hitoNamed(p1, HITO_UNO)).state).toBe('cerrado');

    // Round 2: Raúl's «No puedo» ends it; the old terms stand and Marta is told.
    const t2 = await propose('2027-11-19', MOTIVO_2, COND_OTRA);
    const [otherCond] = (await proposedTermsOf(p1))!.condiciones;
    await openPromesa(raul, p1);
    const raulOther = raul.locator(`[data-testid="renegociacion-condicion"][data-condicion-id="${otherCond.id}"]`);
    await raulOther.getByTestId('renegociacion-no-puedo').click();
    await expect(raulOther.getByText('Escribe un comentario: ayuda a entender por qué no puedes.', { exact: true })).toBeVisible();
    await raulOther.getByTestId('renegociacion-condicion-comentario').fill(NO_PUEDO);
    await acted(raul, p1, () => raulOther.getByTestId('renegociacion-no-puedo').click(), DONE.no_puedo);
    await expect(raul.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(raul.getByTestId('renegociacion-propuesta')).toHaveCount(0);
    expect(await promesaRow(p1)).toMatchObject({ state: 'prometida', fecha: '2027-11-26' });
    expect((await condicionesOf(p1)).map((c) => c.texto)).toEqual([COND_NUEVA]);
    expect((await renegotiationStatuses(p1)).find((t) => t.id === t2)?.status).toBe('declined');
    const noPuedo = await noticeFor('event 16 «No puedo» to Marta', (r) => r.event_no === 16 && r.occurrence === `reneg:${t2}:no_puedo` && r.recipient === ids.marta);
    expect(noPuedo.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, noPuedo.idempotency_key)).toBe(`${names.raul} respondió a tu renegociación`);
    await expectRecipients('event 16 «No puedo»', (r) => r.event_no === 16 && r.occurrence === `reneg:${t2}:no_puedo`, [ids.marta]);

    // Round 3: Lucía keeps the promesa as it is (her comment is required).
    const t3 = await propose('2027-11-12', MOTIVO_3, null);
    await openFromHome(lucia, 'renegociacion', renegotiationWaits, p1);
    await luciaPropuesta.getByTestId('renegociacion-rechazar').click();
    await expect(luciaPropuesta.getByText('Escribe un comentario: ayuda a entender por qué sigue la promesa actual.', { exact: true })).toBeVisible();
    await luciaPropuesta.getByTestId('renegociacion-respuesta-comentario').fill(RECHAZO);
    await acted(lucia, p1, () => luciaPropuesta.getByTestId('renegociacion-rechazar').click(), DONE.rechazar_renegociacion);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(lucia.getByTestId('renegociacion-propuesta')).toHaveCount(0);
    expect(await promesaRow(p1)).toMatchObject({ state: 'prometida', fecha: '2027-11-26' });
    expect((await renegotiationStatuses(p1)).find((t) => t.id === t3)?.status).toBe('declined');
    const refused = await noticeFor('event 16 refused to Marta', (r) => r.event_no === 16 && r.occurrence === `reneg:${t3}:answer:rechazada` && r.recipient === ids.marta);
    expect(await bellTitle(ids.marta, refused.idempotency_key)).toBe(`${names.lucia} respondió a tu renegociación`);

    // Round 4: Marta withdraws it through its confirmation; nobody is told.
    const t4 = await propose('2027-11-05', MOTIVO_4, null);
    await marta.getByTestId('renegociacion-propuesta').getByTestId('renegociacion-retirar').click();
    const confirm = marta.getByTestId('confirmar-retirar-renegociacion');
    await expect(confirm).toBeVisible();
    await acted(marta, p1, () => marta.getByTestId('confirmar-retirar-renegociacion-confirm').click(), DONE.retirar_renegociacion);
    await expect(marta.getByTestId('promesa-estado')).toContainText('Prometida');
    await expect(marta.getByTestId('renegociacion-propuesta')).toHaveCount(0);
    expect(await promesaRow(p1)).toMatchObject({ state: 'prometida', fecha: '2027-11-26' });
    expect((await renegotiationStatuses(p1)).find((t) => t.id === t4)?.status).toBe('abandoned');
    expect((await ledger()).filter((r) => r.occurrence.startsWith(`reneg:${t4}:`))).toEqual([]);
    // The withdrawn round was the one thing that waited for Lucía (the three promesas are «Prometida», no hito declared).
    await expectNotWaiting(lucia, 'renegociacion', renegotiationWaits);
  });

  test('S15b S22 cumplimiento and satisfacción: not offered with a hito open; every field required; Lucía declares satisfacción: «Cumplida»; Carla reads the closing and leaves a reconocimiento; event 19', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    await openPromesa(marta, p1);
    // With the second hito open the view does not offer «Declarar cumplimiento»: the page draws the button disabled,
    // with its reason (PromesaPagina `cumplimientoEspera`: the person a cargo, «Prometida», a hito not «Cerrado»).
    await expect(marta.getByTestId('seguimiento-hito').filter({ hasText: HITO_DOS })).toHaveAttribute('data-state', 'pendiente');
    await expect(marta.getByTestId('acto-declarar-cumplimiento')).toBeDisabled();
    await expect(marta.getByTestId('declarar-cumplimiento-motivo')).toHaveText('Disponible cuando cierres tus hitos');
    await expect(marta.getByTestId('acto-avance')).toBeVisible();

    // The second hito: declared by Marta, closed by Lucía through its pop-up.
    const martaHito2 = marta.getByTestId('seguimiento-hito').filter({ hasText: HITO_DOS });
    await martaHito2.getByTestId('seguimiento-hito-declarar').click();
    const declarar = marta.getByTestId('declarar-hito-dialogo');
    await declarar.getByTestId('declarar-hito-nota').fill(HITO_DOS_NOTA);
    await declarar.getByTestId('declarar-hito-enlaces-url-0').fill(HITO_LINK);
    await acted(marta, p1, () => declarar.getByTestId('declarar-hito-confirmar').click(), DONE.declarar_hito);
    const lucia = await as(browser, 'lucia');
    await openPromesa(lucia, p1);
    const luciaHito2 = lucia.getByTestId('seguimiento-hito').filter({ hasText: HITO_DOS });
    await luciaHito2.getByTestId('seguimiento-hito-satisfaccion').click();
    const satisfaccionHito = lucia.getByTestId('satisfaccion-hito-dialogo');
    await expect(satisfaccionHito).toBeVisible();
    await satisfaccionHito.getByTestId('satisfaccion-hito-texto').fill(HITO_DOS_RECONOCIMIENTO);
    await acted(lucia, p1, () => satisfaccionHito.getByTestId('satisfaccion-hito-confirmar').click(), DONE.hito_satisfaccion);
    await expect(luciaHito2).toHaveAttribute('data-state', 'cerrado');

    // Every hito closed: Marta declares; the window names each missing part first.
    await openPromesa(marta, p1);
    await expect(marta.getByTestId('dato-hitos')).toContainText('2 de 2 cerrados');
    const declararCumplimiento = marta.getByTestId('acto-declarar-cumplimiento');
    await expect(declararCumplimiento).toHaveText('Declarar cumplimiento');
    await expect(declararCumplimiento).toBeEnabled();
    await declararCumplimiento.click();
    const dialog = marta.getByTestId('cumplimiento-dialogo');
    await expect(dialog.getByTestId('guia-g14')).toBeVisible();
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('cumplimiento-confirmar').click();
    await expect(dialog.getByText('Elige el nivel que alcanzaron.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Agrega al menos un enlace a la evidencia.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Agrega al menos un enlace al material de legado.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Escribe esta parte; es necesaria.', { exact: true })).toHaveCount(3);
    await dialog.getByTestId('cumplimiento-nivel').selectOption('3');
    await dialog.getByTestId('cumplimiento-evidencia-url').first().fill('https://example.org/evidencia-sintetica');
    await dialog.getByTestId('cumplimiento-evidencia-label').first().fill('Evidencia del curso');
    await dialog.getByTestId('cumplimiento-legado-url').first().fill('https://example.org/legado-sintetico');
    await dialog.getByTestId('cumplimiento-legado-label').first().fill('Material de legado');
    await dialog.getByTestId('cumplimiento-que-funciono').fill(QUE_FUNCIONO);
    await dialog.getByTestId('cumplimiento-que-no-funciono').fill(QUE_NO_FUNCIONO);
    await dialog.getByTestId('cumplimiento-que-recomiendo').fill(QUE_RECOMIENDO);
    await acted(marta, p1, () => dialog.getByTestId('cumplimiento-confirmar').click(), DONE.declarar_cumplimiento);
    await expect(dialog).toHaveCount(0);
    await expect(marta.getByTestId('promesa-estado')).toContainText('Cumplimiento declarado');
    const cierre = marta.getByTestId('cierre-promesa');
    await expect(cierre.getByTestId('cierre-que-funciono')).toContainText(QUE_FUNCIONO);
    await expect(cierre.getByTestId('cierre-evidencia').getByRole('link')).toHaveAttribute('href', 'https://example.org/evidencia-sintetica');
    expect((await promesaRow(p1))?.state).toBe('cumplimiento_declarado');

    // Event 19 «declarado»: the contraparte only.
    const declared = (r: NoticeRow) => r.event_no === 19 && r.occurrence === `cump:${p1}`;
    const toLucia = await noticeFor('event 19 declared to Lucía', (r) => declared(r) && r.recipient === pid.lucia);
    expect(toLucia.channel).toBe('notice_email');
    expect(await bellTitle(pid.lucia, toLucia.idempotency_key)).toBe(`${names.marta} declaró cumplida su promesa`);
    await expectRecipients('event 19 declared', declared, [pid.lucia]);

    // Lucía, from «Esperan tu respuesta»: the reconocimiento is required, then «Cumplida».
    const cumplimientoWaits = `${names.marta} declaró cumplida su promesa: «${practicas[0].practicaName}»`;
    await openFromHome(lucia, 'cumplimiento', cumplimientoWaits, p1);
    const satisfaccion = lucia.getByTestId('satisfaccion-cierre');
    await expect(satisfaccion.getByTestId('guia-g15')).toBeVisible();
    await satisfaccion.getByTestId('acto-declarar-satisfaccion').click();
    await expect(satisfaccion.getByText('Escribe tu reconocimiento; es necesario para declarar satisfacción.', { exact: true })).toBeVisible();
    await satisfaccion.getByTestId('satisfaccion-reconocimiento').fill(SATISFACCION);
    await acted(lucia, p1, () => satisfaccion.getByTestId('acto-declarar-satisfaccion').click(), DONE.declarar_satisfaccion);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Cumplida');
    await expect(lucia.getByTestId('satisfaccion-cierre')).toHaveCount(0);
    expect((await promesaRow(p1))?.state).toBe('cumplida');
    // The first promesa is «Cumplida»; the second and third are «Prometida» with their hitos not declared: nothing waits.
    await expectNotWaiting(lucia, 'cumplimiento', cumplimientoWaits);

    // Event 19 «satisfacción»: the realizador with its e-mail, the audience with a notice, nobody else.
    const satisfied = (r: NoticeRow) => r.event_no === 19 && r.occurrence === `satis:${p1}`;
    const toMarta = await noticeFor('event 19 satisfacción to Marta', (r) => satisfied(r) && r.recipient === ids.marta);
    expect(toMarta.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, toMarta.idempotency_key)).toBe(`${names.lucia} declaró su satisfacción con tu promesa`);
    const audience = await audienceOf(p1);
    expect(audience).toContain(pid.carla);
    await expectRecipients('event 19 satisfacción', satisfied, [ids.marta, ...audience].filter((id) => id !== pid.lucia));
    const toCarla = await noticeFor('event 19 satisfacción to Carla', (r) => satisfied(r) && r.recipient === pid.carla);
    expect(toCarla).toMatchObject({ channel: 'notice', email_status: 'not_applicable' });
    expect(await bellTitle(pid.carla, toCarla.idempotency_key)).toBe(`${names.lucia} declaró su satisfacción con la promesa de ${names.marta}`);

    // Carla reads the closing and leaves a reconocimiento of her own.
    const carla = await as(browser, 'carla');
    await openPromesa(carla, p1);
    await expect(carla.getByTestId('promesa-estado')).toContainText('Cumplida');
    const carlaCierre = carla.getByTestId('cierre-promesa');
    await expect(carlaCierre.getByTestId('cierre-que-funciono')).toContainText(QUE_FUNCIONO);
    await expect(carlaCierre.getByTestId('cierre-que-recomiendo')).toContainText(QUE_RECOMIENDO);
    await expect(carlaCierre.getByTestId('cierre-reconocimiento')).toContainText(`«${SATISFACCION}»`);
    const reconocimientos = carla.locator('[data-testid="reconocimientos"][data-hito-key=""]');
    await reconocimientos.getByTestId('reconocimiento-campo').fill(AUDIENCIA_RECONOCIMIENTO);
    const left = answer(carla, reconocimientosApi(p1), 'POST');
    await reconocimientos.getByTestId('reconocimiento-dejar').click();
    expect((await left).status(), `POST ${reconocimientosApi(p1)}`).toBe(200);
    await expect(carla.getByTestId('promesa-aviso')).toHaveText(DONE.reconocimiento);
    await expect(reconocimientos.getByTestId('reconocimiento').filter({ hasText: `«${AUDIENCIA_RECONOCIMIENTO}»` })).toHaveCount(1);
    const [row] = await sql<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.diseno_reconocimiento WHERE promesa_id = $1::uuid AND author_id = $2::uuid AND texto = $3',
      [p1, pid.carla, AUDIENCIA_RECONOCIMIENTO]
    );
    expect(row.n).toBe(1);
  });

  test('S15b S22 reclamo and reparación: Lucía opens a reclamo; Marta proposes, Lucía returns, Marta proposes again, Lucía accepts; the promesa born from it; Carla sees only «En reclamo»; event 20', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
    // The second promesa up to «Cumplimiento declarado», through the act route as the people themselves.
    const marta = await as(browser, 'inactiveConsultor');
    const lucia = await as(browser, 'lucia');
    const hito = await hitoNamed(p2, HITO_P2);
    await actAs(marta, p2, 'declarar_hito', { hitoKey: hito.key, note: 'Nota sintética del hito.', links: [{ url: 'https://example.org/hito-dos' }] });
    await actAs(lucia, p2, 'hito_satisfaccion', { hitoKey: hito.key, reconocimiento: 'Reconocimiento sintético del hito.' });
    await actAs(marta, p2, 'declarar_cumplimiento', {
      nivelAlcanzado: 1,
      evidenceLinks: [{ url: 'https://example.org/evidencia-dos', label: 'Evidencia' }],
      materialLegado: [{ url: 'https://example.org/legado-dos', label: 'Legado' }],
      queFunciono: 'Funcionó revisar en parejas.',
      queNoFunciono: 'No funcionó el calendario.',
      queRecomiendo: 'Recomiendo empezar antes.',
    });
    expect((await promesaRow(p2))?.state).toBe('cumplimiento_declarado');

    // Lucía, from «Esperan tu respuesta», opens a reclamo (its words are required).
    const cumplimientoWaits = `${names.marta} declaró cumplida su promesa: «${practicas[1].practicaName}»`;
    await openFromHome(lucia, 'cumplimiento', cumplimientoWaits, p2);
    await lucia.getByTestId('satisfaccion-cierre').getByTestId('acto-abrir-reclamo').click();
    const reclamo = lucia.getByTestId('reclamo-dialogo');
    await expect(reclamo).toBeVisible();
    await expect(reclamo.getByTestId('reclamo-no-es-culpa')).toBeVisible();
    await reclamo.getByTestId('reclamo-confirmar').click();
    await expect(reclamo.getByText('Escribe la diferencia; es necesaria para abrir el reclamo.', { exact: true })).toBeVisible();
    await reclamo.getByTestId('reclamo-campo').fill(RECLAMO);
    await acted(lucia, p2, () => reclamo.getByTestId('reclamo-confirmar').click(), DONE.abrir_reclamo);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('En reclamo');
    await expect(lucia.getByTestId('reclamo-texto')).toHaveText(`«${RECLAMO}»`);
    expect((await promesaRow(p2))?.state).toBe('en_reclamo');
    const [reclamoRow] = await sql<{ id: string }>('SELECT id::text AS id FROM public.diseno_reclamo WHERE promesa_id = $1::uuid', [p2]);
    const opened = (r: NoticeRow) => r.event_no === 20 && r.occurrence === `reclamo:${reclamoRow.id}`;
    const toMarta = await noticeFor('event 20 reclamo to Marta', (r) => opened(r) && r.recipient === ids.marta);
    expect(toMarta.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, toMarta.idempotency_key)).toBe(`${names.lucia} abrió un reclamo sobre tu promesa`);
    await expectRecipients('event 20 reclamo', opened, [ids.marta]);

    /** Carla, of the audience: the state «En reclamo» and none of the words (the page, and her own request). */
    const carla = await as(browser, 'carla');
    const carlaSeesOnlyTheState = async (words: string[]) => {
      await openPromesa(carla, p2);
      await expect(carla.getByTestId('promesa-estado')).toContainText('En reclamo');
      await expect(carla.getByTestId('cierre-solo-en-reclamo')).toContainText('En reclamo');
      await expect(carla.getByTestId('reclamo-texto')).toHaveCount(0);
      await expect(carla.getByTestId('reparacion-texto')).toHaveCount(0);
      const read = await carla.request.get(promesaApi(p2));
      expect(read.status(), 'Carla reads the promesa').toBe(200);
      const body = (await read.json()) as { reclamo?: unknown };
      expect(body.reclamo ?? null, 'Carla\'s view carries no reclamo').toBeNull();
      const text = JSON.stringify(body);
      for (const word of words) expect(text, 'Carla\'s view').not.toContain(word);
    };
    await carlaSeesOnlyTheState([RECLAMO]);

    // Marta proposes a reparación.
    await openPromesa(marta, p2);
    await expect(marta.getByTestId('aviso-reclamo')).toBeVisible();
    const form = marta.getByTestId('reparacion-form');
    await expect(form.getByTestId('guia-g16')).toBeVisible();
    await form.getByTestId('reparacion-campo').fill(REPARACION_1);
    await acted(marta, p2, () => form.getByTestId('acto-proponer-reparacion').click(), DONE.proponer_reparacion);
    await expect(marta.getByTestId('reparacion-decision')).toHaveText('Espera respuesta');
    await expect(marta.getByTestId('reparacion-form')).toHaveCount(0);
    const [rep1] = await sql<{ id: string }>(
      'SELECT id::text AS id FROM public.diseno_reparacion WHERE promesa_id = $1::uuid AND round_no = 1',
      [p2]
    );
    const repaired = (r: NoticeRow) => r.event_no === 20 && r.occurrence === `repar:${rep1.id}`;
    const toLucia = await noticeFor('event 20 reparación to Lucía', (r) => repaired(r) && r.recipient === pid.lucia);
    expect(await bellTitle(pid.lucia, toLucia.idempotency_key)).toBe(`${names.marta} te propone una reparación`);
    await expectRecipients('event 20 reparación', repaired, [pid.lucia]);

    // Lucía returns it from «Esperan tu respuesta» (her comment is required).
    const reparacionWaits = `${names.marta} te propone una reparación: «${practicas[1].practicaName}»`;
    await openFromHome(lucia, 'reparacion', reparacionWaits, p2);
    const respuesta = lucia.getByTestId('respuesta-reparacion');
    await expect(respuesta.getByTestId('guia-g16')).toBeVisible();
    await respuesta.getByTestId('acto-devolver-reparacion').click();
    await expect(respuesta.getByText('Escribe un comentario; es necesario para devolver.', { exact: true })).toBeVisible();
    await respuesta.getByTestId('respuesta-reparacion-comentario').fill(REPARACION_DEVUELTA);
    await acted(lucia, p2, () => respuesta.getByTestId('acto-devolver-reparacion').click(), DONE.devolver_reparacion);
    await expect(lucia.getByTestId('reparacion-decision')).toHaveText('Devuelta');
    await expect(lucia.getByTestId('respuesta-reparacion')).toHaveCount(0);
    const answered = (r: NoticeRow) => r.event_no === 20 && r.occurrence === `reparans:${rep1.id}`;
    const toMartaAnswer = await noticeFor('event 20 answer to Marta', (r) => answered(r) && r.recipient === ids.marta);
    expect(await bellTitle(ids.marta, toMartaAnswer.idempotency_key)).toBe(`${names.lucia} respondió a tu reparación`);
    await expectRecipients('event 20 answer', answered, [ids.marta]);
    await carlaSeesOnlyTheState([RECLAMO, REPARACION_1, REPARACION_DEVUELTA]);

    // Marta reads the comment and proposes again, saying a new promesa will follow; Lucía accepts.
    await openPromesa(marta, p2);
    await expect(form.getByTestId('reparacion-form-devuelta')).toContainText(REPARACION_DEVUELTA);
    await form.getByTestId('reparacion-campo').fill(REPARACION_2);
    await form.getByTestId('reparacion-nueva').check();
    await acted(marta, p2, () => form.getByTestId('acto-proponer-reparacion').click(), DONE.proponer_reparacion);
    await openFromHome(lucia, 'reparacion', reparacionWaits, p2);
    await acted(lucia, p2, () => respuesta.getByTestId('acto-aceptar-reparacion').click(), DONE.aceptar_reparacion);
    await expect(lucia.getByTestId('promesa-estado')).toContainText('Cerrada con reparación');
    expect((await promesaRow(p2))?.state).toBe('cerrada_con_reparacion');
    const reps = await sql<{ round: number; decision: string; follows: boolean }>(
      'SELECT round_no AS round, decision, nueva_promesa_follows AS follows FROM public.diseno_reparacion WHERE promesa_id = $1::uuid ORDER BY round_no',
      [p2]
    );
    expect(reps).toEqual([
      { round: 1, decision: 'returned', follows: false },
      { round: 2, decision: 'accepted', follows: true },
    ]);

    // The promesa born from it: Marta starts it from the closed one; it is a draft that says where it comes from.
    await openPromesa(marta, p2);
    await expect(marta.getByTestId('promesa-estado')).toContainText('Cerrada con reparación');
    await marta.getByTestId('nueva-promesa-caja').getByTestId('acto-nueva-promesa').click();
    await expect(marta).not.toHaveURL(new RegExp(`${promesaPath(p2)}$`), { timeout: SERVER_WAIT });
    await expect(marta).toHaveURL(/\/diseno\/promesas\/[0-9a-f-]{36}$/);
    p2n = new URL(marta.url()).pathname.split('/').pop() ?? '';
    await expect(marta.getByTestId('promesa-estado')).toContainText('Borrador');
    const naceDe = marta.getByTestId('promesa-nace-de');
    await expect(naceDe).toContainText(practicas[1].practicaName);
    await expect(naceDe.getByRole('link', { name: `Ver promesa: ${practicas[1].practicaName}`, exact: true })).toHaveAttribute('href', promesaPath(p2));
    expect(await promesaRow(p2n)).toMatchObject({ state: 'borrador', nace_de: p2 });
    expectNoLevel(await ledger());
  });

  test('S16 S22 the person a cargo changes: Ana assigns the course to Elena; she has the course, its people and the open promesa and renegotiates; the history shows both names; Marta no longer acts; event 22', async ({
    browser,
  }) => {
    test.setTimeout(LONGEST_TEST_TIMEOUT);
    const elenaView = async () => {
      const view = await viewOf(await as(browser, 'elena'), p3);
      expect(view, 'Elena reads the third promesa').not.toBeNull();
      return view!;
    };
    expect((await promesaRow(p3))?.state).toBe('prometida');
    await assignCourse(browser, pid.elena);
    const assignment = await activeAssignmentOf(courseYearId);
    expect(assignment?.person).toBe(pid.elena);
    const [passed] = await sql<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.diseno_promesa_act WHERE promesa_id = $1::uuid AND act = 'cambio_a_cargo'",
      [p3]
    );
    expect(passed.n, 'the open promesa passed to Elena (history row)').toBeGreaterThan(0);
    expect((await promesaRow(p3))?.state, 'the promesa passes in its state').toBe('prometida');

    // Event 22: Elena and Marta with their e-mails, the contraparte the course resolves now, the collaborators; nobody else.
    const changed = (r: NoticeRow) => r.event_no === 22 && r.occurrence === `cargo:${assignment!.id}`;
    const toElena = await noticeFor('event 22 to Elena', (r) => changed(r) && r.recipient === pid.elena);
    expect(toElena.channel).toBe('notice_email');
    expect(await bellTitle(pid.elena, toElena.idempotency_key)).toBe(`Ahora estás a cargo del Diseño 2027 del ${short}`);
    const toMarta = await noticeFor('event 22 to Marta', (r) => changed(r) && r.recipient === ids.marta);
    expect(toMarta.channel).toBe('notice_email');
    expect(await bellTitle(ids.marta, toMarta.idempotency_key)).toBe(`Ya no estás a cargo del Diseño 2027 del ${short}`);
    const toIrene = await noticeFor('event 22 to Irene', (r) => changed(r) && r.recipient === pid.irene);
    expect(toIrene).toMatchObject({ channel: 'notice', email_status: 'not_applicable' });
    expect(await bellTitle(pid.irene, toIrene.idempotency_key)).toBe(`${names.elena} está ahora a cargo del Diseño 2027 del ${short}`);
    const [{ cp }] = await sql<{ cp: string | null }>('SELECT public.diseno_resolve_contraparte($1::uuid)::text AS cp', [diseno.id]);
    const expected = [pid.elena, ids.marta, ...(await collaboratorsOf(diseno.id))];
    if (cp && cp !== pid.elena) expected.push(cp);
    await expectRecipients('event 22', changed, expected.filter((id) => id !== ids.directivo));

    // Elena: the course page and its legado open, its people are hers, the promesa is hers to follow.
    const elena = await as(browser, 'elena');
    for (const vista of [undefined, 'legado'] as const) {
      expect((await elena.goto(coursePath(diseno.id, vista)))?.status(), `Elena: the course page (${vista ?? 'promesas'})`).toBe(200);
      await expect(elena.getByTestId('curso')).toBeVisible();
    }
    const people = await elena.request.get(peopleApi(diseno.id));
    expect(people.status(), 'Elena reads the course\'s people').toBe(200);
    expect(JSON.stringify(await people.json()), 'Irene is still a collaborator').toContain(pid.irene);
    await openPromesa(elena, p3);
    await expect(elena.getByTestId('promesa-a-cargo')).toHaveText(`${names.elena} (tú)`);
    await expect(elena.getByTestId('carta-gantt')).toBeVisible();

    // Elena renegotiates: Lucía, the promesa's contraparte, is told; then Elena withdraws it.
    await elena.getByTestId('acto-renegociar').click();
    const dialog = elena.getByTestId('renegociar-dialogo');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('renegociar-fecha').fill('2027-11-22');
    await dialog.getByTestId('renegociar-motivo').fill(MOTIVO_ELENA);
    await acted(elena, p3, () => dialog.getByTestId('renegociar-proponer').click(), DONE.renegociar);
    await expect(elena.getByTestId('promesa-estado')).toContainText('En renegociación');
    const terms = await proposedTermsOf(p3);
    const proposed = await noticeFor('event 16 from Elena to Lucía', (r) => r.event_no === 16 && r.occurrence === `reneg:${terms!.id}` && r.recipient === pid.lucia);
    expect(await bellTitle(pid.lucia, proposed.idempotency_key)).toBe(`${names.elena} te propone renegociar una promesa`);

    // The history names both people; the change itself names nobody.
    const historia = elena.getByTestId('promesa-historia');
    await expect(historia.getByTestId('historia-linea').filter({ hasText: `${names.marta} propuso la promesa. Quedó «Propuesta».` })).toHaveCount(1);
    await expect(historia.getByTestId('historia-linea').filter({ hasText: `${names.elena} propuso renegociar la promesa. Quedó «En renegociación».` })).toHaveCount(1);
    await expect(historia.getByTestId('historia-linea').filter({ hasText: 'Cambió la persona a cargo.' })).toHaveCount(1);

    // The old URLs show no record. The API remains unavailable.
    const former = await as(browser, 'inactiveConsultor');
    for (const path of [coursePath(diseno.id), formPath(diseno.id), promesaPath(p3)]) {
      expect((await former.goto(path))?.status()).toBe(200);
      await expect(former.getByTestId('diseno-ir-panel')).toHaveAttribute('href', '/dashboard');
      await expect(former.getByTestId('promesa')).toHaveCount(0);
      await expect(former.getByText(MOTIVO_ELENA)).toHaveCount(0);
    }
    // Marta no longer acts on it: the act route's one 404 (her own request).
    const marta = await as(browser, 'inactiveConsultor');
    await expectRouteNotFound(
      await marta.request.post(actApi(p3), { data: actBody(await elenaView(), 'retirar_renegociacion') }),
      'Marta: withdraw the renegotiation'
    );
    await elena.getByTestId('renegociacion-propuesta').getByTestId('renegociacion-retirar').click();
    await acted(
      elena,
      p3,
      () => elena.getByTestId('confirmar-retirar-renegociacion-confirm').click(),
      DONE.retirar_renegociacion
    );
    await expect(elena.getByTestId('promesa-estado')).toContainText('Prometida');

    // Ana gives the course back to Marta (the same route); the promesa is hers again.
    await assignCourse(browser, ids.marta);
    expect((await activeAssignmentOf(courseYearId))?.person).toBe(ids.marta);
    await openPromesa(marta, p3);
    await expect(marta.getByTestId('promesa-a-cargo')).toHaveText(`${names.marta} (tú)`);
    await expect(marta.getByTestId('acto-renegociar')).toBeVisible();
  });

  test('S21 phone and the other look: at 390 px the Gantt is the dated list with no sideways scroll; under the new look the page draws the same controls', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const marta = await onPhone(browser, 'inactiveConsultor');
    await openPromesa(marta, p3);
    const gantt = marta.getByTestId('carta-gantt');
    await expect(gantt).toBeVisible();
    await expect(gantt.getByTestId('carta-gantt-dibujo')).toBeHidden();
    const list = gantt.getByTestId('carta-gantt-lista');
    await expect(list).toBeVisible();
    await expect(list.getByTestId('carta-gantt-item')).toHaveCount(1);
    await expect(list.getByTestId('carta-gantt-item')).toContainText(HITO_P3);
    await expect(list.getByTestId('carta-gantt-item-cierre')).toBeVisible();
    await expectNoSideways(marta, 'the promesa page with its hitos');
    await marta.getByTestId('acto-avance').click();
    await expect(marta.getByTestId('avance-dialogo')).toBeVisible();
    await expectNoSideways(marta, 'the avance window');
    await marta.keyboard.press('Escape');
    await expect(marta.getByTestId('avance-dialogo')).toHaveCount(0);

    // An avance on the third promesa (Marta's own request) gives Lucía a control to compare.
    await actAs(await as(browser, 'inactiveConsultor'), p3, 'avance', { texto: 'Avance sintético para comparar el aspecto.' });
    const lucia = await as(browser, 'lucia');
    const LOOK_IDS = ['carta-gantt', 'seguimiento-hitos', 'seguimiento-avances', 'seguimiento-avance-responder', 'promesa-personas', 'promesa-historia', 'promesa-actos', 'acto-abrir-reclamo'];
    const controls = async (nuevo: boolean) => {
      await openPromesa(lucia, p3);
      if (nuevo) await expect(lucia.locator('html')).toHaveAttribute('data-look', 'nuevo', { timeout: SERVER_WAIT });
      else await expect(lucia.locator('html')).not.toHaveAttribute('data-look', 'nuevo');
      await expect(lucia.getByTestId('seguimiento-avance-responder')).toBeVisible();
      const present: string[] = [];
      for (const id of LOOK_IDS) if ((await lucia.getByTestId(id).count()) > 0) present.push(id);
      const buttons = (
        await lucia
          .locator('[data-testid="promesa-tarjeta"], [data-testid="seguimiento-hitos"], [data-testid="seguimiento-avances"], [data-testid="promesa-condiciones"]')
          .getByRole('button')
          .allTextContents()
      ).map((t) => t.trim());
      return { present, buttons };
    };
    const today = await controls(false);
    expect(today.present).toContain('seguimiento-avance-responder');
    expect(today.present).not.toContain('acto-abrir-reclamo');
    try {
      // Lucía's own account is offered the choice and holds the new look (as «Apariencia» stores it).
      await sql(
        `UPDATE public.profiles SET can_run_qa_tests = true, learning_preferences = '{"ui_look":"nuevo"}'::jsonb WHERE id = $1::uuid`,
        [pid.lucia]
      );
      expect(await controls(true), 'the same controls under the new look').toEqual(today);
    } finally {
      await sql(`UPDATE public.profiles SET can_run_qa_tests = false, learning_preferences = '{}'::jsonb WHERE id = $1::uuid`, [pid.lucia]);
    }
  });

  test('S24 nothing leads nowhere: each act button of a «Prometida» promesa opens its window; every link of the pages in each state reached answers', async ({
    browser,
  }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    const marta = await as(browser, 'inactiveConsultor');
    await openPromesa(marta, p3);
    // The person a cargo's acts on a «Prometida» promesa with an open hito, and nothing else; «Declarar cumplimiento»
    // is drawn disabled while the hito is open (PromesaPagina `cumplimientoEspera`) and opens nothing.
    const acts = await marta.getByTestId('promesa-actos').getByRole('button').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')));
    expect(acts.sort()).toEqual(['acto-avance', 'acto-claustro', 'acto-declarar-cumplimiento', 'acto-renegociar', 'acto-revocar']);
    await expect(marta.getByTestId('acto-declarar-cumplimiento')).toBeDisabled();
    for (const [button, dialogId] of [
      ['acto-avance', 'avance-dialogo'],
      ['acto-renegociar', 'renegociar-dialogo'],
      ['acto-claustro', 'claustro-dialogo'],
      ['acto-revocar', 'revocar-dialogo'],
      ['seguimiento-hito-declarar', 'declarar-hito-dialogo'],
    ] as const) {
      await marta.getByTestId(button).click();
      await expect(marta.getByTestId(dialogId), `${button} opens its window`).toBeVisible();
      // The window can paint before Radix moves the keyboard focus into it.
      await expect(marta.getByTestId(dialogId).locator(':focus')).toHaveCount(1);
      await marta.keyboard.press('Escape');
      await expect(marta.getByTestId(dialogId)).toHaveCount(0);
    }
    await expectLinksAnswer(marta, 'a «Prometida» promesa (Marta)');
    // The contraparte has no reclamo before the agreed date, and no act of the person a cargo.
    const lucia = await as(browser, 'lucia');
    await openPromesa(lucia, p3);
    await expect(lucia.getByTestId('acto-abrir-reclamo')).toHaveCount(0);
    await expect(lucia.getByTestId('promesa-actos')).toHaveCount(0);
    await expectLinksAnswer(lucia, 'a «Prometida» promesa (Lucía)');

    for (const [who, id, what] of [
      ['lucia', p1, 'a «Cumplida» promesa (Lucía)'],
      ['carla', p1, 'a «Cumplida» promesa (Carla)'],
      ['inactiveConsultor', p2, 'a promesa «Cerrada con reparación» (Marta)'],
      ['inactiveConsultor', p2n, 'the promesa born from a reparación (Marta)'],
    ] as const) {
      const page = await as(browser, who);
      await openPromesa(page, id);
      await expectLinksAnswer(page, what);
    }
    // The draft born from the reparación: «Eliminar» asks first.
    await marta.getByTestId('acto-eliminar').click();
    await expect(marta.getByTestId('confirmar-eliminar')).toBeVisible();
    await marta.getByTestId('confirmar-eliminar-cancel').click();
    await expect(marta.getByTestId('confirmar-eliminar')).toHaveCount(0);
  });

  test('S20b the admin switches the school off again: release 4\'s routes answer the one 404 for Marta and Lucía; the rows are kept', async ({ browser }) => {
    test.setTimeout(LONG_TEST_TIMEOUT);
    // This run's open promesas are closed first, through the product's routes.
    await closeOpenPromesas(browser);
    for (const id of [p1, p2, p3, p2n]) {
      const row = await promesaRow(id);
      expect(['cumplida', 'cerrada_con_reparacion', 'revocada'].includes(row!.state) || row!.deleted, `promesa ${id} is closed`).toBe(true);
    }
    const admin = await as(browser, 'admin');
    await switchPrimary(admin, false);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    for (const key of ['inactiveConsultor', 'lucia'] as const) {
      const page = await as(browser, key);
      for (const id of [p1, p3]) await expectRelease4Off(page, key, diseno.id, id);
    }
    // The rows stay.
    const [kept] = await sql<{ avances: number; reclamos: number; reparaciones: number; reconocimientos: number; closings: number }>(
      `SELECT (SELECT count(*)::int FROM public.diseno_avance WHERE promesa_id = ANY($1::uuid[])) AS avances,
              (SELECT count(*)::int FROM public.diseno_reclamo WHERE promesa_id = ANY($1::uuid[])) AS reclamos,
              (SELECT count(*)::int FROM public.diseno_reparacion WHERE promesa_id = ANY($1::uuid[])) AS reparaciones,
              (SELECT count(*)::int FROM public.diseno_reconocimiento WHERE promesa_id = ANY($1::uuid[])) AS reconocimientos,
              (SELECT count(*)::int FROM public.diseno_promesa_closing WHERE promesa_id = ANY($1::uuid[])) AS closings`,
      [[p1, p2, p3]]
    );
    expect(kept).toMatchObject({ avances: 2, reclamos: 1, reparaciones: 2, reconocimientos: 1 });
    expect(kept.closings, 'the closing rows of the first, second and third promesas').toBe(3);
    await switchPrimary(admin, true);
    const reader = await as(browser, 'carla');
    await openPromesa(reader, p1);
    await expect(reader.getByTestId('promesa-estado')).toContainText('Cumplida');
    await expect(reader.getByTestId('motivo-vigente')).toContainText(MOTIVO_1);
    for (const text of [ALERTA, ALERTA_RESPUESTA]) await expect(reader.getByTestId('promesa')).not.toContainText(text);
    await openPromesa(reader, p2);
    await expect(reader.getByTestId('promesa-estado')).toContainText('Cerrada con reparación');
    for (const text of [RECLAMO, REPARACION_1, REPARACION_DEVUELTA, REPARACION_2]) {
      await expect(reader.getByTestId('promesa')).not.toContainText(text);
    }
    await switchPrimary(admin, false);
    expect(await switchStates()).toEqual({ [PRIMARY]: false, [SECONDARY]: false });
    expect((await promesaRow(p1))?.state).toBe('cumplida');
    expect((await promesaRow(p2))?.state).toBe('cerrada_con_reparacion');
  });
});
