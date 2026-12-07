/**
 * Release 8, part 8d2: the two converters between the editor's document (TipTap's JSON) and the stored rich body
 * (`RichBody`, `lib/correos/types.ts`). Plain code, no React and no editor package, so they run anywhere and are
 * tested alone.
 *
 * `docToRich` is the gate between whatever the editor holds and what is sent to the server. Whatever the document
 * carries (pasted content, unknown nodes or marks, attributes the editor never sets), only the rich body's own keys
 * leave it:
 *   - paragraphs, headings of level 2 or 3 and bullet lists; any other block (a quote, code, an ordered list, a
 *     table, …) gives up its text as paragraphs or bullets, never its markup;
 *   - runs of text with bold, italic, a safe link (`safeUrl`, mailto allowed, at most `MAX_RICH_LINK_LENGTH`), a
 *     size (small, normal, large; never inside a heading) and a colour KEY from the list it is given (the keys
 *     readable on the block's background); any other mark is dropped and its text kept;
 *   - a hard break is `{ type: 'break' }`; a line break inside a text becomes a break, never "\n" in `text`;
 *   - neighbouring runs with the same marks are merged; empty runs are dropped;
 *   - an empty paragraph is kept as an empty line between others (the server accepts it); empty paragraphs and
 *     headings at the end are dropped.
 *
 * `richToDoc` is its inverse, so a stored body opens with every formatting it has: RichBody -> document ->
 * RichBody gives the same body (runs already merged, no empty line at the end).
 */
import { safeUrl } from '../../lib/correos/markup';
import { MAX_RICH_LINK_LENGTH, RICH_ALIGNS, RICH_SIZES, isRichBody, stringToRich } from '../../lib/correos/rich';
import type { RichAlign, RichBody, RichInline, RichNode, RichSize, RichText, TextBody } from '../../lib/correos/types';

/** A node of the editor's document, as TipTap's `getJSON()` gives it (only what the converters read). */
export interface DocNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export interface DocMark {
  type?: string;
  attrs?: Record<string, unknown>;
}

/** The names of the editor's own marks for size and colour (`RichTextEditor.tsx` defines them). */
export const SIZE_MARK = 'textSize';
export const COLOR_MARK = 'paletteColor';

export interface DocToRichOptions {
  /** The palette keys a colour mark may carry here (readable on the block's background). Others are dropped. */
  colors?: readonly string[];
}

const LINE_BREAKS = /\r\n|[\r\n\u2028\u2029]/;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function children(node: DocNode): DocNode[] {
  return Array.isArray(node.content) ? node.content.filter(isObject) : [];
}

function alignOf(node: DocNode): { align?: RichAlign } {
  const value = isObject(node.attrs) ? node.attrs.textAlign : undefined;
  return RICH_ALIGNS.includes(value as RichAlign) ? { align: value as RichAlign } : {};
}

/** The allowed marks of one text node, as a run without its text. */
function marksOf(node: DocNode, inHeading: boolean, colors: readonly string[]): Omit<RichText, 'type' | 'text'> {
  const out: Omit<RichText, 'type' | 'text'> = {};
  for (const mark of Array.isArray(node.marks) ? node.marks : []) {
    if (!isObject(mark)) continue;
    const attrs = isObject(mark.attrs) ? mark.attrs : {};
    if (mark.type === 'bold') out.bold = true;
    else if (mark.type === 'italic') out.italic = true;
    else if (mark.type === 'link') {
      const raw = attrs.href;
      const href = typeof raw === 'string' && raw.length <= MAX_RICH_LINK_LENGTH ? safeUrl(raw, { allowMailto: true }) : null;
      if (href && href.length <= MAX_RICH_LINK_LENGTH) out.link = href;
    } else if (mark.type === SIZE_MARK) {
      if (!inHeading && RICH_SIZES.includes(attrs.size as RichSize)) out.size = attrs.size as RichSize;
    } else if (mark.type === COLOR_MARK) {
      if (typeof attrs.key === 'string' && colors.includes(attrs.key)) out.color = attrs.key;
    }
  }
  return out;
}

function sameMarks(a: RichText, b: RichText): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.link === b.link && a.size === b.size && a.color === b.color;
}

/** A run in the rich body's key order, without the marks that are off. */
function run(text: string, marks: Omit<RichText, 'type' | 'text'>): RichText {
  const out: RichText = { type: 'text', text };
  if (marks.bold) out.bold = true;
  if (marks.italic) out.italic = true;
  if (marks.link) out.link = marks.link;
  if (marks.color) out.color = marks.color;
  if (marks.size) out.size = marks.size;
  return out;
}

function pushRun(out: RichInline[], next: RichText): void {
  if (!next.text) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text' && sameMarks(last, next)) last.text += next.text;
  else out.push(next);
}

/** The inline content of a paragraph-like node: text runs and breaks, from any depth of unknown inline nodes. */
function inlineOf(nodes: DocNode[], inHeading: boolean, colors: readonly string[], out: RichInline[] = []): RichInline[] {
  for (const node of nodes) {
    if (node.type === 'text') {
      if (typeof node.text !== 'string') continue;
      const marks = marksOf(node, inHeading, colors);
      node.text.split(LINE_BREAKS).forEach((piece, index) => {
        if (index > 0) out.push({ type: 'break' });
        pushRun(out, run(piece, marks));
      });
    } else if (node.type === 'hardBreak') {
      out.push({ type: 'break' });
    } else if (Array.isArray(node.content)) {
      // An unknown inline node with text inside (a mention, …): its text, never the node.
      inlineOf(children(node), inHeading, colors, out);
    }
    // An unknown leaf (a picture, …) leaves nothing.
  }
  return out;
}

const LIST_TYPES = new Set(['bulletList', 'orderedList', 'taskList']);
const ITEM_TYPES = new Set(['listItem', 'taskItem']);

/** Does this node hold inline content directly (text, breaks), rather than blocks? */
function holdsInline(node: DocNode): boolean {
  const inner = children(node);
  return inner.length === 0 || inner.some((child) => child.type === 'text' || child.type === 'hardBreak');
}

/**
 * The bullets of a list, in the order of the words: one item per list item. A list inside an item is read where
 * it stands: the item's text before it is one item, the inner list's items follow (to any depth), and the text
 * after it is a new item. In an item that holds a list, a piece with no text gives no item.
 */
function itemsOf(list: DocNode, colors: readonly string[], items: RichInline[][] = []): RichInline[][] {
  for (const item of children(list)) {
    if (!ITEM_TYPES.has(item.type ?? '')) {
      // Something else directly in a list: its text as one item.
      items.push(trimBreaks(inlineOf(flattenToInline(item), false, colors)));
      continue;
    }
    const parts = children(item);
    const holdsList = parts.some((part) => LIST_TYPES.has(part.type ?? ''));
    let own: RichInline[] = [];
    const flush = () => {
      const content = trimBreaks(own);
      if (!holdsList || content.some((inline) => inline.type === 'text')) items.push(content);
      own = [];
    };
    for (const part of parts) {
      if (LIST_TYPES.has(part.type ?? '')) {
        flush();
        itemsOf(part, colors, items);
        continue;
      }
      if (own.length > 0) own.push({ type: 'break' });
      inlineOf(flattenToInline(part), false, colors, own);
    }
    flush();
  }
  return items;
}

/** A block's inline content, whatever its depth: its text nodes and breaks, with a break between inner blocks. */
function flattenToInline(node: DocNode): DocNode[] {
  if (node.type === 'text' || node.type === 'hardBreak') return [node];
  if (holdsInline(node)) return children(node);
  const out: DocNode[] = [];
  children(node).forEach((child, index) => {
    if (index > 0) out.push({ type: 'hardBreak' });
    out.push(...flattenToInline(child));
  });
  return out;
}

function trimBreaks(content: RichInline[]): RichInline[] {
  let end = content.length;
  while (end > 0 && content[end - 1].type === 'break') end -= 1;
  return end === content.length ? content : content.slice(0, end);
}

function blocksOf(nodes: DocNode[], colors: readonly string[], out: RichNode[]): RichNode[] {
  for (const node of nodes) {
    const type = node.type ?? '';
    if (type === 'paragraph') {
      out.push({ type: 'paragraph', ...alignOf(node), content: inlineOf(children(node), false, colors) });
    } else if (type === 'heading') {
      const level = isObject(node.attrs) ? node.attrs.level : undefined;
      if (level === 2 || level === 3) out.push({ type: 'heading', level, ...alignOf(node), content: inlineOf(children(node), true, colors) });
      else out.push({ type: 'paragraph', ...alignOf(node), content: inlineOf(children(node), false, colors) });
    } else if (LIST_TYPES.has(type)) {
      const items = itemsOf(node, colors);
      if (items.length > 0) out.push({ type: 'list', items });
    } else if (type === 'text' || type === 'hardBreak') {
      out.push({ type: 'paragraph', content: inlineOf([node], false, colors) });
    } else if (Array.isArray(node.content)) {
      // An unknown block (a quote, a code block, a table, …): its blocks, or its text as one paragraph.
      if (holdsInline(node)) out.push({ type: 'paragraph', content: inlineOf(children(node), false, colors) });
      else blocksOf(children(node), colors, out);
    }
    // An unknown leaf (a rule, a picture, …) leaves nothing.
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Lists in the editor as the stored tree holds them (release 8, fix round 1, scenario T2)
// ---------------------------------------------------------------------------------------------------------

function isTrailingBreak(node: DocNode | undefined): boolean {
  return Boolean(node) && node?.type === 'hardBreak';
}

/** Does this inline content hold any text, at any depth (as `inlineOf` would read it)? */
function holdsText(nodes: DocNode[]): boolean {
  return nodes.some((node) =>
    node.type === 'text' ? typeof node.text === 'string' && node.text.length > 0 : node.type !== 'hardBreak' && Array.isArray(node.content) && holdsText(children(node)),
  );
}

function trimDocBreaks(content: DocNode[]): DocNode[] {
  let end = content.length;
  while (end > 0 && isTrailingBreak(content[end - 1])) end -= 1;
  return content.slice(0, end);
}

/** The inline content of each bullet, in the editor's own nodes (marks kept), exactly as `itemsOf` reads a list. */
function itemsAsDoc(list: DocNode, items: DocNode[][] = []): DocNode[][] {
  for (const item of children(list)) {
    if (!ITEM_TYPES.has(item.type ?? '')) {
      items.push(trimDocBreaks(flattenToInline(item)));
      continue;
    }
    const parts = children(item);
    const holdsList = parts.some((part) => LIST_TYPES.has(part.type ?? ''));
    let own: DocNode[] = [];
    const flush = () => {
      const content = trimDocBreaks(own);
      if (!holdsList || holdsText(content)) items.push(content);
      own = [];
    };
    for (const part of parts) {
      if (LIST_TYPES.has(part.type ?? '')) {
        flush();
        itemsAsDoc(part, items);
        continue;
      }
      if (own.length > 0) own.push({ type: 'hardBreak' });
      own.push(...flattenToInline(part));
    }
    flush();
  }
  return items;
}

/** Does this list hold something the stored tree cannot (a list inside an item, an aligned or second block, …)? */
function listNeedsShape(list: DocNode): boolean {
  return children(list).some((item) => {
    if (item.type !== 'listItem') return true;
    const parts = children(item);
    if (parts.length !== 1 || parts[0].type !== 'paragraph') return true;
    const align = isObject(parts[0].attrs) ? parts[0].attrs.textAlign : undefined;
    return align !== undefined && align !== null;
  });
}

/**
 * The editor's document with every list in the one shape the stored tree holds: one level of bullets, each a
 * single paragraph with no alignment. A list inside a bullet (Tab, pasted content, «- » typed in a bullet) becomes
 * bullets where it stands, at the same level and in the order of the words (the bullet's text after it becomes a
 * bullet of its own); an aligned bullet loses its alignment; a bullet's second block joins it as a new line. That is exactly what `docToRich` keeps, so what the editor shows is what is saved. Top-level nodes
 * keep their places (one in, one out); `changed` is false when nothing needed it.
 */
export function listsAsStored(doc: DocNode): { doc: DocNode; changed: boolean } {
  if (!isObject(doc)) return { doc, changed: false };
  let changed = false;
  const content = children(doc).map((node) => {
    if (!LIST_TYPES.has(node.type ?? '') || !listNeedsShape(node)) return node;
    changed = true;
    return {
      ...node,
      content: itemsAsDoc(node).map((inline) => ({
        type: 'listItem',
        content: [withContent({ type: 'paragraph', attrs: { textAlign: null } }, inline)],
      })),
    };
  });
  return changed ? { doc: { ...doc, content }, changed } : { doc, changed };
}

function isEmptyLine(node: RichNode): boolean {
  return node.type !== 'list' && node.content.length === 0;
}

/** The editor's document as a rich body (see the file's head for what is kept). */
export function docToRich(doc: unknown, options: DocToRichOptions = {}): RichBody {
  const colors = options.colors ?? [];
  const nodes = isObject(doc) ? blocksOf(children(doc as DocNode), colors, []) : [];
  while (nodes.length > 0 && isEmptyLine(nodes[nodes.length - 1])) nodes.pop();
  return { format: 'rich', version: 1, nodes };
}

// ---------------------------------------------------------------------------------------------------------
// Back: the stored body as the editor's document
// ---------------------------------------------------------------------------------------------------------

function runToDoc(item: RichText): DocNode {
  const marks: DocMark[] = [];
  if (item.bold) marks.push({ type: 'bold' });
  if (item.italic) marks.push({ type: 'italic' });
  if (item.link) marks.push({ type: 'link', attrs: { href: item.link } });
  if (item.size) marks.push({ type: SIZE_MARK, attrs: { size: item.size } });
  if (item.color) marks.push({ type: COLOR_MARK, attrs: { key: item.color } });
  return marks.length > 0 ? { type: 'text', text: item.text, marks } : { type: 'text', text: item.text };
}

function inlineToDoc(content: RichInline[]): DocNode[] {
  const out: DocNode[] = [];
  for (const item of Array.isArray(content) ? content : []) {
    if (!isObject(item)) continue;
    if (item.type === 'break') out.push({ type: 'hardBreak' });
    else if (item.type === 'text' && typeof item.text === 'string' && item.text) out.push(runToDoc(item));
  }
  return out;
}

function withContent(node: DocNode, content: DocNode[]): DocNode {
  return content.length > 0 ? { ...node, content } : node;
}

/** A rich body as the editor's document. */
export function richToDoc(body: RichBody): DocNode {
  const content: DocNode[] = [];
  for (const node of Array.isArray(body?.nodes) ? body.nodes : []) {
    if (!isObject(node)) continue;
    if (node.type === 'paragraph') {
      content.push(withContent({ type: 'paragraph', attrs: { textAlign: node.align ?? null } }, inlineToDoc(node.content)));
    } else if (node.type === 'heading') {
      content.push(withContent({ type: 'heading', attrs: { textAlign: node.align ?? null, level: node.level } }, inlineToDoc(node.content)));
    } else if (node.type === 'list') {
      const items = Array.isArray(node.items) ? node.items : [];
      content.push({
        type: 'bulletList',
        content: items.map((item) => ({ type: 'listItem', content: [withContent({ type: 'paragraph', attrs: { textAlign: null } }, inlineToDoc(item))] })),
      });
    }
  }
  // An empty body is one empty paragraph: the editor always has a line to type on.
  if (content.length === 0) content.push({ type: 'paragraph', attrs: { textAlign: null } });
  return { type: 'doc', content };
}

// ---------------------------------------------------------------------------------------------------------
// Helpers for the editor
// ---------------------------------------------------------------------------------------------------------

/** An empty rich body (a new text, a new highlighted box). */
export function emptyRich(): RichBody {
  return { format: 'rich', version: 1, nodes: [] };
}

/** Any text body as a rich body: an old symbol string through `stringToRich` (scenario T7), a rich body as it is. */
export function asRich(body: TextBody | undefined | null): RichBody {
  if (typeof body === 'string') return stringToRich(body);
  if (isRichBody(body)) return body;
  return emptyRich();
}

/** Does this body hold any visible text? (An empty column text is left out of what is stored.) */
export function hasText(body: TextBody | undefined | null): boolean {
  if (typeof body === 'string') return body.trim().length > 0;
  if (!isRichBody(body)) return false;
  const inline = (content: RichInline[]) => (Array.isArray(content) ? content : []).some((item) => item?.type === 'text' && typeof item.text === 'string' && item.text.trim().length > 0);
  return (Array.isArray(body.nodes) ? body.nodes : []).some((node) => (node.type === 'list' ? (node.items ?? []).some(inline) : inline(node.content)));
}

/**
 * The body without the colour marks whose key is not in `keep` (after a block's background changed), and how
 * many runs lost their colour. Neighbouring runs that become equal are merged. An old string has no colours.
 */
export function stripColors(body: TextBody, keep: readonly string[]): { body: TextBody; removed: number } {
  if (typeof body === 'string' || !isRichBody(body)) return { body, removed: 0 };
  let removed = 0;
  const clean = (content: RichInline[]): RichInline[] => {
    const out: RichInline[] = [];
    for (const item of Array.isArray(content) ? content : []) {
      if (item.type === 'break') {
        out.push({ type: 'break' });
        continue;
      }
      const next: RichText = { ...item };
      if (next.color !== undefined && !keep.includes(next.color)) {
        delete next.color;
        removed += 1;
      }
      const last = out[out.length - 1];
      if (last && last.type === 'text' && sameMarks(last, next)) last.text += next.text;
      else out.push(next);
    }
    return out;
  };
  const nodes: RichNode[] = body.nodes.map((node) => (node.type === 'list' ? { ...node, items: node.items.map(clean) } : { ...node, content: clean(node.content) }));
  return removed > 0 ? { body: { ...body, nodes }, removed } : { body, removed: 0 };
}
