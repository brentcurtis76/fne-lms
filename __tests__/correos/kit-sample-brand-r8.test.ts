// @vitest-environment node
/**
 * Release 8, part 8f2 (F7, K4): the other half of 8a's check. `frame-r8.test.ts` shows the sample brand's email
 * holds nothing of GENERA; this shows GENERA's email holds nothing of the sample brand (its name, its logo file, its
 * own colours), and that the two brands draw two different emails from the same content. Colours both brands share
 * by nature (white, Tailwind's grey-500) are left out.
 */
import { describe, expect, it } from 'vitest';
import { renderEmail, sampleContent, type Brand } from '../../lib/correos';
import { generaBrand, generaSamplePictureUrl } from '../../lib/correos-host/brand';
import { LOGO_PATH, sampleBrand } from '../../kit/correos/host-sample/brand';

const BASE = 'https://sitio.example.test';
const LINKS = { unsubscribeUrl: `${BASE}/api/boletin/baja?t=1`, preferencesUrl: `${BASE}/boletin/preferencias?t=1` };

/** Every `#rrggbb` a brand names (frame and palette), lower case. */
function coloursOf(brand: Brand): Set<string> {
  const values = Object.values(brand).filter((value): value is string => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value));
  return new Set([...values, ...brand.palette.map((entry) => entry.value)].map((value) => value.toLowerCase()));
}

describe('F7: GENERA and the sample brand draw two different emails', () => {
  const genera = generaBrand(BASE);
  const sample = sampleBrand(BASE);
  // The same content for both (the sample picture's address is GENERA's, so only the brand differs).
  const content = sampleContent({ baseUrl: BASE, pictureUrl: generaSamplePictureUrl(BASE) });

  it("GENERA's email holds none of the sample brand's name, logo file or own colours", async () => {
    const { html, text } = await renderEmail(genera, content, LINKS);
    const generaColours = coloursOf(genera);
    const sampleOnly = [...coloursOf(sample)].filter((value) => !generaColours.has(value));
    expect(sampleOnly.length).toBeGreaterThanOrEqual(8);
    const lower = html.toLowerCase();
    for (const value of sampleOnly) expect(lower, value).not.toContain(value);
    for (const value of [sample.name, LOGO_PATH, sample.sender.address]) {
      expect(html, value).not.toContain(value);
      expect(text, value).not.toContain(value);
    }
  });

  it('the two emails differ, each in its own band, footer and buttons', async () => {
    const a = await renderEmail(genera, content, LINKS);
    const b = await renderEmail(sample, content, LINKS);
    expect(a.html).not.toBe(b.html);
    for (const [html, brand] of [[a.html, genera], [b.html, sample]] as const) {
      expect(html).toMatch(new RegExp(`data-part="logo"[^>]*bgcolor="${brand.headerBackgroundColor}"`));
      expect(html).toMatch(new RegExp(`data-part="footer"[^>]*bgcolor="${brand.footerBackgroundColor}"`));
      expect(html.toLowerCase()).toContain(brand.accentColor.toLowerCase());
    }
    expect(genera.headerBackgroundColor).not.toBe(sample.headerBackgroundColor);
    expect(genera.accentColor).not.toBe(sample.accentColor);
    expect(genera.footerBackgroundColor).not.toBe(sample.footerBackgroundColor);
  });
});
