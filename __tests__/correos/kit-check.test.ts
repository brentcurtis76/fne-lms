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
  globToRegExp,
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

  describe('rule d (for a later part): the kit migrations name no GENERA table', () => {
    it('is skipped while the folder does not exist', () => {
      expect(checkKitMigrations('lib/correos/migrations', ['profiles'], root)).toEqual({ skipped: true, findings: [] });
      expect(run(root).stats.migrationsSkipped).toBe(true);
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

    it('fails the run when the kit migrations folder exists and names one', () => {
      put('lib/correos/migrations/001.sql', 'select * from tractor_signups;\n');
      expect(messages()).toEqual(['migrations lib/correos/migrations/001.sql:1 names the GENERA table tractor_signups']);
    });
  });

  describe('the command', () => {
    it('refuses to report success on an empty walk (exit 2)', () => {
      expect(main([], root)).toBe(2);
    });
  });
});
