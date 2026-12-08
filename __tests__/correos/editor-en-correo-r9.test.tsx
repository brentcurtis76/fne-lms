// @vitest-environment jsdom
/**
 * Release 9, part 9a: typing inside the email (scenarios I1 to I13). The editable picture draws every block kind
 * from a content tree with the template's own views; typing in it reaches the editor's one state once; the form and
 * the picture mount the same body twice and stay in step without a loop, without moving the caret of the side being
 * typed in and without losing a keystroke; a block is selected by click and by keyboard and cleared with Escape or a
 * click outside; the switch to the real email; nothing of it below `xl`; version B; and whatever is typed or pasted
 * in the picture, only the allowed shapes reach `onChange`. Every route is a fake `fetch`; invented data only.
 */
import React, { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { EditorContent } from '@tiptap/react';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import { toEditorBlocks, toStoredBlocks, type EditorBlock } from '../../components/correos/campaign-screens';
import { editorBrand } from '../../components/correos/editor-brand';
import { EmailPicture, PICTURE_WORDS } from '../../components/correos/EmailPicture';
import { LIVE_PREVIEW_URL } from '../../components/correos/LiveEmail';
import { docToRich } from '../../components/correos/rich-convert';
import { RichTextEditor, useRichBody } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import { BlockView } from '../../lib/correos/template';
import { validateBlocks, validateRichBody } from '../../lib/correos/validate';
import type { Block, EmailContent, RichBody, RichInline, RichNode, TextBody } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);
const LOOK = EDITOR_BRAND.look!;

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string, marks: Record<string, unknown> = {}): RichInline => ({ type: 'text', text: value, ...marks }) as RichInline;

/** Every kind, every text place (the picture draws all of them). */
const EVERY_KIND: Block[] = [
  { kind: 'header-picture', url: 'https://example.test/cabecera.png', description: 'Cabecera inventada' },
  { kind: 'text', title: 'Título inventado', body: rich(p(text('Texto inventado'))) },
  { kind: 'picture', url: 'https://example.test/a.png', description: 'Una imagen', link: 'https://example.test/a' },
  { kind: 'button', label: 'Ver más', link: 'https://example.test/b' },
  {
    kind: 'columns',
    left: { text: rich(p(text('Lado izquierdo'))), button: { label: 'Ir', link: 'https://example.test/l' } },
    right: { picture: { url: 'https://example.test/r.png', description: 'Derecha' }, text: rich(p(text('Lado derecho'))) },
  },
  { kind: 'divider' },
  { kind: 'spacer', height: 'large' },
  { kind: 'highlight', body: rich(p(text('Destacado inventado'))), background: 'dorado' },
  { kind: 'text', body: rich(p(text('Sobre color'))), background: 'azul' },
];

type TiptapLike = {
  commands: {
    setContent: (doc: unknown, emit: boolean) => boolean;
    insertContent: (content: unknown) => boolean;
    setTextSelection: (pos: number) => boolean;
    focus: (position?: unknown) => boolean;
    undo: () => boolean;
  };
  getJSON: () => unknown;
  getText: () => string;
  state: { selection: { from: number; to: number }; doc: { content: { size: number } } };
  view: { pasteHTML: (html: string) => boolean; dom: HTMLElement };
  isDestroyed: boolean;
};
const editorOf = (element: HTMLElement) => {
  const editor = (element as unknown as { editor?: TiptapLike }).editor;
  if (!editor) throw new Error('not a rich text editor');
  return editor;
};
/** An element's tree as plain values: tags, attributes (lower case, the style as the browser reads it) and text. */
function shapeOf(element: Element): unknown {
  return Array.from(element.childNodes).map((node) => {
    if (node.nodeType !== 1) return `${node.nodeType}:${node.textContent}`;
    const child = node as HTMLElement;
    const attributes = Object.fromEntries(
      Array.from(child.attributes)
        .filter((attribute) => attribute.name.toLowerCase() !== 'style')
        .map((attribute) => [attribute.name.toLowerCase(), attribute.value])
    );
    return { tag: child.tagName, attributes, style: child.style.cssText, children: shapeOf(child) };
  });
}

const bodyOf = (element: HTMLElement) => docToRich(editorOf(element).getJSON() as never, { colors: EDITOR_BRAND.sheetTextKeys });

let wide = true;
const listeners = new Set<() => void>();

// ProseMirror asks the layout for rectangles that jsdom does not draw; the picture asks for the window's width.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
  // jsdom has no clipboard event; ProseMirror's own paste path makes one (its data stays empty).
  if (typeof globalThis.ClipboardEvent === 'undefined') {
    (globalThis as { ClipboardEvent?: unknown }).ClipboardEvent = class extends Event {
      clipboardData = null;
    };
  }
});

beforeEach(() => {
  wide = true;
  router.push.mockReset();
  router.replace.mockReset();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return query === '(min-width: 1280px)' ? wide : false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }))
  );
});

afterEach(() => {
  cleanup();
  listeners.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Answer = { status: number; body: unknown };
function fakeFetch(answer: (body: { subject: string }) => Answer = () => ({ status: 200, body: { subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false } })) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url) !== LIVE_PREVIEW_URL) return new Response(JSON.stringify({ error: 'No encontrada' }), { status: 404 });
    const sent = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    const reply = answer(sent);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

function newEditor(content: EmailContent) {
  return render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={content} />);
}

/** The picture is drawn in a frame of its own: its document. */
const frameDoc = () => (screen.getByTestId('correos-editor-en-correo-marco') as HTMLIFrameElement).contentDocument!;
const inFrame = () => within(frameDoc().body);
const pictureBlocks = () => inFrame().getAllByTestId('correos-editor-en-correo-bloque');
const pictureTexts = () => inFrame().getAllByTestId('correos-editor-en-correo-texto');

/** The picture's frame, once its document is ready. */
async function framed(): Promise<void> {
  await waitFor(() => expect(frameDoc().querySelector('[data-testid="correos-editor-en-correo-hoja"]')).not.toBeNull());
}

// ---------------------------------------------------------------------------------------------------------

describe('I1, I9, I13: the picture draws every block kind from the content tree with the email’s own views', () => {
  function Picture({ blocks }: { blocks: Block[] }) {
    const [rows, setRows] = useState<EditorBlock[]>(() => toEditorBlocks(blocks, { openText: true }));
    return <EmailPicture look={LOOK} brand={EDITOR_BRAND} blocks={rows} setBlocks={setRows} selectedKey={null} onSelect={() => undefined} version="A" />;
  }

  it('one block in the picture per block, in order, with its kind; every rich body is a text to write in', async () => {
    render(<Picture blocks={EVERY_KIND} />);
    await framed();
    expect(pictureBlocks().map((element) => element.getAttribute('data-kind'))).toEqual(EVERY_KIND.map((block) => block.kind));
    // Text, the two column sides, the highlighted box, the coloured text: five surfaces.
    expect(pictureTexts()).toHaveLength(5);
    expect(pictureTexts().map((element) => element.textContent)).toEqual(['Texto inventado', 'Lado izquierdo', 'Lado derecho', 'Destacado inventado', 'Sobre color']);
    // Every block of this content is drawn (no placeholder).
    for (const element of pictureBlocks()) expect(element).toHaveAttribute('data-drawn', 'yes');
    // A text on a background is written in that background's colours, from the brand.
    const hex = EDITOR_BRAND.inkOn.azul;
    const rgb = `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
    // (The frame is another window: its elements are read as plain values.)
    expect(pictureTexts()[4].style.color).toBe(rgb);
  });

  it('pictures, buttons, lines and spaces are the email’s own drawing, element for element', async () => {
    render(<Picture blocks={EVERY_KIND} />);
    await framed();
    const byKind = (kind: string) => pictureBlocks().find((element) => element.getAttribute('data-kind') === kind)!;
    for (const block of EVERY_KIND.filter((item) => ['picture', 'button', 'divider', 'spacer'].includes(item.kind))) {
      const drawn = byKind(block.kind).firstElementChild!;
      const email = document.createElement('div');
      email.innerHTML = renderToStaticMarkup(<BlockView block={block} brand={{ ...LOOK, sender: { name: '', address: '' } }} />);
      expect(shapeOf(drawn)).toEqual(shapeOf(email));
    }
  });

  it('logo, header band and footer (legal lines and list links) are drawn, are not blocks and hold nothing to type in or follow', async () => {
    render(<Picture blocks={EVERY_KIND} />);
    await framed();
    const sheet = inFrame().getByTestId('correos-editor-en-correo-hoja');
    const logo = sheet.querySelector('[data-part="logo"] img')!;
    expect(logo).toHaveAttribute('src', BRAND.logo.url);
    expect(logo.closest('[data-testid="correos-editor-en-correo-bloque"]')).toBeNull();
    const footer = inFrame().getByTestId('correos-editor-en-correo-pie');
    for (const line of BRAND.footerLines) expect(footer).toHaveTextContent(line);
    expect(footer).toHaveTextContent('Darse de baja');
    expect(footer).toHaveTextContent('Preferencias de correo');
    expect(footer.querySelector('a, [contenteditable="true"], [tabindex]')).toBeNull();
    expect(footer.closest('[data-testid="correos-editor-en-correo-bloque"]')).toBeNull();
    // No admin text reaches the page as markup: typed HTML stays text.
    expect(sheet.innerHTML).not.toContain('dangerouslySetInnerHTML');
  });

  it('a block the email cannot draw yet (a picture without its file) is still a block, with a placeholder', async () => {
    render(<Picture blocks={[{ kind: 'picture', url: '', description: '' }]} />);
    await framed();
    expect(pictureBlocks()[0]).toHaveAttribute('data-drawn', 'no');
    expect(inFrame().getByTestId('correos-editor-en-correo-vacio')).toHaveTextContent(PICTURE_WORDS.notDrawn);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I2, I7: one state, typed from either side', () => {
  it('typing in the picture reaches the state once and the form shows it at once; typing in the form reaches the picture', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    const picture = pictureTexts()[0];
    const form = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(picture).commands.focus('end');
      editorOf(picture).commands.insertContent(' mundo');
    });
    expect(editorOf(form).getText()).toBe('Hola mundo');
    expect(bodyOf(form)).toEqual(bodyOf(picture));
    act(() => {
      editorOf(form).commands.focus('end');
      editorOf(form).commands.insertContent(' otra vez');
    });
    expect(editorOf(picture).getText()).toBe('Hola mundo otra vez');
    // Nothing is stored: no request but the live email's.
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.every(([url]) => url === LIVE_PREVIEW_URL)).toBe(true));
  });

  it('one keystroke in the picture is one change of the state, and the other mount gives out nothing (no loop)', async () => {
    const form = vi.fn();
    const picture = vi.fn();
    function Two() {
      const [rows, setRows] = useState<EditorBlock[]>(() => toEditorBlocks([{ kind: 'text', body: rich(p(text('Hola'))) }], { openText: true }));
      const block = rows[0] as Extract<EditorBlock, { kind: 'text' }>;
      return (
        <>
          <RichTextEditor
            value={block.body}
            onChange={(body) => {
              form(body);
              setRows((current) => current.map((item) => (item.kind === 'text' ? { ...item, body } : item)));
            }}
            brand={EDITOR_BRAND}
            label="Texto"
            testId="correos-bloque-texto"
          />
          <EmailPicture
            look={LOOK}
            brand={EDITOR_BRAND}
            blocks={rows}
            setBlocks={(change) => {
              picture(change);
              setRows(change);
            }}
            selectedKey={null}
            onSelect={() => undefined}
            version="A"
          />
        </>
      );
    }
    render(<Two />);
    await framed();
    const surface = pictureTexts()[0];
    act(() => {
      editorOf(surface).commands.focus('end');
      editorOf(surface).commands.insertContent('!');
    });
    expect(picture).toHaveBeenCalledTimes(1);
    expect(form).not.toHaveBeenCalled();
    act(() => {
      editorOf(screen.getByTestId('correos-bloque-texto')).commands.insertContent('?');
    });
    expect(form).toHaveBeenCalledTimes(1);
    expect(picture).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I2: the same body mounted twice keeps the caret of the side typed in and every keystroke', () => {
  /** One editor whose `value` the test hands in, as React would (also late, also an older one). */
  function Surface({ value, onChange }: { value: TextBody; onChange: (body: TextBody) => void }) {
    const editor = useRichBody({ value, onChange, brand: EDITOR_BRAND, attributes: { 'data-testid': 'superficie' } });
    return <EditorContent editor={editor} />;
  }

  it('fast typing: an older body of its own that arrives late changes nothing; a body from outside replaces the content', async () => {
    const given: TextBody[] = [];
    const start = rich(p(text('Hola')));
    const { rerender } = render(<Surface value={start} onChange={(body) => given.push(body)} />);
    const editor = editorOf(screen.getByTestId('superficie'));
    act(() => {
      editor.commands.focus('end');
      for (const letter of 'abcdefghij') editor.commands.insertContent(letter);
    });
    expect(given).toHaveLength(10);
    const caret = editor.state.selection.from;
    // React renders with an older body of this editor (typing faster than the renders): nothing moves.
    rerender(<Surface value={given[3]} onChange={(body) => given.push(body)} />);
    expect(editor.getText()).toBe('Holaabcdefghij');
    expect(editor.state.selection.from).toBe(caret);
    rerender(<Surface value={given[9]} onChange={(body) => given.push(body)} />);
    expect(editor.getText()).toBe('Holaabcdefghij');
    expect(editor.state.selection.from).toBe(caret);
    expect(given).toHaveLength(10);
    // A body from the other side replaces the content, and is not given back out (no loop).
    rerender(<Surface value={rich(p(text('Desde el formulario')))} onChange={(body) => given.push(body)} />);
    expect(editor.getText()).toBe('Desde el formulario');
    expect(given).toHaveLength(10);
  });

  it('typing fast in the picture of the whole editor loses nothing and leaves the caret at the end', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    const surface = pictureTexts()[0];
    const editor = editorOf(surface);
    act(() => editor.commands.focus('end'));
    const words = ' escrito muy rápido en el correo';
    for (const letter of words) {
      act(() => {
        editor.commands.insertContent(letter);
      });
    }
    expect(editor.getText()).toBe(`Hola${words}`);
    expect(editor.state.selection.from).toBe(editor.state.doc.content.size - 1);
    expect(editorOf(screen.getByTestId('correos-bloque-texto')).getText()).toBe(`Hola${words}`);
  });

  it('I8: undo and redo in the picture work on what was typed there', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    const surface = pictureTexts()[0];
    const editor = editorOf(surface);
    act(() => {
      editor.commands.focus('end');
      editor.commands.insertContent(' mundo');
    });
    act(() => {
      fireEvent.keyDown(surface, { key: 'z', ctrlKey: true });
    });
    expect(editor.getText()).toBe('Hola');
    expect(editorOf(screen.getByTestId('correos-bloque-texto')).getText()).toBe('Hola');
    act(() => {
      fireEvent.keyDown(surface, { key: 'z', ctrlKey: true, shiftKey: true });
    });
    expect(editor.getText()).toBe('Hola mundo');
    expect(editorOf(screen.getByTestId('correos-bloque-texto')).getText()).toBe('Hola mundo');
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I3, I8, I13: the toolbar inside the email and what reaches the state', () => {
  it('the shared toolbar acts on the text that has the caret in the picture, and the form shows it', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola mundo'))) }] });
    await framed();
    // Before any text had the caret, the buttons are off.
    expect(screen.getByTestId('correos-editor-en-correo-texto-negrita')).toBeDisabled();
    const surface = pictureTexts()[0];
    // jsdom does not move the focus into a contenteditable: the focus event the browser sends is sent here.
    fireEvent.focus(surface);
    act(() => {
      editorOf(surface).commands.setTextSelection({ from: 1, to: 5 } as unknown as number);
    });
    fireEvent.click(screen.getByTestId('correos-editor-en-correo-texto-negrita'));
    expect(surface.querySelector('strong')?.textContent).toBe('Hola');
    expect(screen.getByTestId('correos-bloque-texto').querySelector('strong')).toHaveTextContent('Hola');
    fireEvent.click(screen.getByTestId('correos-editor-en-correo-texto-titulo-grande'));
    expect(surface.querySelector('h2')?.textContent).toBe('Hola mundo');
    // The same buttons as the form, named as being in the email.
    expect(screen.getByRole('toolbar', { name: `Formato del texto${PICTURE_WORDS.toolbarSuffix}` })).toBeInTheDocument();
  });

  it('whatever is pasted or typed in the picture, only the allowed shapes reach the state', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    const surface = pictureTexts()[0];
    const editor = editorOf(surface);
    act(() => {
      editor.commands.focus('end');
      editor.view.pasteHTML(
        '<h1 style="color:red">Grande</h1><table><tr><td>celda</td></tr></table><img src="https://example.test/x.png"><p><span style="font-family:Comic Sans;color:#ff0000">rojo</span> <a href="javascript:alert(1)">malo</a> <a href="https://example.test/bien">bien</a></p><ol><li>uno<ul><li>dentro</li></ul></li></ol><script>alert(1)</script><b>&lt;b&gt;texto&lt;/b&gt;</b>'
      );
      editor.commands.insertContent('<div onclick="x()">más</div>');
    });
    const form = screen.getByTestId('correos-bloque-texto');
    const body = bodyOf(form);
    expect(validateRichBody(body, EDITOR_BRAND.sheetTextKeys)).toEqual([]);
    const stored = toStoredBlocks(toEditorBlocks([{ kind: 'text', body }], { openText: true }));
    expect(validateBlocks(stored, BRAND)).toEqual([]);
    const json = JSON.stringify(body);
    for (const bad of ['javascript', '<script', 'onclick', 'Comic', '#ff0000', 'table', 'img', 'style']) expect(json).not.toContain(bad);
    expect(json).toContain('https://example.test/bien');
    // The picture holds exactly what the form holds.
    expect(bodyOf(surface)).toEqual(body);
  });
});

describe('I2, I3 (release 9, fix 2): the picture’s toolbar follows the block’s background, and what the state drops leaves the picture', () => {
  const colourIds = () =>
    within(screen.getByTestId('correos-editor-en-correo-texto-colores'))
      .getAllByRole('button')
      .map((button) => button.getAttribute('data-testid'));
  const pictureColour = (key: string) => `correos-editor-en-correo-texto-color-${key}`;
  // The body as the shared state would hold it, read with every palette key, so a colour still in a document shows.
  const everyKey = EDITOR_BRAND.colors.map((entry) => entry.key);
  const fullBodyOf = (element: HTMLElement) => docToRich(editorOf(element).getJSON() as never, { colors: everyKey });

  it('a background changed in the form changes the colours the picture offers at once, before any other focus', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola mundo'))), background: 'azul' }] });
    await framed();
    const surface = pictureTexts()[0];
    fireEvent.focus(surface);
    act(() => {
      editorOf(surface).commands.setTextSelection({ from: 1, to: 5 } as unknown as number);
    });
    fireEvent.click(screen.getByTestId('correos-editor-en-correo-texto-color'));
    // On «Azul» white reads, so it is offered.
    expect(colourIds()).toContain(pictureColour('blanco'));
    fireEvent.click(screen.getByTestId('correos-editor-en-correo-texto-color'));

    // The admin turns the block white in the form; the picture's text keeps the toolbar (no new focus).
    fireEvent.click(screen.getByTestId('correos-bloque-fondo-blanco'));
    fireEvent.click(screen.getByTestId('correos-editor-en-correo-texto-color'));
    expect(colourIds()).not.toContain(pictureColour('blanco'));
    expect(colourIds()).toEqual([...EDITOR_BRAND.textKeysOn.blanco.map(pictureColour), 'correos-editor-en-correo-texto-color-ninguno']);
    // A colour chosen now is one the state keeps: picture, form and state agree.
    fireEvent.click(screen.getByTestId(pictureColour('azul')));
    const form = screen.getByTestId('correos-bloque-texto');
    expect(fullBodyOf(surface)).toEqual(rich(p(text('Hola', { color: 'azul' }), text(' mundo'))));
    expect(fullBodyOf(form)).toEqual(fullBodyOf(surface));
  });

  it('a colour the background refuses, set by any way, leaves the picture’s own document too (and the form never shows it)', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola mundo'))), background: 'blanco' }] });
    await framed();
    const surface = pictureTexts()[0];
    const form = screen.getByTestId('correos-bloque-texto');
    const editor = editorOf(surface) as unknown as { commands: { setTextSelection: (range: unknown) => boolean; setMark: (name: string, attrs: unknown) => boolean; insertContent: (content: unknown) => boolean } };
    // White on white: what a toolbar still holding an older background's list would do.
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'blanco' });
    });
    expect(surface.querySelector('[data-correos-color]')).toBeNull();
    expect(form.querySelector('[data-correos-color]')).toBeNull();
    expect(fullBodyOf(surface)).toEqual(rich(p(text('Hola mundo'))));
    expect(fullBodyOf(form)).toEqual(fullBodyOf(surface));

    // Chosen with nothing selected, it is not kept for the next letters either.
    act(() => {
      editor.commands.setTextSelection(11);
      editor.commands.setMark('paletteColor', { key: 'blanco' });
      editor.commands.insertContent('!');
    });
    expect(surface.querySelector('[data-correos-color]')).toBeNull();
    expect(fullBodyOf(surface)).toEqual(rich(p(text('Hola mundo!'))));
    expect(fullBodyOf(form)).toEqual(fullBodyOf(surface));

    // An allowed colour stays, on both sides.
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'azul' });
    });
    // (The picture's nodes belong to its frame's document: their text is read directly.)
    expect(surface.querySelector('[data-correos-color="azul"]')?.textContent).toBe('Hola');
    expect(form.querySelector('[data-correos-color="azul"]')).toHaveTextContent('Hola');
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I4, I12: selecting a block, by click and by keyboard; Escape and a click outside', () => {
  const CONTENT: EmailContent = {
    subject: 'Asunto inventado',
    previewLine: '',
    blocks: [
      { kind: 'text', body: rich(p(text('Primero'))) },
      { kind: 'button', label: 'Ver', link: 'https://example.test/v' },
      { kind: 'divider' },
    ],
  };

  it('a click selects a block: outlined, named, and its card in the form marked; another click moves it; Escape clears it', async () => {
    fakeFetch();
    newEditor(CONTENT);
    await framed();
    const [first, second] = pictureBlocks();
    expect(first).toHaveAccessibleName('Bloque 1 de 3: texto');
    expect(second).toHaveAccessibleName('Bloque 2 de 3: botón');
    fireEvent.click(second);
    expect(second).toHaveAttribute('data-selected', 'true');
    expect(second).toHaveAccessibleName(`Bloque 2 de 3: botón${PICTURE_WORDS.selected}`);
    const cards = screen.getAllByTestId('correos-bloque');
    expect(cards[1]).toHaveAttribute('data-selected', 'true');
    expect(within(cards[1]).getByTestId('correos-bloque-seleccionado')).toHaveTextContent(PICTURE_WORDS.selectedCard);
    // The card shows the block's own settings (the form's fields for a button).
    expect(within(cards[1]).getByTestId('correos-bloque-boton-texto')).toHaveValue('Ver');
    fireEvent.click(first);
    expect(first).toHaveAttribute('data-selected', 'true');
    expect(second).toHaveAttribute('data-selected', 'false');
    expect(cards[0]).toHaveAttribute('data-selected', 'true');
    expect(cards[1]).not.toHaveAttribute('data-selected');
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(first).toHaveAttribute('data-selected', 'false');
    expect(screen.queryByTestId('correos-bloque-seleccionado')).toBeNull();
  });

  it('every block is in the tab order; Enter selects the focused block, Escape leaves it; a click outside clears', async () => {
    fakeFetch();
    newEditor(CONTENT);
    await framed();
    const blocks = pictureBlocks();
    for (const block of blocks) expect(block).toHaveAttribute('tabindex', '0');
    blocks[2].focus();
    fireEvent.keyDown(blocks[2], { key: 'Enter' });
    expect(blocks[2]).toHaveAttribute('data-selected', 'true');
    expect(frameDoc().activeElement).toBe(blocks[2]);
    fireEvent.keyDown(blocks[2], { key: 'Escape' });
    expect(blocks[2]).toHaveAttribute('data-selected', 'false');
    // Escape inside a text leaves the text for its block.
    fireEvent.click(blocks[0]);
    const surface = pictureTexts()[0];
    act(() => editorOf(surface).commands.focus());
    fireEvent.keyDown(surface, { key: 'Escape', keyCode: 27 });
    expect(blocks[0]).toHaveAttribute('data-selected', 'false');
    expect(frameDoc().activeElement).toBe(blocks[0]);
    // A click outside the picture (but in the selected card) keeps it; anywhere else clears it.
    fireEvent.click(blocks[1]);
    fireEvent.mouseDown(within(screen.getAllByTestId('correos-bloque')[1]).getByTestId('correos-bloque-boton-texto'));
    expect(blocks[1]).toHaveAttribute('data-selected', 'true');
    fireEvent.mouseDown(screen.getByTestId('correos-editor-asunto'));
    expect(blocks[1]).toHaveAttribute('data-selected', 'false');
    // The footer and the logo are not blocks: a press there clears, and selects nothing.
    fireEvent.click(blocks[1]);
    fireEvent.mouseDown(inFrame().getByTestId('correos-editor-en-correo-pie'));
    expect(blocks[1]).toHaveAttribute('data-selected', 'false');
  });

  it('fix 5: the card’s mark «Seleccionado en el correo» is out of the flow; selecting and clearing change nothing else in the card', async () => {
    fakeFetch();
    newEditor(CONTENT);
    await framed();
    const blocks = pictureBlocks();
    const card = screen.getAllByTestId('correos-bloque')[1];
    const header = card.firstElementChild as HTMLElement;
    // The card is the mark's place in both states (the class does not come and go with the selection).
    expect(card.className).toMatch(/(^|\s)relative(\s|$)/);
    const headerAtRest = header.outerHTML;
    const withoutMark = () => {
      const copy = header.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[data-testid="correos-bloque-seleccionado"]').forEach((mark) => mark.remove());
      return copy.outerHTML;
    };

    const select = (index: number) => fireEvent.click(blocks[index]);
    const clears: [string, () => void][] = [
      ['a press outside', () => fireEvent.mouseDown(screen.getByTestId('correos-editor-asunto'))],
      ['Escape', () => fireEvent.keyDown(blocks[1], { key: 'Escape' })],
      ['another block selected', () => select(0)],
    ];
    for (const [how, clear] of clears) {
      select(1);
      const mark = within(card).getByTestId('correos-bloque-seleccionado');
      expect(mark).toHaveTextContent(PICTURE_WORDS.selectedCard);
      // Out of the flow, on one line, placed by the card itself (no positioned box between them).
      expect(mark.className).toMatch(/(^|\s)absolute(\s|$)/);
      expect(mark.className).toMatch(/(^|\s)whitespace-nowrap(\s|$)/);
      let between = mark.parentElement;
      while (between && between !== card) {
        expect(between.className, 'nothing between the mark and its card places it').not.toMatch(/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/);
        between = between.parentElement;
      }
      expect(card.className).toMatch(/(^|\s)relative(\s|$)/);
      // Apart from the mark the header is exactly as it is at rest: no class, element or word added for the selection.
      expect(withoutMark()).toBe(headerAtRest);
      clear();
      expect(blocks[1]).toHaveAttribute('data-selected', 'false');
      expect(within(card).queryByTestId('correos-bloque-seleccionado')).toBeNull();
      expect(header.outerHTML, `after ${how}`).toBe(headerAtRest);
      expect(card.className).toMatch(/(^|\s)relative(\s|$)/);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I5, I11, I10: the switch, the narrow screen and version B', () => {
  it('the picture by default; «Correo real» shows release 8’s panel; the notes and the 90 KB warning show with the picture too', async () => {
    fakeFetch(() => ({ status: 200, body: { subject: 's', html: '<p>correo grande</p>', text: '', bytes: 95_000, tooLarge: true } }));
    newEditor({ subject: '', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    expect(screen.getByTestId('correos-editor-modo-editar')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('correos-editor-modo-editar')).toHaveTextContent(PICTURE_WORDS.edit);
    expect(screen.getByTestId('correos-editor-modo-real')).toHaveTextContent(PICTURE_WORDS.real);
    expect(screen.getByTestId('correos-editor-en-correo')).toBeInTheDocument();
    expect(screen.queryByTestId('correos-editor-vista-viva')).toBeNull();
    // What is missing is said above the picture.
    expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('Falta el asunto: escríbelo para poder guardar el correo');
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Asunto inventado' } });
    await waitFor(() => expect(screen.getByTestId('correos-editor-gmail-cortado')).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByTestId('correos-editor-en-correo')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('correos-editor-modo-real'));
    expect(screen.queryByTestId('correos-editor-en-correo')).toBeNull();
    expect(screen.getByTestId('correos-editor-vista-viva')).toBeInTheDocument();
    expect(screen.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', '<p>correo grande</p>');
    expect(screen.getByTestId('correos-editor-ancho-computador')).toBeInTheDocument();
    expect(screen.getByTestId('correos-editor-gmail-cortado')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-editor-modo-editar'));
    expect(screen.getByTestId('correos-editor-en-correo')).toBeInTheDocument();
    await framed();
  });

  it('below xl (and so at 390) neither the picture nor the switch: the real email as in release 8', () => {
    wide = false;
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    expect(screen.queryByTestId('correos-editor-modo')).toBeNull();
    expect(screen.queryByTestId('correos-editor-en-correo')).toBeNull();
    expect(screen.getByTestId('correos-editor-vista-viva')).toBeInTheDocument();
  });

  it('turning the window narrow takes the picture away; wide again brings it back', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] });
    await framed();
    expect(screen.getByTestId('correos-editor-en-correo')).toBeInTheDocument();
    act(() => {
      wide = false;
      listeners.forEach((listener) => listener());
    });
    expect(screen.queryByTestId('correos-editor-en-correo')).toBeNull();
    expect(screen.queryByTestId('correos-editor-modo')).toBeNull();
    act(() => {
      wide = true;
      listeners.forEach((listener) => listener());
    });
    expect(screen.getByTestId('correos-editor-en-correo')).toBeInTheDocument();
    await framed();
  });

  it('version B: its own content has the same picture, and typing there changes version B only', async () => {
    fakeFetch();
    newEditor({ subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Versión A'))) }] });
    await framed();
    fireEvent.click(screen.getByTestId('correos-editor-ab-activar'));
    fireEvent.click(screen.getByTestId('correos-editor-ab-propio'));
    fireEvent.click(screen.getByTestId('correos-editor-ver-b'));
    await framed();
    expect(screen.getByTestId('correos-editor-en-correo')).toHaveAttribute('data-version', 'B');
    const surface = pictureTexts()[0];
    act(() => {
      editorOf(surface).commands.focus('end');
      editorOf(surface).commands.insertContent(' y B');
    });
    expect(editorOf(screen.getByTestId('correos-b-bloque-texto')).getText()).toBe('Versión A y B');
    expect(editorOf(screen.getByTestId('correos-bloque-texto')).getText()).toBe('Versión A');
    // A block of B selected in the picture marks B's card.
    fireEvent.click(pictureBlocks()[0]);
    expect(within(screen.getByTestId('correos-editor-bloques-b')).getByTestId('correos-b-bloque')).toHaveAttribute('data-selected', 'true');
    fireEvent.click(screen.getByTestId('correos-editor-ver-a'));
    await framed();
    expect(screen.getByTestId('correos-editor-en-correo')).toHaveAttribute('data-version', 'A');
    expect(pictureTexts()[0].textContent).toBe('Versión A');
  });

  it('a read-only campaign keeps release 8’s right side (nothing to type in)', () => {
    fakeFetch();
    render(
      <CampaignEditor
        campaign={{
          id: '88888888-8888-4888-8888-888888888888',
          subject: 'Asunto inventado',
          previewLine: '',
          blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }],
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
        }}
        brand={EDITOR_BRAND}
      />
    );
    expect(screen.queryByTestId('correos-editor-en-correo')).toBeNull();
    expect(screen.queryByTestId('correos-editor-modo')).toBeNull();
    expect(screen.getByTestId('correos-editor-vista-viva')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('I2, I7, G5 (release 9, fix 2): nothing can be typed or dragged while a save is on its way', () => {
  const CAMPAIGN_ID = '77777777-7777-4777-8777-777777777777';
  const CREATE_URL = '/api/admin/correos/campanas';
  const PATCH_URL = `/api/admin/correos/campanas/${CAMPAIGN_ID}`;
  type Pending = { url: string; method: string; body: { subject: string; blocks: Block[] }; answer: (status: number, body: unknown) => Promise<void> };

  /** The live preview answers at once; a save waits until the test answers it. */
  function lateSaves() {
    const pending: Pending[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url) === LIVE_PREVIEW_URL) return new Response(JSON.stringify({ subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false }), { status: 200 });
        return new Promise<Response>((resolve) => {
          pending.push({
            url: String(url),
            method: init?.method ?? 'GET',
            body: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
            answer: async (status, body) => {
              await act(async () => {
                resolve(new Response(JSON.stringify(body), { status }));
                await new Promise((done) => setTimeout(done, 0));
              });
            },
          });
        });
      })
    );
    return pending;
  }

  const editable = (element: HTMLElement) => element.getAttribute('contenteditable') === 'true';
  /** Everything an admin could change the email with: true when every one of them is off. */
  function allLocked(): void {
    expect(screen.getByTestId('correos-editor-asunto')).toBeDisabled();
    expect(screen.getByTestId('correos-editor-vista-previa')).toBeDisabled();
    for (const handle of screen.getAllByTestId('correos-bloque-arrastrar')) expect(handle).toBeDisabled();
    for (const button of screen.getAllByTestId('correos-bloque-subir')) expect(button).toBeDisabled();
    expect(screen.getByTestId('correos-agregar-texto')).toBeDisabled();
    for (const surface of screen.getAllByTestId('correos-bloque-texto')) expect(editable(surface)).toBe(false);
    for (const surface of pictureTexts()) expect(editable(surface)).toBe(false);
    for (const handle of inFrame().getAllByTestId('correos-editor-en-correo-arrastrar')) expect((handle as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('correos-editor-en-correo-texto-negrita')).toBeDisabled();
    // What shows that it is saving: the button is busy, and so is the form.
    expect(screen.getByTestId('correos-editor-guardar')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('correos-editor')).toHaveAttribute('aria-busy', 'true');
  }
  function noneLocked(): void {
    expect(screen.getByTestId('correos-editor-asunto')).not.toBeDisabled();
    for (const handle of screen.getAllByTestId('correos-bloque-arrastrar')) expect(handle).not.toBeDisabled();
    for (const surface of screen.getAllByTestId('correos-bloque-texto')) expect(editable(surface)).toBe(true);
    for (const surface of pictureTexts()) expect(editable(surface)).toBe(true);
    for (const handle of inFrame().getAllByTestId('correos-editor-en-correo-arrastrar')) expect((handle as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('correos-editor-guardar')).not.toHaveAttribute('aria-busy');
    expect(screen.getByTestId('correos-editor')).not.toHaveAttribute('aria-busy');
  }
  const TWO: EmailContent = {
    subject: 'Asunto inventado',
    previewLine: '',
    blocks: [
      { kind: 'text', body: rich(p(text('Primero'))) },
      { kind: 'text', body: rich(p(text('Segundo'))) },
    ],
  };
  const order = () => pictureTexts().map((surface) => surface.textContent);

  it('the first save: locked from «Guardar» until the saved campaign’s page takes over; a key on a handle moves nothing', async () => {
    const pending = lateSaves();
    newEditor(TWO);
    await framed();
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]).toMatchObject({ url: CREATE_URL, method: 'POST' });
    allLocked();
    // A keyboard pick-up on a handle (form or picture) does nothing while the save is on its way.
    for (const handle of [screen.getAllByTestId('correos-bloque-arrastrar')[0], inFrame().getAllByTestId('correos-editor-en-correo-arrastrar')[0]]) {
      fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      fireEvent.keyDown(handle.ownerDocument.activeElement ?? handle.ownerDocument.body, { key: 'ArrowDown', code: 'ArrowDown' });
      fireEvent.keyDown(handle.ownerDocument.activeElement ?? handle.ownerDocument.body, { key: ' ', code: 'Space' });
    }
    expect(order()).toEqual(['Primero', 'Segundo']);
    // The answer: the saved campaign's page opens with what was sent, and nothing could change meanwhile.
    await pending[0].answer(201, { id: CAMPAIGN_ID });
    expect(router.replace).toHaveBeenCalledWith(`/admin/correos/campanas/${CAMPAIGN_ID}?guardada=1`);
    expect(pending[0].body.blocks).toEqual(TWO.blocks);
    allLocked();
  });

  it('a failed save unlocks everything with nothing lost; the focus goes to the result, as on release 8', async () => {
    const pending = lateSaves();
    newEditor(TWO);
    await framed();
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Asunto cambiado' } });
    const save = screen.getByTestId('correos-editor-guardar');
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(pending).toHaveLength(1));
    allLocked();
    await pending[0].answer(500, { error: 'No se pudo guardar.' });
    noneLocked();
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('No se guardó.');
    expect(screen.getByTestId('correos-editor-asunto')).toHaveValue('Asunto cambiado');
    expect(order()).toEqual(['Primero', 'Segundo']);
    expect(document.activeElement).toBe(screen.getByTestId('correos-editor-resultado'));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('a later save (the campaign exists) is locked the same way while it is on its way, and unlocked after', async () => {
    const pending = lateSaves();
    render(
      <CampaignEditor
        campaign={{
          id: CAMPAIGN_ID,
          subject: 'Asunto inventado',
          previewLine: '',
          blocks: TWO.blocks,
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
        }}
        brand={EDITOR_BRAND}
      />
    );
    await framed();
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]).toMatchObject({ url: PATCH_URL, method: 'PATCH' });
    allLocked();
    await pending[0].answer(200, { ok: true });
    noneLocked();
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('Cambios guardados.');
  });
});
