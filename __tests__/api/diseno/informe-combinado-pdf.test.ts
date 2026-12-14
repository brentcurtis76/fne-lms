// @vitest-environment node
/**
 * Diseño 2027, release 3: GET /api/diseno/informe-combinado/pdf?ambito=colegio|comunidad&schoolId=&communityId=&year=
 * (PRD 7.2 «Downloadable as PDF», S18). Every refusal equals the JSON routes' for the same person and query (status
 * and body, and no PDF header); `diseno_combined_can_ask` is asked first and nothing else is called for a person who
 * may not; the 200's headers; the document's drawn text holds an open row's counts, the sentence and no number of a
 * protected row, and nothing that names a person or a registro. The invented people of SCENARIOS.md, in the fake
 * world of the JSON routes' tests; jsPDF runs for real.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import {
  C_1,
  C_5Y6,
  C_B,
  C_NONE,
  P,
  SCHOOL_A,
  SCHOOL_B,
  called,
  newTablerosWorld,
  tablerosSession,
  type FakeSession,
  type SessionOptions,
  type TablerosWorld,
  type Who,
} from '../../lib/diseno/tableros/fakeTableros';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
}));

import pdfHandler from '../../../pages/api/diseno/informe-combinado/pdf';
import colegioHandler from '../../../pages/api/diseno/informe-combinado/colegio';
import comunidadHandler from '../../../pages/api/diseno/informe-combinado/comunidad';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const SENTENCE_START = 'Aún no hay suficientes registros';
const A = String(SCHOOL_A);
const B = String(SCHOOL_B);

let world: TablerosWorld;
let session: FakeSession | null;

function signIn(who: Who | null, options: SessionOptions = {}) {
  session = who ? tablerosSession(world, who, options) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: P[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

type Handler = (req: any, res: any) => Promise<unknown>;

interface Answer {
  status: number;
  headers: Record<string, unknown>;
  /** The JSON body, or null for a PDF. */
  body: any;
  bytes: Buffer;
  /** The names of the functions the session was asked. */
  asked: string[];
}

async function call(handler: Handler, method: string, query: Record<string, unknown>): Promise<Answer> {
  const { req, res } = createMocks({ method: method as any, query: query as any });
  await handler(req, res);
  const headers = res._getHeaders() as Record<string, unknown>;
  const isPdf = headers['content-type'] === 'application/pdf';
  return {
    status: res._getStatusCode(),
    headers,
    body: isPdf ? null : res._getJSONData(),
    bytes: isPdf ? res._getBuffer() : Buffer.alloc(0),
    asked: session ? called(session) : [],
  };
}

const pdf = (query: Record<string, unknown>, method = 'GET') => call(pdfHandler, method, query);

/** The JSON route of the same scope, asked with the same query (without `ambito`) by a fresh session. */
async function json(ambito: 'colegio' | 'comunidad', query: Record<string, unknown>, method = 'GET'): Promise<Answer> {
  return call(ambito === 'colegio' ? colegioHandler : comunidadHandler, method, query);
}

/** The same person asks the JSON route, then the PDF route; both answers, each with its own session's calls. */
async function both(who: Who | null, ambito: 'colegio' | 'comunidad', query: Record<string, unknown>, method = 'GET') {
  const options = { on: [...world.on] };
  world = newTablerosWorld(options);
  signIn(who);
  const fromJson = await json(ambito, query, method);
  world = newTablerosWorld(options);
  signIn(who);
  const fromPdf = await pdf({ ambito, ...query }, method);
  return { fromJson, fromPdf };
}

function expectNoPdfHeaders(answer: Answer) {
  expect(answer.headers['content-type']).not.toBe('application/pdf');
  expect(answer.headers['content-disposition']).toBeUndefined();
  expect(answer.headers['cache-control']).toBe('private, no-store');
}

/** Every string drawn on every page, in order (as the school hours report's test reads it). */
async function drawnStrings(bytes: Buffer): Promise<string[]> {
  const doc = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
  const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
  const strings: string[] = [];
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    for (const stream of streams) {
      if (!(stream instanceof PDFRawStream)) throw new Error('page content is not a raw stream');
      const content = Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
      for (let i = content.indexOf('('); i !== -1; i = content.indexOf('(', i)) {
        let depth = 1;
        let s = '';
        for (i++; depth > 0 && i < content.length; i++) {
          const c = content[i];
          if (c === '\\') {
            const octal = /^[0-7]{1,3}/.exec(content.slice(i + 1, i + 4));
            if (octal) {
              s += String.fromCharCode(parseInt(octal[0], 8));
              i += octal[0].length;
            } else {
              s += escapes[content[i + 1]] ?? '';
              i++;
            }
          } else if (c === '(') {
            depth++;
            s += c;
          } else if (c === ')') {
            if (--depth > 0) s += c;
          } else {
            s += c;
          }
        }
        strings.push(s);
      }
    }
  }
  return strings;
}

beforeEach(() => {
  vi.clearAllMocks();
  world = newTablerosWorld();
  mocks.createServiceRoleClient.mockImplementation(() => {
    throw new Error('the informe routes use no service client');
  });
});

describe('S18: Lucía downloads «Informe de mi comunidad»', () => {
  it('200 application/pdf, a plain file name, no-store; may-ask first, then the counts, with the JSON route’s arguments', async () => {
    signIn('lucia');
    const answer = await pdf({ ambito: 'comunidad', schoolId: A, communityId: C_5Y6.toUpperCase(), year: '2026' });
    expect(answer.status).toBe(200);
    expect(answer.headers['content-type']).toBe('application/pdf');
    expect(answer.headers['content-disposition']).toBe('attachment; filename="informe-de-mi-comunidad-2026.pdf"');
    expect(answer.headers['cache-control']).toBe('private, no-store');
    expect(Number(answer.headers['content-length'])).toBe(answer.bytes.length);
    expect(answer.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(answer.asked).toEqual(['diseno_combined_can_ask', 'diseno_combined_counts']);
    expect(session!.rpc).toHaveBeenNthCalledWith(1, 'diseno_combined_can_ask', { p_school_id: SCHOOL_A, p_community_id: C_5Y6 });
    expect(session!.rpc).toHaveBeenNthCalledWith(2, 'diseno_combined_counts', {
      p_school_id: SCHOOL_A,
      p_year: 2026,
      p_community_id: C_5Y6,
    });
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('the document: the open row’s five counts, the sentence and no number on the protected rows, no person or registro', async () => {
    signIn('lucia');
    const answer = await pdf({ ambito: 'comunidad', schoolId: A, communityId: C_5Y6, year: '2026' });
    const strings = await drawnStrings(answer.bytes);
    expect(strings).toContain('Informe de mi comunidad');
    expect(strings).toContain('Registros completados en 2026');
    expect(strings).toContain('Aprendizaje');
    expect(strings).toContain('Evaluación');
    expect(strings).toContain('Familias');

    // Open in the community: «Evaluación formativa» 0, 0, 2, 1, 0.
    const open = strings.indexOf('Evaluación formativa');
    expect(open).toBeGreaterThan(-1);
    expect(strings.slice(open + 1, open + 6)).toEqual(['0', '0', '2', '1', '0']);

    // Protected in the community: «Trabajo colaborativo» (open in the school row: 1, 3, 5, 2, 0) and «Encuentros con familias».
    for (const name of ['Trabajo colaborativo', 'Encuentros con familias']) {
      const at = strings.indexOf(name);
      expect(at, name).toBeGreaterThan(-1);
      expect(strings[at + 1], name).toMatch(new RegExp(`^${SENTENCE_START}`));
    }
    const words = strings.join(' ').replace(/\s+/g, ' ');
    expect(words.split(SENTENCE_START).length - 1).toBe(2);
    expect(words).toContain('sin identificar a nadie.');
    expect(strings).not.toContain('5');

    const raw = answer.bytes.toString('latin1');
    for (const p of Object.values(P)) {
      expect(raw).not.toContain(p.name);
      expect(raw).not.toContain(p.id);
    }
    for (const forbidden of ['apr-1', 'eva-1', 'fam-1', 'practica_key', 'registro_id', C_5Y6, C_5Y6.toUpperCase()]) {
      expect(raw, forbidden).not.toContain(forbidden);
    }
    expect(raw).not.toContain('Comunidad 5° y 6° básico');
    expect(raw).not.toContain('Colegio Los Aromos');
  });

  it('no year: may-ask first, then the design year, then the counts of the year before it; the file is named for that year', async () => {
    signIn('lucia');
    const answer = await pdf({ ambito: 'comunidad', schoolId: A, communityId: C_5Y6 });
    expect(answer.status).toBe(200);
    expect(answer.headers['content-disposition']).toBe('attachment; filename="informe-de-mi-comunidad-2026.pdf"');
    expect(answer.asked).toEqual(['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']);
    expect(session!.rpc).toHaveBeenNthCalledWith(3, 'diseno_combined_counts', {
      p_school_id: SCHOOL_A,
      p_year: 2026,
      p_community_id: C_5Y6,
    });
  });

  it('an empty year is no year: the year before the design year', async () => {
    signIn('lucia');
    const answer = await pdf({ ambito: 'comunidad', schoolId: A, communityId: C_5Y6, year: '' });
    expect(answer.status).toBe(200);
    expect(answer.headers['content-disposition']).toBe('attachment; filename="informe-de-mi-comunidad-2026.pdf"');
    expect(answer.asked).toEqual(['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']);
  });
});

describe('«Informe del colegio»', () => {
  it('Ana, Sofía and Nora download the school row (community null), named plainly', async () => {
    for (const who of ['ana', 'sofia', 'nora'] as Who[]) {
      signIn(who);
      const answer = await pdf({ ambito: 'colegio', schoolId: A, year: '2026' });
      expect(answer.status).toBe(200);
      expect(answer.headers['content-disposition']).toBe('attachment; filename="informe-del-colegio-2026.pdf"');
      expect(session!.rpc).toHaveBeenNthCalledWith(1, 'diseno_combined_can_ask', { p_school_id: SCHOOL_A, p_community_id: null });
      expect(session!.rpc).toHaveBeenNthCalledWith(2, 'diseno_combined_counts', {
        p_school_id: SCHOOL_A,
        p_year: 2026,
        p_community_id: null,
      });
      const strings = await drawnStrings(answer.bytes);
      expect(strings).toContain('Informe del colegio');
      const open = strings.indexOf('Trabajo colaborativo');
      expect(strings.slice(open + 1, open + 6)).toEqual(['1', '3', '5', '2', '0']);
      expect(strings[strings.indexOf('Encuentros con familias') + 1]).toMatch(new RegExp(`^${SENTENCE_START}`));
    }
  });

  it('an informe with no práctica: 200, a PDF that says so', async () => {
    signIn('ana', { answers: { diseno_combined_counts: [] } });
    const answer = await pdf({ ambito: 'colegio', schoolId: A });
    expect(answer.status).toBe(200);
    expect(await drawnStrings(answer.bytes)).toContain('Todavía no hay prácticas con registros para mostrar en este informe.');
  });
});

describe('every refusal equals the JSON routes’, with no PDF header, and nothing but may-ask is called', () => {
  const colegioRefusals: Array<[string, Who | null, string, number[]?]> = [
    ['signed out', null, A],
    ['Lucía (a leader, not an overseer)', 'lucia', A],
    ['Carla (docente)', 'carla', A],
    ['S11b: Diego', 'diego', A],
    ['S11b: Hugo', 'hugo', A],
    ['S11b: Mario', 'mario', A],
    ['Ana, school A switched off', 'ana', A, []],
    ['Nora, school B (off)', 'nora', B],
    ['Nora, a school that does not exist', 'nora', '999'],
  ];
  for (const [label, who, schoolId, on] of colegioRefusals) {
    it(`colegio, ${label}`, async () => {
      if (on) world = newTablerosWorld({ on });
      const { fromJson, fromPdf } = await both(who, 'colegio', { schoolId });
      expect(fromJson).toMatchObject(NOT_FOUND);
      expect(fromPdf).toMatchObject({ status: fromJson.status, body: fromJson.body });
      expectNoPdfHeaders(fromPdf);
      expect(fromPdf.asked.filter((fn) => fn !== 'diseno_combined_can_ask')).toEqual([]);
    });
  }

  const comunidadRefusals: Array<[string, Who | null, string, string, number[]?]> = [
    ['signed out', null, A, C_5Y6],
    ['Carla (a member, not a leader)', 'carla', A, C_5Y6],
    ['Marta (a member)', 'marta', A, C_5Y6],
    ['Lucía, another community', 'lucia', A, C_1],
    ['S11b: Diego, Marta’s community', 'diego', A, C_5Y6],
    ['S11b: Diego, his own community (not a leader)', 'diego', A, C_1],
    ['S11b: Hugo', 'hugo', A, C_5Y6],
    ['S11b: Mario', 'mario', A, C_5Y6],
    ['Hugo, his own community in school B (off)', 'hugo', B, C_B],
    ['Lucía, her community under another school', 'lucia', B, C_5Y6],
    ['Lucía, school A switched off', 'lucia', A, C_5Y6, []],
    ['Ana, a community that does not exist', 'ana', A, C_NONE],
    ['Nora, a school that does not exist', 'nora', '999', C_5Y6],
  ];
  for (const [label, who, schoolId, communityId, on] of comunidadRefusals) {
    it(`comunidad, ${label}`, async () => {
      if (on) world = newTablerosWorld({ on });
      const { fromJson, fromPdf } = await both(who, 'comunidad', { schoolId, communityId });
      expect(fromJson).toMatchObject(NOT_FOUND);
      expect(fromPdf).toMatchObject({ status: fromJson.status, body: fromJson.body });
      expectNoPdfHeaders(fromPdf);
      expect(fromPdf.asked.filter((fn) => fn !== 'diseno_combined_can_ask')).toEqual([]);
    });
  }

  it('may-ask answering anything but true is the 404', async () => {
    for (const value of [null, 'true', false]) {
      signIn('ana', { answers: { diseno_combined_can_ask: value } });
      const answer = await pdf({ ambito: 'colegio', schoolId: A });
      expect(answer).toMatchObject(NOT_FOUND);
      expectNoPdfHeaders(answer);
      expect(answer.asked).toEqual(['diseno_combined_can_ask']);
    }
  });
});

describe('malformed addresses, years, failures and methods: the JSON routes’ answers', () => {
  it.each([['abc'], ['0'], ['-1'], ['2147483648'], [''], [undefined], [[A, '2']]])(
    'a malformed school id (%j): 404, nobody asked, as the JSON routes',
    async (schoolId) => {
      for (const ambito of ['colegio', 'comunidad'] as const) {
        const query = ambito === 'colegio' ? { schoolId } : { schoolId, communityId: C_5Y6 };
        const { fromJson, fromPdf } = await both('ana', ambito, query);
        expect(fromPdf).toMatchObject({ ...NOT_FOUND, body: fromJson.body, asked: [] });
        expectNoPdfHeaders(fromPdf);
      }
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    }
  );

  it.each([[undefined], ['comunidad'], [''], ['0e0e0e0e-0000-4000-8000'], [[C_5Y6, C_1]]])(
    'comunidad, a malformed community id (%j): 404, nobody asked, as the JSON route',
    async (communityId) => {
      const { fromJson, fromPdf } = await both('ana', 'comunidad', { schoolId: A, communityId });
      expect(fromPdf).toMatchObject({ ...NOT_FOUND, body: fromJson.body, asked: [] });
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    }
  );

  it.each([[undefined], [''], ['informe'], ['COLEGIO'], [['colegio', 'comunidad']]])(
    'an ámbito that is not one (%j): 404, nobody asked',
    async (ambito) => {
      signIn('ana');
      const answer = await pdf({ ambito, schoolId: A, communityId: C_5Y6 });
      expect(answer).toMatchObject({ ...NOT_FOUND, asked: [] });
      expectNoPdfHeaders(answer);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
    }
  );

  it.each([[C_5Y6], [''], ['abc']])('colegio with a communityId (%j): refused with the 404, nobody asked', async (communityId) => {
    signIn('ana');
    const answer = await pdf({ ambito: 'colegio', schoolId: A, communityId });
    expect(answer).toMatchObject({ ...NOT_FOUND, asked: [] });
    expectNoPdfHeaders(answer);
    expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
  });

  it.each([['dos mil'], ['27'], ['2027.0'], [['2026', '2027']]])(
    'a year that is not a year (%j): 400 with the JSON routes’ sentence, nothing asked',
    async (year) => {
      for (const ambito of ['colegio', 'comunidad'] as const) {
        const query = ambito === 'colegio' ? { schoolId: A, year } : { schoolId: A, communityId: C_5Y6, year };
        const { fromJson, fromPdf } = await both('lucia', ambito, query);
        expect(fromJson).toMatchObject({ status: 400, body: { error: 'Ese año no es válido.' } });
        expect(fromPdf).toMatchObject({ status: 400, body: fromJson.body, asked: [] });
        expectNoPdfHeaders(fromPdf);
      }
    }
  );

  it('a failed read: 500 with the JSON routes’ sentence, never the database text', async () => {
    for (const fn of ['diseno_combined_can_ask', 'diseno_design_year', 'diseno_combined_counts']) {
      for (const options of [
        { errors: { [fn]: { code: '57014', message: 'canceling statement due to timeout' } } },
        { throws: [fn] },
      ] as SessionOptions[]) {
        signIn('ana', options);
        const fromJson = await json('colegio', { schoolId: A });
        signIn('ana', options);
        const fromPdf = await pdf({ ambito: 'colegio', schoolId: A });
        expect(fromJson).toMatchObject({ status: 500, body: { error: 'No se pudo cargar el informe. Inténtalo de nuevo.' } });
        expect(fromPdf).toMatchObject({ status: 500, body: fromJson.body });
        expect(JSON.stringify(fromPdf.body)).not.toMatch(/canceling|conexión/);
        expectNoPdfHeaders(fromPdf);
      }
    }
    signIn('ana', { answers: { diseno_combined_counts: { not: 'rows' } } });
    expect((await pdf({ ambito: 'comunidad', schoolId: A, communityId: C_5Y6 })).status).toBe(500);
  });

  it.each([['POST'], ['PUT'], ['DELETE']])('%s: 405 with Allow GET and the JSON routes’ body, nothing asked', async (method) => {
    for (const ambito of ['colegio', 'comunidad'] as const) {
      const query = ambito === 'colegio' ? { schoolId: A } : { schoolId: A, communityId: C_5Y6 };
      const { fromJson, fromPdf } = await both('ana', ambito, query, method);
      expect(fromJson).toMatchObject({ status: 405, body: { error: 'Método no permitido.' } });
      expect(fromPdf).toMatchObject({ status: 405, body: fromJson.body, asked: [] });
      expect(fromPdf.headers.allow).toBe('GET');
      expectNoPdfHeaders(fromPdf);
    }
  });
});
