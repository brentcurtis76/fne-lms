// @vitest-environment node
/**
 * What the Correos routes do for an admin, through GENERA's real admin route, staff rule, pasantías rule and
 * outbound policy. Stand-ins: the admin check (`lib/api-auth`) and the database client (a recorder that answers
 * as the test says). Invented people only; no network.
 *
 *   C1, I2  no reason (no basis chosen, or no note): refused 400 before the database is called.
 *   C3      a malformed address is refused in plain words; the database's answers become plain messages.
 *   I3, I4  the import route: file shapes, 20,001 rows, no address column, not text; cells reach the
 *           database exactly as written; one call for the whole file; the counts come back.
 *   U1, U2  GENERA users: only staff allowed by the outbound policy; an id outside the rule is LEFT OUT and
 *           counted, the others are added (release 6; before, the whole request was refused).
 *   P1, P2  pasantías leads: only those who ticked; the tick's time and version per row; a lead who did not
 *           tick is left out and counted; the registro-tractor table is never read.
 *   F, E    release 6: the filters «Colegio» and «Rol» (same role row), collecting everyone in steps that never
 *           trust the database to return as many rows as asked, the ceiling.
 *   G, L    release 6: one group per POST; left out, not refused; a failed check stops the group, nothing written.
 *   Same    the group form of the check gives the same verdict as the one-person check, case by case.
 *   Lists   name taken (any case, spaces) refused; no delete anywhere.
 *   E3      an admin's erase calls email_erase_contact once with the admin as actor.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import { arg, counts, fakeDb, has, type QueryRecord } from './fake-db';

const { auth } = vi.hoisted(() => ({
  auth: {
    checkIsAdmin: vi.fn(),
    getForcedPasswordChangeVerdict: vi.fn(),
    db: null as any,
  },
}));

vi.mock('../../lib/api-auth', () => ({
  checkIsAdmin: auth.checkIsAdmin,
  getForcedPasswordChangeVerdict: auth.getForcedPasswordChangeVerdict,
  createServiceRoleClient: () => auth.db.client,
}));

import listas from '../../pages/api/admin/correos/listas/index';
import lista from '../../pages/api/admin/correos/listas/[id]';
import contactos from '../../pages/api/admin/correos/contactos/index';
import contacto from '../../pages/api/admin/correos/contactos/[id]';
import borrar from '../../pages/api/admin/correos/contactos/borrar';
import importar, { config as importConfig } from '../../pages/api/admin/correos/importar';
import usuarios from '../../pages/api/admin/correos/usuarios';
import pasantias from '../../pages/api/admin/correos/pasantias';
import { addressFingerprint } from '../../lib/correos/contacts';
import { isValidAddress } from '../../lib/correos/address';
import { DATABASE_CODE_MESSAGES } from '../../lib/correos/messages';
import { authorizeUserEmail, authorizeUsersEmailGroup } from '../../lib/email/outbound-policy';
import { checkStaffGroup } from '../../lib/correos-host/staff';
import { QA_SIMULATION_SCHOOL_IDS } from '../../lib/simulation/constants';

const ADMIN = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'admin.inventado@example.test' };
const LIST_A = '11111111-1111-4111-8111-111111111111';
const LIST_B = '11111111-1111-4111-8111-222222222222';
const CONTACT_ID = '22222222-2222-4222-8222-222222222222';
const STAFF_OK = '33333333-3333-4333-8333-000000000001';
const STAFF_QA = '33333333-3333-4333-8333-000000000002';
const NO_ROLE = '33333333-3333-4333-8333-000000000003';
const NO_ADDRESS = '33333333-3333-4333-8333-000000000004';
const TWO_ROLES = '33333333-3333-4333-8333-000000000005';
const NO_SCHOOL = '33333333-3333-4333-8333-000000000006';
const QA_ROLE_ONLY = '33333333-3333-4333-8333-000000000007';
const QA_NOT_LISTED = '33333333-3333-4333-8333-000000000008';
const B_DOCENTE = '33333333-3333-4333-8333-000000000009';
const OPERATOR = '33333333-3333-4333-8333-00000000000a';
const BAD_ADDRESS = '33333333-3333-4333-8333-00000000000b';
const NO_PROFILE = '33333333-3333-4333-8333-0000000000ff';
const LEAD_TICKED = '44444444-4444-4444-8444-000000000001';
const LEAD_NOT_TICKED = '44444444-4444-4444-8444-000000000002';
const LEAD_TICKED_2 = '44444444-4444-4444-8444-000000000003';
const LEAD_HALF = '44444444-4444-4444-8444-000000000004';
/** Invented schools: two clients (A = 10, B = 11), an operator (12), and test schools on and off the allowlist. */
const SCHOOL_A = 10;
const SCHOOL_B = 11;
const OPERATOR_SCHOOL = 12;
const QA_OFF_LIST = 20;
const QA_ON_LIST = QA_SIMULATION_SCHOOL_IDS[0];
const QA_ON_LIST_2 = QA_SIMULATION_SCHOOL_IDS[1] ?? QA_SIMULATION_SCHOOL_IDS[0];

const REASON = { legal_basis: 'manual_verified', basis_note: 'Lo confirmamos por teléfono el 20 de noviembre (inventado).' };

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

async function call(handler: Handler, method: string, options: { body?: unknown; query?: Record<string, string> } = {}) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: method as any,
    url: '/api/admin/correos',
    query: options.query ?? {},
    headers: { 'content-type': 'application/json' },
    body: options.body as any,
  });
  await handler(req, res);
  const raw = res._getData();
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res._getStatusCode(), json, raw: text };
}

// ---------------------------------------------------------------------------------------------------------
// The invented world the database stand-in answers from
// ---------------------------------------------------------------------------------------------------------

type Person = { id: string; first_name: string | null; last_name: string | null; name: string | null; email: string | null; school_id: number | null };
type Role = { id: string; user_id: string; school_id: number | null; role_type: string; is_active: boolean };

const person = (id: string, first: string, last: string, email: string | null, school_id: number | null): Person =>
  ({ id, first_name: first, last_name: last, name: null, email, school_id });

const PROFILES: Record<string, Person> = Object.fromEntries(
  [
    person(STAFF_OK, 'Dana', 'Inventada', 'dana.inventada@example.test', SCHOOL_A),
    // A test school (on the allowlist) on the profile and on the role.
    person(STAFF_QA, 'Quique', 'Prueba', 'quique.inventada.prueba@example.test', QA_ON_LIST),
    // Only an inactive role, at a test school off the allowlist.
    person(NO_ROLE, 'Sin', 'Rol', 'sin.rol@example.test', null),
    person(NO_ADDRESS, 'Sin', 'Correo', null, SCHOOL_A),
    // Docente at A and director at B: two active roles.
    person(TWO_ROLES, 'Doris', 'Doble', 'doris.doble@example.test', null),
    // An active role without a school.
    person(NO_SCHOOL, 'Gael', 'Global', 'gael.global@example.test', null),
    // A client school on the profile, a test school on one role only.
    person(QA_ROLE_ONLY, 'Rita', 'Rolprueba', 'rita.rolprueba@example.test', SCHOOL_A),
    // A client role and a role at a test school that is not on the allowlist.
    person(QA_NOT_LISTED, 'Lalo', 'Fueralista', 'lalo.fueralista@example.test', null),
    person(B_DOCENTE, 'Bea', 'Bio', 'bea.bio@example.test', SCHOOL_B),
    person(OPERATOR, 'Omar', 'Operador', 'omar.operador@example.test', null),
    person(BAD_ADDRESS, 'Bruno', 'Malcorreo', 'no-es-un-correo', SCHOOL_A),
  ].map((p) => [p.id, p])
);

const role = (user_id: string, n: number, role_type: string, school_id: number | null, is_active = true): Role =>
  ({ id: `${user_id}-r${n}`, user_id, role_type, school_id, is_active });

const ROLES: Role[] = [
  role(STAFF_OK, 1, 'docente', SCHOOL_A),
  role(STAFF_QA, 1, 'docente', QA_ON_LIST),
  role(NO_ROLE, 1, 'docente', QA_OFF_LIST, false),
  role(NO_ADDRESS, 1, 'docente', SCHOOL_A),
  role(TWO_ROLES, 1, 'docente', SCHOOL_A),
  role(TWO_ROLES, 2, 'equipo_directivo', SCHOOL_B),
  role(NO_SCHOOL, 1, 'consultor', null),
  role(QA_ROLE_ONLY, 1, 'docente', SCHOOL_A),
  role(QA_ROLE_ONLY, 2, 'docente', QA_ON_LIST_2),
  role(QA_NOT_LISTED, 1, 'docente', SCHOOL_B),
  role(QA_NOT_LISTED, 2, 'docente', QA_OFF_LIST),
  role(B_DOCENTE, 1, 'docente', SCHOOL_B),
  role(OPERATOR, 1, 'consultor', OPERATOR_SCHOOL),
  role(BAD_ADDRESS, 1, 'docente', SCHOOL_A),
  // A role whose user has no profile.
  role(NO_PROFILE, 1, 'docente', SCHOOL_A),
];

const SCHOOLS: Record<number, { id: number; name: string; tenant_kind: string; internal_zoom_testing_enabled: boolean }> = {
  [SCHOOL_A]: { id: SCHOOL_A, name: 'Colegio Inventado Arauco', tenant_kind: 'client', internal_zoom_testing_enabled: false },
  [SCHOOL_B]: { id: SCHOOL_B, name: 'Colegio Inventado Bío', tenant_kind: 'client', internal_zoom_testing_enabled: false },
  [OPERATOR_SCHOOL]: { id: OPERATOR_SCHOOL, name: 'Equipo Inventado', tenant_kind: 'operator', internal_zoom_testing_enabled: false },
  [QA_OFF_LIST]: { id: QA_OFF_LIST, name: 'Colegio de Prueba Suelto', tenant_kind: 'qa', internal_zoom_testing_enabled: false },
  [QA_ON_LIST]: { id: QA_ON_LIST, name: 'Colegio de Prueba Uno', tenant_kind: 'qa', internal_zoom_testing_enabled: false },
  [QA_ON_LIST_2]: { id: QA_ON_LIST_2, name: 'Colegio de Prueba Dos', tenant_kind: 'qa', internal_zoom_testing_enabled: false },
};

const LEADS: Record<string, any> = {
  [LEAD_TICKED]: {
    id: LEAD_TICKED, first_name: 'Lía', last_name: 'Interesada', email: 'lia.interesada@example.test', institution: 'Liceo Inventado',
    cohort: 'enero-2027', marketing_opt_in: true, marketing_opt_in_at: '2026-10-02T14:30:00+00:00', marketing_notice_version: 'aviso-inventado-v3',
  },
  [LEAD_NOT_TICKED]: {
    id: LEAD_NOT_TICKED, first_name: 'Noé', last_name: 'Sinmarca', email: 'noe.sinmarca@example.test', institution: 'Liceo Inventado',
    cohort: 'enero-2027', marketing_opt_in: false, marketing_opt_in_at: null, marketing_notice_version: null,
  },
  [LEAD_TICKED_2]: {
    id: LEAD_TICKED_2, first_name: 'Teo', last_name: 'Otromarca', email: 'teo.otromarca@example.test', institution: 'Escuela Inventada',
    cohort: 'enero-2027', marketing_opt_in: true, marketing_opt_in_at: '2026-09-15T09:00:00+00:00', marketing_notice_version: 'aviso-inventado-v2',
  },
  // Ticked in the database, but without a notice version: never offered, never added.
  [LEAD_HALF]: {
    id: LEAD_HALF, first_name: 'Ada', last_name: 'Amedias', email: 'ada.amedias@example.test', institution: 'Liceo Inventado',
    cohort: 'enero-2027', marketing_opt_in: true, marketing_opt_in_at: '2026-09-01T09:00:00+00:00', marketing_notice_version: null,
  },
};

let LISTS: { id: string; name: string; description: string | null; is_public: boolean; archived_at: string | null; created_at: string }[] = [];

function eqValue(record: QueryRecord, column: string): unknown {
  const op = record.ops.find((o) => o.method === 'eq' && o.args[0] === column);
  return op ? op.args[1] : undefined;
}

/** The database's row cap for the fake (as `max_rows`): every read returns at most this many rows. */
let CAP = Number.POSITIVE_INFINITY;
/** When set, the staff count answers this instead of the real number (to see the ceiling). */
let COUNT_OVERRIDE: number | null = null;
/** When it says so, a read answers with an error (the database did not answer). */
let failOn: (record: QueryRecord) => boolean = () => false;

const inList = (record: QueryRecord, column: string): unknown[] | undefined => {
  const op = record.ops.find((o) => o.method === 'in' && o.args[0] === column);
  return op ? (op.args[1] as unknown[]) : undefined;
};
const gtValue = (record: QueryRecord, column: string): unknown => record.ops.find((o) => o.method === 'gt' && o.args[0] === column)?.args[1];
const notNull = (record: QueryRecord, column: string) => record.ops.some((o) => o.method === 'not' && o.args[0] === column && o.args[1] === 'is' && o.args[2] === null);

/** Key order, `gt` after a key, then `range` or `limit`, then the cap. Returns the rows and the count before paging. */
function page<T extends Record<string, any>>(record: QueryRecord, rows: T[], key: string): { data: T[]; count: number } {
  let out = [...rows];
  const firstOrder = arg(record, 'order');
  if (firstOrder === key) out.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
  const after = gtValue(record, key);
  if (after !== undefined) out = out.filter((row) => row[key] > (after as any));
  const count = out.length;
  if (has(record, 'range')) out = out.slice(arg(record, 'range', 0), arg(record, 'range', 1) + 1);
  if (has(record, 'limit')) out = out.slice(0, arg(record, 'limit'));
  return { data: out.slice(0, CAP), count };
}

/** The typed text of a `containsAny` search, unescaped; undefined without a search. */
function searchedText(record: QueryRecord): string | undefined {
  const raw = arg(record, 'or') as string | undefined;
  if (!raw) return undefined;
  const match = /imatch\."((?:[^"\\]|\\.)*)"/.exec(raw);
  return match ? match[1].replace(/\\(.)/g, '$1').replace(/\\(.)/g, '$1').toLowerCase() : undefined;
}

function world(record: QueryRecord) {
  const { table } = record;
  if (failOn(record)) return { data: null, error: { message: 'el servidor inventado no respondió' } };
  if (table === 'tractor_signups') throw new Error('tractor_signups must never be read');
  if (table === 'email_lists') {
    if (has(record, 'insert')) return { data: { id: LIST_B }, error: null };
    if (has(record, 'update')) return { data: null, error: null };
    const id = eqValue(record, 'id');
    if (id !== undefined) return { data: LISTS.find((l) => l.id === id) ?? null, error: null };
    return { data: LISTS, error: null };
  }
  if (table === 'email_list_members') {
    if (has(record, 'select') && arg(record, 'select', 1)?.head) return { count: 7, error: null };
    return {
      data: [
        {
          list_id: LIST_A, state: 'subscribed', joined_via: 'manual', legal_basis: 'manual_verified', basis_note: 'Nota', basis_recorded_at: '2026-11-20T12:00:00Z',
          consent_notice_version: null, subscribed_at: '2026-11-20T12:00:00Z', unsubscribed_at: null, unsubscribed_by: null, email_lists: { name: 'Boletín general' },
        },
        {
          list_id: LIST_B, state: 'unsubscribed', joined_via: 'csv_import', legal_basis: 'manual_verified', basis_note: null, basis_recorded_at: '2026-11-20T12:00:00Z',
          consent_notice_version: null, subscribed_at: '2026-11-20T12:00:00Z', unsubscribed_at: '2026-11-22T12:00:00Z', unsubscribed_by: 'person', email_lists: { name: 'Directivos' },
        },
      ],
      error: null,
    };
  }
  if (table === 'email_contacts') {
    if (eqValue(record, 'email_normalized') !== undefined) return { data: { id: CONTACT_ID }, error: null };
    if (eqValue(record, 'id') !== undefined) {
      return {
        data: {
          id: CONTACT_ID, email: 'Persona.Inventada@example.test', email_normalized: 'persona.inventada@example.test', first_name: '=HYPERLINK("x")',
          last_name: '<b>Inventada</b>', organization: null, source: 'manual', legal_basis: 'manual_verified', basis_note: 'Nota',
          basis_recorded_at: '2026-11-20T12:00:00Z', consent_notice_version: null, created_at: '2026-11-20T12:00:00Z', unsubscribed_at: null,
          suppressed_at: null, suppression_reason: null, anonymized_at: null,
        },
        error: null,
      };
    }
    return { data: [{ id: CONTACT_ID, email: 'persona.inventada@example.test', first_name: 'Ana', last_name: null, organization: null, created_at: '2026-11-20T12:00:00Z', suppressed_at: null }], count: 1, error: null };
  }
  if (table === 'email_suppression') return { data: { reason: 'bounce', created_at: '2026-11-21T12:00:00Z', erased_at: null }, error: null };
  if (table === 'profiles') {
    const select = String(arg(record, 'select') ?? '');
    // The one-person outbound policy reads school_id alone.
    if (select === 'school_id') {
      const p = PROFILES[eqValue(record, 'id') as string];
      return { data: p ? { school_id: p.school_id } : null, error: null };
    }
    const ids = inList(record, 'id') as string[] | undefined;
    let people = Object.values(PROFILES).filter((p) => !ids || ids.includes(p.id));
    // The group outbound policy reads id and school_id.
    if (select === 'id, school_id') return page(record, people.map((p) => ({ id: p.id, school_id: p.school_id })), 'id');
    // The staff query: active roles embedded with !inner. Every user_roles.* filter applies to the SAME role row.
    if (notNull(record, 'email')) people = people.filter((p) => p.email !== null);
    const term = searchedText(record);
    if (term !== undefined) {
      people = people.filter((p) => [p.email, p.first_name, p.last_name, p.name].some((cell) => (cell ?? '').toLowerCase().includes(term)));
    }
    const roleFilters = record.ops.filter((o) => o.method === 'eq' && String(o.args[0]).startsWith('user_roles.'));
    const withRoles = people
      .map((p) => ({
        p,
        roles: ROLES.filter((r) => r.user_id === p.id && roleFilters.every((o) => (r as any)[String(o.args[0]).slice('user_roles.'.length)] === o.args[1])),
      }))
      .filter(({ roles }) => roles.length > 0)
      .map(({ p, roles }) => ({ id: p.id, first_name: p.first_name, last_name: p.last_name, name: p.name, email: p.email, user_roles: roles.map((r) => ({ id: r.id })) }));
    const { data, count } = page(record, withRoles, 'id');
    return { data, count: COUNT_OVERRIDE ?? count, error: null };
  }
  if (table === 'user_roles') {
    const one = eqValue(record, 'user_id');
    const users = (inList(record, 'user_id') as string[] | undefined) ?? (one !== undefined ? [one as string] : []);
    const rows = ROLES.filter((r) => users.includes(r.user_id) && r.is_active && r.school_id !== null);
    if (one !== undefined) return { data: rows.map((r) => ({ school_id: r.school_id })), error: null };
    return page(record, rows.map((r) => ({ id: r.id, user_id: r.user_id, school_id: r.school_id })), 'id');
  }
  if (table === 'schools') {
    const one = eqValue(record, 'id');
    if (one !== undefined) return { data: SCHOOLS[one as number] ?? null, error: null };
    const ids = inList(record, 'id') as number[] | undefined;
    if (ids) return page(record, Object.values(SCHOOLS).filter((s) => ids.includes(s.id)).map(({ name: _n, ...rest }) => rest), 'id');
    // The «Colegio» options: every school that is not a test school, by name.
    const neq = record.ops.find((o) => o.method === 'neq');
    const rows = Object.values(SCHOOLS)
      .filter((s) => !neq || (s as any)[String(neq.args[0])] !== neq.args[1])
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ id: s.id, name: s.name, tenant_kind: s.tenant_kind }));
    return page(record, rows, 'name');
  }
  if (table === 'pasantias_leads') {
    const ids = inList(record, 'id') as string[] | undefined;
    if (ids) return page(record, ids.map((id) => LEADS[id]).filter(Boolean), 'id');
    const rows = Object.values(LEADS).filter((l) => eqValue(record, 'marketing_opt_in') !== true || l.marketing_opt_in);
    const { data, count } = page(record, rows, 'id');
    return { data: String(arg(record, 'select')) === 'id' ? data.map((l) => ({ id: l.id })) : data, count, error: null };
  }
  throw new Error(`unexpected table ${table}`);
}

let rpcResult: (name: string, args: Record<string, unknown>) => { data?: unknown; error?: unknown };

beforeEach(() => {
  vi.clearAllMocks();
  CAP = Number.POSITIVE_INFINITY;
  COUNT_OVERRIDE = null;
  failOn = () => false;
  auth.checkIsAdmin.mockResolvedValue({ user: ADMIN, isAdmin: true, error: null });
  auth.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  LISTS = [
    { id: LIST_A, name: 'Boletín general', description: null, is_public: true, archived_at: null, created_at: '2026-11-24T00:00:00Z' },
  ];
  rpcResult = (name) => (name === 'email_add_contacts' ? { data: counts({ accepted: 1, contacts_created: 1, memberships_created: 1 }) } : { data: null });
  auth.db = fakeDb(world, (name, args) => rpcResult(name, args));
});

const addCalls = () => auth.db.rpcs.filter((r: any) => r.name === 'email_add_contacts');

// ---------------------------------------------------------------------------------------------------------

describe('C1 and I2: the reason has no default; without it nothing reaches the database', () => {
  const routes: Array<[string, Handler, Record<string, unknown>]> = [
    ['contactos (one person)', contactos, { email: 'persona.inventada@example.test', list_ids: [LIST_A] }],
    ['importar (CSV)', importar, { csv: 'correo\npersona.inventada@example.test\n', list_ids: [LIST_A] }],
    ['usuarios', usuarios, { user_ids: [STAFF_OK], list_ids: [LIST_A] }],
    ['pasantias', pasantias, { lead_ids: [LEAD_TICKED], list_ids: [LIST_A] }],
  ];
  const missing: Array<[string, Record<string, unknown>]> = [
    ['no basis and no note', {}],
    ['a note but no basis', { basis_note: 'Nota inventada.' }],
    ['a basis but no note', { legal_basis: 'consent_form', consent_notice_version: 'v1' }],
    ['a basis and a blank note', { legal_basis: 'consent_form', basis_note: '   ', consent_notice_version: 'v1' }],
    ['a basis that does not exist', { legal_basis: 'implied', basis_note: 'Nota inventada.' }],
  ];
  for (const [routeName, handler, base] of routes) {
    for (const [label, reason] of missing) {
      it(`${routeName}, ${label}: 400 with a plain message, database not called`, async () => {
        const result = await call(handler, 'POST', { body: { ...base, ...reason } });
        expect(result.status).toBe(400);
        expect(result.json.error).toMatch(/permiso|motivo|nota/i);
        expect(auth.db.queries).toEqual([]);
        expect(auth.db.rpcs).toEqual([]);
      });
    }
  }

  it('a consent form without the notice version is refused for one person (400, nothing called)', async () => {
    const result = await call(contactos, 'POST', {
      body: { email: 'persona.inventada@example.test', list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Formulario inventado.' },
    });
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(/versión del aviso/);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('one person with the reason: one call, the chosen basis and the typed note, the admin as actor, source manual', async () => {
    const result = await call(contactos, 'POST', {
      body: { email: '  Persona.Inventada@Example.TEST ', first_name: 'Ana', list_ids: [LIST_A, LIST_B], ...REASON },
    });
    expect(result.status).toBe(201);
    expect(result.json.outcome).toBe('added');
    expect(result.json.contactId).toBe(CONTACT_ID);
    expect(addCalls()).toHaveLength(1);
    const args = addCalls()[0].args;
    expect(args.p_source).toBe('manual');
    expect(args.p_legal_basis).toBe('manual_verified');
    expect(args.p_basis_note).toBe(REASON.basis_note);
    expect(args.p_actor).toBe(ADMIN.id);
    expect(args.p_list_ids).toEqual([LIST_A, LIST_B]);
    expect(args.p_rows).toEqual([{ email: 'Persona.Inventada@Example.TEST', first_name: 'Ana', last_name: null, organization: null }]);
    expect(typeof args.p_basis_recorded_at).toBe('string');
    expect(auth.db.writes()).toEqual([]);
  });

  it('the import stores the one reason for the whole file, with the admin as actor', async () => {
    rpcResult = () => ({ data: counts({ accepted: 2 }) });
    const result = await call(importar, 'POST', {
      body: { csv: 'correo\nuna@example.test\ndos@example.test\n', list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Formulario de inscripción (inventado).', consent_notice_version: 'v-inventada' },
    });
    expect(result.status).toBe(200);
    const args = addCalls()[0].args;
    expect(args.p_source).toBe('csv_import');
    expect(args.p_legal_basis).toBe('consent_form');
    expect(args.p_consent_notice_version).toBe('v-inventada');
    expect(args.p_actor).toBe(ADMIN.id);
  });
});

describe('C3: bad and duplicate addresses, in plain words', () => {
  it('a malformed address is refused before the database is called', async () => {
    for (const email of ['sin-arroba.example.test', 'dos@@example.test', 'falta@dominio', 'con espacio@example.test', '']) {
      const result = await call(contactos, 'POST', { body: { email, list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(400);
      expect(result.json.error).toBe('Esa dirección de correo no es válida. Revísala: debe tener una arroba (@) y un dominio, como «.cl».');
    }
    expect(auth.db.rpcs).toEqual([]);
  });

  it('the database answers become plain messages: already there, blocked, left by choice, malformed', async () => {
    const cases: Array<[Record<string, number>, number, string, RegExp]> = [
      [{ duplicate: 1 }, 200, 'duplicate', /ya estaba en todas esas listas/],
      [{ blocked: 1 }, 409, 'blocked', /bloqueada y no se puede agregar/],
      [{ left: 1 }, 409, 'left', /se dio de baja por decisión propia/i],
      [{ invalid: 1 }, 422, 'invalid', /no es válida/],
    ];
    for (const [values, status, outcome, message] of cases) {
      rpcResult = () => ({ data: counts(values) });
      const result = await call(contactos, 'POST', { body: { email: 'persona.inventada@example.test', list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(status);
      expect(result.json.outcome).toBe(outcome);
      expect(result.json.message).toMatch(message);
    }
  });

  it('a blocked person: the answer says "blocked" and never why', async () => {
    rpcResult = () => ({ data: counts({ blocked: 1 }) });
    const result = await call(contactos, 'POST', { body: { email: 'persona.inventada@example.test', list_ids: [LIST_A], ...REASON } });
    expect(result.raw).not.toMatch(/rebot|bounce|complaint|spam|borrad|erased/i);
  });

  it('a database error code becomes a plain message; an unknown error never shows itself', async () => {
    rpcResult = () => ({ error: { code: '22023', message: 'email_add_contacts: list_not_found_or_archived' } });
    let result = await call(contactos, 'POST', { body: { email: 'persona.inventada@example.test', list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(/no existe o está archivada/);

    rpcResult = () => ({ error: { code: 'XX000', message: 'relation "secret_table" does not exist at character 42' } });
    result = await call(contactos, 'POST', { body: { email: 'persona.inventada@example.test', list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(500);
    expect(result.raw).not.toMatch(/relation|secret_table|character/);
    expect(result.json.error).toMatch(/No se cambió nada/);
  });

  it('no list chosen is refused before the database', async () => {
    for (const list_ids of [undefined, [], ['no-es-un-id']]) {
      const result = await call(contactos, 'POST', { body: { email: 'persona.inventada@example.test', list_ids, ...REASON } });
      expect(result.status).toBe(400);
      expect(result.json.error).toBe('Elige al menos una lista.');
    }
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('I3 and I4: the import route', () => {
  it('has its own 8 MB body limit', () => {
    expect(importConfig.api.bodyParser.sizeLimit).toBe('8mb');
  });

  it('a semicolon file with a byte-order mark, quoted commas and accents: one call, cells as written, counts returned', async () => {
    rpcResult = () => ({ data: counts({ accepted: 2, duplicate: 1, blocked: 1, left: 1, invalid: 1 }) });
    const csv = '﻿Correo;Nombre;Apellido;Organización\r\n' +
      'nuñez@example.test;"Muñoz, José";Ñandú;"Colegio ""Árbol"""\r\n' +
      'formula@example.test;=HYPERLINK("http://x");+56;-1\r\n' +
      'html@example.test;<img src=x onerror=alert(1)>;@arroba;\r\n' +
      'otra@example.test;;;\r\n' +
      'otra@example.test;;;\r\n' +
      'mal-escrita;;;\r\n';
    const result = await call(importar, 'POST', { body: { csv, list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(200);
    expect(result.json.counts).toEqual(counts({ accepted: 2, duplicate: 1, blocked: 1, left: 1, invalid: 1 }));
    expect(addCalls()).toHaveLength(1);
    const rows = addCalls()[0].args.p_rows;
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ email: 'nuñez@example.test', first_name: 'Muñoz, José', last_name: 'Ñandú', organization: 'Colegio "Árbol"' });
    expect(rows[1]).toEqual({ email: 'formula@example.test', first_name: '=HYPERLINK("http://x")', last_name: '+56', organization: '-1' });
    expect(rows[2]).toEqual({ email: 'html@example.test', first_name: '<img src=x onerror=alert(1)>', last_name: '@arroba' });
    expect(rows[5]).toEqual({ email: 'mal-escrita' });
  });

  const refused: Array<[string, string, RegExp]> = [
    ['no address column', 'nombre,apellido\nAna,Inventada\n', /no tiene una columna de correo/],
    ['not text', 'correo\nuna@example.test\u0000\u0001\u0002binario\n', /no es un archivo de texto/],
    ['20,001 rows', 'correo\n' + Array.from({ length: 20_001 }, (_, i) => `p${i}@example.test`).join('\n') + '\n', /más de 20\.000 filas/],
    ['an unclosed quote', 'correo,nombre\nuna@example.test,"Ana\n', /comillas/],
    ['only the header', 'correo,nombre\n', /ninguna persona/],
  ];
  for (const [label, csv, message] of refused) {
    it(`${label}: refused whole, database not called`, async () => {
      const result = await call(importar, 'POST', { body: { csv, list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(422);
      expect(result.json.error).toMatch(message);
      expect(auth.db.rpcs).toEqual([]);
      expect(auth.db.queries).toEqual([]);
    });
  }

  it('a body whose file is not a string is refused as not text', async () => {
    const result = await call(importar, 'POST', { body: { csv: { rows: [] }, list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(/no es un archivo de texto/);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('exactly 20,000 rows go in one call', async () => {
    rpcResult = () => ({ data: counts({ accepted: 20_000 }) });
    const csv = 'email\n' + Array.from({ length: 20_000 }, (_, i) => `p${i}@example.test`).join('\n');
    const result = await call(importar, 'POST', { body: { csv, list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(200);
    expect(addCalls()).toHaveLength(1);
    expect(addCalls()[0].args.p_rows).toHaveLength(20_000);
  });

  it('the database refusing the size becomes a plain message', async () => {
    rpcResult = () => ({ error: { code: '22023', message: 'email_add_contacts: too_many_rows' } });
    const result = await call(importar, 'POST', { body: { csv: 'correo\nuna@example.test\n', list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(/más de 20\.000/);
  });
});

describe('U1 and U2: GENERA users', () => {
  it('the listing offers only staff allowed by the outbound policy (no QA school, no role-less, no address-less)', async () => {
    const result = await call(usuarios, 'GET', { query: { q: 'inventad' } });
    expect(result.status).toBe(200);
    const ids = result.json.items.map((item: any) => item.id);
    expect(ids).toEqual([STAFF_OK]);
    expect(result.json.hidden).toBe(1); // the QA school's user
    const staffQuery = auth.db.queries.find((q: QueryRecord) => q.table === 'profiles' && String(arg(q, 'select')).includes('user_roles'));
    expect(String(arg(staffQuery, 'select'))).toContain('!inner');
    expect(eqValue(staffQuery, 'user_roles.is_active')).toBe(true);
  });

  it('adding allowed staff copies name and address as they are now, source profiles, the admin reason', async () => {
    const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(200);
    expect(addCalls()).toHaveLength(1);
    const args = addCalls()[0].args;
    expect(args.p_source).toBe('profiles');
    expect(args.p_rows).toEqual([{ email: 'dana.inventada@example.test', first_name: 'Dana', last_name: 'Inventada' }]);
    expect(args.p_basis_note).toBe(REASON.basis_note);
    expect(args.p_actor).toBe(ADMIN.id);
    expect(result.json.left_out).toBe(0);
  });

  // Release 6: an outsider is LEFT OUT and counted; the others are added (before: 422 and nobody added).
  for (const [label, outsider] of [
    ['a QA school user', STAFF_QA],
    ['a user without an active role', NO_ROLE],
    ['a user without an address', NO_ADDRESS],
    ['a user whose address is not valid', BAD_ADDRESS],
    ['an unknown id', '33333333-3333-4333-8333-00000000ffff'],
  ] as const) {
    it(`${label} posted directly, next to an allowed one: left out and counted, the allowed one added`, async () => {
      const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, outsider], list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(200);
      expect(result.json.left_out).toBe(1);
      expect(result.json.asked).toBe(2);
      expect(addCalls()).toHaveLength(1);
      expect(addCalls()[0].args.p_rows.map((row: any) => row.email)).toEqual(['dana.inventada@example.test']);
      expect(auth.db.writes()).toEqual([]);
    });
  }

  it('ids that are not ids are refused', async () => {
    const result = await call(usuarios, 'POST', { body: { user_ids: ['1 OR 1=1'], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('P1 and P2: pasantías leads', () => {
  it('the listing reads only leads who ticked, and never the registro-tractor table', async () => {
    const result = await call(pasantias, 'GET');
    expect(result.status).toBe(200);
    // The lead ticked in the database but without a notice version is dropped and only counted.
    expect(result.json.items.map((item: any) => item.id)).toEqual([LEAD_TICKED, LEAD_TICKED_2]);
    expect(result.json.hidden).toBe(1);
    const query = auth.db.queries.find((q: QueryRecord) => q.table === 'pasantias_leads');
    expect(eqValue(query, 'marketing_opt_in')).toBe(true);
    expect(auth.db.queries.some((q: QueryRecord) => q.table === 'tractor_signups')).toBe(false);
  });

  it('a lead who ticked: basis consent_form, the tick time and notice version per row, source pasantia_leads', async () => {
    const result = await call(pasantias, 'POST', {
      body: { lead_ids: [LEAD_TICKED], list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Marcó el boletín en el formulario (inventado).' },
    });
    expect(result.status).toBe(200);
    const args = addCalls()[0].args;
    expect(args.p_source).toBe('pasantia_leads');
    expect(args.p_legal_basis).toBe('consent_form');
    expect(args.p_rows).toEqual([
      {
        email: 'lia.interesada@example.test',
        first_name: 'Lía',
        last_name: 'Interesada',
        organization: 'Liceo Inventado',
        basis_recorded_at: '2026-10-02T14:30:00.000Z',
        consent_notice_version: 'aviso-inventado-v3',
      },
    ]);
    expect(args.p_actor).toBe(ADMIN.id);
  });

  it('only consent_form is accepted as the basis for leads', async () => {
    const result = await call(pasantias, 'POST', { body: { lead_ids: [LEAD_TICKED], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(auth.db.rpcs).toEqual([]);
  });

  // Release 6: left out and counted, not refused whole (before: 422 and nobody added).
  for (const [label, outsider] of [
    ['a lead who did not tick', LEAD_NOT_TICKED],
    ['a lead ticked without a notice version', LEAD_HALF],
    ['an unknown lead id', '44444444-4444-4444-8444-00000000ffff'],
  ] as const) {
    it(`${label} posted directly, next to one who ticked: left out and counted, the other added`, async () => {
      const result = await call(pasantias, 'POST', {
        body: { lead_ids: [LEAD_TICKED, outsider], list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Nota inventada.' },
      });
      expect(result.status).toBe(200);
      expect(result.json.left_out).toBe(1);
      expect(addCalls()).toHaveLength(1);
      expect(addCalls()[0].args.p_rows.map((row: any) => row.email)).toEqual(['lia.interesada@example.test']);
    });
  }

  it('several leads in one group: each keeps their OWN time of consent and notice version', async () => {
    rpcResult = (_name, args) => ({ data: counts({ accepted: (args.p_rows as unknown[]).length }) });
    const result = await call(pasantias, 'POST', {
      body: { lead_ids: [LEAD_TICKED_2, LEAD_TICKED], list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Nota inventada.' },
    });
    expect(result.status).toBe(200);
    const args = addCalls()[0].args;
    expect(args.p_consent_notice_version).toBeNull();
    expect(args.p_rows.map((row: any) => [row.email, row.basis_recorded_at, row.consent_notice_version])).toEqual([
      ['teo.otromarca@example.test', '2026-09-15T09:00:00.000Z', 'aviso-inventado-v2'],
      ['lia.interesada@example.test', '2026-10-02T14:30:00.000Z', 'aviso-inventado-v3'],
    ]);
    expect(result.json.counts.total).toBe(2);
    expect(result.json.left_out).toBe(0);
  });

  it('collecting everyone: only leads who really ticked, across steps, the cursor moving past the rest', async () => {
    CAP = 1;
    const { ids, steps } = await collectAll(pasantias, {});
    expect(ids).toEqual([LEAD_TICKED, LEAD_TICKED_2]);
    expect(steps).toBe(4); // three reads of one lead each, then the empty read
  });

  it('no filters: the setup has none, and any filter is refused', async () => {
    const setup = await call(pasantias, 'GET', { query: { view: 'setup' } });
    expect(setup.json).toEqual({ filters: [], limits: { groupSize: 250, ceiling: 50_000, confirmAbove: 200 } });
    const refused = await call(pasantias, 'GET', { query: { 'f.colegio': '10' } });
    expect(refused.status).toBe(400);
    expect(refused.json.code).toBe('bad_filter');
  });
});

// ---------------------------------------------------------------------------------------------------------
// Release 6: filters, collecting everyone, adding in groups
// ---------------------------------------------------------------------------------------------------------

async function collectAll(handler: Handler, query: Record<string, string>) {
  const ids: string[] = [];
  let after: string | null = null;
  let steps = 0;
  let found: number | null = null;
  for (;;) {
    steps += 1;
    if (steps > 50) throw new Error('collecting did not end');
    const result = await call(handler, 'GET', { query: { ...query, view: 'collect', ...(after ? { after, given: String(ids.length) } : {}) } });
    if (result.status !== 200) return { ids, steps, found, failed: result };
    if (steps === 1) found = result.json.found;
    else expect(result.json.found).toBeNull();
    ids.push(...result.json.ids);
    if (result.json.done) {
      expect(result.json.next).toBeNull();
      return { ids, steps, found, failed: null };
    }
    expect(typeof result.json.next).toBe('string');
    after = result.json.next;
  }
}

const listed = async (query: Record<string, string>) => {
  const result = await call(usuarios, 'GET', { query });
  expect(result.status).toBe(200);
  return result.json.items.map((item: any) => item.id);
};

describe('F: the filters «Colegio» and «Rol» on the platform users', () => {
  it('the setup names both filters exactly, schools without any test school, the roles with their labels, and the limits', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'setup' } });
    expect(result.status).toBe(200);
    expect(result.json.filters.map((f: any) => [f.key, f.label])).toEqual([['colegio', 'Colegio'], ['rol', 'Rol']]);
    expect(result.json.filters[0].options).toEqual([
      { value: String(SCHOOL_A), label: 'Colegio Inventado Arauco' },
      { value: String(SCHOOL_B), label: 'Colegio Inventado Bío' },
      { value: String(OPERATOR_SCHOOL), label: 'Equipo Inventado' },
    ]);
    expect(result.json.filters[1].options).toContainEqual({ value: 'docente', label: 'Docente' });
    expect(result.json.filters[1].options).toContainEqual({ value: 'equipo_directivo', label: 'Equipo Directivo' });
    expect(result.json.limits).toEqual({ groupSize: 250, ceiling: 50_000, confirmAbove: 200 });
  });

  it('nothing chosen: the same people as before (every allowed user with an active role and an address)', async () => {
    expect(await listed({})).toEqual([STAFF_OK, TWO_ROLES, NO_SCHOOL, B_DOCENTE, OPERATOR]);
  });

  it('a school alone: anyone with an active role at that school', async () => {
    expect(await listed({ 'f.colegio': String(SCHOOL_A) })).toEqual([STAFF_OK, TWO_ROLES]);
    expect(await listed({ 'f.colegio': String(SCHOOL_B) })).toEqual([TWO_ROLES, B_DOCENTE]);
  });

  it('a role alone: anyone with any active role of that type, at any school or none', async () => {
    expect(await listed({ 'f.rol': 'docente' })).toEqual([STAFF_OK, TWO_ROLES, B_DOCENTE]);
    expect(await listed({ 'f.rol': 'consultor' })).toEqual([NO_SCHOOL, OPERATOR]);
  });

  it('both: they must fit the SAME role row (docente at A and director at B is not "docente at B")', async () => {
    expect(await listed({ 'f.colegio': String(SCHOOL_B), 'f.rol': 'docente' })).toEqual([B_DOCENTE]);
    expect(await listed({ 'f.colegio': String(SCHOOL_B), 'f.rol': 'equipo_directivo' })).toEqual([TWO_ROLES]);
    expect(await listed({ 'f.colegio': String(SCHOOL_A), 'f.rol': 'equipo_directivo' })).toEqual([]);
    const query = auth.db.queries.find((q: QueryRecord) => q.table === 'profiles' && has(q, 'range'));
    expect(String(arg(query, 'select'))).toContain('user_roles!user_roles_user_id_fkey!inner');
    expect(eqValue(query, 'user_roles.is_active')).toBe(true);
    expect(eqValue(query, 'user_roles.school_id')).toBe(SCHOOL_B);
    expect(eqValue(query, 'user_roles.role_type')).toBe('docente');
  });

  it('a role without a school appears only with «Colegio» on all', async () => {
    expect(await listed({ 'f.rol': 'consultor' })).toContain(NO_SCHOOL);
    for (const school of [SCHOOL_A, SCHOOL_B, OPERATOR_SCHOOL]) {
      expect(await listed({ 'f.colegio': String(school) })).not.toContain(NO_SCHOOL);
      expect(await listed({ 'f.colegio': String(school), 'f.rol': 'consultor' })).not.toContain(NO_SCHOOL);
    }
  });

  it('search and filters narrow together', async () => {
    expect(await listed({ q: 'doble', 'f.colegio': String(SCHOOL_A) })).toEqual([TWO_ROLES]);
    expect(await listed({ q: 'dana', 'f.colegio': String(SCHOOL_B) })).toEqual([]);
    const query = auth.db.queries.filter((q: QueryRecord) => q.table === 'profiles' && has(q, 'range')).pop()!;
    expect(arg(query, 'or')).toMatch(/imatch/);
    expect(eqValue(query, 'user_roles.school_id')).toBe(SCHOOL_B);
  });

  it('test-school people and people without a valid address are never offered, with any filter', async () => {
    for (const query of [{}, { 'f.colegio': String(SCHOOL_A) }, { 'f.colegio': String(SCHOOL_B) }, { 'f.rol': 'docente' }]) {
      const ids = await listed(query);
      for (const never of [STAFF_QA, QA_ROLE_ONLY, QA_NOT_LISTED, NO_ADDRESS, BAD_ADDRESS, NO_ROLE]) expect(ids).not.toContain(never);
    }
  });

  const refused: Array<[string, Record<string, string | string[]>]> = [
    ['an unknown filter key', { 'f.region': '1' }],
    ['a test school (not an option)', { 'f.colegio': String(QA_OFF_LIST) }],
    ['a school that does not exist', { 'f.colegio': '999' }],
    ['a school written as a filter injection', { 'f.colegio': '10,user_roles.school_id.eq.20' }],
    ['a role that does not exist', { 'f.rol': 'rector' }],
    ['an empty value', { 'f.rol': '' }],
    ['a repeated value', { 'f.rol': ['docente', 'consultor'] }],
  ];
  for (const [label, query] of refused) {
    it(`${label}: 400, the people are never read`, async () => {
      for (const view of [undefined, 'collect']) {
        const result = await call(usuarios, 'GET', { query: { ...(query as any), ...(view ? { view } : {}) } });
        expect(result.status).toBe(400);
        expect(result.json.code).toBe('bad_filter');
      }
      expect(auth.db.queries.some((q: QueryRecord) => q.table === 'profiles' || q.table === 'user_roles')).toBe(false);
    });
  }

  it('an unknown view is refused', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'todo' } });
    expect(result.status).toBe(400);
  });
});

describe('E: collecting everyone who matches, in steps', () => {
  it('the database returning fewer rows than asked never ends it; a QA person beyond the first step and an all-unmailable step', async () => {
    CAP = 2; // as if the database answered at most two rows a read
    const { ids, steps, found, failed } = await collectAll(usuarios, {});
    expect(failed).toBeNull();
    // Reads: [1,2] [5,6] [7,8] (both test-school people: nobody mailable) [9,a] [b] (bad address) [] (done).
    expect(steps).toBe(6);
    expect(found).toBe(9);
    expect(ids).toEqual([STAFF_OK, TWO_ROLES, NO_SCHOOL, B_DOCENTE, OPERATOR]);
  });

  it('a step whose people are all unmailable still moves the cursor on', async () => {
    CAP = 2;
    const third = await call(usuarios, 'GET', { query: { view: 'collect', after: NO_SCHOOL, given: '3' } });
    expect(third.status).toBe(200);
    expect(third.json).toEqual({ ids: [], next: QA_NOT_LISTED, done: false, found: null, read: 2 });
  });

  it('with filters: only the people the filters show; school A then school B add up without anyone twice', async () => {
    const a = await collectAll(usuarios, { 'f.colegio': String(SCHOOL_A) });
    const b = await collectAll(usuarios, { 'f.colegio': String(SCHOOL_B) });
    expect(a.ids).toEqual([STAFF_OK, TWO_ROLES]);
    expect(b.ids).toEqual([TWO_ROLES, B_DOCENTE]);
    expect(new Set([...a.ids, ...b.ids]).size).toBe(3);
    const both = await collectAll(usuarios, { 'f.colegio': String(SCHOOL_B), 'f.rol': 'docente' });
    expect(both.ids).toEqual([B_DOCENTE]);
  });

  it('more found than the ceiling is NOT refused: "found" counts people who may not be mailed too', async () => {
    COUNT_OVERRIDE = 50_001;
    const result = await call(usuarios, 'GET', { query: { view: 'collect' } });
    expect(result.status).toBe(200);
    expect(result.json.found).toBe(50_001);
    expect(result.json.ids).toEqual([STAFF_OK, TWO_ROLES, NO_SCHOOL, B_DOCENTE, OPERATOR]);
  });

  // Before the step: 49,995 given. The step reads the five mailable people and four who may not be mailed.
  const START = '00000000-0000-4000-8000-000000000000';
  it('the ceiling exactly, with people who may not be mailed in the same step: allowed', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'collect', after: START, given: '49995' } });
    expect(result.status).toBe(200);
    expect(result.json.ids).toHaveLength(5);
    expect(result.json.read).toBeGreaterThan(5);
  });

  it('one mailable person past the ceiling: 422 over_ceiling, nothing given, nothing written', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'collect', after: START, given: '49996' } });
    expect(result.status).toBe(422);
    expect(result.json).toMatchObject({ code: 'over_ceiling', found: 50_001, ceiling: 50_000, written: 'nothing' });
    expect(result.json.error).toMatch(/más de 50000 personas que se pueden agregar/);
    expect(result.json.ids).toBeUndefined();
    expect(auth.db.rpcs).toEqual([]);
  });

  it('already past the ceiling: refused before anyone is read', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'collect', after: START, given: '50001' } });
    expect(result.status).toBe(422);
    expect(result.json.code).toBe('over_ceiling');
    expect(auth.db.queries.some((q: QueryRecord) => q.table === 'profiles' || q.table === 'user_roles')).toBe(false);
  });

  for (const [label, query] of [
    ['an after without given', { after: START }],
    ['a given without after', { given: '0' }],
    ['a given that is not a whole number', { after: START, given: '1.5' }],
    ['a negative given', { after: START, given: '-1' }],
    ['a given that is not a number', { after: START, given: 'muchas' }],
    ['a given far too large', { after: START, given: '1234567890123456789' }],
  ] as const) {
    it(`${label}: 400 bad_request, nothing read`, async () => {
      const result = await call(usuarios, 'GET', { query: { view: 'collect', ...query } });
      expect(result.status).toBe(400);
      expect(result.json).toMatchObject({ code: 'bad_request', written: 'nothing' });
      expect(auth.db.queries.some((q: QueryRecord) => q.table === 'profiles' || q.table === 'user_roles')).toBe(false);
    });
  }

  it('a cursor that is not an id is refused', async () => {
    const result = await call(usuarios, 'GET', { query: { view: 'collect', after: "x' OR '1'='1", given: '0' } });
    expect(result.status).toBe(400);
    expect(auth.db.queries).toEqual([]);
  });

  it('the check failing during a step: 503 check_failed, never a step with people silently missing', async () => {
    failOn = (record) => record.table === 'schools' && inList(record, 'id') !== undefined;
    const result = await call(usuarios, 'GET', { query: { view: 'collect' } });
    expect(result.status).toBe(503);
    expect(result.json.code).toBe('check_failed');
  });

  it('every .in() list holds at most 100 ids', async () => {
    const many = Array.from({ length: 250 }, (_, i) => `55555555-5555-4555-8555-${String(i).padStart(12, '0')}`);
    await call(usuarios, 'POST', { body: { user_ids: many, list_ids: [LIST_A], ...REASON } });
    const lists = auth.db.queries.flatMap((q: QueryRecord) => q.ops.filter((o) => o.method === 'in').map((o) => (o.args[1] as unknown[]).length));
    expect(lists.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...lists)).toBeLessThanOrEqual(100);
  });
});

describe('G and L: one group per POST; left out, not refused', () => {
  beforeEach(() => {
    rpcResult = (name, args) =>
      name === 'email_add_contacts' ? { data: counts({ accepted: (args.p_rows as unknown[]).length, contacts_created: (args.p_rows as unknown[]).length }) } : { data: null };
  });

  it('three people, one made unmailable behind the screen: two added, one left out, the counts add up', async () => {
    const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES, QA_ROLE_ONLY], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(200);
    expect(addCalls()[0].args.p_rows.map((row: any) => row.email)).toEqual(['dana.inventada@example.test', 'doris.doble@example.test']);
    expect(result.json.counts.total).toBe(2);
    expect(result.json.left_out).toBe(1);
    expect(result.json.counts.total + result.json.left_out).toBe(result.json.asked);
  });

  it('a full group of 250 with several unmailable and unknown people: the rest added, left out counted', async () => {
    const unknown = Array.from({ length: 243 }, (_, i) => `55555555-5555-4555-8555-${String(i).padStart(12, '0')}`);
    const group = [STAFF_OK, STAFF_QA, TWO_ROLES, QA_ROLE_ONLY, QA_NOT_LISTED, NO_ADDRESS, B_DOCENTE, ...unknown];
    expect(group).toHaveLength(250);
    const result = await call(usuarios, 'POST', { body: { user_ids: group, list_ids: [LIST_A, LIST_B], ...REASON } });
    expect(result.status).toBe(200);
    expect(addCalls()).toHaveLength(1);
    expect(addCalls()[0].args.p_rows).toHaveLength(3);
    expect(result.json).toMatchObject({ left_out: 247, asked: 250 });
    expect(result.json.counts.total).toBe(3);
  });

  it('nobody of the group may be mailed: nothing called, all left out, zero counts', async () => {
    const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_QA, NO_ROLE], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(200);
    expect(result.json.left_out).toBe(2);
    expect(result.json.counts.total).toBe(0);
    expect(auth.db.rpcs).toEqual([]);
  });

  it('more than one group: 400 as before, the database never read', async () => {
    const many = Array.from({ length: 251 }, (_, i) => `55555555-5555-4555-8555-${String(i).padStart(12, '0')}`);
    const result = await call(usuarios, 'POST', { body: { user_ids: many, list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(/entre 1 y 250/);
    expect(auth.db.queries).toEqual([]);
  });

  it('an empty list of people: 400', async () => {
    const result = await call(usuarios, 'POST', { body: { user_ids: [], list_ids: [LIST_A], ...REASON } });
    expect(result.status).toBe(400);
  });

  for (const [label, failing] of [
    ['the profiles read', (r: QueryRecord) => r.table === 'profiles'],
    ['the active roles read', (r: QueryRecord) => r.table === 'user_roles'],
    ['the schools read', (r: QueryRecord) => r.table === 'schools'],
    ['a later page of the roles read', (r: QueryRecord) => r.table === 'user_roles' && gtValue(r, 'id') !== undefined],
  ] as const) {
    it(`${label} fails: the whole group stops (503 check_failed), nobody left out, nothing written`, async () => {
      CAP = 1;
      failOn = failing;
      const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES, STAFF_QA], list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(503);
      expect(result.json.code).toBe('check_failed');
      expect(result.json.left_out).toBeUndefined();
      expect(auth.db.rpcs).toEqual([]);
      expect(auth.db.writes()).toEqual([]);
    });
  }

  it('every failure BEFORE the add says nothing was written (written: nothing)', async () => {
    const noReason = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK], list_ids: [LIST_A] } });
    expect(noReason.status).toBe(400);
    expect(noReason.json).toMatchObject({ code: 'bad_request', written: 'nothing' });
    const noIds = await call(usuarios, 'POST', { body: { user_ids: ['no-es-un-id'], list_ids: [LIST_A], ...REASON } });
    expect(noIds.json).toMatchObject({ code: 'bad_request', written: 'nothing' });
    failOn = (record) => record.table === 'profiles';
    const checkFailed = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK], list_ids: [LIST_A], ...REASON } });
    expect(checkFailed.status).toBe(503);
    expect(checkFailed.json).toMatchObject({ code: 'check_failed', written: 'nothing' });
    expect(auth.db.rpcs).toEqual([]);
  });

  for (const [label, answer, message] of [
    [
      'the database refuses the add (list archived meanwhile)',
      { error: { code: '22023', message: 'email_add_contacts: list_not_found_or_archived' } },
      DATABASE_CODE_MESSAGES.list_not_found_or_archived,
    ],
    [
      'the database does not know the source name',
      { error: { code: '22023', message: 'email_add_contacts: source_invalid' } },
      DATABASE_CODE_MESSAGES.source_invalid,
    ],
  ] as const) {
    it(`${label}: add_refused says nothing was written (written: nothing), so the screen says "not added"`, async () => {
      rpcResult = () => answer;
      const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES], list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBe(400);
      expect(result.json).toMatchObject({ code: 'add_refused', written: 'nothing', error: message });
      expect(result.json.counts).toBeUndefined();
      expect(addCalls()).toHaveLength(1);
    });
  }

  for (const [label, answer] of [
    ['the database refuses the add with another code', { error: { code: '22023', message: 'email_add_contacts: basis_note_required' } }],
    ['the add fails without a known code', { error: { message: 'la conexión se cortó (inventado)' } }],
    ['the add answers numbers that cannot be read', { data: { total: 'muchos' } }],
    ['the add answers nothing', { data: null }],
  ] as const) {
    it(`${label}: add_failed says the outcome is NOT known (written: unknown)`, async () => {
      rpcResult = () => answer;
      const result = await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES], list_ids: [LIST_A], ...REASON } });
      expect(result.status).toBeGreaterThanOrEqual(400);
      expect(result.json).toMatchObject({ code: 'add_failed', written: 'unknown' });
      expect(typeof result.json.error).toBe('string');
      expect(result.json.counts).toBeUndefined();
      expect(addCalls()).toHaveLength(1);
    });
  }

  it('the same group twice is harmless: the database function is called with the same rows again', async () => {
    await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES], list_ids: [LIST_A], ...REASON } });
    await call(usuarios, 'POST', { body: { user_ids: [STAFF_OK, TWO_ROLES], list_ids: [LIST_A], ...REASON } });
    expect(addCalls()).toHaveLength(2);
    expect(addCalls()[1].args.p_rows).toEqual(addCalls()[0].args.p_rows);
  });

  it('a pasantías lookup failure stops the group too', async () => {
    failOn = (record) => record.table === 'pasantias_leads';
    const result = await call(pasantias, 'POST', {
      body: { lead_ids: [LEAD_TICKED], list_ids: [LIST_A], legal_basis: 'consent_form', basis_note: 'Nota inventada.' },
    });
    expect(result.status).toBe(503);
    expect(auth.db.rpcs).toEqual([]);
  });
});

describe('the group check gives the same verdict as the one-person check', () => {
  const EVERYONE = [...Object.keys(PROFILES), NO_PROFILE];
  const CASES: Array<[string, string]> = [
    ['no school', NO_SCHOOL],
    ['a client school', STAFF_OK],
    ['an operator school', OPERATOR],
    ['a test school on the profile', STAFF_QA],
    ['a test school on a role only', QA_ROLE_ONLY],
    ['a test school not on the allowlist', QA_NOT_LISTED],
    ['an inactive role only', NO_ROLE],
    ['several roles', TWO_ROLES],
    ['a missing profile', NO_PROFILE],
  ];

  /** The rule as it was before release 6, one person at a time (checkStaffIds + mayBeMailed). */
  async function oneByOne(id: string): Promise<boolean> {
    const { data } = await auth.db.client.from('profiles').select('id, first_name, last_name, name, email, user_roles!user_roles_user_id_fkey!inner(id)').in('id', [id]).eq('user_roles.is_active', true);
    const row = (data ?? [])[0];
    if (!row || !Array.isArray(row.user_roles) || row.user_roles.length === 0) return false;
    if (!isValidAddress(row.email)) return false;
    return (await authorizeUserEmail(auth.db.client, id)).kind === 'allow';
  }

  for (const cap of [Number.POSITIVE_INFINITY, 1]) {
    it(`outbound policy: authorizeUsersEmailGroup equals authorizeUserEmail for every invented person (cap ${cap})`, async () => {
      CAP = cap;
      const group = await authorizeUsersEmailGroup(auth.db.client, EVERYONE);
      expect(group.ok).toBe(true);
      if (group.ok === false) return;
      for (const [label, id] of CASES) {
        const single = await authorizeUserEmail(auth.db.client, id);
        expect({ label, decision: group.decisions.get(id) }).toEqual({ label, decision: single });
      }
      for (const id of EVERYONE) expect(group.decisions.get(id)).toEqual(await authorizeUserEmail(auth.db.client, id));
    });

    it(`staff rule: checkStaffGroup admits exactly those the one-person rule admitted (cap ${cap})`, async () => {
      CAP = cap;
      const group = await checkStaffGroup(auth.db.client, EVERYONE);
      expect(group.ok).toBe(true);
      if (group.ok === false) return;
      for (const id of EVERYONE) {
        expect({ id, may: group.may.has(id) }).toEqual({ id, may: await oneByOne(id) });
      }
      expect([...group.may.keys()].sort()).toEqual([STAFF_OK, TWO_ROLES, NO_SCHOOL, B_DOCENTE, OPERATOR].sort());
    });
  }

  it('the verdicts the cases are meant to show', async () => {
    const group = await authorizeUsersEmailGroup(auth.db.client, CASES.map(([, id]) => id));
    if (group.ok === false) throw new Error('group check failed');
    const kinds = Object.fromEntries(CASES.map(([label, id]) => [label, group.decisions.get(id)?.kind]));
    expect(kinds).toEqual({
      'no school': 'allow',
      'a client school': 'allow',
      'an operator school': 'allow',
      'a test school on the profile': 'suppressed_qa',
      'a test school on a role only': 'suppressed_qa',
      'a test school not on the allowlist': 'refuse',
      'an inactive role only': 'allow',
      'several roles': 'allow',
      'a missing profile': 'allow',
    });
  });

  it('a failed read is "could not be checked" for the whole group, never a per-person refusal', async () => {
    failOn = (record) => record.table === 'user_roles';
    expect(await authorizeUsersEmailGroup(auth.db.client, [STAFF_OK])).toEqual({ ok: false });
    expect(await checkStaffGroup(auth.db.client, [STAFF_OK])).toEqual({ ok: false });
  });
});

describe('Lists', () => {
  it('reads every list with its number of subscribed members', async () => {
    const result = await call(listas, 'GET');
    expect(result.status).toBe(200);
    expect(result.json.lists).toEqual([expect.objectContaining({ id: LIST_A, name: 'Boletín general', subscribed: 7 })]);
  });

  it('a name already taken, in other letter case and with spaces, is refused with a plain message', async () => {
    const result = await call(listas, 'POST', { body: { name: '  boletín GENERAL ', is_public: false } });
    expect(result.status).toBe(409);
    expect(result.json.error).toMatch(/Ya existe una lista con ese nombre/);
    expect(auth.db.writes()).toEqual([]);
  });

  it('a new name is created with the admin as creator', async () => {
    const result = await call(listas, 'POST', { body: { name: 'Lista inventada', description: 'Para la prueba', is_public: true } });
    expect(result.status).toBe(201);
    const insert = auth.db.writes()[0];
    expect(arg(insert, 'insert')).toEqual({ name: 'Lista inventada', description: 'Para la prueba', is_public: true, created_by: ADMIN.id });
  });

  it('the public flag must be chosen when creating', async () => {
    const result = await call(listas, 'POST', { body: { name: 'Lista inventada' } });
    expect(result.status).toBe(400);
    expect(auth.db.writes()).toEqual([]);
  });

  it('archive sets archived_at; renaming to a taken name is refused; nothing is ever deleted', async () => {
    LISTS.push({ id: LIST_B, name: 'Directivos', description: null, is_public: false, archived_at: null, created_at: '2026-11-24T00:00:00Z' });
    let result = await call(lista, 'PATCH', { query: { id: LIST_B }, body: { name: 'BOLETÍN GENERAL' } });
    expect(result.status).toBe(409);
    result = await call(lista, 'PATCH', { query: { id: LIST_B }, body: { archive: true } });
    expect(result.status).toBe(200);
    const update = auth.db.writes().find((w: QueryRecord) => has(w, 'update'));
    expect(Object.keys(arg(update, 'update'))).toEqual(['archived_at']);
    expect(auth.db.queries.some((q: QueryRecord) => has(q, 'delete'))).toBe(false);
  });
});

describe('C2: search and a person’s page', () => {
  it('searches by part of address, name and organisation, 25 a page, erased people left out', async () => {
    const result = await call(contactos, 'GET', { query: { q: 'ana,(x)*', page: '2' } });
    expect(result.status).toBe(200);
    const query = auth.db.queries.find((q: QueryRecord) => q.table === 'email_contacts');
    // Typed text is data: matched literally (imatch of an escaped pattern) inside PostgREST's quoted form.
    const literal = String.raw`imatch."ana\\,\\(x\\)\\*"`;
    expect(arg(query, 'or')).toBe(['email', 'first_name', 'last_name', 'organization'].map((column) => `${column}.${literal}`).join(','));
    expect(arg(query, 'range', 0)).toBe(25);
    expect(arg(query, 'range', 1)).toBe(49);
    expect(arg(query, 'is')).toBe('anonymized_at');
    expect(result.json.pageSize).toBe(25);
  });

  it('a person’s page shows each list’s state, the reason and date, and the block and why', async () => {
    const result = await call(contacto, 'GET', { query: { id: CONTACT_ID } });
    expect(result.status).toBe(200);
    const c = result.json.contact;
    expect(c.memberships.map((m: any) => [m.list_name, m.state])).toEqual([
      ['Boletín general', 'subscribed'],
      ['Directivos', 'unsubscribed'],
    ]);
    expect(c.legal_basis).toBe('manual_verified');
    expect(c.basis_recorded_at).toBe('2026-11-20T12:00:00Z');
    expect(c.block).toEqual({ blocked: true, reason: 'bounce', since: '2026-11-21T12:00:00Z' });
    const block = auth.db.queries.find((q: QueryRecord) => q.table === 'email_suppression');
    expect(eqValue(block, 'email_hash')).toBe(addressFingerprint('persona.inventada@example.test'));
    // Cells are returned as the plain text they are.
    expect(c.first_name).toBe('=HYPERLINK("x")');
    expect(c.last_name).toBe('<b>Inventada</b>');
  });

  it('an id that is not an id is a 404 without a database read', async () => {
    const result = await call(contacto, 'GET', { query: { id: "1' OR '1'='1" } });
    expect(result.status).toBe(404);
    expect(auth.db.queries).toEqual([]);
  });
});

describe('E3: an admin erases with the confirm, through the one function', () => {
  it('calls email_erase_contact once with the contact and the admin as actor', async () => {
    rpcResult = () => ({ data: { contact_id: CONTACT_ID, erased: true, already_erased: false, sends_cleared: 2, memberships_ended: 1 } });
    const result = await call(borrar, 'POST', { body: { contact_id: CONTACT_ID } });
    expect(result.status).toBe(200);
    expect(result.json.erased).toBe(true);
    expect(auth.db.rpcs).toEqual([{ name: 'email_erase_contact', args: { p_contact_id: CONTACT_ID, p_actor: ADMIN.id } }]);
    expect(auth.db.writes()).toEqual([]);
  });

  it('an unknown contact is a plain 404', async () => {
    rpcResult = () => ({ error: { code: 'P0002', message: 'email_erase_contact: contact_not_found' } });
    const result = await call(borrar, 'POST', { body: { contact_id: CONTACT_ID } });
    expect(result.status).toBe(404);
    expect(result.json.error).toMatch(/No encontramos a esa persona/);
  });
});
