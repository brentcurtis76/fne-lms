// @vitest-environment node
/**
 * Diseño 2027, release 3: GET /api/diseno/menu says which of the three entries the caller gets (PRD 9, the menu
 * paragraph; S7, S20, S24, S25). ONE request, ONE database call `diseno_menu()` with the caller's own session.
 * Invented people and ids; a fake session client that answers as the database functions would.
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

import menuHandler from '../../../pages/api/diseno/menu';
import inicioHandler from '../../../pages/api/diseno/inicio';

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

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

const menu = (diseno: unknown, comunidad: unknown, colegio: unknown): Answer => ({
  data: { diseno, comunidad, colegio, year: 2027 },
  error: null,
});

async function call(handler: (req: any, res: any) => Promise<unknown>, method = 'GET') {
  const { req, res } = createMocks({ method: method as any });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData(), cache: res.getHeader('Cache-Control') };
}
const plain = ({ status, body }: { status: number; body: unknown }) => ({ status, body });

beforeEach(() => {
  vi.clearAllMocks();
  answers = {};
  signIn();
  mocks.createApiSupabaseClient.mockResolvedValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('GET /api/diseno/menu, release 3', () => {
  it.each([
    ['«Diseño 2027» only (Marta, Tomás, Irene)', [true, false, false], { show: true, comunidad: false, colegio: false }],
    ['«de mi comunidad» only (Carla)', [false, true, false], { show: false, comunidad: true, colegio: false }],
    ['«del colegio» only (Sofía, Nora)', [false, false, true], { show: false, comunidad: false, colegio: true }],
    ['two of them (Lucía)', [true, true, false], { show: true, comunidad: true, colegio: false }],
    ['all three (Ana)', [true, true, true], { show: true, comunidad: true, colegio: true }],
  ] as const)('%s: 200 with each entry exactly as the database says', async (_label, [d, m, c], body) => {
    answers.diseno_menu = menu(d, m, c);
    const answer = await call(menuHandler);
    expect(plain(answer)).toEqual({ status: 200, body });
    expect(answer.cache).toBe('private, no-store');
    expect(Object.keys(answer.body)).toEqual(['show', 'comunidad', 'colegio']);
  });

  it('makes ONE database call, the literal `diseno_menu`, with the caller’s own session', async () => {
    answers.diseno_menu = menu(true, true, true);
    await call(menuHandler);
    expect(session.rpc).toHaveBeenCalledTimes(1);
    expect(session.rpc).toHaveBeenCalledWith('diseno_menu');
    expect(session.from).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it('never passes the design year or any other key through', async () => {
    answers.diseno_menu = { data: { diseno: true, comunidad: false, colegio: false, year: 2027, otra: 'x' }, error: null };
    expect((await call(menuHandler)).body).toEqual({ show: true, comunidad: false, colegio: false });
  });

  it('a key that is truthy but not exactly true counts as false', async () => {
    answers.diseno_menu = menu('true', 1, true);
    expect(plain(await call(menuHandler))).toEqual({ status: 200, body: { show: false, comunidad: false, colegio: true } });
  });

  it.each([
    ['three times no (nothing of theirs)', () => { answers.diseno_menu = menu(false, false, false); }],
    ['three times no (Hugo, a school that is off, S20)', () => { answers.diseno_menu = menu(false, false, false); }],
    ['no keys at all', () => { answers.diseno_menu = { data: {}, error: null }; }],
    ['only truthy values that are not true', () => { answers.diseno_menu = menu('true', 1, 'yes'); }],
    ['a null', () => { answers.diseno_menu = { data: null, error: null }; }],
    ['an answer of another shape', () => { answers.diseno_menu = { data: [true, true, true], error: null }; }],
    ['release 2’s plain true', () => { answers.diseno_menu = { data: true, error: null }; }],
    ['a failed read', () => { answers.diseno_menu = { data: { diseno: true, comunidad: true, colegio: true }, error: { message: 'boom' } }; }],
    ['a read that throws', () => { answers.diseno_menu = () => { throw new Error('network'); }; }],
    ['signed out', () => { answers.diseno_menu = menu(true, true, true); signIn(false); }],
  ])('%s is the one not-found answer', async (_label, arrange) => {
    arrange();
    expect(plain(await call(menuHandler))).toEqual(NOT_FOUND);
  });

  it.each(['POST', 'PUT', 'DELETE'])('%s is not found, with no database call', async (method) => {
    answers.diseno_menu = menu(true, true, true);
    expect(plain(await call(menuHandler, method))).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('signed out reads nothing', async () => {
    signIn(false);
    await call(menuHandler);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('S20: a school that is off', () => {
  it('Hugo gets the same not-found answer from the menu and from the home', async () => {
    // What the database answers for a person tied only to a school that is off: three times no, both homes empty.
    answers = {
      diseno_menu: menu(false, false, false),
      diseno_home: { data: { mis_cursos: [], mi_informe: [] }, error: null },
      diseno_home_more: { data: { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } }, error: null },
    };
    expect(plain(await call(menuHandler))).toEqual(NOT_FOUND);
    expect(plain(await call(inicioHandler))).toEqual(NOT_FOUND);
  });
});
