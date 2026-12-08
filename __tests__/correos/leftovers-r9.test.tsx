// @vitest-environment jsdom
/**
 * Release 9, part 9c: the leftovers of release 8 in the editor (scenarios L1, L3, L4), and the divider's line of
 * GENERA's brand and the kit's sample brand (L6). Every route is a fake
 * `fetch`; invented data only.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { editorBrand } from '../../components/correos/editor-brand';
import { LIVE_PREVIEW_URL, LIVE_SUBJECT_STAND_IN, LIVE_WORDS, type LivePayload } from '../../components/correos/LiveEmail';
import { RICH_EDITOR_WORDS, RichToolbar } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import { sampleBrand } from '../../kit/correos/host-sample/brand';
import { contrastRatio, dividerColor, MIN_RULE_CONTRAST } from '../../lib/correos/contrast';
import type { EmailContent, RichBody, RichInline, RichNode } from '../../lib/correos/types';

const ID = '99999999-9999-4999-8999-999999999999';
const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string): RichInline => ({ type: 'text', text: value }) as RichInline;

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
});

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: ID,
    subject: 'Asunto inventado',
    previewLine: '',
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
    created_at: '2026-12-08T12:00:00Z',
    updated_at: '2026-12-08T12:00:00Z',
    ...overrides,
  };
}

type Call = { url: string; body: unknown };
function quietFetch(answer: (call: Call) => { status: number; body: unknown } = () => ({ status: 404, body: {} })) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const call = { url: String(url), body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body };
      calls.push(call);
      const { status, body } = answer(call);
      return new Response(JSON.stringify(body), { status });
    })
  );
  return calls;
}

const NEEDS_SAVE = 'Guarda la campaña una vez para agregar imágenes.';

describe('L1: a picture in a side of a two-column block before the first save (way b)', () => {
  it('before the first save a side’s «Imagen» box is off with the add-picture buttons’ reason; text and button stay on', () => {
    quietFetch();
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} />);
    fireEvent.click(screen.getByTestId('correos-agregar-columnas'));
    for (const side of ['izquierda', 'derecha']) {
      const box = screen.getByTestId(`correos-columna-${side}-con-imagen`);
      expect(box).toBeDisabled();
      expect(box).not.toBeChecked();
      expect(box).toHaveAccessibleDescription(NEEDS_SAVE);
      expect(screen.getByTestId(`correos-columna-${side}-imagen-por-que`)).toHaveTextContent(NEEDS_SAVE);
      expect(screen.getByTestId(`correos-columna-${side}-con-texto`)).toBeEnabled();
      expect(screen.getByTestId(`correos-columna-${side}-con-boton`)).toBeEnabled();
      fireEvent.click(box);
      expect(box).not.toBeChecked();
      expect(screen.queryByTestId(`correos-columna-${side}-imagen-archivo`)).toBeNull();
    }
    // The same reason as the add-picture buttons.
    expect(screen.getByTestId('correos-agregar-imagen')).toHaveAccessibleDescription(NEEDS_SAVE);
  });

  it('a saved campaign: the box is on, with no reason beside it', () => {
    quietFetch();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    fireEvent.click(screen.getByTestId('correos-agregar-columnas'));
    const box = screen.getByTestId('correos-columna-izquierda-con-imagen');
    expect(box).toBeEnabled();
    expect(screen.queryByTestId('correos-columna-izquierda-imagen-por-que')).toBeNull();
    fireEvent.click(box);
    expect(box).toBeChecked();
    expect(screen.getByTestId('correos-columna-izquierda-imagen-archivo')).toBeEnabled();
  });

  it('a starting design’s column picture stays before the first save and can be taken off (not put back until saved)', () => {
    quietFetch();
    const start: EmailContent = {
      subject: '',
      previewLine: '',
      blocks: [{ kind: 'columns', left: { picture: { url: 'https://example.test/muestra.png', description: 'Muestra' } }, right: { text: rich(p(text('Noticia'))) } }],
    };
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={start} />);
    const left = screen.getByTestId('correos-columna-izquierda');
    const box = within(left).getByTestId('correos-columna-izquierda-con-imagen');
    expect(box).toBeChecked();
    expect(box).toBeEnabled();
    expect(within(left).getByTestId('correos-columna-izquierda-imagen-descripcion')).toHaveValue('Muestra');
    fireEvent.click(box);
    expect(box).not.toBeChecked();
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription(NEEDS_SAVE);
  });

  it('«Guardar» of a new email with a design picture that lost its description names the field', async () => {
    const calls = quietFetch((call) =>
      call.url === '/api/admin/correos/campanas'
        ? { status: 422, body: { error: 'El bloque 1: columna izquierda necesita una descripción de la imagen.', errors: ['El bloque 1: columna izquierda necesita una descripción de la imagen.'] } }
        : { status: 404, body: {} }
    );
    const start: EmailContent = {
      subject: 'Asunto inventado',
      previewLine: '',
      blocks: [{ kind: 'columns', left: { picture: { url: 'https://example.test/muestra.png', description: 'Muestra' } }, right: { text: rich(p(text('Noticia'))) } }],
    };
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={start} />);
    fireEvent.change(screen.getByTestId('correos-columna-izquierda-imagen-descripcion'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    const sent = calls.find((call) => call.url === '/api/admin/correos/campanas')!.body as { blocks: unknown[] };
    expect(sent.blocks[0]).toMatchObject({ kind: 'columns', left: { picture: { url: 'https://example.test/muestra.png', description: '' } } });
    await waitFor(() => expect(screen.getAllByText(/necesita una descripción de la imagen/).length).toBeGreaterThan(0));
  });
});

describe('L3: the centre button reads as "centre" and its tooltip names no block number', () => {
  it('in a block’s toolbar: a drawn centring icon, «Centrar el texto» as the tooltip, the block’s number kept in the name only', () => {
    quietFetch();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    const centre = screen.getByTestId('correos-texto-centro');
    expect(centre).toHaveAttribute('title', RICH_EDITOR_WORDS.centerTip);
    expect(RICH_EDITOR_WORDS.centerTip).toBe('Centrar el texto');
    expect(centre.getAttribute('title')).not.toMatch(/bloque|\d/);
    expect(centre.getAttribute('aria-label')).toMatch(/^Centrar .*bloque 1/);
    expect(centre.textContent).not.toContain('↔');
    expect(centre.querySelector('svg')).not.toBeNull();
    const left = screen.getByTestId('correos-texto-izquierda');
    expect(left.getAttribute('title')).not.toMatch(/bloque|\d/);
    expect(left.querySelector('svg')).not.toBeNull();
  });

  it('in the shared toolbar of the editable picture: the same tooltip and icon', () => {
    render(<RichToolbar editor={null} brand={EDITOR_BRAND} allowed={[]} t={(name) => name.replace(/^correos-texto/, 'correos-editor-en-correo-texto')} nameSuffix=" en el correo" />);
    const centre = screen.getByTestId('correos-editor-en-correo-texto-centro');
    expect(centre).toHaveAttribute('title', 'Centrar el texto');
    expect(centre).toHaveAccessibleName('Centrar en el correo');
    expect(centre.querySelector('svg')).not.toBeNull();
  });
});

describe('L4: a chosen design shows at once, the missing subject said quietly; the focus goes to the subject', () => {
  const drawn = (call: Call) =>
    call.url === LIVE_PREVIEW_URL ? { status: 200, body: { subject: (call.body as LivePayload).subject, html: '<p>diseño</p>', text: '', bytes: 100, tooLarge: false } } : { status: 404, body: {} };

  it('with no subject the real email is drawn (the request carries the stand-in subject) and the missing subject is said beside it', async () => {
    const calls = quietFetch(drawn);
    const start: EmailContent = { subject: '', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Diseño inventado'))) }] };
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={start} focusFirst />);
    await waitFor(() => expect(screen.getByTestId('correos-editor-correo')).toHaveAttribute('srcdoc', '<p>diseño</p>'), { timeout: 3000 });
    const sent = calls.filter((call) => call.url === LIVE_PREVIEW_URL);
    expect((sent[0].body as LivePayload).subject).toBe(LIVE_SUBJECT_STAND_IN);
    expect(screen.getByTestId('correos-editor-vista-viva-sin-asunto')).toHaveTextContent(LIVE_WORDS.noSubject);
    expect(screen.getByTestId('correos-editor-vista-viva-asunto')).toHaveTextContent(`${LIVE_WORDS.subject} ${LIVE_WORDS.subjectNotYet}`);
    expect(screen.getByTestId('correos-editor-vista-viva-asunto')).not.toHaveTextContent(LIVE_SUBJECT_STAND_IN);
    // The subject typed: the request carries it, the quiet line goes.
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Asunto inventado' } });
    await waitFor(() => expect(screen.getByTestId('correos-editor-vista-viva-asunto')).toHaveTextContent('Asunto inventado'), { timeout: 3000 });
    expect(screen.queryByTestId('correos-editor-vista-viva-sin-asunto')).toBeNull();
  });

  it('saving without a subject still goes to the server as typed (empty), never with the stand-in', async () => {
    const calls = quietFetch((call) =>
      call.url === '/api/admin/correos/campanas' ? { status: 422, body: { error: 'El correo necesita un asunto.', errors: ['El correo necesita un asunto.'] } } : drawn(call)
    );
    render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={{ subject: '', previewLine: '', blocks: [{ kind: 'text', body: rich(p(text('Hola'))) }] }} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    expect((calls.find((call) => call.url === '/api/admin/correos/campanas')!.body as { subject: string }).subject).toBe('');
  });

  it('`focusFirst`: the subject has the keyboard focus when the editor opens; without it the focus is not moved', () => {
    quietFetch();
    const { unmount } = render(<CampaignEditor campaign={null} brand={EDITOR_BRAND} start={null} focusFirst />);
    expect(screen.getByTestId('correos-editor-asunto')).toHaveFocus();
    unmount();
    render(<CampaignEditor campaign={campaignOf()} brand={EDITOR_BRAND} />);
    expect(screen.getByTestId('correos-editor-asunto')).not.toHaveFocus();
  });
});

describe('L6: the divider’s line of GENERA’s brand and of the kit’s sample brand', () => {
  it('stands out at 3 to 1 or better on the sheet, in one of the brand’s own colours; the brand files are unchanged', () => {
    for (const brand of [BRAND, sampleBrand('https://example.test')]) {
      const line = dividerColor(brand);
      expect(contrastRatio(line, brand.sheetBackgroundColor)).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
      expect([brand.ruleColor, brand.mutedTextColor, brand.textColor]).toContain(line);
      // Still seen when a mail program darkens the sheet.
      expect(contrastRatio(line, '#121212')).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
    }
    expect(BRAND.ruleColor).toBe('#e8e5e2');
  });
});
