/**
 * Diseño 2027, release 2 tests: invented people (SCENARIOS.md), an in-memory private bucket and fake clients for
 * the informe routes. No real person, school, id or address.
 */
import { vi } from 'vitest';
import { PassThrough } from 'stream';

export const SCHOOL_A = 501; // «Colegio Los Aromos», on
export const SCHOOL_B = 502; // «Escuela El Maitén», off

export const PEOPLE = {
  nora: '0a000000-0000-4000-8000-000000000001', // admin
  sofia: '0a000000-0000-4000-8000-000000000002', // consultor of school A
  marta: '0a000000-0000-4000-8000-000000000003', // docente of school A
  diego: '0a000000-0000-4000-8000-000000000004', // docente of school A, another community
  hugo: '0a000000-0000-4000-8000-000000000005', // docente of school B
  mario: '0a000000-0000-4000-8000-000000000006', // consultor of school B only
} as const;
export type PersonKey = keyof typeof PEOPLE;

/** Who may load for which school (diseno_can_load_informe), school A on, B off. */
export function canLoad(who: PersonKey, schoolId: number): boolean {
  if (schoolId !== SCHOOL_A) return false;
  return who === 'nora' || who === 'sofia';
}

/** A few bytes that are a PDF by their content. */
export function tinyPdf(extra = ''): Buffer {
  return Buffer.from(`%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\n${extra}trailer<<>>\n%%EOF\n`, 'latin1');
}

/** The first bytes of a Word file (a zip). */
export function tinyDocx(): Buffer {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]),
    Buffer.from('[Content_Types].xml word/document.xml Inventado', 'latin1'),
  ]);
}

export interface StoredObject {
  bytes: Buffer;
  contentType: string | undefined;
  createdAt: string;
}

/** An in-memory bucket with the storage client's shape (upload, download, list, remove). */
export function fakeStorage(log: string[] = []) {
  const objects = new Map<string, StoredObject>();
  const failing = { upload: new Set<string>(), remove: new Set<string>(), download: new Set<string>() };
  const buckets: string[] = [];
  let clock = () => '2026-12-11T15:00:00.000Z';

  const api = {
    upload: vi.fn(async (name: string, body: Buffer, options?: { contentType?: string; upsert?: boolean }) => {
      log.push(`storage.upload:${name}`);
      if (failing.upload.has(name)) return { data: null, error: { message: 'failed', statusCode: '500' } };
      if (objects.has(name) && !options?.upsert) return { data: null, error: { message: 'exists', statusCode: '409' } };
      objects.set(name, { bytes: Buffer.from(body), contentType: options?.contentType, createdAt: clock() });
      return { data: { path: name }, error: null };
    }),
    download: vi.fn(async (name: string) => {
      log.push(`storage.download:${name}`);
      const found = objects.get(name);
      if (!found || failing.download.has(name)) return { data: null, error: { message: 'not found', statusCode: '404' } };
      const bytes = found.bytes;
      return { data: { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }, error: null };
    }),
    list: vi.fn(async (folder: string, options?: { limit?: number }) => {
      log.push(`storage.list:${folder}`);
      const prefix = folder ? `${folder}/` : '';
      const files: Array<Record<string, unknown>> = [];
      const folders = new Set<string>();
      for (const [name, object] of objects) {
        if (!name.startsWith(prefix)) continue;
        const rest = name.slice(prefix.length);
        const slash = rest.indexOf('/');
        if (slash === -1) files.push({ name: rest, id: `obj-${name.length}`, created_at: object.createdAt, metadata: { size: object.bytes.length } });
        else folders.add(rest.slice(0, slash));
      }
      const entries = [
        ...[...folders].map((name) => ({ name, id: null, created_at: null, metadata: null })),
        ...files,
      ].sort((a, b) => String(a.name).localeCompare(String(b.name)));
      return { data: entries.slice(0, options?.limit ?? 100), error: null };
    }),
    remove: vi.fn(async (names: string[]) => {
      log.push(`storage.remove:${names.join(',')}`);
      if (names.some((name) => failing.remove.has(name))) return { data: null, error: { message: 'failed' } };
      for (const name of names) objects.delete(name);
      return { data: names.map((name) => ({ name })), error: null };
    }),
  };

  return {
    objects,
    failing,
    buckets,
    api,
    setClock(next: () => string) {
      clock = next;
    },
    storage: {
      from: vi.fn((bucket: string) => {
        buckets.push(bucket);
        return api;
      }),
    },
  };
}

type RpcAnswer = { data: unknown; error: unknown };
type RpcHandler = (name: string, args: Record<string, unknown>) => RpcAnswer | Promise<RpcAnswer>;

/** A client whose rpc answers through the handler, logging every call in order. */
export function fakeClient(label: string, handler: RpcHandler, log: string[], storage?: ReturnType<typeof fakeStorage>) {
  return {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      log.push(`${label}.rpc:${name}`);
      return handler(name, args ?? {});
    }),
    from: vi.fn(() => {
      throw new Error('no table reads in these routes');
    }),
    storage: storage?.storage,
  };
}

/** A raw request for a route whose body parser is off. */
export function rawRequest(options: {
  method: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: Buffer;
}) {
  const stream = new PassThrough();
  const req = Object.assign(stream, {
    method: options.method,
    query: options.query ?? {},
    headers: options.headers ?? {},
    url: '/inventada',
  });
  setImmediate(() => {
    if (options.body) stream.end(options.body);
    else stream.end();
  });
  return req;
}
