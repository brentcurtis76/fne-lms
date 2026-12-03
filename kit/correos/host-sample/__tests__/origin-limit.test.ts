// @vitest-environment node
/**
 * The public routes' limiter (`origin-limit.ts`): the origin is the socket's address unless trusted proxies are
 * named, a forged `X-Forwarded-For` or `X-Real-IP` never gets a visitor past the limit, and with N trusted proxies
 * only the N-th entry from the right counts. Addresses are documentation ranges (192.0.2.x, 198.51.100.x,
 * 203.0.113.x).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { originLimiter, originOf, trustedProxyHops, TRUSTED_PROXY_HOPS_ENV } from '../origin-limit';

const LIMIT = { limit: 5, windowMs: 60_000 };

function request(socketAddress: string, headers: Record<string, string | string[]> = {}): NextApiRequest {
  return { headers, socket: { remoteAddress: socketAddress } } as unknown as NextApiRequest;
}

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

/** Runs `count` requests through one limiter; returns how many were let through. */
function letThrough(allow: ReturnType<typeof originLimiter>, requests: NextApiRequest[]): number {
  return requests.filter((req) => allow(req, response().res)).length;
}

const savedHops = process.env[TRUSTED_PROXY_HOPS_ENV];
afterEach(() => {
  if (savedHops === undefined) delete process.env[TRUSTED_PROXY_HOPS_ENV];
  else process.env[TRUSTED_PROXY_HOPS_ENV] = savedHops;
});

describe('the trusted-proxy setting', () => {
  it('unset, empty, 0, not a whole number or too large: no proxy is trusted', () => {
    for (const value of [undefined, '', ' ', '0', '00', '-1', '1.5', 'uno', '1e1', '11', '99', '0x1']) {
      expect(trustedProxyHops(value)).toBe(0);
    }
  });

  it('a whole number from 1 to 10 is that many proxies', () => {
    expect(trustedProxyHops('1')).toBe(1);
    expect(trustedProxyHops(' 2 ')).toBe(2);
    expect(trustedProxyHops('10')).toBe(10);
  });
});

describe('the origin of a request', () => {
  it('without trusted proxies: the socket address, whatever the headers say', () => {
    const req = request('192.0.2.10', { 'x-forwarded-for': '203.0.113.7', 'x-real-ip': '198.51.100.9' });
    expect(originOf(req, 0)).toBe('192.0.2.10');
  });

  it('X-Real-IP is never read, not even with trusted proxies', () => {
    expect(originOf(request('192.0.2.10', { 'x-real-ip': '198.51.100.9' }), 1)).toBe('192.0.2.10');
  });

  it('with 1 trusted proxy: the rightmost X-Forwarded-For entry; a forged left part changes nothing', () => {
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': '203.0.113.7' }), 1)).toBe('203.0.113.7');
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': '198.51.100.1, 198.51.100.2, 203.0.113.7' }), 1)).toBe('203.0.113.7');
  });

  it('with 2 trusted proxies: the second entry from the right', () => {
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': '198.51.100.1, 203.0.113.7, 192.0.2.99' }), 2)).toBe('203.0.113.7');
  });

  it('a header shorter than the trusted proxies, missing, or with an empty entry there: the socket address', () => {
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': '203.0.113.7' }), 2)).toBe('192.0.2.10');
    expect(originOf(request('192.0.2.10'), 1)).toBe('192.0.2.10');
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': '203.0.113.7, ' }), 1)).toBe('192.0.2.10');
  });

  it('several header lines are read as one list', () => {
    expect(originOf(request('192.0.2.10', { 'x-forwarded-for': ['198.51.100.1', '203.0.113.7'] }), 1)).toBe('203.0.113.7');
  });
});

describe('the limiter', () => {
  it('with trust off (the default), rotating X-Forwarded-For and X-Real-IP does not get past the limit', () => {
    delete process.env[TRUSTED_PROXY_HOPS_ENV];
    const allow = originLimiter(LIMIT);
    const forged = Array.from({ length: 20 }, (_, i) => request('192.0.2.10', { 'x-forwarded-for': `198.51.100.${i + 1}`, 'x-real-ip': `203.0.113.${i + 1}` }));
    expect(letThrough(allow, forged)).toBe(5);
  });

  it('over the limit: 429 with Retry-After, and another socket address still gets through', () => {
    const allow = originLimiter(LIMIT, 0, () => 1_000);
    for (let i = 0; i < 5; i += 1) expect(allow(request('192.0.2.10'), response().res)).toBe(true);
    const { res, sent } = response();
    expect(allow(request('192.0.2.10'), res)).toBe(false);
    expect(sent.status).toBe(429);
    expect(sent.headers['Retry-After']).toBe(60);
    expect(sent.body).toEqual({ ok: false, error: 'too_many' });
    expect(allow(request('192.0.2.11'), response().res)).toBe(true);
  });

  it('with 1 trusted proxy (from the setting): a forged left part does not get past the limit', () => {
    process.env[TRUSTED_PROXY_HOPS_ENV] = '1';
    const allow = originLimiter(LIMIT);
    // Every request arrives through the same proxy (one socket address); the proxy appended the visitor's real address.
    const forged = Array.from({ length: 20 }, (_, i) => request('192.0.2.1', { 'x-forwarded-for': `198.51.100.${i + 1}, 203.0.113.7` }));
    expect(letThrough(allow, forged)).toBe(5);
    // A different visitor behind the same proxy has its own count.
    expect(allow(request('192.0.2.1', { 'x-forwarded-for': '203.0.113.8' }), response().res)).toBe(true);
  });

  it('a new window starts after the old one ends', () => {
    let clock = 0;
    const allow = originLimiter(LIMIT, 0, () => clock);
    for (let i = 0; i < 5; i += 1) allow(request('192.0.2.10'), response().res);
    expect(allow(request('192.0.2.10'), response().res)).toBe(false);
    clock = 60_001;
    expect(allow(request('192.0.2.10'), response().res)).toBe(true);
  });
});
