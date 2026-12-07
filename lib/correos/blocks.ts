/**
 * Release 8: the list of block kinds and what goes with them, in one place for the checks (`validate.ts`), the
 * drawing (`template.tsx`), saving (`campaigns.ts`) and the editor: the kinds with their Spanish names, the keys
 * each kind may carry (any other key is refused), the spacer's heights, the kinds that take a background colour,
 * and the colours text starts in on a block's background.
 *
 * Plain values only; nothing here is HTML and nothing reads the environment.
 */
import { readableOn, type ReadableColors } from './contrast';
import type { Block, Brand, SpacerHeight } from './types';

/** Every kind of block, in the order an editor offers them. */
export const BLOCK_KINDS: readonly Block['kind'][] = Object.freeze([
  'text',
  'picture',
  'button',
  'columns',
  'divider',
  'spacer',
  'header-picture',
  'highlight',
] as Block['kind'][]);

/** Each kind's name in plain Spanish, lower case, as the server's messages use it («El bloque 2 (texto)»). */
export const BLOCK_KIND_NAMES: Readonly<Record<Block['kind'], string>> = Object.freeze({
  text: 'texto',
  picture: 'imagen',
  button: 'botón',
  columns: 'dos columnas',
  divider: 'línea divisoria',
  spacer: 'espacio',
  'header-picture': 'imagen de cabecera',
  highlight: 'recuadro destacado',
});

/** Is this value one of the kinds? */
export function isBlockKind(value: unknown): value is Block['kind'] {
  return typeof value === 'string' && (BLOCK_KINDS as readonly string[]).includes(value);
}

/** The keys each kind of block may carry; any other key is refused by the checks and dropped on save. */
export const BLOCK_KEYS: Readonly<Record<Block['kind'], readonly string[]>> = Object.freeze({
  text: Object.freeze(['kind', 'title', 'body', 'background']),
  picture: Object.freeze(['kind', 'url', 'description', 'link']),
  button: Object.freeze(['kind', 'label', 'link', 'background']),
  columns: Object.freeze(['kind', 'left', 'right', 'background']),
  divider: Object.freeze(['kind']),
  spacer: Object.freeze(['kind', 'height']),
  'header-picture': Object.freeze(['kind', 'url', 'description']),
  highlight: Object.freeze(['kind', 'body', 'background']),
});

/** The keys of one side of a two-column block, and of the picture and the button inside it. */
export const COLUMN_SIDE_KEYS: readonly string[] = Object.freeze(['picture', 'text', 'button']);
export const COLUMN_PICTURE_KEYS: readonly string[] = Object.freeze(['url', 'description', 'link']);
export const COLUMN_BUTTON_KEYS: readonly string[] = Object.freeze(['label', 'link']);

/** The sides of a two-column block, in reading order, with their Spanish names. */
export const COLUMN_SIDES = Object.freeze([
  Object.freeze({ side: 'left' as const, name: 'lado izquierdo' }),
  Object.freeze({ side: 'right' as const, name: 'lado derecho' }),
]);

/** The spacer's heights, smallest first. */
export const SPACER_HEIGHTS: readonly SpacerHeight[] = Object.freeze(['small', 'medium', 'large'] as SpacerHeight[]);

/** Each height in pixels, as drawn. */
export const SPACER_PIXELS: Readonly<Record<SpacerHeight, number>> = Object.freeze({ small: 16, medium: 32, large: 64 });

/** Each height's name in plain Spanish, for an editor. */
export const SPACER_HEIGHT_NAMES: Readonly<Record<SpacerHeight, string>> = Object.freeze({
  small: 'pequeño',
  medium: 'mediano',
  large: 'grande',
});

/** The kinds that take a background colour (a palette key). Dividers, spacers and pictures never do. */
export const BACKGROUND_KINDS: readonly Block['kind'][] = Object.freeze(['text', 'button', 'columns', 'highlight'] as Block['kind'][]);

/** Does this kind take a background colour? */
export function takesBackground(kind: unknown): boolean {
  return typeof kind === 'string' && (BACKGROUND_KINDS as readonly string[]).includes(kind);
}

/**
 * What may be written on a block's background and the colours its text, headings and links start in: the
 * palette keys readable there (`textKeys`, for the editor's colour menu) and the defaults (`text`, `heading`,
 * `link`). `null` or absent is the sheet. Null when the key is not in the palette. The same as `readableOn`.
 */
export function blockReadableColors(brand: Brand, background: string | null | undefined): ReadableColors | null {
  return readableOn(brand, background ?? null);
}

/** The smallest contrast between a button's colour and the block background it sits on (WCAG, graphics). */
export const MIN_BUTTON_CONTRAST = 3;
