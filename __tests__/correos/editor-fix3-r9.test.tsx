// @vitest-environment jsdom
/**
 * Release 9, fix 3. Invented data only; every route is a fake `fetch`.
 *
 * 1. A refused colour that leaves the editor at once (fix 2) and leaves the body as it was gives out no change.
 * 2. The save lock cannot stay on: the wait for the save's answer and the move to a new campaign's page have deadlines
 *    (fake timers, a request and a move that never settle), and every other way out still ends cleanly.
 * 3. A picture still uploading holds «Guardar» (the button, with its reason, and `save` itself) until the upload ends.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { LOCK_WORDS, OPEN_DEADLINE_MS, pageLoad, SAVE_DEADLINE_MS, UPLOAD_DEADLINE_MS } from '../../components/correos/editing-lock';
import { editorBrand } from '../../components/correos/editor-brand';
import { LIVE_PREVIEW_URL } from '../../components/correos/LiveEmail';
import { RichTextEditor } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import type { Block, EmailContent, RichBody, RichInline, RichNode, TextBody } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string, marks: Record<string, unknown> = {}): RichInline => ({ type: 'text', text: value, ...marks }) as RichInline;

type EditorLike = {
  commands: {
    setTextSelection: (range: unknown) => boolean;
    setMark: (name: string, attrs: unknown) => boolean;
    insertContent: (content: unknown) => boolean;
  };
};
const editorOf = (element: HTMLElement) => {
  const editor = (element as unknown as { editor?: EditorLike }).editor;
  if (!editor) throw new Error('not a rich text editor');
  return editor;
};

// ProseMirror asks the layout for rectangles that jsdom does not draw.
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
  vi.restoreAllMocks();
  router.replace.mockReset();
});

describe('1 (release 9, fix 3): a refused colour that leaves the body as it was gives out no change', () => {
  it('white on a white block: stripped at once and no onChange; an allowed colour and typing still give one each', () => {
    const changes: TextBody[] = [];
    render(
      <RichTextEditor
        value={rich(p(text('Hola mundo')))}
        onChange={(body) => changes.push(body)}
        brand={EDITOR_BRAND}
        background="blanco"
        label="Texto"
        testId="correos-bloque-texto"
      />
    );
    const surface = screen.getByTestId('correos-bloque-texto');
    const editor = editorOf(surface);

    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'blanco' });
    });
    expect(surface.querySelector('[data-correos-color]')).toBeNull();
    expect(changes).toEqual([]);

    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'azul' });
    });
    expect(changes).toEqual([rich(p(text('Hola', { color: 'azul' }), text(' mundo')))]);

    act(() => {
      editor.commands.setTextSelection(11);
      editor.commands.insertContent('!');
    });
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual(rich(p(text('Hola', { color: 'azul' }), text(' mundo!'))));
  });
});

// ---------------------------------------------------------------------------------------------------------

const CAMPAIGN_ID = '66666666-6666-4666-8666-666666666666';
const CREATE_URL = '/api/admin/correos/campanas';
const CAMPAIGN_URL = `/api/admin/correos/campanas/${CAMPAIGN_ID}`;
const SAVED_PAGE = `/admin/correos/campanas/${CAMPAIGN_ID}?guardada=1`;
const BLOCKS: Block[] = [{ kind: 'text', body: rich(p(text('Texto inventado'))) }];
const START: EmailContent = { subject: 'Asunto inventado', previewLine: '', blocks: BLOCKS };

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: CAMPAIGN_ID,
    subject: 'Asunto inventado',
    previewLine: '',
    blocks: BLOCKS,
    target_list_ids: [],
    state: 'draft',
    editable: true,
    scheduled_at: null,
    send_started_at: null,
    completed_at: null,
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    created_at: '2026-12-08T12:00:00Z',
    updated_at: '2026-12-08T12:00:00Z',
    ...overrides,
  } as CampaignDetail;
}

type Sent = { url: string; method: string; body: unknown; signal: AbortSignal | undefined; answer: (status: number, body: unknown) => void };

/** The live preview answers at once; a save waits until the test answers it (or for ever). */
function heldSaves() {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (String(url) === LIVE_PREVIEW_URL) {
        return Promise.resolve(new Response(JSON.stringify({ subject: 's', html: '<p>correo</p>', text: '', bytes: 100, tooLarge: false }), { status: 200 }));
      }
      return new Promise<Response>((resolve) => {
        sent.push({
          url: String(url),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
          signal: init?.signal ?? undefined,
          answer: (status, body) => resolve(new Response(JSON.stringify(body), { status })),
        });
      });
    })
  );
  return sent;
}

/** Lets the promises in flight run (no timer moves). */
const settle = async () => {
  await act(async () => {
    for (let round = 0; round < 10; round += 1) await Promise.resolve();
  });
};
/** Moves the fake clock on, with everything it starts. */
const pass = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
};

const subjectField = () => screen.getByTestId('correos-editor-asunto');
/** The form's fieldset is off: every field and button in it (`toBeDisabled` reads it the same way). */
const locked = () => (screen.getByTestId('correos-editor-campos') as HTMLFieldSetElement).disabled;
const resultText = () => screen.queryByTestId('correos-editor-resultado')?.textContent ?? '';

async function pressSave() {
  fireEvent.click(screen.getByTestId('correos-editor-guardar'));
  await settle();
}

describe('2 (release 9, fix 3): the save lock cannot stay on', () => {
  it('a first save whose answer never comes: unlocked after 30 s with the draft kept, and told to look at the list before saving again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldSaves();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    fireEvent.change(subjectField(), { target: { value: 'Asunto cambiado' } });
    await pressSave();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: CREATE_URL, method: 'POST' });
    expect(locked()).toBe(true);

    await pass(SAVE_DEADLINE_MS - 1);
    expect(locked()).toBe(true);
    expect(resultText()).toBe('');

    await pass(1);
    expect(locked()).toBe(false);
    expect(screen.getByTestId('correos-editor-guardar')).not.toHaveAttribute('aria-busy');
    expect(resultText()).toContain(LOCK_WORDS.firstLateTitle);
    expect(resultText()).toContain('puede que la campaña se haya guardado o que no');
    expect(resultText()).toContain('revisa la lista de campañas');
    expect(subjectField()).toHaveValue('Asunto cambiado');
    expect(screen.getByTestId('correos-bloque-texto')).toHaveTextContent('Texto inventado');
    expect(router.replace).not.toHaveBeenCalled();

    // A moment later the request itself is cancelled; an answer after the deadline changes nothing.
    await pass(1_000);
    expect(sent[0].signal?.aborted).toBe(true);
    sent[0].answer(201, { id: CAMPAIGN_ID });
    await settle();
    expect(router.replace).not.toHaveBeenCalled();
    expect(locked()).toBe(false);
  });

  it('a later save whose answer never comes: unlocked after 30 s with the changes kept on screen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.change(subjectField(), { target: { value: 'Asunto cambiado' } });
    await pressSave();
    expect(sent[0]).toMatchObject({ url: CAMPAIGN_URL, method: 'PATCH' });
    expect(locked()).toBe(true);
    await pass(SAVE_DEADLINE_MS);
    expect(locked()).toBe(false);
    expect(resultText()).toContain(LOCK_WORDS.laterLateTitle);
    expect(resultText()).toContain(LOCK_WORDS.laterLate);
    expect(subjectField()).toHaveValue('Asunto cambiado');
  });

  it('a later save answered in time is as before: unlocked, «Cambios guardados.», no timer left behind', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await pressSave();
    sent[0].answer(200, { ok: true });
    await settle();
    expect(locked()).toBe(false);
    expect(resultText()).toContain('Cambios guardados.');
    await pass(SAVE_DEADLINE_MS * 2);
    expect(resultText()).toContain('Cambios guardados.');
    expect(resultText()).not.toContain(LOCK_WORDS.laterLateTitle);
  });

  it('the move to the saved campaign’s page never settles: after 15 s the page is loaded whole; the new-email form never unlocks', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const load = vi.spyOn(pageLoad, 'to').mockImplementation(() => undefined);
    router.replace.mockReturnValue(new Promise(() => undefined));
    const sent = heldSaves();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    await pressSave();
    sent[0].answer(201, { id: CAMPAIGN_ID });
    await settle();
    expect(router.replace).toHaveBeenCalledWith(SAVED_PAGE);
    expect(locked()).toBe(true);

    await pass(OPEN_DEADLINE_MS - 1);
    expect(load).not.toHaveBeenCalled();
    expect(locked()).toBe(true);

    await pass(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(SAVED_PAGE);
    expect(resultText()).toContain(LOCK_WORDS.openingTitle);
    expect(resultText()).toContain(LOCK_WORDS.opening);
    expect(locked()).toBe(true);
    // The request's deadline was cleared by its answer: it never fires.
    await pass(SAVE_DEADLINE_MS * 2);
    expect(resultText()).not.toContain(LOCK_WORDS.firstLateTitle);
    expect(locked()).toBe(true);
  });

  it.each([
    ['refused (false)', () => Promise.resolve(false)],
    ['rejected', () => Promise.reject(new Error('cancelada'))],
    ['thrown at once', () => {
      throw new Error('cancelada');
    }],
  ])('a move that is %s: told the campaign is saved and its page is opening, the form stays locked, the page is loaded whole at the deadline', async (_name, move) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const load = vi.spyOn(pageLoad, 'to').mockImplementation(() => undefined);
    router.replace.mockImplementation(move);
    const sent = heldSaves();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    await pressSave();
    sent[0].answer(201, { id: CAMPAIGN_ID });
    await settle();
    expect(resultText()).toContain(LOCK_WORDS.openingTitle);
    expect(locked()).toBe(true);
    expect(load).not.toHaveBeenCalled();
    await pass(OPEN_DEADLINE_MS);
    expect(load).toHaveBeenCalledWith(SAVED_PAGE);
    expect(locked()).toBe(true);
  });

  it('the editor leaves the page while the move is on its way (it worked, or the admin went elsewhere): nothing more happens', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const load = vi.spyOn(pageLoad, 'to').mockImplementation(() => undefined);
    router.replace.mockReturnValue(new Promise(() => undefined));
    const sent = heldSaves();
    const view = render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    await pressSave();
    sent[0].answer(201, { id: CAMPAIGN_ID });
    await settle();
    view.unmount();
    await pass(OPEN_DEADLINE_MS + SAVE_DEADLINE_MS);
    expect(load).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the editor leaves the page while the save is on its way: no move afterwards, and its timer is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const load = vi.spyOn(pageLoad, 'to').mockImplementation(() => undefined);
    const sent = heldSaves();
    const view = render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    await pressSave();
    view.unmount();
    sent[0].answer(201, { id: CAMPAIGN_ID });
    await settle();
    expect(router.replace).not.toHaveBeenCalled();
    await pass(OPEN_DEADLINE_MS + SAVE_DEADLINE_MS);
    expect(load).not.toHaveBeenCalled();
  });

  it('a first save refused by the server still unlocks at once, with nothing lost', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldSaves();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={START} />);
    fireEvent.change(subjectField(), { target: { value: 'Asunto cambiado' } });
    await pressSave();
    sent[0].answer(500, { error: 'No se pudo guardar.' });
    await settle();
    expect(locked()).toBe(false);
    expect(resultText()).toContain('No se guardó.');
    expect(subjectField()).toHaveValue('Asunto cambiado');
    await pass(SAVE_DEADLINE_MS * 2);
    expect(resultText()).not.toContain(LOCK_WORDS.firstLateTitle);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('3 (release 9, fix 3): a picture still uploading holds «Guardar» until it ends', () => {
  const OLD = 'https://example.test/vieja.png';
  const NEW = 'https://example.test/nueva.png';
  const WITH_PICTURES: Block[] = [
    { kind: 'picture', url: OLD, description: 'Una imagen inventada', link: '' },
    { kind: 'columns', left: { text: rich(p(text('Izquierda'))) }, right: { picture: { url: OLD, description: 'Derecha inventada' } } },
  ];
  const picked = () => new File(['imagen inventada'], 'nueva.png', { type: 'image/png' });
  const saveButton = () => screen.getByTestId('correos-editor-guardar');
  const uploadsOf = (sent: Sent[]) => sent.filter((entry) => entry.url.endsWith('/imagen'));
  const savesOf = (sent: Sent[]) => sent.filter((entry) => entry.method === 'PATCH');

  async function choose(testId: string) {
    fireEvent.change(screen.getByTestId(testId), { target: { files: [picked()] } });
    await settle();
  }
  function held(): void {
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveAttribute('aria-describedby', 'correos-editor-guardar-por-que');
    expect(screen.getByTestId('correos-editor-guardar-por-que')).toHaveTextContent(LOCK_WORDS.uploadPending);
    expect(screen.getByTestId('correos-editor-guardar-por-que')).toHaveAttribute('id', 'correos-editor-guardar-por-que');
  }
  function free(): void {
    expect(saveButton()).not.toBeDisabled();
    expect(saveButton()).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByTestId('correos-editor-guardar-por-que')).toBeNull();
  }

  it('a picture block: «Guardar» off with its reason and `save` refusing while it uploads; after it, the save carries the new picture', async () => {
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf({ blocks: WITH_PICTURES })} brand={EDITOR_BRAND} />);
    free();
    await choose('correos-bloque-imagen-archivo');
    expect(uploadsOf(sent)).toHaveLength(1);
    held();

    // The guard inside `save`: the form sent another way (not the button) sends nothing.
    fireEvent.submit(screen.getByTestId('correos-editor'));
    await settle();
    expect(savesOf(sent)).toHaveLength(0);
    expect(resultText()).toContain(LOCK_WORDS.uploadPendingTitle);
    held();

    uploadsOf(sent)[0].answer(201, { url: NEW });
    await settle();
    free();
    fireEvent.click(saveButton());
    await settle();
    expect(savesOf(sent)).toHaveLength(1);
    expect((savesOf(sent)[0].body as { blocks: Block[] }).blocks[0]).toMatchObject({ kind: 'picture', url: NEW });
  });

  it('a column picture counts too; two uploads at once hold «Guardar» until both have ended', async () => {
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf({ blocks: WITH_PICTURES })} brand={EDITOR_BRAND} />);
    await choose('correos-columna-derecha-imagen-archivo');
    await choose('correos-bloque-imagen-archivo');
    expect(uploadsOf(sent)).toHaveLength(2);
    held();
    uploadsOf(sent)[1].answer(201, { url: NEW });
    await settle();
    held();
    uploadsOf(sent)[0].answer(201, { url: NEW });
    await settle();
    free();
    fireEvent.click(saveButton());
    await settle();
    const blocks = (savesOf(sent)[0].body as { blocks: Block[] }).blocks;
    expect(blocks[0]).toMatchObject({ url: NEW });
    expect(blocks[1]).toMatchObject({ kind: 'columns', right: { picture: { url: NEW } } });
  });

  it('a failed upload ends its pending state: «Guardar» on again, its refusal beside the field, the old picture kept', async () => {
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf({ blocks: WITH_PICTURES })} brand={EDITOR_BRAND} />);
    await choose('correos-bloque-imagen-archivo');
    held();
    uploadsOf(sent)[0].answer(500, { error: 'No se pudo subir la imagen inventada.' });
    await settle();
    free();
    expect(screen.getByTestId('correos-bloque-imagen-error')).toHaveTextContent('No se pudo subir la imagen inventada.');
    fireEvent.click(saveButton());
    await settle();
    expect((savesOf(sent)[0].body as { blocks: Block[] }).blocks[0]).toMatchObject({ url: OLD });
  });

  it('an upload that never ends is given up after 60 s: «Guardar» on again, the request cancelled, a late answer changes nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf({ blocks: WITH_PICTURES })} brand={EDITOR_BRAND} />);
    await choose('correos-bloque-imagen-archivo');
    held();
    await pass(UPLOAD_DEADLINE_MS - 1);
    held();
    await pass(1);
    free();
    expect(uploadsOf(sent)[0].signal?.aborted).toBe(true);
    expect(screen.getByTestId('correos-bloque-imagen-error')).toHaveTextContent(LOCK_WORDS.uploadLate);
    uploadsOf(sent)[0].answer(201, { url: NEW });
    await settle();
    fireEvent.click(saveButton());
    await settle();
    expect((savesOf(sent)[0].body as { blocks: Block[] }).blocks[0]).toMatchObject({ url: OLD });
  });

  it('a file chooser closed without a file starts nothing and holds nothing', async () => {
    const sent = heldSaves();
    render(<CampaignEditor campaign={campaignOf({ blocks: WITH_PICTURES })} brand={EDITOR_BRAND} />);
    fireEvent.change(screen.getByTestId('correos-bloque-imagen-archivo'), { target: { files: [] } });
    await settle();
    expect(uploadsOf(sent)).toHaveLength(0);
    free();
  });
});
