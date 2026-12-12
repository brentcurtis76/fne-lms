// @vitest-environment node
/**
 * Diseño 2027, release 3 (part N): the notices of an act are sent AT ONCE (S7). `sendDisenoNoticesNow` does what
 * release 1's ground acts do after a successful act (one dispatcher run with the service client, the same limit and
 * budget, a bounded wait that never passes the request's deadline, best effort, never throwing, a step name in the
 * log); `holdDisenoAnswer` keeps an act module's answer until the sending is over. Then every writing route of release
 * 3: it sends once after a SUCCESSFUL act and before its answer, never after a refusal, and a failed sending never
 * changes the answer. The lower modules are mocked: only the routes' order is under test here (their own tests cover
 * the rest). Invented ids only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';

const mocks = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  dispatchDisenoNotices: vi.fn(),
  newDispatchOwner: vi.fn(),
  sendDisenoNoticesNow: vi.fn(),
  readPromesaForm: vi.fn(),
  readPromesaView: vi.fn(),
  runPromesaSave: vi.fn(),
  runPromesaAct: vi.fn(),
  tellWaitingAfterSave: vi.fn(),
  parseCreateBody: vi.fn(),
  parseSaveBody: vi.fn(),
  parseActBody: vi.fn(),
  parseRouteAct: vi.fn(),
  readIsACargo: vi.fn(),
  resolveYear: vi.fn(),
  readNameableContrapartes: vi.fn(),
  runContraparteAct: vi.fn(),
  readCanComment: vi.fn(),
  runColaboracionAct: vi.fn(),
}));

vi.mock('../../../../lib/api-auth', () => ({
  requireVerifiedCaller: mocks.requireVerifiedCaller,
  createApiSupabaseClient: mocks.createApiSupabaseClient,
  createServiceRoleClient: mocks.createServiceRoleClient,
}));
vi.mock('../../../../lib/diseno/notices/dispatch', () => ({
  DISENO_KNOWN_EVENT_TYPES: [],
  dispatchDisenoNotices: mocks.dispatchDisenoNotices,
  newDispatchOwner: mocks.newDispatchOwner,
}));
// The routes' sending is a mock (its calls are what the route tests below read); the held answer is the real one.
vi.mock('../../../../lib/diseno/notices/afterAct', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/diseno/notices/afterAct')>()),
  sendDisenoNoticesNow: mocks.sendDisenoNoticesNow,
}));
vi.mock('../../../../lib/diseno/promesas/readers', () => ({
  readPromesaForm: mocks.readPromesaForm,
  readPromesaView: mocks.readPromesaView,
  readPromesaPeople: vi.fn(),
  readPromesasOf: vi.fn(),
}));
vi.mock('../../../../lib/diseno/promesas/act', () => ({
  runPromesaSave: mocks.runPromesaSave,
  runPromesaAct: mocks.runPromesaAct,
  tellWaitingAfterSave: mocks.tellWaitingAfterSave,
}));
vi.mock('../../../../lib/diseno/promesas/requests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/diseno/promesas/requests')>()),
  parseCreateBody: mocks.parseCreateBody,
  parseSaveBody: mocks.parseSaveBody,
  parseActBody: mocks.parseActBody,
  parseRouteAct: mocks.parseRouteAct,
}));
vi.mock('../../../../lib/diseno/contrapartes/readers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/diseno/contrapartes/readers')>()),
  readIsACargo: mocks.readIsACargo,
  resolveYear: mocks.resolveYear,
  readNameableContrapartes: mocks.readNameableContrapartes,
}));
vi.mock('../../../../lib/diseno/contrapartes/act', () => ({ runContraparteAct: mocks.runContraparteAct }));
vi.mock('../../../../lib/diseno/colaboracion/readers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/diseno/colaboracion/readers')>()),
  readCanComment: mocks.readCanComment,
}));
vi.mock('../../../../lib/diseno/colaboracion/act', () => ({ runColaboracionAct: mocks.runColaboracionAct }));

import {
  GROUND_DISPATCH_BUDGET_MS,
  GROUND_DISPATCH_DEADLINE_MS,
  GROUND_DISPATCH_LIMIT,
  GROUND_REQUEST_DEADLINE_MS,
} from '../../../../lib/diseno/ground/act';
import { holdDisenoAnswer } from '../../../../lib/diseno/notices/afterAct';
import promesasHandler, { config as promesasConfig } from '../../../../pages/api/diseno/cursos/[id]/promesas';
import promesaHandler, { config as promesaConfig } from '../../../../pages/api/diseno/promesas/[id]';
import actoHandler, { config as actoConfig } from '../../../../pages/api/diseno/promesas/[id]/acto';
import contraparteHandler, { config as contraparteConfig } from '../../../../pages/api/diseno/cursos/[id]/contraparte';
import colegioHandler, { config as colegioConfig } from '../../../../pages/api/diseno/contrapartes/[schoolId]';
import personasHandler, { config as personasConfig } from '../../../../pages/api/diseno/cursos/[id]/personas';
import quitarHandler, { config as quitarConfig } from '../../../../pages/api/diseno/cursos/[id]/personas/[personId]';
import comentariosHandler, { config as comentariosConfig } from '../../../../pages/api/diseno/cursos/[id]/comentarios';

type ActualAfterAct = typeof import('../../../../lib/diseno/notices/afterAct');
const actual = () => vi.importActual<ActualAfterAct>('../../../../lib/diseno/notices/afterAct');

const SERVICE = { service: true };
const SESSION = { rpc: vi.fn(async () => ({ data: null, error: null })) };
const USER = '99999999-8888-4777-8666-555555555555';
const D = '11111111-2222-4333-8444-555555555555';
const P = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const PERSON = '12121212-3434-4565-8787-909090909090';

let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceRoleClient.mockReturnValue(SERVICE);
  mocks.newDispatchOwner.mockReturnValue('local:act:owner');
  mocks.dispatchDisenoNotices.mockResolvedValue({ claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 });
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  errorLog.mockRestore();
});

describe('sendDisenoNoticesNow: what the ground acts do after a successful act', () => {
  it('one dispatcher run with the service client, the ground\'s limit and budget, then it returns', async () => {
    const { sendDisenoNoticesNow } = await actual();
    await sendDisenoNoticesNow(Date.now() + GROUND_REQUEST_DEADLINE_MS);
    expect(mocks.createServiceRoleClient).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchDisenoNotices).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchDisenoNotices).toHaveBeenCalledWith(SERVICE, {
      owner: 'local:act:owner',
      limit: GROUND_DISPATCH_LIMIT,
      budgetMs: GROUND_DISPATCH_BUDGET_MS,
    });
    expect(GROUND_DISPATCH_LIMIT).toBe(25);
    expect(GROUND_DISPATCH_BUDGET_MS).toBe(20_000);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('a failed sending never throws and logs a step name only', async () => {
    const { sendDisenoNoticesNow } = await actual();
    mocks.dispatchDisenoNotices.mockRejectedValue(Object.assign(new Error('secreto: ana@ejemplo.test'), { code: '42501' }));
    await expect(sendDisenoNoticesNow(Date.now() + GROUND_REQUEST_DEADLINE_MS)).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('[diseno-notices-now] step failed', { step: 'dispatch' });

    errorLog.mockClear();
    mocks.createServiceRoleClient.mockImplementation(() => {
      throw new Error('no service key');
    });
    await expect(sendDisenoNoticesNow(Date.now() + GROUND_REQUEST_DEADLINE_MS)).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith('[diseno-notices-now] step failed', { step: 'dispatch' });
    expect(JSON.stringify(errorLog.mock.calls)).not.toMatch(/ana@|secreto|service key/);
  });

  it('the wait is bounded by the ground\'s deadline: a sending that never settles is left to the ledger', async () => {
    vi.useFakeTimers();
    const { sendDisenoNoticesNow } = await actual();
    mocks.dispatchDisenoNotices.mockReturnValue(new Promise(() => undefined));
    let done = false;
    const waiting = sendDisenoNoticesNow(Date.now() + GROUND_REQUEST_DEADLINE_MS).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(GROUND_DISPATCH_DEADLINE_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
    expect(GROUND_DISPATCH_DEADLINE_MS).toBe(25_000);
    expect(errorLog).toHaveBeenCalledWith('[diseno-notices-now] step failed', { step: 'deadline' });
  });

  it('the wait never passes the request\'s own deadline', async () => {
    vi.useFakeTimers();
    const { sendDisenoNoticesNow } = await actual();
    mocks.dispatchDisenoNotices.mockReturnValue(new Promise(() => undefined));
    let done = false;
    const waiting = sendDisenoNoticesNow(Date.now() + 3_000).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(2_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
  });

  it('with no time left nothing is started (the hourly job sends it whole)', async () => {
    const { sendDisenoNoticesNow } = await actual();
    for (const deadline of [Date.now() - 1, Date.now(), Number.NaN, Number.POSITIVE_INFINITY * -1]) {
      await sendDisenoNoticesNow(deadline);
    }
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
    expect(mocks.dispatchDisenoNotices).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith('[diseno-notices-now] step failed', { step: 'no_time' });
  });

  it('a sending that fails after it was abandoned is not logged again and is never an unhandled rejection', async () => {
    vi.useFakeTimers();
    const { sendDisenoNoticesNow } = await actual();
    let fail: (e: unknown) => void = () => undefined;
    mocks.dispatchDisenoNotices.mockReturnValue(new Promise((_resolve, reject) => {
      fail = reject;
    }));
    const waiting = sendDisenoNoticesNow(Date.now() + GROUND_REQUEST_DEADLINE_MS);
    await vi.advanceTimersByTimeAsync(GROUND_DISPATCH_DEADLINE_MS);
    await waiting;
    expect(errorLog).toHaveBeenCalledTimes(1);
    fail(new Error('late'));
    await vi.advanceTimersByTimeAsync(0);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });
});

describe('holdDisenoAnswer: an act module\'s answer kept until the sending is over', () => {
  it('keeps a success, sends it exactly once, as written; headers pass through at once', () => {
    const { res } = createMocks();
    const status = vi.spyOn(res, 'status');
    const json = vi.spyOn(res, 'json');
    const held = holdDisenoAnswer(res as unknown as NextApiResponse);
    expect(held.res).not.toBe(res);
    expect(held.res.setHeader('X-Prueba', 'si')).toBe(held.res);
    expect(held.res.status(201)).toBe(held.res);
    held.res.json({ ok: true, id: P });
    expect(res._isEndCalled()).toBe(false);
    expect(status).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
    expect(res.getHeader('X-Prueba')).toBe('si');
    expect(held.res.getHeader('X-Prueba')).toBe('si');
    expect(held.res.hasHeader('X-Prueba')).toBe(true);
    held.res.removeHeader('X-Prueba');
    expect(res.getHeader('X-Prueba')).toBeUndefined();
    expect(held.succeeded()).toBe(true);
    held.send();
    held.send();
    expect(status).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledTimes(1);
    expect(json).toHaveBeenCalledWith({ ok: true, id: P });
    expect(res._getStatusCode()).toBe(201);
    expect(res._getJSONData()).toEqual({ ok: true, id: P });
  });

  it('a json with no status is a 200, as on the real response', () => {
    const { res } = createMocks();
    const held = holdDisenoAnswer(res as unknown as NextApiResponse);
    held.res.json({ ok: true });
    expect(held.succeeded()).toBe(true);
    held.send();
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toEqual({ ok: true });
  });

  it('a member of the response the held answer does not carry fails loudly, and nothing leaves', () => {
    const { res } = createMocks();
    const held = holdDisenoAnswer(res as unknown as NextApiResponse);
    expect(() => held.res.end()).toThrow(TypeError);
    expect(() => held.res.send('texto')).toThrow(TypeError);
    expect(res._isEndCalled()).toBe(false);
    expect(held.succeeded()).toBe(false);
  });

  it.each([400, 404, 409, 500])('a %s answer is not a success, and is sent as written', (status) => {
    const { res } = createMocks();
    const held = holdDisenoAnswer(res as unknown as NextApiResponse);
    held.res.status(status).json({ error: 'Frase inventada.' });
    expect(held.succeeded()).toBe(false);
    held.send();
    expect(res._getStatusCode()).toBe(status);
    expect(res._getJSONData()).toEqual({ error: 'Frase inventada.' });
  });

  it('no answer written: not a success, and nothing is sent', () => {
    const { res } = createMocks();
    const held = holdDisenoAnswer(res as unknown as NextApiResponse);
    expect(held.succeeded()).toBe(false);
    held.send();
    expect(res._isEndCalled()).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// The writing routes.
// ---------------------------------------------------------------------------------------------------------------

type Handler = (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>;

interface RouteCase {
  name: string;
  handler: Handler;
  config: { maxDuration: number };
  method: string;
  query: Record<string, string>;
  body: unknown;
  /** The act succeeds; the answer it gives. */
  success: () => { status: number; body: unknown };
  /** The database refuses the act. */
  refusal: () => void;
  /** The door before the act says no (none for the remove route, which has no door). */
  door?: () => void;
}

const refuseModule = (status: number, code: string) => (res: NextApiResponse) => {
  res.status(status).json({ error: 'Frase inventada.', code });
};

function promesaWorld() {
  mocks.parseCreateBody.mockReturnValue({ ok: true, value: {} });
  mocks.parseSaveBody.mockReturnValue({ ok: true, value: { expectedState: 'borrador', expectedRevision: 1, fields: {} } });
  mocks.parseRouteAct.mockReturnValue('aceptar');
  mocks.parseActBody.mockReturnValue({ ok: true, value: { act: 'aceptar', payload: {} } });
  mocks.readPromesaForm.mockResolvedValue({ kind: 'ok', answer: { contraparte: { status: 'assigned' } } });
  mocks.readPromesaView.mockResolvedValue({
    kind: 'ok',
    answer: {
      diseno_id: D,
      caller: { is_realizador: true, is_contraparte: true, is_provider: false },
      proponer_bloqueado: null,
    },
  });
}

function promesaRefusal(writer: typeof mocks.runPromesaSave) {
  writer.mockImplementation(async (res: NextApiResponse) => {
    res.status(409).json({ error: 'Frase inventada.', code: 'stale' });
    return null;
  });
}

const SAVED = { promesa_id: P, revision: 2 };
const ACTED = { promesa_id: P, state: 'prometida', proposal_round: 1, terms_id: P, revision: 3, deleted: false };

const ROUTES: RouteCase[] = [
  {
    name: 'POST /api/diseno/cursos/[id]/promesas (a new draft; event 21 to the directivos when no contraparte)',
    handler: promesasHandler as Handler,
    config: promesasConfig,
    method: 'POST',
    query: { id: D },
    body: { fields: {} },
    success: () => {
      mocks.runPromesaSave.mockResolvedValue({ promesa_id: P, revision: 1 });
      return { status: 201, body: { promesa_id: P, revision: 1 } };
    },
    refusal: () => promesaRefusal(mocks.runPromesaSave),
    door: () => mocks.readPromesaForm.mockResolvedValue({ kind: 'not_found' }),
  },
  {
    name: 'PUT /api/diseno/promesas/[id] (a save)',
    handler: promesaHandler as Handler,
    config: promesaConfig,
    method: 'PUT',
    query: { id: P },
    body: {},
    success: () => {
      mocks.runPromesaSave.mockResolvedValue(SAVED);
      return { status: 200, body: SAVED };
    },
    refusal: () => promesaRefusal(mocks.runPromesaSave),
    door: () => mocks.readPromesaView.mockResolvedValue({ kind: 'not_found' }),
  },
  {
    name: 'POST /api/diseno/promesas/[id]/acto (events 6, 7, 8, 9, 10, 17)',
    handler: actoHandler as Handler,
    config: actoConfig,
    method: 'POST',
    query: { id: P },
    body: { act: 'aceptar' },
    success: () => {
      mocks.runPromesaAct.mockResolvedValue(ACTED);
      return { status: 200, body: ACTED };
    },
    refusal: () => promesaRefusal(mocks.runPromesaAct),
    door: () => mocks.readPromesaView.mockResolvedValue({ kind: 'not_found' }),
  },
  {
    name: 'POST /api/diseno/cursos/[id]/contraparte (a choice: event 6 to a new contraparte of a waiting proposal)',
    handler: contraparteHandler as Handler,
    config: contraparteConfig,
    method: 'POST',
    query: { id: D },
    body: { personId: PERSON },
    success: () => {
      const answer = { diseno_id: D, contraparte_id: PERSON, contraparte_name: 'Lucía Mena' };
      mocks.runContraparteAct.mockImplementation(async (res: NextApiResponse) => {
        res.status(200).json(answer);
      });
      return { status: 200, body: answer };
    },
    refusal: () => mocks.runContraparteAct.mockImplementation(refuseModule(409, 'already_chosen')),
    door: () => mocks.readIsACargo.mockResolvedValue('no'),
  },
  {
    name: 'POST /api/diseno/contrapartes/[schoolId] (an assignment: event 21)',
    handler: colegioHandler as Handler,
    config: colegioConfig,
    method: 'POST',
    query: { schoolId: '7' },
    body: { realizadorId: USER, contraparteId: PERSON },
    success: () => {
      const answer = { ok: true, assignment_id: P };
      mocks.runContraparteAct.mockImplementation(async (res: NextApiResponse) => {
        res.status(200).json(answer);
      });
      return { status: 200, body: answer };
    },
    refusal: () => mocks.runContraparteAct.mockImplementation(refuseModule(400, 'person_not_eligible')),
    door: () => mocks.readNameableContrapartes.mockResolvedValue({ kind: 'not_found' }),
  },
  {
    name: 'POST /api/diseno/cursos/[id]/personas (people added: event 4)',
    handler: personasHandler as Handler,
    config: personasConfig,
    method: 'POST',
    query: { id: D },
    body: { personIds: [PERSON] },
    success: () => {
      const answer = { diseno_id: D, added: [PERSON], skipped: [] };
      mocks.runColaboracionAct.mockImplementation(async (res: NextApiResponse) => {
        res.status(200).json(answer);
      });
      return { status: 200, body: answer };
    },
    refusal: () => mocks.runColaboracionAct.mockImplementation(refuseModule(400, 'person_not_eligible')),
    door: () => mocks.readIsACargo.mockResolvedValue('no'),
  },
  {
    name: 'DELETE /api/diseno/cursos/[id]/personas/[personId] (a person removed: event 4)',
    handler: quitarHandler as Handler,
    config: quitarConfig,
    method: 'DELETE',
    query: { id: D, personId: PERSON },
    body: undefined,
    success: () => {
      const answer = { diseno_id: D, person_id: PERSON, removal: 'removed' };
      mocks.runColaboracionAct.mockImplementation(async (res: NextApiResponse) => {
        res.status(200).json(answer);
      });
      return { status: 200, body: answer };
    },
    refusal: () => mocks.runColaboracionAct.mockImplementation(refuseModule(404, 'not_found')),
  },
  {
    name: 'POST /api/diseno/cursos/[id]/comentarios (a comment: event 5)',
    handler: comentariosHandler as Handler,
    config: comentariosConfig,
    method: 'POST',
    query: { id: D },
    body: { body: 'Un comentario inventado' },
    success: () => {
      const answer = { comment_id: P };
      mocks.runColaboracionAct.mockImplementation(async (res: NextApiResponse) => {
        res.status(200).json(answer);
      });
      return { status: 200, body: answer };
    },
    refusal: () => mocks.runColaboracionAct.mockImplementation(refuseModule(400, 'invalid_reply')),
    door: () => mocks.readCanComment.mockResolvedValue('no'),
  },
];

async function call(route: RouteCase) {
  const { req, res } = createMocks({ method: route.method as 'POST', query: route.query, body: route.body as any });
  await route.handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);
  return { status: res._getStatusCode(), body: res._isEndCalled() ? res._getJSONData() : undefined, res };
}

describe('every writing route of release 3 sends once after a successful act, before its answer', () => {
  beforeEach(() => {
    mocks.requireVerifiedCaller.mockResolvedValue({ user: { id: USER } });
    mocks.createApiSupabaseClient.mockResolvedValue(SESSION);
    mocks.tellWaitingAfterSave.mockResolvedValue({ kind: 'ok', written: 0 });
    mocks.readIsACargo.mockResolvedValue('yes');
    mocks.resolveYear.mockResolvedValue(2027);
    mocks.readNameableContrapartes.mockResolvedValue({ kind: 'ok', answer: [] });
    mocks.readCanComment.mockResolvedValue('yes');
    mocks.sendDisenoNoticesNow.mockResolvedValue(undefined);
    promesaWorld();
  });

  it.each(ROUTES.map((r) => [r.name, r] as const))('%s: success', async (_name, route) => {
    const expected = route.success();
    let answeredBeforeSending: boolean | null = null;
    const started = Date.now();
    const { req, res } = createMocks({ method: route.method as 'POST', query: route.query, body: route.body as any });
    mocks.sendDisenoNoticesNow.mockImplementation(async () => {
      answeredBeforeSending = res._isEndCalled();
    });
    await route.handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);

    expect(res._getStatusCode()).toBe(expected.status);
    expect(res._getJSONData()).toEqual(expected.body);
    expect(mocks.sendDisenoNoticesNow).toHaveBeenCalledTimes(1);
    expect(answeredBeforeSending).toBe(false);
    // The request's deadline, read at the route's first line (55 seconds), within the host's 60.
    const [deadline] = mocks.sendDisenoNoticesNow.mock.calls[0];
    expect(deadline).toBeGreaterThanOrEqual(started + GROUND_REQUEST_DEADLINE_MS);
    expect(deadline).toBeLessThanOrEqual(Date.now() + GROUND_REQUEST_DEADLINE_MS);
    expect(route.config).toEqual({ maxDuration: 60 });
  });

  it.each(ROUTES.map((r) => [r.name, r] as const))('%s: a refused act sends nothing', async (_name, route) => {
    route.refusal();
    const { status, body } = await call(route);
    expect(status).toBeGreaterThanOrEqual(400);
    expect(body).toMatchObject({ error: 'Frase inventada.' });
    expect(mocks.sendDisenoNoticesNow).not.toHaveBeenCalled();
  });

  it.each(ROUTES.filter((r) => r.door).map((r) => [r.name, r] as const))('%s: a closed door sends nothing', async (_name, route) => {
    route.success();
    route.door!();
    const { status } = await call(route);
    expect(status).toBe(404);
    expect(mocks.sendDisenoNoticesNow).not.toHaveBeenCalled();
    expect(mocks.runPromesaSave).not.toHaveBeenCalled();
    expect(mocks.runPromesaAct).not.toHaveBeenCalled();
    expect(mocks.runContraparteAct).not.toHaveBeenCalled();
    expect(mocks.runColaboracionAct).not.toHaveBeenCalled();
  });

  it.each(ROUTES.map((r) => [r.name, r] as const))('%s: a failed sending does not change the answer', async (_name, route) => {
    const expected = route.success();
    const real = await actual();
    mocks.sendDisenoNoticesNow.mockImplementation(real.sendDisenoNoticesNow);
    mocks.dispatchDisenoNotices.mockRejectedValue(new Error('ledger down'));
    const { status, body } = await call(route);
    expect(status).toBe(expected.status);
    expect(body).toEqual(expected.body);
    expect(mocks.dispatchDisenoNotices).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('[diseno-notices-now] step failed', { step: 'dispatch' });
  });

  it('a route that only reads (GET) sends nothing', async () => {
    const reads: Array<[Handler, Record<string, string>]> = [
      [contraparteHandler as Handler, { id: D }],
      [personasHandler as Handler, { id: D }],
      [comentariosHandler as Handler, { id: D }],
      [promesaHandler as Handler, { id: P }],
    ];
    for (const [handler, query] of reads) {
      const { req, res } = createMocks({ method: 'GET', query });
      await handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);
    }
    expect(mocks.sendDisenoNoticesNow).not.toHaveBeenCalled();
  });
});
