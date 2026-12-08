/**
 * Release 8, part 8d2: the two converters between the editor's document (TipTap's JSON) and the stored rich body
 * (point 3 of the brief). The round trip RichBody -> document -> RichBody is the identity for every formatting;
 * whatever a document holds (pasted content, unknown nodes and marks, HTML typed as text), only the rich body's
 * allowed keys leave `docToRich`, and every output passes `validateRichBody` with GENERA's brand. Invented text.
 */
import { describe, expect, it } from 'vitest';
import { asRich, COLOR_MARK, docToRich, emptyRich, hasText, richToDoc, SIZE_MARK, stripColors, type DocNode } from '../../components/correos/rich-convert';
import { editorBrand, textKeysFor } from '../../components/correos/editor-brand';
import { generaBrand } from '../../lib/correos-host/brand';
import { stringToRich } from '../../lib/correos/rich';
import { validateRichBody } from '../../lib/correos/validate';
import type { RichBody, RichInline, RichNode } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);
const SHEET_KEYS = textKeysFor(EDITOR_BRAND, null);

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string, marks: Partial<Omit<Extract<RichInline, { type: 'text' }>, 'type' | 'text'>> = {}): RichInline => ({ type: 'text', text: value, ...marks });
const BR: RichInline = { type: 'break' };

/** Every key that may appear anywhere in a rich body. */
const ALLOWED_KEYS = new Set(['format', 'version', 'nodes', 'type', 'align', 'content', 'level', 'items', 'text', 'bold', 'italic', 'link', 'color', 'size']);

function keysOf(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => keysOf(item, out));
  else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      out.add(key);
      keysOf(inner, out);
    }
  }
  return out;
}

function expectClean(body: RichBody, background: string | null = null) {
  for (const key of keysOf(body)) expect(ALLOWED_KEYS.has(key), `key ${key}`).toBe(true);
  const json = JSON.stringify(body);
  expect(json).not.toMatch(/\\n|\\r|[\u2028\u2029]/);
  if (body.nodes.length > 0) expect(validateRichBody(body, BRAND, { backgroundKey: background })).toEqual([]);
}

// A body with every formatting the editor offers.
const EVERYTHING: RichBody = rich(
  { type: 'heading', level: 2, content: [text('Un título grande')] },
  { type: 'heading', level: 3, align: 'center', content: [text('Un título '), text('pequeño', { italic: true }), BR, text('en dos líneas')] },
  p(text('Normal, '), text('negrita', { bold: true }), text(', '), text('cursiva', { italic: true }), text(' y '), text('ambas', { bold: true, italic: true })),
  { type: 'paragraph', align: 'center', content: [text('Pequeño', { size: 'small' }), text(' normal explícito', { size: 'normal' }), text(' grande', { size: 'large' })] },
  { type: 'paragraph', align: 'left', content: [text('Izquierda explícita')] },
  p(),
  p(text('Un '), text('enlace', { link: 'https://example.test/a' }), text(' y un '), text('correo', { link: 'mailto:hola@example.test' }), text('.')),
  p(text('Color ', { color: 'azul' }), text('ocre', { color: 'ocre', bold: true, link: 'https://example.test/b', size: 'large' })),
  { type: 'list', items: [[text('uno')], [text('dos', { bold: true }), BR, text('segunda línea')], []] },
  p(text('<b>hola</b> <script>alert(1)</script> <img onerror=x>'))
);

describe('round trip: RichBody -> document -> RichBody is the identity', () => {
  it('every formatting comes back the same', () => {
    expect(docToRich(richToDoc(EVERYTHING), { colors: SHEET_KEYS })).toEqual(EVERYTHING);
    expectClean(EVERYTHING);
  });

  it('old symbol bodies, once opened (stringToRich), round trip too', () => {
    for (const old of ['Un **texto** con [enlace](https://example.test/a)\n\n- uno\n- dos', 'línea\nsegunda línea', '**[todo](https://example.test/x)**']) {
      const opened = stringToRich(old);
      expect(docToRich(richToDoc(opened), { colors: SHEET_KEYS })).toEqual(opened);
    }
  });

  it('an empty body is one empty line in the editor and empty again after', () => {
    expect(richToDoc(emptyRich())).toEqual({ type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: null } }] });
    expect(docToRich(richToDoc(emptyRich()))).toEqual(emptyRich());
  });

  it('the document holds the marks the editor uses', () => {
    const doc = richToDoc(rich(p(text('x', { bold: true, italic: true, link: 'https://example.test/', size: 'small', color: 'azul' }))));
    expect(doc.content?.[0].content?.[0].marks).toEqual([
      { type: 'bold' },
      { type: 'italic' },
      { type: 'link', attrs: { href: 'https://example.test/' } },
      { type: SIZE_MARK, attrs: { size: 'small' } },
      { type: COLOR_MARK, attrs: { key: 'azul' } },
    ]);
  });
});

describe('docToRich: exact, and nothing but the allowed keys', () => {
  it('a hard break is a break; a line break typed inside a text becomes one too', () => {
    const doc: DocNode = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a\nb\r\nc\u2028d' }, { type: 'hardBreak' }, { type: 'text', text: 'e' }] }] };
    const out = docToRich(doc);
    expect(out).toEqual(rich(p(text('a'), BR, text('b'), BR, text('c'), BR, text('d'), BR, text('e'))));
    expectClean(out);
  });

  it('no size inside a heading', () => {
    const doc: DocNode = { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'T', marks: [{ type: SIZE_MARK, attrs: { size: 'large' } }, { type: 'bold' }] }] }] };
    const out = docToRich(doc);
    expect(out).toEqual(rich({ type: 'heading', level: 2, content: [text('T', { bold: true })] }));
    expectClean(out);
  });

  it('neighbouring runs with the same marks are merged; empty runs dropped', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ho', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'la', marks: [{ type: 'bold' }, { type: 'underline' }] },
            { type: 'text', text: '' },
            { type: 'text', text: ' mundo' },
            { type: 'text', text: '!' },
          ],
        },
      ],
    };
    expect(docToRich(doc)).toEqual(rich(p(text('Hola', { bold: true }), text(' mundo!'))));
  });

  it('empty lines between paragraphs are kept, those at the end dropped', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [{ type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }, { type: 'paragraph' }, { type: 'heading', attrs: { level: 3 } }, { type: 'paragraph' }],
    };
    const out = docToRich(doc);
    expect(out).toEqual(rich(p(), p(text('a')), p(), p(text('b'))));
    expectClean(out);
  });

  it('a link the server would refuse is dropped, its words kept', () => {
    const bad = ['javascript:alert(1)', 'data:text/html,x', '/relativa', 'https://', 'mailto:nadie', `https://example.test/${'a'.repeat(2100)}`, 'https://exa mple.test'];
    for (const href of bad) {
      const out = docToRich({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'clic', marks: [{ type: 'link', attrs: { href } }] }] }] });
      expect(out, href).toEqual(rich(p(text('clic'))));
    }
    const good = docToRich({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'clic', marks: [{ type: 'link', attrs: { href: 'HTTPS://Example.TEST/a b'.replace(' ', '') } }] }] }] });
    expect(good).toEqual(rich(p(text('clic', { link: 'https://example.test/ab' }))));
  });

  it('a colour is kept only when its key is in the list given (readable on the block background)', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: COLOR_MARK, attrs: { key: 'azul' } }] }, { type: 'text', text: 'b', marks: [{ type: COLOR_MARK, attrs: { key: '#ff0000' } }] }, { type: 'text', text: 'c', marks: [{ type: COLOR_MARK, attrs: { key: 'dorado' } }] }] }],
    };
    expect(docToRich(doc)).toEqual(rich(p(text('abc'))));
    const sheet = docToRich(doc, { colors: SHEET_KEYS });
    expect(sheet).toEqual(rich(p(text('a', { color: 'azul' }), text('bc'))));
    expectClean(sheet);
    const onBlue = docToRich(doc, { colors: textKeysFor(EDITOR_BRAND, 'azul') });
    expect(onBlue).toEqual(rich(p(text('ab'), text('c', { color: 'dorado' }))));
    expectClean(onBlue, 'azul');
  });

  it('a hostile document: unknown nodes, marks and attributes are stripped to what is allowed', () => {
    const doc = {
      type: 'doc',
      attrs: { evil: true },
      content: [
        { type: 'heading', attrs: { level: 1, textAlign: 'right', onclick: 'x' }, content: [{ type: 'text', text: 'Nivel uno', marks: [{ type: 'textStyle', attrs: { color: '#f00', fontFamily: 'Comic' } }] }] },
        { type: 'heading', attrs: { level: 2, textAlign: 'justify' }, content: [{ type: 'text', text: 'Dos' }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cita', marks: [{ type: 'strike' }, { type: 'code' }, { type: 'highlight', attrs: { color: 'red' } }] }] }] },
        { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'línea 1\nlínea 2' }] },
        { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'uno' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'anidado' }] }] }] }] }] },
        { type: 'horizontalRule' },
        { type: 'image', attrs: { src: 'https://example.test/x.png', onerror: 'alert(1)' } },
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'celda' }] }] }] }] },
        { type: 'paragraph', attrs: { textAlign: 'center', class: 'x', style: 'color:red' }, content: [{ type: 'mention', attrs: { id: 'u1', label: 'Alguien' } }, { type: 'text', text: 'texto', marks: [{ type: 'bold', attrs: { style: 'x' } }, { type: SIZE_MARK, attrs: { size: 'gigante' } }, { type: COLOR_MARK, attrs: { key: 'azul', value: '#000' } }, { type: 'link', attrs: { href: 'https://example.test/ok', target: '_blank', onclick: 'x' } }] }] },
        'una cadena suelta',
        null,
        { type: 'paragraph', content: [{ type: 'text', text: 42 }, { type: 'text' }, { type: 'text', text: 'fin', extra: true }] },
      ],
    };
    const out = docToRich(doc, { colors: SHEET_KEYS });
    expectClean(out);
    expect(out).toEqual(
      rich(
        p(text('Nivel uno')),
        { type: 'heading', level: 2, content: [text('Dos')] },
        p(text('Cita')),
        p(text('línea 1'), BR, text('línea 2')),
        { type: 'list', items: [[text('uno')], [text('anidado')]] },
        p(text('celda')),
        { type: 'paragraph', align: 'center', content: [text('texto', { bold: true, link: 'https://example.test/ok', color: 'azul' })] },
        p(text('fin'))
      )
    );
  });

  it('pasted HTML typed as text stays text, never markup', () => {
    const out = docToRich({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '<b>hola</b><script>x</script>' }] }] });
    expect(out).toEqual(rich(p(text('<b>hola</b><script>x</script>'))));
    expectClean(out);
  });

  it('not a document at all: an empty body', () => {
    for (const value of [null, undefined, 'texto', 42, [], { content: 'x' }]) expect(docToRich(value)).toEqual(emptyRich());
  });
});

describe('helpers', () => {
  it('asRich opens an old string formatted and keeps a rich body as it is', () => {
    expect(asRich('**hola**')).toEqual(stringToRich('**hola**'));
    expect(asRich(EVERYTHING)).toBe(EVERYTHING);
    expect(asRich(undefined)).toEqual(emptyRich());
  });

  it('hasText: visible words only', () => {
    expect(hasText(emptyRich())).toBe(false);
    expect(hasText(rich(p(), p(text('   '))))).toBe(false);
    expect(hasText(rich({ type: 'list', items: [[text(' x ')]] }))).toBe(true);
    expect(hasText('  ')).toBe(false);
    expect(hasText('x')).toBe(true);
  });

  it('stripColors removes the colours not in the list, merges what became equal, and counts', () => {
    const body = rich(p(text('a', { color: 'ocre' }), text('b'), text('c', { color: 'dorado' })), { type: 'list', items: [[text('d', { color: 'ocre' })]] });
    const out = stripColors(body, ['dorado']);
    expect(out.removed).toBe(2);
    expect(out.body).toEqual(rich(p(text('ab'), text('c', { color: 'dorado' })), { type: 'list', items: [[text('d')]] }));
    expect(stripColors(body, ['ocre', 'dorado'])).toEqual({ body, removed: 0 });
    expect(stripColors('**viejo**', [])).toEqual({ body: '**viejo**', removed: 0 });
  });
});

describe('the brand in the browser: palette and readable sets from the kit’s rules', () => {
  it('GENERA: every palette colour with its label and value; the sheet and each background with its readable keys', () => {
    expect(EDITOR_BRAND.colors.map((entry) => entry.key)).toEqual(BRAND.palette.map((entry) => entry.key));
    expect(EDITOR_BRAND.colors[0]).toEqual({ key: 'azul', label: 'Azul', value: '#00365b' });
    expect(SHEET_KEYS).toEqual(['azul', 'azul-profundo', 'ocre', 'tinta']);
    expect(textKeysFor(EDITOR_BRAND, 'azul')).toEqual(expect.arrayContaining(['dorado', 'papel', 'blanco']));
    expect(textKeysFor(EDITOR_BRAND, 'azul')).not.toContain('azul');
    expect(textKeysFor(null, null)).toEqual([]);
    // Every background offered is one the server accepts; every readable key passes its check there.
    for (const key of EDITOR_BRAND.backgrounds) {
      for (const color of textKeysFor(EDITOR_BRAND, key)) {
        expect(validateRichBody(rich(p(text('x', { color }))), BRAND, { backgroundKey: key }), `${color} on ${key}`).toEqual([]);
      }
    }
    // The values travel as JSON (getServerSideProps).
    expect(JSON.parse(JSON.stringify(EDITOR_BRAND))).toEqual(EDITOR_BRAND);
  });
});
