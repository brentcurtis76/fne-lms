// @vitest-environment node
/**
 * Diseño 2027, release 2: reading an informe (rule 6; S27, S11a, S28 on the server side), its text, and the
 * withdrawal. GET /api/diseno/informes/[id]/archivo, GET …/[id]/texto, POST …/[id]/retirar.
 * Fakes only: invented people, ids and addresses; storage answers through a stubbed fetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { fakeClient, PEOPLE, type PersonKey } from './informesFakes';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
  loggableError: () => ({}),
}));
vi.mock('../../../lib/diseno/notices/dispatch', () => ({
  dispatchDisenoNotices: mocks.dispatch,
  newDispatchOwner: (origin: string) => `prueba:${origin}`,
}));

import fileHandler from '../../../pages/api/diseno/informes/[id]/archivo';
import textHandler from '../../../pages/api/diseno/informes/[id]/texto';
import withdrawHandler from '../../../pages/api/diseno/informes/[id]/retirar';

const VERSION = '0e000000-0000-4000-8000-000000000001';
const EARLIER = '0e000000-0000-4000-8000-000000000002';
const UNKNOWN = '0e000000-0000-4000-8000-0000000000ff';
const INFORME = '0f000000-0000-4000-8000-000000000001';
const UPLOAD = '0b000000-0000-4000-8000-000000000001';
const OBJECT_NAME = `501/${UPLOAD}.pdf`;
const STORAGE_BASE = 'https://almacen-inventado.supabase.co';
const SERVICE_KEY = 'clave-de-servicio-inventada';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'latin1');

const ENV = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };

let log: string[];
let who: PersonKey | null;
/** Who may read which version now (diseno_can_read_informe_version). */
let readable: (person: PersonKey, versionId: string) => boolean;
let isAdmin: (person: PersonKey) => boolean;
let objectOf: (versionId: string) => unknown;
let fetchMock: ReturnType<typeof vi.fn>;

function signIn(person: PersonKey | null) {
  who = person;
  mocks.requireVerifiedCaller.mockResolvedValue(
    person ? { user: { id: PEOPLE[person] }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
}

function storageAnswer(request: { headers: Record<string, string> }) {
  const range = request.headers.Range;
  if (!range) {
    return new Response(PDF, {
      status: 200,
      headers: { 'content-type': 'application/pdf', 'content-length': String(PDF.length), 'accept-ranges': 'bytes', etag: '"inventada"', 'x-storage-host': STORAGE_BASE },
    });
  }
  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  const start = Number(match?.[1] ?? 0);
  if (start >= PDF.length) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${PDF.length}` } });
  }
  const end = match?.[2] ? Math.min(Number(match[2]), PDF.length - 1) : PDF.length - 1;
  const slice = PDF.subarray(start, end + 1);
  return new Response(slice, {
    status: 206,
    headers: { 'content-range': `bytes ${start}-${end}/${PDF.length}`, 'content-length': String(slice.length), 'accept-ranges': 'bytes' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  log = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = STORAGE_BASE;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  isAdmin = (person) => person === 'nora';
  readable = (person, versionId) => {
    if (versionId === VERSION) return ['nora', 'sofia', 'marta'].includes(person);
    if (versionId === EARLIER) return isAdmin(person);
    return false;
  };
  objectOf = (versionId) => (versionId === VERSION || versionId === EARLIER ? { object_name: OBJECT_NAME, byte_size: PDF.length } : null);

  mocks.createApiSupabaseClient.mockImplementation(async () =>
    fakeClient('session', (name, args) => {
      if (name === 'diseno_can_read_informe_version') return { data: who ? readable(who, args.p_version_id as string) : false, error: null };
      if (name === 'diseno_informe_version_text') {
        return { data: who && isAdmin(who) && (args.p_version_id === VERSION || args.p_version_id === EARLIER) ? 'Texto inventado' : null, error: null };
      }
      if (name === 'diseno_informe_withdraw') {
        if (!who || !isAdmin(who) || args.p_informe_id !== INFORME) return { data: null, error: { code: 'P0002', message: 'not_found' } };
        const reason = typeof args.p_reason === 'string' ? args.p_reason.trim() : '';
        if (reason.length < 1 || reason.length > 500) return { data: null, error: { code: '22023', message: 'bad_reason' } };
        return { data: { informe_id: INFORME, version_id: VERSION, version_no: 2, withdrawn_at: '2026-12-11T16:00:00+00:00' }, error: null };
      }
      return { data: null, error: { code: 'PGRST202' } };
    }, log)
  );
  mocks.createServiceRoleClient.mockImplementation(() =>
    fakeClient('service', (name, args) => {
      if (name === 'diseno_informe_object') return { data: objectOf(args.p_version_id as string), error: null };
      return { data: null, error: { code: 'PGRST202' } };
    }, log)
  );
  fetchMock = vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
    log.push(`fetch:${url}`);
    return storageAnswer({ headers: init.headers });
  });
  vi.stubGlobal('fetch', fetchMock);
  mocks.dispatch.mockResolvedValue({ claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 });
  signIn('marta');
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (ENV.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = ENV.url;
  if (ENV.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = ENV.key;
});

interface Answer {
  status: number;
  headers: Record<string, unknown>;
  body: Buffer;
}

async function getFile(id: string, options: { range?: string; query?: Record<string, string>; method?: string } = {}): Promise<Answer> {
  const { req, res } = createMocks({
    method: (options.method ?? 'GET') as any,
    query: { id, ...(options.query ?? {}) },
    headers: options.range ? { range: options.range } : {},
  });
  await fileHandler(req as any, res as any);
  const buffer = res._getBuffer();
  const data = res._getData();
  return {
    status: res._getStatusCode(),
    headers: res._getHeaders(),
    body: buffer.length > 0 ? buffer : Buffer.from(typeof data === 'string' ? data : '', 'utf8'),
  };
}

async function getText(id: string, method = 'GET'): Promise<Answer> {
  const { req, res } = createMocks({ method: method as any, query: { id } });
  await textHandler(req as any, res as any);
  return { status: res._getStatusCode(), headers: res._getHeaders(), body: Buffer.from(String(res._getData()), 'utf8') };
}

/** Nothing a browser receives names the stored object, the storage host or the key. */
function expectNothingOfStorage(answer: Answer) {
  const everything = `${JSON.stringify(answer.headers)}\n${answer.body.toString('latin1')}`;
  for (const secret of [OBJECT_NAME, UPLOAD, 'supabase', 'almacen-inventado', 'storage', SERVICE_KEY, 'etag', 'inventada"']) {
    expect(everything.toLowerCase()).not.toContain(secret.toLowerCase());
  }
}

describe('GET /api/diseno/informes/[id]/archivo', () => {
  it('Marta reads the whole PDF: 200, streamed through, with the reading headers', async () => {
    const answer = await getFile(VERSION);
    expect(answer.status).toBe(200);
    expect(answer.body.equals(PDF)).toBe(true);
    expect(answer.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': 'inline',
      'cache-control': 'private, no-store, max-age=0',
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox',
      'referrer-policy': 'no-referrer',
      vary: 'Cookie',
      'accept-ranges': 'bytes',
      'content-length': String(PDF.length),
    });
    expect(answer.headers['content-range']).toBeUndefined();
    expectNothingOfStorage(answer);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${STORAGE_BASE}/storage/v1/object/diseno-informes/501/${UPLOAD}.pdf`);
    expect(init.headers.Authorization).toBe(`Bearer ${SERVICE_KEY}`);
    expect(init.headers.Range).toBeUndefined();
  });

  it('a Range request is forwarded to storage and its 206, Content-Range and Content-Length come back', async () => {
    const answer = await getFile(VERSION, { range: 'bytes=0-9' });
    expect(fetchMock.mock.calls[0][1].headers.Range).toBe('bytes=0-9');
    expect(answer.status).toBe(206);
    expect(answer.body.equals(PDF.subarray(0, 10))).toBe(true);
    expect(answer.headers).toMatchObject({
      'content-range': `bytes 0-9/${PDF.length}`,
      'content-length': '10',
      'accept-ranges': 'bytes',
      'content-type': 'application/pdf',
    });
    expectNothingOfStorage(answer);
  });

  it('a range beyond the file is 416 with the file\'s length only', async () => {
    const answer = await getFile(VERSION, { range: 'bytes=99999-' });
    expect(answer.status).toBe(416);
    expect(answer.headers['content-range']).toBe(`bytes */${PDF.length}`);
    expect(answer.body.length).toBe(0);
  });

  it('several ranges, or a malformed one, are not forwarded: the whole file comes', async () => {
    for (const range of ['bytes=0-1,4-5', 'lines=1-2', 'bytes=a-b']) {
      fetchMock.mockClear();
      const answer = await getFile(VERSION, { range });
      expect(fetchMock.mock.calls[0][1].headers.Range).toBeUndefined();
      expect(answer.status).toBe(200);
    }
  });

  it('«Descargar»: attachment with a fixed safe name', async () => {
    const answer = await getFile(VERSION, { query: { descargar: '1' } });
    expect(answer.headers['content-disposition']).toBe('attachment; filename="informe.pdf"');
  });

  it('asks the person\'s own session first, on every request and every range, before any storage call', async () => {
    await getFile(VERSION);
    await getFile(VERSION, { range: 'bytes=0-4' });
    await getFile(VERSION, { range: 'bytes=5-9' });
    const relevant = log.filter((line) => /can_read_informe_version|informe_object|fetch:/.test(line));
    expect(relevant).toEqual([
      'session.rpc:diseno_can_read_informe_version',
      'service.rpc:diseno_informe_object',
      `fetch:${STORAGE_BASE}/storage/v1/object/diseno-informes/501/${UPLOAD}.pdf`,
      'session.rpc:diseno_can_read_informe_version',
      'service.rpc:diseno_informe_object',
      `fetch:${STORAGE_BASE}/storage/v1/object/diseno-informes/501/${UPLOAD}.pdf`,
      'session.rpc:diseno_can_read_informe_version',
      'service.rpc:diseno_informe_object',
      `fetch:${STORAGE_BASE}/storage/v1/object/diseno-informes/501/${UPLOAD}.pdf`,
    ]);
  });

  it('S27: Sofía reads, her assignment ends, and a minute later the same address and a range give the one 404', async () => {
    signIn('sofia');
    expect((await getFile(VERSION)).status).toBe(200);
    expect((await getFile(VERSION, { range: 'bytes=0-4' })).status).toBe(206);

    readable = (person, versionId) => person !== 'sofia' && versionId === VERSION && ['nora', 'marta'].includes(person);
    fetchMock.mockClear();
    const reference = await getFile(UNKNOWN);
    const whole = await getFile(VERSION);
    const part = await getFile(VERSION, { range: 'bytes=0-4' });
    expect(whole).toEqual(reference);
    expect(part).toEqual(reference);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createServiceRoleClient).toHaveBeenCalledTimes(2);
  });

  it('every refusal is byte-identical to an unknown id, and nothing of storage is touched', async () => {
    const reference = await getFile(UNKNOWN);
    expect(reference.status).toBe(404);
    expect(JSON.parse(reference.body.toString('utf8'))).toEqual({ error: 'No encontrado' });
    expectNothingOfStorage(reference);

    const cases: Array<[string, () => Promise<Answer>]> = [
      ['malformed id', () => getFile('no-es-un-uuid')],
      ['path in the id', () => getFile('../../501/x.pdf')],
      ['signed out', async () => { signIn(null); return getFile(VERSION); }],
      ['S11a: Diego, another community', async () => { signIn('diego'); return getFile(VERSION); }],
      ['S11a: Hugo, school B', async () => { signIn('hugo'); return getFile(VERSION); }],
      ['S11a: Mario, consultor of B', async () => { signIn('mario'); return getFile(VERSION, { range: 'bytes=0-3' }); }],
      ['an earlier version for Marta', async () => { signIn('marta'); return getFile(EARLIER); }],
      ['withdrawn (the rule answers false)', async () => { signIn('marta'); readable = () => false; return getFile(VERSION); }],
      ['school off (the rule answers false)', async () => { signIn('nora'); readable = () => false; return getFile(VERSION, { query: { descargar: '1' } }); }],
      ['the rule fails', async () => {
        signIn('marta');
        mocks.createApiSupabaseClient.mockImplementationOnce(async () => fakeClient('session', () => ({ data: null, error: { code: '57014' } }), log));
        return getFile(VERSION);
      }],
      ['school switched off between the two reads (object NULL)', async () => {
        signIn('marta');
        objectOf = () => null;
        return getFile(VERSION);
      }],
      ['another method', async () => { signIn('marta'); return getFile(VERSION, { method: 'POST' }); }],
    ];
    for (const [label, run] of cases) {
      fetchMock.mockClear();
      const answer = await run();
      expect({ label, ...answer }).toEqual({ label, ...reference });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it('S28: a role lost between two requests: the next one is the one 404', async () => {
    expect((await getFile(VERSION)).status).toBe(200);
    readable = () => false;
    expect((await getFile(VERSION)).status).toBe(404);
  });

  it('an admin reads an earlier version', async () => {
    signIn('nora');
    expect((await getFile(EARLIER)).status).toBe(200);
  });

  it('a storage failure is a 500 without detail', async () => {
    fetchMock.mockImplementation(async () => new Response('{"error":"Object not found","host":"almacen-inventado.supabase.co"}', { status: 400 }));
    const answer = await getFile(VERSION);
    expect(answer.status).toBe(500);
    expectNothingOfStorage(answer);
    expect(answer.headers['content-type']).not.toBe('application/pdf');
  });
});

describe('GET /api/diseno/informes/[id]/texto', () => {
  it('Nora (admin) gets the text, with the reading headers', async () => {
    signIn('nora');
    const answer = await getText(VERSION);
    expect(answer.status).toBe(200);
    expect(answer.body.toString('utf8')).toBe('Texto inventado');
    expect(answer.headers).toMatchObject({
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'private, no-store, max-age=0',
      'x-content-type-options': 'nosniff',
    });
  });

  it('a non-admin (Sofía, Marta) gets the same 404 as an unknown id', async () => {
    signIn('nora');
    const reference = await getText(UNKNOWN);
    expect(reference.status).toBe(404);
    for (const person of ['sofia', 'marta', null] as Array<PersonKey | null>) {
      signIn(person);
      expect(await getText(VERSION)).toEqual(reference);
    }
    signIn('nora');
    expect(await getText('x')).toEqual(reference);
    expect(await getText(VERSION, 'POST')).toEqual(reference);
  });
});

describe('POST /api/diseno/informes/[id]/retirar', () => {
  async function withdraw(id: string, body: unknown, method = 'POST') {
    const { req, res } = createMocks({ method: method as any, query: { id }, body: body as any });
    await withdrawHandler(req as any, res as any);
    return { status: res._getStatusCode(), body: res._getJSONData() };
  }
  const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

  it('Nora withdraws with a reason through her own session; the notices are dispatched after', async () => {
    signIn('nora');
    const answer = await withdraw(INFORME, { reason: 'Se cargó por error (inventado)' });
    expect(answer).toEqual({
      status: 200,
      body: { informeId: INFORME, versionId: VERSION, versionNo: 2, withdrawnAt: '2026-12-11T16:00:00+00:00' },
    });
    expect(log).toContain('session.rpc:diseno_informe_withdraw');
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch.mock.calls[0][1]).toMatchObject({ limit: 25, budgetMs: 20000 });
  });

  it('a failed dispatch never fails the withdrawal', async () => {
    signIn('nora');
    mocks.dispatch.mockRejectedValue(new Error('caído'));
    expect((await withdraw(INFORME, { reason: 'Motivo inventado' })).status).toBe(200);
  });

  it('a missing reason is 400 bad_reason', async () => {
    signIn('nora');
    expect(await withdraw(INFORME, {})).toEqual({ status: 400, body: { error: expect.any(String), code: 'bad_reason' } });
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('a reason holding a NUL character (U+0000) is answered as a reason that is not a text; nothing is withdrawn', async () => {
    signIn('nora');
    const answer = await withdraw(INFORME, { reason: 'Motivo\u0000inventado' });
    expect(answer).toEqual(await withdraw(INFORME, { reason: 7 }));
    expect(answer).toEqual({ status: 400, body: { error: expect.any(String), code: 'bad_reason' } });
    expect(mocks.dispatch).not.toHaveBeenCalled();
    signIn('sofia');
    expect(await withdraw(INFORME, { reason: 'Motivo\u0000inventado' })).toEqual(NOT_FOUND);
  });

  it.each(['sofia', 'marta', null] as Array<PersonKey | null>)('%s gets 404', async (person) => {
    signIn(person);
    expect(await withdraw(INFORME, { reason: 'Motivo inventado' })).toEqual(NOT_FOUND);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('an unknown or malformed id and another method are 404', async () => {
    signIn('nora');
    expect(await withdraw(UNKNOWN, { reason: 'x' })).toEqual(NOT_FOUND);
    expect(await withdraw('x', { reason: 'x' })).toEqual(NOT_FOUND);
    expect(await withdraw(INFORME, { reason: 'x' }, 'GET')).toEqual(NOT_FOUND);
  });
});
