// @vitest-environment node
/**
 * Release 8, part 8c: the new blocks in the kit's core. Each kind is valid, drawn mail-safe in HTML and in plain
 * text; hostile or wrong input is refused (columns in columns, unknown keys, empty columns, unknown heights,
 * colour values or unknown keys as backgrounds, unreadable colour marks, unsafe addresses, a 51st block); every
 * kind is saved exactly (and an unknown kind is refused, never turned into a button).
 */
import { describe, expect, it } from 'vitest';
import { cleanBlocks, parseCampaignInput } from '../campaigns';
import { BACKGROUND_KINDS, BLOCK_KINDS, BLOCK_KIND_NAMES, SPACER_HEIGHTS, SPACER_PIXELS, blockReadableColors } from '../blocks';
import { contrastRatio, dividerColor, isReadable, MIN_RULE_CONTRAST, paletteColor, readableOn } from '../contrast';
import { buttonColors, renderEmail, renderText } from '../template';
import type { Block, Brand, EmailContent } from '../types';
import { MAX_BLOCKS, validateBlocks, validateContent } from '../validate';
import { ALL_KINDS, BLOCKS_CONTENT, FULL_LEFT, FULL_RIGHT, MINIMAL_KINDS, RICH_SHORT, richWithColor } from './blocks-fixtures';
import { AURORA, BOREAL } from './fixtures';
import { drawUnchecked } from './draw-unchecked';

const LINKS = { unsubscribeUrl: 'https://aurora.example.test/baja?t=1', preferencesUrl: 'https://aurora.example.test/preferencias?t=1' };

function content(blocks: unknown[]): EmailContent {
  return { subject: 'Asunto', previewLine: '', blocks: blocks as Block[] };
}

function check(block: unknown, brand: Brand | null = AURORA): string[] {
  return validateBlocks([block], brand);
}

describe('the list of kinds', () => {
  it('names every kind in Spanish, and says which take a background and the spacer heights', () => {
    expect(BLOCK_KINDS).toEqual(['text', 'picture', 'button', 'columns', 'divider', 'spacer', 'header-picture', 'highlight']);
    for (const kind of BLOCK_KINDS) expect(BLOCK_KIND_NAMES[kind]).toMatch(/^[a-záéíóúñ ]+$/);
    expect(BACKGROUND_KINDS).toEqual(['text', 'button', 'columns', 'highlight']);
    expect(SPACER_HEIGHTS).toEqual(['small', 'medium', 'large']);
    expect(SPACER_PIXELS).toEqual({ small: 16, medium: 32, large: 64 });
    expect(blockReadableColors(AURORA, 'bosque')).toEqual(readableOn(AURORA, 'bosque'));
    expect(blockReadableColors(AURORA, undefined)).toEqual(readableOn(AURORA, null));
  });
});

describe('validation of the new blocks', () => {
  it('accepts every kind with every optional field, and every kind in its smallest form', () => {
    expect(validateBlocks(ALL_KINDS, AURORA)).toEqual([]);
    expect(validateBlocks(MINIMAL_KINDS, AURORA)).toEqual([]);
    expect(validateBlocks(MINIMAL_KINDS, null)).toEqual([]);
    expect(validateContent(BLOCKS_CONTENT, AURORA)).toEqual([]);
    // A side may be wholly empty, on either side; `null` as a background is the sheet.
    expect(check({ kind: 'columns', left: {}, right: { button: { label: 'Ir', link: 'https://aurora.example.test/' } }, background: null })).toEqual([]);
    for (const kind of ['text', 'button', 'highlight'] as const) {
      const block = kind === 'button' ? { kind, label: 'Ir', link: 'https://aurora.example.test/' } : { kind, body: 'Hola.' };
      expect(check({ ...block, background: null })).toEqual([]);
      expect(check({ ...block, background: 'arcilla' })).toEqual([]);
    }
  });

  it('refuses columns inside columns, in every form', () => {
    const inner = { kind: 'columns', left: { text: 'a' }, right: { text: 'b' } };
    const attempts: unknown[] = [
      { kind: 'columns', left: inner, right: {} }, // a side that is a block
      { kind: 'columns', left: [inner], right: {} }, // a side that is a list of blocks
      { kind: 'columns', left: { blocks: [inner] }, right: {} }, // a list under an unknown key
      { kind: 'columns', left: { columns: inner }, right: {} },
      { kind: 'columns', left: { text: inner }, right: {} }, // a block where a text goes
      { kind: 'columns', left: { text: [inner] }, right: {} },
      { kind: 'columns', left: { picture: inner }, right: {} }, // a block where a picture goes
      { kind: 'columns', left: { picture: { ...FULL_LEFT.picture, left: {} } }, right: {} },
      { kind: 'columns', left: { button: { ...FULL_LEFT.button, kind: 'columns' } }, right: {} },
      { kind: 'columns', left: { ...FULL_LEFT, kind: 'columns' }, right: {} }, // a side that claims a kind
      { kind: 'columns', left: { text: 'a' }, right: { text: 'b' }, blocks: [inner] }, // a list on the block
      { kind: 'columns', left: { text: { format: 'rich', version: 1, nodes: [inner] } }, right: {} }, // inside a rich body
      { kind: 'columns', left: 'texto', right: {} },
      { kind: 'columns', left: null, right: { text: 'b' } },
      { kind: 'columns', right: { text: 'b' } },
    ];
    for (const attempt of attempts) {
      const errors = check(attempt);
      expect(errors.length, JSON.stringify(attempt)).toBeGreaterThan(0);
      expect(errors[0]).toMatch(/^El bloque 1 \(dos columnas\)/);
    }
  });

  it('refuses an unknown key on every kind, on a side, on a side picture and on a side button', () => {
    for (const block of [...ALL_KINDS, ...MINIMAL_KINDS]) {
      expect(check({ ...block, extra: 1 }), block.kind).toEqual([`El bloque 1 (${BLOCK_KIND_NAMES[block.kind]}) tiene un dato que no se reconoce.`]);
    }
    expect(check({ kind: 'columns', left: { ...FULL_LEFT, html: '<b>x</b>' }, right: {} })).toEqual([
      'El bloque 1 (dos columnas), lado izquierdo, tiene un contenido que no se reconoce.',
    ]);
    expect(check({ kind: 'columns', left: {}, right: { picture: { ...FULL_RIGHT.picture, width: 9000 } } })).toEqual([
      'El bloque 1 (dos columnas), lado derecho, tiene una imagen que no se reconoce.',
    ]);
    expect(check({ kind: 'columns', left: {}, right: { button: { ...FULL_RIGHT.button, color: '#ff0000' } } })).toEqual([
      'El bloque 1 (dos columnas), lado derecho, tiene un botón que no se reconoce.',
    ]);
    expect(check({ kind: 'columns', left: { picture: null }, right: {} })).toEqual(['El bloque 1 (dos columnas), lado izquierdo, tiene una imagen que no se reconoce.']);
  });

  it('refuses a two-column block with both sides empty', () => {
    expect(check({ kind: 'columns', left: {}, right: {} })).toEqual(['El bloque 1 (dos columnas) no tiene nada en ninguno de sus dos lados.']);
    expect(check({ kind: 'columns', left: {}, right: {}, background: 'crema' })).toEqual(['El bloque 1 (dos columnas) no tiene nada en ninguno de sus dos lados.']);
  });

  it('refuses an empty part of a side', () => {
    expect(check({ kind: 'columns', left: { text: '  ' }, right: {} })).toEqual(['El bloque 1 (dos columnas), lado izquierdo, no tiene texto.']);
    expect(check({ kind: 'columns', left: { button: { label: '', link: 'https://aurora.example.test/' } }, right: {} })).toEqual([
      'El bloque 1 (dos columnas), lado izquierdo, necesita un texto para el botón.',
    ]);
  });

  it('refuses a spacer height outside its list', () => {
    for (const height of ['huge', 'Small', 16, '', null, undefined, ['small']]) {
      expect(check({ kind: 'spacer', height }), String(height)).toEqual(['El bloque 1 (espacio) tiene una altura que no se reconoce.']);
    }
  });

  it('refuses a background that is a colour value or a key not in the palette, and any background without a brand', () => {
    for (const kind of BACKGROUND_KINDS) {
      const block = (ALL_KINDS.find((b) => b.kind === kind) ?? MINIMAL_KINDS.find((b) => b.kind === kind)) as Block;
      for (const background of ['#ff0000', 'red', 'rojo', '#0f3d2c', 'BOSQUE', 7, true, { key: 'bosque' }]) {
        expect(check({ ...block, background }), `${kind} ${String(background)}`).toEqual([
          `El bloque 1 (${BLOCK_KIND_NAMES[kind]}) tiene un color de fondo que no está en la lista de colores de la marca.`,
        ]);
      }
      expect(check({ ...block, background: 'crema' }, null)).toEqual([
        `El bloque 1 (${BLOCK_KIND_NAMES[kind]}) tiene un color de fondo que no está en la lista de colores de la marca.`,
      ]);
    }
  });

  it('refuses a background on the kinds that take none (an unknown key there)', () => {
    for (const block of MINIMAL_KINDS.filter((b) => !BACKGROUND_KINDS.includes(b.kind))) {
      expect(check({ ...block, background: 'crema' }), block.kind).toEqual([`El bloque 1 (${BLOCK_KIND_NAMES[block.kind]}) tiene un dato que no se reconoce.`]);
    }
  });

  it('refuses a background on which the brand has no readable text (a brand validateBrand would refuse)', () => {
    const broken: Brand = { ...AURORA, palette: [...AURORA.palette, { key: 'gris', label: 'Gris', value: '#777777' }] };
    expect(check({ kind: 'text', body: 'Hola.', background: 'gris' }, broken)).toEqual([
      'El bloque 1 (texto) tiene un color de fondo sobre el que no se lee el texto de la marca.',
    ]);
  });

  it('refuses a colour mark unreadable on the block background, and accepts it where it reads (B5)', () => {
    // crema reads on bosque (dark), not on crema itself nor on the sheet.
    expect(contrastRatio(paletteColor(AURORA, 'crema')!, paletteColor(AURORA, 'bosque')!)).toBeGreaterThanOrEqual(4.5);
    const unreadable = /usa el color «Crema», que no se lee sobre su fondo \(contraste menor que 4,5 a 1\)\.$/;
    const body = richWithColor('crema');
    expect(check({ kind: 'text', body, background: 'bosque' })).toEqual([]);
    expect(check({ kind: 'text', body, background: 'crema' })[0]).toMatch(unreadable);
    expect(check({ kind: 'text', body })[0]).toMatch(unreadable);
    expect(check({ kind: 'highlight', body, background: 'bosque' })).toEqual([]);
    expect(check({ kind: 'highlight', body })[0]).toMatch(unreadable);
    expect(check({ kind: 'columns', left: { text: body }, right: {}, background: 'bosque' })).toEqual([]);
    expect(check({ kind: 'columns', left: { text: body }, right: {}, background: 'crema' })[0]).toMatch(/^El bloque 1 \(dos columnas\), lado izquierdo, usa el color «Crema»/);
    expect(check({ kind: 'columns', left: {}, right: { text: body } })[0]).toMatch(/^El bloque 1 \(dos columnas\), lado derecho, usa el color «Crema»/);
  });

  it('refuses javascript: and data: addresses for side pictures, header pictures and side buttons', () => {
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'JaVaScRiPt:alert(1)', 'ftp://aurora.example.test/a.png', '//aurora.example.test/a.png']) {
      expect(check({ kind: 'header-picture', url: bad, description: 'x' })).toEqual([
        'El bloque 1 (imagen de cabecera) necesita una dirección de imagen que empiece con https:// o http://.',
      ]);
      expect(check({ kind: 'columns', left: { picture: { url: bad, description: 'x' } }, right: {} })).toEqual([
        'El bloque 1 (dos columnas), lado izquierdo, necesita una dirección de imagen que empiece con https:// o http://.',
      ]);
      expect(check({ kind: 'columns', left: { picture: { url: 'https://aurora.example.test/a.png', description: 'x', link: bad } }, right: {} })).toEqual([
        'El bloque 1 (dos columnas), lado izquierdo, tiene un enlace que no empieza con https://, http:// o mailto:.',
      ]);
      expect(check({ kind: 'columns', left: {}, right: { button: { label: 'Ir', link: bad } } })).toEqual([
        'El bloque 1 (dos columnas), lado derecho, necesita un enlace que empiece con https://, http:// o mailto:.',
      ]);
    }
    expect(check({ kind: 'header-picture', url: 'https://aurora.example.test/a.png', description: ' ' })).toEqual([
      'El bloque 1 (imagen de cabecera) necesita una descripción de la imagen.',
    ]);
  });

  it('keeps the ceiling of 50 blocks with its message; a two-column block counts as one', () => {
    const columns = { kind: 'columns', left: FULL_LEFT, right: FULL_RIGHT };
    expect(validateBlocks(Array.from({ length: MAX_BLOCKS }, () => columns), AURORA)).toEqual([]);
    expect(validateBlocks(Array.from({ length: MAX_BLOCKS + 1 }, () => ({ kind: 'divider' })), AURORA)).toEqual(['El correo tiene más de 50 bloques.']);
  });

  it('names the new kinds in the kind gate', () => {
    expect(check({ kind: 'video' })).toEqual([
      'El bloque 1 no es de texto, imagen, botón, dos columnas, línea divisoria, espacio, imagen de cabecera ni recuadro destacado.',
    ]);
    expect(check([{ kind: 'divider' }])[0]).toMatch(/^El bloque 1 no es de /);
    expect(check({ kind: 'header_picture', url: 'https://aurora.example.test/a.png', description: 'x' })[0]).toMatch(/^El bloque 1 no es de /);
  });
});

describe('drawing the new blocks in HTML', () => {
  it('stays mail-safe: no rem, flex, grid, script or web font; every coloured table or cell has bgcolor too', async () => {
    const { html } = await renderEmail(AURORA, BLOCKS_CONTENT, LINKS);
    expect(html).not.toMatch(/\d\s*rem\b|<script|@font-face|display:\s*(inline-)?(flex|grid)|@media/i);
    for (const tag of html.match(/<(table|td)\b[^>]*>/gi) ?? []) {
      const background = tag.match(/background-color:\s*(#[0-9a-fA-F]{6})/)?.[1];
      if (background) expect(tag.toLowerCase(), tag).toContain(`bgcolor="${background.toLowerCase()}"`);
    }
  });

  // Release 9, part 9c (L5): the gap is a cell of its own (264 + 24 + 264), so stacked sides share their left edge.
  it('draws two columns as two inline-block cells of 264 px with a 24 px gap cell between, that may wrap, pictures at most 264 px', async () => {
    const { html } = await renderEmail(AURORA, content([{ kind: 'columns', left: FULL_LEFT, right: FULL_RIGHT }]), LINKS);
    const left = html.match(/<td[^>]*data-side="left"[^>]*>/)?.[0] ?? '';
    const right = html.match(/<td[^>]*data-side="right"[^>]*>/)?.[0] ?? '';
    for (const cell of [left, right]) {
      expect(cell).toContain('width="264"');
      expect(cell).toContain('valign="top"');
      expect(cell).toMatch(/display:inline-block;width:264px;max-width:100%;vertical-align:top/);
    }
    const gap = html.match(/<td[^>]*data-gap=""[^>]*>/)?.[0] ?? '';
    expect(gap).toContain('width="24"');
    expect(gap).toMatch(/display:inline-block;width:24px;max-width:100%;vertical-align:top;font-size:1px;line-height:1px/);
    expect(html.indexOf('data-side="left"')).toBeLessThan(html.indexOf('data-gap=""'));
    expect(html.indexOf('data-gap=""')).toBeLessThan(html.indexOf('data-side="right"'));
    // No side carries padding of its own: a stacked right side starts at the left side's edge.
    expect(html).not.toMatch(/padding:0 12px 0 0|padding:0 0 0 12px/);
    expect(html.match(/<img[^>]*izquierda\.png[^>]*>/)?.[0]).toMatch(/max-width:264px;height:auto" width="264"/);
    // Left side first: picture, text, button; then the right side.
    const order = ['Foto de la izquierda', 'Un título corto', 'Ver la izquierda', 'Foto de la derecha', 'antiguo', 'Ver la derecha'].map((word) => html.indexOf(word));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // On a background, the room inside the box is shared: 244 px each and the 24 px gap.
    const boxed = (await renderEmail(AURORA, content([{ kind: 'columns', left: FULL_LEFT, right: FULL_RIGHT, background: 'bosque' }]), LINKS)).html;
    expect(boxed.match(/<td[^>]*data-side="left"[^>]*>/)?.[0]).toContain('width="244"');
    expect(boxed.match(/<td[^>]*data-gap=""[^>]*>/)?.[0]).toContain('width="24"');
    expect(boxed).toContain('bgcolor="#0f3d2c"');
  });

  it('keeps an empty side as an empty cell, so the other side keeps its place', async () => {
    const { html } = await renderEmail(AURORA, content([{ kind: 'columns', left: {}, right: { text: 'Solo a la derecha.' } }]), LINKS);
    expect(html).toMatch(/data-side="left"[^>]*><table[^>]*><tbody><tr><td><\/td>/);
    expect(html).toContain('Solo a la derecha.');
  });

  // Release 9, part 9c (L6): the line stands out at 3 to 1 on the sheet; AURORA's pale rule colour does not, so
  // the divider takes its quieter text colour (the footer's border keeps the rule colour).
  it('draws a divider in a brand colour that stands out on the sheet, and spacers at 16, 32 and 64 px', async () => {
    const { html } = await renderEmail(AURORA, content([{ kind: 'divider' }, ...SPACER_HEIGHTS.map((height) => ({ kind: 'spacer', height }))]), LINKS);
    const line = dividerColor(AURORA);
    expect(line).toBe(AURORA.mutedTextColor);
    expect(contrastRatio(line, AURORA.sheetBackgroundColor)).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
    expect(html).toMatch(new RegExp(`<td height="1" bgcolor="${line}" style="height:1px;line-height:1px;font-size:1px;background-color:${line}">`));
    expect(html).toContain(`border-top:1px solid ${AURORA.ruleColor}`);
    for (const px of [16, 32, 64]) expect(html).toContain(`<td height="${px}" style="height:${px}px;line-height:${px}px;font-size:1px">`);
  });

  it('draws a header picture the full width of the sheet, in a row of its own outside the side margins', async () => {
    const blocks = [{ kind: 'text', body: 'Antes.' }, { kind: 'header-picture', url: 'https://aurora.example.test/cabecera.png', description: 'Patio' }, { kind: 'text', body: 'Después.' }];
    const { html } = await renderEmail(AURORA, content(blocks), LINKS);
    const cell = html.match(/<td data-part="header-picture"[^>]*>(<img[^>]*>)<\/td>/);
    expect(cell?.[0]).toContain('padding:0');
    expect(cell?.[1]).toMatch(/width="600"/);
    expect(cell?.[1]).toMatch(/width:100%;max-width:600px;height:auto/);
    // The blocks around it sit in their own rows with the side margins: 32 above the first, 24 after the picture.
    const rows = html.match(/<td data-part="blocks"[^>]*>/g) ?? [];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('padding:32px 24px 0px 24px');
    expect(rows[1]).toContain('padding:24px 24px 8px 24px');
    expect(html.indexOf('Antes.')).toBeLessThan(html.indexOf('cabecera.png'));
    expect(html.indexOf('cabecera.png')).toBeLessThan(html.indexOf('Después.'));
  });

  it('draws a highlighted box as a cell with bgcolor and an accent rule on the left', async () => {
    const plain = (await renderEmail(AURORA, content([{ kind: 'highlight', body: 'Importante.' }]), LINKS)).html;
    // No background of its own: the page colour as a tint (everything readable on the sheet stays readable on it).
    expect(plain).toMatch(new RegExp(`<td bgcolor="${AURORA.pageBackgroundColor}" style="padding:20px 20px 4px 20px;background-color:${AURORA.pageBackgroundColor};border-left:4px solid ${AURORA.accentColor}">`));
    const boxed = (await renderEmail(AURORA, content([{ kind: 'highlight', body: 'Importante.', background: 'bosque' }]), LINKS)).html;
    expect(boxed).toContain('data-block="highlight" data-background="bosque"');
    expect(boxed).toMatch(/<td bgcolor="#0f3d2c" style="padding:20px 20px 4px 20px;background-color:#0f3d2c;border-left:4px solid #1a7f5a">/);
    // On an accent-coloured box, the rule takes the heading colour there instead.
    const onAccent = { ...AURORA, palette: [...AURORA.palette, { key: 'verde', label: 'Verde', value: AURORA.accentColor }] };
    const sameAsAccent = (await renderEmail(onAccent, content([{ kind: 'highlight', body: 'Importante.', background: 'verde' }]), LINKS)).html;
    expect(sameAsAccent).toContain(`border-left:4px solid ${readableOn(onAccent, 'verde')!.heading}`);
  });

  it('keeps the sheet when the page colour would not carry what reads on the sheet', async () => {
    const pale = { ...AURORA, pageBackgroundColor: '#9a9a9a' };
    const { html } = await renderEmail(pale, content([{ kind: 'highlight', body: 'Importante.' }]), LINKS);
    expect(html).toContain(`<td bgcolor="${AURORA.sheetBackgroundColor}" style="padding:20px 20px 4px 20px;background-color:${AURORA.sheetBackgroundColor};border-left:4px solid`);
  });

  it('draws text, headings and links on a background in the colours readableOn gives', async () => {
    const block = { kind: 'text', title: 'Título', body: RICH_SHORT, background: 'bosque' };
    const { html } = await renderEmail(AURORA, content([block]), LINKS);
    const there = readableOn(AURORA, 'bosque')!;
    expect(html).toContain('data-block="text" data-background="bosque"');
    expect(html).toContain('bgcolor="#0f3d2c"');
    expect(html).toMatch(new RegExp(`<h2[^>]*color:${there.heading}`));
    expect(html).toMatch(new RegExp(`<h3[^>]*color:${there.heading}`));
    expect(html).toMatch(new RegExp(`<a href="https://aurora.example.test/nota"[^>]*color:${there.link}`));
    // Old string bodies take the colours too.
    const old = (await renderEmail(AURORA, content([{ kind: 'text', body: 'Hola [aquí](https://aurora.example.test/x).', background: 'bosque' }]), LINKS)).html;
    expect(old).toMatch(new RegExp(`<p[^>]*color:${there.text}[^>]*>Hola <a href="https://aurora.example.test/x"[^>]*color:${there.link}`));
  });

  it('keeps the accent button where it stands out by 3 to 1, otherwise the contrasting form', async () => {
    // AURORA's accent against crema: 4.6 (kept); against bosque: 2.45 (contrasting form: crema on... the reverse).
    expect(buttonColors(AURORA, null)).toEqual({ fill: AURORA.accentColor, ink: AURORA.onAccentColor });
    expect(buttonColors(AURORA, 'crema')).toEqual({ fill: AURORA.accentColor, ink: AURORA.onAccentColor });
    const reverse = buttonColors(AURORA, 'bosque');
    expect(reverse).toEqual({ fill: readableOn(AURORA, 'bosque')!.text, ink: '#0f3d2c' });
    expect(isReadable(reverse.ink, reverse.fill)).toBe(true);
    const { html } = await renderEmail(AURORA, content([{ kind: 'button', label: 'Ir', link: 'https://aurora.example.test/', background: 'bosque' }]), LINKS);
    expect(html).toContain(`<td align="center" bgcolor="${reverse.fill}"`);
    expect(html).toMatch(new RegExp(`background-color:${reverse.fill};color:${reverse.ink}`));
    // A button inside a coloured two-column block follows the same rule.
    const cols = (await renderEmail(AURORA, content([{ kind: 'columns', left: { button: { label: 'Ir', link: 'https://aurora.example.test/' } }, right: {}, background: 'bosque' }]), LINKS)).html;
    expect(cols).toContain(`<td align="center" bgcolor="${reverse.fill}"`);
  });

  it('draws nothing of a block whose addresses are unsafe (even if it skipped the checks)', async () => {
    const unsafe = content([
      { kind: 'header-picture', url: 'javascript:alert(1)', description: 'x' },
      { kind: 'columns', left: { picture: { url: 'data:image/png;base64,AA', description: 'y' }, button: { label: 'Ir', link: 'javascript:alert(2)' } }, right: { text: 'Hola.' } },
    ]);
    // Release 9 (L7): renderEmail refuses it by itself; the drawing below it stays harmless all the same.
    await expect(renderEmail(AURORA, unsafe, LINKS)).rejects.toThrow(/^Contenido no válido: /);
    const { html, text } = await drawUnchecked(AURORA, unsafe, LINKS);
    expect(html).not.toMatch(/javascript:|data:image/);
    expect(text).not.toMatch(/javascript:|data:image|\[x\]|\[y\]/);
  });
});

describe('the plain text of the new blocks (B6)', () => {
  it('reads two columns left side then right side; pictures give their description, buttons and links their destination; spacers, dividers and backgrounds leave nothing', () => {
    expect(renderText(AURORA, BLOCKS_CONTENT, {})).toBe(
      [
        '[Patio del colegio]',
        '',
        'Un título',
        '',
        'Un título corto',
        '',
        'Lee la nota (https://aurora.example.test/nota).',
        '',
        '[Una foto] https://aurora.example.test/foto',
        '',
        'Inscribirse: https://aurora.example.test/inscripcion',
        '',
        '[Foto de la izquierda] https://aurora.example.test/izquierda',
        '',
        'Un título corto',
        '',
        'Lee la nota (https://aurora.example.test/nota).',
        '',
        'Ver la izquierda: https://aurora.example.test/boton-izquierda',
        '',
        '[Foto de la derecha] mailto:hola@aurora.example.test',
        '',
        'Texto antiguo con enlace (https://aurora.example.test/antiguo).',
        '',
        'Ver la derecha: https://aurora.example.test/boton-derecha',
        '',
        'Con color',
        '',
        '--',
        ...AURORA.footerLines,
        '',
      ].join('\n')
    );
  });

  it('leaves no empty lines for spacers and dividers, nor for an empty side', () => {
    const text = renderText(
      AURORA,
      content([
        { kind: 'text', body: 'Uno.' },
        { kind: 'spacer', height: 'large' },
        { kind: 'divider' },
        { kind: 'columns', left: {}, right: { text: 'Dos.' } },
        { kind: 'spacer', height: 'small' },
        { kind: 'text', body: 'Tres.', background: 'crema' },
      ]),
      {}
    );
    expect(text).toBe(['Uno.', '', 'Dos.', '', 'Tres.', '', '--', ...AURORA.footerLines, ''].join('\n'));
    expect(text).not.toMatch(/\n\n\n/);
  });
});

describe('saving the new blocks', () => {
  it('keeps every kind with every optional field exactly, and drops nothing a valid block holds', () => {
    expect(cleanBlocks(ALL_KINDS)).toEqual(ALL_KINDS);
    expect(cleanBlocks(MINIMAL_KINDS)).toEqual(MINIMAL_KINDS);
    const saved = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks: ALL_KINDS, listIds: [] }, AURORA);
    expect(saved.ok).toBe(true);
    if (saved.ok) expect(saved.input.blocks).toEqual(ALL_KINDS);
  });

  it('trims addresses and labels, drops a null background and an empty side link', () => {
    const saved = cleanBlocks([
      { kind: 'columns', left: { picture: { url: ' https://aurora.example.test/a.png ', description: ' Foto ', link: ' ' } }, right: {}, background: null },
      { kind: 'header-picture', url: ' https://aurora.example.test/c.png ', description: ' Patio ' },
      { kind: 'text', body: 'Hola.', background: null },
    ] as Block[]);
    expect(saved).toEqual([
      { kind: 'columns', left: { picture: { url: 'https://aurora.example.test/a.png', description: 'Foto' } }, right: {} },
      { kind: 'header-picture', url: 'https://aurora.example.test/c.png', description: 'Patio' },
      { kind: 'text', body: 'Hola.' },
    ]);
  });

  it('refuses an unknown kind instead of turning it into a button', () => {
    expect(cleanBlocks([{ kind: 'video', label: 'x', link: 'https://aurora.example.test/' } as unknown as Block])).toBeNull();
    expect(cleanBlocks([{ kind: 'video' } as unknown as Block])).toBeNull();
    expect(cleanBlocks([null as unknown as Block])).toBeNull();
    const refused = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks: [{ kind: 'video' }], listIds: [] }, AURORA);
    expect(refused.ok).toBe(false);
  });

  it('refuses on save what the checks refuse (unknown key, columns in columns, unreadable mark)', () => {
    for (const blocks of [
      [{ kind: 'divider', html: '<hr>' }],
      [{ kind: 'columns', left: [{ kind: 'columns', left: {}, right: {} }], right: {} }],
      [{ kind: 'text', body: richWithColor('crema'), background: 'crema' }],
    ]) {
      const result = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks, listIds: [] }, AURORA);
      expect(result.ok, JSON.stringify(blocks)).toBe(false);
    }
  });
});

describe('a second brand draws the same blocks in its own colours', () => {
  it('uses only the brand’s colours', async () => {
    // The old picture block is left out: its link is React Email's Link, which carries a colour of its own
    // (`#067df7`) since release 3; the new blocks draw their linked pictures with a plain link.
    const blocks = ALL_KINDS.filter((block) => block.kind !== 'picture').map((block) => ('background' in block && block.background ? { ...block, background: block.background === 'bosque' ? 'night' : 'mist' } : block));
    const fixed = blocks.map((block) => (block.kind === 'highlight' ? { ...block, body: richWithColor('mist') } : block));
    expect(validateBlocks(fixed, BOREAL)).toEqual([]);
    const { html } = await renderEmail(BOREAL, content(fixed), LINKS);
    const colours = new Set((html.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((c) => c.toLowerCase()));
    const allowed = new Set(
      [
        BOREAL.accentColor,
        BOREAL.onAccentColor,
        BOREAL.headerBackgroundColor,
        BOREAL.textColor,
        BOREAL.headingColor,
        BOREAL.linkColor,
        // Release 9 (L6): the divider's line takes the quieter text colour when the rule colour is too pale.
        BOREAL.mutedTextColor,
        BOREAL.pageBackgroundColor,
        BOREAL.sheetBackgroundColor,
        BOREAL.ruleColor,
        BOREAL.footerBackgroundColor,
        BOREAL.footerTextColor,
        BOREAL.footerLinkColor,
        ...BOREAL.palette.map((entry) => entry.value),
      ].map((c) => c.toLowerCase())
    );
    for (const colour of colours) expect(allowed.has(colour), colour).toBe(true);
  });
});
