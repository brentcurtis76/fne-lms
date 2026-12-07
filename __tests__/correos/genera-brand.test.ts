// @vitest-environment node
/**
 * L1 and L8 on GENERA's side: GENERA's real brand file against an invented brand, and the brand file's
 * own rules (a logo that exists, no invented postal address, the approved reply mailbox from its one source).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderEmail, sampleContent, validateBrand, type Brand } from '../../lib/correos';
import { GENERA_LOGO_PATH, GENERA_SAMPLE_PICTURE_PATH, generaBrand, generaSamplePictureUrl } from '../../lib/correos-host/brand';
import { BOLETIN_PRIVACY_REPLY_MAILBOX } from '../../lib/correos-host/boletin-wording';

const BASE = 'https://genera.example.test';

const AURORA: Brand = {
  name: 'Colegio Aurora',
  logo: { url: 'https://aurora.example.test/marca/logo-aurora.png', description: 'Logo del Colegio Aurora', width: 160, height: 48 },
  accentColor: '#1a7f5a',
  onAccentColor: '#fffaf0',
  textColor: '#2b2118',
  mutedTextColor: '#7a6a58',
  pageBackgroundColor: '#efe9df',
  sheetBackgroundColor: '#fffdf8',
  ruleColor: '#d8cfc0',
  headerBackgroundColor: '#f3ede2',
  headingColor: '#1a4d3a',
  linkColor: '#14664a',
  footerBackgroundColor: '#3b2f24',
  footerTextColor: '#f7f1e6',
  footerLinkColor: '#e9d8b4',
  palette: [
    { key: 'bosque', label: 'Bosque', value: '#0f3d2c' },
    { key: 'crema', label: 'Crema', value: '#fbf6ec' },
    { key: 'arcilla', label: 'Arcilla', value: '#9c4a1f' },
  ],
  fontStack: 'Georgia, "Times New Roman", serif',
  footerLines: ['Corporación Educacional Aurora'],
  sender: { name: 'Boletín Aurora', address: 'boletin@aurora.example.test' },
  language: 'es',
};

function leakValues(brand: Brand): string[] {
  return [
    brand.name,
    brand.sender.name,
    brand.sender.address,
    brand.footerLines[0],
    brand.logo.url,
    brand.accentColor,
    brand.onAccentColor,
    brand.textColor,
    brand.mutedTextColor,
    brand.pageBackgroundColor,
    brand.sheetBackgroundColor,
    brand.ruleColor,
    brand.headerBackgroundColor,
    brand.headingColor,
    brand.linkColor,
    brand.footerBackgroundColor,
    brand.footerTextColor,
    brand.footerLinkColor,
    ...brand.palette.map((entry) => entry.value),
  ];
}

describe("GENERA's brand file", () => {
  const genera = generaBrand(BASE);

  it('is a valid brand with the logo and sample picture that exist under public/', () => {
    expect(validateBrand(genera)).toEqual([]);
    expect(genera.logo.url).toBe(`${BASE}${GENERA_LOGO_PATH}`);
    expect(fs.existsSync(path.join(process.cwd(), 'public', GENERA_LOGO_PATH))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'public', GENERA_SAMPLE_PICTURE_PATH))).toBe(true);
    expect(generaSamplePictureUrl(`${BASE}/`)).toBe(`${BASE}${GENERA_SAMPLE_PICTURE_PATH}`);
  });

  it('carries the agreed sender, language, colours and a footer marked as not final', () => {
    expect(genera.sender).toEqual({ name: 'Fundación Nueva Educación', address: 'novedades@boletin.nuevaeducacion.org' });
    expect(genera.language).toBe('es');
    // Release 8: the public website's blue and gold (styles/sitio.css); gold is the only accent.
    expect(GENERA_LOGO_PATH).toBe('/logos/correos-logo-gold.png');
    expect(genera.accentColor).toBe('#fdb933');
    expect(genera.onAccentColor).toBe('#00243e');
    expect([genera.headerBackgroundColor, genera.headingColor, genera.linkColor]).toEqual(['#00365b', '#00365b', '#00365b']);
    expect([genera.footerBackgroundColor, genera.footerTextColor, genera.footerLinkColor]).toEqual(['#00243e', '#f4f2ef', '#fdb933']);
    expect([genera.textColor, genera.mutedTextColor, genera.pageBackgroundColor, genera.sheetBackgroundColor, genera.ruleColor]).toEqual([
      '#0d2a40',
      '#6b7280',
      '#f4f2ef',
      '#ffffff',
      '#e8e5e2',
    ]);
    expect(genera.palette.map((entry) => [entry.key, entry.value])).toEqual([
      ['azul', '#00365b'],
      ['azul-profundo', '#00243e'],
      ['dorado', '#fdb933'],
      ['ocre', '#8a5200'],
      ['tinta', '#0d2a40'],
      ['papel', '#f4f2ef'],
      ['blanco', '#ffffff'],
    ]);
    expect(genera.footerLines[0]).toBe('Fundación Nueva Educación');
    expect(genera.footerLines[1]).toBe('Fundación Instituto Relacional · Carlos Silva Vildósola 10448, La Reina, Santiago');
    // Replies go to the approved mailbox (26 Nov 2026), the one the privacy paragraph names.
    expect(genera.replyTo).toBe(BOLETIN_PRIVACY_REPLY_MAILBOX);
  });

  it('L1: GENERA and an invented brand never leak into each other', async () => {
    const content = sampleContent({ baseUrl: BASE, pictureUrl: generaSamplePictureUrl(BASE) });
    const a = await renderEmail(genera, content);
    const b = await renderEmail(AURORA, content);
    expect(a.html).not.toEqual(b.html);
    for (const value of leakValues(AURORA)) expect(a.html.toLowerCase()).not.toContain(value.toLowerCase());
    for (const value of leakValues(genera)) expect(b.html.toLowerCase()).not.toContain(value.toLowerCase());
    expect(a.html).not.toMatch(/\d\s*rem\b/i);
  });
});
