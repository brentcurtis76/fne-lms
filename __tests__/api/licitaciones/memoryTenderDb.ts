/**
 * A small in-memory stand-in for the service-role Supabase client, used by the
 * evaluation and Acta route tests (GENERA fixes F20b). It keeps rows per table
 * and understands the few query shapes those routes use: select / eq /
 * not(col,'is',null) / not(col,'in','(a,b)') / is(col,null) / order / single, update, upsert,
 * delete and insert; a select asked for { count: 'exact', head: true } answers the count
 * (F24c, for the advance route). Every write is recorded, so a test can say "nothing was
 * written". A table can be told to fail its next reads, and a chosen write can
 * be told to fail. A test can also declare foreign keys (F24c send-back 2): an insert or
 * upsert naming a row that does not exist in the referenced table is then refused, as
 * Postgres refuses it, and nothing of that write is stored. None are declared by default.
 * Synthetic data only.
 */

export type Row = Record<string, any>;
export type Write = { table: string; op: 'update' | 'upsert' | 'delete' | 'insert'; values?: any; filters: string[]; failed?: boolean };

type Filter = (row: Row) => boolean;

/** A foreign key the stand-in enforces on insert and upsert: `table.column` must name an `id` of `refTable`. */
export type ForeignKey = { table: string; column: string; refTable: string };

export function createMemoryTenderDb() {
  const tables: Record<string, Row[]> = {};
  const writes: Write[] = [];
  const failSelect: Record<string, string> = {};
  /** When set, the first write it matches fails (the write is still recorded, with failed: true). */
  const failWrite: { match: ((w: Write) => boolean) | null } = { match: null };
  const failed = (w: Write) => {
    if (failWrite.match && failWrite.match(w)) {
      failWrite.match = null;
      w.failed = true;
      return true;
    }
    return false;
  };
  const uploads: string[] = [];
  /** F24c send-back 2: foreign keys a test declares; empty by default, so no existing test changes. */
  const foreignKeys: ForeignKey[] = [];
  let nextId = 1;

  const rows = (table: string) => (tables[table] ??= []);

  function from(table: string) {
    const filters: Filter[] = [];
    const filterText: string[] = [];
    let op: 'select' | 'update' | 'upsert' | 'delete' | 'insert' = 'select';
    let values: any = null;
    let orderBy: { col: string; asc: boolean } | null = null;
    let conflictKeys: string[] = [];
    let countOpts: { count?: string; head?: boolean } | null = null;

    const run = (terminal: 'await' | 'single') => {
      const matching = () => rows(table).filter(r => filters.every(f => f(r)));
      if (op === 'select') {
        if (failSelect[table]) return { data: null, error: { message: failSelect[table] } };
        let out = matching().map(r => ({ ...r }));
        if (countOpts?.count) {
          return { data: countOpts.head ? null : out, count: out.length, error: null };
        }
        if (orderBy) {
          const { col, asc } = orderBy;
          out = out.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
        }
        if (terminal === 'single') {
          return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'not one row' } };
        }
        return { data: out, error: null };
      }
      if (op === 'update') {
        const w: Write = { table, op, values, filters: filterText };
        writes.push(w);
        if (failed(w)) return { data: null, error: { message: 'synthetic write failure' } };
        const hit = matching();
        for (const r of hit) Object.assign(r, values);
        return { data: hit.map(r => ({ ...r })), error: null };
      }
      if (op === 'delete') {
        const w: Write = { table, op, filters: filterText };
        writes.push(w);
        if (failed(w)) return { data: null, error: { message: 'synthetic write failure' } };
        tables[table] = rows(table).filter(r => !filters.every(f => f(r)));
        return { data: null, error: null };
      }
      if (op === 'insert' || op === 'upsert') {
        const w: Write = { table, op, values, filters: filterText };
        writes.push(w);
        if (failed(w)) return { data: null, error: { message: 'synthetic write failure' } };
        const list = Array.isArray(values) ? values : [values];
        for (const fk of foreignKeys.filter(k => k.table === table)) {
          const known = new Set(rows(fk.refTable).map(r => r.id));
          if (list.some(v => v[fk.column] != null && !known.has(v[fk.column]))) {
            w.failed = true;
            return { data: null, error: { message: `insert or update on table "${table}" violates foreign key constraint on ${fk.column}` } };
          }
        }
        const inserted = list.map(v => {
          if (op === 'upsert' && conflictKeys.length > 0) {
            const existing = rows(table).find(r => conflictKeys.every(k => r[k] === v[k]));
            if (existing) return Object.assign(existing, v);
          }
          const row = { id: v.id ?? `mem-${nextId++}`, ...v };
          rows(table).push(row);
          return row;
        });
        const data = terminal === 'single' ? inserted[0] : inserted;
        return { data, error: null };
      }
      return { data: null, error: null };
    };

    const chain: any = {
      select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
        if (opts) countOpts = opts;
        return chain;
      },
      eq: (col: string, val: unknown) => {
        filters.push(r => r[col] === val);
        filterText.push(`${col}=${String(val)}`);
        return chain;
      },
      not: (col: string, operator: string, val: unknown) => {
        if (operator === 'is' && val === null) {
          filters.push(r => r[col] !== null && r[col] !== undefined);
        } else if (operator === 'in') {
          const list = String(val).replace(/^\(|\)$/g, '').split(',').map(s => s.trim()).filter(Boolean);
          filters.push(r => !list.includes(String(r[col])));
        } else {
          throw new Error(`memoryTenderDb: unsupported not(${col}, ${operator})`);
        }
        filterText.push(`${col} not ${operator} ${String(val)}`);
        return chain;
      },
      // F24b: is(col, null), for the undo route's guarded update
      is: (col: string, val: unknown) => {
        if (val !== null) throw new Error(`memoryTenderDb: unsupported is(${col}, ${String(val)})`);
        filters.push(r => r[col] === null || r[col] === undefined);
        filterText.push(`${col} is null`);
        return chain;
      },
      in: (col: string, list: unknown[]) => {
        filters.push(r => list.includes(r[col]));
        filterText.push(`${col} in ${list.join(',')}`);
        return chain;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderBy = { col, asc: opts?.ascending !== false };
        return chain;
      },
      update: (v: Row) => { op = 'update'; values = v; return chain; },
      upsert: (v: Row | Row[], opts?: { onConflict?: string }) => {
        op = 'upsert';
        values = v;
        conflictKeys = (opts?.onConflict ?? '').split(',').map(k => k.trim()).filter(Boolean);
        return chain;
      },
      insert: (v: Row | Row[]) => { op = 'insert'; values = v; return chain; },
      delete: () => { op = 'delete'; return chain; },
      single: () => Promise.resolve(run('single')),
      maybeSingle: () => Promise.resolve(run('single')),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(run('await')).then(ok, ko),
    };
    return chain;
  }

  const client = {
    from,
    storage: {
      from: () => ({
        upload: async (path: string, body: Buffer) => {
          uploads.push(path);
          (client as any).lastUpload = body;
          return { error: null };
        },
        remove: async () => ({ error: null }),
        createSignedUrl: async () => ({ data: { signedUrl: 'http://localhost/signed' } }),
      }),
    },
    lastUpload: null as Buffer | null,
  };

  return { client, tables, rows, writes, failSelect, failWrite, foreignKeys, uploads };
}
