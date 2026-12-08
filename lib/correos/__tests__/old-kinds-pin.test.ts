// @vitest-environment node
// Release 8, part 8c: an email made only of the kinds that existed before the new blocks (text with an old or a
// rich body, picture, button) is drawn byte for byte as it was at the commit before part 8c (9eafcff56). The
// pinned files were written by that commit's code, before any change of part 8c, from
// `pins/old-kinds-content.ts` (invented data).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderEmail, renderText } from '../template';
import { AURORA } from './fixtures';
import { OLD_KINDS_CONTENT, OLD_KINDS_LINKS } from './pins/old-kinds-content';

const PINS = join(__dirname, 'pins');

describe('an email of old kinds only is drawn exactly as before release 8c', () => {
  it('gives the same HTML, byte for byte', async () => {
    const rendered = await renderEmail(AURORA, OLD_KINDS_CONTENT, OLD_KINDS_LINKS);
    expect(rendered.html).toBe(readFileSync(join(PINS, 'old-kinds.html'), 'utf8'));
  });

  it('gives the same plain text, byte for byte', async () => {
    const pinned = readFileSync(join(PINS, 'old-kinds.txt'), 'utf8');
    expect(renderText(AURORA, OLD_KINDS_CONTENT, OLD_KINDS_LINKS)).toBe(pinned);
  });
});
