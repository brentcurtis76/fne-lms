// @vitest-environment node
/**
 * Diseño 2027, release 2: GET /api/diseno/inicio, GET /api/diseno/menu and GET /api/diseno/cursos/[id] (S5a, S25,
 * S6a, S11a, S28). Invented people and ids; a fake session client that answers as the database functions would.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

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

import inicioHandler from '../../../pages/api/diseno/inicio';
import menuHandler from '../../../pages/api/diseno/menu';
import cursoHandler from '../../../pages/api/diseno/cursos/[id]';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const VERSION_5A = '0b5a0000-0000-4000-8000-000000000002';
const INFORME_5A = '0c5a0000-0000-4000-8000-000000000003';
const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
/** Release 3: `diseno_home_more()` for a person with none of the new things (every key present, every list empty). */
const MORE_EMPTY = { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } };
const NEW_KEYS_EMPTY = { misCursosMas: [], dondeColaboro: [], esperan: { promesas: [], comentarios: [] } };

const CURSO_ROW = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027,
  subject_kind: 'course', subject_label: '5° A', legado_entregado: true,
};
const INFORME_ROW = {
  informe_id: INFORME_5A, version_id: VERSION_5A, school_id: 501, school_name: 'Colegio Los Aromos',
  subject_label: '5° A', year: 2026, title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], written_on: '2026-12-02',
};
const LEGADO = {
  informe_id: INFORME_5A, informe_year: 2026, informe_subject_label: '5° A', version_id: VERSION_5A, version_no: 1,
  title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], written_on: '2026-12-02', covers_whole_course: true,
  vias: [], via_labels: [], informe_persons: ['Tomás Vera'], delivered_at: '2026-12-11T13:00:00Z',
};
const PAGE_ROW = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5° A', area: null, a_cargo_name: 'Marta Ríos', legado: LEGADO,
};

type Answer = { data: unknown; error: unknown };
let answers: Record<string, Answer | (() => never)>;
const session = {
  rpc: vi.fn(async (name: string) => {
    const answer = answers[name];
    if (typeof answer === 'function') return answer();
    return answer ?? { data: null, error: { message: 'unknown function' } };
  }),
  from: vi.fn(),
};
const service = { rpc: vi.fn(), from: vi.fn() };

function signIn(signedIn = true) {
  mocks.requireVerifiedCaller.mockResolvedValue(
    signedIn ? { user: { id: 'cuenta-inventada-1' }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
}

async function call(handler: (req: any, res: any) => Promise<unknown>, method = 'GET', query: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: method as any, query });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), cache: res.getHeader('Cache-Control') };
}
const plain = ({ status, body }: { status: number; body: unknown }) => ({ status, body });

beforeEach(() => {
  vi.clearAllMocks();
  answers = { diseno_home_more: { data: MORE_EMPTY, error: null } };
  signIn();
  mocks.createApiSupabaseClient.mockResolvedValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('GET /api/diseno/inicio', () => {
  it('gives a person who keeps her course both lists, read with her own session', async () => {
    answers.diseno_home = { data: { mis_cursos: [CURSO_ROW], mi_informe: [INFORME_ROW] }, error: null };
    const answer = await call(inicioHandler);
    expect(answer.status).toBe(200);
    expect(answer.cache).toBe('private, no-store');
    expect(answer.body).toEqual({
      misCursos: [{ disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course', subjectLabel: '5° A', legadoEntregado: true }],
      miInforme: [{ informeId: INFORME_5A, versionId: VERSION_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', subjectLabel: '5° A', year: 2026, title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], writtenOn: '2026-12-02' }],
      ...NEW_KEYS_EMPTY,
    });
    expect(session.rpc).toHaveBeenCalledWith('diseno_home');
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it('passes an informe-only home through (Tomás)', async () => {
    answers.diseno_home = { data: { mis_cursos: [], mi_informe: [INFORME_ROW] }, error: null };
    const answer = await call(inicioHandler);
    expect(answer.status).toBe(200);
    expect(answer.body.misCursos).toEqual([]);
    expect(answer.body.miInforme).toHaveLength(1);
  });

  it('copies only the known fields', async () => {
    answers.diseno_home = { data: { mis_cursos: [{ ...CURSO_ROW, extra: 'x' }], mi_informe: [], otra: 1 }, error: null };
    const answer = await call(inicioHandler);
    expect(Object.keys(answer.body)).toEqual(['misCursos', 'miInforme', 'misCursosMas', 'dondeColaboro', 'esperan']);
    expect(answer.body.misCursos[0]).not.toHaveProperty('extra');
  });

  it.each([
    ['signed out', () => signIn(false)],
    ['an empty home (nothing, school off, role lost)', () => { answers.diseno_home = { data: { mis_cursos: [], mi_informe: [] }, error: null }; }],
    ['a failed read', () => { answers.diseno_home = { data: null, error: { message: 'boom' } }; }],
    ['a read that throws', () => { answers.diseno_home = () => { throw new Error('network'); }; }],
    ['an answer of another shape', () => { answers.diseno_home = { data: [1, 2], error: null }; }],
  ])('%s is the one not-found answer', async (_label, arrange) => {
    arrange();
    expect(plain(await call(inicioHandler))).toEqual(NOT_FOUND);
  });

  it('another method is not found and reads nothing', async () => {
    expect(plain(await call(inicioHandler, 'POST'))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('GET /api/diseno/menu', () => {
  it('answers show: true when the database says yes', async () => {
    answers.diseno_menu = { data: { diseno: true, comunidad: false, colegio: false, year: 2027 }, error: null };
    const answer = await call(menuHandler);
    expect(plain(answer)).toEqual({ status: 200, body: { show: true, comunidad: false, colegio: false } });
    expect(answer.cache).toBe('private, no-store');
    expect(session.rpc).toHaveBeenCalledTimes(1);
    expect(session.rpc).toHaveBeenCalledWith('diseno_menu');
    expect(service.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['a no (nothing of theirs, or a school that is off)', { data: { diseno: false, comunidad: false, colegio: false, year: 2027 }, error: null }],
    ['a null', { data: null, error: null }],
    ['a truthy value that is not true', { data: { diseno: 'true', comunidad: 1, colegio: 'yes', year: 2027 }, error: null }],
    ['a failed read', { data: { diseno: true, comunidad: true, colegio: true, year: 2027 }, error: { message: 'boom' } }],
  ])('%s is the one not-found answer', async (_label, reply) => {
    answers.diseno_menu = reply;
    expect(plain(await call(menuHandler))).toEqual(NOT_FOUND);
  });

  it('signed out and other methods are not found, with no database call', async () => {
    signIn(false);
    expect(plain(await call(menuHandler))).toEqual(NOT_FOUND);
    signIn(true);
    expect(plain(await call(menuHandler, 'POST'))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('GET /api/diseno/cursos/[id]', () => {
  it('gives Marta the page of the 5° A with its legado, read with her own session', async () => {
    answers.diseno_page = { data: PAGE_ROW, error: null };
    const answer = await call(cursoHandler, 'GET', { id: DISENO_5A.toUpperCase() });
    expect(answer.status).toBe(200);
    expect(answer.cache).toBe('private, no-store');
    expect(session.rpc).toHaveBeenCalledWith('diseno_page', { p_diseno_id: DISENO_5A });
    expect(answer.body).toEqual({
      disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course',
      subjectLabel: '5° A', aCargoName: 'Marta Ríos',
      legado: {
        informeId: INFORME_5A, informeYear: 2026, informeSubjectLabel: '5° A', versionId: VERSION_5A, versionNo: 1,
        title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], writtenOn: '2026-12-02', coversWholeCourse: true,
        viaLabels: [], informePersons: ['Tomás Vera'], deliveredAt: '2026-12-11T13:00:00Z',
      },
    });
    expect(service.rpc).not.toHaveBeenCalled();
  });

  it('passes a page without legado through (S6a)', async () => {
    answers.diseno_page = { data: { ...PAGE_ROW, subject_label: '1° C', a_cargo_name: 'Diego Lara', legado: null }, error: null };
    const answer = await call(cursoHandler, 'GET', { id: DISENO_5A });
    expect(answer.status).toBe(200);
    expect(answer.body.legado).toBeNull();
    expect(answer.body.subjectLabel).toBe('1° C');
  });

  it.each(['abc', '123', `${DISENO_5A}x`, `${DISENO_5A.slice(0, -1)}g`, "' or 1=1 --", ''])(
    'a malformed id (%j) is not found, before any caller check or database call',
    async (id) => {
      expect(plain(await call(cursoHandler, 'GET', { id }))).toEqual(NOT_FOUND);
      expect(mocks.requireVerifiedCaller).not.toHaveBeenCalled();
      expect(session.rpc).not.toHaveBeenCalled();
    }
  );

  it('two ids in the address are not found', async () => {
    const { req, res } = createMocks({ method: 'GET', query: { id: [DISENO_5A, DISENO_5A] as any } });
    await cursoHandler(req as any, res as any);
    expect(res._getStatusCode()).toBe(404);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['signed out', () => signIn(false)],
    ['no answer (Tomás on the 5° A, Diego, Hugo, Mario, a school that is off, a role lost, an unknown id)', () => { answers.diseno_page = { data: null, error: null }; }],
    ['a failed read', () => { answers.diseno_page = { data: null, error: { message: 'boom' } }; }],
    ['a read that throws', () => { answers.diseno_page = () => { throw new Error('network'); }; }],
  ])('%s is the one not-found answer', async (_label, arrange) => {
    arrange();
    expect(plain(await call(cursoHandler, 'GET', { id: DISENO_5A }))).toEqual(NOT_FOUND);
  });

  it('another method is not found', async () => {
    answers.diseno_page = { data: PAGE_ROW, error: null };
    expect(plain(await call(cursoHandler, 'DELETE', { id: DISENO_5A }))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('no answer of any route names a stored file', async () => {
    answers.diseno_page = { data: PAGE_ROW, error: null };
    answers.diseno_home = { data: { mis_cursos: [CURSO_ROW], mi_informe: [INFORME_ROW] }, error: null };
    const bodies = JSON.stringify([(await call(cursoHandler, 'GET', { id: DISENO_5A })).body, (await call(inicioHandler)).body]);
    expect(bodies).not.toMatch(/storage|object_name|supabase|https?:/i);
  });
});
