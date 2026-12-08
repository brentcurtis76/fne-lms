// @vitest-environment node
/**
 * The kit's assembly tool (`kit/correos/tools/build-kit.mjs`, release 5). It is run for real into temporary folders
 * (never into the repository): the refusals, what is copied and left out, the manifest, and its check on the result
 * with planted bad files (a check that cannot be shown to catch each bad shape is no evidence).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import {
  buildKit,
  checkKit,
  configForKit,
  E2E_CONFIG_IMPORT,
  EXCLUDED,
  KitRefusal,
  KNOWN_CORE_LINES,
  NEVER_IN_KIT,
  prepareTarget,
  REPO_ROOT,
} from '../../kit/correos/tools/build-kit.mjs';
import { thinLayerFiles } from '../../scripts/ci/check-correos-kit.mjs';

type Manifest = {
  sourceCommit: string | null;
  excluded: string[];
  replaced: { path: string; from: string; note: string }[];
  builtAt: string;
  dependencies: Record<string, { range: string; installed: string | null }>;
  devDependencies: Record<string, { range: string; installed: string | null }>;
  files: { path: string; sha256: string; bytes: number }[];
  findings: unknown[];
};

const scratch = mkdtempSync(join(tmpdir(), 'correos-kit-build-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(relative(dir, full).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

describe('the target folder', () => {
  it('refuses a folder that holds anything but .git, and writes nothing into it', () => {
    const target = join(scratch, 'not-empty');
    mkdirSync(target);
    writeFileSync(join(target, 'README.md'), 'mine');
    expect(() => buildKit(target)).toThrow(KitRefusal);
    expect(readdirSync(target)).toEqual(['README.md']);
  });

  it('refuses a file in place of the folder, and no target at all', () => {
    const file = join(scratch, 'a-file');
    writeFileSync(file, 'x');
    expect(() => prepareTarget(file)).toThrow(KitRefusal);
    expect(() => prepareTarget('')).toThrow(KitRefusal);
  });

  it('accepts a folder that holds only .git (and keeps it)', () => {
    const target = join(scratch, 'only-git');
    mkdirSync(join(target, '.git'), { recursive: true });
    writeFileSync(join(target, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    const result = buildKit(target);
    expect(result.findings).toEqual([]);
    expect(readFileSync(join(target, '.git', 'HEAD'), 'utf8')).toBe('ref: refs/heads/main\n');
  });
});

describe('a built kit', () => {
  const target = join(scratch, 'kit');
  let manifest: Manifest;
  let files: string[];

  beforeAll(() => {
    const result = buildKit(target, { now: new Date('2026-12-03T12:00:00Z') });
    expect(result.findings).toEqual([]);
    manifest = JSON.parse(readFileSync(join(target, 'MANIFEST.json'), 'utf8'));
    files = filesUnder(target).filter((file) => file !== 'MANIFEST.json');
  });

  it('holds the core with its unit tests, the screens, the UI kit, the database and the Tailwind files', () => {
    for (const file of ['lib/correos/engine.ts', 'lib/correos/__tests__/engine.test.ts', 'components/correos/CorreosNav.tsx', 'components/ui/kit/index.ts']) {
      expect(files).toContain(file);
    }
    // Release 9: the editable picture (9a), dragging blocks (9b), and 9c's unit tests of the drawing.
    for (const file of ['components/correos/EmailPicture.tsx', 'components/correos/BlockDrag.tsx', 'lib/correos/__tests__/leftovers-r9.test.ts', 'lib/correos/__tests__/draw-unchecked.ts']) {
      expect(files).toContain(file);
    }
    expect(files.filter((file) => file.startsWith('kit/correos/supabase/migrations/')).length).toBeGreaterThanOrEqual(13);
    expect(files).toContain('kit/correos/supabase/README.md');
    expect(files).toContain('kit/correos/tailwind/correos-preset.js');
    expect(files).toContain('kit/correos/tailwind/correos-tokens.css');
    expect(files.some((file) => file.startsWith('kit/correos/host-sample/') || file.startsWith('kit/correos/tools/'))).toBe(false);
  });

  it('holds every thin-layer page and route of the repository except the excluded ones', () => {
    const thin = thinLayerFiles(REPO_ROOT)
      .map((file: string) => relative(REPO_ROOT, file).split(sep).join('/'))
      .filter((file: string) => !EXCLUDED.includes(file));
    for (const file of thin) expect(files).toContain(file);
  });

  it('leaves out the GENERA-only pages, routes and adapters, and has the neutral webhook in place of GENERA\'s', () => {
    for (const file of NEVER_IN_KIT) expect(files).not.toContain(file);
    // Release 7: the screen «add the users of your platform» is the kit's; the pasantías screen stays GENERA's.
    expect(files.some((file) => /pasantias/.test(file))).toBe(false);
    const webhook = readFileSync(join(target, 'pages/api/webhooks/resend.ts'), 'utf8');
    expect(webhook).toBe(readFileSync(join(REPO_ROOT, 'kit/correos/host-sample/pages/api/webhooks/resend.ts'), 'utf8'));
    expect(webhook).not.toMatch(/record_password_recovery_delivery|record_notification_email_bounce/);
  });

  it('has the sample host as lib/correos-host (with its unit tests), its pages and its public files at the root', () => {
    const host = files.filter((file) => file.startsWith('lib/correos-host/'));
    const sample = join(REPO_ROOT, 'kit/correos/host-sample');
    expect(host).toEqual(
      [
        ...readdirSync(sample)
          .filter((name) => statSync(join(sample, name)).isFile())
          .map((name) => `lib/correos-host/${name}`),
        ...readdirSync(join(sample, '__tests__')).map((name) => `lib/correos-host/__tests__/${name}`),
      ].sort()
    );
    expect(host).toContain('lib/correos-host/origin-limit.ts');
    expect(host).toContain('lib/correos-host/__tests__/origin-limit.test.ts');
    expect(host).toContain('lib/correos-host/__tests__/outbox.test.ts');
    expect(readFileSync(join(target, 'lib/correos-host/host.ts'), 'utf8')).toBe(readFileSync(join(REPO_ROOT, 'kit/correos/host-sample/host.ts'), 'utf8'));
    expect(files).toContain('pages/correos-login.tsx');
    expect(files).toContain('public/correos/logo.png');
    // Release 8 (8e): the starting designs' placeholder pictures, carried from the sample host's public folder.
    for (const name of ['cabecera.png', 'noticia-1.png', 'noticia-2.png', 'noticia-3.png']) expect(files).toContain(`public/correos/disenos/${name}`);
    expect(files).toContain('lib/correos/designs.ts');
  });

  it('has the browser tests under tests/correos-e2e, their config and INSTALL.md at the root, and Playwright as a dev package', () => {
    const e2eSource = readdirSync(join(REPO_ROOT, 'kit/correos/tests/e2e')).sort();
    expect(files.filter((file) => file.startsWith('tests/correos-e2e/')).map((file) => file.slice('tests/correos-e2e/'.length))).toEqual(e2eSource);
    expect(e2eSource.filter((name) => name.endsWith('.spec.ts'))).toEqual([
      'boletin.spec.ts',
      'campanas.spec.ts',
      'importar.spec.ts',
      'listas-contactos.spec.ts',
      'usuarios.spec.ts',
    ]);
    // Byte for byte except its one import line, rewritten to the kit's layout (and that import resolves: the check passed).
    const configSource = readFileSync(join(REPO_ROOT, 'kit/correos/tests/playwright.correos.config.ts'), 'utf8');
    const configInKit = readFileSync(join(target, 'playwright.correos.config.ts'), 'utf8');
    expect(configInKit).toBe(configForKit(configSource));
    expect(configInKit).toContain("from './tests/correos-e2e/local-only';");
    expect(configInKit).not.toContain(E2E_CONFIG_IMPORT.from);
    const changed = configInKit.split('\n').filter((line, i) => line !== configSource.split('\n')[i]);
    expect(changed).toHaveLength(1);
    expect(changed[0].endsWith(E2E_CONFIG_IMPORT.to)).toBe(true);
    expect(readFileSync(join(target, 'INSTALL.md'), 'utf8')).toBe(readFileSync(join(REPO_ROOT, 'kit/correos/INSTALL.md'), 'utf8'));
    expect(files.some((file) => file.startsWith('kit/correos/tests/'))).toBe(false);
    expect(manifest.devDependencies['@playwright/test']?.range).toBeTruthy();
    expect(manifest.dependencies['@playwright/test']).toBeUndefined();
  });

  it('lists in the manifest exactly the files copied, each with its sha256 and size', () => {
    expect(manifest.files.map((file) => file.path).sort()).toEqual(files);
    for (const entry of manifest.files) {
      const buffer = readFileSync(join(target, entry.path));
      expect(entry.sha256).toBe(createHash('sha256').update(buffer).digest('hex'));
      expect(entry.bytes).toBe(buffer.length);
    }
    expect(manifest.builtAt).toBe('2026-12-03T12:00:00.000Z');
    expect(manifest.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.findings).toEqual([]);
  });

  it('tells the truth about what it left out: nothing under excluded is in the kit, the webhook is under replaced', () => {
    const paths = manifest.files.map((file) => file.path);
    for (const path of manifest.excluded) {
      expect(paths).not.toContain(path);
      expect(existsSync(join(target, path))).toBe(false);
    }
    expect(manifest.excluded).not.toContain('pages/api/webhooks/resend.ts');
    expect([...manifest.excluded, ...manifest.replaced.map((entry) => entry.path)].sort()).toEqual([...EXCLUDED].sort());
    expect(manifest.replaced).toEqual([
      expect.objectContaining({ path: 'pages/api/webhooks/resend.ts', from: 'kit/correos/host-sample/pages/api/webhooks/resend.ts' }),
    ]);
    expect(paths).toContain('pages/api/webhooks/resend.ts');
  });

  it('ships no document that names a kit file the kit does not hold (the schema comparison tool stays upstream)', () => {
    const documents = files.filter((file) => file.endsWith('.md'));
    expect(documents).toEqual(expect.arrayContaining(['INSTALL.md', 'kit/correos/supabase/README.md']));
    // A path into the kit's own folders, as a document writes it (a `*` is a wildcard, a trailing `/` a folder).
    const KIT_PATH = /(?:kit\/correos|lib\/correos-host|lib\/correos|components\/correos|tests\/correos-e2e)\/[A-Za-z0-9_.*/-]*/g;
    const missing: string[] = [];
    let named = 0;
    for (const document of documents) {
      const text = readFileSync(join(target, document), 'utf8');
      expect(text).not.toMatch(/compare-schema/);
      for (const match of text.matchAll(KIT_PATH)) {
        const path = match[0].replace(/[.]+$/, '');
        const pattern = new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}${path.endsWith('/') ? '' : '(?:$|/)'}`);
        named += 1;
        if (!files.some((file) => pattern.test(file))) missing.push(`${document}: ${path}`);
      }
    }
    expect(named).toBeGreaterThan(10);
    expect(missing).toEqual([]);
    expect(files.some((file) => file.includes('compare-schema'))).toBe(false);
  });

  it("names GENERA's version of every package the copied files import", () => {
    const declared = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
    const all = { ...declared.devDependencies, ...declared.dependencies };
    for (const name of ['next', 'react', 'react-dom', '@supabase/supabase-js', '@supabase/auth-helpers-nextjs', '@react-email/components', '@react-email/render', 'lucide-react', '@radix-ui/react-dialog', 'svix', 'formidable', 'file-type']) {
      expect(manifest.dependencies[name]?.range).toBe(all[name]);
    }
    for (const name of ['tailwindcss', 'typescript', 'vitest']) expect(manifest.devDependencies[name]?.range).toBe(all[name]);
  });

  it("names the editor's packages (release 8, K3) with GENERA's range and the installed version, as run-time packages", () => {
    const declared = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
    const all = { ...declared.devDependencies, ...declared.dependencies };
    const editor = ['@tiptap/core', '@tiptap/extension-link', '@tiptap/extension-text-align', '@tiptap/react', '@tiptap/starter-kit'];
    for (const name of editor) {
      expect(manifest.dependencies[name]?.range, name).toBe(all[name]);
      expect(manifest.dependencies[name]?.installed, name).toMatch(/^\d+\.\d+\.\d+/);
      expect(manifest.devDependencies[name], name).toBeUndefined();
    }
    // Every editor package the kit imports is one of these (the list above is the whole list, not a sample).
    expect(Object.keys(manifest.dependencies).filter((name) => name.startsWith('@tiptap/'))).toEqual(editor);
    // INSTALL.md's package step names each of them, as it names the others.
    const install = readFileSync(join(target, 'INSTALL.md'), 'utf8');
    const step = install.slice(install.indexOf('### 2.3'), install.indexOf('### 2.4'));
    for (const name of editor) expect(step, name).toContain(`\`${name}\``);
  });

  it("names the drag packages (release 9, K2) with GENERA's range and the installed version, and INSTALL.md names them and @tiptap/pm", () => {
    const declared = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
    const all = { ...declared.devDependencies, ...declared.dependencies };
    const drag = ['@dnd-kit/core', '@dnd-kit/modifiers', '@dnd-kit/sortable', '@dnd-kit/utilities'];
    for (const name of drag) {
      expect(manifest.dependencies[name]?.range, name).toBe(all[name]);
      expect(manifest.dependencies[name]?.installed, name).toMatch(/^\d+\.\d+\.\d+/);
      expect(manifest.devDependencies[name], name).toBeUndefined();
    }
    expect(Object.keys(manifest.dependencies).filter((name) => name.startsWith('@dnd-kit/'))).toEqual(drag);
    const install = readFileSync(join(target, 'INSTALL.md'), 'utf8');
    const step = install.slice(install.indexOf('### 2.3'), install.indexOf('### 2.4'));
    for (const name of [...drag, '@tiptap/pm']) expect(step, name).toContain(`\`${name}\``);
    // TipTap's own companion is installed with @tiptap/core; the step says what to do when npm reports it missing.
    expect(step).toMatch(/npm install @tiptap\/pm@\d+\.\d+\.\d+/);
  });

  it('says that the TipTap ranges allow later 2.x versions, and that a header picture is moved from the form (release 9, fix 3)', () => {
    const install = readFileSync(join(target, 'INSTALL.md'), 'utf8').replace(/\s+/g, ' ');
    const step = install.slice(install.indexOf('### 2.3'), install.indexOf('### 2.4'));
    expect(step).toContain('caret ranges');
    expect(step).toContain('which allow any later 2.x version');
    expect(step).toContain('not a promise');
    expect(step).not.toContain('newest TipTap 2.27.x');
    expect(install).toContain('A header picture has no handle inside the email: it is moved from the form');
  });

  it("holds none of GENERA's colours (hex or as Tailwind's three numbers) and none of its logo or picture files (release 8, K4)", () => {
    const brandSource = readFileSync(join(REPO_ROOT, 'lib/correos-host/brand.ts'), 'utf8');
    // GENERA's brand colours, less the two the kit's sample shares by nature: white and Tailwind's grey-500.
    const shared = new Set(['#ffffff', '#6b7280']);
    const colours = [...new Set((brandSource.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((value) => value.toLowerCase()))].filter((value) => !shared.has(value));
    expect(colours.length).toBeGreaterThanOrEqual(7);
    const triplets = colours.map((value) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)).join(' '));
    const pictures = [...brandSource.matchAll(/'\/(?:logos|images)\/([^']+)'/g)].map((match) => match[1]);
    expect(pictures).toEqual(expect.arrayContaining(['correos-logo-gold.png']));
    const found: string[] = [];
    for (const file of files) {
      const buffer = readFileSync(join(target, file));
      if (buffer.includes(0)) continue; // a picture: no text to search
      const text = buffer.toString('utf8').toLowerCase();
      for (const value of [...colours, ...triplets, ...pictures.map((name) => name.toLowerCase())]) {
        if (text.includes(value)) found.push(`${file}: ${value}`);
      }
    }
    expect(found).toEqual([]);
    // The kit's pictures are the sample's own, never GENERA's logos.
    for (const file of files.filter((name) => name.startsWith('public/'))) expect(file.startsWith('public/correos/'), file).toBe(true);
  });

  it('holds the screen «add the users of your platform», its route and the sample\'s people file, and none of GENERA\'s adapters (release 7)', () => {
    const page = 'pages/admin/correos/usuarios.tsx';
    const route = 'pages/api/admin/correos/usuarios.ts';
    expect(files).toEqual(expect.arrayContaining([page, route, 'lib/correos-host/people.ts', 'lib/correos/people-screen.ts', 'lib/correos/people-source.ts', 'components/correos/PickPeople.tsx']));
    // The page and the route are GENERA's files byte for byte; the people file is the sample's, never GENERA's.
    for (const file of [page, route]) expect(readFileSync(join(target, file), 'utf8')).toBe(readFileSync(join(REPO_ROOT, file), 'utf8'));
    const people = readFileSync(join(target, 'lib/correos-host/people.ts'), 'utf8');
    expect(people).toBe(readFileSync(join(REPO_ROOT, 'kit/correos/host-sample/people.ts'), 'utf8'));
    expect(people).not.toBe(readFileSync(join(REPO_ROOT, 'lib/correos-host/people.ts'), 'utf8'));
    for (const adapter of ['lib/correos-host/staff.ts', 'lib/correos-host/pasantias.ts', 'pages/admin/correos/pasantias.tsx', 'pages/api/admin/correos/pasantias.ts']) {
      expect(files).not.toContain(adapter);
    }
    // What the page and the route import: only the kit's parts and the host's one people file (plus the host's
    // shell, guard and admin route, as every kit screen).
    const importsOf = (file: string) => [...readFileSync(join(target, file), 'utf8').matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    expect(importsOf(page).filter((spec) => spec.includes('correos-host/'))).toEqual([
      '../../../lib/correos-host/shell',
      '../../../lib/correos-host/page-guard',
      '../../../lib/correos-host/people',
    ]);
    expect(importsOf(route).filter((spec) => spec.includes('correos-host/'))).toEqual([
      '../../../../lib/correos-host/admin-route',
      '../../../../lib/correos-host/people',
    ]);
    // The kit's shared parts carry no GENERA word for people: such words arrive from the host file as data.
    for (const file of files.filter((name) => /^(lib\/correos|components\/correos)\/[^_]/.test(name) && !name.includes('__tests__'))) {
      const text = readFileSync(join(target, file), 'utf8');
      expect(text, file).not.toMatch(/colegio de prueba|'profiles'|\bf\.colegio\b/i);
    }
  });

  it('finds the known core lines and nothing else of GENERA', () => {
    const result = checkKit(target, [...Object.keys(manifest.dependencies), ...Object.keys(manifest.devDependencies)]);
    expect(result.findings).toEqual([]);
    expect(result.knownMet).toHaveLength(KNOWN_CORE_LINES.length);
  });

  describe('its check catches', () => {
    const packages = () => [...Object.keys(manifest.dependencies), ...Object.keys(manifest.devDependencies)];
    const plant = (file: string, text: string) => {
      const path = join(target, file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, text);
      return () => rmSync(path);
    };
    const findingsOf = () => checkKit(target, packages()).findings as { file: string; rule: string; message: string }[];

    it('an import of a file the kit does not hold', () => {
      const undo = plant('components/correos/Bad.tsx', "import { x } from '../layout/MainLayout';\nexport const y = x;\n");
      try {
        expect(findingsOf()).toEqual([expect.objectContaining({ file: 'components/correos/Bad.tsx', rule: 'imports' })]);
      } finally {
        undo();
      }
    });

    it('a package that is not in the manifest, and a path alias', () => {
      const undo = plant('lib/correos-host/bad.ts', "import a from 'left-pad';\nimport b from '@/lib/api-auth';\nexport { a, b };\n");
      try {
        expect(findingsOf().map((f) => f.message)).toEqual([expect.stringContaining('left-pad'), expect.stringContaining('@/lib/api-auth')]);
      } finally {
        undo();
      }
    });

    it('each GENERA word, in code, comments and other text files', () => {
      const words = ['Genera', 'Nueva Educación', 'nuevaeducacion.org', '--fne-black', 'pasantías', 'tractor_signups', 'generaBrand', 'GENERA_LOGO_PATH'];
      const undos = words.map((word, index) => plant(`lib/correos-host/word-${index}.${index % 2 ? 'md' : 'ts'}`, `// ${word}\n`));
      try {
        const found = findingsOf();
        expect(found).toHaveLength(words.length);
        expect(found.every((f) => f.rule === 'brand')).toBe(true);
      } finally {
        undos.forEach((undo) => undo());
      }
    });

    it('a module loaded by a computed name, with its line', () => {
      const undo = plant('lib/correos-host/dynamic.ts', "const name = './db';\nexport const load = () => import(name);\nexport const old = (p: string) => require(p);\n");
      try {
        expect(findingsOf()).toEqual([
          expect.objectContaining({ file: 'lib/correos-host/dynamic.ts', line: 2, rule: 'imports', message: expect.stringContaining('computed name') }),
          expect.objectContaining({ file: 'lib/correos-host/dynamic.ts', line: 3, rule: 'imports', message: expect.stringContaining('computed name') }),
        ]);
      } finally {
        undo();
      }
    });

    it('a GENERA-only file put back', () => {
      const undo = plant('lib/correos-host/staff.ts', 'export const x = 1;\n');
      try {
        expect(findingsOf()).toEqual([expect.objectContaining({ file: 'lib/correos-host/staff.ts', rule: 'excluded' })]);
      } finally {
        undo();
      }
    });

    it("the kit's people route pointed at GENERA's adapter (release 7)", () => {
      const route = join(target, 'pages/api/admin/correos/usuarios.ts');
      const original = readFileSync(route, 'utf8');
      writeFileSync(route, original.replace("lib/correos-host/people';", "lib/correos-host/staff';"));
      try {
        expect(findingsOf()).toEqual([
          expect.objectContaining({ file: 'pages/api/admin/correos/usuarios.ts', rule: 'imports', message: expect.stringContaining('lib/correos-host/staff') }),
        ]);
      } finally {
        writeFileSync(route, original);
      }
    });

    it('the pasantías screen put back', () => {
      const undo = plant('pages/admin/correos/pasantias.tsx', 'export default function P() { return null; }\n');
      try {
        expect(findingsOf()).toEqual([expect.objectContaining({ file: 'pages/admin/correos/pasantias.tsx', rule: 'excluded' })]);
      } finally {
        undo();
      }
    });

    it('a known core line that no longer matches (the list can only shrink)', () => {
      const stale = [...KNOWN_CORE_LINES, { file: 'lib/correos/labels.ts', text: "gone_source: 'Ya no existe'," }];
      const found = checkKit(target, packages(), stale).findings as { message: string }[];
      expect(found).toEqual([expect.objectContaining({ message: expect.stringContaining('no longer matches') })]);
    });
  });

  it("refuses a config whose guard import line is missing or doubled (nothing else is rewritten)", () => {
    expect(() => configForKit('export default {};\n')).toThrow(KitRefusal);
    expect(() => configForKit(`import a ${E2E_CONFIG_IMPORT.from}\nimport b ${E2E_CONFIG_IMPORT.from}\n`)).toThrow(KitRefusal);
    expect(configForKit(`// note\nimport a ${E2E_CONFIG_IMPORT.from}\n`)).toBe(`// note\nimport a ${E2E_CONFIG_IMPORT.to}\n`);
  });

  it('the scratch kit folder is not the repository', () => {
    expect(existsSync(join(target, '.git'))).toBe(false);
    expect(target.startsWith(REPO_ROOT)).toBe(false);
  });
});
