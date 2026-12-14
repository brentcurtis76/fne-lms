// @vitest-environment node
/**
 * Diseño 2027, release 2: an informe enters in pieces and is loaded (S3, S3b on the server side).
 * POST /api/diseno/informes/subida, PUT …/subida/[subidaId]/[n], POST …/subida/[subidaId]/terminar,
 * POST /api/diseno/informes, GET /api/diseno/informes/propuesta. Fakes only: invented people, an in-memory bucket.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { createMocks, createResponse } from 'node-mocks-http';
import {
  canLoad,
  fakeClient,
  fakeStorage,
  PEOPLE,
  rawRequest,
  SCHOOL_A,
  SCHOOL_B,
  tinyDocx,
  tinyPdf,
  type PersonKey,
} from './informesFakes';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  dispatch: vi.fn(),
  pdfParse: vi.fn(),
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
vi.mock('pdf-parse', () => ({ default: mocks.pdfParse }));

import beginHandler from '../../../pages/api/diseno/informes/subida/index';
import pieceHandler, { config as pieceConfig } from '../../../pages/api/diseno/informes/subida/[subidaId]/[n]';
import finishHandler from '../../../pages/api/diseno/informes/subida/[subidaId]/terminar';
import loadHandler, { config as loadConfig } from '../../../pages/api/diseno/informes/index';
import proposalHandler from '../../../pages/api/diseno/informes/propuesta';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const COURSE_KEY = '0c000000-0000-4000-8000-0000000005a0';
const REGISTRO = '0d000000-0000-4000-8000-000000000001';
const VERSION = '0e000000-0000-4000-8000-000000000001';
const INFORME = '0f000000-0000-4000-8000-000000000001';

let log: string[];
let store: ReturnType<typeof fakeStorage>;
let who: PersonKey | null;
let sessionRpc: (name: string, args: Record<string, unknown>) => { data: unknown; error: unknown };
let serviceRpc: (name: string, args: Record<string, unknown>) => { data: unknown; error: unknown };
let session: ReturnType<typeof fakeClient>;
let service: ReturnType<typeof fakeClient>;

function defaultSessionRpc(name: string, args: Record<string, unknown>) {
  if (name === 'diseno_can_load_informe') return { data: who ? canLoad(who, args.p_school_id as number) : false, error: null };
  return { data: null, error: { code: 'PGRST202' } };
}

function signIn(person: PersonKey | null) {
  who = person;
  mocks.requireVerifiedCaller.mockResolvedValue(
    person ? { user: { id: PEOPLE[person] }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  log = [];
  store = fakeStorage(log);
  sessionRpc = defaultSessionRpc;
  serviceRpc = (name) => (name === 'diseno_informe_upload_register' ? { data: null, error: null } : { data: null, error: { code: 'PGRST202' } });
  session = fakeClient('session', (name, args) => sessionRpc(name, args), log);
  service = fakeClient('service', (name, args) => serviceRpc(name, args), log, store);
  mocks.createApiSupabaseClient.mockImplementation(async () => session);
  mocks.createServiceRoleClient.mockImplementation(() => service);
  mocks.dispatch.mockResolvedValue({ claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 });
  mocks.pdfParse.mockResolvedValue({ text: 'Texto inventado del informe', numpages: 3 });
  signIn('nora');
});

async function begin(body: unknown, method = 'POST') {
  const { req, res } = createMocks({ method: method as any, body: body as any });
  await beginHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

async function piece(uploadId: string, n: string, bytes: Buffer | undefined, schoolId = String(SCHOOL_A), headers: Record<string, string> = {}, method = 'PUT') {
  const req = rawRequest({ method, query: { subidaId: uploadId, n, schoolId }, headers, body: bytes });
  const res = createResponse();
  await pieceHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

async function finish(uploadId: string, schoolId = String(SCHOOL_A), method = 'POST') {
  const { req, res } = createMocks({ method: method as any, query: { subidaId: uploadId, schoolId } });
  await finishHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

/** Begins as the signed-in person and returns the upload id. */
async function begun(size: number, schoolId = SCHOOL_A): Promise<string> {
  const answer = await begin({ schoolId, size });
  expect(answer.status).toBe(200);
  return answer.body.uploadId;
}

function split(bytes: Buffer, parts: number): Buffer[] {
  const size = Math.ceil(bytes.length / parts);
  const out: Buffer[] = [];
  for (let i = 0; i < parts; i += 1) out.push(bytes.subarray(i * size, Math.min(bytes.length, (i + 1) * size)));
  return out;
}

/** Everything a browser could see: never a storage name, address or key. */
function expectNoStorageDetail(answer: { body: unknown }) {
  const text = JSON.stringify(answer.body);
  expect(text).not.toMatch(/partes\//);
  expect(text).not.toMatch(/\.pdf/);
  expect(text).not.toMatch(/supabase|storage|bucket|diseno-informes/i);
}

describe('POST /api/diseno/informes/subida (begin)', () => {
  it('Nora begins: the server makes the upload id; only the start record is stored, in her own folder', async () => {
    const answer = await begin({ schoolId: SCHOOL_A, size: 30, uploadId: '0b000000-0000-4000-8000-0000000000ff' });
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ uploadId: expect.any(String), pieceMaxBytes: 4194304, maxPieces: 6, maxBytes: 20971520 });
    expect(answer.body.uploadId).not.toBe('0b000000-0000-4000-8000-0000000000ff');
    expect([...store.objects.keys()]).toEqual([`partes/${PEOPLE.nora}/${SCHOOL_A}/${answer.body.uploadId}/inicio`]);
    expect(store.buckets.every((bucket) => bucket === 'diseno-informes')).toBe(true);
    expect(session.rpc).toHaveBeenCalledWith('diseno_can_load_informe', { p_school_id: SCHOOL_A });
    expectNoStorageDetail(answer);
  });

  it.each([0, -1, 20971521, 1.5, '30', null])('refuses the size %s', async (size) => {
    const answer = await begin({ schoolId: SCHOOL_A, size });
    expect(answer).toEqual({ status: 400, body: { error: expect.any(String), code: 'bad_size' } });
    expect(store.objects.size).toBe(0);
  });

  it('accepts exactly 20 MB', async () => {
    expect((await begin({ schoolId: SCHOOL_A, size: 20971520 })).status).toBe(200);
  });

  it.each([
    ['signed out', null, SCHOOL_A],
    ['Marta (docente, not a loader)', 'marta', SCHOOL_A],
    ['Mario (consultor of school B only)', 'mario', SCHOOL_A],
    ['Nora for school B, which is off', 'nora', SCHOOL_B],
  ] as Array<[string, PersonKey | null, number]>)('%s gets the one 404 and nothing is stored', async (_label, person, schoolId) => {
    signIn(person);
    expect(await begin({ schoolId, size: 30 })).toEqual(NOT_FOUND);
    expect(store.objects.size).toBe(0);
  });

  it('a malformed school id and another method are 404', async () => {
    expect(await begin({ schoolId: '2147483648', size: 30 })).toEqual(NOT_FOUND);
    expect(await begin({ schoolId: 'uno', size: 30 })).toEqual(NOT_FOUND);
    expect(await begin({ schoolId: SCHOOL_A, size: 30 }, 'GET')).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('PUT /api/diseno/informes/subida/[subidaId]/[n] (one piece)', () => {
  it('turns the body parser off', () => {
    expect(pieceConfig.api.bodyParser).toBe(false);
  });

  it('stores the piece in the person\'s own folder, under its number', async () => {
    const id = await begun(30);
    const answer = await piece(id, '0', Buffer.from('%PDF-'));
    expect(answer).toEqual({ status: 200, body: { piece: 0, bytes: 5 } });
    expect(store.objects.get(`partes/${PEOPLE.nora}/${SCHOOL_A}/${id}/0`)?.bytes.toString()).toBe('%PDF-');
    expectNoStorageDetail(answer);
  });

  it.each(['6', '-1', '1.0', 'a', '10'])('refuses the piece number %s', async (n) => {
    const id = await begun(30);
    expect(await piece(id, n, Buffer.from('x'))).toEqual({ status: 400, body: { error: expect.any(String), code: 'bad_piece' } });
  });

  it('refuses a piece above 4 MB while reading it, and stores nothing', async () => {
    const id = await begun(20971520);
    const answer = await piece(id, '0', Buffer.alloc(4194305, 0x41));
    expect(answer).toEqual({ status: 413, body: { error: expect.any(String), code: 'piece_too_large' } });
    expect(store.objects.has(`partes/${PEOPLE.nora}/${SCHOOL_A}/${id}/0`)).toBe(false);
  });

  it('refuses a declared length above 4 MB before reading', async () => {
    const id = await begun(20971520);
    const answer = await piece(id, '0', Buffer.from('x'), String(SCHOOL_A), { 'content-length': '4194305' });
    expect(answer.status).toBe(413);
  });

  it('accepts exactly 4 MB', async () => {
    const id = await begun(20971520);
    expect((await piece(id, '0', Buffer.alloc(4194304, 0x41))).status).toBe(200);
  });

  it('refuses an empty piece', async () => {
    const id = await begun(30);
    expect((await piece(id, '0', Buffer.alloc(0))).body.code).toBe('empty_piece');
  });

  it('an upload id of another person is not found: Sofía cannot add a piece to Nora\'s upload', async () => {
    const id = await begun(30);
    signIn('sofia');
    expect(await piece(id, '0', Buffer.from('%PDF-'))).toEqual(NOT_FOUND);
    expect([...store.objects.keys()].some((name) => name.includes(PEOPLE.sofia))).toBe(false);
  });

  it('an upload id never begun, or begun for another school, is not found', async () => {
    expect(await piece('0b000000-0000-4000-8000-000000000123', '0', Buffer.from('x'))).toEqual(NOT_FOUND);
    const id = await begun(30);
    sessionRpc = (name) => (name === 'diseno_can_load_informe' ? { data: true, error: null } : { data: null, error: null });
    expect(await piece(id, '0', Buffer.from('x'), '777')).toEqual(NOT_FOUND);
  });

  it('checks the person again on every piece: once the school is off, or the role is lost, 404', async () => {
    const id = await begun(30);
    expect((await piece(id, '0', Buffer.from('%PDF-'))).status).toBe(200);
    sessionRpc = (name) => (name === 'diseno_can_load_informe' ? { data: false, error: null } : { data: null, error: null });
    expect(await piece(id, '1', Buffer.from('1.4\n'))).toEqual(NOT_FOUND);
    expect(store.objects.has(`partes/${PEOPLE.nora}/${SCHOOL_A}/${id}/1`)).toBe(false);
  });

  it.each([
    ['signed out', null],
    ['Marta', 'marta'],
    ['Mario', 'mario'],
  ] as Array<[string, PersonKey | null]>)('%s gets 404', async (_label, person) => {
    const id = await begun(30);
    signIn(person);
    expect(await piece(id, '0', Buffer.from('x'))).toEqual(NOT_FOUND);
  });

  it('a malformed upload id, a malformed school id and another method are 404', async () => {
    const id = await begun(30);
    expect(await piece('no-es-un-uuid', '0', Buffer.from('x'))).toEqual(NOT_FOUND);
    expect(await piece('../../1/x', '0', Buffer.from('x'))).toEqual(NOT_FOUND);
    expect(await piece(id, '0', Buffer.from('x'), '0')).toEqual(NOT_FOUND);
    expect(await piece(id, '0', Buffer.from('x'), String(SCHOOL_A), {}, 'POST')).toEqual(NOT_FOUND);
  });
});

describe('POST /api/diseno/informes/subida/[subidaId]/terminar (finish)', () => {
  async function sendAll(bytes: Buffer, parts: number, size = bytes.length) {
    const id = await begun(size);
    const pieces = split(bytes, parts);
    for (let n = 0; n < pieces.length; n += 1) expect((await piece(id, String(n), pieces[n])).status).toBe(200);
    return id;
  }

  it('the happy upload in three pieces: joined in order, checked, stored under its name, registered, pieces removed', async () => {
    const pdf = tinyPdf('2 0 obj<<>>endobj\n');
    const id = await sendAll(pdf, 3);
    const answer = await finish(id);
    expect(answer).toEqual({ status: 200, body: { uploadId: id } });
    expectNoStorageDetail(answer);

    const whole = store.objects.get(`${SCHOOL_A}/${id}.pdf`);
    expect(whole?.bytes.equals(pdf)).toBe(true);
    expect(whole?.contentType).toBe('application/pdf');
    expect([...store.objects.keys()]).toEqual([`${SCHOOL_A}/${id}.pdf`]);

    const register = service.rpc.mock.calls.find(([name]) => name === 'diseno_informe_upload_register');
    expect(register?.[1]).toEqual({
      p_upload_id: id,
      p_school_id: SCHOOL_A,
      p_uploader: PEOPLE.nora,
      p_object_name: `${SCHOOL_A}/${id}.pdf`,
      p_size: pdf.length,
      p_sha256: createHash('sha256').update(pdf).digest('hex'),
      p_pages: 3,
      p_text: 'Texto inventado del informe',
    });
    // Stored before registered; the pieces removed after.
    const stored = log.indexOf(`storage.upload:${SCHOOL_A}/${id}.pdf`);
    const registered = log.indexOf('service.rpc:diseno_informe_upload_register');
    expect(stored).toBeGreaterThan(-1);
    expect(registered).toBeGreaterThan(stored);
  });

  it('a PDF whose text cannot be taken is accepted with empty text', async () => {
    mocks.pdfParse.mockRejectedValue(new Error('sin texto'));
    const id = await sendAll(tinyPdf(), 1);
    expect((await finish(id)).status).toBe(200);
    const register = service.rpc.mock.calls.find(([name]) => name === 'diseno_informe_upload_register');
    expect(register?.[1]).toMatchObject({ p_pages: null, p_text: '' });
  });

  it('S3: a Word file is refused by its bytes, and its pieces are removed', async () => {
    const id = await sendAll(tinyDocx(), 2);
    const answer = await finish(id);
    expect(answer).toEqual({ status: 415, body: { error: expect.any(String), code: 'not_pdf' } });
    expect(store.objects.size).toBe(0);
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_upload_register', expect.anything());
  });

  it('S3: a file that only carries a PDF\'s name is refused', async () => {
    const id = await sendAll(Buffer.from('informe.pdf: hola, esto es texto inventado', 'utf8'), 1);
    expect((await finish(id)).body.code).toBe('not_pdf');
    expect(store.objects.size).toBe(0);
  });

  it('refuses a total that is not the size announced (fewer and more bytes)', async () => {
    const pdf = tinyPdf();
    const short = await sendAll(pdf, 2, pdf.length + 1);
    expect((await finish(short)).body.code).toBe('size_mismatch');
    const long = await sendAll(pdf, 2, pdf.length - 1);
    expect((await finish(long)).body.code).toBe('size_mismatch');
    expect(store.objects.size).toBe(0);
  });

  it('refuses a missing piece in the middle', async () => {
    const pdf = tinyPdf();
    const id = await begun(pdf.length);
    const [a, , c] = split(pdf, 3);
    await piece(id, '0', a);
    await piece(id, '2', c);
    expect((await finish(id)).body.code).toBe('incomplete_upload');
    expect(store.objects.size).toBe(0);
  });

  it('refuses a whole above 20 MB even if the pieces passed one by one', async () => {
    const id = await begun(20971520);
    for (let n = 0; n <= 5; n += 1) {
      store.objects.set(`partes/${PEOPLE.nora}/${SCHOOL_A}/${id}/${n}`, {
        bytes: Buffer.alloc(4194304, 0x25),
        contentType: 'application/pdf',
        createdAt: '2026-12-11T15:00:00.000Z',
      });
    }
    const answer = await finish(id);
    expect(answer.status).toBe(400);
    expect(['too_large', 'size_mismatch']).toContain(answer.body.code);
    expect(store.objects.size).toBe(0);
  });

  it('reads only the caller\'s own pieces: Sofía cannot finish Nora\'s upload', async () => {
    const id = await sendAll(tinyPdf(), 1);
    signIn('sofia');
    const before = log.length;
    expect(await finish(id)).toEqual(NOT_FOUND);
    expect(log.slice(before).filter((line) => line.startsWith('storage.') && line.includes(PEOPLE.nora))).toEqual([]);
    expect(store.objects.has(`partes/${PEOPLE.nora}/${SCHOOL_A}/${id}/0`)).toBe(true);
  });

  it.each([
    ['signed out', null],
    ['Marta', 'marta'],
    ['Mario', 'mario'],
  ] as Array<[string, PersonKey | null]>)('%s gets 404 and nothing is read', async (_label, person) => {
    const id = await sendAll(tinyPdf(), 1);
    signIn(person);
    const before = log.length;
    expect(await finish(id)).toEqual(NOT_FOUND);
    expect(log.slice(before).filter((line) => line.startsWith('storage.'))).toEqual([]);
  });

  it('a school switched off before the finish: 404, nothing stored', async () => {
    const id = await sendAll(tinyPdf(), 1);
    sessionRpc = () => ({ data: false, error: null });
    expect(await finish(id)).toEqual(NOT_FOUND);
    expect(store.objects.has(`${SCHOOL_A}/${id}.pdf`)).toBe(false);
  });

  it('a refused registration leaves nothing: neither the whole file nor the pieces', async () => {
    const id = await sendAll(tinyPdf(), 2);
    serviceRpc = () => ({ data: null, error: { code: 'P0002', message: 'not_found' } });
    expect(await finish(id)).toEqual(NOT_FOUND);
    expect(store.objects.size).toBe(0);
  });

  it('an unanswered registration keeps the whole file (a row may have been written) and removes the pieces', async () => {
    const id = await sendAll(tinyPdf(), 2);
    serviceRpc = () => {
      throw new Error('sin respuesta');
    };
    const answer = await finish(id);
    expect(answer.status).toBe(500);
    expect(answer.body).toEqual({ error: expect.any(String) });
    expect([...store.objects.keys()]).toEqual([`${SCHOOL_A}/${id}.pdf`]);
  });

  it('never writes over an existing whole file', async () => {
    const id = await sendAll(tinyPdf(), 1);
    store.objects.set(`${SCHOOL_A}/${id}.pdf`, { bytes: Buffer.from('previo'), contentType: 'application/pdf', createdAt: 'x' });
    expect((await finish(id)).status).toBe(500);
    expect(store.objects.get(`${SCHOOL_A}/${id}.pdf`)?.bytes.toString()).toBe('previo');
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_upload_register', expect.anything());
  });

  it('a second finish after success is not found', async () => {
    const id = await sendAll(tinyPdf(), 1);
    expect((await finish(id)).status).toBe(200);
    expect(await finish(id)).toEqual(NOT_FOUND);
  });
});

describe('an upload in pieces lives two hours from its start record', () => {
  const T0 = Date.parse('2026-12-11T15:00:00.000Z');
  const LIFE = 2 * 60 * 60 * 1000;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const folderOf = (id: string) => `partes/${PEOPLE.nora}/${SCHOOL_A}/${id}`;

  it('the start record carries the moment it began', async () => {
    const id = await begun(30);
    const record = JSON.parse(store.objects.get(`${folderOf(id)}/inicio`)!.bytes.toString('utf8'));
    expect(record).toEqual({ size: 30, at: '2026-12-11T15:00:00.000Z' });
  });

  it('just inside its life: a piece and the finish answer as today', async () => {
    const pdf = tinyPdf();
    const id = await begun(pdf.length);
    vi.setSystemTime(T0 + LIFE - 1);
    expect(await piece(id, '0', pdf)).toEqual({ status: 200, body: { piece: 0, bytes: pdf.length } });
    expect(await finish(id)).toEqual({ status: 200, body: { uploadId: id } });
    expect(store.objects.has(`${SCHOOL_A}/${id}.pdf`)).toBe(true);
  });

  it('a piece after its life: the one 404, nothing stored', async () => {
    const pdf = tinyPdf();
    const id = await begun(pdf.length);
    vi.setSystemTime(T0 + LIFE);
    expect(await piece(id, '0', pdf)).toEqual(NOT_FOUND);
    expect(store.objects.has(`${folderOf(id)}/0`)).toBe(false);
    expect(log.filter((line) => line.startsWith('storage.upload:') && line.endsWith('/0'))).toEqual([]);
  });

  it('the finish after its life: the one 404, nothing joined, stored or registered', async () => {
    const pdf = tinyPdf();
    const id = await begun(pdf.length);
    expect((await piece(id, '0', pdf)).status).toBe(200);
    vi.setSystemTime(T0 + LIFE + 60_000);
    const before = log.length;
    expect(await finish(id)).toEqual(NOT_FOUND);
    const after = log.slice(before);
    expect(after.filter((line) => line.startsWith('storage.download:') && !line.endsWith('/inicio'))).toEqual([]);
    expect(after.filter((line) => line.startsWith('storage.upload:'))).toEqual([]);
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_upload_register', expect.anything());
    expect(store.objects.has(`${SCHOOL_A}/${id}.pdf`)).toBe(false);
    expect(mocks.pdfParse).not.toHaveBeenCalled();
  });

  it.each([
    ['no at', { size: 30 }],
    ['an at that is not a moment', { size: 30, at: 'ayer' }],
    ['an at in another form', { size: 30, at: '2026-12-11 15:00:00' }],
    ['an impossible date', { size: 30, at: '2026-02-30T15:00:00.000Z' }],
    ['an at as a number', { size: 30, at: T0 }],
    ['an at later than the clock', { size: 30, at: '2026-12-11T15:02:00.000Z' }],
  ])('a start record with %s is an unknown upload, for a piece and the finish', async (_label, record) => {
    const id = '0b000000-0000-4000-8000-0000000004a1';
    store.objects.set(`${folderOf(id)}/inicio`, {
      bytes: Buffer.from(JSON.stringify(record), 'utf8'),
      contentType: 'application/pdf',
      createdAt: '2026-12-11T15:00:00.000Z',
    });
    expect(await piece(id, '0', Buffer.from('%PDF-'))).toEqual(NOT_FOUND);
    expect(store.objects.has(`${folderOf(id)}/0`)).toBe(false);
    expect(await finish(id)).toEqual(NOT_FOUND);
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_upload_register', expect.anything());
  });

  it('an at up to one minute ahead of this server\'s clock (another instance) is still accepted', async () => {
    const id = '0b000000-0000-4000-8000-0000000004a2';
    store.objects.set(`${folderOf(id)}/inicio`, {
      bytes: Buffer.from(JSON.stringify({ size: 5, at: '2026-12-11T15:01:00.000Z' }), 'utf8'),
      contentType: 'application/pdf',
      createdAt: '2026-12-11T15:00:00.000Z',
    });
    expect((await piece(id, '0', Buffer.from('%PDF-'))).status).toBe(200);
  });
});

describe('POST /api/diseno/informes (load)', () => {
  const UPLOAD = '0b000000-0000-4000-8000-000000000001';

  function body(overrides: Record<string, unknown> = {}) {
    return {
      schoolId: SCHOOL_A,
      uploadId: UPLOAD,
      subjectKind: 'course',
      legacyCourseKey: COURSE_KEY,
      year: 2026,
      title: 'Informe inventado del 5° A',
      coversWholeCourse: false,
      vias: ['bienestar'],
      authors: [{ name: 'Nora Vidal' }, { personId: PEOPLE.marta }],
      writtenOn: '2026-11-30',
      sourceInstanceIds: [REGISTRO],
      persons: [{ personId: PEOPLE.diego, include: true, reason: 'Acompañó el curso (inventado)' }],
      ...overrides,
    };
  }

  async function load(payload: unknown, method = 'POST') {
    const { req, res } = createMocks({ method: method as any, body: payload as any });
    await loadHandler(req as any, res as any);
    return { status: res._getStatusCode(), body: res._getJSONData() };
  }

  const LOADED = { informe_id: INFORME, version_id: VERSION, version_no: 1, subject_label: '5° A', year: 2026 };

  /** The person's own session reads one version row (under the row rules) and gets this answer. */
  function versionRow(answer: { data: unknown; error: unknown } | 'throws') {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => {
        if (answer === 'throws') throw new Error('sin respuesta');
        return answer;
      }),
    };
    session.from.mockImplementation(((table: string) => {
      log.push(`session.from:${table}`);
      return query;
    }) as any);
    return query;
  }

  it('declares a 60-second limit', () => {
    expect(loadConfig).toEqual({ maxDuration: 60 });
  });

  it('loads with the PERSON\'S session and the exact arguments, then dispatches the notices once', async () => {
    sessionRpc = (name, args) => (name === 'diseno_informe_load' ? { data: LOADED, error: null } : defaultSessionRpc(name, args));
    const answer = await load(body());
    expect(answer).toEqual({
      status: 200,
      body: { informeId: INFORME, versionId: VERSION, versionNo: 1, subjectLabel: '5° A', year: 2026 },
    });
    expect(session.rpc).toHaveBeenCalledWith('diseno_can_load_informe', { p_school_id: SCHOOL_A });
    expect(session.rpc).toHaveBeenCalledWith('diseno_informe_load', {
      p_upload_id: UPLOAD,
      p_subject_kind: 'course',
      p_legacy_course_key: COURSE_KEY,
      p_course_year_id: null,
      p_area: null,
      p_year: 2026,
      p_title: 'Informe inventado del 5° A',
      p_covers_whole: false,
      p_vias: ['bienestar'],
      p_authors: [{ name: 'Nora Vidal', person_id: null }, { name: null, person_id: PEOPLE.marta }],
      p_written_on: '2026-11-30',
      p_source_instance_ids: [REGISTRO],
      p_persons: [{ person_id: PEOPLE.diego, include: true, reason: 'Acompañó el curso (inventado)' }],
    });
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_load', expect.anything());
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch.mock.calls[0][1]).toMatchObject({ limit: 25, budgetMs: 20000 });
  });

  it('a vía: the area, no course key', async () => {
    sessionRpc = (name, args) => (name === 'diseno_informe_load' ? { data: LOADED, error: null } : defaultSessionRpc(name, args));
    await load(body({ subjectKind: 'via', legacyCourseKey: undefined, area: 'liderazgo', vias: undefined, coversWholeCourse: undefined }));
    expect(session.rpc).toHaveBeenCalledWith('diseno_informe_load', expect.objectContaining({
      p_subject_kind: 'via', p_legacy_course_key: null, p_area: 'liderazgo', p_vias: null, p_covers_whole: false,
    }));
  });

  it('a failed dispatch never fails the loading', async () => {
    sessionRpc = (name, args) => (name === 'diseno_informe_load' ? { data: LOADED, error: null } : defaultSessionRpc(name, args));
    mocks.dispatch.mockRejectedValue(new Error('caído'));
    expect((await load(body())).status).toBe(200);
  });

  it.each([
    ['signed out', null],
    ['Marta', 'marta'],
    ['Mario', 'mario'],
  ] as Array<[string, PersonKey | null]>)('%s gets 404 and the loading is never called', async (_label, person) => {
    signIn(person);
    expect(await load(body())).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_informe_load', expect.anything());
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('school B (off) and malformed ids are 404', async () => {
    expect(await load(body({ schoolId: SCHOOL_B }))).toEqual(NOT_FOUND);
    expect(await load(body({ uploadId: 'otro' }))).toEqual(NOT_FOUND);
    expect(await load(body({ schoolId: 0 }))).toEqual(NOT_FOUND);
    expect(await load(body(), 'PUT')).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_informe_load', expect.anything());
  });

  it.each([
    [{ code: 'P0002', message: 'not_found' }, 404, undefined],
    [{ code: '22023', message: 'reason_required' }, 400, 'reason_required'],
    [{ code: '22023', message: 'bad_authors' }, 400, 'bad_authors'],
    [{ code: '22023', message: 'bad_sources' }, 400, 'bad_sources'],
    [{ code: '22023', message: 'cannot_remove_current' }, 400, 'cannot_remove_current'],
    [{ code: '55000', message: 'upload_used' }, 409, 'upload_used'],
    [{ code: '55000', message: 'upload_expired' }, 409, 'upload_expired'],
    [{ code: '22023', message: 'algo_desconocido' }, 400, undefined],
    [{ code: '42501', message: 'permission denied' }, 500, undefined],
  ])('a database refusal %j becomes %s', async (error, status, code) => {
    sessionRpc = (name, args) => (name === 'diseno_informe_load' ? { data: null, error } : defaultSessionRpc(name, args));
    const answer = await load(body());
    expect(answer.status).toBe(status);
    if (status === 404) expect(answer).toEqual(NOT_FOUND);
    if (code) expect(answer.body).toEqual({ error: expect.any(String), code });
    else if (status !== 404) expect(answer.body).toEqual({ error: expect.any(String) });
    expect(answer.body.error).not.toContain(error.message);
    expect(service.rpc).not.toHaveBeenCalledWith('diseno_informe_owned_by_upload', expect.anything());
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('a shape the database would refuse is refused before it, with the database\'s code', async () => {
    expect((await load(body({ authors: [] }))).body.code).toBe('bad_authors');
    expect((await load(body({ authors: [{ personId: 'x' }] }))).body.code).toBe('bad_authors');
    expect((await load(body({ sourceInstanceIds: ['x'] }))).body.code).toBe('bad_sources');
    expect((await load(body({ persons: [{ personId: 'x' }] }))).body.code).toBe('bad_persons');
    expect((await load(body({ writtenOn: '30/11/2026' }))).body.code).toBe('bad_written_on');
    expect((await load(body({ subjectKind: 'otro' }))).body.code).toBe('bad_subject');
    expect((await load(body({ area: 'liderazgo' }))).body.code).toBe('bad_subject');
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_informe_load', expect.anything());
  });

  it('a text holding a NUL character (U+0000) is refused as a value that is not a text, with the same answer', async () => {
    const cases: Array<[Record<string, unknown>, Record<string, unknown>, string]> = [
      [{ title: 'Informe\u0000inventado' }, { title: 7 }, 'bad_title'],
      [{ authors: [{ name: 'Nora\u0000Vidal' }] }, { authors: [{ name: 7 }] }, 'bad_authors'],
      [{ persons: [{ personId: PEOPLE.diego, reason: 'Acompañó\u0000' }] }, { persons: [{ personId: PEOPLE.diego, reason: 7 }] }, 'bad_reason'],
    ];
    for (const [nul, wrongKind, code] of cases) {
      const answer = await load(body(nul));
      expect(answer, code).toEqual(await load(body(wrongKind)));
      expect(answer.status, code).toBe(400);
      expect(Object.keys(answer.body).sort(), code).toEqual(['code', 'error']);
      expect(answer.body.code, code).toBe(code);
    }
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_informe_load', expect.anything());
  });

  it('an unanswered loading is reconciled: a version made from the upload that she may read is a success', async () => {
    sessionRpc = (name, args) => {
      if (name === 'diseno_informe_load') throw new Error('sin respuesta');
      if (name === 'diseno_can_read_informe_version') return { data: args.p_version_id === VERSION, error: null };
      return defaultSessionRpc(name, args);
    };
    serviceRpc = (name, args) => (name === 'diseno_informe_owned_by_upload' && args.p_upload_id === UPLOAD ? { data: VERSION, error: null } : { data: null, error: null });
    const read = versionRow({ data: { loaded_by: PEOPLE.nora }, error: null });
    const answer = await load(body());
    expect(answer).toEqual({ status: 200, body: { informeId: null, versionId: VERSION, versionNo: null, subjectLabel: null, year: null } });
    expect(session.from).toHaveBeenCalledWith('diseno_informe_version');
    expect(read.select).toHaveBeenCalledWith('loaded_by');
    expect(read.eq).toHaveBeenCalledWith('id', VERSION);
    expect(service.from).not.toHaveBeenCalled();
    // The readability check stays, before the loader is read.
    expect(log.indexOf('session.rpc:diseno_can_read_informe_version')).toBeGreaterThan(-1);
    expect(log.indexOf('session.from:diseno_informe_version')).toBeGreaterThan(log.indexOf('session.rpc:diseno_can_read_informe_version'));
  });

  describe('an unanswered loading naming an upload whose version another person loaded', () => {
    function reconcileTo(answer: { data: unknown; error: unknown } | 'throws') {
      sessionRpc = (name, args) => {
        if (name === 'diseno_informe_load') throw new Error('sin respuesta');
        if (name === 'diseno_can_read_informe_version') return { data: true, error: null };
        return defaultSessionRpc(name, args);
      };
      serviceRpc = (name) => (name === 'diseno_informe_owned_by_upload' ? { data: VERSION, error: null } : { data: null, error: null });
      return versionRow(answer);
    }

    it.each([
      ['Sofía loaded it (Nora may read it)', { data: { loaded_by: PEOPLE.sofia }, error: null }],
      ['its loader was removed (no loader)', { data: { loaded_by: null }, error: null }],
      ['the row is not visible to her', { data: null, error: null }],
      ['the row cannot be read', { data: null, error: { code: '42501', message: 'permission denied' } }],
      ['a malformed loader', { data: { loaded_by: 'otro' }, error: null }],
      ['the read throws', 'throws'],
    ] as Array<[string, { data: unknown; error: unknown } | 'throws']>)('%s: 503 load_uncertain, never success, no version id', async (_label, answer) => {
      reconcileTo(answer);
      const result = await load(body());
      expect(result).toEqual({ status: 503, body: { error: expect.any(String), code: 'load_uncertain' } });
      expect(JSON.stringify(result.body)).not.toContain(VERSION);
      expect(mocks.dispatch).not.toHaveBeenCalled();
    });

    it('her own: the same answer as today, a success', async () => {
      reconcileTo({ data: { loaded_by: PEOPLE.nora.toUpperCase() }, error: null });
      const result = await load(body());
      expect(result.status).toBe(200);
      expect(result.body.versionId).toBe(VERSION);
    });
  });

  it('a malformed field is answered before any upload is looked up, alike for every upload id', async () => {
    const answers = [];
    for (const uploadId of [UPLOAD, '0b000000-0000-4000-8000-0000000009ff']) {
      answers.push(await load(body({ uploadId, authors: [] })));
    }
    expect(answers[0]).toEqual({ status: 400, body: { error: expect.any(String), code: 'bad_authors' } });
    expect(answers[1]).toEqual(answers[0]);
    expect(service.rpc).not.toHaveBeenCalled();
    expect(session.from).not.toHaveBeenCalled();
    expect(log.filter((line) => line.startsWith('session.rpc:'))).toEqual([
      'session.rpc:diseno_can_load_informe',
      'session.rpc:diseno_can_load_informe',
    ]);
  });

  it('an unanswered loading with no version made is "try again" (503)', async () => {
    sessionRpc = (name, args) => {
      if (name === 'diseno_informe_load') throw new Error('sin respuesta');
      return defaultSessionRpc(name, args);
    };
    serviceRpc = () => ({ data: null, error: null });
    const answer = await load(body());
    expect(answer).toEqual({ status: 503, body: { error: expect.any(String), code: 'load_uncertain' } });
  });
});

describe('GET /api/diseno/informes/propuesta', () => {
  async function propose(query: Record<string, string>, method = 'GET') {
    const { req, res } = createMocks({ method: method as any, query });
    await proposalHandler(req as any, res as any);
    return { status: res._getStatusCode(), body: res._getJSONData() };
  }
  const COURSE_QUERY = { schoolId: String(SCHOOL_A), subjectKind: 'course', legacyCourseKey: COURSE_KEY, year: '2026' };

  it('Sofía reads both proposals through her own session; only the listed fields pass', async () => {
    signIn('sofia');
    sessionRpc = (name, args) => {
      if (name === 'diseno_informe_proposed_sources') {
        return { data: [{ instance_id: REGISTRO, area: 'bienestar', area_label: 'Bienestar', template_name: 'Pauta inventada', template_version: 2, assigned_at: '2026-04-01T12:00:00Z', completed_at: '2026-06-01T12:00:00Z', contenido: 'no debe pasar' }], error: null };
      }
      if (name === 'diseno_informe_proposed_persons') {
        return { data: [{ person_id: PEOPLE.marta, name: 'Marta Ríos', source: 'active_assignment', is_current: true, on_informe: false, removed: false, nivel: 3 }], error: null };
      }
      return defaultSessionRpc(name, args);
    };
    const answer = await propose(COURSE_QUERY);
    expect(answer).toEqual({
      status: 200,
      body: {
        sources: [{ instanceId: REGISTRO, area: 'bienestar', areaLabel: 'Bienestar', templateName: 'Pauta inventada', templateVersion: 2, assignedAt: '2026-04-01T12:00:00Z', completedAt: '2026-06-01T12:00:00Z' }],
        persons: [{ personId: PEOPLE.marta, name: 'Marta Ríos', source: 'active_assignment', isCurrent: true, onInforme: false, removed: false }],
      },
    });
    expect(session.rpc).toHaveBeenCalledWith('diseno_informe_proposed_sources', {
      p_school_id: SCHOOL_A, p_subject_kind: 'course', p_legacy_course_key: COURSE_KEY, p_area: null, p_year: 2026,
    });
  });

  it('NULL from the database (subject not loadable) is 404', async () => {
    sessionRpc = (name, args) => (name.startsWith('diseno_informe_proposed') ? { data: null, error: null } : defaultSessionRpc(name, args));
    expect(await propose(COURSE_QUERY)).toEqual(NOT_FOUND);
  });

  it.each([
    ['Marta', 'marta', COURSE_QUERY],
    ['signed out', null, COURSE_QUERY],
    ['a malformed key', 'nora', { ...COURSE_QUERY, legacyCourseKey: 'x' }],
    ['both a key and an area', 'nora', { ...COURSE_QUERY, area: 'liderazgo' }],
    ['school B', 'nora', { ...COURSE_QUERY, schoolId: String(SCHOOL_B) }],
  ] as Array<[string, PersonKey | null, Record<string, string>]>)('%s: 404', async (_label, person, query) => {
    signIn(person);
    expect(await propose(query)).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalledWith('diseno_informe_proposed_sources', expect.anything());
  });
});
