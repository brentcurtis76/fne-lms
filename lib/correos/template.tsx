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
import { contrastRatio, isReadable, MIN_CONTRAST, paletteColor, readableOn } from './contrast';
import { isRichBody, richPieces, textBodyToText } from './rich';
import type { Block, Brand, EmailContent, ListLinks, RenderedEmail, RichAlign, RichBody, RichInline, RichSize, RichText, TextBody } from './types';

export const EMAIL_WIDTH = 600;
const GUTTER = 24;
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

function listLinkWords(language: string) {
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
const RICH_SIZE_PX: Record<RichSize, { fontSize: string; lineHeight: string }> = {
  small: { fontSize: '14px', lineHeight: '20px' },
  normal: { fontSize: '16px', lineHeight: '24px' },
  large: { fontSize: '20px', lineHeight: '28px' },
};
const RICH_HEADING_PX: Record<2 | 3, { fontSize: string; lineHeight: string }> = {
  2: { fontSize: '24px', lineHeight: '32px' },
  3: { fontSize: '20px', lineHeight: '28px' },
};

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
  const text = { fontFamily: font, fontSize: '16px', lineHeight: '24px', color: colors.text };
  const nodes = Array.isArray(body.nodes) ? body.nodes : [];
  return (
    <>
      {nodes.map((node, index) => {
        if (!node || typeof node !== 'object') return null;
        if (node.type === 'list') {
          const items = Array.isArray(node.items) ? node.items : [];
          return (
            <ul key={index} style={{ ...text, margin: '0 0 16px 0', padding: '0 0 0 24px' }}>
              {items.map((item, itemIndex) => (
                <li key={itemIndex} style={{ ...text, margin: '0 0 4px 0' }}>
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
              style={{ ...text, ...RICH_HEADING_PX[level], color: colors.heading, fontWeight: 700, margin: '0 0 8px 0', textAlign: align }}
            >
              {inner}
            </Tag>
          );
        }
        return (
          <p key={index} {...alignAttribute(align)} style={{ ...text, margin: '0 0 16px 0', textAlign: align }}>
            {inner}
          </p>
        );
      })}
    </>
  );
}

function TextBlockView({
  title,
  body,
  font,
  color,
  headingColor,
  linkColor,
  brand,
}: {
  title?: string;
  body: TextBody;
  font: string;
  color: string;
  headingColor: string;
  linkColor: string;
  brand: Brand;
}) {
  const text = { fontFamily: font, fontSize: '16px', lineHeight: '24px', color };
  if (typeof body !== 'string') {
    return (
      <Section style={{ padding: '0 0 8px 0' }} data-block="text">
        {title?.trim() ? (
          <Heading as="h2" style={{ ...text, color: headingColor, fontSize: '20px', lineHeight: '28px', fontWeight: 700, margin: '0 0 8px 0' }}>
            {title.trim()}
          </Heading>
        ) : null}
        {isRichBody(body) ? <RichBodyView body={body} brand={brand} font={font} colors={{ text: color, heading: headingColor, link: linkColor }} /> : null}
      </Section>
    );
  }
  // An old symbol-markup body: drawn exactly as before release 8 (pinned byte for byte by old-body-pin.test.ts).
  return (
    <Section style={{ padding: '0 0 8px 0' }} data-block="text">
      {title?.trim() ? (
        <Heading as="h2" style={{ ...text, color: headingColor, fontSize: '20px', lineHeight: '28px', fontWeight: 700, margin: '0 0 8px 0' }}>
          {title.trim()}
        </Heading>
      ) : null}
      {parseBody(body).map((node, index) =>
        node.type === 'paragraph' ? (
          <Text key={index} style={{ ...text, margin: '0 0 16px 0' }}>
            {node.lines.map((line, lineIndex) => (
              <React.Fragment key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                <InlineParts parts={line} linkColor={linkColor} />
              </React.Fragment>
            ))}
          </Text>
        ) : (
          <ul key={index} style={{ ...text, margin: '0 0 16px 0', padding: '0 0 0 24px' }}>
            {node.items.map((item, itemIndex) => (
              <li key={itemIndex} style={{ ...text, margin: '0 0 4px 0' }}>
                <InlineParts parts={item} linkColor={linkColor} />
              </li>
            ))}
          </ul>
        )
      )}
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

function ButtonBlockView({ label, link, brand }: { label: string; link: string; brand: Brand }) {
  const href = safeUrl(link, { allowMailto: true });
  if (!href || !label?.trim()) return null;
  return (
    <Section style={{ padding: '0 0 24px 0' }} data-block="button">
      {/* The coloured cell is what Outlook on Windows draws (square); the padded link inside it is the rest. */}
      <table role="presentation" border={0} cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'separate' }}>
        <tbody>
          <tr>
            <td align="center" {...cellBackground(brand.accentColor)} style={{ backgroundColor: brand.accentColor, borderRadius: '6px' }}>
              <Button
        href={href}
        style={{
          backgroundColor: brand.accentColor,
          color: brand.onAccentColor,
          fontFamily: brand.fontStack,
          fontSize: '16px',
          lineHeight: '24px',
          fontWeight: 700,
          textDecoration: 'none',
          borderRadius: '6px',
          padding: '12px 24px',
        }}
      >
                {label.trim()}
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

function BlockView({ block, brand }: { block: Block; brand: Brand }) {
  if (block.kind === 'text') {
    return (
      <TextBlockView
        title={block.title}
        body={block.body}
        font={brand.fontStack}
        color={brand.textColor}
        headingColor={brand.headingColor}
        linkColor={brand.linkColor}
        brand={brand}
      />
    );
  }
  if (block.kind === 'picture') return <PictureBlockView url={block.url} description={block.description} link={block.link} />;
  if (block.kind === 'button') return <ButtonBlockView label={block.label} link={block.link} brand={brand} />;
  return null;
}

/**
 * The `bgcolor` attribute of a cell (React's types know it only on tables), for the mail programs that ignore
 * the style's background colour; it always goes with the same `background-color` in the style.
 */
function cellBackground(color: string): React.TdHTMLAttributes<HTMLTableCellElement> {
  return { bgcolor: color } as React.TdHTMLAttributes<HTMLTableCellElement>;
}

/** A table that only lays out (no borders, no spacing), as mail programs expect. */
const LAYOUT = { role: 'presentation', border: 0, cellPadding: 0, cellSpacing: 0 } as const;

/** Declares the light scheme so that dark-mode mail programs leave the colours (and the logo band) alone. */
const COLOR_SCHEME_STYLE = ':root { color-scheme: light; supported-color-schemes: light; }';

export function EmailDocument({ brand, content, links = {} }: { brand: Brand; content: EmailContent; links?: ListLinks }) {
  const font = brand.fontStack;
  const small = { fontFamily: font, fontSize: '16px', lineHeight: '24px', color: brand.footerTextColor, margin: '0 0 4px 0' };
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
              <td align="center" style={{ padding: '24px 0' }}>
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
                        style={{ padding: `24px ${GUTTER}px 24px ${GUTTER}px`, backgroundColor: brand.headerBackgroundColor }}
                      >
                        <Img
                          src={safeUrl(brand.logo.url) ?? undefined}
                          alt={brand.logo.description || brand.name}
                          width={brand.logo.width}
                          height={brand.logo.height}
                          style={{ display: 'block', maxWidth: '100%', height: 'auto', border: '0' }}
                        />
                      </td>
                    </tr>
                    <tr>
                      <td
                        data-part="blocks"
                        {...cellBackground(brand.sheetBackgroundColor)}
                        style={{
                          padding: `32px ${GUTTER}px 8px ${GUTTER}px`,
                          backgroundColor: brand.sheetBackgroundColor,
                          fontFamily: font,
                          color: brand.textColor,
                        }}
                      >
                        {content.blocks.map((block, index) => (
                          <BlockView key={index} block={block} brand={brand} />
                        ))}
                      </td>
                    </tr>
                    <tr>
                      <td
                        data-part="footer"
                        {...cellBackground(brand.footerBackgroundColor)}
                        style={{
                          padding: `24px ${GUTTER}px 24px ${GUTTER}px`,
                          backgroundColor: brand.footerBackgroundColor,
                          borderTop: `1px solid ${brand.ruleColor}`,
                        }}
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
                          <Text style={{ ...small, margin: '12px 0 0 0' }} data-part="list-links">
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
  if (block.kind === 'picture') {
    if (!safeUrl(block.url)) return '';
    const href = block.link ? safeUrl(block.link, { allowMailto: true }) : null;
    return href ? `[${block.description}] ${href}` : `[${block.description}]`;
  }
  if (block.kind === 'button') {
    const href = safeUrl(block.link, { allowMailto: true });
    return href && block.label?.trim() ? `${block.label.trim()}: ${href}` : '';
  }
  return '';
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
  const html = await render(<EmailDocument brand={brand} content={content} links={links} />);
  return { subject: content.subject, html, text: renderText(brand, content, links) };
}
