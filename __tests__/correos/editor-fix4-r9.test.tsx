// @vitest-environment jsdom
/**
 * Release 9, fix 4. Invented data only; every route is a fake `fetch` whose answers the test gives, late and out of
 * order.
 *
 * 1. Each picture upload belongs to one place (a block's key plus which picture of it) and only the newest upload of
 *    that place may write its answer: each field is busy for its own upload only; a replacement wins over the upload
 *    it replaced; removing the picture or its block drops a late answer; a moved block still receives its picture;
 *    the count that holds «Guardar» always reaches zero; an upload cannot start while a save is on its way.
 * 2. Leaving the page cancels the save and every upload still running, with the save request's own abort timer.
 * 3. A text change and a refused colour in one transaction: the colour is stripped and the text change still goes out.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { LOCK_WORDS } from '../../components/correos/editing-lock';
import { editorBrand } from '../../components/correos/editor-brand';
import { LIVE_PREVIEW_URL } from '../../components/correos/LiveEmail';
import { RichTextEditor } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import type { Block, RichBody, RichInline, RichNode, TextBody } from '../../lib/correos/types';

const EDITOR_BRAND = editorBrand(generaBrand('https://example.test'));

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.replace.mockReset();
});

const CAMPAIGN_ID = '77777777-7777-4777-8777-777777777777';

const OLD = 'https://example.test/vieja.png';
const PIC_A = 'https://example.test/a.png';
const PIC_B = 'https://example.test/b.png';
const PIC_C = 'https://example.test/c.png';
const PIC_D = 'https://example.test/d.png';

/** A picture block, a two-column block with a picture on the right, a header picture. */
const WITH_PICTURES: Block[] = [
  { kind: 'picture', url: OLD, description: 'Una imagen inventada', link: '' },
  { kind: 'columns', left: { text: rich(p(text('Izquierda'))) }, right: { picture: { url: OLD, description: 'Derecha inventada' } } },
  { kind: 'header-picture', url: OLD, description: 'Cabecera inventada' },
];
const B_BLOCKS: Block[] = [{ kind: 'picture', url: OLD, description: 'Imagen inventada de la versión B', link: '' }];

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: CAMPAIGN_ID,
    subject: 'Asunto inventado',
    previewLine: '',
    blocks: WITH_PICTURES,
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

/** The live preview answers at once; every other request waits until the test answers it (or for ever). */
function heldRequests() {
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

/** Lets the promises in flight run. */
const settle = async () => {
  await act(async () => {
    for (let round = 0; round < 10; round += 1) await Promise.resolve();
  });
};

const uploadsOf = (sent: Sent[]) => sent.filter((entry) => entry.url.endsWith('/imagen'));
const savesOf = (sent: Sent[]) => sent.filter((entry) => entry.method === 'PATCH');
const saveButton = () => screen.getByTestId('correos-editor-guardar');
const picked = (name: string) => new File(['imagen inventada'], name, { type: 'image/png' });

/** The file fields: the picture block, the right column's picture, the header picture, version B's picture block. */
const PICTURE = 'correos-bloque-imagen-archivo';
const COLUMN = 'correos-columna-derecha-imagen-archivo';
const HEADER = 'correos-bloque-cabecera-archivo';
const PICTURE_B = 'correos-b-bloque-imagen-archivo';

async function choose(testId: string, name = 'nueva.png') {
  fireEvent.change(screen.getByTestId(testId), { target: { files: [picked(name)] } });
  await settle();
}

/** A field's own state: its file input off and its button's spinner on ('busy'), both the other way ('idle'). */
function stateOf(testId: string): 'busy' | 'idle' | 'mixed' {
  const input = screen.getByTestId(testId) as HTMLInputElement;
  const button = input.parentElement?.querySelector('button');
  const spinning = button?.getAttribute('aria-busy') === 'true';
  if (input.disabled && spinning) return 'busy';
  if (!input.disabled && !spinning) return 'idle';
  return 'mixed';
}

function held(): void {
  expect(saveButton()).toBeDisabled();
  expect(screen.getByTestId('correos-editor-guardar-por-que')).toHaveTextContent(LOCK_WORDS.uploadPending);
}
function free(): void {
  expect(saveButton()).not.toBeDisabled();
  expect(screen.queryByTestId('correos-editor-guardar-por-que')).toBeNull();
}

/** Saves (with «Guardar» on) and gives the blocks the request carried. */
async function savedBlocks(sent: Sent[], version: 'A' | 'B' = 'A'): Promise<Block[]> {
  free();
  const before = savesOf(sent).length;
  fireEvent.click(saveButton());
  await settle();
  expect(savesOf(sent)).toHaveLength(before + 1);
  const body = savesOf(sent)[before].body as { blocks: Block[]; blocksB?: Block[] };
  const blocks = version === 'A' ? body.blocks : body.blocksB;
  if (!blocks) throw new Error('no blocks of that version in the request');
  return blocks;
}

/** No refusal shown anywhere in the form (beside a picture, in a block's notice, or as the result). */
function noMessages(): void {
  expect(screen.queryAllByTestId(/-error$/)).toHaveLength(0);
  expect(screen.queryAllByTestId(/correos-(b-)?bloque-errores/)).toHaveLength(0);
  expect(screen.queryByTestId('correos-editor-resultado')).toBeNull();
}

describe('1 (release 9, fix 4): each upload belongs to one place and only the newest one for that place writes', () => {
  it('four fields uploading at once (picture, column, header, version B), answered out of order: each is busy for its own upload only', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf({ abtestOn: true, subjectB: 'Asunto B inventado', blocksB: B_BLOCKS })} brand={EDITOR_BRAND} />);
    await choose(PICTURE);
    expect(stateOf(PICTURE)).toBe('busy');
    await choose(COLUMN);
    // The first field stays busy: the second upload is not its own.
    expect(stateOf(PICTURE)).toBe('busy');
    expect(stateOf(COLUMN)).toBe('busy');
    await choose(HEADER);
    await choose(PICTURE_B);
    expect([PICTURE, COLUMN, HEADER, PICTURE_B].map(stateOf)).toEqual(['busy', 'busy', 'busy', 'busy']);
    const [picture, column, header, pictureB] = uploadsOf(sent);
    held();

    column.answer(201, { url: PIC_B });
    await settle();
    expect([PICTURE, COLUMN, HEADER, PICTURE_B].map(stateOf)).toEqual(['busy', 'idle', 'busy', 'busy']);
    held();
    pictureB.answer(201, { url: PIC_D });
    await settle();
    expect([PICTURE, COLUMN, HEADER, PICTURE_B].map(stateOf)).toEqual(['busy', 'idle', 'busy', 'idle']);
    held();
    header.answer(201, { url: PIC_C });
    await settle();
    expect([PICTURE, COLUMN, HEADER, PICTURE_B].map(stateOf)).toEqual(['busy', 'idle', 'idle', 'idle']);
    held();
    picture.answer(201, { url: PIC_A });
    await settle();
    expect([PICTURE, COLUMN, HEADER, PICTURE_B].map(stateOf)).toEqual(['idle', 'idle', 'idle', 'idle']);
    noMessages();

    free();
    fireEvent.click(saveButton());
    await settle();
    const body = savesOf(sent)[0].body as { blocks: Block[]; blocksB: Block[] };
    expect(body.blocks[0]).toMatchObject({ kind: 'picture', url: PIC_A });
    expect(body.blocks[1]).toMatchObject({ kind: 'columns', right: { picture: { url: PIC_B } } });
    expect(body.blocks[2]).toMatchObject({ kind: 'header-picture', url: PIC_C });
    expect(body.blocksB[0]).toMatchObject({ kind: 'picture', url: PIC_D });
  });

  it.each([
    ['the replacement answers first, the replaced one late', true],
    ['the replaced one answers first, the replacement after', false],
  ])('a replacement started while the field still uploads: only the newest writes (%s)', async (_name, newestFirst) => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(PICTURE, 'a.png');
    // A file chooser opened before the field went busy can still deliver a second file.
    await choose(PICTURE, 'c.png');
    const [first, replacement] = uploadsOf(sent);
    expect(uploadsOf(sent)).toHaveLength(2);
    // The replaced request is cancelled; it no longer holds «Guardar», the replacement does.
    expect(first.signal?.aborted).toBe(true);
    expect(replacement.signal?.aborted).toBe(false);
    expect(stateOf(PICTURE)).toBe('busy');
    held();

    if (newestFirst) {
      replacement.answer(201, { url: PIC_C });
      await settle();
      expect(stateOf(PICTURE)).toBe('idle');
      free();
      first.answer(201, { url: PIC_A });
      await settle();
    } else {
      first.answer(201, { url: PIC_A });
      await settle();
      // The replaced answer is dropped: the field stays busy for the replacement.
      expect(stateOf(PICTURE)).toBe('busy');
      held();
      replacement.answer(201, { url: PIC_C });
      await settle();
    }
    expect(stateOf(PICTURE)).toBe('idle');
    noMessages();
    expect((await savedBlocks(sent))[0]).toMatchObject({ kind: 'picture', url: PIC_C });
  });

  it('a replaced upload that fails late leaves no message beside the field', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(HEADER, 'a.png');
    await choose(HEADER, 'c.png');
    const [first, replacement] = uploadsOf(sent);
    replacement.answer(201, { url: PIC_C });
    await settle();
    first.answer(500, { error: 'Falla inventada de la subida reemplazada.' });
    await settle();
    noMessages();
    expect(stateOf(HEADER)).toBe('idle');
    expect((await savedBlocks(sent))[2]).toMatchObject({ kind: 'header-picture', url: PIC_C });
  });

  it('«Imagen» of a column side unticked while its upload is under way: the late answer does not bring the picture back', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(COLUMN);
    held();
    fireEvent.click(screen.getByTestId('correos-columna-derecha-con-imagen'));
    await settle();
    // The picture is gone, and so is its upload: «Guardar» is on again at once and the request is cancelled.
    expect(screen.queryByTestId(COLUMN)).toBeNull();
    expect(uploadsOf(sent)[0].signal?.aborted).toBe(true);
    free();
    uploadsOf(sent)[0].answer(201, { url: PIC_A });
    await settle();
    expect(screen.queryByTestId(COLUMN)).toBeNull();
    noMessages();
    const blocks = await savedBlocks(sent);
    expect(blocks[1]).toMatchObject({ kind: 'columns' });
    expect((blocks[1] as Extract<Block, { kind: 'columns' }>).right?.picture).toBeUndefined();
    expect(JSON.stringify(blocks)).not.toContain(PIC_A);
  });

  it.each([
    ['works', 201, { url: PIC_A }],
    ['fails', 500, { error: 'Falla inventada de la subida.' }],
  ])('a column picture removed and ticked again while the old upload is under way: the old answer (it %s) does not write into the new picture', async (_name, status, answer) => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(COLUMN);
    fireEvent.click(screen.getByTestId('correos-columna-derecha-con-imagen'));
    await settle();
    fireEvent.click(screen.getByTestId('correos-columna-derecha-con-imagen'));
    await settle();
    // A new, empty picture in the same place, not busy.
    expect(stateOf(COLUMN)).toBe('idle');
    free();
    uploadsOf(sent)[0].answer(status, answer);
    await settle();
    expect(stateOf(COLUMN)).toBe('idle');
    noMessages();
    const blocks = await savedBlocks(sent);
    expect(JSON.stringify(blocks)).not.toContain(PIC_A);
    expect(JSON.stringify(blocks)).not.toContain('Derecha inventada');
  });

  it.each([
    ['the picture block, whose upload then fails', PICTURE, 0, 500, { error: 'Falla inventada de la subida.' }],
    ['the header picture, whose upload then works', HEADER, 2, 201, { url: PIC_A }],
  ])('a block deleted while its picture uploads (%s): «Guardar» on again, the late answer writes nothing and says nothing', async (_name, field, index, status, answer) => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(field);
    held();
    fireEvent.click(screen.getAllByTestId('correos-bloque-quitar')[index]);
    await settle();
    expect(screen.queryByTestId(field)).toBeNull();
    expect(uploadsOf(sent)[0].signal?.aborted).toBe(true);
    free();
    uploadsOf(sent)[0].answer(status, answer);
    await settle();
    noMessages();
    const blocks = await savedBlocks(sent);
    expect(blocks).toHaveLength(2);
    expect(JSON.stringify(blocks)).not.toContain(PIC_A);
  });

  it('a block moved while its picture uploads still receives it (the place follows the block, not its position)', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(PICTURE);
    // Down twice: the picture block goes from first to last.
    fireEvent.click(screen.getAllByTestId('correos-bloque-bajar')[0]);
    await settle();
    fireEvent.click(screen.getAllByTestId('correos-bloque-bajar')[1]);
    await settle();
    expect(screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['columns', 'header-picture', 'picture']);
    expect(stateOf(PICTURE)).toBe('busy');
    held();
    uploadsOf(sent)[0].answer(201, { url: PIC_A });
    await settle();
    expect(stateOf(PICTURE)).toBe('idle');
    noMessages();
    const blocks = await savedBlocks(sent);
    expect(blocks[2]).toMatchObject({ kind: 'picture', url: PIC_A });
    expect(blocks[1]).toMatchObject({ kind: 'header-picture', url: OLD });
  });

  it('a moved block’s failed upload shows its refusal beside its own field, not on the block now in its old place', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(PICTURE);
    fireEvent.click(screen.getAllByTestId('correos-bloque-bajar')[0]);
    await settle();
    uploadsOf(sent)[0].answer(500, { error: 'Falla inventada de la subida.' });
    await settle();
    expect(screen.getByTestId('correos-bloque-imagen-error')).toHaveTextContent('Falla inventada de la subida.');
    expect(screen.queryAllByTestId('correos-bloque-errores')).toHaveLength(0);
    free();
  });

  it('`uploadTo` refuses to start while a save is on its way (a file chooser opened before «Guardar»), and works again after it', async () => {
    const sent = heldRequests();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(saveButton());
    await settle();
    expect(savesOf(sent)).toHaveLength(1);
    await choose(PICTURE);
    expect(uploadsOf(sent)).toHaveLength(0);
    expect(stateOf(PICTURE)).toBe('idle');
    expect(screen.getByTestId('correos-bloque-imagen-error')).toHaveTextContent(LOCK_WORDS.uploadWhileSaving);

    savesOf(sent)[0].answer(200, { ok: true });
    await settle();
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('Cambios guardados.');
    await choose(PICTURE);
    expect(uploadsOf(sent)).toHaveLength(1);
    expect(stateOf(PICTURE)).toBe('busy');
    uploadsOf(sent)[0].answer(201, { url: PIC_A });
    await settle();
    expect(screen.queryByTestId('correos-bloque-imagen-error')).toBeNull();
    expect((await savedBlocks(sent))[0]).toMatchObject({ kind: 'picture', url: PIC_A });
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('2 (release 9, fix 4): leaving the page ends what is under way', () => {
  /** Lets the text editors' own clean-up (a moment after they leave) run; any timer still there is someone else's. */
  const timersLeft = async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    return vi.getTimerCount();
  };

  it('uploads still running are cancelled when the editor leaves, and their late answers change nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const errors = vi.spyOn(console, 'error');
    const sent = heldRequests();
    const view = render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    await choose(PICTURE);
    await choose(COLUMN);
    expect(uploadsOf(sent)).toHaveLength(2);
    view.unmount();
    expect(uploadsOf(sent).map((entry) => entry.signal?.aborted)).toEqual([true, true]);
    expect(await timersLeft()).toBe(0);
    uploadsOf(sent)[0].answer(201, { url: PIC_A });
    uploadsOf(sent)[1].answer(500, { error: 'Falla inventada de la subida.' });
    await settle();
    expect(errors).not.toHaveBeenCalled();
  });

  it('a save still running is cancelled when the editor leaves, and its own abort timer is gone with it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const errors = vi.spyOn(console, 'error');
    const sent = heldRequests();
    const view = render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(saveButton());
    await settle();
    expect(savesOf(sent)).toHaveLength(1);
    view.unmount();
    expect(savesOf(sent)[0].signal?.aborted).toBe(true);
    // Neither the editor's 30-second wait nor the request's own 31-second abort timer is left.
    expect(await timersLeft()).toBe(0);
    savesOf(sent)[0].answer(200, { ok: true });
    await settle();
    expect(errors).not.toHaveBeenCalled();
  });

  it('a save that ends normally leaves nothing to cancel: its signal is untouched and no timer is left', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const sent = heldRequests();
    const view = render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(saveButton());
    await settle();
    savesOf(sent)[0].answer(200, { ok: true });
    await settle();
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('Cambios guardados.');
    view.unmount();
    expect(savesOf(sent)[0].signal?.aborted).toBe(false);
    expect(await timersLeft()).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('3 (release 9, fix 4): a text change and a refused colour in one transaction', () => {
  it.each([
    ['white (refused on a white block): the colour is stripped and the new text still goes out, once', 'blanco', rich(p(text('Hola mundo!')))],
    ['blue (allowed; the control that the colour does reach the editor)', 'azul', rich(p(text('Hola mundo'), text('!', { color: 'azul' })))],
  ])('a letter typed with a colour in one step, %s', (_name, colour, expected) => {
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
    const editor = (surface as unknown as { editor?: { commands: { setTextSelection: (at: number) => boolean; insertContent: (content: unknown) => boolean } } }).editor;
    if (!editor) throw new Error('not a rich text editor');
    act(() => {
      editor.commands.setTextSelection(11);
      editor.commands.insertContent({ type: 'text', text: '!', marks: [{ type: 'paletteColor', attrs: { key: colour } }] });
    });
    expect(surface.querySelector('[data-correos-color]') === null).toBe(colour === 'blanco');
    expect(changes).toEqual([expected]);
  });
});
