// @vitest-environment node
/**
 * Diseño 2027, release 1: GET /api/school/diseno-2027/status?school_id=N. 200 { on: true } only to a caller who
 * would pass the ground door as a READER of that school: verified, the school on for them (diseno_school_is_on
 * with the caller's session), and admitted by hasDirectivoPermissionForSchool (admin, the school's equipo
 * directivo, a consultor with a current assignment to it). Every other case is the same 404. The real door and
 * the real permission helper run against fakes; invented people and ids only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  getApiUser: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  getApiUser: mocks.getApiUser,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
}));

import handler from '../../../pages/api/school/diseno-2027/status';

const SCHOOL_A = 501; // «Colegio Los Aromos», on
const SCHOOL_B = 502; // «Escuela El Maitén», off

const ADMIN = 'persona-inventada-admin';
const DIRECTIVO = 'persona-inventada-ana'; // equipo directivo of A
const DOCENTE = 'persona-inventada-bruno'; // docente of A
const CONSULTOR_ASIGNADO = 'persona-inventada-carla'; // consultor, current assignment to A
const CONSULTOR_SIN_ASIGNACION = 'persona-inventada-diego'; // consultor role at A, no assignment
const CONSULTOR_TERMINADO = 'persona-inventada-elena'; // consultor, assignment to A that has ended

type Row = Record<string, unknown>;

const TABLES: Record<string, Row[]> = {
  user_roles: [
    { user_id: ADMIN, role_type: 'admin', school_id: null, is_active: true },
    { user_id: DIRECTIVO, role_type: 'equipo_directivo', school_id: SCHOOL_A, is_active: true },
    { user_id: DOCENTE, role_type: 'docente', school_id: SCHOOL_A, is_active: true },
    { user_id: CONSULTOR_ASIGNADO, role_type: 'consultor', school_id: null, is_active: true },
    { user_id: CONSULTOR_SIN_ASIGNACION, role_type: 'consultor', school_id: SCHOOL_A, is_active: true },
    { user_id: CONSULTOR_TERMINADO, role_type: 'consultor', school_id: SCHOOL_A, is_active: true },
  ],
  consultant_assignments: [
    { consultant_id: CONSULTOR_ASIGNADO, school_id: SCHOOL_A, is_active: true, ends_at: null },
    { consultant_id: CONSULTOR_TERMINADO, school_id: SCHOOL_A, is_active: true, ends_at: '2020-03-01T00:00:00Z' },
  ],
};

/** A service client that answers `from(table).select().eq()...` from TABLES; `failing` tables answer an error. */
function serviceFor(failing: string[] = []) {
  const from = vi.fn((table: string) => {
    const filters: Array<[string, unknown]> = [];
    const chain: any = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return chain;
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(
          failing.includes(table)
            ? { data: null, error: { code: '57014' } }
            : { data: (TABLES[table] ?? []).filter((r) => filters.every(([c, v]) => r[c] === v)), error: null }
        ).then(resolve, reject),
    };
    return chain;
  });
  return { from };
}

/** diseno_school_is_on as the database would answer for this caller. */
function sessionFor(onFor: number[]) {
  return {
    rpc: vi.fn(async (fn: string, args: { p_school_id: number }) => {
      if (fn !== 'diseno_school_is_on') return { data: null, error: { code: 'PGRST202' } };
      return { data: onFor.includes(args.p_school_id), error: null };
    }),
  };
}

function signedInAs(userId: string) {
  mocks.requireVerifiedCaller.mockResolvedValue({ user: { id: userId }, status: null, body: null });
  mocks.getApiUser.mockResolvedValue({ user: { id: userId }, error: null });
}

async function call(method: string, query: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: method as any, query });
  await handler(req as any, res as any);
  expect(res.getHeader('Cache-Control')).toBe('private, no-store');
  return { status: res._getStatusCode(), body: res._getJSONData?.() ?? null };
}

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
const ON = { status: 200, body: { on: true } };

let service: ReturnType<typeof serviceFor>;

beforeEach(() => {
  vi.clearAllMocks();
  signedInAs(DIRECTIVO);
  service = serviceFor();
  mocks.createServiceRoleClient.mockImplementation(() => service);
});

describe('GET /api/school/diseno-2027/status', () => {
  it('answers 200 { on: true } for the equipo directivo of a school that is on', async () => {
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(ON);
    expect(session.rpc).toHaveBeenCalledWith('diseno_school_is_on', { p_school_id: SCHOOL_A });
  });

  it.each([
    ['admin', ADMIN, ON],
    ['equipo directivo of the school', DIRECTIVO, ON],
    ['consultor with a current assignment to the school', CONSULTOR_ASIGNADO, ON],
    ['consultor with the school role and no assignment', CONSULTOR_SIN_ASIGNACION, NOT_FOUND],
    ['consultor whose assignment has ended', CONSULTOR_TERMINADO, NOT_FOUND],
    ['docente of the school', DOCENTE, NOT_FOUND],
  ])('school on: the %s gets the answer of the 2027 routes', async (_label, userId, expected) => {
    signedInAs(userId);
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(expected);
  });

  it.each([ADMIN, DIRECTIVO, DOCENTE, CONSULTOR_ASIGNADO, CONSULTOR_SIN_ASIGNACION, CONSULTOR_TERMINADO])(
    'school off: %s gets 404 and no permission lookup is made',
    async (userId) => {
      signedInAs(userId);
      mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
      expect(await call('GET', { school_id: String(SCHOOL_B) })).toEqual(NOT_FOUND);
      expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
      expect(service.from).not.toHaveBeenCalled();
    }
  );

  it('answers 404 for a caller not tied to the school (the database answers false)', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([]));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
    expect(service.from).not.toHaveBeenCalled();
  });

  it('answers 404 to a signed-out request, asking nothing of the database', async () => {
    mocks.requireVerifiedCaller.mockResolvedValue({ user: null, status: 401, body: { error: 'No autorizado' } });
    mocks.getApiUser.mockResolvedValue({ user: null, error: new Error('No active session') });
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it('answers 404 to a caller refused by the forced-password gate, even one the door would admit', async () => {
    mocks.requireVerifiedCaller.mockResolvedValue({ user: null, status: 403, body: { error: 'Cambio de contraseña requerido' } });
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('answers 404 when the door finds no signed-in person', async () => {
    mocks.getApiUser.mockResolvedValue({ user: null, error: new Error('Invalid session') });
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
  });

  it.each([[{}], [{ school_id: 'abc' }], [{ school_id: '0' }], [{ school_id: '-5' }], [{ school_id: '1.5' }]])(
    'answers 404 to a bad id %j',
    async (query) => {
      const session = sessionFor([SCHOOL_A]);
      mocks.createApiSupabaseClient.mockResolvedValue(session);
      expect(await call('GET', query as Record<string, string>)).toEqual(NOT_FOUND);
      expect(session.rpc).not.toHaveBeenCalled();
    }
  );

  it.each(['POST', 'PUT', 'DELETE'])('answers 404 to %s', async (method) => {
    const session = sessionFor([SCHOOL_A]);
    mocks.createApiSupabaseClient.mockResolvedValue(session);
    expect(await call(method, { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('answers 404 when the switch lookup fails or throws', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue({ rpc: vi.fn(async () => ({ data: null, error: { code: '57014' } })) });
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
    mocks.createApiSupabaseClient.mockRejectedValue(new Error('Failed to initialize database connection'));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
  });

  it('answers 404 when the permission lookup fails or the service client cannot be made', async () => {
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
    service = serviceFor(['user_roles']);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);

    signedInAs(CONSULTOR_ASIGNADO);
    service = serviceFor(['consultant_assignments']);
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);

    mocks.createServiceRoleClient.mockImplementation(() => {
      throw new Error('Server configuration error');
    });
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
  });

  it('answers 404 when the door and the verified caller name different people', async () => {
    mocks.getApiUser.mockResolvedValue({ user: { id: ADMIN }, error: null });
    mocks.createApiSupabaseClient.mockResolvedValue(sessionFor([SCHOOL_A]));
    expect(await call('GET', { school_id: String(SCHOOL_A) })).toEqual(NOT_FOUND);
  });
});
