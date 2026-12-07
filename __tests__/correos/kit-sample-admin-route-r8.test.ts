// @vitest-environment node
/**
 * Release 8, part 8f2: the kit's SAMPLE admin route helper (`kit/correos/host-sample/admin-route.ts`) serves the
 * live preview's limit as GENERA's does (8d1): `LIVE_PREVIEW_LIMIT` has GENERA's numbers; with
 * `{ limit: LIVE_PREVIEW_LIMIT }` 120 requests a minute of one admin reach the handler and the 121st is answered
 * 429 `{ error, retryAfter }` with `Retry-After` (GENERA's words); one admin does not use up another's allowance;
 * a visitor (401) and a non-admin (403) are refused before the limit is counted; a route without the option has
 * no limit.
 *
 * The sample is written for its place in a built kit (`lib/correos-host/`), so its one value import of the core
 * (`../correos/messages`) does not resolve inside this repository; it is mapped to GENERA's own
 * `lib/correos/messages.ts` here (the kit copies exactly that file), as `kit-host-outbox.test.ts` does. The admin
 * check and the database client are fakes. Ids are invented.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const identity = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));

vi.mock('../correos/messages', async () => await import('../../lib/correos/messages'));
vi.mock('../../kit/correos/host-sample/host', () => ({ identify: vi.fn(async () => identity.current) }));
vi.mock('../../kit/correos/host-sample/db', () => ({ createServiceRoleClient: vi.fn(() => ({})) }));

import { correosAdminRoute, LIVE_PREVIEW_LIMIT } from '../../kit/correos/host-sample/admin-route';
import { ADMIN_LIMIT_MESSAGE } from '../../kit/correos/host-sample/origin-limit';
import { LIVE_PREVIEW_LIMIT as GENERA_LIVE_PREVIEW_LIMIT } from '../../lib/correos-host/admin-route';

const ADMIN_A = { kind: 'admin', adminId: '00000000-0000-4000-8000-00000000000a', email: 'admin-a@example.com' };
const ADMIN_B = { kind: 'admin', adminId: '00000000-0000-4000-8000-00000000000b', email: 'admin-b@example.com' };

function response() {
  const sent: { status?: number; headers: Record<string, unknown>; body?: unknown } = { headers: {} };
  const res = {
    headersSent: false,
    setHeader(name: string, value: unknown) {
      sent.headers[name] = value;
      return res;
    },
    status(code: number) {
      sent.status = code;
      return res;
    },
    json(body: unknown) {
      sent.body = body;
      res.headersSent = true;
      return res;
    },
  };
  return { res: res as unknown as NextApiResponse, sent };
}

/** Every request comes from the same network address: only the signed-in admin tells them apart. */
const post = () => ({ method: 'POST', headers: {}, socket: { remoteAddress: '192.0.2.10' } }) as unknown as NextApiRequest;

/** A route like the live preview: the sample helper with the live preview's limit; counts the handler's runs. */
function liveRoute() {
  const runs = { count: 0 };
  const handler = correosAdminRoute(
    'campanas/vista-previa-viva',
    {
      async POST(_req, res) {
        runs.count += 1;
        return res.status(200).json({ ok: true });
      },
    },
    { limit: LIVE_PREVIEW_LIMIT }
  );
  return { handler, runs };
}

async function call(handler: ReturnType<typeof correosAdminRoute>, who: Record<string, unknown> | null) {
  identity.current = who;
  const { res, sent } = response();
  await handler(post(), res);
  return sent;
}

beforeEach(() => {
  identity.current = null;
});

describe("the sample host's admin route helper with the live preview's limit", () => {
  it("has GENERA's numbers: 120 a minute", () => {
    expect(LIVE_PREVIEW_LIMIT).toEqual(GENERA_LIVE_PREVIEW_LIMIT);
    expect(LIVE_PREVIEW_LIMIT).toEqual({ limit: 120, windowMs: 60_000 });
    expect(Object.isFrozen(LIVE_PREVIEW_LIMIT)).toBe(true);
  });

  it('lets 120 requests of one admin through; the 121st is 429 with Retry-After, and the handler does not run', async () => {
    const { handler, runs } = liveRoute();
    for (let i = 0; i < 120; i += 1) expect((await call(handler, ADMIN_A)).status).toBe(200);
    const refused = await call(handler, ADMIN_A);
    expect(refused.status).toBe(429);
    // GENERA's limiter answers with these words (lib/rateLimit.ts); the sample's are the same.
    expect(ADMIN_LIMIT_MESSAGE).toBe('Demasiadas solicitudes. Por favor, intente de nuevo más tarde.');
    expect(refused.body).toEqual({ error: ADMIN_LIMIT_MESSAGE, retryAfter: expect.any(Number) });
    const retryAfter = (refused.body as { retryAfter: number }).retryAfter;
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(refused.headers['Retry-After']).toBe(retryAfter);
    expect(refused.headers['Cache-Control']).toBe('no-store');
    expect(runs.count).toBe(120);
  });

  it("one admin does not use up another admin's allowance (same network address)", async () => {
    const { handler, runs } = liveRoute();
    for (let i = 0; i < 121; i += 1) await call(handler, ADMIN_A);
    expect((await call(handler, ADMIN_A)).status).toBe(429);
    for (let i = 0; i < 120; i += 1) expect((await call(handler, ADMIN_B)).status).toBe(200);
    expect((await call(handler, ADMIN_B)).status).toBe(429);
    expect(runs.count).toBe(240);
  });

  it("a visitor (401) and a non-admin (403) are refused before the limit is counted, and use up nobody's allowance", async () => {
    const { handler, runs } = liveRoute();
    for (let i = 0; i < 130; i += 1) {
      const visitor = await call(handler, { kind: 'refused', reason: 'not_signed_in' });
      expect([visitor.status, visitor.body]).toEqual([401, { error: 'Debes iniciar sesión' }]);
      const other = await call(handler, { kind: 'refused', reason: 'not_admin' });
      expect([other.status, other.body]).toEqual([403, { error: 'Solo administradores' }]);
    }
    for (let i = 0; i < 120; i += 1) expect((await call(handler, ADMIN_A)).status).toBe(200);
    expect(runs.count).toBe(120);
  });

  it('a route without the option has no limit', async () => {
    let runs = 0;
    const handler = correosAdminRoute('campanas', {
      async POST(_req, res) {
        runs += 1;
        return res.status(200).json({ ok: true });
      },
    });
    for (let i = 0; i < 200; i += 1) expect((await call(handler, ADMIN_A)).status).toBe(200);
    expect(runs).toBe(200);
  });
});
