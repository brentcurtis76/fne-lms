// @vitest-environment node
// Release 8, part 8a: the mail-safe frame, the readable-pair arithmetic and the brand's new fields (invented
// brands only, no network).
import { describe, expect, it } from 'vitest';
import { contrastRatio, isReadable, isReadablePaletteText, readableOn } from '../contrast';
import { renderEmail, validateBrand } from '../template';
import type { Brand } from '../types';
import { AURORA, BOREAL, SAMPLE } from './fixtures';

const WITH_LINKS = { unsubscribeUrl: 'https://example.test/baja?t=1', preferencesUrl: 'https://example.test/preferencias' };

/** Every opening `<table` and `<td` tag of the HTML. */
function tableTags(html: string): string[] {
  return html.match(/<(table|td)\b[^>]*>/gi) ?? [];
}

describe('the contrast ratio', () => {
  it('gives 21 for black on white, 1 for equal colours, and a pair worked out by hand', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    // By hand: #777777 is 119/255 = 0.46667 per channel -> ((0.46667 + 0.055) / 1.055) ^ 2.4 = 0.18447; the
    // luminance of a grey is that value; on white (1.05) / (0.18447 + 0.05) = 4.478, just under 4.5.
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.478, 3);
    expect(isReadable('#777777', '#ffffff')).toBe(false);
    expect(isReadable('#767676', '#ffffff')).toBe(true);
    expect(Number.isNaN(contrastRatio('gray', '#ffffff'))).toBe(true);
    expect(isReadable('gray', '#ffffff')).toBe(false);
  });

  it('reads the palette: readable text keys and the default colours on each background', () => {
    expect(isReadablePaletteText(AURORA, 'crema', 'bosque')).toBe(true);
    expect(isReadablePaletteText(AURORA, 'crema', 'crema')).toBe(false);
    expect(isReadablePaletteText(AURORA, 'nada', 'bosque')).toBe(false);
    const sheet = readableOn(AURORA, null);
    expect(sheet?.background).toBe(AURORA.sheetBackgroundColor);
    expect(sheet?.text).toBe(AURORA.textColor);
    expect(sheet?.heading).toBe(AURORA.headingColor);
    expect(sheet?.link).toBe(AURORA.linkColor);
    const dark = readableOn(AURORA, 'bosque');
    expect(dark?.textKeys).toEqual(['crema']);
    // The brand's own dark text does not read on the dark green, so the best palette colour stands in.
    expect([dark?.text, dark?.heading, dark?.link]).toEqual(['#fbf6ec', '#fbf6ec', '#fbf6ec']);
    expect(readableOn(AURORA, 'nada')).toBeNull();
  });

  it('every palette background of the invented brands carries a readable text and link colour', () => {
    for (const brand of [AURORA, BOREAL]) {
      for (const entry of brand.palette) {
        const there = readableOn(brand, entry.key);
        expect(there?.textKeys.length, `${brand.name} ${entry.key}`).toBeGreaterThan(0);
        expect(isReadable(there!.text, there!.background)).toBe(true);
        expect(isReadable(there!.link, there!.background)).toBe(true);
      }
    }
  });
});

describe('validateBrand: the new fields and the readable pairs', () => {
  it('accepts the invented brands', () => {
    expect(validateBrand(AURORA)).toEqual([]);
    expect(validateBrand(BOREAL)).toEqual([]);
  });

  it.each([
    ['text on the sheet', { textColor: '#fbfbfb' }],
    ['heading on the sheet', { headingColor: '#f0f0f0' }],
    ['link on the sheet', { linkColor: '#eeeeee' }],
    ['text on the accent', { onAccentColor: '#1a7f5b' }],
    ['footer text on the footer', { footerTextColor: '#3b2f25' }],
    ['footer link on the footer', { footerLinkColor: '#4a3e33' }],
  ] as Array<[string, Partial<Brand>]>)('refuses an unreadable frame pair: %s', async (_label, change) => {
    const errors = validateBrand({ ...AURORA, ...change });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/no se lee/);
    await expect(renderEmail({ ...AURORA, ...change }, SAMPLE)).rejects.toThrow(/Marca no válida/);
  });

  it('refuses a palette background on which no palette colour reads, and a colour no background carries', () => {
    const muddy: Brand = {
      ...AURORA,
      palette: [
        { key: 'barro', label: 'Barro', value: '#7a6a58' },
        { key: 'arena', label: 'Arena', value: '#9a8a78' },
      ],
    };
    const errors = validateBrand(muddy);
    expect(errors.some((e) => e.includes('Sobre el color «Barro»'))).toBe(true);
    expect(errors.some((e) => e.includes('El color «Arena» de la paleta no se lee sobre ningún fondo'))).toBe(true);
  });

  it('refuses a malformed palette: size, key, label, value and repeated keys', () => {
    const one = AURORA.palette[0];
    expect(validateBrand({ ...AURORA, palette: [one] })).toEqual(['La paleta de la marca debe tener entre 2 y 8 colores.']);
    expect(validateBrand({ ...AURORA, palette: Array.from({ length: 9 }, (_, i) => ({ ...one, key: `k${i}` })) })).toHaveLength(1);
    expect(validateBrand({ ...AURORA, palette: undefined } as unknown as Brand)).toHaveLength(1);
    const withEntry = (entry: Partial<Brand['palette'][number]>) => ({ ...AURORA, palette: [...AURORA.palette, { ...one, key: 'otra', ...entry }] });
    expect(validateBrand(withEntry({ key: 'Mayúscula' }))).toHaveLength(1);
    expect(validateBrand(withEntry({ key: 'con espacio' }))).toHaveLength(1);
    expect(validateBrand(withEntry({ label: '  ' }))).toHaveLength(1);
    expect(validateBrand(withEntry({ value: 'green' }))).toHaveLength(1);
    expect(validateBrand(withEntry({ value: '#fff; background:url(x)' }))).toHaveLength(1);
    expect(validateBrand(withEntry({ key: 'bosque' }))).toEqual(['La clave «bosque» se repite en la paleta.']);
  });
});

describe('F4/F5/F6/F7: the mail-safe frame', () => {
  it('holds no rem, script, web font, flex or grid; every background on a table or cell has its bgcolor', async () => {
    for (const brand of [AURORA, BOREAL]) {
      const { html } = await renderEmail(brand, SAMPLE, WITH_LINKS);
      expect(html).not.toMatch(/\d\s*rem\b/i);
      expect(html).not.toMatch(/<script/i);
      expect(html).not.toMatch(/@font-face/i);
      expect(html).not.toMatch(/display:\s*(inline-)?flex/i);
      expect(html).not.toMatch(/display:\s*(inline-)?grid/i);
      const tags = tableTags(html);
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) {
        const background = tag.match(/background-color:\s*(#[0-9a-fA-F]{6})/)?.[1];
        if (!background) continue;
        expect(tag, tag).toMatch(new RegExp(`bgcolor="${background}"`, 'i'));
      }
    }
  });

  it('declares the light colour scheme (meta and style)', async () => {
    const { html } = await renderEmail(AURORA, SAMPLE);
    expect(html).toMatch(/<meta[^>]*name="color-scheme"[^>]*content="light"/);
    expect(html).toMatch(/<meta[^>]*name="supported-color-schemes"[^>]*content="light"/);
    expect(html).toMatch(/<style>[^<]*color-scheme:\s*light[^<]*<\/style>/);
  });

  it('draws the band, the sheet, the footer and the button in the brand colours', async () => {
    const { html } = await renderEmail(AURORA, SAMPLE, WITH_LINKS);
    expect(html).toMatch(new RegExp(`<td[^>]*data-part="logo"[^>]*bgcolor="${AURORA.headerBackgroundColor}"`));
    expect(html).toMatch(new RegExp(`<td[^>]*data-part="blocks"[^>]*bgcolor="${AURORA.sheetBackgroundColor}"`));
    expect(html).toMatch(new RegExp(`<td[^>]*data-part="footer"[^>]*bgcolor="${AURORA.footerBackgroundColor}"`));
    expect(html).toMatch(new RegExp(`<td[^>]*bgcolor="${AURORA.accentColor}"[^>]*>\\s*<a[^>]*href="https://example.test/boton"`));
    expect(html).toMatch(new RegExp(`<a[^>]*href="https://example.test/enlace"[^>]*style="[^"]*color:${AURORA.linkColor}`));
    expect(html).toMatch(new RegExp(`<a[^>]*href="https://example.test/baja\\?t=1"[^>]*style="[^"]*color:${AURORA.footerLinkColor}`));
    expect(html).toMatch(new RegExp(`<p[^>]*style="[^"]*color:${AURORA.footerTextColor}[^"]*"[^>]*>${AURORA.footerLines[0]}</p>`));
  });

  it('keeps every width inside the 600 px frame and every text at 16 px or more', async () => {
    const { html } = await renderEmail(BOREAL, SAMPLE, WITH_LINKS);
    for (const [, size] of html.matchAll(/font-size:(\d+)px/g)) expect(Number(size)).toBeGreaterThanOrEqual(16);
    for (const [, width] of html.matchAll(/\swidth="(\d+)"/g)) expect(Number(width)).toBeLessThanOrEqual(600);
    for (const [, width] of html.matchAll(/(?<![-\w])width:(\d+)px/g)) expect(Number(width)).toBeLessThanOrEqual(600);
    expect(html).toMatch(/<table[^>]*width="600"[^>]*style="[^"]*width:100%;max-width:600px/);
    expect(html).toMatch(/<img[^>]*alt="Una foto inventada"[^>]*style="[^"]*width:100%/);
  });
});
