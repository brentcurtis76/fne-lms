// @vitest-environment node
/**
 * Release 8, fix round 1 (point A1): the two editor pages read the brand from `lib/correos-host/page-brand.ts`,
 * never from `host.ts`, so nothing server-only is reachable from them by the browser guard's own import graph
 * (`scripts/ci/check-browser-boundaries.mjs`, `closure` and `SERVER_ONLY_MODULES`). The sample host has the same
 * shape: `pageBrand` from `page-brand.ts`, which imports only the brand file.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { closure, SERVER_ONLY_MODULES } from '../../scripts/ci/check-browser-boundaries.mjs';

const ROOT = resolve(__dirname, '../..');
const PAGES = ['pages/admin/correos/campanas/nueva.tsx', 'pages/admin/correos/campanas/[id]/index.tsx'];

function reachable(file: string): string[] {
  const seen: Set<string> = closure([join(ROOT, file)]);
  return [...seen].map((f) => relative(ROOT, f).split(sep).join('/').replace(/\.(tsx?|jsx?|mjs|cjs)$/, ''));
}

describe('A1: the editor pages reach nothing server-only', () => {
  for (const page of PAGES) {
    it(`${page} does not reach host.ts nor any server-only module`, () => {
      const modules = reachable(page);
      expect(modules).toContain('lib/correos-host/page-brand');
      expect(modules).not.toContain('lib/correos-host/host');
      for (const serverOnly of SERVER_ONLY_MODULES as string[]) expect(modules, serverOnly).not.toContain(serverOnly);
    });
  }

  it('the sample host gives the pages the same name from the same place, importing only its brand file', () => {
    const source = readFileSync(join(ROOT, 'kit/correos/host-sample/page-brand.ts'), 'utf8');
    expect(source).toMatch(/export function pageBrand\(/);
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    expect(imports.sort()).toEqual(['../correos', './brand']);
    const host = readFileSync(join(ROOT, 'kit/correos/host-sample/host.ts'), 'utf8');
    expect(host).toContain("import { siteBaseUrl } from './page-brand';");
  });

  it('GENERA and the sample answer the same shape', async () => {
    const genera = await import('../../lib/correos-host/page-brand');
    const sample = await import('../../kit/correos/host-sample/page-brand');
    const fromGenera = genera.pageBrand({ headers: { host: 'localhost:3000' } });
    expect(Object.keys(fromGenera).sort()).toEqual(['baseUrl', 'brand']);
    const before = process.env.CORREOS_SITE_URL;
    process.env.CORREOS_SITE_URL = 'https://sitio.example.test/x';
    try {
      const fromSample = sample.pageBrand(null);
      expect(fromSample.baseUrl).toBe('https://sitio.example.test');
      expect(fromSample.brand.palette.length).toBeGreaterThan(1);
    } finally {
      if (before === undefined) delete process.env.CORREOS_SITE_URL;
      else process.env.CORREOS_SITE_URL = before;
    }
  });
});
