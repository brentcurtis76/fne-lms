/**
 * Release 8: a text block's rich body (the shape is in `types.ts`). This file holds the plain-code pieces that
 * need no brand: the allow-lists, the ceilings, telling a rich body apart, keeping exactly its allowed keys on
 * save, turning an old symbol-markup body into a rich one, and a rich body's plain text.
 *
 * The check itself (`validateRichBody`) is in `validate.ts`, the drawing in `template.tsx`. Nothing here is
 * HTML: text is text, and the template draws it with React, which escapes every character.
 */
import { bodyToText, parseBody, safeUrl, type Inline } from './markup';
import type { RichAlign, RichBody, RichInline, RichNode, RichSize, RichText, TextBody } from './types';

export const RICH_FORMAT = 'rich' as const;
export const RICH_VERSION = 1 as const;

/** The sizes and alignments an admin may choose, in the order an editor shows them. */
export const RICH_SIZES: readonly RichSize[] = Object.freeze(['small', 'normal', 'large'] as RichSize[]);
export const RICH_ALIGNS: readonly RichAlign[] = Object.freeze(['left', 'center'] as RichAlign[]);
export const RICH_HEADING_LEVELS: readonly (2 | 3)[] = Object.freeze([2, 3] as (2 | 3)[]);

/**
 * Ceilings on one rich body. An honest email never meets them; they bound what a request can make the server
 * walk and draw (the 50-block ceiling bounds the email).
 */
export const MAX_RICH_NODES = 200; // paragraphs, headings and lists in one body
export const MAX_RICH_RUNS = 2000; // runs of text and line breaks in one body, all nodes together
export const MAX_RICH_CHARACTERS = 20000; // characters of text in one body, all runs together
export const MAX_RICH_LIST_ITEMS = 100; // bullets in one list
export const MAX_RICH_LINK_LENGTH = 2000; // characters of one link's address

/** The keys each object of the tree may carry; any other key is refused. */
export const RICH_BODY_KEYS: readonly string[] = Object.freeze(['format', 'version', 'nodes']);
export const RICH_NODE_KEYS: Readonly<Record<RichNode['type'], readonly string[]>> = Object.freeze({
  paragraph: Object.freeze(['type', 'align', 'content']),
  heading: Object.freeze(['type', 'level', 'align', 'content']),
  list: Object.freeze(['type', 'items']),
});
export const RICH_TEXT_KEYS: readonly string[] = Object.freeze(['type', 'text', 'bold', 'italic', 'link', 'color', 'size']);
export const RICH_BREAK_KEYS: readonly string[] = Object.freeze(['type']);

/** A plain object (not an array, not null, no class): the only kind of object the tree holds. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Does this value claim to be a rich body (a plain object tagged `format: 'rich'`)? It says nothing about the
 * rest: `validateRichBody` checks every value.
 */
export function isRichBody(value: unknown): value is RichBody {
  return isPlainObject(value) && value.format === RICH_FORMAT;
}

function cleanText(run: RichText): RichText {
  const out: RichText = { type: 'text', text: typeof run.text === 'string' ? run.text : '' };
  if (run.bold === true) out.bold = true;
  if (run.italic === true) out.italic = true;
  const href = run.link === undefined ? null : safeUrl(run.link, { allowMailto: true });
  if (href) out.link = href;
  if (typeof run.color === 'string') out.color = run.color;
  if (RICH_SIZES.includes(run.size as RichSize)) out.size = run.size;
  return out;
}

function cleanInline(content: unknown): RichInline[] {
  if (!Array.isArray(content)) return [];
  const out: RichInline[] = [];
  for (const raw of content) {
    if (!isPlainObject(raw)) continue;
    if (raw.type === 'break') out.push({ type: 'break' });
    else if (raw.type === 'text') out.push(cleanText(raw as unknown as RichText));
  }
  return out;
}

function cleanAlign(value: unknown): { align?: RichAlign } {
  return RICH_ALIGNS.includes(value as RichAlign) ? { align: value as RichAlign } : {};
}

/**
 * A rich body with exactly the allowed keys and nothing else (for saving after `validateRichBody` passed).
 * `bold: false` and `italic: false` are left out, a link is kept as `safeUrl` gives it; anything unknown is
 * dropped, so nothing a request carried beyond the shape is ever stored.
 */
export function cleanRichBody(body: RichBody): RichBody {
  const nodes: RichNode[] = [];
  for (const raw of Array.isArray(body?.nodes) ? body.nodes : []) {
    if (!isPlainObject(raw)) continue;
    if (raw.type === 'paragraph') {
      nodes.push({ type: 'paragraph', ...cleanAlign(raw.align), content: cleanInline(raw.content) });
    } else if (raw.type === 'heading' && RICH_HEADING_LEVELS.includes(raw.level as 2 | 3)) {
      nodes.push({ type: 'heading', level: raw.level as 2 | 3, ...cleanAlign(raw.align), content: cleanInline(raw.content) });
    } else if (raw.type === 'list') {
      nodes.push({ type: 'list', items: Array.isArray(raw.items) ? raw.items.map(cleanInline) : [] });
    }
  }
  return { format: RICH_FORMAT, version: RICH_VERSION, nodes };
}

/** A text block's body for saving: an old string as it is, a rich body through `cleanRichBody`. */
export function cleanTextBody(body: TextBody): TextBody {
  return typeof body === 'string' ? body : cleanRichBody(body);
}

// ---------------------------------------------------------------------------------------------------------
// Old to new
// ---------------------------------------------------------------------------------------------------------

interface Marks {
  bold?: boolean;
  link?: string;
}

function flatten(parts: Inline[], marks: Marks, out: RichInline[]): void {
  for (const part of parts) {
    if (part.type === 'text') {
      if (!part.value) continue;
      out.push({ type: 'text', text: part.value, ...(marks.bold ? { bold: true } : {}), ...(marks.link ? { link: marks.link } : {}) });
    } else if (part.type === 'bold') {
      flatten(part.children, { ...marks, bold: true }, out);
    } else {
      flatten(part.children, { ...marks, link: part.href }, out);
    }
  }
}

function linesToInline(lines: Inline[][]): RichInline[] {
  const out: RichInline[] = [];
  lines.forEach((line, index) => {
    if (index > 0) out.push({ type: 'break' });
    flatten(line, {}, out);
  });
  return out;
}

/**
 * An old symbol-markup body as a rich body with the same visible content: paragraphs (a single line break
 * stays a line break), bullets, bold and links, exactly as `parseBody` reads them (an unsafe link keeps its
 * label as text, as it always did). Left-aligned, no colour, normal size. The editor uses it when an admin
 * opens an email written before release 8.
 */
export function stringToRich(body: string): RichBody {
  const nodes: RichNode[] = parseBody(body).map((node) =>
    node.type === 'paragraph'
      ? { type: 'paragraph', content: linesToInline(node.lines) }
      : { type: 'list', items: node.items.map((item) => linesToInline([item])) }
  );
  return { format: RICH_FORMAT, version: RICH_VERSION, nodes };
}

// ---------------------------------------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------------------------------------

/**
 * A stretch of inline content that is drawn as one piece: consecutive runs with the same (safe) link, or one
 * run without a link, or a line break. The template and the plain text both group this way, so a link whose
 * words carry different marks is still one link.
 */
export type RichPiece = { kind: 'break' } | { kind: 'text'; runs: RichText[]; href: string | null };

export function richPieces(content: RichInline[]): RichPiece[] {
  const pieces: RichPiece[] = [];
  for (const item of Array.isArray(content) ? content : []) {
    if (!isPlainObject(item)) continue;
    if (item.type === 'break') {
      pieces.push({ kind: 'break' });
      continue;
    }
    if (item.type !== 'text' || typeof item.text !== 'string') continue;
    const run = item as unknown as RichText;
    const href = run.link === undefined ? null : safeUrl(run.link, { allowMailto: true });
    const last = pieces[pieces.length - 1];
    if (href && last && last.kind === 'text' && last.href === href) last.runs.push(run);
    else pieces.push({ kind: 'text', runs: [run], href });
  }
  return pieces;
}

function inlineText(content: RichInline[]): string {
  return richPieces(content)
    .map((piece) => {
      if (piece.kind === 'break') return '\n';
      const label = piece.runs.map((run) => run.text).join('');
      if (!piece.href) return label;
      const shown = piece.href.startsWith('mailto:') ? piece.href.slice('mailto:'.length) : piece.href;
      return label === shown ? label : `${label} (${shown})`;
    })
    .join('');
}

/**
 * A rich body as plain text, for the text version of the email and for showing it where only text fits:
 * paragraphs and headings each on their own lines with a blank line between, bullets as `- ` lines, every link
 * as `label (destination)` (a mailto without its prefix; the label alone when it is the destination), as the
 * old markup's plain text does. Empty paragraphs leave nothing.
 */
export function richToText(body: RichBody): string {
  const nodes = Array.isArray(body?.nodes) ? body.nodes : [];
  return nodes
    .map((node) => {
      if (!isPlainObject(node)) return '';
      if (node.type === 'list') {
        const items = Array.isArray(node.items) ? (node.items as RichInline[][]) : [];
        return items.map((item) => `- ${inlineText(item)}`).join('\n');
      }
      if (node.type === 'paragraph' || node.type === 'heading') return inlineText(node.content as RichInline[]);
      return '';
    })
    .filter((text) => text.trim().length > 0)
    .join('\n\n');
}

/** Any text block body (old string or rich) as plain text. */
export function textBodyToText(body: TextBody): string {
  if (typeof body === 'string') return bodyToText(parseBody(body));
  return isRichBody(body) ? richToText(body) : '';
}
