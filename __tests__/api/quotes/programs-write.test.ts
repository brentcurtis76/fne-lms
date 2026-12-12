// @vitest-environment node
/**
 * F23c GES-2.14 — the programme route writes only its five fields. Before this
 * build the PUT spread every field of the body into the update (is_active,
 * created_at, anything) and POST took name, description, price, pdf_url and
 * display_order without checks. Now one function, programFields, keeps name
 * (trimmed, not empty), description (string or null), price (a whole number,
 * not negative), pdf_url (string or null) and display_order (a whole number);
 * a bad value is answered 400 and nothing is written.
 *
 * Harness: the one of __tests__/api/quotes/update-groups.test.ts (only the
 * external clients are faked; the real lib/api-auth helpers run; every call is
 * recorded in order). The role read here filters by role_type and answers one
 * row or none, as the route's .single() expects. All data is synthetic (Ley 21.719).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const ADMIN = '23c00000-0000-4000-8000-0000000000a1';
const CONSULTOR = '23c00000-0000-4000-8000-0000000000a2';
const COOKIE_TOKEN = 'synthetic-cookie-token';

const ROLE_ROWS = [
  { user_id: ADMIN, role_type: 'admin', is_active: true },
  { user_id: CONSULTOR, role_type: 'consultor', is_active: true },
];

type Op = [string, ...unknown[]];
const log: Array<{ table: string; ops: Op[] }> = [];
let verifiedUser: { id: string } | null = null;

const eqValue = (ops: Op[], col: string) => ops.find(([op, c]) => op === 'eq' && c === col)?.[2];

function answer(table: string, ops: Op[], mode: 'many' | 'one') {
  const has = (name: string) => ops.some(([op]) => op === name);
  const writing = has('insert') || has('update') || has('upsert') || has('delete');
  if (table === 'profiles') {
    return { data: { id: eqValue(ops, 'id'), must_change_password: false }, error: null };
  }
  if (table === 'user_roles') {
    const uid = eqValue(ops, 'user_id');
    const role = eqValue(ops, 'role_type');
    const rows = ROLE_ROWS.filter((r) => r.user_id === uid && r.is_active && (role === undefined || r.role_type === role));
    if (mode === 'one') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'no rows' } };
    return { data: rows, error: null };
  }
  if (table === 'pasantias_programs') {
    if (writing) {
      const payload = (ops.find(([op]) => op === 'insert' || op === 'update')?.[1] ?? {}) as Record<string, unknown>;
      return { data: mode === 'one' ? { id: eqValue(ops, 'id') ?? 'p-new', ...payload } : null, error: null };
    }
    return { data: [], error: null };
  }
  return { data: mode === 'one' ? null : [], error: null, count: 0 };
}

function recordingChain(table: string) {
  const entry = { table, ops: [] as Op[] };
  log.push(entry);
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === 'then') return (resolve: (v: unknown) => void) => resolve(answer(table, entry.ops, 'many'));
        if (prop === 'single' || prop === 'maybeSingle') return async () => answer(table, entry.ops, 'one');
        return (...args: unknown[]) => {
          entry.ops.push([prop, ...args]);
          return chain;
        };
      },
    }
  );
  return chain;
}

function cookieClient() {
  return {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: verifiedUser?.id ?? ADMIN }, access_token: COOKIE_TOKEN } },
        error: null,
      })),
      getUser: vi.fn(async (token?: string) =>
        token === COOKIE_TOKEN && verifiedUser
          ? { data: { user: verifiedUser }, error: null }
          : { data: { user: null }, error: { message: 'invalid token' } }
      ),
    },
    from: vi.fn((table: string) => recordingChain(table)),
  };
}

vi.mock('@supabase/auth-helpers-nextjs', () => ({
  createServerSupabaseClient: vi.fn(() => cookieClient()),
  createPagesServerClient: vi.fn(() => cookieClient()),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: null }, error: { message: 'no bearer here' } })) },
    from: vi.fn((table: string) => recordingChain(table)),
  })),
}));

import programs from '../../../pages/api/quotes/programs';

async function call(method: string, body: unknown) {
  const res: any = { statusCode: 0, body: undefined };
  res.status = (code: number) => ((res.statusCode = code), res);
  res.json = (b: unknown) => ((res.body = b), res);
  res.end = () => res;
  res.setHeader = () => res;
  await programs({ method, query: {}, headers: {}, cookies: {}, body } as unknown as NextApiRequest, res);
  return res;
}

const WRITE_OPS = ['insert', 'update', 'upsert', 'delete'];
const writes = () =>
  log.flatMap((e) =>
    e.ops.filter(([op]) => WRITE_OPS.includes(op as string)).map((o) => ({ table: e.table, op: o[0], payload: o[1], ops: e.ops }))
  );
const programWrite = () => writes().find((w) => w.table === 'pasantias_programs');
const FIVE = ['description', 'display_order', 'name', 'pdf_url', 'price'];

const savedEnv: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) savedEnv[k] = process.env[k];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
  log.length = 0;
  verifiedUser = { id: ADMIN };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

describe('quotes/programs PUT writes only the five programme fields', () => {
  it('an admin PUT with foreign fields writes the price and nothing else', async () => {
    const res = await call('PUT', { id: 'p-1', price: 1300000, is_active: false, created_at: '2020-01-01', id_extra: 'x' });
    expect(res.statusCode).toBe(200);
    const w = programWrite();
    expect(w?.op).toBe('update');
    expect(w?.payload).toEqual({ price: 1300000 });
    expect(eqValue(w!.ops, 'id')).toBe('p-1');
    expect(writes()).toHaveLength(1);
  });

  it('the five fields, when sent, are all written (name trimmed), and only they', async () => {
    const res = await call('PUT', {
      id: 'p-1', name: '  Programa Inventado  ', description: 'Una descripción', price: 0, pdf_url: null, display_order: 3,
      updated_at: '2020-01-01', is_active: true,
    });
    expect(res.statusCode).toBe(200);
    const payload = programWrite()?.payload as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(FIVE);
    expect(payload).toEqual({ name: 'Programa Inventado', description: 'Una descripción', price: 0, pdf_url: null, display_order: 3 });
  });

  it.each([
    ['price -1', { price: -1 }],
    ['price 1200000.5', { price: 1200000.5 }],
    ["price '1.200.000'", { price: '1.200.000' }],
    ['price null', { price: null }],
    ['blank name', { name: '   ' }],
    ['empty name', { name: '' }],
    ['name null', { name: null }],
    ['display_order 1.5', { display_order: 1.5 }],
    ['description a number', { description: 5 }],
    ['pdf_url an object', { pdf_url: { x: 1 } }],
  ])('PUT with %s is answered 400 and writes nothing', async (_label, fields) => {
    const res = await call('PUT', { id: 'p-1', ...fields });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Datos del programa no válidos', details: expect.any(String) });
    expect(writes()).toEqual([]);
  });

  it.each([
    ['price at the storage limit 99999999', { price: 99999999 }, { price: 99999999 }],
    ['display_order at the integer bounds (max)', { display_order: 2147483647 }, { display_order: 2147483647 }],
    ['display_order at the integer bounds (min)', { display_order: -2147483648 }, { display_order: -2147483648 }],
    ['an https link (trimmed)', { pdf_url: '  https://example.invalid/p.pdf  ' }, { pdf_url: 'https://example.invalid/p.pdf' }],
    ['an http link', { pdf_url: 'http://example.invalid/p.pdf' }, { pdf_url: 'http://example.invalid/p.pdf' }],
    ['an empty link (stored as null)', { pdf_url: '   ' }, { pdf_url: null }],
  ])('PUT with %s is written', async (_label, fields, payload) => {
    const res = await call('PUT', { id: 'p-1', ...fields });
    expect(res.statusCode).toBe(200);
    expect(programWrite()?.payload).toEqual(payload);
  });

  it.each([
    ['price 100000000 (above numeric(10,2))', { price: 100000000 }],
    ['display_order 2147483648', { display_order: 2147483648 }],
    ['display_order -2147483649', { display_order: -2147483649 }],
    ["pdf_url 'javascript:alert(1)'", { pdf_url: 'javascript:alert(1)' }],
    ["pdf_url 'ftp://example.invalid/p.pdf'", { pdf_url: 'ftp://example.invalid/p.pdf' }],
    ["pdf_url 'https://' (no address)", { pdf_url: 'https://' }],
    ["pdf_url 'example.invalid/p.pdf' (no scheme)", { pdf_url: 'example.invalid/p.pdf' }],
  ])('PUT with %s is answered 400 naming the field and writes nothing', async (_label, fields) => {
    const res = await call('PUT', { id: 'p-1', ...fields });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Datos del programa no válidos', details: expect.any(String) });
    expect(writes()).toEqual([]);
  });

  it('a consultor PUT is 403 and writes nothing', async () => {
    verifiedUser = { id: CONSULTOR };
    const res = await call('PUT', { id: 'p-1', price: 1300000, is_active: false });
    expect(res.statusCode).toBe(403);
    expect(writes()).toEqual([]);
  });

  it('a PUT with none of the five fields is answered 400 and writes nothing', async () => {
    const res = await call('PUT', { id: 'p-1', is_active: true, created_at: '2020-01-01' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Datos del programa no válidos', details: expect.any(String) });
    expect(writes()).toEqual([]);
  });

  it('a PUT without id is answered 400 as today and writes nothing', async () => {
    const res = await call('PUT', { price: 1300000 });
    expect(res.statusCode).toBe(400);
    expect(writes()).toEqual([]);
  });
});

describe('quotes/programs POST checks its fields', () => {
  it('an admin POST inserts the five fields only', async () => {
    const res = await call('POST', {
      name: 'Programa Nuevo', description: null, price: 1200000, pdf_url: 'https://example.invalid/p.pdf', display_order: 2,
      is_active: false, id: 'forced-id', created_at: '2020-01-01',
    });
    expect(res.statusCode).toBe(200);
    const w = programWrite();
    expect(w?.op).toBe('insert');
    expect(w?.payload).toEqual({ name: 'Programa Nuevo', description: null, price: 1200000, pdf_url: 'https://example.invalid/p.pdf', display_order: 2 });
  });

  it('a POST without an order gets 999 as today', async () => {
    const res = await call('POST', { name: 'Programa Nuevo', price: 1200000 });
    expect(res.statusCode).toBe(200);
    expect(programWrite()?.payload).toEqual({ name: 'Programa Nuevo', price: 1200000, display_order: 999 });
  });

  it('a POST with display_order 0 inserts 0 (not 999)', async () => {
    const res = await call('POST', { name: 'Programa Nuevo', price: 1200000, display_order: 0 });
    expect(res.statusCode).toBe(200);
    expect(programWrite()?.payload).toEqual({ name: 'Programa Nuevo', price: 1200000, display_order: 0 });
  });

  it('a POST with display_order null gets 999 as today', async () => {
    const res = await call('POST', { name: 'Programa Nuevo', price: 1200000, display_order: null });
    expect(res.statusCode).toBe(200);
    expect(programWrite()?.payload).toEqual({ name: 'Programa Nuevo', price: 1200000, display_order: 999 });
  });

  it.each([
    ['price 100000000', { name: 'P', price: 100000000 }],
    ['display_order 2147483648', { name: 'P', price: 1, display_order: 2147483648 }],
    ["pdf_url 'javascript:alert(1)'", { name: 'P', price: 1, pdf_url: 'javascript:alert(1)' }],
    ['price -1', { name: 'P', price: -1 }],
    ['price 1200000.5', { name: 'P', price: 1200000.5 }],
    ["price '1.200.000'", { name: 'P', price: '1.200.000' }],
    ['no price', { name: 'P' }],
    ['no name', { price: 1200000 }],
    ['blank name', { name: '  ', price: 1200000 }],
  ])('POST with %s is answered 400 and writes nothing', async (_label, body) => {
    const res = await call('POST', body);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Datos del programa no válidos', details: expect.any(String) });
    expect(writes()).toEqual([]);
  });

  it('a consultor POST is 403 and writes nothing', async () => {
    verifiedUser = { id: CONSULTOR };
    const res = await call('POST', { name: 'P', price: 1 });
    expect(res.statusCode).toBe(403);
    expect(writes()).toEqual([]);
  });
});

describe('quotes/programs DELETE is still the soft delete', () => {
  it('an admin DELETE sets is_active false on that id only', async () => {
    const res = await call('DELETE', { id: 'p-1' });
    expect(res.statusCode).toBe(200);
    const w = programWrite();
    expect(w?.op).toBe('update');
    expect(w?.payload).toEqual({ is_active: false });
    expect(eqValue(w!.ops, 'id')).toBe('p-1');
  });
});
