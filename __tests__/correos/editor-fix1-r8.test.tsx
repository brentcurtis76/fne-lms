// @vitest-environment jsdom
/**
 * Release 8, fix round 1: the editor's side of the code reader's must-fix findings. Invented data.
 *   - Point 3 (T7): an old text that the rich body's limits would refuse opens as it was written, with a notice, and
 *     is saved back unchanged; the save path accepts it and stores the same string.
 *   - Point 5 (E6): A in flight; a change starts B's wait; A comes back 429; B succeeds; A's retry never replaces
 *     B (fake timers).
 *   - Point 6 (T2): lists in the editor hold only what the stored tree holds: after each action the document the
 *     editor shows equals the document that converting to the tree and back gives.
 */
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { toEditorBlocks, toStoredBlocks } from '../../components/correos/campaign-screens';
import { editorBrand } from '../../components/correos/editor-brand';
import { LIVE_PREVIEW_URL, LiveEmailPanel, useLiveEmail, type LivePayload } from '../../components/correos/LiveEmail';
import { docToRich, richToDoc } from '../../components/correos/rich-convert';
import { RichTextEditor, RICH_EDITOR_WORDS } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import { parseCampaignInput } from '../../lib/correos/campaigns';
import { MAX_RICH_CHARACTERS, MAX_RICH_LIST_ITEMS, MAX_RICH_NODES, stringToRich } from '../../lib/correos/rich';
import type { Block, RichBody, TextBody } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);
const ID = '99999999-9999-4999-8999-999999999999';

beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const paragraphs = (n: number) => Array.from({ length: n }, (_, i) => `Párrafo ${i + 1}.`).join('\n\n');
const bullets = (n: number) => Array.from({ length: n }, (_, i) => `- punto ${i + 1}`).join('\n');
const OVER: [string, string][] = [
  ['20,001 characters', 'a'.repeat(MAX_RICH_CHARACTERS + 1)],
  ['201 paragraphs', paragraphs(MAX_RICH_NODES + 1)],
  ['101 bullets', bullets(MAX_RICH_LIST_ITEMS + 1)],
];

// ---------------------------------------------------------------------------------------------------------
// Point 3
// ---------------------------------------------------------------------------------------------------------

describe('point 3 (T7): an old text longer than the new editor allows stays saveable without editing', () => {
  for (const [what, old] of OVER) {
    it(`${what}: opened by the editor and saved untouched, the server accepts it and stores the same string`, () => {
      const blocks: Block[] = [
        { kind: 'text', body: old },
        { kind: 'highlight', body: old },
        { kind: 'columns', left: { text: old }, right: {} },
      ];
      const sent = toStoredBlocks(toEditorBlocks(blocks, { openText: true }));
      expect(sent).toEqual(blocks);
      const parsed = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks: sent, listIds: [] }, BRAND);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.input.blocks).toEqual(blocks);
    });
  }

  it('at the limits the old text still opens formatted (and saves in its rich form)', () => {
    for (const old of ['a'.repeat(MAX_RICH_CHARACTERS), paragraphs(MAX_RICH_NODES), bullets(MAX_RICH_LIST_ITEMS)]) {
      const sent = toStoredBlocks(toEditorBlocks([{ kind: 'text', body: old }], { openText: true }));
      expect(sent).toEqual([{ kind: 'text', body: stringToRich(old) }]);
      expect(parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks: sent, listIds: [] }, BRAND).ok).toBe(true);
    }
  });

  it('the editor shows it as written with a notice, and a save without touching it sends it back unchanged', async () => {
    const old = bullets(MAX_RICH_LIST_ITEMS + 1);
    const calls: { method: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );
    const campaign = {
      id: ID,
      subject: 'Campaña inventada',
      previewLine: '',
      blocks: [{ kind: 'text', body: old }],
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
    } as unknown as CampaignDetail;
    render(<CampaignEditor campaign={campaign} brand={EDITOR_BRAND} />);
    const field = screen.getByTestId('correos-bloque-texto');
    expect(field.tagName).toBe('TEXTAREA');
    expect(field).toHaveValue(old);
    const notice = screen.getByTestId('correos-bloque-texto-antiguo');
    expect(notice).toHaveTextContent('más largo de lo que el editor nuevo permite');
    expect(notice).toHaveTextContent('El texto tiene una lista de más de 100 puntos.');
    expect(field.getAttribute('aria-describedby')).toContain(notice.id);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    const saved = calls.find((call) => call.method === 'PATCH')?.body as { blocks: Block[] };
    expect(saved.blocks).toEqual([{ kind: 'text', body: old }]);
  });

  it('the admin can edit it there; it stays a string (no switch under the cursor); read only, it is shown formatted', () => {
    const old = 'a'.repeat(MAX_RICH_CHARACTERS + 1);
    const seen: TextBody[] = [];
    function Harness() {
      const [value, setValue] = useState<TextBody>(old);
      return (
        <RichTextEditor
          value={value}
          onChange={(body) => {
            seen.push(body);
            setValue(body);
          }}
          label="Texto"
          testId="correos-bloque-texto"
        />
      );
    }
    render(<Harness />);
    fireEvent.change(screen.getByTestId('correos-bloque-texto'), { target: { value: 'corto' } });
    expect(seen).toEqual(['corto']);
    expect(screen.getByTestId('correos-bloque-texto').tagName).toBe('TEXTAREA');
    cleanup();
    render(<RichTextEditor value={old} onChange={() => undefined} label="Texto" readOnly testId="correos-bloque-texto" />);
    expect(screen.getByTestId('correos-bloque-texto').tagName).not.toBe('TEXTAREA');
    expect(screen.queryByTestId('correos-bloque-texto-antiguo')).toBeNull();
    expect(RICH_EDITOR_WORDS.oldTooLong).toMatch(/Puedes guardar/);
  });
});

// ---------------------------------------------------------------------------------------------------------
// Point 5
// ---------------------------------------------------------------------------------------------------------

function LiveHarness({ payload }: { payload: LivePayload }) {
  const state = useLiveEmail(payload, { delayMs: 30, retryMs: 60 });
  return <LiveEmailPanel state={state} subject={payload.subject} />;
}
const PAYLOAD = (subject: string): LivePayload => ({ subject, previewLine: '', blocks: [{ kind: 'text', body: stringToRich('x') }] });

describe('point 5 (E6): an older answer never replaces a newer one, also through a retry', () => {
  it('A in flight; B’s wait starts; A answers 429; B succeeds; A’s retry never comes and never shows', async () => {
    vi.useFakeTimers();
    let answerA: (response: Response) => void = () => undefined;
    const signals: Record<string, AbortSignal | undefined> = {};
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url !== LIVE_PREVIEW_URL) return Promise.resolve(new Response('{}', { status: 404 }));
        const subject = (JSON.parse(String(init?.body)) as LivePayload).subject;
        sent.push(subject);
        signals[subject] = init?.signal ?? undefined;
        if (subject === 'A') {
          // Held until the test answers it (a fake server that does not stop on abort, the worst case).
          return new Promise<Response>((resolve) => {
            answerA = resolve;
          });
        }
        return Promise.resolve(new Response(JSON.stringify({ subject, html: `<p>correo ${subject}</p>`, text: subject, bytes: 10, tooLarge: false }), { status: 200 }));
      })
    );
    const frame = () => screen.queryByTestId('correos-editor-correo');

    const { rerender } = render(<LiveHarness payload={PAYLOAD('A')} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30); // A goes out and is held
    });
    expect(sent).toEqual(['A']);
    rerender(<LiveHarness payload={PAYLOAD('B')} />); // B's wait starts
    expect(signals.A?.aborted).toBe(true); // the change cancels A's request
    await act(async () => {
      answerA(new Response(JSON.stringify({ error: 'Demasiadas solicitudes', retryAfter: 0.05 }), { status: 429, headers: { 'Retry-After': '0.05' } }));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30); // B goes out and succeeds
    });
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo B</p>');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000); // long past A's retry
    });
    expect(sent).toEqual(['A', 'B']);
    expect(frame()).toHaveAttribute('srcdoc', '<p>correo B</p>');
    expect(screen.getByTestId('correos-editor-vista-viva-aviso')).toHaveTextContent('');
  });
});

// ---------------------------------------------------------------------------------------------------------
// Point 6
// ---------------------------------------------------------------------------------------------------------

type Tiptap = {
  getJSON: () => unknown;
  isActive: (name: string) => boolean;
  commands: { setTextSelection: (pos: number) => boolean; selectAll: () => boolean; insertContent: (value: unknown) => boolean };
  view: { pasteHTML: (html: string, event?: Event) => boolean };
  state: { doc: { content: { size: number } } };
};
const editorOf = (element: HTMLElement) => (element as unknown as { editor: Tiptap }).editor;

/** The document the editor shows, and the one converting it to the stored tree and back gives. */
function shownAndStored(element: HTMLElement) {
  const shown = editorOf(element).getJSON();
  return { shown, stored: richToDoc(docToRich(shown, { colors: EDITOR_BRAND.sheetTextKeys })) };
}

const LIST: RichBody = { format: 'rich', version: 1, nodes: [{ type: 'paragraph', content: [{ type: 'text', text: 'Antes' }] }, { type: 'list', items: [[{ type: 'text', text: 'uno' }], [{ type: 'text', text: 'dos' }]] }] };

function ListEditor({ onBody }: { onBody?: (body: TextBody) => void }) {
  const [value, setValue] = useState<TextBody>(LIST);
  return (
    <RichTextEditor
      value={value}
      onChange={(body) => {
        setValue(body);
        onBody?.(body);
      }}
      brand={EDITOR_BRAND}
      label="Texto"
      testId="correos-bloque-texto"
    />
  );
}

/** A paste through ProseMirror's own paste path (jsdom has no ClipboardEvent: a plain «paste» event stands in). */
function paste(element: HTMLElement, html: string) {
  editorOf(element).view.pasteHTML(html, new Event('paste'));
}

/** The document position inside the bullet whose text is `word`. */
function positionIn(element: HTMLElement, word: string): number {
  const json = JSON.stringify(editorOf(element).getJSON());
  // Walk ProseMirror's own document for the text's position.
  const doc = (editorOf(element) as unknown as { state: { doc: { descendants: (f: (node: { isText: boolean; text?: string }, pos: number) => void) => void } } }).state.doc;
  let found = -1;
  doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === word) found = pos + 1;
  });
  if (found < 0) throw new Error(`«${word}» not found in ${json}`);
  return found;
}

describe('point 6 (T2): lists are shown as they are saved', () => {
  it('inside a bullet the alignment buttons do nothing (they are off)', () => {
    render(<ListEditor />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(positionIn(surface, 'dos'));
    });
    expect(screen.getByTestId('correos-texto-centro')).toBeDisabled();
    expect(screen.getByTestId('correos-texto-izquierda')).toBeDisabled();
    fireEvent.click(screen.getByTestId('correos-texto-centro'));
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    expect(surface.querySelector('li p[style*="center"]')).toBeNull();
  });

  it('centring a selection that takes in a list centres the paragraph and leaves the bullets at the left', () => {
    render(<ListEditor />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(positionIn(surface, 'Antes'));
    });
    fireEvent.click(screen.getByTestId('correos-texto-centro'));
    act(() => {
      editorOf(surface).commands.selectAll();
    });
    act(() => {
      (editorOf(surface) as unknown as { chain: () => { setTextAlign: (a: string) => { run: () => boolean } } }).chain().setTextAlign('center').run();
    });
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    expect(surface.querySelector('p[style*="center"]')).toHaveTextContent('Antes');
    expect(surface.querySelector('li p[style*="center"]')).toBeNull();
  });

  it('pasted aligned bullets lose their alignment in the editor at once', () => {
    render(<ListEditor />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(editorOf(surface).state.doc.content.size - 1);
    });
    act(() => {
      paste(surface, '<ul><li><p style="text-align: center">pegado</p></li><li><p style="text-align: center">otro</p></li></ul>');
    });
    expect(surface).toHaveTextContent('pegado');
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    expect(surface.querySelector('li p[style*="center"]')).toBeNull();
  });

  it('Tab in a bullet does not nest it (and the key is left to move the focus)', () => {
    render(<ListEditor />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(positionIn(surface, 'dos'));
    });
    const event = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true });
    act(() => {
      surface.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(surface.querySelectorAll('ul ul')).toHaveLength(0);
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
  });

  it('pasted nested bullets are flattened in the editor at once, in their order', () => {
    const bodies: TextBody[] = [];
    render(<ListEditor onBody={(body) => bodies.push(body)} />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(editorOf(surface).state.doc.content.size - 1);
    });
    act(() => {
      paste(surface, '<ul><li><p>tres</p><ul><li><p>tres a</p><ul><li><p>tres a i</p></li></ul></li></ul></li><li><p>cuatro</p></li></ul>');
    });
    expect(surface.querySelectorAll('ul ul')).toHaveLength(0);
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    const items = Array.from(surface.querySelectorAll('li')).map((li) => li.textContent);
    // Pasted at the end of «dos», the first pasted bullet joins it (as a paste does); the inner ones follow it.
    expect(items).toEqual(['uno', 'dostres', 'tres a', 'tres a i', 'cuatro']);
    // What is given out is what is shown.
    expect(bodies[bodies.length - 1]).toEqual(docToRich(shown, { colors: EDITOR_BRAND.sheetTextKeys }));
  });

  // Fix round 2 (T2): a list inside a bullet is read where it stands, so the words keep the order they were pasted in,
  // and a piece of a bullet that holds no text gives no bullet.
  /** The editor's document as lines: «- » and the text for a bullet, the text alone for a paragraph. */
  function linesOf(element: HTMLElement): string[] {
    const textOf = (node: { text?: string; content?: unknown[] }): string =>
      typeof node.text === 'string' ? node.text : (node.content ?? []).map((child) => textOf(child as never)).join('');
    const doc = editorOf(element).getJSON() as { content: { type: string; content?: unknown[] }[] };
    return doc.content.flatMap((node) =>
      node.type === 'bulletList' || node.type === 'orderedList' ? (node.content ?? []).map((item) => `- ${textOf(item as never)}`) : [textOf(node)],
    );
  }
  /** The stored body as the same lines. */
  function storedLines(body: TextBody): string[] {
    if (typeof body === 'string' || body.format !== 'rich') throw new Error('not a rich body');
    const text = (content: { type: string; text?: string }[]) => content.map((inline) => (inline.type === 'text' ? inline.text : '\n')).join('');
    return body.nodes.flatMap((node) => (node.type === 'list' ? node.items.map((item) => `- ${text(item)}`) : [text(node.content)]));
  }

  const PASTED_IN_ORDER: [string, string, string[]][] = [
    ['text, a nested list, more text', '<ul><li><p>A</p><ul><li><p>B</p></li></ul><p>C</p></li></ul>', ['- A', '- B', '- C']],
    [
      'two levels, with text around each nested list',
      '<ul><li><p>A</p><ul><li><p>B</p><ul><li><p>C</p></li></ul><p>D</p></li></ul><p>E</p></li></ul>',
      ['- A', '- B', '- C', '- D', '- E'],
    ],
    // The editor's paste itself lifts the text after the inner list out of the list; the order holds and no empty bullet.
    ['a nested list with no text before it', '<ul><li><ul><li><p>B</p></li></ul><p>C</p></li></ul>', ['- B', 'C']],
  ];

  function pastedIntoEmptyEditor(put: (surface: HTMLElement) => void) {
    const bodies: TextBody[] = [];
    render(<ListEditor onBody={(body) => bodies.push(body)} />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.selectAll();
    });
    act(() => {
      put(surface);
    });
    return { surface, body: bodies[bodies.length - 1] };
  }

  it.each(PASTED_IN_ORDER)('pasted nested bullets keep the order of the words: %s', (_name, html, expected) => {
    const { surface, body } = pastedIntoEmptyEditor((element) => paste(element, html));
    expect(surface.querySelectorAll('ul ul')).toHaveLength(0);
    expect(linesOf(surface)).toEqual(expected);
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    expect(body).toEqual(docToRich(shown, { colors: EDITOR_BRAND.sheetTextKeys }));
    expect(storedLines(body)).toEqual(expected);
  });

  it('a bullet whose nested list has no text before it gives no empty bullet', () => {
    const item = (...content: unknown[]) => ({ type: 'listItem', content });
    const para = (text?: string) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' });
    const list = (...items: unknown[]) => ({ type: 'bulletList', content: items });
    const { surface, body } = pastedIntoEmptyEditor((element) => {
      editorOf(element).commands.insertContent([list(item(para('A')), item(para(), list(item(para('B'))), para('C')), item(para(), list(item(para('D')))))]);
    });
    expect(surface.querySelectorAll('ul ul')).toHaveLength(0);
    expect(linesOf(surface)).toEqual(['- A', '- B', '- C', '- D']);
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
    expect(body).toEqual(docToRich(shown, { colors: EDITOR_BRAND.sheetTextKeys }));
    expect(storedLines(body)).toEqual(['- A', '- B', '- C', '- D']);
  });

  it('a list typed inside a bullet («- ») is flattened too', () => {
    render(<ListEditor />);
    const surface = screen.getByTestId('correos-bloque-texto');
    act(() => {
      editorOf(surface).commands.setTextSelection(positionIn(surface, 'dos'));
    });
    act(() => {
      editorOf(surface).commands.insertContent({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'dentro' }] }] }] });
    });
    expect(surface.querySelectorAll('ul ul')).toHaveLength(0);
    const { shown, stored } = shownAndStored(surface);
    expect(shown).toEqual(stored);
  });
});
