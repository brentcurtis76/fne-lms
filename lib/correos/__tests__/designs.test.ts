// @vitest-environment node
/**
 * Release 8, part 8e, in the kit's core: the starting designs are valid for any brand (two invented ones here),
 * pass `cleanBlocks` unchanged and are drawn as HTML and plain text; their pictures and links come only from the
 * options the host hands in. The host's own brands are tested on the host's side.
 */
import { describe, expect, it } from 'vitest';
import { STARTING_DESIGNS, findStartingDesign } from '../designs';
import { cleanBlocks } from '../campaigns';
import { renderEmail, renderText } from '../template';
import { validateContent } from '../validate';
import { AURORA, BOREAL } from './fixtures';

const OPTIONS = {
  baseUrl: 'https://kit.example.test/',
  pictures: { header: 'https://kit.example.test/p/cabecera.png', items: ['https://kit.example.test/p/a.png', 'https://kit.example.test/p/b.png'] },
};
const LINKS = { unsubscribeUrl: 'https://kit.example.test/baja?t=1', preferencesUrl: 'https://kit.example.test/preferencias?t=1' };

describe.each([
  ['AURORA', AURORA],
  ['BOREAL', BOREAL],
])('the starting designs with the %s brand', (_label, brand) => {
  for (const design of STARTING_DESIGNS.filter((d) => d.key !== 'en-blanco')) {
    it(`«${design.name}» is valid with a subject added, clean, and drawn`, async () => {
      const content = { ...design.build(OPTIONS), subject: 'Asunto inventado' };
      expect(validateContent(content, brand)).toEqual([]);
      expect(cleanBlocks(content.blocks)).toEqual(content.blocks);
      const html = (await renderEmail(brand, content, LINKS)).html;
      expect(html.length).toBeGreaterThan(0);
      expect(renderText(brand, content, LINKS).length).toBeGreaterThan(0);
      const addresses = JSON.stringify(content.blocks).match(/https?:\/\/[^"]+/g) ?? [];
      for (const address of addresses) expect(address.startsWith('https://kit.example.test/'), address).toBe(true);
    });
  }
});

describe('the pictures of «Boletín»', () => {
  it('come from the options, the news items in turn', () => {
    const blocks = findStartingDesign('boletin')!.build(OPTIONS).blocks;
    const items = blocks.flatMap((block) => (block.kind === 'columns' && block.left.picture ? [block.left.picture.url] : []));
    expect(items).toEqual(['https://kit.example.test/p/a.png', 'https://kit.example.test/p/b.png', 'https://kit.example.test/p/a.png']);
    expect(blocks[0]).toMatchObject({ kind: 'header-picture', url: OPTIONS.pictures.header });
    expect(blocks[blocks.length - 1]).toEqual({ kind: 'button', label: 'Ver más novedades', link: 'https://kit.example.test/' });
  });
});
