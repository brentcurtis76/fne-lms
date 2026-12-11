// @vitest-environment node
/**
 * Diseño 2027, release 1: GET /api/diseno/legados and PUT /api/diseno/legados/[schoolId] (S23, S20, S20b).
 * The invented people of SCENARIOS.md; fake clients that answer as the database would for each person.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { PEOPLE, SCHOOL_A, SCHOOL_B, newWorld, serviceClient, sessionClient, type PersonKey, type World } from './fakeWorld';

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
  newDispatchOwner: (origin: string) => `prueba:${origin}:owner`,
}));

import listHandler from '../../../pages/api/diseno/legados/index';
import switchHandler from '../../../pages/api/diseno/legados/[schoolId]';

let world: World;
let session: ReturnType<typeof sessionClient> | null;
let service: ReturnType<typeof serviceClient>;

function signIn(who: PersonKey | null, sessionOptions = {}) {
  session = who ? sessionClient(world, who, sessionOptions) : null;
  mocks.requireVerifiedCaller.mockResolvedValue(
    who ? { user: { id: PEOPLE[who].id }, status: null, body: null } : { user: null, status: 401, body: { error: 'No autorizado' } }
  );
  mocks.createApiSupabaseClient.mockImplementation(async () => {
    if (!session) throw new Error('no session');
    return session;
  });
}

async function list(method = 'GET') {
  const { req, res } = createMocks({ method: method as any });
  await listHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

async function put(schoolId: string, body: unknown, method = 'PUT') {
  const { req, res } = createMocks({ method: method as any, query: { schoolId }, body: body as any });
  await switchHandler(req as any, res as any);
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };

beforeEach(() => {
  vi.clearAllMocks();
  world = newWorld([SCHOOL_A]);
  service = serviceClient();
  mocks.createServiceRoleClient.mockImplementation(() => service);
  mocks.dispatch.mockResolvedValue({ claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 });
});

describe('GET /api/diseno/legados', () => {
  it('Nora (admin) gets every school with the switch, read through her own session', async () => {
    signIn('nora');
    const answer = await list();
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      canSwitch: true,
      schools: [
        { id: SCHOOL_A, name: 'Colegio Los Aromos', enabled: true, since: '2026-12-11T13:00:00.000Z' },
        { id: SCHOOL_B, name: 'Escuela El Maitén', enabled: false, since: null },
      ],
    });
    expect(session!.from).toHaveBeenCalledWith('diseno_school_switch');
  });

  it('Sofía (consultor of school A, on) gets only school A, no switch, through diseno_school_is_on', async () => {
    signIn('sofia');
    const answer = await list();
    expect(answer).toEqual({
      status: 200,
      body: { canSwitch: false, schools: [{ id: SCHOOL_A, name: 'Colegio Los Aromos', enabled: true, since: null }] },
    });
    expect(session!.rpc).toHaveBeenCalledWith('diseno_school_is_on', { p_school_id: SCHOOL_A });
    expect(session!.from).not.toHaveBeenCalled();
  });

  it('Sofía gets 404 when every school she is assigned to is off', async () => {
    world = newWorld([]);
    signIn('sofia');
    expect(await list()).toEqual(NOT_FOUND);
  });

  it('Mario (consultor of school B only, off) gets 404 although school A is on', async () => {
    signIn('mario');
    expect(await list()).toEqual(NOT_FOUND);
  });

  it.each(['ana', 'marta', 'hugo'] as PersonKey[])('%s gets 404', async (who) => {
    signIn(who);
    expect(await list()).toEqual(NOT_FOUND);
  });

  it('a signed-out request gets 404', async () => {
    signIn(null);
    expect(await list()).toEqual(NOT_FOUND);
  });

  it('another method gets 404', async () => {
    signIn('nora');
    expect(await list('POST')).toEqual(NOT_FOUND);
  });

  it('a failed role lookup refuses (404); a failed list read for an admin is 500', async () => {
    signIn('nora');
    service = serviceClient({ failRoles: true });
    expect(await list()).toEqual(NOT_FOUND);
    service = serviceClient({ failSchools: true });
    expect((await list()).status).toBe(500);
  });
});

describe('PUT /api/diseno/legados/[schoolId]', () => {
  it.each(['sofia', 'ana', 'marta', 'hugo', 'mario'] as PersonKey[])(
    '%s gets 404 and the switch function is never called',
    async (who) => {
      signIn(who);
      expect(await put(String(SCHOOL_B), { enabled: true })).toEqual(NOT_FOUND);
      expect(session!.rpc).not.toHaveBeenCalled();
      expect(mocks.createApiSupabaseClient).not.toHaveBeenCalled();
      expect(mocks.dispatch).not.toHaveBeenCalled();
      expect(world.switches.get(SCHOOL_B)).toBeUndefined();
    }
  );

  it('a signed-out request gets 404 and nothing is called', async () => {
    signIn(null);
    expect(await put(String(SCHOOL_B), { enabled: true })).toEqual(NOT_FOUND);
    expect(mocks.createApiSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('Nora\'s call goes to diseno_switch_set with exactly her session and the arguments, then the dispatcher runs once', async () => {
    signIn('nora');
    const answer = await put(String(SCHOOL_B), { enabled: true });
    expect(answer).toEqual({ status: 200, body: { enabled: true, changed: true } });
    expect(session!.rpc).toHaveBeenCalledTimes(1);
    expect(session!.rpc).toHaveBeenCalledWith('diseno_switch_set', { p_school_id: SCHOOL_B, p_enabled: true });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).toHaveBeenCalledWith(service, { owner: 'prueba:legados:owner', limit: 25, budgetMs: 20000 });
  });

  it('switching off answers { enabled: false, changed: true }; again, changed false', async () => {
    signIn('nora');
    expect((await put(String(SCHOOL_A), { enabled: false })).body).toEqual({ enabled: false, changed: true });
    expect((await put(String(SCHOOL_A), { enabled: false })).body).toEqual({ enabled: false, changed: false });
  });

  it('an unknown school or a P0002 is 404', async () => {
    signIn('nora');
    expect(await put('999', { enabled: true })).toEqual(NOT_FOUND);
    signIn('nora', { switchError: { code: 'P0002', message: 'not_found' } });
    expect(await put(String(SCHOOL_A), { enabled: true })).toEqual(NOT_FOUND);
  });

  it.each([[{}], [{ enabled: 'true' }], [{ enabled: 1 }], [null]])('a bad body %j is 404 with no call', async (body) => {
    signIn('nora');
    expect(await put(String(SCHOOL_A), body)).toEqual(NOT_FOUND);
    expect(mocks.createApiSupabaseClient).not.toHaveBeenCalled();
  });

  it.each(['0', 'abc', '-1'])('a bad school id %s is 404 with no call', async (id) => {
    signIn('nora');
    expect(await put(id, { enabled: true })).toEqual(NOT_FOUND);
    expect(mocks.createApiSupabaseClient).not.toHaveBeenCalled();
  });

  it('Nora\'s PUT for a school id beyond the 32-bit integer range is 404 and diseno_switch_set is never called', async () => {
    signIn('nora');
    expect(await put('2147483648', { enabled: true })).toEqual(NOT_FOUND);
    expect(session!.rpc).not.toHaveBeenCalled();
    expect(mocks.createApiSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('another method is 404', async () => {
    signIn('nora');
    expect(await put(String(SCHOOL_A), { enabled: true }, 'POST')).toEqual(NOT_FOUND);
  });

  it('a dispatcher failure is only logged: the answer stands', async () => {
    signIn('nora');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.dispatch.mockRejectedValue(new Error('boom'));
    expect(await put(String(SCHOOL_B), { enabled: true })).toEqual({ status: 200, body: { enabled: true, changed: true } });
    log.mockRestore();
  });

  it('another database error is 500, without the dispatcher', async () => {
    signIn('nora', { switchError: { code: '40001', message: 'could not serialize' } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await put(String(SCHOOL_A), { enabled: true })).status).toBe(500);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
