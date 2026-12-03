#!/usr/bin/env node
/**
 * The Correos kit boundary, enforced by the build (release 5).
 *
 * "Correos" must be liftable into another app as a kit. Its parts are:
 *
 *   - the core, `lib/correos/**`: imports nothing of the host app;
 *   - the host folder, `lib/correos-host/**`: the ONLY place that may reach into GENERA (auth, mail provider,
 *     layouts). A stranger's app replaces this folder;
 *   - the thin layer: the pages, API routes and components of Correos (THIN_LAYER below, found by glob). They
 *     import only npm packages, node builtins, `lib/correos/**`, `lib/correos-host/**`, `components/correos/**`
 *     and `components/ui/kit/**`;
 *   - the redesign kit, `components/ui/kit/**`, copied into the kit as it is: imports nothing outside itself.
 *
 * This replaces `lib/correos/__tests__/kit-boundary.test.ts` (the stand-in until this check) as the one source of
 * truth. That test is deleted: a test inside `lib/correos/` cannot import this script without breaching the rule
 * it checks. Its checks, and the self-test with bad samples, are in `__tests__/correos/kit-check.test.ts`.
 *
 * WIRING. `npm run guard:correos-kit`; `npm run build` runs it first (so CI's and Vercel's builds fail on a
 * breach); CI job `correos-kit-guard` in `.github/workflows/ci.yml`.
 *
 * HOW. Every file is parsed with the TypeScript compiler's own parser and walked as a syntax tree. A specifier
 * is the string of an `import … from`, `import '…'`, `export … from`, `import x = require('…')`, a dynamic
 * `import('…')`, a `require('…')`, or a vitest `vi.mock('…')`-style call. Type-only imports count too: a type
 * taken from GENERA ties the kit to GENERA just the same. A parenthesised callee (`(require)('…')`, `(vi.mock)('…')`)
 * and a vitest method named by bracket access with a string (`vi['mock']('…')`) are seen as the plain calls
 * (`moduleLoadOf`). A dynamic `import()`, a `require()` or a `vi.mock()`-style call whose first argument is NOT a
 * plain string (a variable, a template with `${…}`, a joined path), or a `vi[name](…)` whose method is computed, is
 * itself a breach, named by file and line (`computedLoads`): the scan cannot see what such a call loads, so it may
 * not pass silently. An environment read is a real `process.env` or `import.meta.env` expression.
 *
 * KNOWN LIMIT. The scan recognises a loader by how it is written at the call, not by following values. A loader
 * reached through another name is not seen: an alias (`const r = require; r('x')`, `const { mock } = vi`), a comma
 * expression (`(0, require)('x')`), `module.require`, `globalThis.require`, `createRequire(…)`, an alias of `vi`
 * (`import { vi as v }`), or `vi` reached through another object. These are deliberate disguises, not the way the
 * kit is written; review catches them, this scan does not try to. Brand words are matched in the file's text (comments and strings included:
 * a brand name in a comment is still a brand name in the kit).
 *
 * RULES
 *   a. core       `lib/correos/**` (tests included): npm packages from CORE_PACKAGES (plus TEST_PACKAGES in
 *                  test files), node builtins, files inside `lib/correos/`; no `@/` alias; no environment read
 *                  outside the tests; no brand word outside the tests.
 *   b. thin layer  only the allowed set above.
 *   c. ui kit     `components/ui/kit/**`: npm packages from UI_KIT_PACKAGES and files inside the folder.
 *   d. migrations the kit's own database files (KIT_SQL_DIRS: its migrations and its pgTAP tests) name no GENERA
 *                  table or other GENERA object (GENERA_NAMES): `checkKitMigrations`. Switched on: each folder
 *                  must exist, so deleting one cannot turn the rule off.
 *
 * USAGE
 *   node scripts/ci/check-correos-kit.mjs [--json]
 *
 * Exit 0 = clean, 1 = at least one breach (each printed as file:line), 2 = the scan could not run.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const SOURCE_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

/** npm packages the core may use (any file). Adding one is a decision about the kit: say so in review. */
export const CORE_PACKAGES = ['@supabase/supabase-js', '@react-email/components', '@react-email/render', 'react'];
/** npm packages the core's tests may use on top of CORE_PACKAGES. */
export const TEST_PACKAGES = ['vitest', '@testing-library/react', '@testing-library/jest-dom', 'react-dom'];
/** npm packages the redesign kit may use. */
export const UI_KIT_PACKAGES = ['react', 'next', 'lucide-react', '@radix-ui/react-dialog'];

/** The thin layer, by glob (`**` any depth, `*` within one path segment). */
export const THIN_LAYER = [
  'pages/admin/correos/**',
  'pages/boletin/**',
  'pages/api/admin/correos/**',
  'pages/api/boletin/**',
  'pages/api/cron/correos-*',
  'pages/api/webhooks/resend.*',
  'components/correos/**',
];

/** Folders the thin layer may import from (besides npm packages and node builtins). */
export const THIN_ALLOWED_DIRS = ['lib/correos', 'lib/correos-host', 'components/correos', 'components/ui/kit'];

export const BRAND_WORDS = [/\bgenera\b/i, /nueva\s+educaci[oó]n/i, /nuevaeducacion/i];

/** Rule d: where the kit's own database files live, and the GENERA names they must not contain. */
export const KIT_MIGRATIONS_DIR = 'kit/correos/supabase/migrations';
export const KIT_TESTS_DIR = 'kit/correos/supabase/tests';
export const KIT_SQL_DIRS = [KIT_MIGRATIONS_DIR, KIT_TESTS_DIR];
export const GENERA_TABLES = [
  'profiles',
  'user_roles',
  'schools',
  'pasantia_leads',
  'pasantias_leads',
  'tractor_signups',
];
/**
 * Other GENERA objects found while deriving the kit (release 5, part 3): the role type and helpers behind GENERA's
 * admin check, the password-change guard, GENERA's updated_at trigger function, its storage buckets, a tenant
 * column, and the brand words. The kit asks `correos_is_admin` and uses `email_set_updated_at` instead.
 */
export const GENERA_OBJECTS = [
  'user_role_type',
  'school_id',
  'is_admin',
  'auth_is_admin',
  'is_global_admin',
  'auth_is_superadmin',
  'auth_get_user_role',
  'get_user_admin_status',
  'apply_forced_password_change_guard',
  'forced_password_change_guard',
  'password_change_gate_ok',
  'set_updated_at',
  'pasantias-documents',
  'meeting-documents',
  'genera',
  'fne',
];
export const GENERA_NAMES = [...GENERA_TABLES, ...GENERA_OBJECTS];

const builtins = new Set(builtinModules);
const VI_MODULE_CALLS = new Set(['mock', 'doMock', 'unmock', 'doUnmock', 'importActual', 'importMock']);

const toPosix = (p) => p.split(sep).join('/');

export function isTestFile(file) {
  return toPosix(file).split('/').includes('__tests__') || /\.test\.[cm]?[jt]sx?$/.test(file);
}

export function packageName(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** `**` matches any number of segments (also none), `*` anything inside one segment. */
export function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      out += '.*';
      i += 1;
    } else if (ch === '*') out += '[^/]*';
    else out += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SOURCE_EXT.some((ext) => entry.name.endsWith(ext)) && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

function parse(file, source) {
  const kind = file.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : /\.[cm]?ts$/.test(file)
      ? ts.ScriptKind.TS
      : file.endsWith('.jsx')
        ? ts.ScriptKind.JSX
        : ts.ScriptKind.JS;
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
}

const lineOf = (sourceFile, node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

/** Every module specifier of a parsed file, with its line. Type-only imports included. */
export function moduleSpecifiers(sourceFile) {
  const out = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      out.push({ specifier: node.moduleSpecifier.text, line: lineOf(sourceFile, node) });
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      out.push({ specifier: node.moduleReference.expression.text, line: lineOf(sourceFile, node) });
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
      out.push({ specifier: node.argument.literal.text, line: lineOf(sourceFile, node) });
    } else if (ts.isCallExpression(node)) {
      const load = moduleLoadOf(node);
      if (load?.specifier !== undefined) out.push({ specifier: load.specifier, line: lineOf(sourceFile, node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return out;
}

/** An expression without the parentheses around it: `((require))` is `require`. */
function unwrapParens(node) {
  let out = node;
  while (ts.isParenthesizedExpression(out)) out = out.expression;
  return out;
}

/**
 * What a call loads, when it is a module load: `import(…)`, `require(…)`, `vi.mock(…)` and its kin (VI_MODULE_CALLS).
 * The callee may be in parentheses (`(require)(…)`, `(vi.mock)(…)`, `(vi)['mock'](…)`) and the vitest method may be
 * named by bracket access with a string (`vi['mock'](…)`, `` vi[`mock`](…) ``): the same call as the plain one.
 * Returns `{ specifier }` when the first argument is a plain string literal, `{ computed: true }` when it is not (a
 * variable, a template with `${…}`, a joined path, no argument at all) or when the vitest method itself is named by
 * a computed key (`vi[method]('x')`: it may be a module load, so it is reported, never passed), and null when the
 * call loads no module.
 */
export function moduleLoadOf(node) {
  const callee = unwrapParens(node.expression);
  let computedCallee = false;
  if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) {
    // a module load
  } else if (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
    const object = unwrapParens(callee.expression);
    if (!(ts.isIdentifier(object) && object.text === 'vi')) return null;
    if (ts.isPropertyAccessExpression(callee)) {
      if (!VI_MODULE_CALLS.has(callee.name.text)) return null;
    } else if (ts.isStringLiteralLike(callee.argumentExpression)) {
      if (!VI_MODULE_CALLS.has(callee.argumentExpression.text)) return null;
    } else {
      computedCallee = true;
    }
  } else {
    return null;
  }
  const first = node.arguments[0];
  if (!computedCallee && first && ts.isStringLiteralLike(first)) return { specifier: first.text };
  return { computed: true };
}

/**
 * Every module load whose name is computed (not a plain string literal): `import(name)`, `require(dir + '/x')`,
 * `` import(`./${x}`) ``, `vi.mock(path)`, `(require)(name)`, `vi['mock'](path)`, `vi[method]('x')`, or such a call
 * with no argument. Each is a finding: what it loads cannot be checked.
 */
export function computedLoads(sourceFile) {
  const out = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && moduleLoadOf(node)?.computed) {
      out.push({ line: lineOf(sourceFile, node), text: node.getText(sourceFile).slice(0, 80) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return out;
}

/** Every real environment read: `process.env…` or `import.meta.env…`. */
export function environmentReads(sourceFile) {
  const out = [];
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const target = node.expression;
      const name = ts.isPropertyAccessExpression(node) ? node.name.text : ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : null;
      const isProcess = ts.isIdentifier(target) && target.text === 'process';
      const isImportMeta = ts.isMetaProperty(target) && target.keywordToken === ts.SyntaxKind.ImportKeyword;
      if (name === 'env' && (isProcess || isImportMeta)) out.push({ line: lineOf(sourceFile, node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return out;
}

/** Brand words in a text, with the line of the first hit of each. */
export function brandHits(source) {
  const out = [];
  for (const word of BRAND_WORDS) {
    const match = word.exec(source);
    if (match) out.push({ word: String(word), line: source.slice(0, match.index).split('\n').length });
  }
  return out;
}

const inside = (target, dir) => target === dir || target.startsWith(dir + sep);

/** Resolve a relative specifier to an absolute path (no extension needed: the folder decides). */
function resolveRelative(file, specifier) {
  return resolve(dirname(file), specifier);
}

/**
 * Judge a non-relative specifier: node builtin, or a package from `allowed`. `null` when allowed.
 * `allowed === 'any'` takes any declared and installed package.
 */
function packageProblem(root, specifier, allowed, declared) {
  if (specifier.startsWith('@/') || specifier.startsWith('~') || specifier.startsWith('/')) return `path alias or absolute path into the host app: ${specifier}`;
  if (specifier.startsWith('node:') || builtins.has(specifier)) return null;
  const name = packageName(specifier);
  if (allowed !== 'any' && !allowed.includes(name)) return `npm package not on the allow-list: ${specifier}`;
  if (!declared.has(name)) return `not a declared package: ${specifier}`;
  if (!existsSync(join(root, 'node_modules', name, 'package.json'))) return `not installed: ${specifier}`;
  return null;
}

function declaredPackages(root) {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})]);
}

/** Rule a: one import of one core file. `null` when allowed. */
export function coreImportProblem(root, file, specifier, declared = declaredPackages(root)) {
  const core = join(root, 'lib', 'correos');
  if (specifier.startsWith('.')) {
    return inside(resolveRelative(file, specifier), core) ? null : `leaves lib/correos: ${specifier}`;
  }
  const allowed = isTestFile(file) ? [...CORE_PACKAGES, ...TEST_PACKAGES] : CORE_PACKAGES;
  return packageProblem(root, specifier, allowed, declared);
}

/** Rule b: one import of one thin-layer file. `null` when allowed. */
export function thinImportProblem(root, file, specifier, declared = declaredPackages(root)) {
  if (specifier.startsWith('.')) {
    const target = resolveRelative(file, specifier);
    return THIN_ALLOWED_DIRS.some((dir) => inside(target, join(root, dir)))
      ? null
      : `thin layer imports outside lib/correos, lib/correos-host, components/correos, components/ui/kit: ${specifier}`;
  }
  return packageProblem(root, specifier, 'any', declared);
}

/** Rule c: one import of one redesign-kit file. `null` when allowed. */
export function uiKitImportProblem(root, file, specifier, declared = declaredPackages(root)) {
  if (specifier.startsWith('.')) {
    return inside(resolveRelative(file, specifier), join(root, 'components', 'ui', 'kit')) ? null : `leaves components/ui/kit: ${specifier}`;
  }
  return packageProblem(root, specifier, UI_KIT_PACKAGES, declared);
}

/** The files of the thin layer under `root`, found by the THIN_LAYER globs. */
export function thinLayerFiles(root) {
  const patterns = THIN_LAYER.map(globToRegExp);
  const bases = [...new Set(THIN_LAYER.map((glob) => glob.split('/').slice(0, 2).join('/')))];
  return [...new Set(bases.flatMap((base) => walk(join(root, base))))]
    .filter((file) => patterns.some((re) => re.test(toPosix(relative(root, file)))))
    .sort();
}

/** Scan one file with one import rule; also, for the core, the environment and brand rules. */
export function scanFile(root, file, rule, declared = declaredPackages(root)) {
  const source = readFileSync(file, 'utf8');
  const sourceFile = parse(file, source);
  const rel = toPosix(relative(root, file));
  const judge = { core: coreImportProblem, thin: thinImportProblem, uikit: uiKitImportProblem }[rule];
  const findings = [];
  for (const { specifier, line } of moduleSpecifiers(sourceFile)) {
    const problem = judge(root, file, specifier, declared);
    if (problem) findings.push({ file: rel, line, rule, message: problem });
  }
  for (const { line, text } of computedLoads(sourceFile)) {
    findings.push({ file: rel, line, rule, message: `loads a module by a computed name, which cannot be checked: ${text}` });
  }
  if (rule === 'core' && !isTestFile(file)) {
    for (const { line } of environmentReads(sourceFile)) findings.push({ file: rel, line, rule, message: 'reads the environment (the host passes settings in)' });
    for (const { word, line } of brandHits(source)) findings.push({ file: rel, line, rule, message: `brand word ${word}` });
  }
  return findings;
}

/** SQL without its comments (`-- …` and `/* … *\/`), keeping line breaks so lines still count. */
function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' ')).replace(/--[^\n]*/g, '');
}

/**
 * RULE d: the kit's own database files name no GENERA table or object. Every `.sql` file under `dir`
 * (absolute, or relative to the working directory); a forbidden name counts as a whole identifier, optionally
 * schema-qualified or quoted, in the SQL with its comments removed. Returns `{ skipped: true }` while the folder
 * does not exist.
 */
export function checkKitMigrations(dir, forbiddenNames = GENERA_NAMES, root = process.cwd()) {
  const abs = resolve(root, dir);
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return { skipped: true, files: 0, findings: [] };
  const files = [];
  const collect = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) collect(full);
      else if (entry.name.endsWith('.sql')) files.push(full);
    }
  };
  collect(abs);
  const findings = [];
  for (const file of files.sort()) {
    const lines = stripSqlComments(readFileSync(file, 'utf8')).split('\n');
    lines.forEach((text, index) => {
      for (const name of forbiddenNames) {
        if (new RegExp(`(?<![A-Za-z0-9_$])"?${name}"?(?![A-Za-z0-9_$])`, 'i').test(text)) {
          const kind = GENERA_TABLES.includes(name) ? 'table' : 'object';
          findings.push({ file: toPosix(relative(root, file)), line: index + 1, rule: 'migrations', message: `names the GENERA ${kind} ${name}` });
        }
      }
    });
  }
  return { skipped: false, files: files.length, findings };
}

/** The whole check over a repository root. */
export function run(root = process.cwd()) {
  const declared = declaredPackages(root);
  const coreFiles = walk(join(root, 'lib', 'correos'));
  const thinFiles = thinLayerFiles(root);
  const uiKitFiles = walk(join(root, 'components', 'ui', 'kit'));
  const findings = [
    ...coreFiles.flatMap((file) => scanFile(root, file, 'core', declared)),
    ...thinFiles.flatMap((file) => scanFile(root, file, 'thin', declared)),
    ...uiKitFiles.flatMap((file) => scanFile(root, file, 'uikit', declared)),
  ];
  let sqlFiles = 0;
  for (const dir of KIT_SQL_DIRS) {
    const sql = checkKitMigrations(dir, GENERA_NAMES, root);
    if (sql.skipped) findings.push({ file: dir, line: 0, rule: 'migrations', message: 'the kit folder is missing (rule d is switched on)' });
    else sqlFiles += sql.files;
    findings.push(...sql.findings);
  }
  return {
    findings,
    stats: { core: coreFiles.length, thin: thinFiles.length, uiKit: uiKitFiles.length, sql: sqlFiles },
  };
}

export function main(argv, root = process.cwd()) {
  let result;
  try {
    result = run(root);
  } catch (error) {
    console.error(`::error::The Correos kit check could not run: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  if (argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
    return result.findings.length ? 1 : 0;
  }
  const { core, thin, uiKit, sql } = result.stats;
  if (core < 10 || thin < 20 || uiKit < 5 || sql < 10) {
    console.error(`::error::The Correos kit check found suspiciously little to scan (${core} core, ${thin} thin-layer, ${uiKit} UI-kit, ${sql} kit SQL files). Refusing to report success on an empty walk.`);
    return 2;
  }
  if (result.findings.length) {
    console.error('::error::The Correos kit boundary is breached.');
    for (const f of result.findings) console.error(`  ${f.file}:${f.line}  [${f.rule}] ${f.message}`);
    return 1;
  }
  console.log(
    `OK: Correos kit boundary holds (${core} core, ${thin} thin-layer, ${uiKit} UI-kit files; ${sql} kit SQL files name nothing of GENERA).`
  );
  return 0;
}

const invokedDirectly = typeof process.argv[1] === 'string' && process.argv[1].endsWith('check-correos-kit.mjs');
if (invokedDirectly) process.exit(main(process.argv.slice(2)));
