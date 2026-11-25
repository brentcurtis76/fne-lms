/**
 * A small in-memory stand-in for the Supabase service-role client, for the public side's scenario tests.
 * It keeps rows, answers the query chains the kit uses (select / insert / update with eq, neq, is, in, gte, gt,
 * lte, lt, not-is, order, range, maybeSingle, single, head counts), fills the columns' defaults, and enforces the
 * unique keys and the CHECK constraints of release 1's tables that the public side could break. Nothing touches a
 * network or a database. Every person is invented.
 */
import { createHash, randomUUID } from 'node:crypto';

type Row = Record<string, any>;
type Filter = (row: Row) => boolean;
type DbError = { code?: string; message: string };

const TABLES = ['email_lists', 'email_list_members', 'email_contacts', 'email_suppression'] as const;
export type TableName = (typeof TABLES)[number];

const UNIQUE: Record<TableName, string[][]> = {
  email_lists: [['id'], ['name_norm']],
  email_list_members: [['id'], ['list_id', 'contact_id'], ['confirmation_token']],
  email_contacts: [['id'], ['email_normalized'], ['unsubscribe_token']],
  email_suppression: [['email_hash']],
};

const oneOf = (value: unknown, allowed: string[]) => typeof value === 'string' && allowed.includes(value);

/** The CHECK constraints of migrations 20260803170000 and 20261124200100 (the ones a public write could break). */
function checkRow(table: TableName, row: Row, tables: Record<TableName, Row[]>): string | null {
  if (table === 'email_contacts') {
    const normal =
      row.anonymized_at == null && row.email != null && row.email_normalized != null &&
      row.email_normalized === String(row.email).trim().toLowerCase() && row.email_normalized !== '' && row.unsubscribe_token != null;
    const erased =
      row.anonymized_at != null && row.email == null && row.email_normalized == null && row.first_name == null &&
      row.last_name == null && row.organization == null && row.basis_note == null && row.unsubscribe_token == null;
    if (!normal && !erased) return 'email_contacts_identity_shape_check';
    if (!oneOf(row.source, ['manual', 'csv_import', 'profiles', 'tractor_signups', 'pasantia_leads', 'other'])) return 'email_contacts_source_check';
    if (!oneOf(row.legal_basis, ['consent_form', 'customer_relationship', 'manual_verified'])) return 'email_contacts_legal_basis_check';
    if (row.legal_basis === 'consent_form' && row.consent_notice_version == null) return 'email_contacts_consent_version_check';
    if (row.basis_recorded_at == null) return 'basis_recorded_at not null';
    if ((row.suppressed_at == null) !== (row.suppression_reason == null)) return 'email_contacts_suppression_check';
  }
  if (table === 'email_list_members') {
    if (!tables.email_lists.some((list) => list.id === row.list_id)) return 'list_id foreign key';
    if (!tables.email_contacts.some((contact) => contact.id === row.contact_id)) return 'contact_id foreign key';
    if (!oneOf(row.state, ['pending', 'subscribed', 'unsubscribed'])) return 'email_list_members_state_check';
    if (!oneOf(row.joined_via, ['manual', 'csv_import', 'profiles', 'pasantia_leads', 'signup_form'])) return 'email_list_members_joined_via_check';
    if (!oneOf(row.legal_basis, ['consent_form', 'customer_relationship', 'manual_verified'])) return 'email_list_members_legal_basis_check';
    if (row.legal_basis === 'consent_form' && row.consent_notice_version == null) return 'email_list_members_consent_version_check';
    if (row.unsubscribed_by != null && !oneOf(row.unsubscribed_by, ['person', 'admin'])) return 'email_list_members_unsubscribed_by_check';
    if (row.state === 'subscribed' && row.subscribed_at == null) return 'email_list_members_subscribed_shape_check';
    if (row.state === 'unsubscribed' && row.unsubscribed_at == null) return 'email_list_members_unsubscribed_shape_check';
    if (row.basis_recorded_at == null) return 'basis_recorded_at not null';
  }
  if (table === 'email_suppression') {
    if (!oneOf(row.reason, ['bounce', 'complaint', 'manual', 'failed', 'suppressed'])) return 'email_suppression_reason_check';
  }
  return null;
}

function defaults(table: TableName, now: string): Row {
  switch (table) {
    case 'email_lists':
      return { id: randomUUID(), description: null, is_public: false, archived_at: null, created_by: null, created_at: now, updated_at: now };
    case 'email_list_members':
      return {
        id: randomUUID(), basis_note: null, consent_notice_version: null, added_by: null, subscribed_at: null, unsubscribed_at: null,
        unsubscribed_by: null, confirmation_token: null, confirmation_sent_at: null, confirmed_at: null, created_at: now, updated_at: now,
      };
    case 'email_contacts':
      return {
        id: randomUUID(), first_name: null, last_name: null, organization: null, tags: [], basis_note: null, consent_notice_version: null,
        imported_by: null, unsubscribe_token: randomUUID(), subscribed_at: null, unsubscribed_at: null, suppressed_at: null,
        suppression_reason: null, anonymized_at: null, created_at: now, updated_at: now,
      };
    case 'email_suppression':
      return { created_at: now, erased_at: null };
  }
}

function generated(table: TableName, row: Row): Row {
  if (table === 'email_lists') return { ...row, name_norm: String(row.name ?? '').trim().toLowerCase() };
  return row;
}

export interface MemoryDb {
  client: any;
  tables: Record<TableName, Row[]>;
  /** The whole state as text: equal before and after means nothing changed. */
  snapshot(): string;
  /** Every write the client was asked to do, by table and kind. */
  writes: { table: string; kind: 'insert' | 'update' }[];
  clock: { now: Date };
  /** Make the next calls on a table fail (a database error). */
  failOn: Set<string>;
  insertRow(table: TableName, row: Row): Row;
}

export function memoryDb(start = new Date('2026-11-25T12:00:00.000Z')): MemoryDb {
  const tables = Object.fromEntries(TABLES.map((name) => [name, [] as Row[]])) as Record<TableName, Row[]>;
  const clock = { now: start };
  const writes: MemoryDb['writes'] = [];
  const failOn = new Set<string>();

  function violates(table: TableName, candidate: Row, others: Row[]): DbError | null {
    for (const key of UNIQUE[table]) {
      if (key.some((column) => candidate[column] == null)) continue;
      if (others.some((row) => key.every((column) => row[column] === candidate[column]))) {
        return { code: '23505', message: `duplicate key value violates unique constraint (${key.join(', ')})` };
      }
    }
    const check = checkRow(table, candidate, tables);
    return check ? { code: '23514', message: `new row violates check constraint "${check}"` } : null;
  }

  function builder(tableName: string) {
    if (!TABLES.includes(tableName as TableName)) throw new Error(`unexpected table ${tableName}`);
    const table = tableName as TableName;
    let kind: 'select' | 'insert' | 'update' = 'select';
    let returning = false;
    let countMode = false;
    let head = false;
    let payload: Row[] = [];
    let patch: Row = {};
    const filters: Filter[] = [];
    let ordering: { column: string; ascending: boolean } | null = null;
    let window: [number, number] | null = null;
    let limitTo: number | null = null;

    function run(): { data: any; error: DbError | null; count: number | null } {
      if (failOn.has(table) || failOn.has(`${table}:${kind}`)) return { data: null, error: { message: 'fake database failure' }, count: null };
      const now = clock.now.toISOString();
      if (kind === 'insert') {
        writes.push({ table, kind });
        const added: Row[] = [];
        for (const raw of payload) {
          const row = generated(table, { ...defaults(table, now), ...raw });
          const problem = violates(table, row, [...tables[table], ...added]);
          if (problem) return { data: null, error: problem, count: null };
          added.push(row);
        }
        tables[table].push(...added);
        return { data: returning ? added.map((row) => ({ ...row })) : null, error: null, count: null };
      }
      const matching = tables[table].filter((row) => filters.every((filter) => filter(row)));
      if (kind === 'update') {
        writes.push({ table, kind });
        const changed = matching.map((row) => generated(table, { ...row, ...patch, updated_at: now }));
        for (const row of changed) {
          const others = tables[table].filter((other) => other.id !== row.id && (table !== 'email_suppression' || other.email_hash !== row.email_hash));
          const problem = violates(table, row, others);
          if (problem) return { data: null, error: problem, count: null };
        }
        for (const row of changed) {
          const index = tables[table].findIndex((other) => (table === 'email_suppression' ? other.email_hash === row.email_hash : other.id === row.id));
          tables[table][index] = row;
        }
        return { data: returning ? changed.map((row) => ({ ...row })) : null, error: null, count: null };
      }
      let rows = matching.map((row) => ({ ...row }));
      if (ordering) {
        const { column, ascending } = ordering;
        rows.sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (ascending ? 1 : -1));
      }
      const count = rows.length;
      if (window) rows = rows.slice(window[0], window[1] + 1);
      if (limitTo !== null) rows = rows.slice(0, limitTo);
      return { data: head ? null : rows, error: null, count: countMode ? count : null };
    }

    const single = (strict: boolean) => {
      const result = run();
      if (result.error) return { data: null, error: result.error };
      const rows = Array.isArray(result.data) ? result.data : [];
      if (rows.length > 1) return { data: null, error: { message: 'more than one row' } };
      if (strict && rows.length === 0) return { data: null, error: { message: 'no row' } };
      return { data: rows[0] ?? null, error: null };
    };

    const chain: any = {
      select(_columns?: string, options?: { count?: string; head?: boolean }) {
        if (kind === 'select') {
          countMode = Boolean(options?.count);
          head = Boolean(options?.head);
        } else {
          returning = true;
        }
        return chain;
      },
      insert(rows: Row | Row[]) {
        kind = 'insert';
        payload = Array.isArray(rows) ? rows : [rows];
        return chain;
      },
      update(values: Row) {
        kind = 'update';
        patch = values;
        return chain;
      },
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return chain;
      },
      neq(column: string, value: unknown) {
        filters.push((row) => row[column] !== value);
        return chain;
      },
      is(column: string, value: null) {
        filters.push((row) => (value === null ? row[column] == null : row[column] === value));
        return chain;
      },
      not(column: string, operator: string, value: unknown) {
        if (operator !== 'is' || value !== null) throw new Error('only not(column, "is", null) is supported');
        filters.push((row) => row[column] != null);
        return chain;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return chain;
      },
      gte(column: string, value: any) {
        filters.push((row) => row[column] != null && row[column] >= value);
        return chain;
      },
      gt(column: string, value: any) {
        filters.push((row) => row[column] != null && row[column] > value);
        return chain;
      },
      lte(column: string, value: any) {
        filters.push((row) => row[column] != null && row[column] <= value);
        return chain;
      },
      lt(column: string, value: any) {
        filters.push((row) => row[column] != null && row[column] < value);
        return chain;
      },
      order(column: string, options?: { ascending?: boolean }) {
        ordering = { column, ascending: options?.ascending !== false };
        return chain;
      },
      range(from: number, to: number) {
        window = [from, to];
        return chain;
      },
      limit(count: number) {
        limitTo = count;
        return chain;
      },
      maybeSingle: () => Promise.resolve().then(() => single(false)),
      single: () => Promise.resolve().then(() => single(true)),
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        return Promise.resolve().then(run).then(resolve, reject);
      },
    };
    return chain;
  }

  return {
    client: {
      from: (table: string) => builder(table),
      rpc: async () => ({ data: null, error: { message: 'no rpc on the public side' } }),
    },
    tables,
    snapshot: () => JSON.stringify(tables),
    writes,
    clock,
    failOn,
    insertRow(table, row) {
      const full = generated(table, { ...defaults(table, clock.now.toISOString()), ...row });
      const problem = violates(table, full, tables[table]);
      if (problem) throw new Error(problem.message);
      tables[table].push(full);
      return full;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Seeding helpers (invented people only)
// ---------------------------------------------------------------------------------------------------------

export function fingerprintOf(address: string): string {
  return createHash('sha256').update(address.trim().toLowerCase(), 'utf8').digest('hex');
}

/** The two day-one lists of the seed, plus one archived public list and one other public list. */
export function seedLists(db: MemoryDb) {
  return {
    general: db.insertRow('email_lists', { name: 'Boletín general', is_public: true }),
    directivos: db.insertRow('email_lists', { name: 'Directivos', is_public: false }),
    archivada: db.insertRow('email_lists', { name: 'Lista archivada', is_public: true, archived_at: '2026-10-01T00:00:00.000Z' }),
    talleres: db.insertRow('email_lists', { name: 'Talleres', description: 'Avisos de talleres', is_public: true }),
  };
}

export function seedContact(db: MemoryDb, address: string, extra: Row = {}) {
  return db.insertRow('email_contacts', {
    email: address,
    email_normalized: address.trim().toLowerCase(),
    source: 'manual',
    legal_basis: 'manual_verified',
    basis_recorded_at: '2026-11-01T00:00:00.000Z',
    ...extra,
  });
}

export function seedMember(db: MemoryDb, listId: string, contactId: string, state: 'pending' | 'subscribed' | 'unsubscribed', extra: Row = {}) {
  const at = '2026-11-01T00:00:00.000Z';
  return db.insertRow('email_list_members', {
    list_id: listId,
    contact_id: contactId,
    state,
    joined_via: 'manual',
    legal_basis: 'manual_verified',
    basis_recorded_at: at,
    ...(state === 'subscribed' ? { subscribed_at: at } : {}),
    ...(state === 'unsubscribed' ? { subscribed_at: at, unsubscribed_at: at, unsubscribed_by: 'person' } : {}),
    ...extra,
  });
}

export function seedBlock(db: MemoryDb, address: string, reason: 'bounce' | 'complaint' | 'manual', erasedAt: string | null = null) {
  return db.insertRow('email_suppression', { email_hash: fingerprintOf(address), reason, erased_at: erasedAt });
}

/** An erased person as `email_erase_contact` leaves them: the row anonymized, the fingerprint blocked and marked. */
export function seedErased(db: MemoryDb, address: string) {
  seedBlock(db, address, 'manual', '2026-11-10T00:00:00.000Z');
  return db.insertRow('email_contacts', {
    email: null,
    email_normalized: null,
    unsubscribe_token: null,
    source: 'manual',
    legal_basis: 'manual_verified',
    basis_recorded_at: '2026-11-01T00:00:00.000Z',
    anonymized_at: '2026-11-10T00:00:00.000Z',
  });
}
