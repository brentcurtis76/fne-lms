// @vitest-environment node
/**
 * The negative controls of the Correos kit check (`scripts/ci/check-correos-kit.mjs`, release 5). Every case
 * builds a small invented repository in a temporary folder (a package.json, fake installed packages, and the
 * kit's folders with one bad file each) and runs the real check over it: a check that cannot be shown to catch
 * each forbidden shape is no evidence. The first block runs it over this repository (it took over from
 * `lib/correos/__tests__/kit-boundary.test.ts`, deleted in release 5: a test inside the kit cannot import the check
 * without breaching the boundary itself).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  brandHits,
  checkKitMigrations,
  GENERA_NAMES,
  globToRegExp,
  KIT_SQL_DIRS,
  main,
  run,
  thinLayerFiles,
} from '../../scripts/ci/check-correos-kit.mjs';

type Finding = { file: string; line: number; rule: string; message: string };

let root: string;

describe('this repository', () => {
  const result = run(process.cwd());

  it('scans the kit, the thin layer and the redesign kit', () => {
    expect(result.stats.core).toBeGreaterThanOrEqual(10);
    expect(result.stats.thin).toBeGreaterThanOrEqual(20);
    expect(result.stats.uiKit).toBeGreaterThanOrEqual(5);
    expect(result.stats.sql).toBeGreaterThanOrEqual(10);
  });

  it('holds the Correos kit boundary (L4 no brand, L5 nothing of the host app)', () => {
    expect(result.findings.map((f: Finding) => `${f.file}:${f.line} ${f.message}`)).toEqual([]);
  });
});

function put(rel: string, text: string) {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

/** A clean invented repository: the check finds nothing in it. */
function cleanRepo() {
  put(
    'package.json',
    JSON.stringify({
      dependencies: { '@supabase/supabase-js': '1', react: '1', next: '1', 'lucide-react': '1', svix: '1' },
      devDependencies: { vitest: '1' },
    })
  );
  for (const pkg of ['@supabase/supabase-js', 'react', 'next', 'lucide-react', 'svix', 'vitest']) put(`node_modules/${pkg}/package.json`, '{}');
  put('lib/correos/types.ts', "export type Block = { kind: 'text' };\n");
  put('lib/correos/engine.ts', "import type { SupabaseClient } from '@supabase/supabase-js';\nimport type { Block } from './types';\nimport { createHash } from 'node:crypto';\nexport const x = (db: SupabaseClient, b: Block) => createHash('sha1');\n");
  put('lib/correos/__tests__/engine.test.ts', "import { it } from 'vitest';\nimport { x } from '../engine';\nconst brand = 'Genera';\nconst key = process.env.KEY;\nit('runs', () => {});\n");
  put('lib/correos-host/host.ts', "import { createServiceRoleClient } from '../api-auth';\nexport { createServiceRoleClient };\n");
  put('lib/api-auth.ts', 'export const createServiceRoleClient = () => null;\n');
  put('components/ui/kit/Button.tsx', "import React from 'react';\nimport Link from 'next/link';\nimport { cx } from './cx';\nexport const Button = () => null;\n");
  put('components/ui/kit/cx.ts', 'export const cx = (...a: string[]) => a.join(" ");\n');
  put('components/correos/Pager.tsx', "import React from 'react';\nimport { Button } from '../ui/kit/Button';\nimport { x } from '../../lib/correos/engine';\nexport const Pager = () => null;\n");
  put('pages/admin/correos/listas.tsx', "import { Pager } from '../../../components/correos/Pager';\nimport { createServiceRoleClient } from '../../../lib/correos-host/host';\nexport default function P() { return null; }\n");
  put('pages/api/cron/correos-envios.ts', "import { createServiceRoleClient } from '../../../lib/correos-host/host';\nimport { randomUUID } from 'crypto';\nexport default function h() {}\n");
  put('pages/api/webhooks/resend.ts', "import { Webhook } from 'svix';\nexport default function h() {}\n");
  put('pages/boletin/index.tsx', "import Link from 'next/link';\nexport default function B() { return null; }\n");
  put('kit/correos/supabase/migrations/0001_hooks.sql', 'create function public.correos_is_admin(uid uuid) returns boolean language sql as $$ select false $$;\n');
  put('kit/correos/supabase/tests/001-hooks.sql', 'select plan(1);\n');
}

const messages = () => run(root).findings.map((f: Finding) => `${f.rule} ${f.file}:${f.line} ${f.message}`);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'correos-kit-check-'));
  cleanRepo();
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the Correos kit check', () => {
  it('passes a clean repository (tests may name the brand and read the environment)', () => {
    expect(messages()).toEqual([]);
  });

  it('finds the thin layer by glob, not by a list', () => {
    put('pages/admin/correos/nueva/pantalla.tsx', 'export default 1;\n');
    put('pages/admin/otra.tsx', 'export default 1;\n');
    put('pages/api/cron/notification-emails.ts', 'export default 1;\n');
    const files = thinLayerFiles(root).map((f: string) => f.slice(root.length + 1));
    expect(files).toContain('pages/admin/correos/nueva/pantalla.tsx');
    expect(files).toContain('pages/api/cron/correos-envios.ts');
    expect(files).not.toContain('pages/admin/otra.tsx');
    expect(files).not.toContain('pages/api/cron/notification-emails.ts');
    expect(globToRegExp('pages/boletin/**').test('pages/boletin/a/b.tsx')).toBe(true);
    expect(globToRegExp('pages/api/cron/correos-*').test('pages/api/cron/x/correos-a.ts')).toBe(false);
  });

  describe('rule a: the core', () => {
    it.each([
      ['a relative import out of the folder', "import { x } from '../api-auth';"],
      ['a type-only import out of the folder', "import type { X } from '../email/provider';"],
      ['an export from out of the folder', "export { x } from '../correos-host/host';"],
      ['a dynamic import out of the folder', "export const m = () => import('../api-auth');"],
      ['a require out of the folder', "const m = require('../api-auth');"],
      ['an import-equals require', "import m = require('../api-auth');"],
      ['a vi.mock of a host module', "vi.mock('../../api-auth');"],
      ['a require with its callee in parentheses', "const m = (require)('../api-auth');"],
      ['a require with its callee in double parentheses', "const m = ((require))('../api-auth');"],
      ["a vi['mock'] (bracket access with a string)", "vi['mock']('../../api-auth');"],
      ['a vi[`doMock`] (bracket access with a template without ${})', 'vi[`doMock`](`../../api-auth`);'],
      ['a (vi.mock) in parentheses', "(vi.mock)('../../api-auth');"],
      ["a (vi)['importActual'] with the object in parentheses", "const m = (vi)['importActual']('../api-auth');"],
      ['the @/ alias', "import { x } from '@/lib/api-auth';"],
      ['a package off the allow-list', "import { Webhook } from 'svix';"],
      ['an undeclared package', "import x from 'not-a-real-package-xyz';"],
    ])('catches %s, with its line', (_name, code) => {
      put('lib/correos/bad.ts', `// line 1\n${code}\n`);
      const found = messages();
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/^core lib\/correos\/bad\.ts:2 /);
    });

    it('catches a breach inside a test too', () => {
      put('lib/correos/__tests__/bad.test.ts', "import { x } from '../../api-auth';\n");
      expect(messages()).toEqual([expect.stringMatching(/^core lib\/correos\/__tests__\/bad\.test\.ts:1 leaves lib\/correos/)]);
    });

    it('lets a test use its fixtures in the folder and the test packages', () => {
      put('lib/correos/__tests__/fixtures.ts', 'export const f = 1;\n');
      put('lib/correos/__tests__/ok.test.ts', "import { f } from './fixtures';\nimport { it } from 'vitest';\nimport { x } from '../engine';\n");
      expect(messages()).toEqual([]);
    });

    it('catches an environment read and a brand word outside the tests, not in prose about them', () => {
      put('lib/correos/env.ts', "export const k = process.env.KEY;\nexport const m = import.meta.env;\nexport const n = process['env'];\n");
      put('lib/correos/brand.ts', "\n\nexport const from = 'Fundación Nueva Educación';\n");
      put('lib/correos/prose.ts', "// The host passes settings in; information in general, to generate.\nexport const s = 'process env';\n");
      const found = messages();
      expect(found).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^core lib\/correos\/env\.ts:1 reads the environment/),
          expect.stringMatching(/^core lib\/correos\/env\.ts:2 reads the environment/),
          expect.stringMatching(/^core lib\/correos\/env\.ts:3 reads the environment/),
          expect.stringMatching(/^core lib\/correos\/brand\.ts:3 brand word/),
        ])
      );
      expect(found).toHaveLength(4);
    });

    it('knows the brand words', () => {
      expect(brandHits('const n = "GENERA";')).toHaveLength(1);
      expect(brandHits('Fundacion nueva educacion')).toHaveLength(1);
      expect(brandHits('x@boletin.NuevaEducacion.org')).toHaveLength(1);
      expect(brandHits('información general para generar')).toEqual([]);
    });
  });

  describe('rule b: the thin layer', () => {
    it.each([
      ['pages/admin/correos/listas.tsx', "import MainLayout from '../../../components/layout/MainLayout';"],
      ['pages/api/cron/correos-envios.ts', "import { authorizeCronRequest } from '../../../lib/zoom/cron-auth';"],
      ['pages/api/webhooks/resend.ts', "import { createServiceRoleClient } from '../../../lib/api-auth';"],
      ['pages/boletin/index.tsx', "import { BoletinShell } from '../../components/boletin/BoletinShell';"],
      ['components/correos/Pager.tsx', "import type { X } from '../layout/MainLayout';"],
      ['pages/admin/correos/listas.tsx', "export const m = () => import('../../../utils/roleUtils');"],
      ['pages/admin/correos/listas.tsx', "import { x } from '@/lib/api-auth';"],
    ])('catches a GENERA import in %s', (file, code) => {
      put(file, `${code}\n`);
      expect(messages()).toEqual([expect.stringMatching(new RegExp(`^thin ${file.replace(/[.[\]]/g, '\\$&')}:1 `))]);
    });

    it('does not judge a page outside the thin layer', () => {
      put('pages/admin/otra.tsx', "import MainLayout from '../../components/layout/MainLayout';\n");
      expect(messages()).toEqual([]);
    });
  });

  describe('rule c: the redesign kit', () => {
    it('catches an import out of the folder and a package off its list', () => {
      put('components/ui/kit/Card.tsx', "import { x } from '../../correos/Pager';\nimport { Webhook } from 'svix';\n");
      expect(messages()).toEqual([
        expect.stringMatching(/^uikit components\/ui\/kit\/Card\.tsx:1 leaves components\/ui\/kit/),
        expect.stringMatching(/^uikit components\/ui\/kit\/Card\.tsx:2 npm package not on the allow-list/),
      ]);
    });
  });

  describe('a module loaded by a computed name (every rule)', () => {
    it.each([
      ['lib/correos/bad.ts', 'core', "const name = '../api-auth';\nexport const m = () => import(name);"],
      ['lib/correos/bad.ts', 'core', "const dir = '..';\nexport const m = require(dir + '/api-auth');"],
      ['lib/correos/bad.ts', 'core', "const n = 'api-auth';\nexport const m = () => import(`../${n}`);"],
      ['lib/correos/__tests__/bad.test.ts', 'core', "const p = '../../api-auth';\nvi.mock(p);"],
      ['lib/correos/bad.ts', 'core', '// nothing\nexport const m = require();'],
      ['pages/admin/correos/listas.tsx', 'thin', "const where = '../../../utils/roleUtils';\nexport const m = () => import(where);"],
      ['components/ui/kit/Card.tsx', 'uikit', "const p = './cx';\nexport const m = require(p);"],
      ['lib/correos/bad.ts', 'core', "const p = '../api-auth';\nexport const m = (require)(p);"],
      ['lib/correos/__tests__/bad.test.ts', 'core', "const p = '../../api-auth';\nvi['mock'](p);"],
      ['lib/correos/__tests__/bad.test.ts', 'core', "const p = '../../api-auth';\n(vi.doMock)(p);"],
      ['lib/correos/__tests__/bad.test.ts', 'core', "const method = 'mock';\nvi[method]('../engine');"],
      ['pages/admin/correos/listas.tsx', 'thin', "const where = '../../../utils/roleUtils';\nexport const m = ((require))(where);"],
    ])('is a finding in %s (%s), named by file and line', (file, rule, code) => {
      put(file, code);
      expect(messages()).toEqual([expect.stringMatching(new RegExp(`^${rule} ${file.replace(/[.[\]]/g, '\\$&')}:2 loads a module by a computed name`))]);
    });

    it('a plain string, also as a template without ${}, is not', () => {
      put('lib/correos/ok.ts', "export const a = () => import('./engine');\nexport const b = () => import(`./types`);\nexport const r = require.resolve;\n");
      expect(messages()).toEqual([]);
    });

    it('the disguised forms with a literal inside the folder pass, and other vi methods are not module loads', () => {
      put(
        'lib/correos/__tests__/ok.test.ts',
        "import { vi } from 'vitest';\nconst a = (require)('../engine');\nvi['mock']('../engine');\n(vi.unmock)('../engine');\nvi['fn']();\nvi.spyOn(console, 'log');\nconst other = { mock: (x: unknown) => x };\nother['mock'](a);\n"
      );
      expect(messages()).toEqual([]);
    });
  });

  describe('rule d: the kit database files name no GENERA table or object', () => {
    it('is switched on for the kit migrations and tests, and a missing folder is a breach', () => {
      expect(KIT_SQL_DIRS).toEqual(['kit/correos/supabase/migrations', 'kit/correos/supabase/tests']);
      expect(checkKitMigrations('kit/correos/nowhere', ['profiles'], root)).toEqual({ skipped: true, files: 0, findings: [] });
      expect(run(root).stats.sql).toBe(2);
      rmSync(join(root, 'kit/correos/supabase/tests'), { recursive: true, force: true });
      expect(messages()).toEqual(['migrations kit/correos/supabase/tests:0 the kit folder is missing (rule d is switched on)']);
    });

    it('forbids the GENERA objects found while deriving the kit, by default', () => {
      for (const name of ['user_role_type', 'set_updated_at', 'apply_forced_password_change_guard', 'is_admin', 'genera']) {
        expect(GENERA_NAMES).toContain(name);
      }
      put(
        'kit/correos/supabase/tests/002-admin.sql',
        [
          "select 'admin'::public.user_role_type;",
          'create trigger t before update on email_lists for each row execute function public.set_updated_at();',
          'create trigger u before update on email_lists for each row execute function public.email_set_updated_at();',
          'select public.correos_is_admin(auth.uid());',
        ].join('\n')
      );
      expect(messages()).toEqual([
        'migrations kit/correos/supabase/tests/002-admin.sql:1 names the GENERA object user_role_type',
        'migrations kit/correos/supabase/tests/002-admin.sql:2 names the GENERA object set_updated_at',
      ]);
    });

    it('catches a forbidden table, quoted or schema-qualified, but not in a comment or inside a longer name', () => {
      put(
        'kit-migrations/001_lists.sql',
        [
          '-- unlike profiles, this table is the kit\'s own',
          'create table email_lists (id uuid primary key);',
          'alter table email_lists add column owner uuid references public.profiles(id);',
          '/* user_roles',
          '   is not read here */',
          'select 1 from "user_roles";',
          'create table email_profiles_cache (id uuid);',
        ].join('\n')
      );
      const result = checkKitMigrations('kit-migrations', ['profiles', 'user_roles', 'pasantia_leads'], root);
      expect(result.skipped).toBe(false);
      expect(result.findings.map((f: Finding) => `${f.file}:${f.line} ${f.message}`)).toEqual([
        'kit-migrations/001_lists.sql:3 names the GENERA table profiles',
        'kit-migrations/001_lists.sql:6 names the GENERA table user_roles',
      ]);
    });

    it('fails the run when a kit migration names one', () => {
      put('kit/correos/supabase/migrations/0002.sql', "select * from tractor_signups where source = 'profiles';\n");
      expect(messages()).toEqual([
        'migrations kit/correos/supabase/migrations/0002.sql:1 names the GENERA table profiles',
        'migrations kit/correos/supabase/migrations/0002.sql:1 names the GENERA table tractor_signups',
      ]);
    });
  });

  describe('the command', () => {
    it('refuses to report success on an empty walk (exit 2)', () => {
      expect(main([], root)).toBe(2);
    });
  });
});
