/**
 * Release 8, part 8d2 (scenario T1): the small text editor of every text body of a campaign (a text block, a
 * highlighted box, the text of a column side). Buttons only, no symbols to type: bold, italics, a heading in two
 * sizes, text size small / normal / large (not inside a heading), left or centred, bullets, a link (absolute
 * http/https or mailto, checked in its field), and a text colour from the brand's named colours that read on the
 * block's background, with «Sin color». No free colour, no font.
 *
 * Built on TipTap with only the pieces the rich body allows; whatever the editor holds goes through `docToRich`
 * (`rich-convert.ts`) before it leaves, so pasted content is reduced to the allowed formatting. The host app's own
 * editor is not used.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { AlignCenter, AlignLeft } from 'lucide-react';
import { Mark, mergeAttributes, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { safeUrl } from '../../lib/correos/markup';
import { MAX_RICH_LINK_LENGTH, RICH_SIZES, stringToRich } from '../../lib/correos/rich';
import { openTextBody, validateRichBody } from '../../lib/correos/validate';
import type { RichSize, TextBody } from '../../lib/correos/types';
import { asRich, COLOR_MARK, docToRich, listsAsStored, richToDoc, SIZE_MARK, type DocNode } from './rich-convert';
import { surfaceOf, textKeysFor, type EditorBrand, type EditorColor } from './editor-brand';
import { useEditingLocked } from './editing-lock';

/** The words of the toolbar and the link field. */
export const RICH_EDITOR_WORDS = Object.freeze({
  toolbar: 'Formato del texto',
  bold: 'Negrita',
  italic: 'Cursiva',
  heading2: 'Título grande',
  heading3: 'Título pequeño',
  sizeSmall: 'Letra pequeña',
  sizeNormal: 'Letra normal',
  sizeLarge: 'Letra grande',
  left: 'Alinear a la izquierda',
  center: 'Centrar',
  /** Release 9, part 9c (L3): the visible tooltips of the alignment buttons name no block number. */
  leftTip: 'Alinear el texto a la izquierda',
  centerTip: 'Centrar el texto',
  bullets: 'Viñetas',
  link: 'Enlace',
  color: 'Color del texto',
  noColor: 'Sin color',
  linkField: 'Dirección del enlace',
  linkHelp: 'Empieza con https://, http:// o mailto:.',
  linkSet: 'Poner enlace',
  linkRemove: 'Quitar enlace',
  cancel: 'Cancelar',
  linkRefused: 'Esa dirección no sirve: escribe una dirección completa que empiece con https://, http:// o mailto:.',
  noColors: 'Ningún color de la marca se lee sobre este fondo.',
  oldTooLong:
    'Este texto se escribió antes del editor nuevo y es más largo de lo que el editor nuevo permite, así que lo ves tal como se escribió, con sus símbolos (**negrita**, [texto](dirección), «- » para una viñeta). Puedes guardar el correo así: se enviará igual que antes. Cuando lo acortes y lo guardes, la próxima vez que abras el correo se abrirá con formato.',
  oldTooLongWhy: 'Lo que pasa del límite:',
});

const SIZE_STYLE: Record<RichSize, string | null> = { small: '0.875em', normal: null, large: '1.25em' };

/** The size mark (`textSize`, attribute `size`): only the rich body's sizes are read from pasted HTML. */
const TextSize = Mark.create({
  name: SIZE_MARK,
  addAttributes() {
    return {
      size: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-correos-size'),
        renderHTML: (attributes: { size?: unknown }) => {
          const size = RICH_SIZES.includes(attributes.size as RichSize) ? (attributes.size as RichSize) : null;
          if (!size) return {};
          const style = SIZE_STYLE[size];
          return { 'data-correos-size': size, ...(style ? { style: `font-size: ${style}` } : {}) };
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-correos-size]', getAttrs: (element) => (RICH_SIZES.includes((element as HTMLElement).getAttribute('data-correos-size') as RichSize) ? null : false) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
});

/** The colour mark (`paletteColor`, attribute `key`): a palette KEY, drawn here in its colour. */
const PaletteColor = Mark.create<{ colors: EditorColor[] }>({
  name: COLOR_MARK,
  addOptions() {
    return { colors: [] };
  },
  addAttributes() {
    const colors = this.options.colors;
    return {
      key: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-correos-color'),
        renderHTML: (attributes: { key?: unknown }) => {
          const color = colors.find((entry) => entry.key === attributes.key);
          if (!color) return {};
          return { 'data-correos-color': color.key, style: `color: ${color.value}` };
        },
      },
    };
  },
  parseHTML() {
    const keys = this.options.colors.map((entry) => entry.key);
    return [{ tag: 'span[data-correos-color]', getAttrs: (element) => (keys.includes((element as HTMLElement).getAttribute('data-correos-color') ?? '') ? null : false) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
});

function extensionsFor(colors: EditorColor[]) {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      orderedList: false,
      strike: false,
      dropcursor: false,
      gapcursor: false,
    }),
    TextAlign.configure({ types: ['paragraph', 'heading'], alignments: ['left', 'center'] }),
    Link.configure({
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      isAllowedUri: (url: string) => Boolean(safeUrl(url, { allowMailto: true })),
    }),
    TextSize,
    PaletteColor.configure({ colors }),
  ];
}

const SURFACE = [
  'min-h-[7rem] rounded-b-lg border border-t-0 border-gray-300 px-3 py-2 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand_accent',
  'aria-[invalid=true]:border-red-500',
  '[&_p]:my-1 [&_h2]:my-2 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-bold',
  '[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-6 [&_a]:underline [&_[data-correos-size]]:[font-size:inherit]',
].join(' ');

// In a heading a size has no effect (the server refuses it, and `docToRich` drops it), so the editor does not show one.
const HEADING_SIZE_RESET = '[&_h2_[data-correos-size]]:!text-[length:inherit] [&_h3_[data-correos-size]]:!text-[length:inherit]';

type Tester = (name: string) => string;

export interface RichTextEditorProps {
  /** The body as it is (an old symbol string opens formatted, scenario T7). */
  value: TextBody;
  /**
   * Every change: a rich body that holds only allowed keys; or, for an old text kept as its string because the
   * rich body's limits would refuse it (`openTextBody`), the string as the admin edits it.
   */
  onChange: (body: TextBody) => void;
  /** The brand's colours, from the page; without it no colour is offered. */
  brand?: EditorBrand | null;
  /** The block's background key (`null`: the sheet). The colour list holds only the colours readable on it. */
  background?: string | null;
  label: string;
  help?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  readOnly?: boolean;
  /** The test id of the writing surface (the same element a test types into). */
  testId: string;
  /** Turns a toolbar's base test id into this version's (version B's start with «correos-b-»). */
  t?: Tester;
  /** Words after each button's name, such as « del bloque 2», so every name on the page is unique. */
  nameSuffix?: string;
}

/**
 * The text editor with its toolbar; or, for an old text that the rich body's limits would refuse (release 8, fix
 * round 1, scenario T7), the text as it was written, in a plain field with a short notice: it is saved back
 * unchanged and the admin is never made to delete anything merely to save. Once shown that way, the field stays
 * while the admin shortens it (no switch under the cursor); the next opening shows it formatted.
 */
export function RichTextEditor(props: RichTextEditorProps) {
  const { value, readOnly = false } = props;
  const keptOld = useRef(false);
  const old = !readOnly && typeof value === 'string' && (keptOld.current || typeof openTextBody(value) === 'string');
  keptOld.current = old;
  return old ? <OldTextField {...props} value={value as string} /> : <RichSurface {...props} />;
}

/** An old symbol text kept as it is (see `RichTextEditor`). */
function OldTextField({ value, onChange, label, help, error, required, testId }: RichTextEditorProps & { value: string }) {
  const auto = useId();
  const fieldId = `${auto}-campo`;
  const noticeId = `${auto}-aviso`;
  const helpId = help ? `${auto}-help` : undefined;
  const errorId = error ? `${auto}-error` : undefined;
  const why = validateRichBody(stringToRich(value), null)[0] ?? null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={fieldId} className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-red-600 nuevo:ml-[2px]">
            *
          </span>
        ) : null}
      </label>
      <p id={noticeId} role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-gray-800" data-testid={`${testId}-antiguo`}>
        {RICH_EDITOR_WORDS.oldTooLong}
        {why ? ` ${RICH_EDITOR_WORDS.oldTooLongWhy} ${why}` : null}
      </p>
      <textarea
        id={fieldId}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        rows={12}
        aria-describedby={[noticeId, helpId, errorId].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        aria-required={required ? true : undefined}
        className="min-h-[7rem] rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand_accent aria-[invalid=true]:border-red-500"
        data-testid={testId}
      />
      {help ? (
        <span id={helpId} className="mt-1 block text-xs text-gray-500 nuevo:mt-0 nuevo:text-gray-600">
          {help}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="mt-1 text-sm text-red-600 nuevo:mt-0 nuevo:text-xs">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Puts every list of the editor into the stored tree's shape at once (`listsAsStored`); true when it changed any. */
function shapeLists(editor: Editor): boolean {
  const { doc: wanted, changed } = listsAsStored(editor.getJSON() as DocNode);
  if (!changed) return false;
  const content = wanted.content ?? [];
  editor.commands.command(({ tr, state }) => {
    const top: { offset: number; size: number; index: number; json: string }[] = [];
    state.doc.forEach((node, offset, index) => top.push({ offset, size: node.nodeSize, index, json: JSON.stringify(node.toJSON()) }));
    // From the end, so the earlier offsets stay right; only the lists that changed are replaced.
    for (const entry of top.reverse()) {
      const want = content[entry.index];
      if (!want || JSON.stringify(want) === entry.json) continue;
      tr.replaceWith(entry.offset, entry.offset + entry.size, state.schema.nodeFromJSON(want));
    }
    return true;
  });
  return true;
}

/**
 * Release 9, fix 2 (scenarios I2, I3): takes out of the editor's own document, at once and visibly, the formatting
 * that `docToRich` would drop on its way to the shared state and that would still show here: a colour that does not
 * read on the block's background (`allowed`). Without it the editor would keep showing what the state, the other side
 * and what is saved no longer hold. Marks only, so the caret and the text stay where they are. A colour waiting to be
 * typed (a stored mark) that is not allowed is dropped too. True when it changed anything; that change comes back
 * through the editor's update, which then gives out the body. (A size inside a heading is dropped by the state too,
 * but it shows nowhere: both surfaces draw a heading at its own size; release 8 keeps it for when the line stops
 * being a heading, and so does this.)
 */
function dropRefused(editor: Editor, allowed: readonly string[]): boolean {
  const { state } = editor;
  const colorType = state.schema.marks[COLOR_MARK];
  // The ranges are named `start` and `end`, not `from` and `to`: the hours-ledger inventory test reads a property
  // called `from` on a value it cannot see into as a database call, and the arguments of `removeMark` below would
  // then look like one.
  const refused: { start: number; end: number; mark: (typeof state.doc.marks)[number] }[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText) return true;
    for (const mark of node.marks) {
      if (mark.type === colorType && !allowed.includes(String(mark.attrs.key ?? ''))) refused.push({ start: pos, end: pos + node.nodeSize, mark });
    }
    return false;
  });
  const stored = state.storedMarks;
  const keptStored = stored ? stored.filter((mark) => !(mark.type === colorType && !allowed.includes(String(mark.attrs.key ?? '')))) : null;
  const storedChanged = Boolean(stored && keptStored && keptStored.length !== stored.length);
  if (refused.length === 0 && !storedChanged) return false;
  const tr = state.tr;
  for (const item of refused) tr.removeMark(item.start, item.end, item.mark);
  if (storedChanged) tr.setStoredMarks(keptStored);
  // Not a step of its own for undo: undoing the admin's last step takes this with it.
  tr.setMeta('addToHistory', false);
  editor.view.dispatch(tr);
  return true;
}

/** What `useRichBody` needs: the body, where its changes go, the brand and background, and the surface's attributes. */
export interface RichBodyOptions {
  value: TextBody;
  onChange: (body: TextBody) => void;
  brand?: EditorBrand | null;
  background?: string | null;
  readOnly?: boolean;
  /** The writing surface's own attributes (class, names, test id, style); they follow every render. */
  attributes: Record<string, string>;
  /**
   * Release 9: the document the editor lives in when it is not the page's own (the editor's picture of the email is a
   * frame of its own): the editor is made there from the start, so it listens to that document's selection.
   */
  ownerDocument?: Document | null;
}

/**
 * The TipTap editor of one rich body (release 9, part 9a: shared by the form and the editor's picture of the email,
 * so both have the same extensions, the same list shaping, the same converters and so the same allow-list).
 *
 * The same body can be mounted twice (the form and the picture). Each editor remembers every body it gave out: a
 * `value` that is one of them is its own (the latest, or an older one still on its way through React while the
 * admin types fast) and is never put back into the editor, so the caret of the side being typed in never moves and
 * no keystroke is lost. Any other `value` comes from outside (the other side, a background change that removed a
 * colour, a block copied for version B) and replaces the content without calling `onChange`, so nothing loops.
 */
export function useRichBody({ value, onChange, brand, background = null, readOnly = false, attributes, ownerDocument = null }: RichBodyOptions): Editor | null {
  const colors = useMemo(() => brand?.colors ?? [], [brand]);
  // Release 9, fix 2: while a save is on its way the text cannot be changed (see `editing-lock.ts`).
  const locked = useEditingLocked();
  const allowed = textKeysFor(brand, background);
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // The body this editor last gave out (or was given), and every body it gave out.
  const lastValue = useRef<TextBody>(value);
  const given = useRef(new WeakSet<object>());
  // True while `dropRefused` runs from `onUpdate` (see there).
  const dropping = useRef(false);

  const editor = useEditor(
    {
      ...(ownerDocument ? { element: ownerDocument.createElement('div') } : {}),
      extensions: extensionsFor(colors),
      content: richToDoc(asRich(value)) as JSONContent,
      editable: !readOnly,
      // In the browser the editor starts with the first render (the page and the tests find it at once); on the
      // server there is no editor, only the empty frame it fills.
      immediatelyRender: typeof window !== 'undefined',
      editorProps: { attributes },
      onUpdate: ({ editor: current }) => {
        // A list shape the stored tree cannot hold (a list inside a bullet, an aligned bullet: pasted content, «- »
        // typed in a bullet) is put right in the editor at once, visibly; that change calls this again.
        if (shapeLists(current)) return;
        // Formatting the state would drop leaves this document too (one state: neither side shows what the other does not).
        // That change calls this again at once, from inside `dropRefused`: `afterDrop` marks that call.
        const afterDrop = dropping.current;
        dropping.current = true;
        let dropped = false;
        try {
          dropped = dropRefused(current, allowedRef.current);
        } finally {
          dropping.current = false;
        }
        if (dropped) return;
        const body = docToRich(current.getJSON(), { colors: allowedRef.current });
        // Release 9, fix 3: a refused colour taken out again can leave the body as it was; then nothing changed for the
        // admin and no `onChange` goes out.
        if (afterDrop && JSON.stringify(body) === JSON.stringify(lastValue.current)) return;
        lastValue.current = body;
        given.current.add(body);
        onChangeRef.current(body);
      },
      // A colour chosen with no text selected waits for the next letters: one that is not allowed is not kept.
      onTransaction: ({ editor: current, transaction }) => {
        if (!transaction.docChanged && transaction.storedMarksSet) dropRefused(current, allowedRef.current);
      },
    },
    [colors, ownerDocument]
  );

  // A value from outside replaces the content (without calling `onChange`: nothing changed for the admin).
  useEffect(() => {
    if (!editor || editor.isDestroyed || value === lastValue.current) return;
    if (value && typeof value === 'object' && given.current.has(value)) return;
    lastValue.current = value;
    editor.commands.setContent(richToDoc(asRich(value)) as JSONContent, false);
  }, [editor, value]);

  // The surface's names, colours and state follow the props.
  const attributeKey = JSON.stringify(attributes);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setOptions({ editorProps: { attributes: JSON.parse(attributeKey) as Record<string, string> } });
    editor.setEditable(!readOnly && !locked, false);
  }, [editor, attributeKey, readOnly, locked]);

  return editor;
}

/**
 * Tab in a bullet does not make a list inside it (the stored tree has one level of bullets): the key is kept from
 * the editor, so it moves the focus on as it does everywhere else.
 */
export function useTabLeavesList(box: React.RefObject<HTMLElement>, editor: Editor | null) {
  useEffect(() => {
    const element = box.current;
    if (!element || !editor) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!editor.isDestroyed && editor.isActive('listItem')) event.stopPropagation();
    };
    element.addEventListener('keydown', onKey, true);
    return () => element.removeEventListener('keydown', onKey, true);
  }, [box, editor]);
}

/** The toolbar editor itself. */
function RichSurface({ value, onChange, brand, background = null, label, help, error, required, readOnly = false, testId, t = (name) => name, nameSuffix = '' }: RichTextEditorProps) {
  const auto = useId();
  const labelId = `${auto}-label`;
  const helpId = help ? `${auto}-help` : undefined;
  const errorId = error ? `${auto}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;
  const allowed = textKeysFor(brand, background);
  const surface = surfaceOf(brand, background);

  const attributes: Record<string, string> = {
    class: `${SURFACE} ${HEADING_SIZE_RESET}`,
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-labelledby': labelId,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(error ? { 'aria-invalid': 'true' } : {}),
    ...(required ? { 'aria-required': 'true' } : {}),
    ...(readOnly ? { 'aria-readonly': 'true' } : {}),
    'data-testid': testId,
    ...(surface ? { style: `background-color: ${surface.background}; color: ${surface.color}` } : {}),
  };

  const editor = useRichBody({ value, onChange, brand, background, readOnly, attributes });
  const surfaceBox = useRef<HTMLDivElement>(null);
  useTabLeavesList(surfaceBox, editor);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span id={labelId} className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-red-600 nuevo:ml-[2px]">
            *
          </span>
        ) : null}
      </span>
      {readOnly ? null : <RichToolbar editor={editor} brand={brand} allowed={allowed} t={t} nameSuffix={nameSuffix} />}
      <div ref={surfaceBox} className={readOnly ? 'rounded-lg border border-gray-200 [&>div>div]:rounded-lg [&>div>div]:border-0' : ''}>
        <EditorContent editor={editor} />
      </div>
      {help ? (
        <span id={helpId} className="mt-1 block text-xs text-gray-500 nuevo:mt-0 nuevo:text-gray-600">
          {help}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="mt-1 text-sm text-red-600 nuevo:mt-0 nuevo:text-xs">
          {error}
        </span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// The toolbar
// ---------------------------------------------------------------------------------------------------------

const TOOL = [
  'inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded border border-transparent px-2 text-sm text-gray-800',
  'hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent',
  'aria-pressed:border-brand_primary aria-pressed:bg-brand_primary/10 aria-pressed:font-semibold',
  'disabled:cursor-not-allowed disabled:opacity-40',
].join(' ');

function ToolButton({
  label,
  tip,
  pressed,
  disabled,
  onPress,
  testId,
  children,
  expanded,
  controls,
}: {
  label: string;
  /** The visible tooltip, when it differs from the accessible name (which may carry the block's number). */
  tip?: string;
  pressed?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testId: string;
  children: React.ReactNode;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      className={TOOL}
      aria-label={label}
      title={tip ?? label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      // Keep the text's selection while a button is pressed with the pointer.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

/** Left and right arrows move between the toolbar's buttons (they are also each in the tab order). */
function moveFocus(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const all = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  event.preventDefault();
  const next = all[(at + (event.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  next?.focus();
}

/**
 * The toolbar of one rich body (release 9: exported so the editor's picture of the email can show the same buttons
 * for the text that has the caret there). `allowed` holds the palette keys readable on that text's background.
 */
export function RichToolbar({ editor, brand, allowed, t, nameSuffix }: { editor: Editor | null; brand?: EditorBrand | null; allowed: string[]; t: Tester; nameSuffix: string }) {
  const auto = useId();
  const [panel, setPanel] = useState<'link' | 'color' | null>(null);
  const [address, setAddress] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  // Release 9, fix 2: every button is off while a save is on its way (see `editing-lock.ts`).
  const locked = useEditingLocked();
  const off = !editor || locked;
  const active = (name: string, attrs?: Record<string, unknown>) => Boolean(editor?.isActive(name, attrs));
  const inHeading = active('heading');
  const run = (command: (chain: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => {
    if (!editor || locked) return;
    command(editor.chain().focus()).run();
  };
  const sizeOf = (): RichSize => {
    const size = editor?.getAttributes(SIZE_MARK).size;
    return RICH_SIZES.includes(size) ? size : 'normal';
  };
  const centred = Boolean(editor?.isActive({ textAlign: 'center' }));
  // Bullets are always at the left (the stored tree has no alignment inside a list): no alignment there.
  const inList = active('bulletList');
  // Turning a line into a heading (or back) makes a new block; a centred line stays centred.
  const keepCentre = (chain: ReturnType<Editor['chain']>) => (centred ? chain.setTextAlign('center') : chain);
  const colorKey = (editor?.getAttributes(COLOR_MARK).key as string | undefined) ?? null;
  const offered = (brand?.colors ?? []).filter((entry) => allowed.includes(entry.key));
  const linkPanelId = `${auto}-enlace`;
  const colorPanelId = `${auto}-color`;
  const n = (name: string) => `${name}${nameSuffix}`;

  const openLink = () => {
    if (panel === 'link') {
      setPanel(null);
      return;
    }
    setAddress((editor?.getAttributes('link').href as string | undefined) ?? '');
    setLinkError(null);
    setPanel('link');
    window.setTimeout(() => linkInput.current?.focus(), 0);
  };

  const setLink = () => {
    if (!editor || locked) return;
    const typed = address.trim();
    const href = typed.length <= MAX_RICH_LINK_LENGTH ? safeUrl(typed, { allowMailto: true }) : null;
    if (!href || href.length > MAX_RICH_LINK_LENGTH) {
      setLinkError(RICH_EDITOR_WORDS.linkRefused);
      linkInput.current?.focus();
      return;
    }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      // Nothing chosen: the address itself becomes the linked words.
      editor.chain().focus().insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setPanel(null);
    setLinkError(null);
  };

  const removeLink = () => {
    run((chain) => chain.extendMarkRange('link').unsetLink());
    setPanel(null);
    setLinkError(null);
  };

  return (
    <div className="flex min-w-0 flex-col">
      <div
        role="toolbar"
        aria-label={n(RICH_EDITOR_WORDS.toolbar)}
        className="flex min-w-0 flex-wrap items-center gap-1 rounded-t-lg border border-gray-300 bg-gray-50 p-1"
        onKeyDown={moveFocus}
      >
        <ToolButton label={n(RICH_EDITOR_WORDS.bold)} pressed={active('bold')} disabled={off} onPress={() => run((c) => c.toggleBold())} testId={t('correos-texto-negrita')}>
          <span className="font-bold" aria-hidden="true">
            N
          </span>
        </ToolButton>
        <ToolButton label={n(RICH_EDITOR_WORDS.italic)} pressed={active('italic')} disabled={off} onPress={() => run((c) => c.toggleItalic())} testId={t('correos-texto-cursiva')}>
          <span className="italic" aria-hidden="true">
            K
          </span>
        </ToolButton>
        <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />
        <ToolButton
          label={n(RICH_EDITOR_WORDS.heading2)}
          pressed={active('heading', { level: 2 })}
          disabled={off}
          onPress={() => run((c) => keepCentre(c.toggleHeading({ level: 2 })))}
          testId={t('correos-texto-titulo-grande')}
        >
          <span aria-hidden="true">T1</span>
        </ToolButton>
        <ToolButton
          label={n(RICH_EDITOR_WORDS.heading3)}
          pressed={active('heading', { level: 3 })}
          disabled={off}
          onPress={() => run((c) => keepCentre(c.toggleHeading({ level: 3 })))}
          testId={t('correos-texto-titulo-pequeno')}
        >
          <span aria-hidden="true">T2</span>
        </ToolButton>
        <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />
        <ToolButton
          label={n(RICH_EDITOR_WORDS.sizeSmall)}
          pressed={!inHeading && sizeOf() === 'small'}
          disabled={off || inHeading}
          onPress={() => run((c) => c.setMark(SIZE_MARK, { size: 'small' }))}
          testId={t('correos-texto-tamano-pequeno')}
        >
          <span className="text-xs" aria-hidden="true">
            A
          </span>
        </ToolButton>
        <ToolButton
          label={n(RICH_EDITOR_WORDS.sizeNormal)}
          pressed={!inHeading && sizeOf() === 'normal'}
          disabled={off || inHeading}
          onPress={() => run((c) => c.unsetMark(SIZE_MARK))}
          testId={t('correos-texto-tamano-normal')}
        >
          <span className="text-sm" aria-hidden="true">
            A
          </span>
        </ToolButton>
        <ToolButton
          label={n(RICH_EDITOR_WORDS.sizeLarge)}
          pressed={!inHeading && sizeOf() === 'large'}
          disabled={off || inHeading}
          onPress={() => run((c) => c.setMark(SIZE_MARK, { size: 'large' }))}
          testId={t('correos-texto-tamano-grande')}
        >
          <span className="text-lg" aria-hidden="true">
            A
          </span>
        </ToolButton>
        <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />
        <ToolButton
          label={n(RICH_EDITOR_WORDS.left)}
          tip={RICH_EDITOR_WORDS.leftTip}
          pressed={!centred}
          disabled={off || inList}
          onPress={() => run((c) => c.unsetTextAlign())}
          testId={t('correos-texto-izquierda')}
        >
          <AlignLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </ToolButton>
        <ToolButton
          label={n(RICH_EDITOR_WORDS.center)}
          tip={RICH_EDITOR_WORDS.centerTip}
          pressed={centred}
          disabled={off || inList}
          onPress={() => run((c) => c.setTextAlign('center'))}
          testId={t('correos-texto-centro')}
        >
          <AlignCenter aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </ToolButton>
        <ToolButton label={n(RICH_EDITOR_WORDS.bullets)} pressed={active('bulletList')} disabled={off} onPress={() => run((c) => c.toggleBulletList())} testId={t('correos-texto-vinetas')}>
          <span aria-hidden="true">•</span>
        </ToolButton>
        <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />
        <ToolButton
          label={n(RICH_EDITOR_WORDS.link)}
          pressed={active('link')}
          disabled={off}
          onPress={openLink}
          expanded={panel === 'link'}
          controls={panel === 'link' ? linkPanelId : undefined}
          testId={t('correos-texto-enlace')}
        >
          <span className="underline" aria-hidden="true">
            Enlace
          </span>
        </ToolButton>
        <ToolButton
          label={n(RICH_EDITOR_WORDS.color)}
          pressed={colorKey !== null}
          disabled={off}
          onPress={() => setPanel(panel === 'color' ? null : 'color')}
          expanded={panel === 'color'}
          controls={panel === 'color' ? colorPanelId : undefined}
          testId={t('correos-texto-color')}
        >
          <span aria-hidden="true" className="inline-flex items-center gap-1">
            Color
            <span
              className="inline-block h-3 w-3 rounded-full border border-gray-400"
              style={{ backgroundColor: (brand?.colors ?? []).find((entry) => entry.key === colorKey)?.value ?? 'transparent' }}
            />
          </span>
        </ToolButton>
      </div>

      {panel === 'link' && !off ? (
        <div id={linkPanelId} className="flex min-w-0 flex-col gap-2 border border-t-0 border-gray-300 bg-white p-2" data-testid={t('correos-texto-enlace-panel')}>
          <label htmlFor={`${linkPanelId}-campo`} className="text-sm font-medium text-gray-700">
            {RICH_EDITOR_WORDS.linkField}
          </label>
          <input
            ref={linkInput}
            id={`${linkPanelId}-campo`}
            type="url"
            inputMode="url"
            value={address}
            onChange={(event) => {
              setAddress(event.currentTarget.value);
              setLinkError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                setLink();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setPanel(null);
                editor?.commands.focus();
              }
            }}
            aria-invalid={linkError ? true : undefined}
            aria-describedby={`${linkPanelId}-ayuda${linkError ? ` ${linkPanelId}-error` : ''}`}
            className="block w-full min-w-0 rounded-lg border border-gray-300 px-3 py-1.5 text-sm aria-[invalid=true]:border-red-500"
            data-testid={t('correos-texto-enlace-campo')}
          />
          <span id={`${linkPanelId}-ayuda`} className="text-xs text-gray-600">
            {RICH_EDITOR_WORDS.linkHelp}
          </span>
          {linkError ? (
            <span id={`${linkPanelId}-error`} role="alert" className="text-sm text-red-600" data-testid={t('correos-texto-enlace-error')}>
              {linkError}
            </span>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${TOOL} border-gray-300`} onClick={setLink} data-testid={t('correos-texto-enlace-poner')}>
              {RICH_EDITOR_WORDS.linkSet}
            </button>
            {active('link') ? (
              <button type="button" className={`${TOOL} border-gray-300`} onClick={removeLink} data-testid={t('correos-texto-enlace-quitar')}>
                {RICH_EDITOR_WORDS.linkRemove}
              </button>
            ) : null}
            <button
              type="button"
              className={TOOL}
              onClick={() => {
                setPanel(null);
                setLinkError(null);
                editor?.commands.focus();
              }}
              data-testid={t('correos-texto-enlace-cancelar')}
            >
              {RICH_EDITOR_WORDS.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {panel === 'color' && !off ? (
        <div
          id={colorPanelId}
          role="group"
          aria-label={n(RICH_EDITOR_WORDS.color)}
          className="flex min-w-0 flex-wrap items-center gap-1 border border-t-0 border-gray-300 bg-white p-2"
          data-testid={t('correos-texto-colores')}
        >
          {offered.length === 0 ? <span className="text-sm text-gray-600">{RICH_EDITOR_WORDS.noColors}</span> : null}
          {offered.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className={`${TOOL} gap-1.5`}
              aria-pressed={colorKey === entry.key}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                run((c) => c.setMark(COLOR_MARK, { key: entry.key }));
                setPanel(null);
              }}
              data-testid={t(`correos-texto-color-${entry.key}`)}
            >
              <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full border border-gray-400" style={{ backgroundColor: entry.value }} />
              {entry.label}
            </button>
          ))}
          <button
            type="button"
            className={TOOL}
            aria-pressed={colorKey === null}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              run((c) => c.unsetMark(COLOR_MARK));
              setPanel(null);
            }}
            data-testid={t('correos-texto-color-ninguno')}
          >
            {RICH_EDITOR_WORDS.noColor}
          </button>
        </div>
      ) : null}
    </div>
  );
}
