// @vitest-environment jsdom
/**
 * Release 8, part 8e: the starting-design picker (scenarios D1, D2, D4). A new email first shows the four designs
 * and no editor; choosing «Invitación» opens the editor with that design's blocks; «En blanco» opens it as before
 * (one empty text block); the edit page of an existing email shows no picker. Every route is a fake `fetch`;
 * invented data only.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));
vi.mock('../../lib/correos-host/page-guard', () => ({ correosAdminPage: vi.fn() }));

import CorreosCampanaNueva from '../../pages/admin/correos/campanas/nueva';
import CorreosCampanaContenido from '../../pages/admin/correos/campanas/[id]/index';
import { DESIGN_TEST_IDS } from '../../components/correos/StartingDesignPicker';
import { editorBrand } from '../../components/correos/editor-brand';
import { generaBrand, generaDesignPictureUrls } from '../../lib/correos-host/brand';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';

const BASE = 'https://sitio.example.test';
const ID = '77777777-7777-4777-8777-777777777777';
const DESIGNS = { baseUrl: BASE, pictures: generaDesignPictureUrls(BASE) };
const BRAND = editorBrand(generaBrand(BASE));

// ProseMirror asks the layout for rectangles that jsdom does not draw.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
});

/** Every route answers through this fake; the live preview gets a small email, the campaign its detail. */
function fakeRoutes(campaign?: CampaignDetail) {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(String(url));
      if (campaign && String(url) === `/api/admin/correos/campanas/${ID}`) return new Response(JSON.stringify({ campaign }), { status: 200 });
      return new Response(JSON.stringify({ error: 'No encontrada' }), { status: 404 });
    })
  );
  return urls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  router.query = {};
});

describe('a new email', () => {
  it('first shows the four designs as buttons and no editor', () => {
    fakeRoutes();
    render(<CorreosCampanaNueva brand={BRAND} designs={DESIGNS} />);
    const picker = screen.getByTestId('correos-disenos');
    const choices = Object.values(DESIGN_TEST_IDS).map((id) => within(picker).getByTestId(id));
    expect(choices).toHaveLength(4);
    expect(choices.map((choice) => choice.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON']);
    expect(choices.map((choice) => within(choice).getByText(/^(Boletín|Invitación|Comunicado|En blanco)$/).textContent)).toEqual([
      'Boletín',
      'Invitación',
      'Comunicado',
      'En blanco',
    ]);
    // Reached by keyboard: each is a real button in the tab order.
    for (const choice of choices) expect(choice).not.toHaveAttribute('tabindex', '-1');
    expect(screen.queryByTestId('correos-editor-asunto')).toBeNull();
    expect(screen.queryByTestId('correos-bloque')).toBeNull();
  });

  it('choosing «Invitación» opens the editor with its blocks, no subject, and the picker is gone', async () => {
    fakeRoutes();
    render(<CorreosCampanaNueva brand={BRAND} designs={DESIGNS} />);
    fireEvent.click(screen.getByTestId(DESIGN_TEST_IDS.invitacion));
    expect(screen.queryByTestId('correos-disenos')).toBeNull();
    expect(screen.getByTestId('correos-editor-asunto')).toHaveValue('');
    const blocks = screen.getAllByTestId('correos-bloque');
    expect(blocks.map((block) => block.getAttribute('data-kind'))).toEqual(['text', 'highlight', 'button']);
    await waitFor(() => expect(within(blocks[0]).getByTestId('correos-bloque-texto')).toHaveTextContent('Nombre del evento'));
    await waitFor(() => expect(within(blocks[1]).getByTestId('correos-bloque-recuadro-texto')).toHaveTextContent('Fecha: día, mes y hora'));
    expect(within(blocks[2]).getByTestId('correos-bloque-boton-texto')).toHaveValue('Más información');
    expect(within(blocks[2]).getByTestId('correos-bloque-boton-enlace')).toHaveValue(`${BASE}/`);
  });

  it('choosing «Boletín» opens the editor with the header picture, three news items in two columns and a button', () => {
    fakeRoutes();
    render(<CorreosCampanaNueva brand={BRAND} designs={DESIGNS} />);
    fireEvent.click(screen.getByTestId(DESIGN_TEST_IDS.boletin));
    expect(screen.getAllByTestId('correos-bloque').map((block) => block.getAttribute('data-kind'))).toEqual([
      'header-picture',
      'text',
      'columns',
      'divider',
      'columns',
      'divider',
      'columns',
      'button',
    ]);
  });

  it('choosing «En blanco» opens the editor as before: one empty text block', () => {
    fakeRoutes();
    render(<CorreosCampanaNueva brand={BRAND} designs={DESIGNS} />);
    fireEvent.click(screen.getByTestId(DESIGN_TEST_IDS['en-blanco']));
    const blocks = screen.getAllByTestId('correos-bloque');
    expect(blocks.map((block) => block.getAttribute('data-kind'))).toEqual(['text']);
    expect(screen.getByTestId('correos-editor-asunto')).toHaveValue('');
  });

  it('without the site address, offers only the designs without pictures and says why', () => {
    fakeRoutes();
    render(<CorreosCampanaNueva brand={null} designs={null} />);
    expect(screen.queryByTestId(DESIGN_TEST_IDS.boletin)).toBeNull();
    expect(screen.getByTestId(DESIGN_TEST_IDS.invitacion)).toBeInTheDocument();
    expect(screen.getByTestId(DESIGN_TEST_IDS.comunicado)).toBeInTheDocument();
    expect(screen.getByTestId(DESIGN_TEST_IDS['en-blanco'])).toBeInTheDocument();
    expect(screen.getByText('Los diseños con imágenes no están disponibles ahora.')).toBeInTheDocument();
  });
});

describe('an email that exists', () => {
  it('opens its own content in the editor and never shows the picker (D4)', async () => {
    const campaign: CampaignDetail = {
      id: ID,
      subject: 'Asunto inventado',
      previewLine: '',
      blocks: [{ kind: 'divider' }, { kind: 'button', label: 'Botón inventado', link: 'https://example.test/' }],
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
    };
    fakeRoutes(campaign);
    router.query = { id: ID };
    render(<CorreosCampanaContenido brand={BRAND} />);
    await waitFor(() => expect(screen.getByTestId('correos-editor-asunto')).toHaveValue('Asunto inventado'));
    expect(screen.getAllByTestId('correos-bloque').map((block) => block.getAttribute('data-kind'))).toEqual(['divider', 'button']);
    expect(screen.queryByTestId('correos-disenos')).toBeNull();
    for (const id of Object.values(DESIGN_TEST_IDS)) expect(screen.queryByTestId(id)).toBeNull();
  });
});
