/**
 * Readable colour pairs, with plain arithmetic (no package): the WCAG 2 contrast ratio of two `#rrggbb`
 * colours, and the brand's named colours (the palette) read through it.
 *
 * A pair is readable at 4.5 to 1 or better (WCAG AA for body text). The template, the rich text and the
 * blocks that carry a background colour use these to pick text, heading and link colours that stay readable,
 * and `validateBrand` uses them to refuse a brand whose own pairs are not.
 */
import type { Brand } from './types';

/** The smallest contrast ratio counted as readable (WCAG AA for body text). */
export const MIN_CONTRAST = 4.5;

const HEX = /^#[0-9a-fA-F]{6}$/;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** The relative luminance (WCAG 2) of a `#rrggbb` colour; NaN when the value is not one. */
export function relativeLuminance(color: string): number {
  if (typeof color !== 'string' || !HEX.test(color)) return NaN;
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * The WCAG contrast ratio of two `#rrggbb` colours, from 1 (equal) to 21 (black on white). The order does not
 * matter. NaN when either value is not `#rrggbb`.
 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (Number.isNaN(la) || Number.isNaN(lb)) return NaN;
  const [light, dark] = la >= lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

/** Is `text` readable on `background` (4.5 to 1 or better)? False when either is not `#rrggbb`. */
export function isReadable(text: string, background: string): boolean {
  const ratio = contrastRatio(text, background);
  return !Number.isNaN(ratio) && ratio >= MIN_CONTRAST;
}

/** The smallest contrast ratio of a line that must be seen (WCAG 2 for graphical objects): the divider block's. */
export const MIN_RULE_CONTRAST = 3;

/**
 * Release 9, part 9c (L6): the colour of the divider block's line on the sheet, always one of the brand's own
 * colours: the rule colour when it stands out on the sheet at 3 to 1 or better, else the brand's quieter text
 * colour, else its text colour (which `validateBrand` holds at 4.5 to 1 on the sheet). The brand contract does
 * not change, so every brand keeps working; the footer's border keeps the rule colour.
 */
export function dividerColor(brand: Pick<Brand, 'ruleColor' | 'mutedTextColor' | 'textColor' | 'sheetBackgroundColor'>): string {
  const stands = (color: string) => contrastRatio(color, brand.sheetBackgroundColor) >= MIN_RULE_CONTRAST;
  return [brand.ruleColor, brand.mutedTextColor].find(stands) ?? brand.textColor;
}

/** The value of a palette colour by its key, or undefined. */
export function paletteColor(brand: Brand, key: string): string | undefined {
  return Array.isArray(brand.palette) ? brand.palette.find((entry) => entry?.key === key)?.value : undefined;
}

/**
 * Is the palette colour `textKey` readable as text on the palette background `backgroundKey`? A
 * `backgroundKey` of `null` means "no background": the sheet colour. False when a key is not in the palette.
 */
export function isReadablePaletteText(brand: Brand, textKey: string, backgroundKey: string | null): boolean {
  const text = paletteColor(brand, textKey);
  const background = backgroundKey === null ? brand.sheetBackgroundColor : paletteColor(brand, backgroundKey);
  return text !== undefined && background !== undefined && isReadable(text, background);
}

/** What may be written on one background, and the colours to use there by default. */
export interface ReadableColors {
  /** The background colour itself (`#rrggbb`). */
  background: string;
  /** The palette keys readable as text on this background, in palette order. */
  textKeys: string[];
  /** Default body text colour here: the brand's text colour when readable, else the best palette colour. */
  text: string;
  /** Default heading colour here: the brand's heading colour when readable, else the best palette colour. */
  heading: string;
  /** Default link colour here: the brand's link colour when readable, else the best palette colour. */
  link: string;
}

function bestPaletteColor(brand: Brand, background: string): string | undefined {
  let best: { value: string; ratio: number } | undefined;
  for (const entry of Array.isArray(brand.palette) ? brand.palette : []) {
    const ratio = contrastRatio(entry?.value, background);
    if (Number.isNaN(ratio)) continue;
    if (!best || ratio > best.ratio) best = { value: entry.value, ratio };
  }
  return best?.value;
}

/**
 * For the palette background `backgroundKey` (or `null` for "no background", the sheet), the palette keys
 * readable as text there and the default text, heading and link colours. Returns null when the key is not in
 * the palette. When nothing in the palette is readable there, the defaults fall back to the best contrasting
 * palette colour anyway; `validateBrand` refuses such a brand, so a valid brand never gets there.
 */
export function readableOn(brand: Brand, backgroundKey: string | null): ReadableColors | null {
  const background = backgroundKey === null ? brand.sheetBackgroundColor : paletteColor(brand, backgroundKey);
  if (background === undefined) return null;
  const palette = Array.isArray(brand.palette) ? brand.palette : [];
  const textKeys = palette.filter((entry) => isReadable(entry?.value, background)).map((entry) => entry.key);
  const best = bestPaletteColor(brand, background);
  const pick = (own: string) => (isReadable(own, background) || best === undefined ? own : best);
  return {
    background,
    textKeys,
    text: pick(brand.textColor),
    heading: pick(brand.headingColor),
    link: pick(brand.linkColor),
  };
}
