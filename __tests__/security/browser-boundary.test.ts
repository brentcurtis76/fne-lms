// @vitest-environment node
/**
 * The browser/server security boundary — and, more importantly, the negative
 * controls that make it evidence.
 *
 * The scan this replaces walked six directories, matched two file extensions and
 * ran regexes over the text. A reviewer found three holes: it never opened
 * `lib/`, never opened `.js`/`.jsx`, and matched text rather than syntax. So the
 * replacement is only worth having if it can be SHOWN to catch each forbidden
 * shape — in a `lib` module, in a `.js` file, and past prose that mentions the
 * same words.
 *
 * Every case below runs the real checker over a real file on disk. The fixtures
 * live under `__tests__/security/__boundary_fixtures__/` and are excluded from
 * the repository-wide run by the checker's own test/tooling filter, which is
 * asserted here too — a fixture that leaked into the real scan would fail CI for
 * the wrong reason.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  run,
  scanFile,
  scanSource,
  isTestOrTooling,
  PRODUCT_IMPORT_FORBIDDEN_DIRS,
  closure,
  computeBrowserGraph,
  RAW_AUTH_PRIMITIVE_MODULES,
  LOW_LEVEL_IMPORT_SURFACES,
  SERVER_ONLY_MODULES,
} from '../../scripts/ci/check-browser-boundaries.mjs';

const FIXTURES = join(process.cwd(), '__tests__', 'security', '__boundary_fixtures__');

function rules(file: string, browser: boolean): string[] {
  return scanFile(join(FIXTURES, file), { browser }).map((f: any) => f.rule);
}

// ---------------------------------------------------------------------------
// The scan is not silently empty, and it covers what the review said it must.
// ---------------------------------------------------------------------------

describe('the scan reaches the code it claims to', () => {
  const result = run();
  const modules: string[] = result.browserModules;

  it('finds a real repository to scan', () => {
    expect(result.stats.filesScanned).toBeGreaterThan(500);
    expect(result.stats.browserModules).toBeGreaterThan(200);
  });

  it('includes lib/ modules — the first hole the reviewer found', () => {
    expect(modules.filter((f) => f.startsWith('lib/')).length).toBeGreaterThan(50);
    expect(modules).toContain('lib/supabase-wrapper.ts');
    expect(modules).toContain('lib/auth/password-policy.ts');
  });

  it('includes .js and .jsx modules — the second hole', () => {
    expect(modules).toContain('utils/storage.js');
    expect(modules).toContain('lib/services/communityWorkspace.js');
  });

  it('includes browser modules nothing imports yet — the blind spot a pure import graph has', () => {
    // Both are named in the review as browser Storage/Realtime paths, and
    // neither is referenced anywhere in the application today.
    expect(modules).toContain('lib/supabaseEnhanced.ts');
    expect(modules).toContain('contexts/AvatarContext.tsx');
  });

  it('includes the pages the authentication work touches', () => {
    for (const page of [
      'pages/reset-password.tsx',
      'pages/change-password.tsx',
      'pages/login.tsx',
    ]) {
      expect(modules).toContain(page);
    }
  });

  it('does NOT classify the server-only modules as browser code', () => {
    for (const server of [
      'lib/auth/password-completion.ts',
      'lib/auth/admin-password-reset.ts',
      'lib/auth/recovery-proof.ts',
      'lib/auth/recovery-grant.ts',
      'lib/auth/recovery-crypto.ts',
      'lib/auth/recovery-cookie.ts',
      'lib/auth/recovery-request-queue.ts',
      'lib/auth/admin-user-maintenance.ts',
      'lib/auth/account-provisioning.ts',
      'lib/security/audit.ts',
      'lib/email/invitations.ts',
      'lib/email/outbox.ts',
    ]) {
      expect(modules).not.toContain(server);
    }
  });

  it('excludes the synthetic fixtures from the repository-wide run', () => {
    expect(modules.some((f) => f.includes('__boundary_fixtures__'))).toBe(false);
    expect(result.findings.some((f: any) => f.file.includes('__boundary_fixtures__'))).toBe(
      false
    );
  });

  it('the repository itself is clean', () => {
    expect(result.findings).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// NEGATIVE CONTROLS — each forbidden shape, injected deliberately.
// ---------------------------------------------------------------------------

describe('browser rules: each violation is caught', () => {
  it('a browser page calling auth.updateUser({ password })', () => {
    expect(rules('browser-updates-password.tsx', true)).toContain('BROWSER_PASSWORD_WRITE');
  });

  it('a browser module writing profiles.must_change_password', () => {
    expect(rules('browser-writes-flag.ts', true)).toContain('BROWSER_PROTECTED_COLUMN_WRITE');
  });

  it('a browser module touching the security audit table, by table name AND by writer', () => {
    const found = rules('browser-writes-audit.ts', true);
    expect(found).toContain('BROWSER_AUDIT_TABLE');
    expect(found).toContain('BROWSER_AUDIT_WRITER');
  });

  it('a .js browser module writing the phantom audit_logs table', () => {
    // Deliberately a .js file: the previous scan matched only .ts/.tsx.
    expect(rules('browser-writes-phantom-audit.js', true)).toContain(
      'BROWSER_PHANTOM_AUDIT_TABLE'
    );
  });

  it('a .jsx browser module importing a server-only module', () => {
    expect(rules('browser-imports-server-module.jsx', true)).toContain(
      'BROWSER_IMPORTS_SERVER_MODULE'
    );
  });
});

describe('server rules: the trusted boundary is closed from the other side too', () => {
  it('a server module writing a password outside the boundary', () => {
    expect(rules('server-writes-password.ts', false)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
  });

  it('a server module provisioning an account outside the primitive module', () => {
    expect(rules('server-provisions-account.ts', false)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
  });

  it('does not depend on seeing an inline password property', () => {
    expect(rules('server-writes-variable-payload.ts', false)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
    expect(rules('server-writes-spread-payload.ts', false)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
  });

  it('catches taking an alias to a raw primitive', () => {
    expect(rules('server-aliases-raw-primitive.ts', false)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
  });

  it('rejects aliased, namespace, and default imports of low-level modules', () => {
    expect(rules('server-aliases-low-level-import.ts', false)).toContain(
      'LOW_LEVEL_IMPORT_SURFACE'
    );
    expect(rules('server-namespace-low-level-import.ts', false)).toContain(
      'LOW_LEVEL_IMPORT_SHAPE'
    );
    expect(rules('server-default-low-level-import.ts', false)).toContain(
      'LOW_LEVEL_IMPORT_SHAPE'
    );
  });

  it('rejects require, dynamic import, and barrel re-export forms', () => {
    expect(rules('server-requires-low-level-module.ts', false)).toContain(
      'DYNAMIC_LOW_LEVEL_IMPORT'
    );
    expect(rules('server-dynamic-imports-low-level-module.ts', false)).toContain(
      'DYNAMIC_LOW_LEVEL_IMPORT'
    );
    expect(rules('server-reexports-low-level-module.ts', false)).toContain(
      'LOW_LEVEL_REEXPORT'
    );
  });

  it('the same password write is ALSO caught when the file is browser code', () => {
    expect(rules('server-writes-password.ts', true)).toContain('BROWSER_RAW_AUTH_PRIMITIVE');
  });
});

// ---------------------------------------------------------------------------
// The Correos kit's local browser-test set-up is tooling, and only that folder.
// It seeds invented users in a LOCAL Supabase with raw admin calls; the rest of
// the kit (the host sample above all) is still scanned like any other code.
// ---------------------------------------------------------------------------

describe('the Correos kit test-folder exemption is exactly kit/correos/tests/', () => {
  const KIT_SETUP = 'kit/correos/tests/e2e/seed-and-sign-in.setup.ts';
  const abs = (rel: string) => join(process.cwd(), rel);
  const result = run();

  it('does not report a raw admin call in a file under kit/correos/tests/', () => {
    // The call is really there: scanned as browser code, it WOULD be reported.
    expect(scanFile(abs(KIT_SETUP), { browser: true }).map((f: any) => f.rule)).toContain(
      'BROWSER_RAW_AUTH_PRIMITIVE'
    );
    // The repository-wide run neither classifies nor reports it.
    expect(isTestOrTooling(abs(KIT_SETUP))).toBe(true);
    expect(isTestOrTooling(abs('kit/correos/tests/anything-new.ts'))).toBe(true);
    expect(result.browserModules).not.toContain(KIT_SETUP);
    expect(result.findings.some((f: any) => f.file.startsWith('kit/correos/tests/'))).toBe(false);
  });

  it('still reports the same call in a file under kit/correos/ outside tests/', () => {
    // The host sample is walked and classified as browser code by the real run.
    expect(result.browserModules.some((f) => f.startsWith('kit/correos/host-sample/'))).toBe(true);
    for (const rel of [
      'kit/correos/host-sample/raw-admin.ts',
      'kit/correos/raw-admin.ts',
      'kit/correos/testsuite/raw-admin.ts',
      'kit/other/tests/raw-admin.ts',
      'kit/tests/raw-admin.ts',
    ]) {
      expect(isTestOrTooling(abs(rel)), rel).toBe(false);
    }
    // Same admin call as the existing provisioning fixture, placed in the host sample.
    const source = readFileSync(join(FIXTURES, 'server-provisions-account.ts'), 'utf8');
    const placed = abs('kit/correos/host-sample/raw-admin.ts');
    const asBrowser = scanSource(placed, source, { browser: true });
    expect(asBrowser.map((f: any) => f.rule)).toContain('BROWSER_RAW_AUTH_PRIMITIVE');
    expect(asBrowser[0].file).toBe('kit/correos/host-sample/raw-admin.ts');
    expect(scanSource(placed, source, { browser: false }).map((f: any) => f.rule)).toContain(
      'RAW_AUTH_PRIMITIVE_OUTSIDE_MODULE'
    );
  });

  // Product code may not import test or tooling files, or the exemption above
  // would also cover whatever product code pulls in from that folder.
  const importFindings = (rel: string, source: string, browser: boolean) =>
    scanSource(abs(rel), source, { browser })
      .filter((f: any) => f.rule === 'PRODUCT_IMPORTS_TEST_TOOLING')
      .map((f: any) => `${f.file}:${f.line}`);

  it('pins the folders product code may not import from', () => {
    expect(PRODUCT_IMPORT_FORBIDDEN_DIRS).toEqual(['kit/correos/tests/']);
  });

  it('reports a product file that imports a file under kit/correos/tests/, in every import and alias form', () => {
    const source = [
      // Import forms.
      "import { localSupabaseOrThrow } from '@/kit/correos/tests/e2e/local-only';",
      "import { USERS } from '../../kit/correos/tests/e2e/support';",
      "import type { OutboxEntry } from '@/kit/correos/tests/e2e/support';",
      "export { makeCorreosAdmin } from '@/kit/correos/tests/e2e/host-admin';",
      "export const later = () => import('@/kit/correos/tests/e2e/support');",
      "export const legacy = () => require('@/kit/correos/tests/e2e/local-only');",
      // Bare project-root specifiers, as tsconfig.json's baseUrl allows.
      "import { makeCorreosAdmin as a } from 'kit/correos/tests/e2e/host-admin';",
      "import { USERS as b } from 'kit/correos/tests/e2e/support.ts';",
      "import * as c from 'kit/correos/tests/e2e/index';",
      "import 'kit/correos/tests';",
      "export const d = () => import('kit/correos/tests/e2e/local-only');",
      "export const e = () => require('kit/correos/tests/e2e/local-only');",
      // With extension, with /index, and the folder itself, through the other forms.
      "import { USERS as f } from '@/kit/correos/tests/e2e/support.ts';",
      "import * as g from '@/kit/correos/tests/index';",
      "import '@/kit/correos/tests';",
      "import '../../kit/correos/tests';",
      "import '../../kit/correos/tests/';",
    ].join('\n');
    const lines = source.split('\n').map((_, i) => i + 1).filter((n) => !source.split('\n')[n - 1].startsWith('//'));
    for (const [rel, browser] of [
      ['components/correos/uses-kit-tests.tsx', true],
      ['pages/api/uses-kit-tests.ts', false], // Server code is product code too (same depth, so relative forms land alike).
    ] as const) {
      expect(importFindings(rel, source, browser)).toEqual(lines.map((n) => `${rel}:${n}`));
    }
  });

  it('does not report product imports of the rest of the kit, or of look-alike packages', () => {
    const source = [
      "import { x } from '@/kit/correos/host-sample/auth';",
      "import { y } from 'kit/correos/host-sample/auth';",
      "import { z } from 'kit-correos-tests';",
      "import { w } from 'kit/other';",
      "import { v } from 'kit/correos/testsuite/x';",
      "import { u } from '@/kit/correos/tests-helpers';",
      "import React from 'react';",
    ].join('\n');
    for (const [rel, browser] of [
      ['components/correos/uses-host-sample.tsx', true],
      ['pages/api/uses-host-sample.ts', false],
    ] as const) {
      expect(importFindings(rel, source, browser)).toEqual([]);
    }
  });

  it("does not report the kit's own test files importing each other", () => {
    for (const rel of [
      'kit/correos/tests/e2e/support.ts',
      'kit/correos/tests/e2e/seed-and-sign-in.setup.ts',
      'kit/correos/tests/playwright.correos.config.ts',
    ]) {
      expect(importFindings(rel, readFileSync(abs(rel), 'utf8'), true), rel).toEqual([]);
    }
    expect(result.findings.some((f: any) => f.rule === 'PRODUCT_IMPORTS_TEST_TOOLING')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// POSITIVE CONTROL — the thing a regex gets wrong.
// ---------------------------------------------------------------------------

describe('parsing, not matching', () => {
  it('a clean browser module that MENTIONS the forbidden shapes in prose and strings is not flagged', () => {
    expect(rules('clean-browser-module.tsx', true)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The allow-lists are the security argument, so they are pinned.
// ---------------------------------------------------------------------------

describe('the raw primitive boundary', () => {
  it('permits raw primitives in exactly three fixed-purpose modules, with no route entry', () => {
    expect([...RAW_AUTH_PRIMITIVE_MODULES.keys()].sort()).toEqual([
      'lib/auth/account-provisioning.ts',
      'lib/auth/admin-user-maintenance.ts',
      'lib/auth/password-completion.ts',
    ]);
  });

  it('contains a written justification for every raw primitive module', () => {
    for (const [path, why] of RAW_AUTH_PRIMITIVE_MODULES) {
      expect(path.startsWith('pages/'), path).toBe(false);
      expect(typeof why, path).toBe('string');
      expect(why.length, path).toBeGreaterThan(40);
    }
  });

  it('pins the only exports importable from the low-level wrapper modules', () => {
    expect([...LOW_LEVEL_IMPORT_SURFACES.keys()].sort()).toEqual([
      'lib/auth/account-provisioning',
      'lib/auth/admin-user-maintenance',
      'lib/auth/password-completion',
    ]);
    expect([...LOW_LEVEL_IMPORT_SURFACES.get('lib/auth/account-provisioning')!]).toEqual([
      'provisionAuthAccount',
    ]);
    expect([...LOW_LEVEL_IMPORT_SURFACES.get('lib/auth/password-completion')!].sort()).toEqual([
      'COMPLETION_MESSAGES',
      'Reauthenticator',
      'completeAdministrativeReset',
      'completeForcedPasswordChange',
      'completeRecoveryPasswordChange',
      'completeVoluntaryPasswordChange',
      'isCompletionFailure',
    ]);
  });

  it('names the server-only modules the browser may not import', () => {
    expect(SERVER_ONLY_MODULES).toContain('lib/auth/password-completion');
    expect(SERVER_ONLY_MODULES).toContain('lib/auth/recovery-cookie');
    expect(SERVER_ONLY_MODULES).toContain('lib/security/audit');
    expect(SERVER_ONLY_MODULES).toContain('lib/email/invitations');
  });
});

// ---------------------------------------------------------------------------
// The graph itself.
// ---------------------------------------------------------------------------

describe('the browser graph', () => {
  it('has entrypoints and resolves relative imports transitively', () => {
    const { entries, modules } = computeBrowserGraph();
    expect(entries.length).toBeGreaterThan(100);
    // A module only reachable through a chain of relative imports.
    expect([...modules].some((f: string) => f.includes('lib/auth/password-policy'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Type-only edges. A declaration the compiler erases pulls nothing into the
// bundle, so it must not drag a server route into the browser set; every form
// that survives compilation must still be an edge.
// ---------------------------------------------------------------------------

describe('the browser graph ignores type-only edges and keeps runtime ones', () => {
  let dir: string;
  const at = (name: string) => join(dir, `${name}.ts`);

  const ENTRY = [
    "import type { A } from './type-import';",
    "import { type B, type C } from './type-named';",
    "import type * as NS from './type-namespace';",
    "import type D from './type-default';",
    "export type { E } from './type-export';",
    "export { type F, type G } from './type-export-named';",
    "export type * from './type-export-star';",
    "import { type H, value } from './run-mixed';",
    "import Def, { type I } from './run-default-mixed';",
    "import {} from './run-empty';",
    "import './run-side-effect';",
    "export { reexported } from './run-reexport';",
    "export { type J, K } from './run-reexport-mixed';",
    "export * from './run-star';",
    "export * as starNs from './run-star-namespace';",
    "const required = require('./run-require');",
    "const lazy = import('./run-dynamic');",
  ].join('\n');

  const TYPE_TARGETS = [
    'type-import', 'type-named', 'type-namespace', 'type-default', 'type-export',
    'type-export-named', 'type-export-star', 'deep-type',
  ];
  const RUNTIME_TARGETS = [
    'run-mixed', 'run-default-mixed', 'run-empty', 'run-side-effect', 'run-reexport',
    'run-reexport-mixed', 'run-star', 'run-star-namespace', 'run-require', 'run-dynamic', 'deep-run',
  ];

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'browser-graph-'));
    writeFileSync(at('entry'), ENTRY);
    for (const name of [...TYPE_TARGETS, ...RUNTIME_TARGETS]) writeFileSync(at(name), 'export const x = 1;\n');
    // A runtime module reached only through the graph: its own type edge is skipped, its runtime edge followed.
    writeFileSync(at('run-mixed'), "import type { T } from './deep-type';\nimport { u } from './deep-run';\nexport const value = 1;\n");
    // Server modules, named by the path alias exactly as application code names them.
    writeFileSync(at('page-type-outbox'), "import type { CapturedMessage } from '@/lib/email/outbox';\nexport type M = CapturedMessage;\n");
    writeFileSync(at('page-runtime-outbox'), "import { captureOutboundEmail } from '@/lib/email/outbox';\nexport const c = captureOutboundEmail;\n");
    writeFileSync(at('page-via-helper'), "import { send } from './helper-runtime-outbox';\nexport const s = send;\n");
    writeFileSync(at('helper-runtime-outbox'), "import { captureOutboundEmail } from '@/lib/email/outbox';\nexport const send = captureOutboundEmail;\n");
    writeFileSync(at('page-dynamic-outbox'), "export const load = () => import('@/lib/email/outbox');\n");
    writeFileSync(at('page-require-outbox'), "export const load = () => require('@/lib/email/outbox');\n");
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('follows no pure type edge, including named specifiers that are all types', () => {
    const reached: Set<string> = closure([at('entry')]);
    for (const name of TYPE_TARGETS) expect(reached.has(at(name)), name).toBe(false);
  });

  it('follows every runtime edge: mixed, default, empty, side-effect, re-export, star, require, dynamic, transitive', () => {
    const reached: Set<string> = closure([at('entry')]);
    for (const name of RUNTIME_TARGETS) expect(reached.has(at(name)), name).toBe(true);
  });

  it('reaches a server-only module through runtime imports, require and dynamic import, not through a type import', () => {
    const outbox = join(process.cwd(), 'lib', 'email', 'outbox.ts');
    expect(closure([at('page-type-outbox')]).has(outbox)).toBe(false);
    for (const page of ['page-runtime-outbox', 'page-via-helper', 'page-dynamic-outbox', 'page-require-outbox']) {
      expect(closure([at(page)]).has(outbox), page).toBe(true);
    }
    expect(closure([at('page-via-helper')]).has(at('helper-runtime-outbox'))).toBe(true);
  });

  it('still flags a browser file that names a server-only module, whether by value or by type', () => {
    const found = (name: string) => scanFile(at(name), { browser: true }).map((f: any) => f.rule);
    expect(found('page-runtime-outbox')).toContain('BROWSER_IMPORTS_SERVER_MODULE');
    expect(found('helper-runtime-outbox')).toContain('BROWSER_IMPORTS_SERVER_MODULE');
    expect(found('page-type-outbox')).toContain('BROWSER_IMPORTS_SERVER_MODULE');
  });

  it('no longer classifies a server route and its mailer as browser code through the QA page type import', () => {
    const { modules, browserReachable } = computeBrowserGraph();
    const rel = (f: string) => f.slice(process.cwd().length + 1);
    const browser = [...modules].map(rel);
    const reachable = [...browserReachable].map(rel);
    expect(browser).toContain('pages/admin/qa/assignments.tsx');
    expect(reachable).not.toContain('pages/api/qa/assignments.ts');
    for (const server of ['lib/notificationService.ts', 'lib/email/notifications.ts', 'lib/email/provider.ts']) {
      expect(browser).not.toContain(server);
    }
  });
});
