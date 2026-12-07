/**
 * Checks on an email's content before it is drawn or sent. Each problem is one plain message, in Spanish,
 * naming the block by its place (1 is the first). An empty list means the content is fine.
 *
 * Release 8: a text block's body may be a rich body (`types.ts`, `rich.ts`). It is checked value by value
 * against an allow-list: every object's keys, every node type, every mark, size, alignment and heading level,
 * every link (`safeUrl`), every colour key (in the brand's palette AND readable on the background the text sits
 * on), and the ceilings of `rich.ts`. The colour keys need the brand, so `validateContent` and `validateBlocks`
 * take it; with no brand (`null`) a colour mark is refused, never let through unchecked. Old string bodies need
 * no brand and stay valid for ever.
 */
import {
  BLOCK_KEYS,
  BLOCK_KIND_NAMES,
  BLOCK_KINDS,
  COLUMN_BUTTON_KEYS,
  COLUMN_PICTURE_KEYS,
  COLUMN_SIDE_KEYS,
  COLUMN_SIDES,
  isBlockKind,
  SPACER_HEIGHTS,
  takesBackground,
} from './blocks';
import { isReadable, isReadablePaletteText, MIN_CONTRAST, paletteColor, readableOn } from './contrast';
import { safeUrl } from './markup';
import {
  isPlainObject,
  isRichBody,
  MAX_RICH_CHARACTERS,
  MAX_RICH_LINK_LENGTH,
  MAX_RICH_LIST_ITEMS,
  MAX_RICH_NODES,
  MAX_RICH_RUNS,
  RICH_ALIGNS,
  RICH_BODY_KEYS,
  RICH_BREAK_KEYS,
  RICH_FORMAT,
  RICH_HEADING_LEVELS,
  RICH_NODE_KEYS,
  RICH_SIZES,
  RICH_TEXT_KEYS,
  RICH_VERSION,
  stringToRich,
} from './rich';
import type { Brand, EmailContent, RichNode, SpacerHeight, TextBody } from './types';

export const MAX_BLOCKS = 50;

const BLOCK_KIND_NAME = BLOCK_KIND_NAMES;

function filled(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function formatWhole(n: number): string {
  return n.toLocaleString('es-CL');
}

const LINE_BREAK = /[\r\n\u2028\u2029]/;

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

/** Options of `validateRichBody`. */
export interface RichCheckOptions {
  /**
   * The palette key of the background the text sits on, or `null` (the default) for the sheet. Every colour
   * mark must be readable there (4.5 to 1).
   */
  backgroundKey?: string | null;
  /** How the messages name the place, such as «El bloque 2 (texto)». Default «El texto». */
  name?: string;
}

/** The walk's running totals, so the ceilings hold across the whole body. */
interface Totals {
  runs: number;
  characters: number;
  visible: number;
}

/**
 * Plain messages for a rich body that may not be saved, previewed, tested or sent; empty when it is fine. It
 * stops at the first problem (one message), and never walks further than the ceilings allow. `brand` gives
 * the palette for colour keys; `null` refuses any colour mark.
 */
export function validateRichBody(body: unknown, brand: Brand | null, options: RichCheckOptions = {}): string[] {
  const name = options.name ?? 'El texto';
  const backgroundKey = options.backgroundKey ?? null;
  const unknownShape = [`${name} tiene un formato que no se reconoce.`];
  if (!isPlainObject(body) || !onlyKeys(body, RICH_BODY_KEYS)) return unknownShape;
  if (body.format !== RICH_FORMAT || body.version !== RICH_VERSION || !Array.isArray(body.nodes)) return unknownShape;
  const nodes = body.nodes as unknown[];
  if (nodes.length === 0) return [`${name} no tiene texto.`];
  if (nodes.length > MAX_RICH_NODES) return [`${name} tiene más de ${formatWhole(MAX_RICH_NODES)} párrafos, títulos o listas.`];

  const totals: Totals = { runs: 0, characters: 0, visible: 0 };

  function checkInline(content: unknown, inHeading: boolean): string | null {
    if (!Array.isArray(content)) return `${name} tiene un párrafo, título o punto sin texto reconocible.`;
    if (totals.runs + content.length > MAX_RICH_RUNS) return `${name} tiene más de ${formatWhole(MAX_RICH_RUNS)} trozos de texto.`;
    totals.runs += content.length;
    for (const raw of content) {
      if (!isPlainObject(raw)) return `${name} tiene algo que no es texto donde va texto.`;
      if (raw.type === 'break') {
        if (!onlyKeys(raw, RICH_BREAK_KEYS)) return `${name} tiene un dato de formato que no se reconoce.`;
        continue;
      }
      if (raw.type !== 'text') return `${name} tiene algo que no es texto donde va texto.`;
      if (!onlyKeys(raw, RICH_TEXT_KEYS)) return `${name} tiene un formato de letra que no se reconoce.`;
      if (typeof raw.text !== 'string') return `${name} tiene un trozo de texto que no es texto.`;
      if (LINE_BREAK.test(raw.text)) return `${name} tiene un salto de línea escrito dentro del texto.`;
      totals.characters += raw.text.length;
      if (totals.characters > MAX_RICH_CHARACTERS) return `${name} tiene más de ${formatWhole(MAX_RICH_CHARACTERS)} caracteres.`;
      if (raw.text.trim()) totals.visible += 1;
      if (raw.bold !== undefined && typeof raw.bold !== 'boolean') return `${name} tiene una negrita que no se reconoce.`;
      if (raw.italic !== undefined && typeof raw.italic !== 'boolean') return `${name} tiene una cursiva que no se reconoce.`;
      if (raw.size !== undefined) {
        if (!RICH_SIZES.includes(raw.size as never)) return `${name} tiene un tamaño de letra que no se reconoce.`;
        if (inHeading) return `${name} tiene un título con tamaño de letra; los títulos tienen su propio tamaño.`;
      }
      if (raw.link !== undefined) {
        // The ceiling holds for the address as it will be stored: `cleanRichBody` stores `safeUrl`'s normalised
        // form, which can be much longer than what was typed (an «ñ» becomes «%C3%B1»).
        const href = typeof raw.link === 'string' && raw.link.length <= MAX_RICH_LINK_LENGTH ? safeUrl(raw.link, { allowMailto: true }) : null;
        if (typeof raw.link === 'string' && (raw.link.length > MAX_RICH_LINK_LENGTH || (href !== null && href.length > MAX_RICH_LINK_LENGTH))) {
          return `${name} tiene un enlace de más de ${formatWhole(MAX_RICH_LINK_LENGTH)} caracteres.`;
        }
        if (!href) return `${name} tiene un enlace que no empieza con https://, http:// o mailto:.`;
      }
      if (raw.color !== undefined) {
        if (typeof raw.color !== 'string' || !brand || paletteColor(brand, raw.color) === undefined) {
          return `${name} usa un color que no está en la lista de colores de la marca.`;
        }
        if (!isReadablePaletteText(brand, raw.color, backgroundKey)) {
          const label = brand.palette.find((entry) => entry.key === raw.color)?.label ?? raw.color;
          return `${name} usa el color «${label}», que no se lee sobre su fondo (contraste menor que ${String(MIN_CONTRAST).replace('.', ',')} a 1).`;
        }
      }
    }
    return null;
  }

  function checkNode(raw: unknown): string | null {
    if (!isPlainObject(raw)) return `${name} tiene una parte que no se reconoce.`;
    const type = raw.type as RichNode['type'];
    if (type !== 'paragraph' && type !== 'heading' && type !== 'list') return `${name} tiene una parte que no se reconoce.`;
    if (!onlyKeys(raw, RICH_NODE_KEYS[type])) return `${name} tiene un dato de formato que no se reconoce.`;
    if (type === 'list') {
      if (!Array.isArray(raw.items) || raw.items.length === 0) return `${name} tiene una lista sin puntos.`;
      if (raw.items.length > MAX_RICH_LIST_ITEMS) return `${name} tiene una lista de más de ${formatWhole(MAX_RICH_LIST_ITEMS)} puntos.`;
      for (const item of raw.items) {
        const problem = checkInline(item, false);
        if (problem) return problem;
      }
      return null;
    }
    if (raw.align !== undefined && !RICH_ALIGNS.includes(raw.align as never)) return `${name} tiene una alineación que no se reconoce.`;
    if (type === 'heading' && !RICH_HEADING_LEVELS.includes(raw.level as never)) return `${name} tiene un título de un tamaño que no se reconoce.`;
    return checkInline(raw.content, type === 'heading');
  }

  for (const node of nodes) {
    const problem = checkNode(node);
    if (problem) return [problem];
  }
  if (totals.visible === 0) return [`${name} no tiene texto.`];
  return [];
}

/**
 * Plain messages for any text body: an old string must hold some text (as always); a rich body goes through
 * `validateRichBody`; anything else is refused.
 */
export function validateTextBody(body: unknown, brand: Brand | null, options: RichCheckOptions = {}): string[] {
  const name = options.name ?? 'El texto';
  if (typeof body === 'string') return filled(body) ? [] : [`${name} no tiene texto.`];
  if (isRichBody(body)) return validateRichBody(body, brand, options);
  if (body === undefined || body === null) return [`${name} no tiene texto.`];
  return [`${name} tiene un formato que no se reconoce.`];
}

/**
 * The body an old text opens with in the editor (release 8, scenario T7; fix round 1). An old symbol string becomes
 * the rich body `stringToRich` gives, so it opens formatted, but ONLY when that rich body passes the rich body's
 * own checks: an old string that was valid as a string yet is longer than the rich body allows (more than
 * `MAX_RICH_CHARACTERS` characters, `MAX_RICH_NODES` paragraphs, `MAX_RICH_LIST_ITEMS` bullets in one list, a link
 * longer than `MAX_RICH_LINK_LENGTH`, …) is KEPT as its string, so it is saved back unchanged and drawn exactly as
 * before; the admin is never made to delete content merely to save. A string with no text (never valid) converts
 * as before. A rich body is returned as it is.
 */
export function openTextBody(body: TextBody): TextBody {
  if (typeof body !== 'string') return body;
  const rich = stringToRich(body);
  if (!filled(body) || validateRichBody(rich, null).length === 0) return rich;
  return body;
}

/** «texto, imagen, botón, … ni recuadro destacado»: every kind's name, for the kind gate's message. */
function kindList(): string {
  const names = BLOCK_KINDS.map((kind) => BLOCK_KIND_NAMES[kind]);
  return `${names.slice(0, -1).join(', ')} ni ${names[names.length - 1]}`;
}

/**
 * The background of a block that takes one: absent or `null` is the sheet; otherwise a key of the brand's
 * palette (never a colour value) on which the brand has a readable text, heading and link colour.
 */
function checkBackground(value: unknown, brand: Brand | null, name: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !brand || paletteColor(brand, value) === undefined) {
    return `${name} tiene un color de fondo que no está en la lista de colores de la marca.`;
  }
  const there = readableOn(brand, value);
  if (!there || there.textKeys.length === 0 || !isReadable(there.text, there.background) || !isReadable(there.heading, there.background) || !isReadable(there.link, there.background)) {
    return `${name} tiene un color de fondo sobre el que no se lee el texto de la marca.`;
  }
  return null;
}

/** A picture's fields (a picture block, a picture inside a column, a header picture). */
function checkPicture(picture: Record<string, unknown>, name: string, withLink: boolean): string[] {
  const errors: string[] = [];
  if (!safeUrl(picture.url as string)) errors.push(`${name} necesita una dirección de imagen que empiece con https:// o http://.`);
  if (!filled(picture.description)) errors.push(`${name} necesita una descripción de la imagen.`);
  if (withLink && picture.link !== undefined && picture.link !== '' && !safeUrl(picture.link as string, { allowMailto: true })) {
    errors.push(`${name} tiene un enlace que no empieza con https://, http:// o mailto:.`);
  }
  return errors;
}

/** A button's fields (a button block, a button inside a column). */
function checkButton(button: Record<string, unknown>, name: string): string[] {
  const errors: string[] = [];
  if (!filled(button.label)) errors.push(`${name} necesita un texto para el botón.`);
  if (!safeUrl(button.link as string, { allowMailto: true })) {
    errors.push(`${name} necesita un enlace que empiece con https://, http:// o mailto:.`);
  }
  return errors;
}

/**
 * One side of a two-column block: a plain object with at most a picture, a text and a button, each a plain
 * value of its own shape. Anything else (a list, a block with a `kind`, an unknown key) is refused, so a column
 * can never hold another column. Returns the messages and whether the side holds anything.
 */
function checkSide(side: unknown, brand: Brand | null, backgroundKey: string | null, name: string): { errors: string[]; filled: boolean } {
  if (!isPlainObject(side) || !onlyKeys(side, COLUMN_SIDE_KEYS)) return { errors: [`${name} tiene un contenido que no se reconoce.`], filled: true };
  const errors: string[] = [];
  let any = false;
  if (side.picture !== undefined) {
    any = true;
    if (!isPlainObject(side.picture) || !onlyKeys(side.picture, COLUMN_PICTURE_KEYS)) errors.push(`${name} tiene una imagen que no se reconoce.`);
    else errors.push(...checkPicture(side.picture, name, true));
  }
  if (side.text !== undefined) {
    any = true;
    errors.push(...validateTextBody(side.text, brand, { name, backgroundKey }));
  }
  if (side.button !== undefined) {
    any = true;
    if (!isPlainObject(side.button) || !onlyKeys(side.button, COLUMN_BUTTON_KEYS)) errors.push(`${name} tiene un botón que no se reconoce.`);
    else errors.push(...checkButton(side.button, name));
  }
  return { errors, filled: any };
}

/**
 * The blocks' checks. `brand` gives the palette that colour keys of rich bodies and block backgrounds are
 * checked against; every server path passes the host's brand. `null` refuses any colour mark and any background
 * (the stricter reading).
 *
 * Release 8, part 8c: a branch per kind; every key of every block, side, picture and button is allow-listed (an
 * unknown key is refused, never ignored); a background is a palette key with readable text on it, and every text
 * body on it is checked against it (a colour mark below 4.5 to 1 there is refused). A two-column block is one
 * block for the ceiling of 50.
 */
export function validateBlocks(blocks: unknown, brand: Brand | null): string[] {
  if (!Array.isArray(blocks)) return ['El correo no tiene bloques.'];
  if (blocks.length === 0) return ['El correo necesita al menos un bloque.'];
  const errors: string[] = [];
  if (blocks.length > MAX_BLOCKS) errors.push(`El correo tiene más de ${MAX_BLOCKS} bloques.`);

  blocks.forEach((raw, index) => {
    const place = index + 1;
    const kind = isPlainObject(raw) ? raw.kind : undefined;
    if (!isPlainObject(raw) || !isBlockKind(kind)) {
      errors.push(`El bloque ${place} no es de ${kindList()}.`);
      return;
    }
    const block = raw;
    const name = `El bloque ${place} (${BLOCK_KIND_NAME[kind]})`;
    if (!onlyKeys(block, BLOCK_KEYS[kind])) {
      errors.push(`${name} tiene un dato que no se reconoce.`);
      return;
    }
    let backgroundKey: string | null = null;
    if (takesBackground(kind)) {
      const problem = checkBackground(block.background, brand, name);
      if (problem) {
        errors.push(problem);
        return;
      }
      backgroundKey = typeof block.background === 'string' ? block.background : null;
    }
    if (kind === 'text') {
      if (block.title !== undefined && typeof block.title !== 'string') errors.push(`${name} tiene un título que no es texto.`);
      errors.push(...validateTextBody(block.body, brand, { name, backgroundKey }));
    } else if (kind === 'picture') {
      errors.push(...checkPicture(block, name, true));
    } else if (kind === 'button') {
      errors.push(...checkButton(block, name));
    } else if (kind === 'columns') {
      const sides = COLUMN_SIDES.map(({ side, name: sideName }) => checkSide(block[side], brand, backgroundKey, `${name}, ${sideName},`));
      for (const side of sides) errors.push(...side.errors);
      if (sides.every((side) => !side.filled)) errors.push(`${name} no tiene nada en ninguno de sus dos lados.`);
    } else if (kind === 'spacer') {
      if (!SPACER_HEIGHTS.includes(block.height as SpacerHeight)) errors.push(`${name} tiene una altura que no se reconoce.`);
    } else if (kind === 'header-picture') {
      errors.push(...checkPicture(block, name, false));
    } else if (kind === 'highlight') {
      errors.push(...validateTextBody(block.body, brand, { name, backgroundKey }));
    }
    // A divider has nothing but its kind (checked by its keys above).
  });
  return errors;
}

/**
 * The whole content's checks. `brand` is the host's brand (its palette checks colour keys); every server call
 * passes it: saving, the preview routes, the test send, starting and scheduling, and the sending engine.
 */
export function validateContent(content: unknown, brand: Brand | null): string[] {
  const value = content as Partial<EmailContent> | null;
  if (!value || typeof value !== 'object') return ['No hay correo.'];
  const errors: string[] = [];
  if (!filled(value.subject)) errors.push('El correo necesita un asunto.');
  if (value.previewLine !== undefined && typeof value.previewLine !== 'string') {
    errors.push('La línea de vista previa no es texto.');
  }
  return errors.concat(validateBlocks(value.blocks, brand));
}
