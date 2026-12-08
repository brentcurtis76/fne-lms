// @vitest-environment jsdom
/**
 * Release 8, part 8c, on GENERA's side: every palette colour of GENERA's brand and of the kit's sample brand, as a
 * block background, carries text, headings and links (and a button) that read at 4.5 to 1 or better as drawn; and
 * the editor's converters carry every new kind through unchanged (B8: no kind turns into a button or loses a field).
 */
import { describe, expect, it } from 'vitest';
import { cleanBlocks, isReadable, renderEmail, validateBlocks, type Block, type Brand } from '../../lib/correos';
import { generaBrand } from '../../lib/correos-host/brand';
import { sampleBrand } from '../../kit/correos/host-sample/brand';
import { toEditorBlocks, toStoredBlocks, newBlock, BLOCK_KIND_WORDS } from '../../components/correos/campaign-screens';
import { BLOCK_KINDS } from '../../lib/correos/blocks';

const BASE = 'https://genera.example.test';

function body(link: string) {
  return {
    format: 'rich' as const,
    version: 1 as const,
    nodes: [
      { type: 'heading' as const, level: 2 as const, content: [{ type: 'text' as const, text: 'Un título grande' }] },
      { type: 'heading' as const, level: 3 as const, content: [{ type: 'text' as const, text: 'Un título chico' }] },
      { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Texto y ' }, { type: 'text' as const, text: 'un enlace', link }] },
      { type: 'list' as const, items: [[{ type: 'text' as const, text: 'Un punto' }]] },
    ],
  };
}

function blocksOn(key: string): Block[] {
  const link = `${BASE}/enlace`;
  return [
    { kind: 'text', title: 'Título del bloque', body: body(link), background: key },
    { kind: 'text', body: 'Texto **antiguo** con [enlace](https://genera.example.test/antiguo).', background: key },
    { kind: 'highlight', body: body(link), background: key },
    { kind: 'button', label: 'Un botón', link, background: key },
    {
      kind: 'columns',
      left: { text: body(link), button: { label: 'Izquierda', link } },
      right: { text: 'Derecha con [enlace](https://genera.example.test/d).' },
      background: key,
    },
  ];
}

function colorOf(element: Element): string | undefined {
  return /(?:^|;)\s*color:\s*(#[0-9a-fA-F]{6})/.exec(element.getAttribute('style') ?? '')?.[1];
}

const brands: Array<[string, Brand]> = [
  ['GENERA', generaBrand(BASE)],
  ['sample', sampleBrand(BASE)],
];

describe.each(brands)('%s brand: every palette colour as a block background', (_label, brand) => {
  it.each(brand.palette.map((entry) => [entry.key, entry.value]))('%s: drawn text, headings, links and buttons read at 4.5 to 1', async (key, value) => {
    const blocks = blocksOn(key);
    expect(validateBlocks(blocks, brand)).toEqual([]);
    const { html } = await renderEmail(brand, { subject: 'Prueba', previewLine: '', blocks }, {});
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const boxes = Array.from(doc.querySelectorAll(`[data-background="${key}"]`));
    expect(boxes).toHaveLength(blocks.length);
    let checked = 0;
    for (const box of boxes) {
      expect(box.querySelector(`td[bgcolor="${value}"]`), `${key} box`).not.toBeNull();
      for (const element of Array.from(box.querySelectorAll('p, h2, h3, ul, li, a'))) {
        const color = colorOf(element);
        expect(color, `${key} ${element.tagName} ${element.outerHTML.slice(0, 80)}`).toBeDefined();
        // A button's label sits on the button's own colour; everything else on the block background.
        const button = element.closest('td[align="center"][bgcolor]');
        const ground = button ? (button.getAttribute('bgcolor') as string) : value;
        expect(isReadable(color as string, ground), `${key} ${element.tagName}: ${color} on ${ground}`).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('the editor carries every kind through unchanged (B8)', () => {
  const ALL: Block[] = [
    { kind: 'header-picture', url: `${BASE}/cabecera.png`, description: 'Cabecera' },
    { kind: 'text', title: 'Título', body: body(`${BASE}/a`), background: 'azul' },
    { kind: 'text', body: 'Antiguo.' },
    { kind: 'picture', url: `${BASE}/foto.png`, description: 'Foto', link: `${BASE}/foto` },
    { kind: 'button', label: 'Ir', link: `${BASE}/ir`, background: 'papel' },
    {
      kind: 'columns',
      left: { picture: { url: `${BASE}/i.png`, description: 'Izquierda', link: `${BASE}/i` }, text: body(`${BASE}/b`), button: { label: 'Uno', link: `${BASE}/1` } },
      right: {},
      background: 'azul-profundo',
    },
    { kind: 'columns', left: {}, right: { text: 'Solo derecha.' } },
    { kind: 'divider' },
    { kind: 'spacer', height: 'small' },
    { kind: 'spacer', height: 'medium' },
    { kind: 'spacer', height: 'large' },
    { kind: 'highlight', body: 'Destacado.', background: 'dorado' },
    { kind: 'highlight', body: body(`${BASE}/c`) },
  ];

  it('toEditorBlocks then toStoredBlocks is the identity for every kind, and the server stores it unchanged', () => {
    const brand = generaBrand(BASE);
    expect(validateBlocks(ALL, brand)).toEqual([]);
    const editor = toEditorBlocks(ALL);
    expect(editor.map((block) => block.kind)).toEqual(ALL.map((block) => block.kind));
    const stored = toStoredBlocks(editor);
    expect(stored).toEqual(ALL);
    expect(cleanBlocks(stored)).toEqual(ALL);
    // Saved, reloaded and saved again: still the same.
    expect(toStoredBlocks(toEditorBlocks(cleanBlocks(stored) as Block[]))).toEqual(ALL);
  });

  it('makes a new block of every kind with its own kind, and names every kind', () => {
    for (const kind of BLOCK_KINDS) {
      expect(newBlock(kind).kind).toBe(kind);
      expect(BLOCK_KIND_WORDS[kind]).toBeTruthy();
    }
  });
});
