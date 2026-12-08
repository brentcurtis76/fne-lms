/**
 * Release 8, part 8d2: what the editor needs to know of the host's brand, as plain values that travel from the
 * page's `getServerSideProps` to the browser: the palette (key, label, colour), the keys readable as text on the
 * sheet and on each palette background, and the backgrounds a block may take. Computed on the server with the
 * kit's own contrast rules (`lib/correos/contrast.ts`), the same rules `validateBlocks` applies, so the editor
 * offers exactly what the server accepts; the server still checks everything.
 *
 * Nothing of the host is imported here: the page hands in the host's brand (`buildCampaignHost(req).brand`).
 *
 * Release 9 (part 9a): `look` carries the brand as the email draws it (logo, colours, font, legal footer, language;
 * not the sender nor the reply address), so the editor's picture of the email is drawn from the same values.
 */
import { isReadable, readableOn } from '../../lib/correos/contrast';
import type { Brand } from '../../lib/correos/types';

export interface EditorColor {
  key: string;
  label: string;
  value: string;
}

/** The brand as the email draws it: everything but who sends it and where replies go. */
export type EmailLook = Omit<Brand, 'sender' | 'replyTo'>;

export interface EditorBrand {
  /** The palette, in the brand's order. */
  colors: EditorColor[];
  /** The sheet's colour (behind a block without a background). */
  sheet: string;
  /** The palette keys readable as text on the sheet. */
  sheetTextKeys: string[];
  /** The colour body text starts in on the sheet (the editor writes in it, as the email does). */
  sheetInk: string;
  /** For each background a block may take: the colour body text starts in there. */
  inkOn: Record<string, string>;
  /** For each background a block may take: the palette keys readable as text on it. */
  textKeysOn: Record<string, string[]>;
  /** The palette keys a block may take as its background, in palette order. */
  backgrounds: string[];
  /** Release 9: the brand as the email draws it, for the editor's picture (absent: no picture, the real email only). */
  look?: EmailLook;
}

/** The brand's look, as plain values that travel to the browser (no sender, no reply address, nothing undefined). */
export function emailLook(brand: Brand): EmailLook {
  const { sender: _sender, replyTo: _replyTo, ...look } = brand;
  void _sender;
  void _replyTo;
  return JSON.parse(JSON.stringify(look)) as EmailLook;
}

/** The editor's view of a brand. A palette colour on which the brand's text, headings or links do not read is no background. */
export function editorBrand(brand: Brand): EditorBrand {
  const palette = Array.isArray(brand.palette) ? brand.palette : [];
  const colors = palette.map((entry) => ({ key: entry.key, label: entry.label, value: entry.value }));
  const sheet = readableOn(brand, null);
  const textKeysOn: Record<string, string[]> = {};
  const inkOn: Record<string, string> = {};
  const backgrounds: string[] = [];
  for (const entry of palette) {
    const there = readableOn(brand, entry.key);
    if (!there || there.textKeys.length === 0) continue;
    if (!isReadable(there.text, there.background) || !isReadable(there.heading, there.background) || !isReadable(there.link, there.background)) continue;
    backgrounds.push(entry.key);
    textKeysOn[entry.key] = there.textKeys;
    inkOn[entry.key] = there.text;
  }
  return {
    colors,
    sheet: brand.sheetBackgroundColor,
    sheetTextKeys: sheet ? sheet.textKeys : [],
    sheetInk: sheet ? sheet.text : brand.textColor,
    textKeysOn,
    inkOn,
    backgrounds,
    look: emailLook(brand),
  };
}

/** The palette keys a text may be coloured with on this background (`null` or absent: the sheet). None without a brand. */
export function textKeysFor(brand: EditorBrand | null | undefined, background: string | null | undefined): string[] {
  if (!brand) return [];
  if (background === null || background === undefined) return brand.sheetTextKeys;
  return brand.textKeysOn[background] ?? [];
}

/** The background and text colour of the surface a text is written on (the block's background, else the sheet). */
export function surfaceOf(brand: EditorBrand | null | undefined, background: string | null | undefined): { background: string; color: string } | null {
  if (!brand) return null;
  const own = background ? colorOf(brand, background) : undefined;
  if (own && brand.inkOn[own.key]) return { background: own.value, color: brand.inkOn[own.key] };
  return { background: brand.sheet, color: brand.sheetInk };
}

/** One palette colour by key. */
export function colorOf(brand: EditorBrand | null | undefined, key: string | null | undefined): EditorColor | undefined {
  if (!brand || !key) return undefined;
  return brand.colors.find((entry) => entry.key === key);
}
