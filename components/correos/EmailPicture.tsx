/**
 * Release 9, part 9a (scenarios I1 to I13): the editable picture of the email, on the right of the campaign editor
 * at computer width. It is the email drawn with React from the same values and the same block views the server uses
 * (`lib/correos/template.tsx`: the brand's look, the measures, `BlockView`, the logo and the footer), in a frame of its
 * own, 600 px wide, like the real email's frame: no style or font of the page reaches it, so it has the same frame,
 * logo, colours, measures and blocks as the real email. The one difference: every rich body is an editing surface
 * (`useRichBody`, the very editor of the form, with its extensions, list shaping, converters and so its allow-list)
 * in place of the drawn text. The frame is the page's own (same origin, no address); React draws into it.
 *
 *   - One state: the picture reads the version's `blocks` and writes them through `setBlocks` and the form's own
 *     helpers (`changeByKey`, `withBodyAt`). There is no second copy of the content; nothing is stored until «Guardar».
 *   - One shared toolbar above the picture acts on the text that last had the caret in it (the form's buttons, the
 *     colours readable on that text's background; nothing new can be set).
 *   - A click on a block (or Enter on a focused block) selects it: it is outlined here and its card in the form (the
 *     side panel) is marked and scrolled into view; the focus stays where it is. Escape or a click outside clears it.
 *   - Header, logo and footer (its legal lines and list links) are drawn as in the email; they are not blocks, so
 *     they cannot be selected, and nothing in them can be typed in or followed.
 *   - Pictures, header pictures, buttons, lines and spaces are drawn and changed through their settings in the form
 *     only; a block the email would not draw yet (a picture without its file) shows a dashed placeholder here.
 *
 * Nothing here is HTML from the admin: text reaches the page through TipTap's document or React's escaping.
 */
import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, type Editor } from '@tiptap/react';
import { Text } from '@react-email/components';
import {
  BlockView,
  blocksCellPadding,
  EMAIL_WIDTH,
  footerCellStyle,
  footerTextStyle,
  HeaderPictureView,
  LIST_LINKS_MARGIN,
  listLinkWords,
  logoCellStyle,
  LogoImage,
  PAGE_PADDING,
  RICH_HEADING_PX,
  RICH_MARGINS,
  RICH_SIZE_PX,
  RICH_TEXT_PX,
  sheetRows,
  type BodyPlace,
  type BodySlot,
  type RichColors,
} from '../../lib/correos/template';
import type { Block, Brand, TextBody } from '../../lib/correos/types';
import { BLOCK_KIND_WORDS, changeByKey, withBodyAt, type EditorBlock } from './campaign-screens';
import { textKeysFor, type EditorBrand, type EmailLook } from './editor-brand';
import { useFitScale } from './LiveEmail';
import { RichToolbar, useRichBody, useTabLeavesList } from './RichTextEditor';
import { BlockSortList, DRAG_WORDS, DragHandle, useBlockSortable } from './BlockDrag';

export const PICTURE_WORDS = Object.freeze({
  modes: 'Qué se muestra',
  edit: 'Editar en el correo',
  real: 'Correo real',
  picture: 'El correo, para escribir en él',
  help: 'Haz clic en un texto para escribir en él. Haz clic en un bloque para verlo marcado en el formulario, con sus ajustes.',
  block: (place: number, count: number, kind: string) => `Bloque ${place} de ${count}: ${kind.toLowerCase()}`,
  selected: ', seleccionado',
  selectedCard: 'Seleccionado en el correo',
  toolbarSuffix: ' en el correo',
  text: (block: string, place: BodyPlace) =>
    place === 'body' ? `Texto del ${block.toLowerCase()}` : `Texto del lado ${place === 'left' ? 'izquierdo' : 'derecho'} del ${block.toLowerCase()}`,
  notDrawn: 'Todavía no se ve en el correo: completa sus ajustes en el formulario.',
});

/** The width at which the editor has two columns (Tailwind's `xl`): from here on the picture can show. */
export const WIDE_QUERY = '(min-width: 1280px)';

/** True from `xl` on (false on the server, before the first paint, and where the browser cannot tell). */
export function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const follow = () => setWide(query.matches);
    follow();
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', follow);
      return () => query.removeEventListener('change', follow);
    }
    return undefined;
  }, []);
  return wide;
}

const BLOCK_TEST_ID = 'correos-editor-en-correo-bloque';
const HANDLE_TEST_ID = 'correos-editor-en-correo-arrastrar';
const TEXT_TEST_ID = 'correos-editor-en-correo-texto';

/**
 * The picture frame's own rules: the editor's (TipTap's few, which it puts only in the page's head), the text in the
 * email's measures (`lib/correos/template.tsx`, never numbers of its own), and the marks of a focused or selected block.
 */
function pictureRules(): string {
  const text = '.ProseMirror';
  return [
    `${text}{position:relative;outline:none;word-wrap:break-word;white-space:pre-wrap;white-space:break-spaces;font-variant-ligatures:none;font-feature-settings:"liga" 0}`,
    `${text} [contenteditable="false"]{white-space:normal}`,
    `img.ProseMirror-separator{display:inline!important;border:none!important;margin:0!important}`,
    `.ProseMirror-hideselection *::selection{background:transparent}`,
    `.ProseMirror-hideselection{caret-color:transparent}`,
    `${text}:focus-visible{outline:2px dashed currentColor;outline-offset:2px}`,
    `${text} p{margin:${RICH_MARGINS.paragraph};font-size:${RICH_TEXT_PX.fontSize};line-height:${RICH_TEXT_PX.lineHeight}}`,
    `${text} h2,${text} h3{margin:${RICH_MARGINS.heading};font-weight:700;color:var(--correos-titulo)}`,
    `${text} h2{font-size:${RICH_HEADING_PX[2].fontSize};line-height:${RICH_HEADING_PX[2].lineHeight}}`,
    `${text} h3{font-size:${RICH_HEADING_PX[3].fontSize};line-height:${RICH_HEADING_PX[3].lineHeight}}`,
    `${text} ul{margin:${RICH_MARGINS.list};padding:${RICH_MARGINS.listPadding}}`,
    `${text} li{margin:${RICH_MARGINS.item};font-size:${RICH_TEXT_PX.fontSize};line-height:${RICH_TEXT_PX.lineHeight}}`,
    `${text} li>p{margin:0}`,
    `${text} strong{font-weight:700}`,
    `${text} em{font-style:italic}`,
    `${text} a{color:var(--correos-enlace);text-decoration:underline}`,
    `${text} [data-correos-size="small"]{font-size:${RICH_SIZE_PX.small.fontSize}!important;line-height:${RICH_SIZE_PX.small.lineHeight}}`,
    `${text} [data-correos-size="large"]{font-size:${RICH_SIZE_PX.large.fontSize}!important;line-height:${RICH_SIZE_PX.large.lineHeight}}`,
    // A size has no effect in a heading (the email ignores it).
    `${text} h2 [data-correos-size],${text} h3 [data-correos-size]{font-size:inherit!important;line-height:inherit}`,
    // A block: a hand over it, a thin line when the pointer is on it, a dashed one when focused, a strong one when selected.
    // The page's styles do not reach the frame's document, so these marks (and the inline ones below) use literal
    // neutrals of the platform's kit (black, dark grey, medium grey, white): the hex values the stray-colours test accepts.
    `[data-testid="${BLOCK_TEST_ID}"]{cursor:pointer;outline-offset:2px}`,
    `[data-testid="${BLOCK_TEST_ID}"]:hover{outline:1px solid #6b7280}`,
    `[data-testid="${BLOCK_TEST_ID}"]:focus{outline:none}`,
    `[data-testid="${BLOCK_TEST_ID}"]:focus-visible{outline:2px dashed #1f1f1f}`,
    `[data-testid="${BLOCK_TEST_ID}"][data-selected="true"]{outline:2px solid #0a0a0a}`,
    // Release 9, part 9b: the drag handle, over the left margin beside the block (never in the flow), shown only on the
    // block under the pointer and on the selected one (hidden, it cannot be reached with Tab either).
    `[data-testid="${HANDLE_TEST_ID}"]{visibility:hidden}`,
    `[data-testid="${BLOCK_TEST_ID}"]:hover>[data-testid="${HANDLE_TEST_ID}"],[data-testid="${BLOCK_TEST_ID}"][data-selected="true"]>[data-testid="${HANDLE_TEST_ID}"]{visibility:visible}`,
    `[data-testid="${HANDLE_TEST_ID}"]:hover{background:#1f1f1f;color:#ffffff}`,
    `[data-testid="${HANDLE_TEST_ID}"]:focus{outline:none}`,
    `[data-testid="${HANDLE_TEST_ID}"]:focus-visible{outline:2px solid #0a0a0a;outline-offset:1px}`,
  ].join('\n');
}

const PICTURE_RULES = pictureRules();

/** The frame's empty document: the same kind of document as the real email (its document type), nothing else. */
const FRAME_DOCUMENT =
  '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
  '<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>' +
  '<body style="margin:0;padding:0"><div id="correos-en-correo-raiz"></div></body></html>';

/** The test ids of the shared toolbar: the form's, with «correos-texto» turned into «correos-editor-en-correo-texto». */
const pictureTester = (name: string) => name.replace(/^correos-texto/, 'correos-editor-en-correo-texto');

/** The picture's box: as tall as the window leaves room for, never less than 24 rem; it scrolls inside. */
const PICTURE_MAX_HEIGHT = 'max(24rem, calc(100vh - 14rem))';

/**
 * A frame of the page's own (no address, same origin) that React draws `children` into, as tall as what it holds.
 * `onDocument` gets the frame's document once it is ready (the editors are made in it).
 */
function PictureFrame({ title, children, doc, onDocument }: { title: string; children: React.ReactNode; doc: Document | null; onDocument: (doc: Document) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(0);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const onDocumentRef = useRef(onDocument);
  onDocumentRef.current = onDocument;

  const take = () => {
    const inner = frame.current?.contentDocument;
    if (!inner || !inner.body) return;
    let root = inner.getElementById('correos-en-correo-raiz');
    if (!root) {
      // Where the frame's document was not read from `srcDoc` (an environment without it), its body takes the root.
      root = inner.createElement('div');
      root.id = 'correos-en-correo-raiz';
      inner.body.style.margin = '0';
      inner.body.appendChild(root);
    }
    setMount((current) => (current === root ? current : root));
    onDocumentRef.current(inner);
  };

  // Ready when it loads; and at once where it already is (a frame read before React looked).
  const takeRef = useRef(take);
  takeRef.current = take;
  useEffect(() => {
    const inner = frame.current?.contentDocument;
    if (inner && inner.readyState === 'complete' && inner.getElementById('correos-en-correo-raiz')) takeRef.current();
  }, []);

  // The frame is as tall as its content.
  useEffect(() => {
    if (!mount || !doc) return undefined;
    const measure = () => setHeight(mount.offsetHeight);
    measure();
    const Observer = (doc.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
    if (typeof Observer !== 'function') return undefined;
    const observer = new Observer(measure);
    observer.observe(mount);
    return () => observer.disconnect();
  }, [mount, doc]);

  return (
    <>
      <iframe
        ref={frame}
        title={title}
        srcDoc={FRAME_DOCUMENT}
        onLoad={take}
        data-testid="correos-editor-en-correo-marco"
        style={{ display: 'block', width: `${EMAIL_WIDTH}px`, height: `${height}px`, border: '0' }}
      />
      {mount && doc ? createPortal(children, mount) : null}
    </>
  );
}

export interface EmailPictureProps {
  look: EmailLook;
  brand: EditorBrand;
  blocks: EditorBlock[];
  setBlocks: React.Dispatch<React.SetStateAction<EditorBlock[]>>;
  /** The selected block's key (null: none). */
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  /** The version these blocks belong to ('B' only for version B's own content). */
  version: 'A' | 'B';
  /** Release 9, part 9b: the blocks were dragged into a new order here. */
  onMoved?: () => void;
}

type ActiveText = { editor: Editor; background: string | null };

export function EmailPicture({ look, brand, blocks, setBlocks, selectedKey, onSelect, version, onMoved }: EmailPictureProps) {
  // The template draws from a whole brand; the sender and reply address are never drawn.
  const drawBrand = useMemo(() => ({ ...look, sender: { name: '', address: '' } }) as Brand, [look]);
  const [active, setActive] = useState<ActiveText | null>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [box, scale] = useFitScale(EMAIL_WIDTH);
  const frameBox = useRef<HTMLDivElement>(null);
  const [frameHeight, setFrameHeight] = useState(0);

  // The scaled frame's room follows the frame's height.
  useEffect(() => {
    const element = frameBox.current;
    if (!element) return undefined;
    const measure = () => setFrameHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A click anywhere else on the page (but the selected block's own card in the form) clears the selection. A
  // click inside the frame never reaches the page's document.
  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  // While a block is being dragged, Escape belongs to the drag (it puts the block back), not to the selection.
  const dragging = useRef(false);
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const key = selectedRef.current;
      if (key === null) return;
      const target = event.target as Element | null;
      if (!target || root.current?.contains(target)) return;
      const card = typeof target.closest === 'function' ? target.closest('[data-block-key]') : null;
      if (card && card.getAttribute('data-block-key') === key) return;
      onSelectRef.current(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const setBody = (key: string, place: BodyPlace, body: TextBody) => setBlocks((current) => changeByKey(current, key, (block) => withBodyAt(block, place, body)));

  const rows = sheetRows(blocks as Block[]);
  const count = blocks.length;
  const placeOf = new Map<Block, number>(blocks.map((block, index) => [block as Block, index]));
  const small = footerTextStyle(drawBrand);
  const words = listLinkWords(drawBrand.language);

  // React's events come up through the frame (it is drawn from here), so these see the picture's keys and presses.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || dragging.current) return;
    const target = event.target as HTMLElement;
    // The toolbar's own Escape closes its link field. (The editor marks every Escape as handled: it is not asked.)
    if (typeof target.closest !== 'function' || target.closest('[data-picture-toolbar]')) return;
    const wrapper = typeof target.closest === 'function' ? target.closest<HTMLElement>(`[data-testid="${BLOCK_TEST_ID}"]`) : null;
    if (!wrapper && selectedRef.current === null) return;
    event.preventDefault();
    onSelect(null);
    // Leaving a text: the focus goes back to its block.
    if (wrapper && wrapper !== target) wrapper.focus();
  };

  // A press on the picture outside every block (the logo, the footer, the margins) clears the selection too.
  const onMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (typeof target.closest !== 'function') return;
    if (target.closest(`[data-testid="${BLOCK_TEST_ID}"]`) || target.closest('[data-picture-toolbar]')) return;
    if (selectedRef.current !== null) onSelect(null);
  };

  const block = (item: EditorBlock, header: boolean) => (
    <PictureBlock
      key={item.key}
      block={item}
      index={placeOf.get(item as Block) ?? 0}
      count={count}
      header={header}
      brand={brand}
      drawBrand={drawBrand}
      doc={doc}
      selected={selectedKey === item.key}
      onSelect={onSelect}
      onBody={setBody}
      onActive={(editor, background) => setActive({ editor, background })}
      onBackground={(editor, background) => setActive((current) => (current && current.editor === editor && current.background !== background ? { editor, background } : current))}
      handleLabel={DRAG_WORDS.handle((placeOf.get(item as Block) ?? 0) + 1, count, BLOCK_KIND_WORDS[item.kind] ?? item.kind)}
    />
  );

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-2" data-testid="correos-editor-en-correo" data-version={version} onKeyDown={onKeyDown} onMouseDown={onMouseDown}>
      <p className="text-sm text-gray-600">{PICTURE_WORDS.help}</p>
      <div data-picture-toolbar="">
        <SharedToolbar active={active} brand={brand} />
      </div>
      {/* The picture scrolls in its own box, as the real email does in its frame, so the toolbar stays in view. */}
      <div ref={box} className="w-full min-w-0 overflow-y-auto overflow-x-hidden border border-gray-200" style={{ maxHeight: PICTURE_MAX_HEIGHT }} data-testid="correos-editor-en-correo-caja">
        <div className="overflow-hidden" style={scale < 1 ? { height: `${Math.ceil(frameHeight * scale)}px` } : undefined}>
          <div ref={frameBox} style={{ width: `${EMAIL_WIDTH}px`, transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'top left' }}>
            <PictureFrame title={PICTURE_WORDS.picture} doc={doc} onDocument={(next) => setDoc((current) => (current === next ? current : next))}>
              <style>{PICTURE_RULES}</style>
              <BlockSortList
                blocks={blocks}
                setBlocks={setBlocks}
                place="picture"
                onStart={(key) => {
                  dragging.current = true;
                  // The block picked up is the selected one: its handle stays in view and its card is marked.
                  if (selectedRef.current !== key) onSelect(key);
                }}
                onEnd={(_key, moved) => {
                  dragging.current = false;
                  if (moved) onMoved?.();
                }}
              >
              <div
                role="region"
                aria-label={PICTURE_WORDS.picture}
                data-testid="correos-editor-en-correo-hoja"
                style={{
                  margin: '0',
                  padding: PAGE_PADDING,
                  backgroundColor: drawBrand.pageBackgroundColor,
                  fontFamily: drawBrand.fontStack,
                  color: drawBrand.textColor,
                }}
                // Nothing in the picture is followed: a button's, a picture's or a text's address opens nowhere.
                onClickCapture={(event) => {
                  const target = event.target as HTMLElement;
                  if (typeof target.closest === 'function' && target.closest('a')) event.preventDefault();
                }}
              >
                <div style={{ width: '100%', maxWidth: `${EMAIL_WIDTH}px`, margin: '0 auto', backgroundColor: drawBrand.sheetBackgroundColor }}>
                  <div data-part="logo" style={logoCellStyle(drawBrand)}>
                    <LogoImage brand={drawBrand} />
                  </div>
                  {rows.map((row, rowIndex) =>
                    row.header ? (
                      <div key={`h-${rowIndex}`} data-part="header-picture" style={{ padding: '0', backgroundColor: drawBrand.sheetBackgroundColor }}>
                        {block(row.header as EditorBlock, true)}
                      </div>
                    ) : (
                      <div
                        key={`b-${rowIndex}`}
                        data-part="blocks"
                        style={{
                          padding: blocksCellPadding(rowIndex, rows.length),
                          backgroundColor: drawBrand.sheetBackgroundColor,
                          fontFamily: drawBrand.fontStack,
                          color: drawBrand.textColor,
                        }}
                      >
                        {row.blocks.map((item) => block(item as EditorBlock, false))}
                      </div>
                    )
                  )}
                  <div data-part="footer" style={footerCellStyle(drawBrand)} data-testid="correos-editor-en-correo-pie">
                    {drawBrand.footerLines.map((line, index) => (
                      <Text key={index} style={small}>
                        {line}
                      </Text>
                    ))}
                    {/* The list links as the preview draws them; here they go nowhere. */}
                    <Text style={{ ...small, margin: LIST_LINKS_MARGIN }}>
                      <span style={{ color: drawBrand.footerLinkColor, textDecoration: 'underline' }}>{words.unsubscribe}</span>
                      {' · '}
                      <span style={{ color: drawBrand.footerLinkColor, textDecoration: 'underline' }}>{words.preferences}</span>
                    </Text>
                  </div>
                </div>
              </div>
              </BlockSortList>
            </PictureFrame>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The form's toolbar, acting on the text of the picture that last had the caret; every button off until one did. */
function SharedToolbar({ active, brand }: { active: ActiveText | null; brand: EditorBrand }) {
  const editor = active && !active.editor.isDestroyed ? active.editor : null;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return undefined;
    editor.on('transaction', redraw);
    editor.on('focus', redraw);
    return () => {
      editor.off('transaction', redraw);
      editor.off('focus', redraw);
    };
  }, [editor]);
  return <RichToolbar editor={editor} brand={brand} allowed={textKeysFor(brand, editor ? active?.background : null)} t={pictureTester} nameSuffix={PICTURE_WORDS.toolbarSuffix} />;
}

/** The handle's width: the margin beside the blocks (`GUTTER`, 24 px) holds it. */
const HANDLE_WIDTH = 22;

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function PictureBlock({
  block,
  index,
  count,
  header,
  brand,
  drawBrand,
  doc,
  selected,
  onSelect,
  onBody,
  onActive,
  onBackground,
  handleLabel,
}: {
  block: EditorBlock;
  index: number;
  count: number;
  header: boolean;
  brand: EditorBrand;
  drawBrand: Brand;
  doc: Document | null;
  selected: boolean;
  onSelect: (key: string | null) => void;
  onBody: (key: string, place: BodyPlace, body: TextBody) => void;
  onActive: (editor: Editor, background: string | null) => void;
  onBackground: (editor: Editor, background: string | null) => void;
  handleLabel: string;
}) {
  const drag = useBlockSortable(block.key);
  const kindWord = BLOCK_KIND_WORDS[block.kind] ?? block.kind;
  const view = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(true);
  // A block the email does not draw yet leaves its view empty: a placeholder shows instead.
  useIsoLayoutEffect(() => {
    setDrawn((view.current?.childElementCount ?? 0) > 0);
  });
  const background = 'background' in block && typeof block.background === 'string' ? block.background : null;

  const slot: BodySlot = ({ body, colors, font, place }) =>
    typeof body === 'string' ? undefined : (
      <PictureText
        key={place}
        value={body}
        colors={colors}
        font={font}
        background={background}
        brand={brand}
        doc={doc}
        label={PICTURE_WORDS.text(kindWord, place)}
        onChange={(next) => onBody(block.key, place, next)}
        onActive={onActive}
        onBackground={onBackground}
      />
    );

  return (
    <div
      ref={drag.setNodeRef}
      // Positioned (with no offset: nothing moves) so that the handle can sit over the margin beside it.
      style={{ ...drag.style, position: 'relative', zIndex: drag.isDragging ? 10 : undefined }}
      role="group"
      tabIndex={0}
      aria-label={`${PICTURE_WORDS.block(index + 1, count, kindWord)}${selected ? PICTURE_WORDS.selected : ''}`}
      data-testid={BLOCK_TEST_ID}
      data-kind={block.kind}
      data-key={block.key}
      data-selected={selected ? 'true' : 'false'}
      data-drawn={drawn ? 'yes' : 'no'}
      onClick={() => onSelect(block.key)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onSelect(block.key);
      }}
    >
      <div ref={view}>
        {header ? (
          <HeaderPictureView url={(block as { url: string }).url} description={(block as { description: string }).description} />
        ) : (
          <BlockView block={block} brand={drawBrand} slot={slot} />
        )}
      </div>
      {drawn ? null : (
        <p
          style={{ margin: '0 0 8px 0', padding: '8px 12px', border: '1px dashed #6b7280', color: '#1f1f1f', fontSize: '14px', lineHeight: '20px', fontFamily: drawBrand.fontStack }}
          data-testid="correos-editor-en-correo-vacio"
        >
          {kindWord}: {PICTURE_WORDS.notDrawn}
        </p>
      )}
      {/* Not on a header picture (it is drawn from edge to edge, at the top): it moves from the form's list. Last in the block, so the block's drawing stays its first child. */}
      {header ? null : (
        <DragHandle
          drag={drag}
          blockKey={block.key}
          label={handleLabel}
          testId={HANDLE_TEST_ID}
          style={{
            position: 'absolute',
            top: '0',
            left: `-${HANDLE_WIDTH}px`,
            width: `${HANDLE_WIDTH}px`,
            height: '28px',
            margin: '0',
            padding: '0',
            border: '0',
            borderRadius: '4px',
            background: '#ffffff',
            color: '#6b7280',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        />
      )}
    </div>
  );
}

/** One rich body of the picture: the form's editor (same extensions, shaping and converters), drawn in the email's measures. */
function PictureText({
  value,
  colors,
  font,
  background,
  brand,
  doc,
  label,
  onChange,
  onActive,
  onBackground,
}: {
  value: TextBody;
  colors: RichColors;
  font: string;
  background: string | null;
  brand: EditorBrand;
  doc: Document | null;
  label: string;
  onChange: (body: TextBody) => void;
  onActive: (editor: Editor, background: string | null) => void;
  /** Release 9, fix 2: the block's background changed; the toolbar, if it acts on this text, follows at once. */
  onBackground: (editor: Editor, background: string | null) => void;
}) {
  const attributes: Record<string, string> = {
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': label,
    'data-testid': TEXT_TEST_ID,
    style: [
      `font-family: ${font}`,
      `font-size: ${RICH_TEXT_PX.fontSize}`,
      `line-height: ${RICH_TEXT_PX.lineHeight}`,
      `color: ${colors.text}`,
      `--correos-titulo: ${colors.heading}`,
      `--correos-enlace: ${colors.link}`,
    ].join('; '),
  };
  const editor = useRichBody({ value, onChange, brand, background, attributes, ownerDocument: doc });
  const box = useRef<HTMLDivElement>(null);
  useTabLeavesList(box, editor);
  const onActiveRef = useRef(onActive);
  onActiveRef.current = onActive;
  useEffect(() => {
    if (!editor) return undefined;
    const mark = () => onActiveRef.current(editor, background);
    editor.on('focus', mark);
    return () => {
      editor.off('focus', mark);
    };
  }, [editor, background]);
  // The block's background changed (in the form): if the toolbar acts on this text, its colours follow before the
  // next paint, not at the next focus, so it never offers a colour that does not read on the new background.
  const onBackgroundRef = useRef(onBackground);
  onBackgroundRef.current = onBackground;
  useIsoLayoutEffect(() => {
    if (editor && !editor.isDestroyed) onBackgroundRef.current(editor, background);
  }, [editor, background]);
  return (
    <div ref={box}>
      <EditorContent editor={editor} />
    </div>
  );
}
