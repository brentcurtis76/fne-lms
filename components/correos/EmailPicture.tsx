/**
 * Release 9, part 9a (scenarios I1 to I13): the editable picture of the email, on the right of the campaign editor
 * at computer width. It is the email drawn in the page with React from the same values and the same block views
 * the server uses (`lib/correos/template.tsx`: the brand's look, the measures, `BlockView`, the logo and the footer),
 * so it has the same frame, logo, colours, measures and blocks as the real email. The one difference: every rich
 * body is an editing surface (`useRichBody`, the very editor of the form, with its extensions, list shaping,
 * converters and so its allow-list) in place of the drawn text.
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
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { EditorContent, type Editor } from "@tiptap/react";
import { Text } from "@react-email/components";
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
} from "../../lib/correos/template";
import type { Block, Brand, TextBody } from "../../lib/correos/types";
import {
  BLOCK_KIND_WORDS,
  changeByKey,
  withBodyAt,
  type EditorBlock,
} from "./campaign-screens";
import { textKeysFor, type EditorBrand, type EmailLook } from "./editor-brand";
import { useFitScale } from "./LiveEmail";
import { RichToolbar, useRichBody, useTabLeavesList } from "./RichTextEditor";

export const PICTURE_WORDS = Object.freeze({
  modes: "Qué se muestra",
  edit: "Editar en el correo",
  real: "Correo real",
  picture: "El correo, para escribir en él",
  help: "Haz clic en un texto para escribir en él. Haz clic en un bloque para verlo marcado en el formulario, con sus ajustes.",
  block: (place: number, count: number, kind: string) =>
    `Bloque ${place} de ${count}: ${kind.toLowerCase()}`,
  selected: ", seleccionado",
  selectedCard: "Seleccionado en el correo",
  toolbarSuffix: " en el correo",
  text: (block: string, place: BodyPlace) =>
    place === "body"
      ? `Texto del ${block.toLowerCase()}`
      : `Texto del lado ${place === "left" ? "izquierdo" : "derecho"} del ${block.toLowerCase()}`,
  notDrawn:
    "Todavía no se ve en el correo: completa sus ajustes en el formulario.",
});

/** The class of the picture's root: the few rules the page's own styles would otherwise change (lists, tables) and the editing surfaces. */
export const PICTURE_CLASS = "correos-en-correo";

/** The width at which the editor has two columns (Tailwind's `xl`): from here on the picture can show. */
export const WIDE_QUERY = "(min-width: 1280px)";

/** True from `xl` on (false on the server, before the first paint, and where the browser cannot tell). */
export function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const follow = () => setWide(query.matches);
    follow();
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", follow);
      return () => query.removeEventListener("change", follow);
    }
    return undefined;
  }, []);
  return wide;
}

/** The picture's own rules, built from the email's measures (`lib/correos/template.tsx`), never from numbers of its own. */
function pictureRules(): string {
  const root = `.${PICTURE_CLASS}`;
  const text = `${root} .ProseMirror`;
  return [
    // The page's base styles take the bullets off lists and collapse table borders; an email keeps both.
    `${root} *{box-sizing:content-box}`,
    `${root} table{border-collapse:separate}`,
    `${root} ul{list-style:disc}`,
    `${text}{outline:none;white-space:pre-wrap}`,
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
  ].join("\n");
}

const PICTURE_RULES = pictureRules();

/** The test ids of the shared toolbar: the form's, with «correos-texto» turned into «correos-editor-en-correo-texto». */
const pictureTester = (name: string) =>
  name.replace(/^correos-texto/, "correos-editor-en-correo-texto");

const BLOCK_TEST_ID = "correos-editor-en-correo-bloque";

/** The picture's box: as tall as the window leaves room for, never less than 24 rem; it scrolls inside. */
const PICTURE_MAX_HEIGHT = "max(24rem, calc(100vh - 14rem))";

export interface EmailPictureProps {
  look: EmailLook;
  brand: EditorBrand;
  blocks: EditorBlock[];
  setBlocks: React.Dispatch<React.SetStateAction<EditorBlock[]>>;
  /** The selected block's key (null: none). */
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  /** The version these blocks belong to ('B' only for version B's own content). */
  version: "A" | "B";
}

type ActiveText = { editor: Editor; background: string | null };

export function EmailPicture({
  look,
  brand,
  blocks,
  setBlocks,
  selectedKey,
  onSelect,
  version,
}: EmailPictureProps) {
  // The template draws from a whole brand; the sender and reply address are never drawn.
  const drawBrand = useMemo(
    () => ({ ...look, sender: { name: "", address: "" } }) as Brand,
    [look],
  );
  const [active, setActive] = useState<ActiveText | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [box, scale] = useFitScale(EMAIL_WIDTH);
  const sheet = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  // The scaled picture's height follows its content.
  useEffect(() => {
    const element = sheet.current;
    if (!element) return undefined;
    const measure = () => setHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A click anywhere else on the page (but the selected block's own card in the form) clears the selection.
  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const key = selectedRef.current;
      if (key === null) return;
      const target = event.target as Element | null;
      if (!target || root.current?.contains(target)) return;
      const card =
        typeof target.closest === "function"
          ? target.closest("[data-block-key]")
          : null;
      if (card && card.getAttribute("data-block-key") === key) return;
      onSelectRef.current(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const setBody = (key: string, place: BodyPlace, body: TextBody) =>
    setBlocks((current) =>
      changeByKey(current, key, (block) => withBodyAt(block, place, body)),
    );

  const rows = sheetRows(blocks as Block[]);
  const count = blocks.length;
  const placeOf = new Map<Block, number>(
    blocks.map((block, index) => [block as Block, index]),
  );
  const small = footerTextStyle(drawBrand);
  const words = listLinkWords(drawBrand.language);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    const wrapper = target.closest<HTMLElement>(
      `[data-testid="${BLOCK_TEST_ID}"]`,
    );
    if (!wrapper && selectedRef.current === null) return;
    event.preventDefault();
    onSelect(null);
    // Leaving a text: the focus goes back to its block.
    if (wrapper && wrapper !== target) wrapper.focus();
  };

  // A press on the picture outside every block (the logo, the footer, the margins) clears the selection too.
  const onMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(`[data-testid="${BLOCK_TEST_ID}"]`) ||
      target.closest("[data-picture-toolbar]")
    )
      return;
    if (selectedRef.current !== null) onSelect(null);
  };

  const block = (item: EditorBlock, header: boolean) => {
    const index = placeOf.get(item as Block) ?? 0;
    return (
      <PictureBlock
        key={item.key}
        block={item}
        index={index}
        count={count}
        header={header}
        brand={brand}
        drawBrand={drawBrand}
        selected={selectedKey === item.key}
        onSelect={onSelect}
        onBody={setBody}
        onActive={(editor, background) => setActive({ editor, background })}
      />
    );
  };

  return (
    <div
      ref={root}
      className="flex min-w-0 flex-col gap-2"
      data-testid="correos-editor-en-correo"
      data-version={version}
      onKeyDown={onKeyDown}
      onMouseDown={onMouseDown}
    >
      <style>{PICTURE_RULES}</style>
      <p className="text-sm text-gray-600">{PICTURE_WORDS.help}</p>
      <div data-picture-toolbar="">
        <SharedToolbar active={active} brand={brand} />
      </div>
      {/* The picture scrolls in its own box, as the real email does in its frame, so the toolbar stays in view. */}
      <div
        ref={box}
        className="w-full min-w-0 overflow-y-auto overflow-x-hidden border border-gray-200"
        style={{ maxHeight: PICTURE_MAX_HEIGHT }}
        data-testid="correos-editor-en-correo-caja"
      >
        <div
          className="overflow-hidden"
          style={
            height !== null && scale < 1
              ? { height: `${Math.ceil(height * scale)}px` }
              : undefined
          }
        >
          <div
            ref={sheet}
            className={PICTURE_CLASS}
            role="region"
            aria-label={PICTURE_WORDS.picture}
            data-testid="correos-editor-en-correo-hoja"
            // Nothing in the picture is followed: a button's, a picture's or a text's address opens nowhere.
            onClickCapture={(event) => {
              if ((event.target as HTMLElement).closest("a"))
                event.preventDefault();
            }}
            style={{
              width: `${EMAIL_WIDTH}px`,
              padding: PAGE_PADDING,
              backgroundColor: drawBrand.pageBackgroundColor,
              fontFamily: drawBrand.fontStack,
              color: drawBrand.textColor,
              fontSize: "16px",
              lineHeight: "normal",
              textAlign: "left",
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: "top left",
            }}
          >
            <div
              style={{
                width: "100%",
                maxWidth: `${EMAIL_WIDTH}px`,
                margin: "0 auto",
                backgroundColor: drawBrand.sheetBackgroundColor,
              }}
            >
              <div data-part="logo" style={logoCellStyle(drawBrand)}>
                <LogoImage brand={drawBrand} />
              </div>
              {rows.map((row, rowIndex) =>
                row.header ? (
                  <div
                    key={`h-${rowIndex}`}
                    data-part="header-picture"
                    style={{
                      padding: "0",
                      backgroundColor: drawBrand.sheetBackgroundColor,
                    }}
                  >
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
                    {row.blocks.map((item) =>
                      block(item as EditorBlock, false),
                    )}
                  </div>
                ),
              )}
              <div
                data-part="footer"
                style={footerCellStyle(drawBrand)}
                data-testid="correos-editor-en-correo-pie"
              >
                {drawBrand.footerLines.map((line, index) => (
                  <Text key={index} style={small}>
                    {line}
                  </Text>
                ))}
                {/* The list links as the preview draws them; here they go nowhere. */}
                <Text style={{ ...small, margin: LIST_LINKS_MARGIN }}>
                  <span
                    style={{
                      color: drawBrand.footerLinkColor,
                      textDecoration: "underline",
                    }}
                  >
                    {words.unsubscribe}
                  </span>
                  {" · "}
                  <span
                    style={{
                      color: drawBrand.footerLinkColor,
                      textDecoration: "underline",
                    }}
                  >
                    {words.preferences}
                  </span>
                </Text>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The form's toolbar, acting on the text of the picture that last had the caret; every button off until one did. */
function SharedToolbar({
  active,
  brand,
}: {
  active: ActiveText | null;
  brand: EditorBrand;
}) {
  const editor = active && !active.editor.isDestroyed ? active.editor : null;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return undefined;
    editor.on("transaction", redraw);
    editor.on("focus", redraw);
    return () => {
      editor.off("transaction", redraw);
      editor.off("focus", redraw);
    };
  }, [editor]);
  return (
    <RichToolbar
      editor={editor}
      brand={brand}
      allowed={textKeysFor(brand, editor ? active?.background : null)}
      t={pictureTester}
      nameSuffix={PICTURE_WORDS.toolbarSuffix}
    />
  );
}

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function PictureBlock({
  block,
  index,
  count,
  header,
  brand,
  drawBrand,
  selected,
  onSelect,
  onBody,
  onActive,
}: {
  block: EditorBlock;
  index: number;
  count: number;
  header: boolean;
  brand: EditorBrand;
  drawBrand: Brand;
  selected: boolean;
  onSelect: (key: string | null) => void;
  onBody: (key: string, place: BodyPlace, body: TextBody) => void;
  onActive: (editor: Editor, background: string | null) => void;
}) {
  const kindWord = BLOCK_KIND_WORDS[block.kind] ?? block.kind;
  const view = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(true);
  // A block the email does not draw yet leaves its view empty: a placeholder shows instead.
  useIsoLayoutEffect(() => {
    setDrawn((view.current?.childElementCount ?? 0) > 0);
  });
  const background =
    "background" in block && typeof block.background === "string"
      ? block.background
      : null;

  const slot: BodySlot = ({ body, colors, font, place }) =>
    typeof body === "string" ? undefined : (
      <PictureText
        key={place}
        value={body}
        colors={colors}
        font={font}
        background={background}
        brand={brand}
        label={PICTURE_WORDS.text(kindWord, place)}
        onChange={(next) => onBody(block.key, place, next)}
        onActive={onActive}
      />
    );

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={`${PICTURE_WORDS.block(index + 1, count, kindWord)}${selected ? PICTURE_WORDS.selected : ""}`}
      data-testid={BLOCK_TEST_ID}
      data-kind={block.kind}
      data-key={block.key}
      data-selected={selected ? "true" : "false"}
      data-drawn={drawn ? "yes" : "no"}
      className={[
        "relative cursor-pointer focus:outline-none focus-visible:outline-dashed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500",
        selected
          ? "outline outline-2 outline-offset-2 outline-blue-600"
          : "hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-blue-300",
      ].join(" ")}
      onClick={() => onSelect(block.key)}
      onKeyDown={(event) => {
        if (
          event.target !== event.currentTarget ||
          (event.key !== "Enter" && event.key !== " ")
        )
          return;
        event.preventDefault();
        onSelect(block.key);
      }}
    >
      <div ref={view}>
        {header ? (
          <HeaderPictureView
            url={(block as { url: string }).url}
            description={(block as { description: string }).description}
          />
        ) : (
          <BlockView block={block} brand={drawBrand} slot={slot} />
        )}
      </div>
      {drawn ? null : (
        <p
          className="m-0 border border-dashed border-gray-400 px-3 py-2 text-sm text-gray-600"
          data-testid="correos-editor-en-correo-vacio"
        >
          {kindWord}: {PICTURE_WORDS.notDrawn}
        </p>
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
  label,
  onChange,
  onActive,
}: {
  value: TextBody;
  colors: RichColors;
  font: string;
  background: string | null;
  brand: EditorBrand;
  label: string;
  onChange: (body: TextBody) => void;
  onActive: (editor: Editor, background: string | null) => void;
}) {
  const attributes: Record<string, string> = {
    role: "textbox",
    "aria-multiline": "true",
    "aria-label": label,
    "data-testid": "correos-editor-en-correo-texto",
    style: [
      `font-family: ${font}`,
      `font-size: ${RICH_TEXT_PX.fontSize}`,
      `line-height: ${RICH_TEXT_PX.lineHeight}`,
      `color: ${colors.text}`,
      `--correos-titulo: ${colors.heading}`,
      `--correos-enlace: ${colors.link}`,
    ].join("; "),
  };
  const editor = useRichBody({
    value,
    onChange,
    brand,
    background,
    attributes,
  });
  const box = useRef<HTMLDivElement>(null);
  useTabLeavesList(box, editor);
  const onActiveRef = useRef(onActive);
  onActiveRef.current = onActive;
  useEffect(() => {
    if (!editor) return undefined;
    const mark = () => onActiveRef.current(editor, background);
    editor.on("focus", mark);
    return () => {
      editor.off("focus", mark);
    };
  }, [editor, background]);
  return (
    <div ref={box}>
      <EditorContent editor={editor} />
    </div>
  );
}
