/**
 * Release 9, fix 4: the kit's source (`components/correos/**`, `lib/correos/**`) is copied whole to other projects, so
 * its comments describe what the code does and never the host project's own tests or tools.
 *
 * `lib/correos/designs.ts` is left out on purpose and recorded as a leftover: its shape comment still names a host
 * test, and release 9's fix 4 may not touch that file (it carries a pin test).
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const KIT_DIRS = ['components/correos', 'lib/correos'];
const LEFT_OUT = new Set(['lib/correos/designs.ts']);
const HOST_WORDS = /hours[- ]ledger|ledger[- ]hours|inventory test/i;

function sources(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const relative = `${dir}/${name}`;
    if (name === '__tests__' || name === 'node_modules') continue;
    if (statSync(path.join(ROOT, relative)).isDirectory()) found.push(...sources(relative));
    else if (/\.(ts|tsx)$/.test(name)) found.push(relative);
  }
  return found;
}

describe('release 9, fix 4: the kit’s comments do not describe the host project', () => {
  it('no source file of the kit names the host’s hours-ledger inventory test', () => {
    const files = KIT_DIRS.flatMap(sources).filter((file) => !LEFT_OUT.has(file));
    expect(files.length).toBeGreaterThan(20);
    const naming = files.filter((file) => HOST_WORDS.test(readFileSync(path.join(ROOT, file), 'utf8')));
    expect(naming).toEqual([]);
  });
});
