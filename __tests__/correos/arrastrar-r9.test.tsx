// @vitest-environment jsdom
/**
 * Release 9, part 9b: dragging blocks into a new order (scenarios G1 to G8). The pure reorder helper on its own; the
 * drop rule, the "far from the list" rule and the Spanish words a screen reader hears; and in the rendered editor:
 * a handle on every card with its name, a keyboard drag (Space, ArrowDown, Space) and Escape on the real dnd-kit
 * keyboard sensor (jsdom draws no boxes, so each sortable item is given one by its place in the list), a two-column
 * block keeping both sides, version B's list apart from A's, no handle on a read-only campaign, the up and down buttons
 * as before, a text editor that keeps its instance and its undo through a move, and the picture's own list. Every
 * route is a fake `fetch`; invented data only.
 */
import React, { useState } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { moveBlock, moveBlockTo, toEditorBlocks, toStoredBlocks, type EditorBlock } from '../../components/correos/campaign-screens';
import { DRAG_WORDS, DROP_MARGIN, dragAnnouncements, dropBlock, farFromAll } from '../../components/correos/BlockDrag';
import { editorBrand } from '../../components/correos/editor-brand';
import { EmailPicture } from '../../components/correos/EmailPicture';
import { LIVE_PREVIEW_URL } from '../../components/correos/LiveEmail';
import { generaBrand } from '../../lib/correos-host/brand';
import type { Block, EmailContent, RichBody, RichInline, RichNode } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);
const LOOK = EDITOR_BRAND.look!;

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string): RichInline => ({ type: 'text', text: value }) as RichInline;

type TiptapLike = {
  commands: { focus: (position?: unknown) => boolean; insertContent: (content: unknown) => boolean; undo: () => boolean };
  getText: () => string;
  isDestroyed: boolean;
};
const editorOf = (element: HTMLElement) => {
  const editor = (element as unknown as { editor?: TiptapLike }).editor;
  if (!editor) throw new Error('not a rich text editor');
  return editor;
};

const ITEM_HEIGHT = 100;

/**
 * jsdom draws nothing: every sortable item (a card of the form's list, a block of the picture) gets a box by its place
 * among its own kind, 100 px apart, so the keyboard sensor of dnd-kit can find the next place. Everything else: zero.
 */
function boxesFor(win: Window & typeof globalThis) {
  const zero = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  win.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const selector = this.hasAttribute('data-sortable-block')
      ? '[data-sortable-block]'
      : this.getAttribute('data-testid') === 'correos-editor-en-correo-bloque'
        ? '[data-testid="correos-editor-en-correo-bloque"]'
        : null;
    if (this.matches('section, [data-testid="correos-editor-en-correo-hoja"]')) {
      // The list's own box (the form's list keeps a dragged card inside it): as tall as its items.
      const items = this.querySelectorAll('[data-sortable-block], [data-testid="correos-editor-en-correo-bloque"]').length;
      return { x: 0, y: 0, top: 0, left: 0, bottom: items * ITEM_HEIGHT, right: 500, width: 500, height: items * ITEM_HEIGHT, toJSON: () => ({}) } as DOMRect;
    }
    if (!selector) return zero as DOMRect;
    const scope = this.closest('section, [data-testid="correos-editor-en-correo-hoja"]') ?? this.ownerDocument.body;
    const place = Array.from(scope.querySelectorAll(selector)).indexOf(this);
    const top = place * ITEM_HEIGHT;
    return { x: 0, y: top, top, left: 0, bottom: top + ITEM_HEIGHT - 10, right: 500, width: 500, height: ITEM_HEIGHT - 10, toJSON: () => ({}) } as DOMRect;
  };
  // The picture keeps a dragged block inside its frame's window: give that window a size.
  if (!win.innerHeight) Object.defineProperty(win, 'innerHeight', { configurable: true, value: 2000 });
  if (!win.innerWidth) Object.defineProperty(win, 'innerWidth', { configurable: true, value: 600 });
  if (typeof win.HTMLElement.prototype.scrollIntoView !== 'function') win.HTMLElement.prototype.scrollIntoView = () => undefined;
}

let wide = false;
// What the shared prototype held before this file's stub (jsdom has none): given back in afterAll.
let ownScroll: PropertyDescriptor | undefined;

beforeAll(() => {
  ownScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
  boxesFor(window as Window & typeof globalThis);
});

// All jsdom files share one process: give back the stub so a later file sees the prototype as it was.
afterAll(() => {
  if (ownScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', ownScroll);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
});

beforeEach(() => {
  wide = false;
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return query === '(min-width: 1280px)' ? wide : false;
      },
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url) === LIVE_PREVIEW_URL
        ? new Response(JSON.stringify({ subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false }), { status: 200 })
        : new Response(JSON.stringify({ error: 'No encontrada' }), { status: 404 })
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const keys = (...names: string[]) => names.map((key) => ({ key, kind: 'divider' as const }));
const order = (blocks: { key: string }[]) => blocks.map((block) => block.key).join(',');

// ---------------------------------------------------------------------------------------------------------

describe('moveBlockTo: the one way every drag changes the order', () => {
  const list = keys('a', 'b', 'c', 'd');

  it('moves the block with this key to that place, the others keeping their order', () => {
    expect(order(moveBlockTo(list, 'b', 3))).toBe('a,c,d,b');
    expect(order(moveBlockTo(list, 'd', 0))).toBe('d,a,b,c');
    expect(order(moveBlockTo(list, 'a', 1))).toBe('b,a,c,d');
    expect(order(moveBlockTo(list, 'c', 1))).toBe('a,c,b,d');
  });

  it('returns the same array when nothing changes: same place, unknown key, a place outside the list or not whole', () => {
    expect(moveBlockTo(list, 'b', 1)).toBe(list);
    expect(moveBlockTo(list, 'z', 0)).toBe(list);
    expect(moveBlockTo(list, 'a', -1)).toBe(list);
    expect(moveBlockTo(list, 'a', 4)).toBe(list);
    expect(moveBlockTo(list, 'a', 1.5)).toBe(list);
    expect(moveBlockTo(list, 'a', Number.NaN)).toBe(list);
    expect(moveBlockTo([], 'a', 0)).toEqual([]);
  });

  it('never loses or doubles a block, never changes the list it was given', () => {
    for (const key of ['a', 'b', 'c', 'd']) {
      for (let index = 0; index < 4; index += 1) {
        const moved = moveBlockTo(list, key, index);
        expect(moved.map((block) => block.key).sort()).toEqual(['a', 'b', 'c', 'd']);
        expect(moved[index].key).toBe(key);
        // The very same objects (a block keeps its content).
        for (const block of moved) expect(list).toContain(block);
      }
    }
    expect(order(list)).toBe('a,b,c,d');
  });

  it('the up and down buttons keep their own helper, unchanged', () => {
    expect(moveBlock(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveBlock(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
  });
});

describe('the drop, the pointer far away and the words', () => {
  const list = toEditorBlocks([{ kind: 'text', body: rich(p(text('Uno'))) }, { kind: 'divider' }, { kind: 'button', label: 'Ir', link: 'https://example.test/' }]);
  const [first, second, third] = list.map((block) => block.key);

  it('a drop puts the dragged block at the place of the block under it; on itself or on nothing, nothing changes', () => {
    expect(dropBlock(list, first, third).map((block) => block.kind)).toEqual(['divider', 'button', 'text']);
    expect(dropBlock(list, third, first).map((block) => block.kind)).toEqual(['button', 'text', 'divider']);
    expect(dropBlock(list, second, second)).toBe(list);
    expect(dropBlock(list, second, null)).toBe(list);
    expect(dropBlock(list, second, 'no-existe')).toBe(list);
  });

  it('the pointer is far from the list only beyond the margin around all its blocks', () => {
    const boxes = [
      { top: 100, left: 0, bottom: 190, right: 500 },
      { top: 200, left: 0, bottom: 290, right: 500 },
    ];
    expect(farFromAll({ x: 250, y: 150 }, boxes, DROP_MARGIN)).toBe(false);
    expect(farFromAll({ x: 500 + DROP_MARGIN, y: 150 }, boxes, DROP_MARGIN)).toBe(false);
    expect(farFromAll({ x: 500 + DROP_MARGIN + 1, y: 150 }, boxes, DROP_MARGIN)).toBe(true);
    expect(farFromAll({ x: 250, y: 290 + DROP_MARGIN + 1 }, boxes, DROP_MARGIN)).toBe(true);
    expect(farFromAll({ x: 250, y: 100 - DROP_MARGIN - 1 }, boxes, DROP_MARGIN)).toBe(true);
    expect(farFromAll({ x: 0, y: 0 }, [], DROP_MARGIN)).toBe(true);
  });

  it('a screen reader hears the kind and the place, in plain Spanish', () => {
    const words = dragAnnouncements(() => list);
    const active = { id: first } as never;
    expect(words.onDragStart({ active })).toBe('Bloque texto tomado. Posición 1 de 3.');
    expect(words.onDragOver({ active, over: { id: third } } as never)).toBe('Bloque texto movido a la posición 3 de 3.');
    expect(words.onDragOver({ active, over: null } as never)).toBe(DRAG_WORDS.away('texto'));
    expect(words.onDragEnd({ active, over: { id: second } } as never)).toBe('Bloque texto soltado en la posición 2 de 3.');
    expect(words.onDragEnd({ active, over: null } as never)).toBe('Bloque texto soltado fuera de la lista. Volvió a la posición 1 de 3.');
    expect(words.onDragCancel({ active, over: null } as never)).toBe('Movimiento cancelado. El bloque volvió a la posición 1 de 3.');
  });
});

// ---------------------------------------------------------------------------------------------------------

const CONTENT: EmailContent = {
  subject: 'Asunto inventado',
  previewLine: '',
  blocks: [
    { kind: 'text', body: rich(p(text('Primero inventado'))) },
    { kind: 'button', label: 'Ver', link: 'https://example.test/v' },
    {
      kind: 'columns',
      left: { text: rich(p(text('Lado izquierdo'))), button: { label: 'Ir', link: 'https://example.test/l' } },
      right: { picture: { url: 'https://example.test/r.png', description: 'Derecha' }, text: rich(p(text('Lado derecho'))) },
    },
    { kind: 'divider' },
  ],
};

const cards = () => screen.getAllByTestId('correos-bloque');
const kinds = () => cards().map((card) => card.getAttribute('data-kind'));
const handles = () => screen.getAllByTestId('correos-bloque-arrastrar');

/** A keyboard drag on the real sensor: pick up, the arrow `steps` times, then drop (Space) or put back (Escape). */
async function keyboardDrag(handle: HTMLElement, arrow: 'ArrowDown' | 'ArrowUp', steps: number, finish: 'Space' | 'Escape') {
  const doc = handle.ownerDocument;
  handle.focus();
  fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
  // The sensor listens on the document from the next turn on.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  for (let step = 0; step < steps; step += 1) {
    await act(async () => {
      // As in a browser: the keys go to the focused element (the handle) and reach the sensor on its document.
      fireEvent.keyDown(doc.activeElement ?? doc.body, { key: arrow, code: arrow });
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  await act(async () => {
    fireEvent.keyDown(doc.activeElement ?? doc.body, { key: finish === 'Space' ? ' ' : 'Escape', code: finish });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

describe('G1, G3, G4, G5: the form’s list', () => {
  it('every card has a handle with its plain name; the up and down buttons are as on release 8', () => {
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    expect(handles()).toHaveLength(4);
    expect(handles()[0]).toHaveAccessibleName('Arrastrar el bloque 1 de 4: texto');
    expect(handles()[2]).toHaveAccessibleName('Arrastrar el bloque 3 de 4: dos columnas');
    expect(handles()[0]).toHaveAttribute('type', 'button');
    expect(handles()[0].style.touchAction).toBe('none');
    // The handle is inside its card, the card's other parts carry no drag.
    expect(within(cards()[1]).getByTestId('correos-bloque-arrastrar')).toBe(handles()[1]);
    expect(within(cards()[0]).getByTestId('correos-bloque-texto').closest('[data-drag-handle]')).toBeNull();
    // Up and down: same test ids, same names, same behaviour.
    const up = screen.getAllByTestId('correos-bloque-subir');
    const down = screen.getAllByTestId('correos-bloque-bajar');
    expect(up[1]).toHaveAccessibleName('Subir el bloque 2');
    expect(down[1]).toHaveAccessibleName('Bajar el bloque 2');
    expect(up[0]).toBeDisabled();
    expect(down[3]).toBeDisabled();
    fireEvent.click(down[0]);
    expect(kinds()).toEqual(['button', 'text', 'columns', 'divider']);
    fireEvent.click(screen.getAllByTestId('correos-bloque-subir')[1]);
    expect(kinds()).toEqual(['text', 'button', 'columns', 'divider']);
  });

  it('a keyboard drag (Space, ArrowDown, Space) moves the block, the focus stays on its handle; Escape puts it back', async () => {
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    const handle = handles()[0];
    await keyboardDrag(handle, 'ArrowDown', 1, 'Space');
    await waitFor(() => expect(kinds()).toEqual(['button', 'text', 'columns', 'divider']));
    // The same handle (it moved with its card), now named by its new place, keeps the focus.
    await waitFor(() => expect(document.activeElement).toBe(handle));
    expect(handle).toHaveAccessibleName('Arrastrar el bloque 2 de 4: texto');

    // Escape: back where it was, nothing changed.
    await keyboardDrag(handles()[1], 'ArrowDown', 2, 'Escape');
    expect(kinds()).toEqual(['button', 'text', 'columns', 'divider']);
    await waitFor(() => expect(document.activeElement).toBe(handles()[1]));
  });

  it('the screen reader instructions and the live words are in Spanish', async () => {
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    const described = handles()[0].getAttribute('aria-describedby')!;
    expect(document.getElementById(described)).toHaveTextContent(DRAG_WORDS.instructions);
    expect(handles()[0]).toHaveAttribute('aria-roledescription', DRAG_WORDS.roleDescription);
    await keyboardDrag(handles()[0], 'ArrowDown', 1, 'Space');
    await waitFor(() => expect(screen.getAllByRole('status').map((region) => region.textContent)).toContain('Bloque texto soltado en la posición 2 de 4.'));
  });

  it('G5: a two-column block with content on both sides keeps both sides through a move, and what is stored is the same', async () => {
    let stored: Block[] = [];
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      const sent = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      if (String(url) === '/api/admin/correos/campanas') {
        stored = sent.blocks;
        return new Response(JSON.stringify({ id: '99999999-9999-4999-8999-999999999999' }), { status: 201 });
      }
      return new Response(JSON.stringify({ subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    await keyboardDrag(handles()[2], 'ArrowUp', 2, 'Space');
    await waitFor(() => expect(kinds()).toEqual(['columns', 'text', 'button', 'divider']));
    // The card of the columns still shows both sides' content in its fields.
    expect(within(cards()[0]).getAllByText('Lado izquierdo').length).toBeGreaterThan(0);
    expect(within(cards()[0]).getAllByText('Lado derecho').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(stored).toHaveLength(4));
    expect(stored.map((block) => block.kind)).toEqual(['columns', 'text', 'button', 'divider']);
    expect(stored[0]).toEqual(CONTENT.blocks[2]);
    expect(stored[1]).toEqual(CONTENT.blocks[0]);
  });

  it('G7: a text editor keeps its instance, its text and its undo through a move; undo never brings the old order back', async () => {
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    const surface = within(cards()[0]).getByTestId('correos-bloque-texto');
    const editor = editorOf(surface);
    act(() => {
      editor.commands.focus('end');
      editor.commands.insertContent(' escrito');
    });
    await keyboardDrag(handles()[0], 'ArrowDown', 2, 'Space');
    await waitFor(() => expect(kinds()).toEqual(['button', 'columns', 'text', 'divider']));
    const moved = within(cards()[2]).getByTestId('correos-bloque-texto');
    expect(editorOf(moved)).toBe(editor);
    expect(editor.isDestroyed).toBe(false);
    expect(editor.getText()).toBe('Primero inventado escrito');
    act(() => {
      editor.commands.undo();
    });
    expect(editor.getText()).toBe('Primero inventado');
    expect(kinds()).toEqual(['button', 'columns', 'text', 'divider']);
  });

  it('version B’s own list is a list of its own: its handles move B only', async () => {
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    fireEvent.click(screen.getByTestId('correos-editor-ab-activar'));
    fireEvent.click(screen.getByTestId('correos-editor-ab-propio'));
    const listB = screen.getByTestId('correos-editor-bloques-b');
    const handlesB = within(listB).getAllByTestId('correos-b-bloque-arrastrar');
    expect(handlesB).toHaveLength(4);
    expect(handlesB[0]).toHaveAccessibleName('Arrastrar el bloque 1 de 4: texto de la versión B');
    await keyboardDrag(handlesB[0], 'ArrowDown', 1, 'Space');
    await waitFor(() => expect(within(listB).getAllByTestId('correos-b-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['button', 'text', 'columns', 'divider']));
    expect(kinds()).toEqual(['text', 'button', 'columns', 'divider']);
    // Two contexts: the A handles and the B handles are described by different instructions elements.
    expect(handles()[0].getAttribute('aria-describedby')).not.toBe(handlesB[0].getAttribute('aria-describedby'));
  });

  it('a read-only campaign shows no handle (as it shows no up and down buttons)', () => {
    const campaign: CampaignDetail = {
      id: '88888888-8888-4888-8888-888888888888',
      subject: 'Asunto inventado',
      previewLine: '',
      blocks: CONTENT.blocks,
      target_list_ids: [],
      state: 'sent',
      editable: false,
      scheduled_at: null,
      send_started_at: null,
      completed_at: null,
      stopped_at: null,
      cancelled_at: null,
      cancel_reason: null,
      created_at: '2026-12-07T12:00:00Z',
      updated_at: '2026-12-07T12:00:00Z',
    } as CampaignDetail;
    render(<CampaignEditor campaign={campaign} brand={EDITOR_BRAND} />);
    expect(cards()).toHaveLength(4);
    expect(screen.queryByTestId('correos-bloque-arrastrar')).toBeNull();
    expect(screen.queryByTestId('correos-bloque-subir')).toBeNull();
    expect(document.querySelector('[data-drag-handle]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------

const frameDoc = () => (screen.getByTestId('correos-editor-en-correo-marco') as HTMLIFrameElement).contentDocument!;
async function framed(): Promise<Document> {
  await waitFor(() => expect(frameDoc().querySelector('[data-testid="correos-editor-en-correo-hoja"]')).not.toBeNull());
  const doc = frameDoc();
  boxesFor(doc.defaultView as Window & typeof globalThis);
  return doc;
}

describe('G2, G6: the editable picture’s own list', () => {
  function Picture({ blocks, seen }: { blocks: Block[]; seen: (rows: EditorBlock[]) => void }) {
    const [rows, setRows] = useState<EditorBlock[]>(() => toEditorBlocks(blocks, { openText: true }));
    seen(rows);
    const [selected, setSelected] = useState<string | null>(null);
    return <EmailPicture look={LOOK} brand={EDITOR_BRAND} blocks={rows} setBlocks={setRows} selectedKey={selected} onSelect={setSelected} version="A" />;
  }
  const WITH_HEADER: Block[] = [{ kind: 'header-picture', url: 'https://example.test/cabecera.png', description: 'Cabecera inventada' }, ...CONTENT.blocks];

  it('a handle on every block but the header picture; none on the logo or the footer; drawn after the block, over its margin', async () => {
    render(<Picture blocks={WITH_HEADER} seen={() => undefined} />);
    const doc = await framed();
    const blocks = Array.from(doc.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-bloque"]'));
    const found = Array.from(doc.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-arrastrar"]'));
    expect(found).toHaveLength(4);
    expect(blocks[0].querySelector('[data-testid="correos-editor-en-correo-arrastrar"]')).toBeNull();
    // Hidden until the block is under the pointer or selected (so not reachable with Tab either); its name is ready.
    expect(found[0]).toHaveAttribute('aria-label', 'Arrastrar el bloque 2 de 5: texto');
    expect(doc.querySelector('[data-part="logo"] [data-drag-handle], [data-part="footer"] [data-drag-handle]')).toBeNull();
    // Over the margin, out of the flow: the block's drawing stays its first child, the handle is positioned.
    expect(blocks[1].lastElementChild).toBe(found[0]);
    expect(found[0].style.position).toBe('absolute');
    expect(blocks[1].style.position).toBe('relative');
    expect(blocks[1].style.top).toBe('');
    // Inside a block's columns there is nothing to drop on: one handle per block, none inside its sides.
    expect(blocks[3].querySelectorAll('[data-drag-handle]')).toHaveLength(1);
  });

  it('a keyboard drag on a picture handle reorders the same list; the moved block is selected; Escape puts it back', async () => {
    let rows: EditorBlock[] = [];
    render(<Picture blocks={CONTENT.blocks} seen={(next) => (rows = next)} />);
    const doc = await framed();
    const handle = doc.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-arrastrar"]')[0];
    await keyboardDrag(handle, 'ArrowDown', 1, 'Space');
    await waitFor(() => expect(rows.map((block) => block.kind)).toEqual(['button', 'text', 'columns', 'divider']));
    const blocks = Array.from(doc.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-bloque"]'));
    expect(blocks.map((block) => block.getAttribute('data-kind'))).toEqual(['button', 'text', 'columns', 'divider']);
    expect(blocks[1]).toHaveAttribute('data-selected', 'true');
    await keyboardDrag(blocks[1].querySelector<HTMLElement>('[data-drag-handle]')!, 'ArrowDown', 1, 'Escape');
    expect(rows.map((block) => block.kind)).toEqual(['button', 'text', 'columns', 'divider']);
    // Escape put the block back and kept the selection (it belonged to the drag).
    expect(doc.querySelectorAll('[data-testid="correos-editor-en-correo-bloque"]')[1]).toHaveAttribute('data-selected', 'true');
    // The stored form is the same blocks, only in the new order.
    expect(toStoredBlocks(rows)).toEqual([CONTENT.blocks[1], CONTENT.blocks[0], CONTENT.blocks[2], CONTENT.blocks[3]]);
  });

  it('in the whole editor a move in the picture reorders the form too (one state)', async () => {
    wide = true;
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={CONTENT} />);
    const doc = await framed();
    const handle = doc.querySelectorAll<HTMLElement>('[data-testid="correos-editor-en-correo-arrastrar"]')[1];
    await keyboardDrag(handle, 'ArrowUp', 1, 'Space');
    await waitFor(() => expect(kinds()).toEqual(['button', 'text', 'columns', 'divider']));
    // The selection followed the block (by its key): its card is marked.
    expect(cards()[0]).toHaveAttribute('data-selected', 'true');
  });
});
