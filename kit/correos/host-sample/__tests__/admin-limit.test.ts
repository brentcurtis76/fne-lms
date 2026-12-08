// @vitest-environment node
/**
 * Release 8: the admin routes' limiter (`adminLimiter` in `origin-limit.ts`), with the live preview's numbers
 * (`LIVE_PREVIEW_LIMIT` in `admin-route.ts`: 120 requests a minute). `admin-route.ts` calls it after the admin check
 * with the key `correos-<route>:<admin id>`. Here: 120 requests of one admin go through, the 121st is answered 429
 * `{ error, retryAfter }` with `Retry-After`; one admin does not use up another's allowance; a new minute starts a
 * new allowance. Ids are invented. (How the admin route wires it in, visitors and non-admins included, is tested in
 * the source repository, where the route's own imports can be stood in for.)
 */
import { describe, expect, it } from 'vitest';
import type { NextApiResponse } from 'next';
import { ADMIN_LIMIT_MESSAGE, adminLimiter } from '../origin-limit';

/** The live preview's numbers, as `LIVE_PREVIEW_LIMIT` names them. */
const LIVE = { limit: 120, windowMs: 60_000 };
const ROUTE = 'correos-campanas/vista-previa-viva';
const ADMIN_A = `${ROUTE}:00000000-0000-4000-8000-00000000000a`;
const ADMIN_B = `${ROUTE}:00000000-0000-4000-8000-00000000000b`;

function response() {
  const sent: { status?: number; headers: Record<string, unknown>; body?: unknown } = { headers: {} };
  const res = {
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
      return res;
    },
  };
  return { res: res as unknown as NextApiResponse, sent };
}

/** How many of `count` requests under `key` are let through (nothing is sent for those). */
function letThrough(allow: ReturnType<typeof adminLimiter>, key: string, count: number): number {
  let passed = 0;
  for (let i = 0; i < count; i += 1) {
    const { res, sent } = response();
    if (allow(key, res)) {
      passed += 1;
      expect(sent.status).toBeUndefined();
    }
  }
  return passed;
}

describe('the admin limiter with the live preview numbers', () => {
  it('lets 120 requests of one admin through in a minute; the 121st is 429 with the message and Retry-After', () => {
    let now = 1_000_000;
    const allow = adminLimiter(LIVE, () => now);
    expect(letThrough(allow, ADMIN_A, 120)).toBe(120);
    now += 15_000;
    const { res, sent } = response();
    expect(allow(ADMIN_A, res)).toBe(false);
    expect(sent.status).toBe(429);
    expect(sent.body).toEqual({ error: ADMIN_LIMIT_MESSAGE, retryAfter: 45 });
    expect(sent.headers['Retry-After']).toBe(45);
  });

  it("one admin does not use up another admin's allowance", () => {
    const now = 1_000_000;
    const allow = adminLimiter(LIVE, () => now);
    expect(letThrough(allow, ADMIN_A, 130)).toBe(120);
    expect(letThrough(allow, ADMIN_B, 130)).toBe(120);
    expect(letThrough(allow, ADMIN_A, 1)).toBe(0);
  });

  it('the same admin on another route has an allowance of its own', () => {
    const allow = adminLimiter(LIVE, () => 1_000_000);
    expect(letThrough(allow, ADMIN_A, 121)).toBe(120);
    expect(letThrough(allow, 'correos-campanas:00000000-0000-4000-8000-00000000000a', 5)).toBe(5);
  });

  it('a new minute starts a new allowance; Retry-After is at least one second', () => {
    let now = 1_000_000;
    const allow = adminLimiter(LIVE, () => now);
    expect(letThrough(allow, ADMIN_A, 121)).toBe(120);
    now += 59_999;
    const { res, sent } = response();
    expect(allow(ADMIN_A, res)).toBe(false);
    expect(sent.headers['Retry-After']).toBe(1);
    now += 2;
    expect(letThrough(allow, ADMIN_A, 120)).toBe(120);
  });
});
