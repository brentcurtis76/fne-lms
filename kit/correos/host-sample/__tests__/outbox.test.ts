// @vitest-environment node
/**
 * The sample host's test outbox (`outbox.ts`): active only outside production, and when it is asked for in
 * production the answer is `refused` (send nothing), never a quiet fall-through to the mail service.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureOutboundEmail, mailDelivery, outboxPath } from '../outbox';

const NAMES = ['E2E_MAIL_OUTBOX', 'NODE_ENV', 'VERCEL', 'VERCEL_ENV'] as const;
/** process.env, writable (NODE_ENV is read-only in Next's types). */
const env = process.env as Record<string, string | undefined>;
const saved: Record<string, string | undefined> = {};
let dir: string;

beforeEach(() => {
  for (const name of NAMES) saved[name] = env[name];
  for (const name of NAMES) delete env[name];
  env.NODE_ENV = 'test';
  dir = mkdtempSync(join(tmpdir(), 'correos-outbox-'));
});

afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete env[name];
    else env[name] = saved[name];
  }
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('the test outbox', () => {
  it('not asked for: the mail service (provider), no outbox', () => {
    expect(mailDelivery()).toEqual({ kind: 'provider' });
    expect(outboxPath()).toBeNull();
  });

  it('asked for outside production: active, and a message is written as one JSON line', () => {
    const file = join(dir, 'outbox.jsonl');
    env.E2E_MAIL_OUTBOX = file;
    expect(mailDelivery()).toEqual({ kind: 'outbox', path: file });
    expect(captureOutboundEmail({ to: 'persona@example.org', subject: 'Hola', html: '<a href="https://example.org/?a=1&amp;b=2">x</a>' })).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8').trim())).toMatchObject({ to: 'persona@example.org', subject: 'Hola' });
  });

  it('asked for under each production signal: refused (send nothing), and nothing is written', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const file = join(dir, 'outbox.jsonl');
    for (const signal of [{ NODE_ENV: 'production' }, { VERCEL_ENV: 'production' }, { VERCEL: '1' }]) {
      for (const name of NAMES) delete env[name];
      env.NODE_ENV = 'test';
      Object.assign(env, signal);
      env.E2E_MAIL_OUTBOX = file;
      expect(mailDelivery()).toEqual({ kind: 'refused' });
      expect(outboxPath()).toBeNull();
      expect(captureOutboundEmail({ to: 'persona@example.org', subject: 'Hola', html: '' })).toBe(false);
    }
    expect(() => readFileSync(file)).toThrow();
    expect(error).toHaveBeenCalled();
  });
});
