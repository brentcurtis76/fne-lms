/**
 * Release 9, part 9c: the leftovers of release 8 in the drawing of the email (scenarios L6 and L7). Invented
 * brands and content only.
 */
import { describe, expect, it } from 'vitest';
import { contrastRatio, dividerColor, MIN_RULE_CONTRAST } from '../contrast';
import { STARTING_DESIGNS } from '../designs';
import { renderEmail } from '../template';
import type { Block, EmailContent } from '../types';
import { validateContent } from '../validate';
import { AURORA, BOREAL } from './fixtures';
import { OLD_BODY_CONTENT, OLD_BODY_LINKS } from './pins/old-body-content';
import { OLD_KINDS_CONTENT, OLD_KINDS_LINKS } from './pins/old-kinds-content';

describe('L6: the divider block’s line stands out on the sheet', () => {
  it('both test brands get a line of 3 to 1 or better, from their own colours (the host’s brand: __tests__/correos/leftovers-r9)', () => {
    for (const brand of [AURORA, BOREAL]) {
      const line = dividerColor(brand);
      expect(contrastRatio(line, brand.sheetBackgroundColor), brand.name).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
      expect([brand.ruleColor, brand.mutedTextColor, brand.textColor]).toContain(line);
    }
  });

  it('keeps the rule colour when it already stands out; else the quieter text colour; else the text colour', () => {
    const base = { sheetBackgroundColor: '#ffffff', textColor: '#111111' };
    expect(dividerColor({ ...base, ruleColor: '#767676', mutedTextColor: '#555555' })).toBe('#767676');
    expect(dividerColor({ ...base, ruleColor: '#eeeeee', mutedTextColor: '#555555' })).toBe('#555555');
    expect(dividerColor({ ...base, ruleColor: '#eeeeee', mutedTextColor: '#dddddd' })).toBe('#111111');
  });

  it('the line is a mid colour, so it is still seen when a mail program darkens the sheet', () => {
    const line = dividerColor(AURORA);
    expect(contrastRatio(line, '#121212')).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
  });

  it('the footer’s border keeps the brand’s rule colour', async () => {
    const brand = AURORA;
    const { html } = await renderEmail(brand, { subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'divider' }, { kind: 'text', body: 'Hola.' }] });
    expect(html).toContain(`border-top:1px solid ${brand.ruleColor}`);
    expect(html).toContain(`bgcolor="${dividerColor(brand)}"`);
  });
});

describe('L7: renderEmail refuses by itself content that the allow-list refuses', () => {
  const withBlocks = (blocks: unknown[]): EmailContent => ({ subject: 'Asunto inventado', previewLine: '', blocks: blocks as Block[] });
  const richText = (run: Record<string, unknown>) => ({ kind: 'text', body: { format: 'rich', version: 1, nodes: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola', ...run }] }] } });
  const REFUSED: Array<[string, EmailContent]> = [
    ['a forbidden mark', withBlocks([richText({ style: 'color:red' })])],
    ['a javascript: link', withBlocks([richText({ link: 'javascript:alert(1)' })])],
    ['a data: link on a button', withBlocks([{ kind: 'button', label: 'Ir', link: 'data:text/html;base64,PHNjcmlwdD4=' }])],
    ['an unknown block kind', withBlocks([{ kind: 'html', html: '<b>hola</b>' }])],
    ['a colour key not in the palette', withBlocks([richText({ color: 'no-existe' })])],
    ['no subject', { subject: ' ', previewLine: '', blocks: [{ kind: 'text', body: 'Hola.' }] }],
  ];

  it.each(REFUSED)('%s: refused with the allow-list’s own message, nothing drawn', async (_name, content) => {
    const errors = validateContent(content, AURORA);
    expect(errors.length).toBeGreaterThan(0);
    await expect(renderEmail(AURORA, content)).rejects.toThrow(`Contenido no válido: ${errors.join(' ')}`);
  });

  it('a bad brand is still refused first, as before', async () => {
    await expect(renderEmail({ ...AURORA, textColor: 'rojo' }, withBlocks([{ kind: 'html' }]))).rejects.toThrow(/^Marca no válida: /);
  });

  it('every starting design that holds blocks, with a subject, still draws (the two test brands)', async () => {
    const options = { baseUrl: 'https://example.test', pictures: { header: 'https://example.test/cabecera.png', items: ['https://example.test/noticia.png'] } };
    let drawn = 0;
    for (const design of STARTING_DESIGNS) {
      const built = design.build(options);
      if (built.blocks.length === 0) continue; // «En blanco»: nothing to draw until something is written
      for (const brand of [AURORA, BOREAL]) {
        const content = { ...built, subject: 'Asunto inventado' };
        expect(validateContent(content, brand), `${design.key} ${brand.name}`).toEqual([]);
        const { html } = await renderEmail(brand, content);
        expect(html).toContain('data-block=');
        drawn += 1;
      }
    }
    expect(drawn).toBe(6);
  });

  it('the pinned old bodies and old kinds still draw', async () => {
    await expect(renderEmail(AURORA, OLD_BODY_CONTENT, OLD_BODY_LINKS)).resolves.toMatchObject({ subject: OLD_BODY_CONTENT.subject });
    await expect(renderEmail(AURORA, OLD_KINDS_CONTENT, OLD_KINDS_LINKS)).resolves.toMatchObject({ subject: OLD_KINDS_CONTENT.subject });
  });
});
