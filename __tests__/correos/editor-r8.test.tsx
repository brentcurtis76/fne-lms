// @vitest-environment jsdom
/**
 * Release 8, part 8d2: the campaign editor. The screen's block converters for every kind (B8), the rich text
 * editor and its toolbar on the real TipTap (T1, T3), the «Agregar bloque» menu and each kind's settings with
 * the stored shapes they produce (B1, B2, B5, B7), and the live email beside the form (E2 to E7, E9). Every route
 * is a fake `fetch`; invented data only.
 */
import React, { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { newBlock, toEditorBlocks, toStoredBlocks, type EditorBlock } from '../../components/correos/campaign-screens';
import { editorBrand } from '../../components/correos/editor-brand';
import { LIVE_PREVIEW_URL, LiveEmailPanel, useLiveEmail, type LivePayload } from '../../components/correos/LiveEmail';
import { docToRich, emptyRich } from '../../components/correos/rich-convert';
import { RichTextEditor, RICH_EDITOR_WORDS } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import { BLOCK_KIND_NAMES } from '../../lib/correos/blocks';
import { GMAIL_CLIP_MESSAGES } from '../../lib/correos/limits';
import { stringToRich } from '../../lib/correos/rich';
import { validateBlocks } from '../../lib/correos/validate';
import type { Block, RichBody, RichInline, RichNode } from '../../lib/correos/types';

const ID = '88888888-8888-4888-8888-888888888888';
const CAMPAIGN_URL = `/api/admin/correos/campanas/${ID}`;
const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string, marks: Record<string, unknown> = {}): RichInline => ({ type: 'text', text: value, ...marks }) as RichInline;

// ProseMirror asks the layout for rectangles that jsdom does not draw.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
});

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: ID,
    subject: 'Asunto inventado',
    previewLine: 'Línea inventada',
    blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }],
    target_list_ids: [],
    state: 'draft',
    editable: true,
    scheduled_at: null,
    send_started_at: null,
    completed_at: null,
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    created_at: '2026-12-07T12:00:00Z',
    updated_at: '2026-12-07T12:00:00Z',
    ...overrides,
  };
}

type Answer = { status: number; body: unknown; headers?: Record<string, string> } | undefined;
type Call = { url: string; method: string; body: unknown };

function fakeFetch(handler: (url: string, init: RequestInit | undefined, call: Call) => Answer | Promise<Answer>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const call = { url: String(url), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body };
    calls.push(call);
    const answer = (await handler(String(url), init, call)) ?? { status: 404, body: { error: 'No encontrada' } };
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: answer.headers });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const live = (calls: Call[]) => calls.filter((call) => call.url === LIVE_PREVIEW_URL);

type TiptapLike = {
  commands: { setContent: (doc: unknown, emit: boolean) => boolean; selectAll: () => boolean; setTextSelection: (pos: number) => boolean };
  getJSON: () => unknown;
  isActive: (name: string, attrs?: Record<string, unknown>) => boolean;
};
const editorOf = (element: HTMLElement) => {
  const editor = (element as unknown as { editor?: TiptapLike }).editor;
  if (!editor) throw new Error('not a rich text editor');
  return editor;
};
function writeRich(element: HTMLElement, content: unknown[]) {
  act(() => {
    editorOf(element).commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content }] }, true);
  });
}

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------------------------------------

describe('B8: the screen’s block converters, every kind, every optional part set and left out', () => {
  const FULL: Block[] = [
    { kind: 'text', title: 'Título', body: rich(p(text('Texto', { bold: true }))), background: 'azul' },
    { kind: 'picture', url: 'https://example.test/a.png', description: 'Una imagen', link: 'https://example.test/a' },
    { kind: 'button', label: 'Ver', link: 'https://example.test/b', background: 'papel' },
    {
      kind: 'columns',
      left: { picture: { url: 'https://example.test/l.png', description: 'Izquierda', link: 'https://example.test/l' }, text: rich(p(text('Lado izquierdo'))), button: { label: 'Ir', link: 'https://example.test/l2' } },
      right: { picture: { url: 'https://example.test/r.png', description: 'Derecha' }, text: rich(p(text('Lado derecho'))), button: { label: 'Ir', link: 'mailto:hola@example.test' } },
      background: 'papel',
    },
    { kind: 'divider' },
    { kind: 'spacer', height: 'large' },
    { kind: 'header-picture', url: 'https://example.test/h.png', description: 'Cabecera' },
    { kind: 'highlight', body: rich(p(text('Destacado'))), background: 'dorado' },
  ];
  const BARE: Block[] = [
    { kind: 'text', body: rich(p(text('Texto'))) },
    { kind: 'picture', url: 'https://example.test/a.png', description: 'Una imagen' },
    { kind: 'button', label: 'Ver', link: 'https://example.test/b' },
    { kind: 'columns', left: { text: rich(p(text('Solo texto'))) }, right: {} },
    { kind: 'spacer', height: 'small' },
    { kind: 'highlight', body: rich(p(text('Destacado'))) },
  ];

  it('the fixtures are what the server accepts', () => {
    expect(validateBlocks(FULL, BRAND)).toEqual([]);
    expect(validateBlocks(BARE, BRAND)).toEqual([]);
  });

  it('stored -> screen -> stored is unchanged, with and without the optional parts (and when the editor opens it)', () => {
    expect(toStoredBlocks(toEditorBlocks(FULL))).toEqual(FULL);
    expect(toStoredBlocks(toEditorBlocks(BARE))).toEqual(BARE);
    expect(toStoredBlocks(toEditorBlocks(FULL, { openText: true }))).toEqual(FULL);
  });

  it('saved, reloaded and saved again: no kind turns into another, no field is lost', () => {
    const once = toStoredBlocks(toEditorBlocks(FULL, { openText: true }));
    const twice = toStoredBlocks(toEditorBlocks(once, { openText: true }));
    expect(twice).toEqual(once);
    expect(twice.map((block) => block.kind)).toEqual(FULL.map((block) => block.kind));
  });

  it('a two-column side: an empty part is left out, a partly filled one is sent', () => {
    const screenBlock: EditorBlock = {
      kind: 'columns',
      key: 'k',
      left: { picture: { url: '', description: '  ', link: '' }, text: emptyRich(), button: { label: '', link: '' } },
      right: { picture: { url: '', description: 'Solo descripción' }, text: rich(p(text('  '))), button: { label: 'Sin enlace', link: '' } },
    };
    expect(toStoredBlocks([screenBlock])).toEqual([{ kind: 'columns', left: {}, right: { picture: { url: '', description: 'Solo descripción' }, button: { label: 'Sin enlace', link: '' } } }]);
  });

  it('the editor opens old symbol text formatted (T7); without the option the body is carried as stored', () => {
    const old: Block[] = [
      { kind: 'text', body: '**hola**' },
      { kind: 'highlight', body: '- uno' },
      { kind: 'columns', left: { text: '[x](https://example.test/x)' }, right: {} },
    ];
    expect(toStoredBlocks(toEditorBlocks(old))).toEqual(old);
    expect(toStoredBlocks(toEditorBlocks(old, { openText: true }))).toEqual([
      { kind: 'text', body: stringToRich('**hola**') },
      { kind: 'highlight', body: stringToRich('- uno') },
      { kind: 'columns', left: { text: stringToRich('[x](https://example.test/x)') }, right: {} },
    ]);
  });

  it('a new block of each kind', () => {
    expect(newBlock('text')).toMatchObject({ kind: 'text', body: emptyRich() });
    expect(newBlock('highlight')).toMatchObject({ kind: 'highlight', body: emptyRich() });
    expect(newBlock('columns')).toMatchObject({ kind: 'columns', left: {}, right: {} });
    expect(newBlock('spacer')).toMatchObject({ kind: 'spacer', height: 'medium' });
    expect(newBlock('header-picture')).toMatchObject({ kind: 'header-picture', url: '', description: '' });
    expect(newBlock('divider')).toMatchObject({ kind: 'divider' });
  });
});

// ---------------------------------------------------------------------------------------------------------

/** One rich editor on its own, with its last body. */
function OneEditor({ initial, background = null, onBody }: { initial: RichBody | string; background?: string | null; onBody: (body: RichBody) => void }) {
  const [value, setValue] = useState<RichBody | string>(initial);
  return (
    <RichTextEditor
      value={value}
      onChange={(body) => {
        setValue(body);
        onBody(body);
      }}
      brand={EDITOR_BRAND}
      background={background}
      label="Texto"
      testId="correos-bloque-texto"
    />
  );
}

describe('T1, T3: the rich text editor on the real TipTap', () => {
  const EVERYTHING = rich(
    { type: 'heading', level: 2, content: [text('Grande')] },
    { type: 'heading', level: 3, align: 'center', content: [text('Pequeño')] },
    p(text('a', { bold: true }), text('b', { italic: true }), text('c', { link: 'https://example.test/c' }), text('d', { size: 'small' }), text('e', { size: 'large' }), text('f', { color: 'ocre' })),
    { type: 'paragraph', align: 'center', content: [text('centro'), { type: 'break' }, text('otra línea')] },
    p(),
    { type: 'list', items: [[text('uno')], [text('dos')]] },
    p(text('<b>hola</b>'))
  );

  it('a body opens with every formatting and comes back the same through TipTap', () => {
    render(<OneEditor initial={EVERYTHING} onBody={() => undefined} />);
    const surface = screen.getByTestId('correos-bloque-texto');
    expect(docToRich(editorOf(surface).getJSON(), { colors: EDITOR_BRAND.sheetTextKeys })).toEqual(EVERYTHING);
    // Typed HTML is text, never markup.
    expect(surface).toHaveTextContent('<b>hola</b>');
    expect(surface.querySelector('b')).toBeNull();
    expect(surface.querySelector('[data-correos-color="ocre"]')).toHaveStyle({ color: '#8a5200' });
  });

  it('an old symbol body opens formatted, with no symbols, and nothing is given out until a change', () => {
    const onBody = vi.fn();
    render(<OneEditor initial={'Un **texto** con [enlace](https://example.test/a)\n- uno'} onBody={onBody} />);
    const surface = screen.getByTestId('correos-bloque-texto');
    expect(surface).not.toHaveTextContent('**');
    expect(surface.querySelector('strong')).toHaveTextContent('texto');
    expect(onBody).not.toHaveBeenCalled();
  });

  it('every button has a name, a pressed state and a test id; bold and headings work; no size inside a heading', () => {
    let last: RichBody | null = null;
    render(<OneEditor initial={rich(p(text('Hola mundo')))} onBody={(body) => (last = body)} />);
    const surface = screen.getByTestId('correos-bloque-texto');
    const toolbar = screen.getByRole('toolbar', { name: RICH_EDITOR_WORDS.toolbar });
    for (const name of [RICH_EDITOR_WORDS.bold, RICH_EDITOR_WORDS.italic, RICH_EDITOR_WORDS.heading2, RICH_EDITOR_WORDS.heading3, RICH_EDITOR_WORDS.sizeSmall, RICH_EDITOR_WORDS.sizeNormal, RICH_EDITOR_WORDS.sizeLarge, RICH_EDITOR_WORDS.left, RICH_EDITOR_WORDS.center, RICH_EDITOR_WORDS.bullets]) {
      const button = within(toolbar).getByRole('button', { name });
      expect(button).toHaveAttribute('aria-pressed');
      expect(button.getAttribute('data-testid')).toMatch(/^correos-texto-/);
    }
    act(() => {
      editorOf(surface).commands.selectAll();
    });
    fireEvent.click(screen.getByTestId('correos-texto-negrita'));
    expect(last).toEqual(rich(p(text('Hola mundo', { bold: true }))));
    expect(screen.getByTestId('correos-texto-negrita')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('correos-texto-tamano-grande'));
    expect(last).toEqual(rich(p(text('Hola mundo', { bold: true, size: 'large' }))));
    fireEvent.click(screen.getByTestId('correos-texto-centro'));
    expect(last).toEqual(rich({ type: 'paragraph', align: 'center', content: [text('Hola mundo', { bold: true, size: 'large' })] }));

    fireEvent.click(screen.getByTestId('correos-texto-titulo-grande'));
    // A heading has its own size: the size buttons are off and the size is not given out.
    expect(last).toEqual(rich({ type: 'heading', level: 2, align: 'center', content: [text('Hola mundo', { bold: true })] }));
    expect(screen.getByTestId('correos-texto-tamano-pequeno')).toBeDisabled();
    expect(screen.getByTestId('correos-texto-titulo-grande')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('correos-texto-titulo-grande'));
    fireEvent.click(screen.getByTestId('correos-texto-izquierda'));
    fireEvent.click(screen.getByTestId('correos-texto-vinetas'));
    expect(last).toEqual(rich({ type: 'list', items: [[text('Hola mundo', { bold: true, size: 'large' })]] }));
  });

  it('a link: only an absolute http/https or mailto address; anything else is refused in the field with a message', () => {
    let last: RichBody | null = null;
    render(<OneEditor initial={rich(p(text('clic aquí')))} onBody={(body) => (last = body)} />);
    act(() => {
      editorOf(screen.getByTestId('correos-bloque-texto')).commands.selectAll();
    });
    fireEvent.click(screen.getByTestId('correos-texto-enlace'));
    const field = screen.getByTestId('correos-texto-enlace-campo');
    for (const bad of ['javascript:alert(1)', 'www.example.test', '/pagina', 'https://', 'data:text/html,x']) {
      fireEvent.change(field, { target: { value: bad } });
      fireEvent.click(screen.getByTestId('correos-texto-enlace-poner'));
      expect(screen.getByTestId('correos-texto-enlace-error')).toHaveTextContent(RICH_EDITOR_WORDS.linkRefused);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(last).toBeNull();
    }
    fireEvent.change(field, { target: { value: 'https://example.test/pagina' } });
    fireEvent.click(screen.getByTestId('correos-texto-enlace-poner'));
    expect(last).toEqual(rich(p(text('clic aquí', { link: 'https://example.test/pagina' }))));
    expect(screen.queryByTestId('correos-texto-enlace-campo')).toBeNull();

    fireEvent.click(screen.getByTestId('correos-texto-enlace'));
    fireEvent.click(screen.getByTestId('correos-texto-enlace-quitar'));
    expect(last).toEqual(rich(p(text('clic aquí'))));

    fireEvent.click(screen.getByTestId('correos-texto-enlace'));
    fireEvent.change(screen.getByTestId('correos-texto-enlace-campo'), { target: { value: 'mailto:hola@example.test' } });
    fireEvent.click(screen.getByTestId('correos-texto-enlace-poner'));
    expect(last).toEqual(rich(p(text('clic aquí', { link: 'mailto:hola@example.test' }))));
  });

  it('colours: only the brand’s named colours readable on the background, with «Sin color»; no free picker', () => {
    let last: RichBody | null = null;
    render(<OneEditor initial={rich(p(text('palabra')))} background="azul" onBody={(body) => (last = body)} />);
    act(() => {
      editorOf(screen.getByTestId('correos-bloque-texto')).commands.selectAll();
    });
    fireEvent.click(screen.getByTestId('correos-texto-color'));
    const colours = screen.getByTestId('correos-texto-colores');
    const offered = within(colours)
      .getAllByRole('button')
      .map((button) => button.getAttribute('data-testid'));
    expect(offered).toEqual([...EDITOR_BRAND.textKeysOn.azul.map((key) => `correos-texto-color-${key}`), 'correos-texto-color-ninguno']);
    expect(offered).not.toContain('correos-texto-color-azul');
    expect(document.querySelector('input[type="color"]')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-texto-color-dorado'));
    expect(last).toEqual(rich(p(text('palabra', { color: 'dorado' }))));
    fireEvent.click(screen.getByTestId('correos-texto-color'));
    fireEvent.click(screen.getByTestId('correos-texto-color-ninguno'));
    expect(last).toEqual(rich(p(text('palabra'))));
  });

  it('the arrow keys move along the toolbar', () => {
    render(<OneEditor initial={rich(p(text('x')))} onBody={() => undefined} />);
    const bold = screen.getByTestId('correos-texto-negrita');
    bold.focus();
    fireEvent.keyDown(bold, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByTestId('correos-texto-cursiva'));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(bold);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('B1, B2, B5, B7: the block menu and each kind’s settings', () => {
  const okRoutes = (extra?: (url: string, init: RequestInit | undefined) => Answer) =>
    fakeFetch((url, init) => {
      const more = extra?.(url, init);
      if (more) return more;
      if (url === CAMPAIGN_URL && init?.method === 'PATCH') return { status: 200, body: { ok: true } };
      if (url === LIVE_PREVIEW_URL) return { status: 200, body: { subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false } };
      return undefined;
    });
  const saved = (calls: Call[]) => (calls.filter((call) => call.method === 'PATCH').pop()?.body as { blocks: Block[] }).blocks;

  it('«Agregar bloque» offers the eight kinds by name; pictures wait for the first save and say why', () => {
    okRoutes();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} />);
    const menu = screen.getByRole('group', { name: 'Agregar bloque' });
    const names = within(menu)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual(['texto', 'imagen', 'botón', 'dos columnas', 'línea divisoria', 'espacio', 'imagen de cabecera', 'recuadro destacado'].map((name) => `Agregar ${name}`));
    expect(Object.values(BLOCK_KIND_NAMES)).toHaveLength(8);
    expect(screen.getByTestId('correos-agregar-imagen')).toBeDisabled();
    expect(screen.getByTestId('correos-agregar-cabecera')).toBeDisabled();
    expect(screen.getByTestId('correos-agregar-cabecera')).toHaveAccessibleDescription('Guarda la campaña una vez para agregar imágenes.');
    for (const id of ['correos-agregar-columnas', 'correos-agregar-linea', 'correos-agregar-espacio', 'correos-agregar-recuadro']) fireEvent.click(screen.getByTestId(id));
    expect(screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['text', 'columns', 'divider', 'spacer', 'highlight']);
  });

  it('settings make the stored shapes: two columns (parts on and off), spacer, header picture, highlighted box with a background', async () => {
    const calls = okRoutes((url) => (url === `${CAMPAIGN_URL}/imagen` ? { status: 201, body: { url: 'https://example.test/subida.png' } } : undefined));
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    for (const id of ['correos-agregar-columnas', 'correos-agregar-linea', 'correos-agregar-espacio', 'correos-agregar-cabecera', 'correos-agregar-recuadro']) fireEvent.click(screen.getByTestId(id));

    // Two columns: left with a picture (uploaded), a text and a button; right with a text only. A part switched
    // on and left empty is not stored.
    const columns = screen.getAllByTestId('correos-bloque')[1];
    const left = within(columns).getByTestId('correos-columna-izquierda');
    const right = within(columns).getByTestId('correos-columna-derecha');
    fireEvent.click(within(left).getByTestId('correos-columna-izquierda-con-imagen'));
    fireEvent.click(within(left).getByTestId('correos-columna-izquierda-con-texto'));
    fireEvent.click(within(left).getByTestId('correos-columna-izquierda-con-boton'));
    fireEvent.click(within(right).getByTestId('correos-columna-derecha-con-texto'));
    fireEvent.click(within(right).getByTestId('correos-columna-derecha-con-boton'));
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'inventada.png', { type: 'image/png' });
    fireEvent.change(within(left).getByTestId('correos-columna-izquierda-imagen-archivo'), { target: { files: [file] } });
    await waitFor(() => expect(within(left).getByRole('img')).toHaveAttribute('src', 'https://example.test/subida.png'));
    fireEvent.change(within(left).getByTestId('correos-columna-izquierda-imagen-descripcion'), { target: { value: 'Un dibujo' } });
    writeRich(within(left).getByTestId('correos-columna-izquierda-texto'), [{ type: 'text', text: 'Izquierda' }]);
    fireEvent.change(within(left).getByTestId('correos-columna-izquierda-boton-texto'), { target: { value: 'Ir' } });
    fireEvent.change(within(left).getByTestId('correos-columna-izquierda-boton-enlace'), { target: { value: 'https://example.test/ir' } });
    writeRich(within(right).getByTestId('correos-columna-derecha-texto'), [{ type: 'text', text: 'Derecha', marks: [{ type: 'italic' }] }]);

    // Spacer: the large height.
    fireEvent.click(screen.getByTestId('correos-bloque-espacio-grande'));
    // Header picture: uploaded, with its description (no link).
    const header = screen.getAllByTestId('correos-bloque')[4];
    fireEvent.change(within(header).getByTestId('correos-bloque-cabecera-archivo'), { target: { files: [file] } });
    await waitFor(() => expect(within(header).getByRole('img')).toBeInTheDocument());
    fireEvent.change(within(header).getByTestId('correos-bloque-cabecera-descripcion'), { target: { value: 'Cabecera inventada' } });
    expect(within(header).queryByTestId('correos-bloque-cabecera-enlace')).toBeNull();
    // Highlighted box: its text and a background from the palette.
    const box = screen.getAllByTestId('correos-bloque')[5];
    writeRich(within(box).getByTestId('correos-bloque-recuadro-texto'), [{ type: 'text', text: 'Importante' }]);
    fireEvent.click(within(box).getByTestId('correos-bloque-fondo-papel'));
    expect(within(box).getByTestId('correos-bloque-fondo-papel')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    const blocks = saved(calls);
    expect(blocks).toEqual([
      { kind: 'text', body: rich(p(text('Hola'))) },
      {
        kind: 'columns',
        left: { picture: { url: 'https://example.test/subida.png', description: 'Un dibujo' }, text: rich(p(text('Izquierda'))), button: { label: 'Ir', link: 'https://example.test/ir' } },
        right: { text: rich(p(text('Derecha', { italic: true }))) },
      },
      { kind: 'divider' },
      { kind: 'spacer', height: 'large' },
      { kind: 'header-picture', url: 'https://example.test/subida.png', description: 'Cabecera inventada' },
      { kind: 'highlight', body: rich(p(text('Importante'))), background: 'papel' },
    ]);
    expect(validateBlocks(blocks, BRAND)).toEqual([]);
  });

  it('B7: a picture over 2 MB is refused in a column and as a header picture, as before, without a request', () => {
    const calls = okRoutes();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(screen.getByTestId('correos-agregar-columnas'));
    fireEvent.click(screen.getByTestId('correos-agregar-cabecera'));
    fireEvent.click(screen.getByTestId('correos-columna-izquierda-con-imagen'));
    const big = new File([new Uint8Array(1)], 'grande.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 2 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByTestId('correos-columna-izquierda-imagen-archivo'), { target: { files: [big] } });
    expect(screen.getByTestId('correos-columna-izquierda-imagen-error')).toHaveTextContent('La imagen pesa más de 2 MB. Elige una más liviana.');
    fireEvent.change(screen.getByTestId('correos-bloque-cabecera-archivo'), { target: { files: [big] } });
    expect(screen.getByTestId('correos-bloque-cabecera-error')).toHaveTextContent('La imagen pesa más de 2 MB. Elige una más liviana.');
    expect(screen.getByTestId('correos-bloque-cabecera-archivo')).toHaveAttribute('accept', 'image/png,image/jpeg,image/gif,image/webp');
    expect(calls.filter((call) => call.url.endsWith('/imagen'))).toHaveLength(0);
  });

  it('B5: changing a block’s background removes a colour that no longer reads on it, with one quiet line', async () => {
    const calls = okRoutes();
    const coloured: Block = { kind: 'text', body: rich(p(text('ocre', { color: 'ocre' }), text(' y '), text('azul', { color: 'azul' }))) };
    render(<CampaignEditor campaign={campaignOf({ blocks: [coloured] })} brand={EDITOR_BRAND} />);
    expect(screen.queryByTestId('correos-bloque-color-quitado')).toBeNull();
    // On the sheet: the colour list holds the sheet's readable keys only.
    fireEvent.click(screen.getByTestId('correos-texto-color'));
    expect(within(screen.getByTestId('correos-texto-colores')).queryByTestId('correos-texto-color-dorado')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-texto-color'));

    fireEvent.click(screen.getByTestId('correos-bloque-fondo-azul'));
    expect(screen.getByTestId('correos-bloque-color-quitado')).toHaveTextContent('Se quitó el color de algunas palabras porque no se leía sobre el nuevo fondo.');
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(saved(calls)).toEqual([{ kind: 'text', body: rich(p(text('ocre y azul'))), background: 'azul' }]);
    // The colours offered now are those readable on blue.
    fireEvent.click(screen.getByTestId('correos-texto-color'));
    expect(within(screen.getByTestId('correos-texto-colores')).getByTestId('correos-texto-color-dorado')).toBeInTheDocument();

    // Back to «Sin fondo»: nothing to remove, no line.
    fireEvent.click(screen.getByTestId('correos-bloque-fondo-ninguno'));
    expect(screen.queryByTestId('correos-bloque-color-quitado')).toBeNull();
  });

  it('B8: up, down and remove work for every kind', () => {
    okRoutes();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    for (const id of ['correos-agregar-columnas', 'correos-agregar-linea', 'correos-agregar-espacio', 'correos-agregar-recuadro']) fireEvent.click(screen.getByTestId(id));
    const kinds = () => screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'));
    fireEvent.click(screen.getByRole('button', { name: 'Subir el bloque 5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bajar el bloque 2' }));
    expect(kinds()).toEqual(['text', 'divider', 'columns', 'highlight', 'spacer']);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el bloque 3' }));
    expect(kinds()).toEqual(['text', 'divider', 'highlight', 'spacer']);
  });

  it('a two-column block with both sides empty shows the server’s message', async () => {
    const message = 'El bloque 2 (dos columnas) no tiene nada en ninguno de sus dos lados.';
    fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 422, body: { error: message, errors: [message] } } : undefined));
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(screen.getByTestId('correos-agregar-columnas'));
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    expect(within(screen.getAllByTestId('correos-bloque')[1]).getByTestId('correos-bloque-errores')).toHaveTextContent(message);
  });

  it('without the brand no colour and no background is offered (the server still checks)', () => {
    okRoutes();
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByTestId('correos-texto-color'));
    expect(screen.getByTestId('correos-texto-colores')).toHaveTextContent(RICH_EDITOR_WORDS.noColors);
    expect(screen.queryByTestId('correos-bloque-fondo-ninguno')).toBeNull();
    expect(screen.getByTestId('correos-bloque-fondo-actual')).toHaveTextContent('sin fondo');
  });
});

// ---------------------------------------------------------------------------------------------------------

/** The live email alone, with short waits. */
function LiveHarness({ payload }: { payload: LivePayload }) {
  const state = useLiveEmail(payload, { delayMs: 30, retryMs: 60 });
  return <LiveEmailPanel state={state} subject={payload.subject} />;
}

const PAYLOAD = (subject: string): LivePayload => ({ subject, previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('x'))) }] });
const drawn = (subject: string, extra: Record<string, unknown> = {}) => ({ status: 200, body: { subject, html: `<p>correo ${subject}</p>`, text: subject, bytes: 1000, tooLarge: false, ...extra } });
const frame = () => screen.queryByTestId('correos-editor-correo');

describe('E2 to E7: the live email', () => {
  it('E2: one request a moment after the last change, with the stored shape; the frame is sandboxed and uses srcDoc', async () => {
    const calls = fakeFetch((url, _init, call) => (url === LIVE_PREVIEW_URL ? drawn((call.body as LivePayload).subject) : undefined));
    const { rerender } = render(<LiveHarness payload={PAYLOAD('a')} />);
    rerender(<LiveHarness payload={PAYLOAD('ab')} />);
    rerender(<LiveHarness payload={PAYLOAD('abc')} />);
    expect(live(calls)).toHaveLength(0);
    await waitFor(() => expect(frame()).toBeInTheDocument());
    expect(live(calls)).toHaveLength(1);
    expect(live(calls)[0]).toMatchObject({ method: 'POST', body: PAYLOAD('abc') });
    expect(frame()).toHaveAttribute('sandbox', '');
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo abc</p>');
    // The email is only the frame's document, never markup in the page.
    expect(screen.queryByText('correo abc')).toBeNull();
  });

  it('E6: a late answer never replaces a newer one', async () => {
    let releaseFirst: () => void = () => undefined;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    fakeFetch(async (url, _init, call) => {
      if (url !== LIVE_PREVIEW_URL) return undefined;
      const subject = (call.body as LivePayload).subject;
      if (subject === 'vieja') await firstHeld;
      return drawn(subject);
    });
    const { rerender } = render(<LiveHarness payload={PAYLOAD('vieja')} />);
    await new Promise((resolve) => setTimeout(resolve, 60)); // the first request is out and held
    rerender(<LiveHarness payload={PAYLOAD('nueva')} />);
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo nueva</p>'));
    await act(async () => {
      releaseFirst();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo nueva</p>');
  });

  it('E5: on 422 the last email stays and the server’s messages show above it; put right, it updates', async () => {
    fakeFetch((url, _init, call) => {
      if (url !== LIVE_PREVIEW_URL) return undefined;
      const subject = (call.body as LivePayload).subject;
      // Release 9 (L4): an empty subject is sent as a stand-in, so a refused content is marked by its subject here.
      if (subject === 'refusado') return { status: 422, body: { error: 'El correo necesita un asunto.', errors: ['El correo necesita un asunto.', 'El bloque 2 (botón) necesita un texto para el botón.', 'tres', 'cuatro', 'cinco'] } };
      return drawn(subject);
    });
    const { rerender } = render(<LiveHarness payload={PAYLOAD('primero')} />);
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo primero</p>'));
    rerender(<LiveHarness payload={PAYLOAD('refusado')} />);
    await waitFor(() => expect(screen.getByTestId('correos-editor-vista-viva-faltas')).toBeInTheDocument());
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo primero</p>');
    const faults = screen.getByTestId('correos-editor-vista-viva-faltas');
    expect(faults).toHaveTextContent('El correo necesita un asunto.');
    expect(faults).toHaveTextContent('necesita un texto para el botón');
    expect(faults).not.toHaveTextContent('cuatro');
    expect(faults).toHaveTextContent('y 2 cosas más por revisar.');
    expect(screen.queryByText(/Algo falló/)).toBeNull();
    rerender(<LiveHarness payload={PAYLOAD('arreglado')} />);
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo arreglado</p>'));
    expect(screen.queryByTestId('correos-editor-vista-viva-faltas')).toBeNull();
  });

  it('429 and a lost connection: the email stays, it tries again later, and then updates', async () => {
    let attempt = 0;
    const calls = fakeFetch((url, _init, call) => {
      if (url !== LIVE_PREVIEW_URL) return undefined;
      const subject = (call.body as LivePayload).subject;
      if (subject === 'segundo') {
        attempt += 1;
        if (attempt === 1) return { status: 429, body: { error: 'Demasiadas solicitudes', retryAfter: 0.05 }, headers: { 'Retry-After': '0.05' } };
        if (attempt === 2) throw new TypeError('sin conexión');
      }
      return drawn(subject);
    });
    const { rerender } = render(<LiveHarness payload={PAYLOAD('primero')} />);
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo primero</p>'));
    rerender(<LiveHarness payload={PAYLOAD('segundo')} />);
    await waitFor(() => expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('se intentará de nuevo'));
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo primero</p>');
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo segundo</p>'), { timeout: 2000 });
    expect(live(calls).filter((call) => (call.body as LivePayload).subject === 'segundo')).toHaveLength(3);
    expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('');
  });

  it('before the first email: a quiet line, never an error page', async () => {
    fakeFetch((url) => (url === LIVE_PREVIEW_URL ? { status: 422, body: { error: 'El correo necesita un asunto.', errors: ['El correo necesita un asunto.'] } } : undefined));
    render(<LiveHarness payload={PAYLOAD('')} />);
    expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('Falta el asunto: escríbelo para poder guardar el correo.');
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('Falta el asunto: escríbelo para poder guardar el correo.');
    expect(frame()).toBeNull();
  });

  it('E7: tooLarge shows «Gmail mostrará este correo cortado»; below the limit nothing', async () => {
    fakeFetch((url, _init, call) => {
      const subject = (call.body as LivePayload).subject;
      return url === LIVE_PREVIEW_URL ? drawn(subject, { tooLarge: subject === 'largo', bytes: subject === 'largo' ? 100_000 : 1000 }) : undefined;
    });
    const { rerender } = render(<LiveHarness payload={PAYLOAD('corto')} />);
    await waitFor(() => expect(frame()).toBeInTheDocument());
    expect(screen.queryByTestId('correos-editor-gmail-cortado')).toBeNull();
    rerender(<LiveHarness payload={PAYLOAD('largo')} />);
    await waitFor(() => expect(screen.getByTestId('correos-editor-gmail-cortado')).toHaveTextContent(GMAIL_CLIP_MESSAGES.title));
    expect(screen.getByTestId('correos-editor-gmail-cortado')).toHaveTextContent(GMAIL_CLIP_MESSAGES.help);
    rerender(<LiveHarness payload={PAYLOAD('corto')} />);
    await waitFor(() => expect(screen.queryByTestId('correos-editor-gmail-cortado')).toBeNull());
  });

  it('E4: the switch shows the email at computer width and phone width', async () => {
    fakeFetch((url) => (url === LIVE_PREVIEW_URL ? drawn('a') : undefined));
    render(<LiveHarness payload={PAYLOAD('a')} />);
    await waitFor(() => expect(frame()).toBeInTheDocument());
    expect(frame()).toHaveStyle({ width: '600px' });
    expect(screen.getByTestId('correos-editor-ancho-computador')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('correos-editor-ancho-telefono'));
    expect(frame()).toHaveStyle({ width: '375px' });
    expect(screen.getByTestId('correos-editor-ancho-telefono')).toHaveAttribute('aria-pressed', 'true');
  });

  it('leaving the page cancels: no request after unmount', async () => {
    const calls = fakeFetch((url) => (url === LIVE_PREVIEW_URL ? drawn('a') : undefined));
    const { unmount } = render(<LiveHarness payload={PAYLOAD('a')} />);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(live(calls)).toHaveLength(0);
  });
});

describe('E3, E9: the live email in the editor', () => {
  it('E3: a new email draws before anything is saved, and the request stores nothing', async () => {
    const calls = fakeFetch((url, _init, call) => (url === LIVE_PREVIEW_URL ? drawn((call.body as LivePayload).subject) : undefined));
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} />);
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Nuevo inventado' } });
    writeRich(screen.getByTestId('correos-bloque-texto'), [{ type: 'text', text: 'Hola', marks: [{ type: 'bold' }] }]);
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo Nuevo inventado</p>'), { timeout: 3000 });
    const last = live(calls).pop()!;
    expect(last.body).toEqual({ subject: 'Nuevo inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola', { bold: true }))) }] });
    expect(calls.every((call) => call.url === LIVE_PREVIEW_URL)).toBe(true);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('E9: with the A/B test on, the admin chooses version A or B; B shows its subject and its own blocks, or A’s with the same content', async () => {
    const calls = fakeFetch((url, _init, call) => (url === LIVE_PREVIEW_URL ? drawn((call.body as LivePayload).subject) : undefined));
    const blocksA: Block[] = [{ kind: 'text', body: rich(p(text('Texto A'))) }];
    const blocksB: Block[] = [{ kind: 'highlight', body: rich(p(text('Propio B'))) }];
    render(
      <CampaignEditor
        campaign={campaignOf({ blocks: blocksA, abtestOn: true, subjectB: 'Asunto B', previewLineB: 'Línea B', blocksB, abtestShare: 10, abtestWaitHours: 4 } as Partial<CampaignDetail>)}
        brand={EDITOR_BRAND}
      />
    );
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo Asunto inventado</p>'), { timeout: 3000 });
    expect(screen.getByTestId('correos-editor-ver-a')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('correos-editor-ver-b'));
    await waitFor(() => expect(frame()).toHaveAttribute('srcdoc', '<p>correo Asunto B</p>'), { timeout: 3000 });
    expect(live(calls).pop()!.body).toEqual({ subject: 'Asunto B', previewLine: 'Línea B', blocks: blocksB });
    // «The same content»: B's subject with A's blocks.
    fireEvent.click(screen.getByTestId('correos-editor-ab-mismo'));
    fireEvent.click(await screen.findByTestId('correos-editor-confirmar-confirm'));
    await waitFor(() => expect(live(calls).pop()?.body).toEqual({ subject: 'Asunto B', previewLine: 'Línea B', blocks: blocksA }), { timeout: 3000 });
  });

  it('without the A/B test there is no version switch', () => {
    fakeFetch(() => undefined);
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    expect(screen.queryByTestId('correos-editor-ver-b')).toBeNull();
    expect(screen.getByTestId('correos-editor-vista-viva')).toBeInTheDocument();
  });
});
