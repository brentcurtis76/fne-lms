#!/usr/bin/env node
/**
 * Assembles the Correos kit from this repository's live files plus the neutral sample host (release 5).
 *
 * USAGE (from the repository root):
 *   node kit/correos/tools/build-kit.mjs <target folder>
 *
 * The target must not exist, or be empty except for `.git`; anything else is refused before a file is written.
 *
 * WHAT IT COPIES (paths kept, unless said otherwise)
 *   - `lib/correos/**` (the core, with its unit tests in `lib/correos/__tests__/`);
 *   - `components/correos/**` and `components/ui/kit/**`;
 *   - the thin layer's pages and API routes, found by the same globs as the boundary check
 *     (`THIN_LAYER` of `scripts/ci/check-correos-kit.mjs`), minus EXCLUDED below;
 *   - `kit/correos/host-sample/` as the host: its top-level files go to `lib/correos-host/`, its `__tests__/`
 *     folder (the sample host's unit tests) to `lib/correos-host/__tests__/`, its `pages/` folder to `pages/` (the
 *     neutral Resend webhook and the optional sign-in page), its `public/` folder to `public/`;
 *   - `kit/correos/supabase/**` and `kit/correos/tailwind/**`;
 *   - the kit's browser tests: `kit/correos/tests/e2e/**` to `tests/correos-e2e/**`, and
 *     `kit/correos/tests/playwright.correos.config.ts` to the target's root (run with
 *     `npx playwright test -c playwright.correos.config.ts`). The config imports its guard from the tests' folder;
 *     that ONE import line (E2E_CONFIG_IMPORT) is rewritten from the repository's layout to the kit's, and the copy is
 *     refused when the line is not there exactly once. Every other file is copied byte for byte;
 *   - `kit/correos/INSTALL.md` to `INSTALL.md` at the target's root, when it exists;
 *   - and writes `MANIFEST.json` at the target's root: the source commit, the date, every copied file with its
 *     sha256 and size, the npm packages the copied files import, with GENERA's declared range and installed
 *     version of each, `excluded` (the repository's files left out, none of which is in the kit) and `replaced`
 *     (a path the kit holds with the sample's own file instead of the repository's: the Resend webhook).
 *
 * EXCLUDED (GENERA's alone): the «pasantías» import page and its API route, and GENERA's
 * `pages/api/webhooks/resend.ts`, which also serves GENERA's own notification mail; the sample's webhook route, with
 * only the campaign part, takes its place. The screen «add the users of your platform»
 * (`pages/admin/correos/usuarios.tsx`) and its route ARE copied (release 7): they import only the kit and the host's
 * one people file, `lib/correos-host/people.ts`, which comes from the sample like the rest of the host folder.
 * GENERA's host files (among them its adapters `staff.ts` and `pasantias.ts`, and its own `people.ts`) are never
 * copied: the host folder comes from the sample. NEVER_IN_KIT names the pasantías page and route and the two
 * adapters by hand.
 *
 * THE CHECK ON THE RESULT (after copying; exit 1 on any finding, the target is left for inspection)
 *   a. every import of every source file resolves: a relative one to a file inside the target, a bare one to a
 *      node builtin or to a package of the manifest; no `@/` alias, no absolute path; and no `import()`, `require()`
 *      or `vi.mock()`-style call loads a module by a computed name (what it loads cannot be checked);
 *   b. no file contains a GENERA brand word: the check script's `BRAND_WORDS` plus `fne`, `pasant` and `tractor`.
 *      KNOWN_CORE_LINES lists the few lines of the core that still hold such a word as DATA (a source value of
 *      GENERA's database, `lib/correos/` behaviour, owned by the core): each is matched by its exact text, reported
 *      on every run and recorded in the manifest, and an entry that no longer matches is itself a finding, so the
 *      list can only shrink;
 *   c. no GENERA-only file (NEVER_IN_KIT: the pasantías page and route, GENERA's two host adapters) is in the target.
 *
 * Exit 0 = built and clean, 1 = built with findings, 2 = refused or could not run.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { builtinModules } from 'node:module';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { BRAND_WORDS, computedLoads, moduleSpecifiers, packageName, THIN_LAYER, thinLayerFiles } from '../../../scripts/ci/check-correos-kit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
/** The repository root this tool lives in. */
export const REPO_ROOT = resolve(HERE, '..', '..', '..');

const toPosix = (p) => p.split(sep).join('/');

/**
 * Thin-layer files that are GENERA's alone (or replaced by the sample's own). The screen «add the users of your
 * platform» and its route are not here since release 7: the kit holds them.
 */
export const EXCLUDED = [
  'pages/admin/correos/pasantias.tsx',
  'pages/api/admin/correos/pasantias.ts',
  'pages/api/webhooks/resend.ts',
];

/**
 * Files that must never be in the kit, whatever the folders hold: the pasantías screen and route, and GENERA's
 * two host adapters, named by hand (not derived from EXCLUDED, so a change there cannot let one in).
 */
export const NEVER_IN_KIT = [
  'pages/admin/correos/pasantias.tsx',
  'pages/api/admin/correos/pasantias.ts',
  'lib/correos-host/staff.ts',
  'lib/correos-host/pasantias.ts',
];

/** The folders copied whole, paths kept. */
export const WHOLE_FOLDERS = ['lib/correos', 'components/correos', 'components/ui/kit', 'kit/correos/supabase', 'kit/correos/tailwind'];

export const HOST_SAMPLE_DIR = 'kit/correos/host-sample';
/** The kit's browser tests and their config, and where they go in the target. */
export const E2E_SOURCE_DIR = 'kit/correos/tests/e2e';
export const E2E_TARGET_DIR = 'tests/correos-e2e';
export const E2E_CONFIG_SOURCE = 'kit/correos/tests/playwright.correos.config.ts';
export const E2E_CONFIG_TARGET = 'playwright.correos.config.ts';
export const INSTALL_SOURCE = 'kit/correos/INSTALL.md';
/** The one line of the browser tests' config that differs between the repository's layout and the kit's. */
export const E2E_CONFIG_IMPORT = { from: "from './e2e/local-only';", to: `from './${E2E_TARGET_DIR}/local-only';` };
/** The sample host's unit tests, and where they go in the target. */
export const HOST_TESTS_DIR = '__tests__';

/**
 * Brand words: the check script's, plus three more names of GENERA's own products, plus an identifier that starts
 * with the brand (`generaBrand`, `GENERA_LOGO_PATH`), which the check script's whole-word rule lets through.
 */
export const KIT_BRAND_WORDS = [...BRAND_WORDS, /\bfne/i, /pasant/i, /tractor/i, /\b(?:genera|Genera)(?=[A-Z_])|\bGENERA_/];

/**
 * Lines of the core that still hold a GENERA word as data (release 5, part 4a). They are `lib/correos/` behaviour
 * (the label of GENERA's old contact sources, and the source lists of the core's in-memory test database), not this
 * tool's to change. Each is matched by its exact trimmed text in its file. Release 7 removed the source type's line:
 * `ContactSource` no longer names GENERA's sources (each host adds its own by declaration merging).
 */
export const KNOWN_CORE_LINES = [
  { file: 'lib/correos/labels.ts', text: "pasantia_leads: 'Interesada en pasantías'," },
  { file: 'lib/correos/labels.ts', text: "tractor_signups: 'Formulario antiguo'," },
  {
    file: 'lib/correos/__tests__/memory-db.ts',
    text: "if (!oneOf(row.source, ['manual', 'csv_import', 'profiles', 'tractor_signups', 'pasantia_leads', 'other'])) return 'email_contacts_source_check';",
  },
  {
    file: 'lib/correos/__tests__/memory-db.ts',
    text: "if (!oneOf(row.joined_via, ['manual', 'csv_import', 'profiles', 'pasantia_leads', 'signup_form'])) return 'email_list_members_joined_via_check';",
  },
];

/**
 * Packages the manifest always names (the stack the kit is built for), besides the ones the copied files import.
 * `dev` ones are needed to type-check, style or test, not at run time.
 */
export const ALWAYS_PACKAGES = ['next', 'react', 'react-dom', '@supabase/supabase-js', 'lucide-react', '@radix-ui/react-dialog'];
export const ALWAYS_DEV_PACKAGES = ['typescript', 'tailwindcss', 'postcss', 'autoprefixer', '@types/react', '@types/node'];

const SOURCE_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const RESOLVE_EXT = ['', ...SOURCE_EXT, '.json'];
const TEXT_EXT = new Set([...SOURCE_EXT, '.json', '.md', '.sql', '.css', '.txt', '.sh', '.yml', '.yaml']);
const builtins = new Set(builtinModules);

const isSource = (file) => SOURCE_EXT.includes(extname(file)) && !file.endsWith('.d.ts');
const isTestPath = (rel) =>
  rel.split('/').includes('__tests__') || /\.test\.[cm]?[jt]sx?$/.test(rel) || rel.startsWith(`${E2E_TARGET_DIR}/`) || rel === E2E_CONFIG_TARGET;

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.DS_Store') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function parse(file, source) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : file.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.JS;
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
}

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

/** Refuses a target that exists and holds anything but `.git`. Returns the absolute target. */
export function prepareTarget(target) {
  if (!target) throw new KitRefusal('give the target folder: node kit/correos/tools/build-kit.mjs <target folder>');
  const abs = resolve(target);
  if (existsSync(abs)) {
    if (!statSync(abs).isDirectory()) throw new KitRefusal(`the target is not a folder: ${abs}`);
    const others = readdirSync(abs).filter((name) => name !== '.git');
    if (others.length) throw new KitRefusal(`the target is not empty (only .git may be there): ${abs} holds ${others.slice(0, 5).join(', ')}${others.length > 5 ? ', …' : ''}`);
  } else {
    mkdirSync(abs, { recursive: true });
  }
  return abs;
}

export class KitRefusal extends Error {}

/** Every file to copy: `{ from, to }`, both relative (from: to the repository root; to: to the target). */
export function planCopy(root = REPO_ROOT) {
  const plan = new Map();
  const add = (from, to) => {
    if (plan.has(to)) throw new KitRefusal(`two sources for one kit path: ${to}`);
    plan.set(to, from);
  };
  for (const folder of WHOLE_FOLDERS) {
    const abs = join(root, folder);
    if (!existsSync(abs)) throw new KitRefusal(`a kit folder is missing: ${folder}`);
    for (const file of walkFiles(abs)) {
      const rel = toPosix(relative(root, file));
      add(rel, rel);
    }
  }
  for (const file of thinLayerFiles(root)) {
    const rel = toPosix(relative(root, file));
    if (EXCLUDED.includes(rel) || rel.startsWith('components/correos/')) continue;
    add(rel, rel);
  }
  const hostAbs = join(root, HOST_SAMPLE_DIR);
  if (!existsSync(hostAbs)) throw new KitRefusal(`the sample host is missing: ${HOST_SAMPLE_DIR}`);
  for (const file of walkFiles(hostAbs)) {
    const inner = toPosix(relative(hostAbs, file));
    const rel = toPosix(relative(root, file));
    if (inner.startsWith('pages/') || inner.startsWith('public/')) add(rel, inner);
    else if (!inner.includes('/') || inner.startsWith(`${HOST_TESTS_DIR}/`)) add(rel, `lib/correos-host/${inner}`);
    else throw new KitRefusal(`a sample host file in an unknown folder: ${rel}`);
  }
  const e2eAbs = join(root, E2E_SOURCE_DIR);
  if (!existsSync(e2eAbs)) throw new KitRefusal(`the kit's browser tests are missing: ${E2E_SOURCE_DIR}`);
  for (const file of walkFiles(e2eAbs)) {
    add(toPosix(relative(root, file)), `${E2E_TARGET_DIR}/${toPosix(relative(e2eAbs, file))}`);
  }
  if (!existsSync(join(root, E2E_CONFIG_SOURCE))) throw new KitRefusal(`the browser tests' config is missing: ${E2E_CONFIG_SOURCE}`);
  configForKit(readFileSync(join(root, E2E_CONFIG_SOURCE), 'utf8'));
  add(E2E_CONFIG_SOURCE, E2E_CONFIG_TARGET);
  if (existsSync(join(root, INSTALL_SOURCE))) add(INSTALL_SOURCE, 'INSTALL.md');
  return [...plan.entries()].map(([to, from]) => ({ from, to })).sort((a, b) => a.to.localeCompare(b.to));
}

/** The browser tests' config as the kit holds it: E2E_CONFIG_IMPORT rewritten. Refuses unless the line is there once. */
export function configForKit(source) {
  const count = source.split(E2E_CONFIG_IMPORT.from).length - 1;
  if (count !== 1) throw new KitRefusal(`the browser tests' config must hold the line ${E2E_CONFIG_IMPORT.from} exactly once (found ${count})`);
  return source.replace(E2E_CONFIG_IMPORT.from, E2E_CONFIG_IMPORT.to);
}

function readPackageJson(root) {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
}

function installedVersion(root, name) {
  try {
    return JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version ?? null;
  } catch {
    return null;
  }
}

/** `@types/x` for package `x` (`@types/scope__name` for `@scope/name`). */
const typesPackageOf = (name) => `@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`;

/**
 * The npm packages of the copied files, with GENERA's declared range and installed version. A package imported by a
 * non-test file is a run-time package; one imported only by tests, a `dev` one, like the stack's tools.
 */
export function packagesOf(root, targetFiles) {
  const declared = readPackageJson(root);
  const all = { ...(declared.devDependencies ?? {}), ...(declared.dependencies ?? {}) };
  const runtime = new Set(ALWAYS_PACKAGES);
  const dev = new Set(ALWAYS_DEV_PACKAGES);
  for (const { rel, abs } of targetFiles) {
    if (!isSource(rel)) continue;
    for (const { specifier } of moduleSpecifiers(parse(abs, readFileSync(abs, 'utf8')))) {
      if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('@/') || specifier.startsWith('node:') || builtins.has(specifier)) continue;
      (isTestPath(rel) ? dev : runtime).add(packageName(specifier));
    }
  }
  for (const name of runtime) dev.delete(name);
  for (const name of [...runtime, ...dev]) {
    const types = typesPackageOf(name);
    if (all[types] && !runtime.has(types)) dev.add(types);
  }
  const describe = (names) => {
    const out = {};
    for (const name of [...names].sort()) {
      if (!all[name]) throw new KitRefusal(`a package the kit needs is not declared in package.json: ${name}`);
      out[name] = { range: all[name], installed: installedVersion(root, name) };
    }
    return out;
  };
  return { dependencies: describe(runtime), devDependencies: describe(dev) };
}

function sourceCommit(root) {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim().length > 0;
    return { commit, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

/** Resolves a relative import of `fromAbs` inside `target`: the file it names, or null. */
function resolveInside(target, fromAbs, specifier) {
  const base = resolve(dirname(fromAbs), specifier);
  if (base !== target && !base.startsWith(target + sep)) return null;
  for (const ext of RESOLVE_EXT) {
    const candidate = base + ext;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  for (const ext of SOURCE_EXT) {
    const candidate = join(base, `index${ext}`);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * The check on a built kit. `packages`: the names a bare import may use. Returns findings `{ file, line, rule,
 * message }` and the known core lines it met.
 */
export function checkKit(target, packages, knownLines = KNOWN_CORE_LINES) {
  const abs = resolve(target);
  const findings = [];
  const knownMet = [];
  const allowed = new Set(packages);
  const files = walkFiles(abs).filter((file) => !toPosix(relative(abs, file)).startsWith('.git/'));
  for (const file of files) {
    const rel = toPosix(relative(abs, file));
    if (rel === 'MANIFEST.json') continue;
    const ext = extname(file);
    if (isSource(rel)) {
      const parsed = parse(file, readFileSync(file, 'utf8'));
      for (const { specifier, line } of moduleSpecifiers(parsed)) {
        if (specifier.startsWith('.')) {
          if (!resolveInside(abs, file, specifier)) findings.push({ file: rel, line, rule: 'imports', message: `imports a path that is not in the kit: ${specifier}` });
        } else if (specifier.startsWith('@/') || specifier.startsWith('/') || specifier.startsWith('~')) {
          findings.push({ file: rel, line, rule: 'imports', message: `path alias or absolute path: ${specifier}` });
        } else if (!(specifier.startsWith('node:') || builtins.has(specifier) || allowed.has(packageName(specifier)))) {
          findings.push({ file: rel, line, rule: 'imports', message: `imports a package that is not in the manifest: ${specifier}` });
        }
      }
      for (const { line, text } of computedLoads(parsed)) {
        findings.push({ file: rel, line, rule: 'imports', message: `loads a module by a computed name, which cannot be checked: ${text}` });
      }
    }
    if (TEXT_EXT.has(ext)) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((text, index) => {
        const words = KIT_BRAND_WORDS.filter((word) => word.test(text));
        if (!words.length) return;
        const known = knownLines.find((entry) => entry.file === rel && entry.text === text.trim());
        if (known) knownMet.push({ file: rel, line: index + 1, text: known.text });
        else findings.push({ file: rel, line: index + 1, rule: 'brand', message: `GENERA word ${words.map(String).join(' ')}` });
      });
    }
  }
  for (const entry of knownLines) {
    if (!knownMet.some((met) => met.file === entry.file && met.text === entry.text)) {
      findings.push({ file: entry.file, line: 0, rule: 'brand', message: `a known core line no longer matches (remove it from KNOWN_CORE_LINES): ${entry.text}` });
    }
  }
  for (const rel of NEVER_IN_KIT) {
    if (existsSync(join(abs, rel))) findings.push({ file: rel, line: 0, rule: 'excluded', message: 'a GENERA-only file is in the kit' });
  }
  if (existsSync(join(abs, 'pages/api/webhooks/resend.ts'))) {
    const webhook = readFileSync(join(abs, 'pages/api/webhooks/resend.ts'), 'utf8');
    if (/record_password_recovery_delivery|record_notification_email_bounce/.test(webhook)) {
      findings.push({ file: 'pages/api/webhooks/resend.ts', line: 0, rule: 'excluded', message: "GENERA's webhook route (with its notification mail) is in the kit" });
    }
  }
  return { findings, knownMet };
}

/** Builds the kit into `target`. Throws `KitRefusal` before writing anything when it cannot. */
export function buildKit(target, { root = REPO_ROOT, now = new Date() } = {}) {
  const plan = planCopy(root);
  const abs = prepareTarget(target);
  const files = [];
  for (const { from, to } of plan) {
    const src = join(root, from);
    const dest = join(abs, to);
    mkdirSync(dirname(dest), { recursive: true });
    if (to === E2E_CONFIG_TARGET) writeFileSync(dest, configForKit(readFileSync(src, 'utf8')));
    else copyFileSync(src, dest);
    chmodSync(dest, statSync(src).mode & 0o777);
    const buffer = readFileSync(dest);
    files.push({ path: to, from, sha256: sha256(buffer), bytes: buffer.length });
  }
  const packages = packagesOf(
    root,
    files.map((file) => ({ rel: file.path, abs: join(abs, file.path) }))
  );
  const check = checkKit(abs, [...Object.keys(packages.dependencies), ...Object.keys(packages.devDependencies)]);
  const { commit, dirty } = sourceCommit(root);
  const manifest = {
    kit: 'correos',
    sourceCommit: commit,
    sourceTreeDirty: dirty,
    builtAt: now.toISOString(),
    thinLayerGlobs: THIN_LAYER,
    // Only what the kit does not hold: a path the sample fills with its own file is under `replaced`.
    excluded: EXCLUDED.filter((path) => !files.some((file) => file.path === path)),
    replaced: EXCLUDED.filter((path) => files.some((file) => file.path === path)).map((path) => ({
      path,
      from: files.find((file) => file.path === path).from,
      note: "the repository's own file is left out; the kit holds the sample host's neutral version at the same path",
    })),
    dependencies: packages.dependencies,
    devDependencies: packages.devDependencies,
    knownCoreLines: check.knownMet,
    findings: check.findings,
    files: files.map(({ path, sha256: hash, bytes }) => ({ path, sha256: hash, bytes })),
  };
  writeFileSync(join(abs, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { target: abs, manifest, findings: check.findings, knownMet: check.knownMet };
}

export function main(argv) {
  const target = argv.find((arg) => !arg.startsWith('--'));
  let result;
  try {
    result = buildKit(target);
  } catch (error) {
    console.error(`::error::The Correos kit was not built: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const { manifest, findings, knownMet } = result;
  console.log(`Correos kit: ${manifest.files.length} files into ${result.target} (source ${manifest.sourceCommit ?? 'unknown'}${manifest.sourceTreeDirty ? ', tree not clean' : ''}).`);
  console.log(`Packages: ${Object.keys(manifest.dependencies).join(', ')}; dev: ${Object.keys(manifest.devDependencies).join(', ')}.`);
  for (const met of knownMet) console.warn(`  known core line (GENERA data, owned by lib/correos): ${met.file}:${met.line}`);
  if (findings.length) {
    console.error('::error::The built kit fails its check:');
    for (const f of findings) console.error(`  ${f.file}:${f.line}  [${f.rule}] ${f.message}`);
    return 1;
  }
  console.log('OK: every import resolves inside the kit or to a listed package; no GENERA word outside the known core lines; no GENERA-only file.');
  return 0;
}

const invokedDirectly = typeof process.argv[1] === 'string' && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exit(main(process.argv.slice(2)));
