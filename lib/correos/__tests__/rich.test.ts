// @vitest-environment node
// Release 8, part 8b: the rich body of a text block. Its check (an allow-list, value by value), its drawing in
// HTML and in plain text, keeping it on save, and turning an old symbol-markup body into it. Invented data.
import { describe, expect, it } from 'vitest';
import { parseCampaignInput } from '../campaigns';
import { bodyToText, parseBody } from '../markup';
import {
  cleanRichBody,
  isRichBody,
  MAX_RICH_CHARACTERS,
  MAX_RICH_LINK_LENGTH,
  MAX_RICH_LIST_ITEMS,
  MAX_RICH_NODES,
  MAX_RICH_RUNS,
  RICH_ALIGNS,
  RICH_SIZES,
  richToText,
  stringToRich,
  textBodyToText,
} from '../rich';
import { renderEmail, renderText } from '../template';
import type { Brand, EmailContent, RichBody, RichInline, RichNode } from '../types';
import { validateBlocks, validateContent, validateRichBody, validateTextBody } from '../validate';
import { AURORA } from './fixtures';
import { OLD_BODY_CONTENT } from './pins/old-body-content';
import { RICH_ALL, RICH_ALL_TEXT, RICH_CONTENT } from './rich-fixtures';
import { drawUnchecked } from './draw-unchecked';

const rich = (nodes: unknown[]): RichBody => ({ format: 'rich', version: 1, nodes }) as RichBody;
const para = (content: unknown[], extra: Record<string, unknown> = {}) => ({ type: 'paragraph', content, ...extra });
const run = (text: string, marks: Record<string, unknown> = {}) => ({ type: 'text', text, ...marks });
const email = (body: unknown): EmailContent => ({ subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body } as never] });

/** What must never be in the drawn HTML, whatever a body holds. */
function expectHarmless(html: string) {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i); // no event handler attribute in any tag
  expect(html).not.toMatch(/<b>/i);
  expect(html).not.toMatch(/<img[^>]*src="x"/i);
  expect(html).not.toMatch(/(href|src)="(?!https?:\/\/|mailto:)/i);
  expect(html).not.toMatch(/javascript:|data:text/i);
  expect(html).not.toMatch(/color:\s*(#ff0000|red)\b/i);
  expect(html).not.toMatch(/align="(right|justify)"|text-align:(right|justify)/i);
  expect(html).not.toMatch(/font-size:(40px|huge)/i);
  expect(html).not.toMatch(/<h[14]/i);
}

describe('the shape', () => {
  it('a rich body is told apart from a string and from other objects', () => {
    expect(isRichBody(RICH_ALL)).toBe(true);
    expect(isRichBody('**hola**')).toBe(false);
    expect(isRichBody({ format: 'html', html: '<b>x</b>' })).toBe(false);
    expect(isRichBody([RICH_ALL])).toBe(false);
    expect(isRichBody(null)).toBe(false);
  });

  it('the sizes and alignments are exactly the allowed ones', () => {
    expect(RICH_SIZES).toEqual(['small', 'normal', 'large']);
    expect(RICH_ALIGNS).toEqual(['left', 'center']);
  });
});

describe('validation: what is allowed', () => {
  it('a body with every formatting passes with the brand', () => {
    expect(validateRichBody(RICH_ALL, AURORA)).toEqual([]);
    expect(validateContent(RICH_CONTENT, AURORA)).toEqual([]);
  });

  it('without a brand a colour mark is refused, the rest is not', () => {
    expect(validateContent(RICH_CONTENT, null)).toEqual(['El bloque 1 (texto) usa un color que no está en la lista de colores de la marca.']);
    expect(validateRichBody(rich([para([run('hola', { bold: true, size: 'large', link: 'https://example.test/' })])]), null)).toEqual([]);
  });

  it('old string bodies stay valid with or without a brand', () => {
    expect(validateContent(OLD_BODY_CONTENT, null)).toEqual([]);
    expect(validateContent(OLD_BODY_CONTENT, AURORA)).toEqual([]);
    expect(validateBlocks([{ kind: 'text', body: '  ' }], AURORA)).toEqual(['El bloque 1 (texto) no tiene texto.']);
  });

  it('a colour must be readable on the background the text sits on (the sheet by default)', () => {
    const body = rich([para([run('hola', { color: 'crema' })])]);
    expect(validateRichBody(body, AURORA)).toEqual(['El texto usa el color «Crema», que no se lee sobre su fondo (contraste menor que 4,5 a 1).']);
    // On the dark "bosque" background, crema reads and bosque does not.
    expect(validateRichBody(body, AURORA, { backgroundKey: 'bosque' })).toEqual([]);
    expect(validateRichBody(rich([para([run('hola', { color: 'bosque' })])]), AURORA, { backgroundKey: 'bosque' })).toHaveLength(1);
  });

  it('a mailto link is allowed, as in text blocks today', () => {
    expect(validateRichBody(rich([para([run('escríbenos', { link: 'mailto:alguien@example.test' })])]), AURORA)).toEqual([]);
  });

  it('typed HTML in text is text: it is allowed, and drawn as the typed characters', async () => {
    const typed = '<b>hola</b> <script>alert(1)</script> <img src=x onerror=alert(1)>';
    const content = email(rich([para([run(typed)])]));
    expect(validateContent(content, AURORA)).toEqual([]);
    const { html, text } = await renderEmail(AURORA, content);
    expectHarmless(html);
    expect(html).toContain('&lt;b&gt;hola&lt;/b&gt; &lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=x onerror=alert(1)&gt;');
    expect(text).toContain(typed);
  });
});

/** Each case: a hostile body, refused by validation AND harmless if drawn anyway. */
const big = (n: number, make: (i: number) => unknown) => Array.from({ length: n }, (_, i) => make(i));
const HOSTILE: Array<[string, unknown, string]> = [
  ['a javascript: link', rich([para([run('x', { link: 'javascript:alert(1)' })])]), 'enlace'],
  ['a JavaScript: link with spaces', rich([para([run('x', { link: ' JaVaScript:alert(1)' })])]), 'enlace'],
  ['a data: link', rich([para([run('x', { link: 'data:text/html,<script>alert(1)</script>' })])]), 'enlace'],
  ['a relative link', rich([para([run('x', { link: '/admin' })])]), 'enlace'],
  ['a protocol-relative link', rich([para([run('x', { link: '//evil.example.test/' })])]), 'enlace'],
  ['a link that is not text', rich([para([run('x', { link: { href: 'https://example.test' } })])]), 'enlace'],
  ['a link over the length ceiling', rich([para([run('x', { link: `https://example.test/${'a'.repeat(MAX_RICH_LINK_LENGTH)}` })])]), 'enlace'],
  ['an unknown node type', rich([{ type: 'html', content: [run('<b>x</b>')] }]), 'parte'],
  ['an image node', rich([{ type: 'image', src: 'x', onerror: 'alert(1)' }]), 'parte'],
  ['an unknown mark', rich([para([run('x', { underline: true })])]), 'formato de letra'],
  ['a style mark', rich([para([run('x', { style: 'color:red' })])]), 'formato de letra'],
  ['an href mark', rich([para([run('x', { href: 'javascript:alert(1)' })])]), 'formato de letra'],
  ['an unknown key on the body', { ...rich([para([run('x')])]), html: '<b>x</b>' }, 'formato que no se reconoce'],
  ['an unknown key on a paragraph', rich([para([run('x')], { onclick: 'alert(1)' })]), 'dato de formato'],
  ['an unknown key on a break', rich([para([run('x'), { type: 'break', text: '<script>' }])]), 'dato de formato'],
  ['a __proto__ key from JSON', JSON.parse('{"format":"rich","version":1,"nodes":[{"type":"paragraph","content":[{"type":"text","text":"x","__proto__":{"bold":true}}]}]}'), 'formato de letra'],
  ['a colour value #ff0000', rich([para([run('x', { color: '#ff0000' })])]), 'color'],
  ['a colour value red', rich([para([run('x', { color: 'red' })])]), 'color'],
  ['a colour key not in the palette', rich([para([run('x', { color: 'azul' })])]), 'color'],
  ['a colour key unreadable on the sheet', rich([para([run('x', { color: 'crema' })])]), 'no se lee'],
  ['an unknown size', rich([para([run('x', { size: 'huge' })])]), 'tamaño'],
  ['a size in pixels', rich([para([run('x', { size: '40px' })])]), 'tamaño'],
  ['a size inside a heading', rich([{ type: 'heading', level: 2, content: [run('x', { size: 'large' })] }]), 'tamaño'],
  ['an unknown alignment', rich([para([run('x')], { align: 'right' })]), 'alineación'],
  ['a justified alignment', rich([para([run('x')], { align: 'justify' })]), 'alineación'],
  ['a heading of level 1', rich([{ type: 'heading', level: 1, content: [run('x')] }]), 'título'],
  ['a heading of level 4', rich([{ type: 'heading', level: 4, content: [run('x')] }]), 'título'],
  ['bold that is not true or false', rich([para([run('x', { bold: 'sí' })])]), 'negrita'],
  ['text that is not text', rich([para([{ type: 'text', text: { $$typeof: 'react.element' } }])]), 'no es texto'],
  ['a line break typed inside a run', rich([para([run('una\nlínea')])]), 'salto de línea'],
  ['too many nodes', rich(big(MAX_RICH_NODES + 1, () => para([run('x')]))), 'más de'],
  ['too many runs', rich([para(big(MAX_RICH_RUNS + 1, () => run('x')))]), 'más de'],
  ['too many characters', rich([para([run('x'.repeat(MAX_RICH_CHARACTERS + 1))])]), 'caracteres'],
  ['too many characters across nodes', rich(big(3, () => para([run('x'.repeat(Math.ceil(MAX_RICH_CHARACTERS / 2)))]))), 'caracteres'],
  ['too many list items', rich([{ type: 'list', items: big(MAX_RICH_LIST_ITEMS + 1, () => [run('x')]) }]), 'puntos'],
  ['an empty list', rich([{ type: 'list', items: [] }]), 'lista sin puntos'],
  ['a list nested in a list', rich([{ type: 'list', items: [[{ type: 'list', items: [[run('x')]] }]] }]), 'no es texto'],
  ['a paragraph where inline content belongs', rich([para([para([run('x')])])]), 'no es texto'],
  ['a list item that is a run, not inline content', rich([{ type: 'list', items: [run('x')] }]), 'sin texto reconocible'],
  ['content that is HTML', rich([para('<p>hola</p>' as never)]), 'sin texto reconocible'],
  ['nodes that are an HTML string', { format: 'rich', version: 1, nodes: '<p>hola</p>' }, 'formato que no se reconoce'],
  ['a node that is an HTML string', rich(['<p onclick="x">hola</p>']), 'parte'],
  ['another version', { format: 'rich', version: 2, nodes: [para([run('x')])] }, 'formato que no se reconoce'],
  ['an HTML document as an object', { format: 'html', html: '<b>hola</b><script>alert(1)</script>' }, 'formato que no se reconoce'],
  ['an array', [para([run('x')])], 'formato que no se reconoce'],
  ['a number', 42, 'formato que no se reconoce'],
  ['no nodes', rich([]), 'no tiene texto'],
  ['only spaces', rich([para([run('   ')]), { type: 'list', items: [[run(' ')]] }]), 'no tiene texto'],
  ['only empty paragraphs', rich([para([]), para([{ type: 'break' }])]), 'no tiene texto'],
];

describe('validation: hostile bodies are refused, and harmless if drawn anyway', () => {
  it.each(HOSTILE)('%s', async (_name, body, fragment) => {
    const errors = validateContent(email(body), AURORA);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^El bloque 1 \(texto\) /);
    expect(errors[0]).toContain(fragment);
    // Release 9 (L7): the drawing function refuses it by itself.
    await expect(renderEmail(AURORA, email(body))).rejects.toThrow(/^Contenido no válido: El bloque 1 \(texto\) /);
    // Drawn without the check (as if a path forgot it): nothing hostile reaches the HTML or the text.
    const { html, text } = await drawUnchecked(AURORA, email(body));
    expectHarmless(html);
    expect(text).not.toMatch(/javascript:|data:text/i);
  });

  it('a string that is HTML or looks like a tree is an old body: valid, and drawn as the typed characters', async () => {
    for (const body of ['<p onclick="alert(1)">hola</p><script>alert(1)</script>', JSON.stringify(rich([para([run('<b>x</b>')])]))]) {
      expect(validateTextBody(body, AURORA)).toEqual([]);
      const { html } = await renderEmail(AURORA, email(body));
      expectHarmless(html);
      expect(html).toContain('&lt;');
    }
  });

  it('stops at the ceilings without walking the rest', () => {
    const huge = rich(big(MAX_RICH_NODES * 50, () => para(big(MAX_RICH_RUNS, () => run('x')))));
    const started = Date.now();
    expect(validateRichBody(huge, AURORA)).toEqual([`El texto tiene más de ${MAX_RICH_NODES} párrafos, títulos o listas.`]);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('the ceilings themselves are allowed', () => {
    const atRuns = rich([para(big(MAX_RICH_RUNS, () => run('x')))]);
    expect(validateRichBody(atRuns, AURORA)).toEqual([]);
    const atItems = rich([{ type: 'list', items: big(MAX_RICH_LIST_ITEMS, () => [run('x')]) }]);
    expect(validateRichBody(atItems, AURORA)).toEqual([]);
    expect(validateRichBody(rich([para([run('x'.repeat(MAX_RICH_CHARACTERS))])]), AURORA)).toEqual([]);
  });
});

describe('drawing: every formatting in HTML', () => {
  const blocksOf = async (body: RichBody, brand: Brand = AURORA) => {
    const { html } = await renderEmail(brand, email(body));
    const match = /data-part="blocks"[^>]*>([\s\S]*?)<\/td>\s*<\/tr>\s*<tr>\s*<td[^>]*data-part="footer"/.exec(html);
    return match ? match[1] : html;
  };

  it('bold, italic, both', async () => {
    const html = await blocksOf(rich([para([run('n', { bold: true }), run('c', { italic: true }), run('a', { bold: true, italic: true })])]));
    expect(html).toContain('<strong style="font-weight:700">n</strong>');
    expect(html).toContain('<em style="font-style:italic">c</em>');
    expect(html).toContain('<strong style="font-weight:700"><em style="font-style:italic">a</em></strong>');
  });

  it('headings in two sizes, in the heading colour, a colour mark wins', async () => {
    const html = await blocksOf(rich([
      { type: 'heading', level: 2, content: [run('Grande')] },
      { type: 'heading', level: 3, content: [run('Chico '), run('arcilla', { color: 'arcilla' })] },
    ]));
    expect(html).toMatch(/<h2 align="left" style="[^"]*font-size:24px;line-height:32px;color:#1a4d3a;font-weight:700[^"]*">Grande<\/h2>/);
    expect(html).toMatch(/<h3 align="left" style="[^"]*font-size:20px;line-height:28px;color:#1a4d3a;font-weight:700[^"]*">Chico <span style="color:#9c4a1f">arcilla<\/span><\/h3>/);
  });

  it('three text sizes, in pixels', async () => {
    const html = await blocksOf(rich([para([run('s', { size: 'small' }), run('n', { size: 'normal' }), run('l', { size: 'large' })])]));
    expect(html).toContain('<span style="font-size:14px;line-height:20px">s</span>');
    expect(html).toContain('<span style="font-size:20px;line-height:28px">l</span>');
    expect(html).not.toMatch(/<span[^>]*>n<\/span>/);
    expect(html).not.toMatch(/rem\b/);
  });

  it('left and centred, as style and as attribute', async () => {
    const html = await blocksOf(rich([para([run('i')]), para([run('c')], { align: 'center' }), { type: 'heading', level: 2, align: 'center', content: [run('t')] }]));
    expect(html).toMatch(/<p align="left" style="[^"]*text-align:left">i<\/p>/);
    expect(html).toMatch(/<p align="center" style="[^"]*text-align:center">c<\/p>/);
    expect(html).toMatch(/<h2 align="center" style="[^"]*text-align:center">t<\/h2>/);
  });

  it('bullets, line breaks', async () => {
    const html = await blocksOf(rich([{ type: 'list', items: [[run('uno')], [run('dos'), { type: 'break' }, run('tres')]] }]));
    expect(html).toMatch(/<ul style="[^"]*padding:0 0 0 24px"><li style="[^"]*">uno<\/li><li style="[^"]*">dos<br\/>tres<\/li><\/ul>/);
  });

  it('links in the link colour, one link across runs, a colour mark wins, mailto kept', async () => {
    const html = await blocksOf(rich([para([
      run('nuestra ', { link: 'https://example.test/n' }),
      run('página', { link: 'https://example.test/n', bold: true }),
      run(' y '),
      run('arcilla', { link: 'https://example.test/a', color: 'arcilla' }),
      run(' y '),
      run('correo', { link: 'mailto:alguien@example.test' }),
    ])]));
    expect(html).toContain('<a href="https://example.test/n" target="_blank" style="color:#14664a;text-decoration:underline">nuestra <strong style="font-weight:700">página</strong></a>');
    expect(html).toContain('<a href="https://example.test/a" target="_blank" style="color:#9c4a1f;text-decoration:underline"><span style="color:#9c4a1f">arcilla</span></a>');
    expect(html).toContain('<a href="mailto:alguien@example.test"');
    expect(html.match(/<a /g)).toHaveLength(3);
  });

  it('a colour mark draws the palette value, never the key', async () => {
    const html = await blocksOf(rich([para([run('verde', { color: 'bosque' })])]));
    expect(html).toContain('<span style="color:#0f3d2c">verde</span>');
    expect(html).not.toContain('bosque');
  });

  it('the whole sample, in the frame, with the title', async () => {
    const { html } = await renderEmail(AURORA, RICH_CONTENT);
    expectHarmless(html.replace(/<img[^>]*data-part[^>]*>/g, ''));
    expect(html).toContain('data-block="text"');
    expect(html).toContain('>Un bloque con formato</h2>');
    expect(html).not.toMatch(/rem\b|display:\s*(flex|grid)/);
  });
});

describe('drawing: every formatting in plain text', () => {
  it('paragraphs, headings on their own lines, bullets as lines, links with their destination', () => {
    expect(richToText(RICH_ALL)).toBe(RICH_ALL_TEXT);
  });

  it('renderText puts the title, the body and the untouched footer', () => {
    const text = renderText(AURORA, RICH_CONTENT, { unsubscribeUrl: 'https://aurora.example.test/baja?t=x' });
    expect(text).toBe(
      `Un bloque con formato\n\n${RICH_ALL_TEXT}\n\nInscribirse: https://aurora.example.test/inscripcion\n\n--\n` +
        'Corporación Educacional Aurora\nLínea de prueba: dirección inventada\nDarse de baja: https://aurora.example.test/baja?t=x\n'
    );
  });

  it('a link whose words are its destination is written once; a mailto without its prefix', () => {
    expect(richToText(rich([para([run('https://example.test/', { link: 'https://example.test/' }), run(' y '), run('Ana', { link: 'mailto:ana@example.test' })])]))).toBe(
      'https://example.test/ y Ana (ana@example.test)'
    );
  });

  it('an unsafe link keeps only its words', () => {
    expect(richToText(rich([para([run('clic', { link: 'javascript:alert(1)' })])]))).toBe('clic');
  });

  it('empty paragraphs leave nothing', () => {
    expect(richToText(rich([para([run('a')]), para([]), para([run('b')])]))).toBe('a\n\nb');
  });
});

describe('old to new', () => {
  const OLD = (OLD_BODY_CONTENT.blocks[0] as { body: string }).body;
  const visible = (html: string) =>
    html
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
  const bullets = (html: string) => [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => visible(m[1]));
  const bolds = (html: string) => [...html.matchAll(/<strong[^>]*>([\s\S]*?)<\/strong>/g)].map((m) => visible(m[1]));

  it('the converted tree is valid without a palette and keeps paragraphs, line breaks, bold, links and bullets', () => {
    const converted = stringToRich(OLD);
    expect(validateRichBody(converted, null)).toEqual([]);
    expect(converted.nodes.map((n: RichNode) => n.type)).toEqual(['paragraph', 'paragraph', 'list', 'paragraph', 'paragraph']);
    expect(converted.nodes[0]).toEqual(
      para([run('Hola a '), run('todas y todos', { bold: true }), run('.'), { type: 'break' }, run('Esta es una segunda línea del mismo párrafo.')])
    );
    const links = (converted.nodes[1] as { content: RichInline[] }).content.filter((r) => r.type === 'text' && r.link);
    expect(links).toEqual([
      run('nuestra ', { link: 'https://aurora.example.test/noticias?mes=12' }),
      run('página', { bold: true, link: 'https://aurora.example.test/noticias?mes=12' }),
      run('la secretaría', { link: 'mailto:secretaria@aurora.example.test' }),
      run('https://aurora.example.test/', { link: 'https://aurora.example.test/' }),
    ]);
  });

  it('drawing the converted tree gives the same visible text, links, bullets and bold as drawing the string', async () => {
    const converted: EmailContent = {
      ...OLD_BODY_CONTENT,
      blocks: OLD_BODY_CONTENT.blocks.map((block) => (block.kind === 'text' && typeof block.body === 'string' ? { ...block, body: stringToRich(block.body) } : block)),
    };
    const before = await renderEmail(AURORA, OLD_BODY_CONTENT);
    const after = await renderEmail(AURORA, converted);
    expect(visible(after.html)).toBe(visible(before.html));
    expect(hrefs(after.html)).toEqual(hrefs(before.html));
    expect(bullets(after.html)).toEqual(bullets(before.html));
    expect(bullets(after.html)).toHaveLength(3);
    expect(bolds(after.html)).toEqual(bolds(before.html));
    expect((after.html.match(/<br\/?>/g) ?? []).length).toBe((before.html.match(/<br\/?>/g) ?? []).length);
    expect(after.text).toBe(before.text);
  });

  it('the plain text of any body: old string as before, rich through richToText', () => {
    expect(textBodyToText(OLD)).toBe(bodyToText(parseBody(OLD)));
    expect(textBodyToText(stringToRich(OLD))).toBe(bodyToText(parseBody(OLD)));
    expect(textBodyToText(RICH_ALL)).toBe(RICH_ALL_TEXT);
  });
});

describe('saving keeps a rich body, with exactly the allowed keys', () => {
  it('cleanRichBody keeps everything allowed, unchanged', () => {
    expect(cleanRichBody(RICH_ALL)).toEqual(RICH_ALL);
    expect(cleanRichBody(stringToRich((OLD_BODY_CONTENT.blocks[0] as { body: string }).body))).toEqual(
      stringToRich((OLD_BODY_CONTENT.blocks[0] as { body: string }).body)
    );
  });

  it('cleanRichBody leaves out false marks and anything unknown', () => {
    const messy = { format: 'rich', version: 1, extra: 1, nodes: [{ type: 'paragraph', align: 'center', content: [{ type: 'text', text: 'x', bold: false, italic: true, weird: 1 }], other: 2 }] };
    expect(cleanRichBody(messy as never)).toEqual(rich([para([run('x', { italic: true })], { align: 'center' })]));
  });

  it('parseCampaignInput keeps a rich body in A and in B, and refuses a bad one', () => {
    const LIST = '22222222-2222-4222-8222-222222222222';
    const blocks = [{ kind: 'text', title: 'T', body: RICH_ALL }, { kind: 'text', body: 'viejo **texto**' }];
    const parsed = parseCampaignInput(
      { subject: 'A', previewLine: '', blocks, listIds: [LIST], abtestOn: true, subjectB: 'B', previewLineB: '', blocksB: [{ kind: 'text', body: RICH_ALL }], abtestShare: 10, abtestWaitHours: 4 },
      AURORA
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    expect(parsed.input.blocks).toEqual(blocks);
    expect(parsed.input.blocksB).toEqual([{ kind: 'text', body: RICH_ALL }]);

    const bad = parseCampaignInput({ subject: 'A', previewLine: '', blocks: [{ kind: 'text', body: rich([para([run('x', { color: 'red' })])]) }], listIds: [LIST] }, AURORA);
    expect(bad).toMatchObject({ ok: false, status: 422, message: 'El bloque 1 (texto) usa un color que no está en la lista de colores de la marca.' });
    const badB = parseCampaignInput(
      { subject: 'A', previewLine: '', blocks, listIds: [LIST], abtestOn: true, subjectB: 'B', previewLineB: '', blocksB: [{ kind: 'text', body: rich([para([run('x', { color: 'crema' })])]) }] },
      AURORA
    );
    expect(badB.ok).toBe(false);
  });
});

describe('the send path checks with the host brand', () => {
  it('a readable rich body is sent; an unreadable colour is refused at send time (content_invalid)', async () => {
    const { runCampaignEngine } = await import('../engine');
    const { FakeCampaignDb, fakeHost, people } = await import('./campaign-fakes');

    const good = new FakeCampaignDb();
    const sent = good.addSending(people(2));
    sent.content = { blocks: [{ kind: 'text', body: RICH_ALL }] };
    const okHost = fakeHost();
    await runCampaignEngine(good.client as any, okHost.host, { sleep: okHost.sleep });
    expect(okHost.calls).toHaveLength(1);
    expect(okHost.calls[0].messages[0].html).toContain('<span style="color:#0f3d2c">verde bosque</span>');

    const bad = new FakeCampaignDb();
    const refused = bad.addSending(people(2));
    refused.content = { blocks: [{ kind: 'text', body: rich([para([run('x', { color: 'crema' })])]) }] };
    const badHost = fakeHost();
    const summary = await runCampaignEngine(bad.client as any, badHost.host, { sleep: badHost.sleep });
    expect(badHost.calls).toEqual([]);
    expect(summary.refused).toBe(2);
    expect(bad.rpcs.find((r) => r.name === 'email_campaign_note')?.args.p_error).toBe('content_invalid');
  });
});
