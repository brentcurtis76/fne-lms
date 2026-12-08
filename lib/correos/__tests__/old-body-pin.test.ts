// @vitest-environment node
// Release 8, part 8b: an OLD string body (the symbol markup) is drawn byte for byte as it was at the commit
// before rich text came in (bd366d5e6). The pinned files were written by that commit's code, before any change
// of part 8b, from `pins/old-body-content.ts` (invented data).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderEmail, renderText } from '../template';
import { AURORA } from './fixtures';
import { OLD_BODY_CONTENT, OLD_BODY_LINKS } from './pins/old-body-content';

const PINS = join(__dirname, 'pins');

describe('old string bodies are drawn exactly as before release 8b', () => {
  it('gives the same HTML, byte for byte', async () => {
    const rendered = await renderEmail(AURORA, OLD_BODY_CONTENT, OLD_BODY_LINKS);
    expect(rendered.html).toBe(readFileSync(join(PINS, 'old-body.html'), 'utf8'));
  });

  it('gives the same plain text, byte for byte', async () => {
    const pinned = readFileSync(join(PINS, 'old-body.txt'), 'utf8');
    expect(renderText(AURORA, OLD_BODY_CONTENT, OLD_BODY_LINKS)).toBe(pinned);
    expect((await renderEmail(AURORA, OLD_BODY_CONTENT, OLD_BODY_LINKS)).text).toBe(pinned);
  });
});
