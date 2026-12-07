// @vitest-environment node
/**
 * Release 8, part 8a, on GENERA's side: GENERA's brand and the kit's sample brand both carry a palette whose
 * every background has a readable text colour and a readable link colour; both draw the mail-safe frame; the
 * GENERA email wears the website's blue and gold and nothing of the old amber or black-and-white logo; the
 * sample brand is not blue and gold.
 */
import { describe, expect, it } from 'vitest';
import { isReadable, readableOn, renderEmail, sampleContent, validateBrand, type Brand } from '../../lib/correos';
import { generaBrand, generaSamplePictureUrl } from '../../lib/correos-host/brand';
import { sampleBrand, samplePictureUrl } from '../../kit/correos/host-sample/brand';

const BASE = 'https://genera.example.test';
const LINKS = { unsubscribeUrl: `${BASE}/api/boletin/baja?t=1`, preferencesUrl: `${BASE}/boletin/preferencias?t=1` };

const brands: Array<[string, Brand, string]> = [
  ['GENERA', generaBrand(BASE), generaSamplePictureUrl(BASE)],
  ['sample', sampleBrand(BASE), samplePictureUrl(BASE)],
];

describe.each(brands)('%s brand', (_label, brand, pictureUrl) => {
  it('is valid, and every palette background carries a readable text colour and a readable link colour', () => {
    expect(validateBrand(brand)).toEqual([]);
    expect(brand.palette.length).toBeGreaterThanOrEqual(2);
    for (const entry of brand.palette) {
      const there = readableOn(brand, entry.key);
      expect(there?.textKeys.length, entry.key).toBeGreaterThan(0);
      expect(isReadable(there!.text, there!.background), entry.key).toBe(true);
      expect(isReadable(there!.heading, there!.background), entry.key).toBe(true);
      expect(isReadable(there!.link, there!.background), entry.key).toBe(true);
    }
    const sheet = readableOn(brand, null);
    expect([sheet?.text, sheet?.heading, sheet?.link]).toEqual([brand.textColor, brand.headingColor, brand.linkColor]);
  });

  it('draws the mail-safe frame', async () => {
    const { html, text } = await renderEmail(brand, sampleContent({ baseUrl: BASE, pictureUrl }), LINKS);
    expect(html).not.toMatch(/\d\s*rem\b|<script|@font-face|display:\s*(inline-)?(flex|grid)/i);
    for (const tag of html.match(/<(table|td)\b[^>]*>/gi) ?? []) {
      const background = tag.match(/background-color:\s*(#[0-9a-fA-F]{6})/)?.[1];
      if (background) expect(tag).toMatch(new RegExp(`bgcolor="${background}"`, 'i'));
    }
    expect(html).toMatch(/name="color-scheme"/);
    expect(html).toMatch(new RegExp(`data-part="logo"[^>]*bgcolor="${brand.headerBackgroundColor}"`));
    expect(html).toMatch(new RegExp(`data-part="footer"[^>]*bgcolor="${brand.footerBackgroundColor}"`));
    expect(text).toContain(`--\n${brand.footerLines.join('\n')}\n`);
  });
});

describe('F1/F7: GENERA in blue and gold, the sample brand not', () => {
  it('GENERA wears the website colours and no amber or black-and-white logo', async () => {
    const genera = generaBrand(BASE);
    const { html } = await renderEmail(genera, sampleContent({ baseUrl: BASE, pictureUrl: generaSamplePictureUrl(BASE) }), LINKS);
    for (const colour of ['#00365b', '#00243e', '#fdb933']) expect(html).toContain(colour);
    expect(html).toContain('/logos/correos-logo-gold.png');
    expect(html.toLowerCase()).not.toContain('#fbbf24');
    expect(html).not.toContain('fne-logo-bw');
  });

  it('the sample brand holds no GENERA colour, logo or word', async () => {
    const sample = sampleBrand(BASE);
    const { html } = await renderEmail(sample, sampleContent({ baseUrl: BASE, pictureUrl: samplePictureUrl(BASE) }), LINKS);
    for (const value of ['#00365b', '#00243e', '#fdb933', 'correos-logo-gold', 'Fundación Nueva Educación']) {
      expect(html.toLowerCase()).not.toContain(value.toLowerCase());
    }
    for (const entry of sample.palette) expect(['#00365b', '#00243e', '#fdb933']).not.toContain(entry.value);
  });
});
