/**
 * The one base template: a brand and an email's content in, the HTML and a plain-text version out.
 *
 * Email clients are not browsers, so the look follows their rules: the frame is tables, every style is inline
 * on its element (the one `<style>` rule only declares the colour scheme), every background colour on a table
 * or cell is given twice (style and `bgcolor` attribute, for Outlook), sizes are in pixels (never `rem`), there
 * is no stylesheet link, no script, no web font, no flex and no grid, the preview line is hidden in the body,
 * the width is 600 px and shrinks on a phone, pictures carry `alt`, a fixed maximum width and `height:auto`, and
 * the button is a coloured table cell (which Outlook on Windows draws, square) holding React Email's padded
 * link (which carries Outlook's own padding hints).
 *
 * The frame: a header band with the logo, the blocks on the sheet, the footer band with the legal lines and
 * the list links. `color-scheme: light` is declared so that mail programs in dark mode do not invert it.
 *
 * Everything a reader sees that belongs to a client comes from the brand: logo, header band, accent colour and
 * the text colour on it, text, heading and link colours, page and sheet backgrounds, the rule, the footer's
 * colours, font stack, legal footer, language. The template holds no colour of its own.
 */
import * as React from 'react';
import { Button, Head, Heading, Html, Img, Link, Preview, Section, Text } from '@react-email/components';
import { render } from '@react-email/render';
import { parseBody, safeUrl, type Inline } from './markup';
import { COLUMN_SIDES, MIN_BUTTON_CONTRAST, SPACER_PIXELS } from './blocks';
import { contrastRatio, isReadable, MIN_CONTRAST, paletteColor, readableOn, dividerColor } from './contrast';
import { isRichBody, richPieces, textBodyToText } from './rich';
import { validateContent } from './validate';
import type {
  Block,
  Brand,
  ColumnsBlock,
  ColumnSide,
  EmailContent,
  HeaderPictureBlock,
  ListLinks,
  RenderedEmail,
  RichAlign,
  RichBody,
  RichInline,
  RichSize,
  RichText,
  SpacerHeight,
  TextBody,
} from './types';

export const EMAIL_WIDTH = 600;
/** The sheet's side margin (also the logo band's and the footer's). */
export const GUTTER = 24;
export const CONTENT_WIDTH = EMAIL_WIDTH - GUTTER * 2;

/** The kit's only own words: the labels of the release-2 list links, by language. */
const LIST_LINK_WORDS: Record<string, { unsubscribe: string; preferences: string }> = {
  es: { unsubscribe: 'Darse de baja', preferences: 'Preferencias de correo' },
  en: { unsubscribe: 'Unsubscribe', preferences: 'Email preferences' },
};

const COLOR = /^#[0-9a-fA-F]{6}$/;
const PALETTE_KEY = /^[a-z0-9-]+$/;
export const MIN_PALETTE = 2;
export const MAX_PALETTE = 8;
const MAX_PALETTE_LABEL = 40;

/** The frame's colour fields and the plain message for a value that is not `#rrggbb`. */
const COLOR_FIELDS: Array<[keyof Brand, string]> = [
  ['accentColor', 'El color de acento de la marca debe ser #rrggbb.'],
  ['onAccentColor', 'El color del texto sobre el acento debe ser #rrggbb.'],
  ['headerBackgroundColor', 'El color de la franja del logo debe ser #rrggbb.'],
  ['textColor', 'El color del texto de la marca debe ser #rrggbb.'],
  ['headingColor', 'El color de los títulos de la marca debe ser #rrggbb.'],
  ['linkColor', 'El color de los enlaces de la marca debe ser #rrggbb.'],
  ['mutedTextColor', 'El color del texto secundario de la marca debe ser #rrggbb.'],
  ['pageBackgroundColor', 'El color de fondo de la página debe ser #rrggbb.'],
  ['sheetBackgroundColor', 'El color de fondo de la hoja debe ser #rrggbb.'],
  ['ruleColor', 'El color de la línea divisoria debe ser #rrggbb.'],
  ['footerBackgroundColor', 'El color de fondo del pie debe ser #rrggbb.'],
  ['footerTextColor', 'El color del texto del pie debe ser #rrggbb.'],
  ['footerLinkColor', 'El color de los enlaces del pie debe ser #rrggbb.'],
];

/** The frame's pairs that must read (the logo band aside): [text field, background field, message]. */
const FRAME_PAIRS: Array<[keyof Brand, keyof Brand, string]> = [
  ['textColor', 'sheetBackgroundColor', 'El texto no se lee sobre el fondo de la hoja'],
  ['headingColor', 'sheetBackgroundColor', 'Los títulos no se leen sobre el fondo de la hoja'],
  ['linkColor', 'sheetBackgroundColor', 'Los enlaces no se leen sobre el fondo de la hoja'],
  ['onAccentColor', 'accentColor', 'El texto de los botones no se lee sobre el color de acento'],
  ['footerTextColor', 'footerBackgroundColor', 'El texto del pie no se lee sobre su fondo'],
  ['footerLinkColor', 'footerBackgroundColor', 'Los enlaces del pie no se leen sobre su fondo'],
];

const contrastNote = ` (contraste menor que ${String(MIN_CONTRAST).replace('.', ',')} a 1).`;

function isColor(value: unknown): value is string {
  return typeof value === 'string' && COLOR.test(value);
}

/** Plain messages for the palette's shape; empty when every entry is well formed and the keys are unique. */
function validatePalette(palette: unknown): string[] {
  if (!Array.isArray(palette) || palette.length < MIN_PALETTE || palette.length > MAX_PALETTE) {
    return [`La paleta de la marca debe tener entre ${MIN_PALETTE} y ${MAX_PALETTE} colores.`];
  }
  const errors: string[] = [];
  const seen = new Set<string>();
  palette.forEach((raw, index) => {
    const entry = raw as { key?: unknown; label?: unknown; value?: unknown } | null;
    const place = index + 1;
    const key = entry && typeof entry.key === 'string' ? entry.key : '';
    if (!PALETTE_KEY.test(key)) {
      errors.push(`El color ${place} de la paleta necesita una clave de letras minúsculas, números o guiones.`);
    } else if (seen.has(key)) {
      errors.push(`La clave «${key}» se repite en la paleta.`);
    }
    seen.add(key);
    const label = entry && typeof entry.label === 'string' ? entry.label.trim() : '';
    if (!label || label.length > MAX_PALETTE_LABEL) {
      errors.push(`El color ${place} de la paleta necesita un nombre de hasta ${MAX_PALETTE_LABEL} caracteres.`);
    }
    if (!isColor(entry?.value)) errors.push(`El color ${place} de la paleta debe ser #rrggbb.`);
  });
  return errors;
}

/**
 * The readable pairs, checked only between colours that are themselves valid (a malformed colour already
 * has its own message): the frame's pairs, every palette background carrying a readable text and link colour
 * of the palette, and every palette colour readable as text on at least one background (palette or sheet).
 */
function validateReadability(brand: Brand, paletteValid: boolean): string[] {
  const errors: string[] = [];
  for (const [text, background, message] of FRAME_PAIRS) {
    const a = brand[text];
    const b = brand[background];
    if (isColor(a) && isColor(b) && !isReadable(a, b)) errors.push(`${message}${contrastNote}`);
  }
  if (!paletteValid) return errors;
  for (const entry of brand.palette) {
    const there = readableOn(brand, entry.key);
    if (!there || there.textKeys.length === 0) {
      errors.push(`Sobre el color «${entry.label}» de la paleta no se lee ningún color de texto de la paleta.`);
    } else if (!isReadable(there.link, there.background)) {
      errors.push(`Sobre el color «${entry.label}» de la paleta no se lee ningún color de enlace.`);
    }
  }
  const backgrounds = brand.palette.map((entry) => entry.value);
  if (isColor(brand.sheetBackgroundColor)) backgrounds.push(brand.sheetBackgroundColor);
  for (const entry of brand.palette) {
    if (!backgrounds.some((background) => contrastRatio(entry.value, background) >= MIN_CONTRAST)) {
      errors.push(`El color «${entry.label}» de la paleta no se lee sobre ningún fondo de la marca.`);
    }
  }
  return errors;
}

/** Plain messages for a brand that cannot be drawn; empty when it is fine. */
export function validateBrand(brand: Brand): string[] {
  const errors: string[] = [];
  if (!brand || typeof brand !== 'object') return ['No hay marca.'];
  if (!brand.name?.trim()) errors.push('La marca no tiene nombre.');
  if (!safeUrl(brand.logo?.url)) errors.push('El logo de la marca necesita una dirección https:// o http:// completa.');
  if (!brand.logo?.description?.trim()) errors.push('El logo de la marca necesita una descripción.');
  if (!(brand.logo?.width > 0) || !(brand.logo?.height > 0)) errors.push('El logo de la marca necesita ancho y alto.');
  for (const [field, message] of COLOR_FIELDS) {
    if (!isColor(brand[field])) errors.push(message);
  }
  const paletteErrors = validatePalette(brand.palette);
  errors.push(...paletteErrors);
  if (!brand.fontStack?.trim()) errors.push('La marca no tiene tipografía.');
  if (!Array.isArray(brand.footerLines) || brand.footerLines.length === 0) errors.push('La marca no tiene pie legal.');
  if (!brand.language?.trim()) errors.push('La marca no tiene idioma.');
  errors.push(...validateReadability(brand, paletteErrors.length === 0));
  return errors;
}

export function listLinkWords(language: string) {
  const base = language.toLowerCase().split('-')[0];
  return LIST_LINK_WORDS[base] ?? LIST_LINK_WORDS.en;
}

function InlineParts({ parts, linkColor }: { parts: Inline[]; linkColor: string }) {
  return (
    <>
      {parts.map((part, index) => {
        if (part.type === 'text') return <React.Fragment key={index}>{part.value}</React.Fragment>;
        if (part.type === 'bold') {
          return (
            <strong key={index} style={{ fontWeight: 700 }}>
              <InlineParts parts={part.children} linkColor={linkColor} />
            </strong>
          );
        }
        return (
          <Link key={index} href={part.href} style={{ color: linkColor, textDecoration: 'underline' }}>
            <InlineParts parts={part.children} linkColor={linkColor} />
          </Link>
        );
      })}
    </>
  );
}

/** Pixel sizes of the rich text's sizes and headings (an email has no `rem`). */
export const RICH_SIZE_PX: Record<RichSize, { fontSize: string; lineHeight: string }> = {
  small: { fontSize: '14px', lineHeight: '20px' },
  normal: { fontSize: '16px', lineHeight: '24px' },
  large: { fontSize: '20px', lineHeight: '28px' },
};
export const RICH_HEADING_PX: Record<2 | 3, { fontSize: string; lineHeight: string }> = {
  2: { fontSize: '24px', lineHeight: '32px' },
  3: { fontSize: '20px', lineHeight: '28px' },
};

/** The size of a rich body's plain text (also the editor's picture of it, release 9). */
export const RICH_TEXT_PX = { fontSize: '16px', lineHeight: '24px' } as const;

/** The room around a rich body's paragraphs, headings, bullet lists and bullets (also the editor's picture of it). */
export const RICH_MARGINS = {
  paragraph: '0 0 16px 0',
  heading: '0 0 8px 0',
  list: '0 0 16px 0',
  listPadding: '0 0 0 24px',
  item: '0 0 4px 0',
} as const;

/** The colours rich text starts in where it sits (the sheet today; a coloured block later). */
export interface RichColors {
  text: string;
  heading: string;
  link: string;
}

/** One run with its marks. Only `run.text` reaches the output as content, through React's escaping. */
function RichRunView({ run, brand }: { run: RichText; brand: Brand }) {
  let out: React.ReactNode = run.text;
  const color = typeof run.color === 'string' ? paletteColor(brand, run.color) : undefined;
  const size = run.size && run.size !== 'normal' && RICH_SIZE_PX[run.size] ? RICH_SIZE_PX[run.size] : undefined;
  if (run.italic === true) out = <em style={{ fontStyle: 'italic' }}>{out}</em>;
  if (run.bold === true) out = <strong style={{ fontWeight: 700 }}>{out}</strong>;
  if (color || size) out = <span style={{ ...(color ? { color } : {}), ...(size ?? {}) }}>{out}</span>;
  return <>{out}</>;
}

/**
 * Inline content: runs, line breaks, and links (consecutive runs with the same safe address are one link). A
 * link is drawn in the link colour; a colour mark on its first run wins. An unsafe address draws its words only.
 */
function RichInlineView({ content, brand, linkColor }: { content: RichInline[]; brand: Brand; linkColor: string }) {
  return (
    <>
      {richPieces(content).map((piece, index) => {
        if (piece.kind === 'break') return <br key={index} />;
        const runs = piece.runs.map((run, runIndex) => <RichRunView key={runIndex} run={run} brand={brand} />);
        if (!piece.href) return <React.Fragment key={index}>{runs}</React.Fragment>;
        const first = piece.runs[0];
        const color = (typeof first.color === 'string' ? paletteColor(brand, first.color) : undefined) ?? linkColor;
        return (
          <a key={index} href={piece.href} target="_blank" style={{ color, textDecoration: 'underline' }}>
            {runs}
          </a>
        );
      })}
    </>
  );
}

function alignOf(value: unknown): RichAlign {
  return value === 'center' ? 'center' : 'left';
}

/** A paragraph's or heading's own `align` attribute (React's types know `align` only on some elements). */
function alignAttribute(align: RichAlign): React.HTMLAttributes<HTMLElement> {
  return { align } as React.HTMLAttributes<HTMLElement>;
}

/**
 * A rich body drawn as mail-safe HTML: `p`, `h2`/`h3`, `ul`/`li`, `strong`, `em`, `span`, `a`, `br`, each with
 * inline styles in pixels; alignment as style and `align` attribute. Headings start in the heading colour, links
 * in the link colour, a colour mark (a palette key) wins. Text is never HTML: React escapes it.
 */
function RichBodyView({ body, brand, font, colors }: { body: RichBody; brand: Brand; font: string; colors: RichColors }) {
  const text = { fontFamily: font, ...RICH_TEXT_PX, color: colors.text };
  const nodes = Array.isArray(body.nodes) ? body.nodes : [];
  return (
    <>
      {nodes.map((node, index) => {
        if (!node || typeof node !== 'object') return null;
        if (node.type === 'list') {
          const items = Array.isArray(node.items) ? node.items : [];
          return (
            <ul key={index} style={{ ...text, margin: RICH_MARGINS.list, padding: RICH_MARGINS.listPadding }}>
              {items.map((item, itemIndex) => (
                <li key={itemIndex} style={{ ...text, margin: RICH_MARGINS.item }}>
                  <RichInlineView content={item} brand={brand} linkColor={colors.link} />
                </li>
              ))}
            </ul>
          );
        }
        if (node.type !== 'paragraph' && node.type !== 'heading') return null;
        const align = alignOf(node.align);
        const content = Array.isArray(node.content) ? node.content : [];
        const inner = content.length ? (
          <RichInlineView content={content} brand={brand} linkColor={colors.link} />
        ) : (
          ' '
        );
        if (node.type === 'heading') {
          const level = node.level === 3 ? 3 : 2;
          const Tag = level === 3 ? 'h3' : 'h2';
          return (
            <Tag
              key={index}
              {...alignAttribute(align)}
              style={{ ...text, ...RICH_HEADING_PX[level], color: colors.heading, fontWeight: 700, margin: RICH_MARGINS.heading, textAlign: align }}
            >
              {inner}
            </Tag>
          );
        }
        return (
          <p key={index} {...alignAttribute(align)} style={{ ...text, margin: RICH_MARGINS.paragraph, textAlign: align }}>
            {inner}
          </p>
        );
      })}
    </>
  );
}

/** Where a text body sits in its block: the block's own body, or the text of a column side. */
export type BodyPlace = 'body' | 'left' | 'right';

/**
 * Release 9: what the editor's picture of the email puts in place of a rich body (its editing surface), in the
 * colours and font the email draws that body in. `undefined` draws the body as the email does. The email itself
 * never passes it, so the sent HTML is unchanged.
 */
export type BodySlot = (args: { body: TextBody; colors: RichColors; font: string; place: BodyPlace }) => React.ReactNode | undefined;

/**
 * A text body with its optional title, in the colours given (the sheet's, or those a block background needs). An
 * old string body is drawn exactly as before release 8 (pinned byte for byte by old-body-pin.test.ts).
 */
function TextContent({
  title,
  body,
  font,
  colors,
  brand,
  slot,
  place = 'body',
}: {
  title?: string;
  body: TextBody;
  font: string;
  colors: RichColors;
  brand: Brand;
  slot?: BodySlot;
  place?: BodyPlace;
}) {
  const text = { fontFamily: font, fontSize: '16px', lineHeight: '24px', color: colors.text };
  const heading = title?.trim() ? (
    <Heading as="h2" style={{ ...text, color: colors.heading, fontSize: '20px', lineHeight: '28px', fontWeight: 700, margin: '0 0 8px 0' }}>
      {title.trim()}
    </Heading>
  ) : null;
  if (typeof body !== 'string') {
    const own = slot ? slot({ body, colors, font, place }) : undefined;
    return (
      <>
        {heading}
        {own !== undefined ? own : isRichBody(body) ? <RichBodyView body={body} brand={brand} font={font} colors={colors} /> : null}
      </>
    );
  }
  return (
    <>
      {heading}
      {parseBody(body).map((node, index) =>
        node.type === 'paragraph' ? (
          <Text key={index} style={{ ...text, margin: '0 0 16px 0' }}>
            {node.lines.map((line, lineIndex) => (
              <React.Fragment key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                <InlineParts parts={line} linkColor={colors.link} />
              </React.Fragment>
            ))}
          </Text>
        ) : (
          <ul key={index} style={{ ...text, margin: '0 0 16px 0', padding: '0 0 0 24px' }}>
            {node.items.map((item, itemIndex) => (
              <li key={itemIndex} style={{ ...text, margin: '0 0 4px 0' }}>
                <InlineParts parts={item} linkColor={colors.link} />
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}

function TextBlockView({ title, body, brand, slot }: { title?: string; body: TextBody; brand: Brand; slot?: BodySlot }) {
  return (
    <Section style={{ padding: '0 0 8px 0' }} data-block="text">
      <TextContent title={title} body={body} font={brand.fontStack} colors={sheetColors(brand)} brand={brand} slot={slot} />
    </Section>
  );
}

function PictureBlockView({ url, description, link }: { url: string; description: string; link?: string }) {
  const src = safeUrl(url);
  if (!src) return null;
  const href = link ? safeUrl(link, { allowMailto: true }) : null;
  const picture = (
    <Img
      src={src}
      alt={description}
      width={CONTENT_WIDTH}
      style={{ display: 'block', width: '100%', maxWidth: `${CONTENT_WIDTH}px`, height: 'auto', border: '0' }}
    />
  );
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="picture">
      {href ? <Link href={href}>{picture}</Link> : picture}
    </Section>
  );
}

/** The colours text starts in on the sheet: the brand's own. */
function sheetColors(brand: Brand): RichColors {
  return { text: brand.textColor, heading: brand.headingColor, link: brand.linkColor };
}

/**
 * The button itself: a coloured table cell (which Outlook on Windows draws, square) holding React Email's padded
 * link (the rest of the mail programs). `fill` is the cell's colour, `ink` the label's.
 */
function ButtonTable({ label, href, fill, ink, font }: { label: string; href: string; fill: string; ink: string; font: string }) {
  return (
    <table role="presentation" border={0} cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'separate' }}>
      <tbody>
        <tr>
          <td align="center" {...cellBackground(fill)} style={{ backgroundColor: fill, borderRadius: '6px' }}>
            <Button
              href={href}
              style={{
                backgroundColor: fill,
                color: ink,
                fontFamily: font,
                fontSize: '16px',
                lineHeight: '24px',
                fontWeight: 700,
                textDecoration: 'none',
                borderRadius: '6px',
                padding: '12px 24px',
              }}
            >
              {label}
            </Button>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * A button's colours on a background. On the sheet: the accent with its own text colour. On a palette background:
 * the accent when it stands out from that background by 3 to 1 or better (WCAG's ratio for shapes); otherwise the
 * contrasting form, the background's readable text colour as the fill with the background colour as the label
 * (the same pair as the text there, so it reads at 4.5 to 1 or better).
 */
export function buttonColors(brand: Brand, background: string | null | undefined): { fill: string; ink: string } {
  const accent = { fill: brand.accentColor, ink: brand.onAccentColor };
  if (background === null || background === undefined) return accent;
  const there = readableOn(brand, background);
  if (!there || contrastRatio(brand.accentColor, there.background) >= MIN_BUTTON_CONTRAST) return accent;
  return isReadable(there.text, there.background) ? { fill: there.text, ink: there.background } : accent;
}

function ButtonBlockView({ label, link, brand }: { label: string; link: string; brand: Brand }) {
  const href = safeUrl(link, { allowMailto: true });
  if (!href || !label?.trim()) return null;
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="button">
      <ButtonTable label={label.trim()} href={href} fill={brand.accentColor} ink={brand.onAccentColor} font={brand.fontStack} />
    </Section>
  );
}

/**
 * A block's coloured box: a full-width table whose one cell carries the palette colour twice (style and
 * `bgcolor`), with room inside. `rule` draws a line on the left (the highlighted box).
 */
function ColoredBox({ color, rule, padding, children }: { color: string; rule?: string; padding: string; children: React.ReactNode }) {
  return (
    <table {...LAYOUT} width="100%" bgcolor={color} style={{ width: '100%', backgroundColor: color }}>
      <tbody>
        <tr>
          <td {...cellBackground(color)} style={{ padding, backgroundColor: color, ...(rule ? { borderLeft: `4px solid ${rule}` } : {}) }}>
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** Room inside a coloured box: 20 px around, less at the bottom where text brings its own 16 px. */
const BOX_PADDING = '20px 20px 4px 20px';
const BOX_SIDE = 20;

/** The colours on a palette background (`null` when the key is not in the palette: the block is not drawn). */
function backgroundColors(brand: Brand, key: string): (RichColors & { background: string }) | null {
  const there = readableOn(brand, key);
  return there ? { background: there.background, text: there.text, heading: there.heading, link: there.link } : null;
}

function ColoredTextBlockView({ title, body, background, brand, slot }: { title?: string; body: TextBody; background: string; brand: Brand; slot?: BodySlot }) {
  const colors = backgroundColors(brand, background);
  if (!colors) return null;
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="text" data-background={background}>
      <ColoredBox color={colors.background} padding={BOX_PADDING}>
        <TextContent title={title} body={body} font={brand.fontStack} colors={colors} brand={brand} slot={slot} />
      </ColoredBox>
    </Section>
  );
}

function ColoredButtonBlockView({ label, link, background, brand }: { label: string; link: string; background: string; brand: Brand }) {
  const href = safeUrl(link, { allowMailto: true });
  const colors = backgroundColors(brand, background);
  if (!href || !label?.trim() || !colors) return null;
  const { fill, ink } = buttonColors(brand, background);
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="button" data-background={background}>
      <ColoredBox color={colors.background} padding="20px">
        <ButtonTable label={label.trim()} href={href} fill={fill} ink={ink} font={brand.fontStack} />
      </ColoredBox>
    </Section>
  );
}

/**
 * The highlighted box's colours when it has no background of its own: the page colour as a tint when everything
 * that is readable on the sheet stays readable on it (the brand's text, heading and link colours and every palette
 * colour that reads on the sheet, since colour marks are checked against the sheet); otherwise the sheet itself,
 * and the box stands out by its rule alone.
 */
function highlightTint(brand: Brand): string {
  const tint = brand.pageBackgroundColor;
  const sheet = brand.sheetBackgroundColor;
  const own = [brand.textColor, brand.headingColor, brand.linkColor];
  const marks = (Array.isArray(brand.palette) ? brand.palette : []).map((entry) => entry.value).filter((value) => isReadable(value, sheet));
  return [...own, ...marks].every((value) => isReadable(value, tint)) ? tint : sheet;
}

function HighlightBlockView({ body, background, brand, slot }: { body: TextBody; background?: string | null; brand: Brand; slot?: BodySlot }) {
  const colors = typeof background === 'string' ? backgroundColors(brand, background) : { background: highlightTint(brand), ...sheetColors(brand) };
  if (!colors) return null;
  // The rule is the accent; on a background too close to it (an accent-coloured box), the heading colour.
  const rule = contrastRatio(brand.accentColor, colors.background) >= 1.5 ? brand.accentColor : colors.heading;
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="highlight" {...(typeof background === 'string' ? { 'data-background': background } : {})}>
      <ColoredBox color={colors.background} rule={rule} padding={BOX_PADDING}>
        <TextContent body={body} font={brand.fontStack} colors={colors} brand={brand} slot={slot} />
      </ColoredBox>
    </Section>
  );
}

/** Release 9, part 9c (L6): the divider's line stands out at 3 to 1 on the sheet (`dividerColor`). */
function DividerBlockView({ brand }: { brand: Brand }) {
  const line = dividerColor(brand);
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="divider">
      <table {...LAYOUT} width="100%" style={{ width: '100%' }}>
        <tbody>
          <tr>
            <td
              height={1}
              {...cellBackground(line)}
              style={{ height: '1px', lineHeight: '1px', fontSize: '1px', backgroundColor: line }}
            >
              {'\u00a0'}
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

function SpacerBlockView({ height }: { height: SpacerHeight }) {
  const pixels = SPACER_PIXELS[height];
  if (!pixels) return null;
  return (
    <Section data-block="spacer" data-height={height}>
      <table {...LAYOUT} width="100%" style={{ width: '100%' }}>
        <tbody>
          <tr>
            <td height={pixels} style={{ height: `${pixels}px`, lineHeight: `${pixels}px`, fontSize: '1px' }}>
              {'\u00a0'}
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/** A picture drawn `width` pixels wide at most, shrinking with its container. */
function SizedPicture({ url, description, link, width }: { url: string; description: string; link?: string; width: number }) {
  const src = safeUrl(url);
  if (!src) return null;
  const href = link ? safeUrl(link, { allowMailto: true }) : null;
  const picture = (
    <Img src={src} alt={description} width={width} style={{ display: 'block', width: '100%', maxWidth: `${width}px`, height: 'auto', border: '0' }} />
  );
  // A plain link (React Email's Link would add a colour of its own that is not the brand's).
  return href ? (
    <a href={href} target="_blank" style={{ textDecoration: 'none' }}>
      {picture}
    </a>
  ) : (
    picture
  );
}

/**
 * The space between the two columns. Release 9, part 9c (L5): carried by a narrow empty cell of its own between the
 * sides (no longer as padding inside each), so that when the sides stack on a phone both start at the same left
 * edge and a picture fills its side's whole width.
 */
const COLUMN_GAP = 24;

/**
 * One side of a two-column block: its picture, text and button, in that order, each with 16 px below it (so the
 * sides keep apart when they stack). An empty side is an empty cell that keeps its width.
 */
function ColumnSideView({
  side,
  width,
  colors,
  backgroundKey,
  brand,
  place,
  slot,
}: {
  side: ColumnSide;
  width: number;
  colors: RichColors;
  backgroundKey: string | null;
  brand: Brand;
  place: BodyPlace;
  slot?: BodySlot;
}) {
  const parts: React.ReactNode[] = [];
  if (side?.picture && isPlainObjectValue(side.picture)) {
    const picture = <SizedPicture url={side.picture.url} description={side.picture.description} link={side.picture.link} width={width} />;
    parts.push(
      <div key="picture" data-part="column-picture" style={{ padding: '0 0 16px 0' }}>
        {picture}
      </div>
    );
  }
  if (side?.text !== undefined && side.text !== null) {
    parts.push(
      <div key="text" data-part="column-text">
        <TextContent body={side.text} font={brand.fontStack} colors={colors} brand={brand} slot={slot} place={place} />
      </div>
    );
  }
  if (side?.button && isPlainObjectValue(side.button)) {
    const href = safeUrl(side.button.link, { allowMailto: true });
    const label = typeof side.button.label === 'string' ? side.button.label.trim() : '';
    if (href && label) {
      const { fill, ink } = buttonColors(brand, backgroundKey);
      parts.push(
        <div key="button" data-part="column-button" style={{ padding: '0 0 16px 0' }}>
          <ButtonTable label={label} href={href} fill={fill} ink={ink} font={brand.fontStack} />
        </div>
      );
    }
  }
  return <>{parts}</>;
}

function isPlainObjectValue(value: unknown): value is Record<string, never> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Two columns. Mail-safe without a media query or a conditional comment: one row of two table cells, each
 * `display:inline-block` with a fixed width (half the room) and `max-width:100%`. Outlook on Windows ignores the
 * display and draws two cells side by side; every other program lays them out as inline boxes, which sit side by
 * side when the sheet is 600 px wide and wrap (the left side first, then the right) when it is narrower. Pictures
 * in a side shrink with it.
 *
 * Release 9, part 9c (L5): three cells, the left side, the gap and the right side, each inline-block with a fixed
 * width; the sides carry no padding. Side by side (and in Outlook on Windows) they lie exactly as before (264 px,
 * 24 px, 264 px); stacked, the right side wraps to the same left edge as the left side, and a side's picture is as
 * wide as the side. The gap cell is one pixel tall, so it adds nothing visible where it wraps.
 */
function ColumnsBlockView({ block, brand, slot }: { block: ColumnsBlock; brand: Brand; slot?: BodySlot }) {
  const background = typeof block.background === 'string' ? block.background : null;
  const there = background === null ? null : backgroundColors(brand, background);
  if (background !== null && !there) return null;
  const colors = there ?? sheetColors(brand);
  const room = there ? CONTENT_WIDTH - BOX_SIDE * 2 : CONTENT_WIDTH;
  const half = Math.floor(room / 2);
  const inner = half - COLUMN_GAP / 2;
  const gap = room - inner * 2;
  const sideCell = (side: 'left' | 'right') => (
    <td key={side} data-side={side} width={inner} valign="top" style={{ display: 'inline-block', width: `${inner}px`, maxWidth: '100%', verticalAlign: 'top' }}>
      <table {...LAYOUT} width="100%" style={{ width: '100%' }}>
        <tbody>
          <tr>
            <td>
              <ColumnSideView side={block[side] ?? {}} width={inner} colors={colors} backgroundKey={background} brand={brand} place={side} slot={slot} />
            </td>
          </tr>
        </tbody>
      </table>
    </td>
  );
  const sides = (
    <table {...LAYOUT} width="100%" style={{ width: '100%' }}>
      <tbody>
        <tr>
          {sideCell('left')}
          <td
            data-gap=""
            width={gap}
            valign="top"
            style={{ display: 'inline-block', width: `${gap}px`, maxWidth: '100%', verticalAlign: 'top', fontSize: '1px', lineHeight: '1px' }}
          >
            {'\u00a0'}
          </td>
          {sideCell('right')}
        </tr>
      </tbody>
    </table>
  );
  return (
    <Section style={{ padding: there ? '0 0 24px 0' : '0 0 8px 0' }} data-block="columns" {...(there ? { 'data-background': background } : {})}>
      {there ? (
        <ColoredBox color={there.background} padding={BOX_PADDING}>
          {sides}
        </ColoredBox>
      ) : (
        sides
      )}
    </Section>
  );
}

/** A picture the full width of the sheet (drawn in its own row of the frame, outside the side margins). */
export function HeaderPictureView({ url, description }: { url: string; description: string }) {
  const src = safeUrl(url);
  if (!src) return null;
  return (
    <Img
      src={src}
      alt={description}
      width={EMAIL_WIDTH}
      style={{ display: 'block', width: '100%', maxWidth: `${EMAIL_WIDTH}px`, height: 'auto', border: '0' }}
    />
  );
}

/**
 * One block as the email draws it. `slot` (release 9, the editor's picture only) puts an editing surface in place of
 * each rich body; without it this is exactly the email's drawing.
 */
export function BlockView({ block, brand, slot }: { block: Block; brand: Brand; slot?: BodySlot }) {
  if (block.kind === 'text') {
    if (typeof block.background === 'string') return <ColoredTextBlockView title={block.title} body={block.body} background={block.background} brand={brand} slot={slot} />;
    return <TextBlockView title={block.title} body={block.body} brand={brand} slot={slot} />;
  }
  if (block.kind === 'picture') return <PictureBlockView url={block.url} description={block.description} link={block.link} />;
  if (block.kind === 'button') {
    if (typeof block.background === 'string') return <ColoredButtonBlockView label={block.label} link={block.link} background={block.background} brand={brand} />;
    return <ButtonBlockView label={block.label} link={block.link} brand={brand} />;
  }
  if (block.kind === 'columns') return <ColumnsBlockView block={block} brand={brand} slot={slot} />;
  if (block.kind === 'divider') return <DividerBlockView brand={brand} />;
  if (block.kind === 'spacer') return <SpacerBlockView height={block.height} />;
  if (block.kind === 'highlight') return <HighlightBlockView body={block.body} background={block.background} brand={brand} slot={slot} />;
  // A header picture is drawn by the frame in a row of its own (see `EmailDocument`).
  return null;
}

/**
 * The `bgcolor` attribute of a cell (React's types know it only on tables), for the mail programs that ignore
 * the style's background colour; it always goes with the same `background-color` in the style.
 */
function cellBackground(color: string): React.TdHTMLAttributes<HTMLTableCellElement> {
  return { bgcolor: color } as React.TdHTMLAttributes<HTMLTableCellElement>;
}

/** One row of the sheet: a run of blocks inside the side margins, or one header picture across the sheet. */
export type SheetRow = { header: HeaderPictureBlock; blocks?: undefined } | { header?: undefined; blocks: Block[] };

/** The blocks cut into the sheet's rows: each header picture alone, the blocks between them together. */
export function sheetRows(blocks: Block[]): SheetRow[] {
  const rows: SheetRow[] = [];
  let run: Block[] | null = null;
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block?.kind === 'header-picture') {
      rows.push({ header: block });
      run = null;
    } else {
      if (!run) {
        run = [];
        rows.push({ blocks: run });
      }
      run.push(block);
    }
  }
  if (rows.length === 0) rows.push({ blocks: [] });
  return rows;
}

/** A table that only lays out (no borders, no spacing), as mail programs expect. */
const LAYOUT = { role: 'presentation', border: 0, cellPadding: 0, cellSpacing: 0 } as const;

/** Declares the light scheme so that dark-mode mail programs leave the colours (and the logo band) alone. */
const COLOR_SCHEME_STYLE = ':root { color-scheme: light; supported-color-schemes: light; }';

/** The room around the sheet, above and below it. */
export const PAGE_PADDING = '24px 0';

/** The logo band's cell. */
export function logoCellStyle(brand: Brand): React.CSSProperties {
  return { padding: `24px ${GUTTER}px 24px ${GUTTER}px`, backgroundColor: brand.headerBackgroundColor };
}

/** The room around one row of blocks: more above the first row, a little below the last. */
export function blocksCellPadding(rowIndex: number, rowCount: number): string {
  return `${rowIndex === 0 ? 32 : 24}px ${GUTTER}px ${rowIndex === rowCount - 1 ? 8 : 0}px ${GUTTER}px`;
}

/** The footer band's cell. */
export function footerCellStyle(brand: Brand): React.CSSProperties {
  return {
    padding: `24px ${GUTTER}px 24px ${GUTTER}px`,
    backgroundColor: brand.footerBackgroundColor,
    borderTop: `1px solid ${brand.ruleColor}`,
  };
}

/** One line of the footer (the legal lines and the list links). */
export function footerTextStyle(brand: Brand): React.CSSProperties {
  return { fontFamily: brand.fontStack, fontSize: '16px', lineHeight: '24px', color: brand.footerTextColor, margin: '0 0 4px 0' };
}

/** The room above the list links, after the legal lines. */
export const LIST_LINKS_MARGIN = '12px 0 0 0';

/** The brand's logo as the logo band draws it. */
export function LogoImage({ brand }: { brand: Brand }) {
  return (
    <Img
      src={safeUrl(brand.logo.url) ?? undefined}
      alt={brand.logo.description || brand.name}
      width={brand.logo.width}
      height={brand.logo.height}
      style={{ display: 'block', maxWidth: '100%', height: 'auto', border: '0' }}
    />
  );
}

export function EmailDocument({ brand, content, links = {} }: { brand: Brand; content: EmailContent; links?: ListLinks }) {
  const font = brand.fontStack;
  const small = footerTextStyle(brand);
  const unsubscribe = links.unsubscribeUrl ? safeUrl(links.unsubscribeUrl) : null;
  const preferences = links.preferencesUrl ? safeUrl(links.preferencesUrl) : null;
  const words = listLinkWords(brand.language);
  return (
    <Html lang={brand.language} dir="ltr">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        <style>{COLOR_SCHEME_STYLE}</style>
        <title>{content.subject}</title>
      </Head>
      {content.previewLine ? <Preview>{content.previewLine}</Preview> : null}
      <body style={{ margin: '0', padding: '0', backgroundColor: brand.pageBackgroundColor, fontFamily: font, color: brand.textColor }}>
        <table {...LAYOUT} width="100%" bgcolor={brand.pageBackgroundColor} style={{ width: '100%', backgroundColor: brand.pageBackgroundColor }}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: PAGE_PADDING }}>
                <table
                  {...LAYOUT}
                  width={EMAIL_WIDTH}
                  align="center"
                  bgcolor={brand.sheetBackgroundColor}
                  style={{ width: '100%', maxWidth: `${EMAIL_WIDTH}px`, margin: '0 auto', backgroundColor: brand.sheetBackgroundColor }}
                >
                  <tbody>
                    <tr>
                      <td
                        data-part="logo"
                        align="left"
                        {...cellBackground(brand.headerBackgroundColor)}
                        style={logoCellStyle(brand)}
                      >
                        <LogoImage brand={brand} />
                      </td>
                    </tr>
                    {/*
                      The blocks, in rows of the sheet: a run of blocks inside the side margins, and each header
                      picture in a row of its own, the full width of the sheet. With no header picture this is the
                      one row it always was.
                    */}
                    {sheetRows(content.blocks).map((row, rowIndex, rows) =>
                      row.header ? (
                        <tr key={rowIndex}>
                          <td
                            data-part="header-picture"
                            {...cellBackground(brand.sheetBackgroundColor)}
                            style={{ padding: '0', backgroundColor: brand.sheetBackgroundColor }}
                          >
                            <HeaderPictureView url={row.header.url} description={row.header.description} />
                          </td>
                        </tr>
                      ) : (
                        <tr key={rowIndex}>
                          <td
                            data-part="blocks"
                            {...cellBackground(brand.sheetBackgroundColor)}
                            style={{
                              padding: blocksCellPadding(rowIndex, rows.length),
                              backgroundColor: brand.sheetBackgroundColor,
                              fontFamily: font,
                              color: brand.textColor,
                            }}
                          >
                            {row.blocks.map((block, index) => (
                              <BlockView key={index} block={block} brand={brand} />
                            ))}
                          </td>
                        </tr>
                      )
                    )}
                    <tr>
                      <td
                        data-part="footer"
                        {...cellBackground(brand.footerBackgroundColor)}
                        style={footerCellStyle(brand)}
                      >
                        {brand.footerLines.map((line, index) => (
                          <Text key={index} style={small}>
                            {line}
                          </Text>
                        ))}
                        {/*
                          RELEASE 2 SLOT: the unsubscribe and preferences links. Drawn only when given; absent,
                          nothing appears here. Release 2 passes them (and the matching List-Unsubscribe headers)
                          per recipient.
                        */}
                        {unsubscribe || preferences ? (
                          <Text style={{ ...small, margin: LIST_LINKS_MARGIN }} data-part="list-links">
                            {unsubscribe ? (
                              <Link href={unsubscribe} style={{ color: brand.footerLinkColor, textDecoration: 'underline' }}>
                                {words.unsubscribe}
                              </Link>
                            ) : null}
                            {unsubscribe && preferences ? ' · ' : null}
                            {preferences ? (
                              <Link href={preferences} style={{ color: brand.footerLinkColor, textDecoration: 'underline' }}>
                                {words.preferences}
                              </Link>
                            ) : null}
                          </Text>
                        ) : null}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </Html>
  );
}

function blockToText(block: Block): string {
  if (block.kind === 'text') {
    const body = textBodyToText(block.body);
    return block.title?.trim() ? `${block.title.trim()}\n\n${body}` : body;
  }
  if (block.kind === 'picture') return pictureText(block.url, block.description, block.link);
  if (block.kind === 'button') return buttonText(block.label, block.link);
  if (block.kind === 'columns') {
    // Left side, then right side; each side its picture, text and button, in the order they are drawn.
    return COLUMN_SIDES.flatMap(({ side }) => sideToText(block[side]))
      .filter(Boolean)
      .join('\n\n');
  }
  if (block.kind === 'header-picture') return safeUrl(block.url) ? `[${block.description}]` : '';
  if (block.kind === 'highlight') return textBodyToText(block.body);
  // A divider and a spacer leave nothing.
  return '';
}

function pictureText(url: string, description: string, link?: string): string {
  if (!safeUrl(url)) return '';
  const href = link ? safeUrl(link, { allowMailto: true }) : null;
  return href ? `[${description}] ${href}` : `[${description}]`;
}

function buttonText(label: string, link: string): string {
  const href = safeUrl(link, { allowMailto: true });
  return href && label?.trim() ? `${label.trim()}: ${href}` : '';
}

function sideToText(side: ColumnSide | undefined): string[] {
  if (!side || typeof side !== 'object') return [];
  return [
    side.picture ? pictureText(side.picture.url, side.picture.description, side.picture.link) : '',
    side.text !== undefined && side.text !== null ? textBodyToText(side.text) : '',
    side.button ? buttonText(side.button.label, side.button.link) : '',
  ];
}

/** The plain-text version: the blocks in order, then the footer and (when given) the list links. */
export function renderText(brand: Brand, content: EmailContent, links: ListLinks = {}): string {
  const parts = content.blocks.map(blockToText).filter(Boolean);
  const footer = [...brand.footerLines];
  const words = listLinkWords(brand.language);
  const unsubscribe = links.unsubscribeUrl ? safeUrl(links.unsubscribeUrl) : null;
  const preferences = links.preferencesUrl ? safeUrl(links.preferencesUrl) : null;
  if (unsubscribe) footer.push(`${words.unsubscribe}: ${unsubscribe}`);
  if (preferences) footer.push(`${words.preferences}: ${preferences}`);
  return `${parts.join('\n\n')}\n\n--\n${footer.join('\n')}\n`;
}

/** Draw one email in one brand. Throws when the brand itself cannot be drawn (a host's mistake). */
export async function renderEmail(brand: Brand, content: EmailContent, links: ListLinks = {}): Promise<RenderedEmail> {
  const brandErrors = validateBrand(brand);
  if (brandErrors.length) throw new Error(`Marca no válida: ${brandErrors.join(' ')}`);
  // Release 9, part 9c (L7): the content too is checked here against the allow-list, whoever calls (the callers
  // keep their own checks, which say what is wrong beside each field); nothing outside it is ever drawn.
  const contentErrors = validateContent(content, brand);
  if (contentErrors.length) throw new Error(`Contenido no válido: ${contentErrors.join(' ')}`);
  const html = await render(<EmailDocument brand={brand} content={content} links={links} />);
  return { subject: content.subject, html, text: renderText(brand, content, links) };
}
