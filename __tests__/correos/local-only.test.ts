// @vitest-environment node
/**
 * Release 5: the local-only guards of Correos. Nothing connects; the samples carry no password.
 *   - the proof scripts' shared guard (`scripts/correos/local-only.ts`);
 *   - send-back 1: the kit's browser tests' guard (`kit/correos/tests/e2e/local-only.ts`) and the environment the
 *     Playwright config builds with it; the kit tool `compare-schema.sh`, run for real with an empty PATH so that an
 *     accepted address stops at «psql is not installed» and never reaches a database.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guardSelfCheck, localDbParams, localStandOrExit } from '../../scripts/correos/local-only';
import {
  guardSelfCheck as e2eGuardSelfCheck,
  loadAppEnvFiles,
  localSupabaseOrigin,
  NEXT_DEV_ENV_FILES,
  removeDeploymentFlags,
  testRunEnvironmentOrThrow,
  testRunEnvironmentProblem,
  testServerEnvironment,
} from '../../kit/correos/tests/e2e/local-only';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the local-only guard of the Correos proof scripts', () => {
  it('the plain local stand address: its explicit fields', () => {
    expect(localDbParams('postgresql://postgres@127.0.0.1:57722/postgres')).toEqual({ host: '127.0.0.1', port: 57722, user: 'postgres', password: '', database: 'postgres' });
  });

  it('a query string, a fragment, another host, port or protocol: refused', () => {
    for (const url of [
      'postgresql://postgres@127.0.0.1:57722/postgres?host=otro.example.invalid&port=5432',
      'postgresql://postgres@127.0.0.1:57722/postgres?%68ost=otro.example.invalid',
      'postgresql://postgres@%31%32%37.0.0.1:57722/postgres',
      'postgresql://postgres@127.0.0.1:57722/postgres%3Fhost%3Dotro.example.invalid',
      'postgresql://postgres@127.0.0.1:57722/otra base',
      'postgresql://postgres@127.0.0.1:57722/postgres?',
      'postgresql://postgres@127.0.0.1:57722/postgres#x',
      'postgresql://postgres@otro.example.invalid:57722/postgres',
      'postgresql://postgres@127.0.0.1:5432/postgres',
      'mysql://postgres@127.0.0.1:57722/postgres',
      'postgresql://127.0.0.1:57722/postgres',
      'no es una dirección',
      undefined,
    ]) {
      expect(localDbParams(url)).toBeNull();
    }
  });

  it('the self-check passes without ending the process', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    guardSelfCheck();
    expect(exit).not.toHaveBeenCalled();
  });

  it('the stand check ends the process on any other API or database, and answers the fields on the stand', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stand = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:57721', SUPABASE_SERVICE_ROLE_KEY: 'clave-inventada', SUPABASE_DB_URL: 'postgresql://postgres@127.0.0.1:57722/postgres' };
    expect(localStandOrExit(stand, {}).db.port).toBe(57722);
    expect(() => localStandOrExit({ ...stand, SUPABASE_DB_URL: `${stand.SUPABASE_DB_URL}?host=otro.example.invalid` }, {})).toThrow('exit 2');
    expect(() => localStandOrExit({ ...stand, NEXT_PUBLIC_SUPABASE_URL: 'https://otro.example.invalid' }, {})).toThrow('exit 2');
    expect(() => localStandOrExit({ ...stand, SUPABASE_SERVICE_ROLE_KEY: '' }, {})).toThrow('exit 2');
    expect(exit).toHaveBeenCalledTimes(3);
  });

  it('the stand check ends the process while PGHOST, PGHOSTADDR or PGSERVICE is set', () => {
    vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stand = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:57721', SUPABASE_SERVICE_ROLE_KEY: 'clave-inventada', SUPABASE_DB_URL: 'postgresql://postgres@127.0.0.1:57722/postgres' };
    for (const name of ['PGHOST', 'PGHOSTADDR', 'PGSERVICE']) {
      expect(() => localStandOrExit(stand, { [name]: name === 'PGHOSTADDR' ? '192.0.2.1' : 'otro' })).toThrow('exit 2');
    }
  });
});

describe("the kit's browser tests: the local-only guard and the run's environment", () => {
  const local = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' };

  it('the guard refuses encoded hosts and parameters, and passes its self-check', () => {
    for (const address of ['http://127.0.0.1:54321/?%68ost=otro.example.org', 'http://%31%32%37.0.0.1:54321', 'http://127.0.0.1:54321/%2e%2e', 'http://127.0.0.1:54321?']) {
      expect(localSupabaseOrigin(address)).toBeNull();
    }
    expect(localSupabaseOrigin('http://localhost:54321')).toBe('http://localhost:54321');
    expect(() => e2eGuardSelfCheck()).not.toThrow();
  });

  it('refuses to start with a deployment flag or a Supabase that is not local, with a plain sentence', () => {
    expect(testRunEnvironmentProblem(local)).toBeNull();
    expect(testRunEnvironmentProblem({ ...local, NODE_ENV: 'development', VERCEL_ENV: 'preview' })).toBeNull();
    for (const [env, word] of [
      [{ ...local, VERCEL: '1' }, 'VERCEL is set'],
      [{ ...local, VERCEL: 'true' }, 'VERCEL is set'],
      [{ ...local, VERCEL_ENV: 'production' }, 'VERCEL_ENV is production'],
      [{ ...local, NODE_ENV: 'production' }, 'NODE_ENV is production'],
      [{ NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co' }, 'not a local Supabase'],
      [{}, 'not a local Supabase'],
    ] as [Record<string, string>, string][]) {
      expect(testRunEnvironmentProblem(env)).toContain(word);
      expect(() => testRunEnvironmentOrThrow(env)).toThrow(/^\[correos-e2e\] refusing to start: /);
    }
    expect(() => testRunEnvironmentOrThrow(local)).not.toThrow();
  });

  it("builds the app's environment: no deployment flag, NODE_ENV left to next dev, an empty Resend key, the outbox on", () => {
    const env = { ...local, RESEND_API_KEY: 're_real_looking_key', VERCEL_ENV: 'preview', VERCEL_URL: 'x.example.org', NODE_ENV: 'development', OTHER: 'kept' };
    const built = testServerEnvironment(env, { outbox: '/tmp/outbox.jsonl', siteUrl: 'http://localhost:3000', cronSecret: 'secreto-de-prueba' });
    expect(built).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      OTHER: 'kept',
      RESEND_API_KEY: '',
      CORREOS_TRUSTED_PROXY_HOPS: '1',
      E2E_MAIL_OUTBOX: '/tmp/outbox.jsonl',
      CORREOS_SITE_URL: 'http://localhost:3000',
      CRON_SECRET: 'secreto-de-prueba',
    });
    removeDeploymentFlags(env);
    expect(Object.keys(env).sort()).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'NODE_ENV', 'OTHER', 'RESEND_API_KEY']);
  });

  it("trusts exactly one proxy hop in the app's environment, whatever the env files say, so each test's own X-Forwarded-For origin counts", () => {
    const run = { outbox: '/tmp/outbox.jsonl', siteUrl: 'http://localhost:3460', cronSecret: 'secreto-de-prueba' };
    for (const hops of [undefined, '', '0', '2', '10']) {
      const env: Record<string, string | undefined> = { ...local, CORREOS_TRUSTED_PROXY_HOPS: hops };
      expect(testServerEnvironment(env, run).CORREOS_TRUSTED_PROXY_HOPS).toBe('1');
      // The runner's own environment is not changed.
      expect(env.CORREOS_TRUSTED_PROXY_HOPS).toBe(hops);
    }
  });

  it("reads the four env files next dev reads, in its order of precedence, never over a value already set", () => {
    expect(NEXT_DEV_ENV_FILES).toEqual(['.env.development.local', '.env.local', '.env.development', '.env']);
    const dir = mkdtempSync(join(tmpdir(), 'correos-e2e-env-'));
    try {
      expect(loadAppEnvFiles(dir, {})).toEqual([]);
      writeFileSync(join(dir, '.env'), 'A=from-env\nB=from-env\nC=from-env\nD=from-env\nE=from-env\n');
      writeFileSync(join(dir, '.env.development'), 'A=from-development\nB=from-development\nC=from-development\n');
      writeFileSync(join(dir, '.env.local'), '# a comment\nA=from-local\nexport B="from-local"\n');
      writeFileSync(join(dir, '.env.development.local'), "A='from-development-local'\nnot a pair\n");
      const env: Record<string, string | undefined> = { E: 'from-shell' };
      expect(loadAppEnvFiles(dir, env)).toEqual(['.env.development.local', '.env.local', '.env.development', '.env']);
      expect(env).toEqual({ A: 'from-development-local', B: 'from-local', C: 'from-development', D: 'from-env', E: 'from-shell' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a VERCEL flag only in .env.development (which next dev loads) stops the run before any server starts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'correos-e2e-env-'));
    try {
      writeFileSync(join(dir, '.env.local'), 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\n');
      writeFileSync(join(dir, '.env.development'), 'VERCEL="1"\n');
      const env: Record<string, string | undefined> = {};
      loadAppEnvFiles(dir, env);
      expect(() => testRunEnvironmentOrThrow(env)).toThrow(/refusing to start: VERCEL is set/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the kit tool compare-schema.sh refuses anything that is not plainly local, before any connection", () => {
  const script = join(process.cwd(), 'kit/correos/tools/compare-schema.sh');
  const good = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

  /** Runs the script with an empty PATH (no psql): an accepted pair stops at «psql is not installed». */
  function run(upstream: string, kit: string, extraEnv: Record<string, string> = {}) {
    const emptyPath = mkdtempSync(join(tmpdir(), 'correos-no-psql-'));
    try {
      const out = spawnSync('/bin/bash', [script, upstream, kit], { env: { PATH: emptyPath, ...extraEnv }, encoding: 'utf8' });
      return { status: out.status, stderr: out.stderr };
    } finally {
      rmSync(emptyPath, { recursive: true, force: true });
    }
  }

  it('accepts the plain local addresses (and then stops: no psql here)', () => {
    for (const address of [good, 'postgres://localhost/postgres', 'postgresql://tester@localhost:5432', 'postgresql://127.0.0.1:54322/postgres']) {
      const result = run(address, good);
      expect(result.stderr).toContain('psql is not installed');
      expect(result.status).toBe(2);
    }
  });

  it.each([
    'postgresql://tester@127.0.0.1:54322/postgres?%68ost=otro.example.invalid',
    'postgresql://tester@127.0.0.1:54322/postgres?host=otro.example.invalid',
    'postgresql://tester@127.0.0.1:54322/postgres?sslmode=disable',
    'postgresql://tester@127.0.0.1:54322/postgres?',
    'postgresql://tester@127.0.0.1:54322/postgres#x',
    'postgresql://tester@otro.example.invalid:54322/postgres',
    'postgresql://tester@127.0.0.1.example.invalid:54322/postgres',
    'postgresql://tester@%31%32%37.0.0.1:54322/postgres',
    'postgresql://tester@127.0.0.1:54322/postgres%3Fhost%3Dotro',
    'postgresql://tester@127.0.0.1,otro.example.invalid:54322/postgres',
    'postgresql://tester@[::1]:54322/postgres',
    'postgresql://a@b@127.0.0.1:54322/postgres',
    'postgresql:///postgres',
    'mysql://tester@127.0.0.1:54322/postgres',
    'host=127.0.0.1 port=54322 dbname=postgres',
  ])('refuses %s (as either address)', (address) => {
    for (const [upstream, kit] of [
      [address, good],
      [good, address],
    ]) {
      const result = run(upstream, kit);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('refused');
      expect(result.stderr).not.toContain('psql is not installed');
    }
  });

  it('refuses while PGHOST, PGHOSTADDR or PGSERVICE is set in the environment', () => {
    for (const name of ['PGHOST', 'PGHOSTADDR', 'PGSERVICE']) {
      const result = run(good, good, { [name]: name === 'PGHOSTADDR' ? '192.0.2.1' : 'otro' });
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(`refused: ${name} is set`);
    }
  });
});
