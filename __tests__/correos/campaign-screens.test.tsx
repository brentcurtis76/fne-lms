// @vitest-environment jsdom
/**
 * The campaign screens of release 3 (W1, W4, S12, R6, K4 on the screen side). Invented campaigns and lists only;
 * every route is a fake `fetch` that records what the page asked.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));
vi.mock('../../lib/correos-host/page-guard', () => ({ correosAdminPage: vi.fn() }));

import {
  campaignTabs,
  chileTimeToInstant,
  moveBlock,
  percent,
  progressRows,
  readLimitInput,
  reportRows,
  sendBlockedReason,
  shouldRefresh,
  skipRows,
  sortRefusals,
  stateWord,
  toEditorBlocks,
  toStoredBlocks,
  UNSCHEDULED_NOTICE,
  type CampaignReport,
  type ReportCounts,
} from '../../components/correos/campaign-screens';
import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import type { Block } from '../../lib/correos/types';
import CorreosCampanaEnvio from '../../pages/admin/correos/campanas/[id]/envio';
import CorreosCampanaProgreso from '../../pages/admin/correos/campanas/[id]/progreso';
import CorreosCampanaInforme from '../../pages/admin/correos/campanas/[id]/informe';
import CorreosCampanas from '../../pages/admin/correos/campanas/index';
import CorreosCampanaVistaPrevia from '../../pages/admin/correos/campanas/[id]/vista-previa';
import CorreosVistaPrevia from '../../pages/admin/correos/vista-previa';
import {
  addressPart,
  describeTestAnswer,
  readRemembered,
  rememberedKey,
  screenCheck,
  TEST_ADDRESS_WORDS,
  writeRemembered,
} from '../../components/correos/TestAddress';
import { CAMPAIGN_MESSAGES } from '../../lib/correos/campaigns';
import { stringToRich } from '../../lib/correos/rich';

const ID = '33333333-3333-4333-8333-333333333333';
// Release 10: two invented admins (ids and addresses).
const ADMIN_A = '66666666-6666-4666-8666-666666666661';
const ADMIN_B = '66666666-6666-4666-8666-666666666662';
const VIEWER_A = { id: ADMIN_A, email: 'admin@example.test' };
const VIEWER_B = { id: ADMIN_B, email: 'otra.admin@example.test' };
const LIST_A = '44444444-4444-4444-8444-444444444441';
const LIST_B = '44444444-4444-4444-8444-444444444442';

const BLOCKS: Block[] = [
  { kind: 'text', title: 'Hola', body: 'Un **texto** con [enlace](https://example.test/a)\n\n- uno\n- dos' },
  { kind: 'picture', url: 'https://example.test/imagen.png', description: 'Un dibujo inventado' },
  { kind: 'button', label: 'Ver más', link: 'https://example.test/mas' },
];

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: ID,
    subject: 'Campaña inventada',
    previewLine: 'Una línea',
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
    created_at: '2026-11-25T12:00:00Z',
    updated_at: '2026-11-25T12:00:00Z',
    ...overrides,
  };
}

const COUNTS: ReportCounts = {
  people: 37,
  sent: 20,
  delivered: 19,
  opened: 7,
  clicked: 3,
  bounced: 1,
  bounced_permanent: 1,
  complained: 0,
  unsubscribed: 2,
  skipped: 4,
  skipped_by_reason: { erased: 0, blocked: 1, left_all: 2, left_lists: 1, policy: 0 },
  failed: 1,
  unknown: 2,
  cancelled: 0,
  waiting: 9,
  in_flight: 1,
  went_today_campaign: 20,
};

function reportOf(overrides: Partial<CampaignReport> = {}, counts: Partial<ReportCounts> = {}): CampaignReport {
  return {
    campaign_id: ID,
    state: 'sending',
    target_list_ids: [LIST_A],
    scheduled_at: null,
    send_started_at: '2026-11-25T13:00:00Z',
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    completed_at: null,
    counts: { ...COUNTS, ...counts },
    went_today: 120,
    daily_limit: 500,
    ...overrides,
  };
}

type Answer = { status: number; body: unknown } | undefined;
type Handler = (url: string, init: RequestInit | undefined) => Answer | Promise<Answer>;

function fakeFetch(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url: String(url), method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
    const answer = (await handler(String(url), init)) ?? { status: 404, body: { error: 'No encontrada' } };
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  router.query = { id: ID };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------------------------------------

describe('W1: the blocks round trip and move up and down', () => {
  it('stored blocks come back the same through the editor form', () => {
    expect(toStoredBlocks(toEditorBlocks(BLOCKS))).toEqual(BLOCKS);
  });

  it('an empty optional field is not stored', () => {
    const stored = toStoredBlocks(toEditorBlocks([{ kind: 'text', title: '', body: 'x' }, { kind: 'picture', url: 'https://example.test/i.png', description: 'd', link: '' }]));
    expect(stored).toEqual([{ kind: 'text', body: 'x' }, { kind: 'picture', url: 'https://example.test/i.png', description: 'd' }]);
  });

  it('up and down swap neighbours; at an end nothing changes', () => {
    expect(moveBlock(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveBlock(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveBlock(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveBlock(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('the editor saves the whole draft with the moved order, and reopening shows it the same', async () => {
    const calls = fakeFetch((url, init) => (url === `/api/admin/correos/campanas/${ID}` && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));
    render(<CampaignEditor campaign={campaignOf()} />);
    const cards = screen.getAllByTestId('correos-bloque');
    expect(cards.map((card) => card.getAttribute('data-kind'))).toEqual(['text', 'picture', 'button']);
    fireEvent.click(screen.getByRole('button', { name: 'Bajar el bloque 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Subir el bloque 3' }));
    expect(screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['picture', 'button', 'text']);
    expect(screen.getByRole('button', { name: 'Subir el bloque 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bajar el bloque 3' })).toBeDisabled();

    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    const patch = calls.find((call) => call.method === 'PATCH');
    const saved = patch?.body as { subject: string; previewLine: string; blocks: Block[]; listIds: string[] };
    // Release 8 (T7, changed on purpose): the text written before release 8 opens formatted in the rich editor, so
    // the save from the editor stores its rich form (`stringToRich`); the picture and the button are unchanged.
    const openedText = { ...BLOCKS[0], body: stringToRich(BLOCKS[0].kind === 'text' && typeof BLOCKS[0].body === 'string' ? BLOCKS[0].body : '') };
    expect(saved).toEqual({ subject: 'Campaña inventada', previewLine: 'Una línea', blocks: [BLOCKS[1], BLOCKS[2], openedText], listIds: [] });

    cleanup();
    render(<CampaignEditor campaign={campaignOf({ blocks: saved.blocks })} />);
    expect(screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['picture', 'button', 'text']);
    expect(screen.getByTestId('correos-bloque-imagen-descripcion')).toHaveValue('Un dibujo inventado');
    expect(screen.getByTestId('correos-bloque-boton-enlace')).toHaveValue('https://example.test/mas');
    // Release 8 (changed on purpose): the text is the rich editor's surface, showing the words formatted, no symbols.
    const text = screen.getByTestId('correos-bloque-texto');
    expect(text).toHaveTextContent('Un texto con enlace');
    expect(text).not.toHaveTextContent('**');
    expect(text.querySelector('strong')).toHaveTextContent('texto');
    expect(text.querySelector('a')).toHaveAttribute('href', 'https://example.test/a');
    expect(text.querySelectorAll('li')).toHaveLength(2);
  });

  it('a block is removed with «Quitar»', () => {
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el bloque 2' }));
    expect(screen.getAllByTestId('correos-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['text', 'button']);
  });

  it('server refusals appear beside the field they are about, in plain Spanish', async () => {
    const errors = [
      'El correo necesita un asunto.',
      'El bloque 2 (imagen) necesita una descripción de la imagen.',
      'El bloque 3 (botón) necesita un enlace que empiece con https://, http:// o mailto:.',
    ];
    fakeFetch(() => ({ status: 422, body: { error: errors[0], errors } }));
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    expect(screen.getByTestId('correos-editor-asunto')).toHaveAccessibleDescription(expect.stringContaining('El correo necesita un asunto.'));
    expect(screen.getByTestId('correos-bloque-imagen-descripcion')).toHaveAccessibleDescription(expect.stringContaining('necesita una descripción'));
    expect(screen.getByTestId('correos-bloque-boton-enlace')).toHaveAccessibleDescription(expect.stringContaining('necesita un enlace'));
  });

  it('sorting refusals: block place, field, and the rest at the top', () => {
    const sorted = sortRefusals([
      'El bloque 1 (texto) no tiene texto.',
      'El bloque 2 (imagen) necesita una dirección de imagen que empiece con https:// o http://.',
      'El bloque 3 (botón) necesita un texto para el botón.',
      'La línea de vista previa puede tener hasta 300 caracteres.',
      'Elige entre una y 50 listas válidas.',
    ]);
    expect(sorted.blocks[0]).toEqual({ body: 'El bloque 1 (texto) no tiene texto.' });
    expect(Object.keys(sorted.blocks[1])).toEqual(['url']);
    expect(Object.keys(sorted.blocks[2])).toEqual(['label']);
    expect(sorted.previewLine).toContain('vista previa');
    expect(sorted.general).toEqual(['Elige entre una y 50 listas válidas.']);
  });

  it('a campaign that has started opens read-only', () => {
    render(<CampaignEditor campaign={campaignOf({ state: 'sending', editable: false })} />);
    expect(screen.getByTestId('correos-editor-solo-lectura')).toHaveTextContent('enviándose');
    expect(screen.queryByTestId('correos-editor-guardar')).toBeNull();
    expect(screen.queryByRole('button', { name: /Subir el bloque/ })).toBeNull();
    expect(screen.getByTestId('correos-editor-asunto')).toHaveAttribute('readonly');
  });

  it('a new campaign cannot add a picture block before its first save, and says why beside the button', () => {
    const { rerender } = render(<CampaignEditor campaign={null} />);
    const add = screen.getByTestId('correos-agregar-imagen');
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('Guarda la campaña una vez para agregar imágenes.');
    fireEvent.click(add);
    expect(screen.queryAllByTestId('correos-bloque').map((block) => block.getAttribute('data-kind'))).toEqual(['text']);

    // After the first save the page shows the saved campaign in the same editor, without a reload.
    rerender(<CampaignEditor campaign={campaignOf({ blocks: [BLOCKS[0]] })} />);
    const again = screen.getByTestId('correos-agregar-imagen');
    expect(again).toBeEnabled();
    expect(screen.queryByTestId('correos-agregar-imagen-por-que')).toBeNull();
    fireEvent.click(again);
    expect(screen.queryAllByTestId('correos-bloque').map((block) => block.getAttribute('data-kind'))).toEqual(['text', 'picture']);
    expect(screen.getByRole('button', { name: 'Subir imagen' })).toBeEnabled();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('W4: the send button is off without a list or with nobody, and shows the route’s number', () => {
  it('the reason in plain words', () => {
    expect(sendBlockedReason([], 5)).toMatch(/al menos una lista/);
    expect(sendBlockedReason([LIST_A], 0)).toMatch(/no hay nadie/);
    expect(sendBlockedReason([LIST_A], null)).toMatch(/contando/);
    expect(sendBlockedReason([LIST_A], 3)).toBeNull();
  });

  // A fake of the routes that keeps what a PATCH stored, as the server does. `saveGate`, when given, holds the
  // answer of each save until the test lets it go (a save that answers late). «Enviar ahora» and «Programar» go
  // only if the lists they carry are the stored set (any order), as the server does; `saveFromElsewhere` stores
  // other lists as another tab or another admin would. `options`: `stores` gives what the server keeps for a
  // submitted choice (when it differs from what was sent); `saveFails` / `readBackFails` make the save, or the
  // read-back after it, fail; `readBackGate` holds the read-back after a save until the test lets it go.
  function envioRoutes(
    people: (listIds: string[]) => number,
    campaign: () => CampaignDetail,
    saveGate?: () => Promise<void>,
    options: { stores?: (submitted: string[]) => string[]; saveFails?: boolean; readBackFails?: boolean; readBackGate?: () => Promise<void> } = {},
  ) {
    let saved: string[] | null = null;
    const current = () => ({ ...campaign(), target_list_ids: saved ?? campaign().target_list_ids });
    const sameSet = (a: unknown, b: string[]) => Array.isArray(a) && a.every((id) => b.includes(id)) && b.every((id) => a.includes(id));
    const changed = { status: 409, body: { error: 'Las listas de esta campaña cambiaron. Revísalas y vuelve a confirmar.', code: 'lists_changed' } };
    const calls = fakeFetch(async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      if (url === `/api/admin/correos/campanas/${ID}` && (init?.method ?? 'GET') === 'GET') {
        if (saved !== null && options.readBackGate) await options.readBackGate();
        if (saved !== null && options.readBackFails) return { status: 500, body: { error: 'Algo falló al leer (inventado).' } };
        return { status: 200, body: { campaign: current() } };
      }
      if (url === `/api/admin/correos/campanas/${ID}` && init?.method === 'PATCH') {
        if (options.saveFails) return { status: 500, body: { error: 'No se pudo guardar (inventado).' } };
        saved = options.stores ? options.stores(body.listIds) : body.listIds;
        if (saveGate) await saveGate();
        return { status: 200, body: { ok: true } };
      }
      if (url === '/api/admin/correos/listas') {
        return { status: 200, body: { lists: [{ id: LIST_A, name: 'Lista inventada A', archived_at: null }, { id: LIST_B, name: 'Lista inventada B', archived_at: null }] } };
      }
      if (url === '/api/admin/correos/campanas/destinatarios') return { status: 200, body: { people: people(body.listIds) } };
      if (url === `/api/admin/correos/campanas/${ID}/enviar`) {
        if (!sameSet(body.listIds, current().target_list_ids)) return changed;
        return { status: 200, body: { ok: true, people: people(current().target_list_ids), already: false } };
      }
      if (url === `/api/admin/correos/campanas/${ID}/programar`) return sameSet(body.listIds, current().target_list_ids) ? { status: 200, body: { ok: true } } : changed;
      return undefined;
    });
    return Object.assign(calls, {
      saveFromElsewhere: (ids: string[]) => {
        saved = ids;
      },
    });
  }

  // A held answer: the test decides when the save answers.
  function heldSave() {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { gate: () => gate, release: () => release() };
  }

  const PEOPLE_BY_LISTS = (listIds: string[]) => (listIds.includes(LIST_A) ? 5 : 0) + (listIds.includes(LIST_B) ? 4 : 0);
  const countBodies = (calls: { url: string; body: unknown }[]) =>
    calls.filter((call) => call.url === '/api/admin/correos/campanas/destinatarios').map((call) => (call.body as { listIds: string[] }).listIds);

  it('a save that answers late: the lists are locked, and the number sent for is the stored selection’s', async () => {
    const save = heldSave();
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), save.gate);
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));

    // While the save runs, the picker is locked: B cannot join the choice.
    await waitFor(() => expect(screen.getByLabelText('Lista inventada B')).toBeDisabled());
    expect(screen.getByLabelText('Lista inventada A')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    expect(screen.getByLabelText('Lista inventada B')).not.toBeChecked();

    await act(async () => save.release());
    expect(await screen.findByText('Se enviará a 5 personas.')).toBeInTheDocument();
    expect(countBodies(calls)).toEqual([[LIST_A]]);

    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 5 personas?')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    const patches = calls.filter((call) => call.method === 'PATCH');
    expect(patches.map((call) => (call.body as { listIds: string[] }).listIds)).toEqual([[LIST_A]]);
  });

  it('a change tried after the save, while the read-back runs, cannot happen: the confirmation counts the stored choice only', async () => {
    const read = heldSave();
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), undefined, { readBackGate: read.gate });
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));

    // The save has answered; the campaign is being read back. B cannot join the choice now.
    await waitFor(() => expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1));
    // Three reads of the campaign: the page's own, the state just before the save, and the read-back.
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET' && call.url === `/api/admin/correos/campanas/${ID}`)).toHaveLength(3));
    expect(screen.getByLabelText('Lista inventada B')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    expect(screen.getByLabelText('Lista inventada B')).not.toBeChecked();

    await act(async () => read.release());
    expect(await screen.findByText('Se enviará a 5 personas.')).toBeInTheDocument();
    expect(countBodies(calls)).toEqual([[LIST_A]]);

    // Going back closes the confirmation; a new choice is counted only after «Continuar» saves it.
    fireEvent.click(screen.getByTestId('correos-envio-volver'));
    fireEvent.click(await screen.findByLabelText('Lista inventada B'));
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(screen.queryByTestId('correos-envio-numero')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 9 personas.')).toBeInTheDocument();
    expect(countBodies(calls)).toEqual([[LIST_A], [LIST_A, LIST_B]]);
  });

  it('the confirmation is built from the read-back, not from what was submitted', async () => {
    // The server keeps B although A was sent (for example another save landed first).
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), undefined, { stores: () => [LIST_B] });
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 4 personas.')).toBeInTheDocument();
    expect(countBodies(calls)).toEqual([[LIST_B]]);

    // The lists shown are the read-back ones.
    fireEvent.click(screen.getByTestId('correos-envio-volver'));
    expect(await screen.findByLabelText('Lista inventada B')).toBeChecked();
    expect(screen.getByLabelText('Lista inventada A')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 4 personas.')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 4 personas?')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    expect(calls.filter((call) => call.url.endsWith('/enviar')).map((call) => call.body)).toEqual([{ listIds: [LIST_B] }]);
  });

  it('a save that fails opens no confirmation', async () => {
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), undefined, { saveFails: true });
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('No se guardaron las listas.')).toBeInTheDocument();
    expect(screen.queryByTestId('correos-envio-numero')).toBeNull();
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(screen.getByTestId('correos-envio-continuar')).toBeEnabled();
    expect(countBodies(calls)).toEqual([]);
  });

  it('a read-back that fails opens no confirmation', async () => {
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), undefined, { readBackFails: true });
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    // Three reads of the campaign: the page's own, the state just before the save, and the read-back.
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET' && call.url === `/api/admin/correos/campanas/${ID}`)).toHaveLength(3));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByTestId('correos-envio-numero')).toBeNull();
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(countBodies(calls)).toEqual([]);
  });

  it('a save that answers late before scheduling: the number in the question is the stored selection’s', async () => {
    const save = heldSave();
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf(), save.gate);
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada B');
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    await waitFor(() => expect(screen.getByLabelText('Lista inventada A')).toBeDisabled());
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    expect(screen.getByLabelText('Lista inventada A')).not.toBeChecked();

    await act(async () => save.release());
    expect(await screen.findByText('Se enviará a 4 personas.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
    fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2031-03-14' } });
    fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:30' } });
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText(/Hoy serían 4 personas\./)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    expect(countBodies(calls)).toEqual([[LIST_B]]);
    expect(calls.filter((call) => call.url.endsWith('/programar'))).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'PATCH').map((call) => (call.body as { listIds: string[] }).listIds)).toEqual([[LIST_B]]);
  });

  it('send now carries the stored lists; if they changed meanwhile, nothing is sent and the lists step shows the stored ones', async () => {
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf());
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 5 personas.')).toBeInTheDocument();

    // Another tab saves list B on the same draft while this one shows A's five people.
    calls.saveFromElsewhere([LIST_B]);
    const readsBefore = calls.filter((call) => call.method === 'GET' && call.url === `/api/admin/correos/campanas/${ID}`).length;
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));

    expect(await screen.findByText('Las listas de esta campaña cambiaron. Revísalas y vuelve a confirmar.')).toBeInTheDocument();
    expect(calls.filter((call) => call.url.endsWith('/enviar')).map((call) => call.body)).toEqual([{ listIds: [LIST_A] }]);
    expect(calls.filter((call) => call.method === 'GET' && call.url === `/api/admin/correos/campanas/${ID}`).length).toBe(readsBefore + 1);
    // Back on the lists step, showing what the campaign holds now; no confirmation until «Continuar».
    expect(await screen.findByTestId('correos-envio-continuar')).toBeEnabled();
    expect(screen.queryByTestId('correos-envio-numero')).toBeNull();
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(screen.getByLabelText('Lista inventada B')).toBeChecked();
    expect(screen.getByLabelText('Lista inventada A')).not.toBeChecked();
    expect(router.push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 4 personas.')).toBeInTheDocument();
    expect(countBodies(calls)).toEqual([[LIST_A], [LIST_B]]);
  });

  it('schedule carries the stored lists; if they changed meanwhile, nothing is scheduled and the lists step shows the stored ones', async () => {
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf());
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada A');
    fireEvent.click(screen.getByLabelText('Lista inventada A'));
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 9 personas.')).toBeInTheDocument();

    calls.saveFromElsewhere([LIST_A]);
    fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
    fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2031-03-14' } });
    fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:30' } });
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));

    expect(await screen.findByText('Las listas de esta campaña cambiaron. Revísalas y vuelve a confirmar.')).toBeInTheDocument();
    expect(calls.filter((call) => call.url.endsWith('/programar')).map((call) => (call.body as { listIds: string[] }).listIds)).toEqual([[LIST_A, LIST_B]]);
    expect(await screen.findByTestId('correos-envio-continuar')).toBeEnabled();
    expect(screen.queryByTestId('correos-envio-numero')).toBeNull();
    expect(screen.getByLabelText('Lista inventada A')).toBeChecked();
    expect(screen.getByLabelText('Lista inventada B')).not.toBeChecked();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('after a successful send whose navigation has not finished, the screen stays locked: no second request', async () => {
    router.push.mockImplementation(() => new Promise(() => {}));
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf({ target_list_ids: [LIST_A] }));
    render(<CorreosCampanaEnvio />);
    fireEvent.click(await screen.findByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 5 personas.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));

    expect(screen.getByTestId('correos-envio-enviar')).toBeDisabled();
    expect(screen.getByTestId('correos-envio-volver')).toBeDisabled();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByTestId('correos-envio-confirmar-confirm')).toBeNull();
    expect(calls.filter((call) => call.url.endsWith('/enviar'))).toHaveLength(1);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('after a successful schedule whose navigation has not finished, the screen stays locked: no second request', async () => {
    router.push.mockImplementation(() => new Promise(() => {}));
    const calls = envioRoutes(PEOPLE_BY_LISTS, () => campaignOf({ target_list_ids: [LIST_B] }));
    render(<CorreosCampanaEnvio />);
    fireEvent.click(await screen.findByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 4 personas.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
    fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2031-03-14' } });
    fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:30' } });
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));

    expect(screen.getByTestId('correos-envio-enviar')).toBeDisabled();
    expect(screen.getByTestId('correos-envio-volver')).toBeDisabled();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByTestId('correos-envio-confirmar-confirm')).toBeNull();
    expect(calls.filter((call) => call.url.endsWith('/programar'))).toHaveLength(1);
  });

  // A fake of the routes for a campaign that another tab schedules after this screen opened (as a draft). The
  // save keeps the database's rule: a scheduled campaign given a different set of lists is a draft again, with no
  // scheduled time; the same set keeps it scheduled.
  function scheduledElsewhereRoutes() {
    let server = campaignOf({ target_list_ids: [LIST_A] });
    const sameSet = (a: string[], b: string[]) => a.every((id) => b.includes(id)) && b.every((id) => a.includes(id));
    const calls = fakeFetch(async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      if (url === `/api/admin/correos/campanas/${ID}` && (init?.method ?? 'GET') === 'GET') return { status: 200, body: { campaign: server } };
      if (url === `/api/admin/correos/campanas/${ID}` && init?.method === 'PATCH') {
        const unschedule = server.state === 'scheduled' && !sameSet(body.listIds, server.target_list_ids);
        server = { ...server, target_list_ids: body.listIds, ...(unschedule ? { state: 'draft', scheduled_at: null } : {}) };
        return { status: 200, body: { ok: true } };
      }
      if (url === '/api/admin/correos/listas') {
        return { status: 200, body: { lists: [{ id: LIST_A, name: 'Lista inventada A', archived_at: null }, { id: LIST_B, name: 'Lista inventada B', archived_at: null }] } };
      }
      if (url === '/api/admin/correos/campanas/destinatarios') return { status: 200, body: { people: PEOPLE_BY_LISTS(body.listIds) } };
      return undefined;
    });
    return Object.assign(calls, {
      scheduleElsewhere: () => {
        server = { ...server, state: 'scheduled', scheduled_at: '2031-03-14T13:30:00.000Z' };
      },
    });
  }

  it('a campaign scheduled meanwhile whose lists change: the read-back is a draft and the screen says the schedule was removed', async () => {
    const calls = scheduledElsewhereRoutes();
    render(<CorreosCampanaEnvio />);
    expect(await screen.findByLabelText('Lista inventada A')).toBeChecked();
    calls.scheduleElsewhere();
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));

    const notice = await screen.findByTestId('correos-envio-resultado');
    expect(notice).toHaveTextContent(UNSCHEDULED_NOTICE.title);
    expect(notice).toHaveTextContent('volvió a ser un borrador');
    expect(notice).toHaveTextContent('vuelve a programarla o envíala ahora');
    // The draft's confirmation opens on the stored lists, so it can be scheduled or sent again.
    expect(await screen.findByText('Se enviará a 9 personas.')).toBeInTheDocument();
    expect(screen.getByTestId('correos-envio-enviar')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'PATCH').map((call) => (call.body as { listIds: string[] }).listIds)).toEqual([[LIST_A, LIST_B]]);
  });

  it('a campaign scheduled meanwhile whose lists stay the same set: still scheduled, no notice of a removed schedule', async () => {
    const calls = scheduledElsewhereRoutes();
    render(<CorreosCampanaEnvio />);
    expect(await screen.findByLabelText('Lista inventada A')).toBeChecked();
    calls.scheduleElsewhere();
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByTestId('correos-envio-no-borrador')).toBeInTheDocument();
    expect(screen.queryByText(UNSCHEDULED_NOTICE.title)).toBeNull();
  });

  it('a draft that was never scheduled: new lists open the confirmation with no notice of a removed schedule', async () => {
    scheduledElsewhereRoutes();
    render(<CorreosCampanaEnvio />);
    expect(await screen.findByLabelText('Lista inventada A')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 9 personas.')).toBeInTheDocument();
    expect(screen.queryByText(UNSCHEDULED_NOTICE.title)).toBeNull();
    expect(screen.queryByTestId('correos-envio-resultado')).toBeNull();
  });

  it('no list: «Continuar» is off and the screen says why', async () => {
    envioRoutes(() => 3, () => campaignOf());
    render(<CorreosCampanaEnvio />);
    const button = await screen.findByTestId('correos-envio-continuar');
    expect(button).toBeDisabled();
    expect(screen.getByTestId('correos-envio-por-que')).toHaveTextContent('Elige al menos una lista para poder enviar.');
  });

  it('zero people: the send button is off and says why', async () => {
    envioRoutes(() => 0, () => campaignOf({ target_list_ids: [LIST_A] }));
    render(<CorreosCampanaEnvio />);
    fireEvent.click(await screen.findByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 0 personas.')).toBeInTheDocument();
    expect(screen.getByTestId('correos-envio-enviar')).toBeDisabled();
    expect(screen.getByTestId('correos-envio-bloqueado')).toHaveTextContent('no hay nadie');
  });

  it('the number is the route’s, asked again each time the step opens, and is in the one question', async () => {
    let people = 7;
    const calls = envioRoutes(() => people, () => campaignOf({ target_list_ids: [LIST_A] }));
    render(<CorreosCampanaEnvio />);
    await screen.findByText('Lista inventada B');
    fireEvent.click(screen.getByLabelText('Lista inventada B'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 7 personas.')).toBeInTheDocument();
    const patch = calls.find((call) => call.method === 'PATCH');
    expect((patch?.body as { listIds: string[] }).listIds).toEqual([LIST_A, LIST_B]);
    expect((patch?.body as { blocks: Block[] }).blocks).toEqual(BLOCKS);

    people = 8;
    fireEvent.click(screen.getByTestId('correos-envio-volver'));
    fireEvent.click(screen.getByTestId('correos-envio-continuar'));
    expect(await screen.findByText('Se enviará a 8 personas.')).toBeInTheDocument();
    expect(calls.filter((call) => call.url === '/api/admin/correos/campanas/destinatarios')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 8 personas?')).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith('/enviar'))).toBe(false);
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    expect(calls.filter((call) => call.url.endsWith('/enviar'))).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('Chile time for a schedule', () => {
  it('summer and winter offsets', () => {
    expect(chileTimeToInstant('2026-12-01', '09:00')).toMatchObject({ ok: true, iso: '2026-12-01T09:00:00-03:00' });
    expect(chileTimeToInstant('2026-07-01', '09:00')).toMatchObject({ ok: true, iso: '2026-07-01T09:00:00-04:00' });
  });
  it('a time the clock skips is refused; a time that happens twice is the first', () => {
    expect(chileTimeToInstant('2026-09-06', '00:30')).toMatchObject({ ok: false });
    const twice = chileTimeToInstant('2026-04-04', '23:30');
    expect(twice.ok && twice.instant.toISOString()).toBe('2026-04-05T02:30:00.000Z');
  });
  it('nonsense is refused', () => {
    expect(chileTimeToInstant('2026-02-30', '09:00').ok).toBe(false);
    expect(chileTimeToInstant('', '').ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('S12: progress shows the route’s numbers', () => {
  it('each number equals the report', async () => {
    fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'sending', editable: false }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf() } };
      return undefined;
    });
    render(<CorreosCampanaProgreso />);
    await screen.findByTestId('correos-progreso-numeros');
    for (const row of progressRows(COUNTS)) expect(screen.getByTestId(`correos-progreso-${row.key}`)).toHaveTextContent(String(row.count));
    expect(screen.getByTestId('correos-progreso-sent')).toHaveTextContent('20');
    expect(screen.getByTestId('correos-progreso-waiting')).toHaveTextContent('9');
    expect(screen.getByTestId('correos-progreso-hoy')).toHaveTextContent('salieron 120 correos de campañas, de un límite diario de 500');
    expect(screen.getByTestId('correos-progreso-detener')).toBeInTheDocument();
  });

  it('«Detener el resto» asks first, says it is final, then stops', async () => {
    const calls = fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'sending', editable: false }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf() } };
      if (url === `/api/admin/correos/campanas/${ID}/detener`) return { status: 200, body: { ok: true, already: false, cancelled: 9, in_flight: 1 } };
      return undefined;
    });
    render(<CorreosCampanaProgreso />);
    fireEvent.click(await screen.findByTestId('correos-progreso-detener'));
    expect(await screen.findByText(/Es definitivo y no se puede deshacer: 9 personas/)).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith('/detener'))).toBe(false);
    fireEvent.click(screen.getByTestId('correos-progreso-confirmar-confirm'));
    expect(await screen.findByText('9 personas no recibirán este correo.')).toBeInTheDocument();
  });

  it('a scheduled campaign shows its time and «Cancelar programación»', async () => {
    fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'scheduled', scheduled_at: '2026-12-01T12:00:00Z' }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf({ state: 'scheduled', scheduled_at: '2026-12-01T12:00:00Z' }) } };
      return undefined;
    });
    render(<CorreosCampanaProgreso />);
    expect(await screen.findByTestId('correos-progreso-programada')).toHaveTextContent('09:00');
    expect(screen.getByTestId('correos-progreso-cancelar')).toHaveTextContent('Cancelar programación');
  });

  it('the timer refreshes only while the campaign may change and the page is shown', () => {
    expect(shouldRefresh('sending', false)).toBe(true);
    expect(shouldRefresh('scheduled', false)).toBe(true);
    expect(shouldRefresh('sending', true)).toBe(false);
    for (const state of ['sent', 'sent_with_errors', 'stopped', 'cancelled', 'draft']) expect(shouldRefresh(state, false)).toBe(false);
  });

  it('the page asks the route again on its timer', async () => {
    // Response.json() needs native microtasks while the polling timer advances.
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    const calls = fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'sending', editable: false }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf() } };
      return undefined;
    });
    render(<CorreosCampanaProgreso />);
    await screen.findByTestId('correos-progreso-numeros');
    const before = calls.filter((call) => call.url.endsWith('/informe')).length;
    await act(async () => {
      vi.advanceTimersByTime(12_500);
    });
    await waitFor(() => expect(calls.filter((call) => call.url.endsWith('/informe')).length).toBe(before + 1));
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('R6: the report shows the route’s numbers; the page computes only percentages', () => {
  it('percentages, and «—» with nothing to divide by', () => {
    expect(percent(1, 3)).toBe('33,3 %');
    expect(percent(20, 20)).toBe('100,0 %');
    expect(percent(0, 0)).toBe('—');
    expect(percent(5, 0)).toBe('—');
  });

  it('each count on the page equals the route’s', async () => {
    fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'sent', editable: false }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf({ state: 'sent' }) } };
      return undefined;
    });
    render(<CorreosCampanaInforme />);
    await screen.findByTestId('correos-informe-sent');
    for (const row of [...reportRows(COUNTS), ...skipRows(COUNTS).map((r) => ({ ...r, key: r.key.replace('skipped-', '') }))]) {
      const testId = row.key in COUNTS.skipped_by_reason ? `correos-informe-omitido-skipped-${row.key}` : `correos-informe-${row.key}`;
      const line = screen.getByTestId(testId);
      expect(within(line).getByTestId('correos-informe-cantidad')).toHaveTextContent(String(row.count));
    }
    expect(within(screen.getByTestId('correos-informe-opened')).getByText('Aperturas (aproximado)')).toBeInTheDocument();
    expect(within(screen.getByTestId('correos-informe-opened')).getByTestId('correos-informe-porcentaje')).toHaveTextContent('35,0 %');
    expect(within(screen.getByTestId('correos-informe-unknown')).getByText(/no se vuelven a enviar/i)).toBeInTheDocument();
    expect(screen.getByTestId('correos-informe-personas')).toHaveTextContent('37 personas');
  });

  it('a campaign that sent nothing shows «—», never a division by zero', async () => {
    const zero = Object.fromEntries(Object.keys(COUNTS).map((key) => [key, 0])) as unknown as ReportCounts;
    zero.skipped_by_reason = { erased: 0, blocked: 0, left_all: 0, left_lists: 0, policy: 0 };
    fakeFetch((url) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf({ state: 'cancelled', editable: false, cancel_reason: 'nobody' }) } };
      if (url === `/api/admin/correos/campanas/${ID}/informe`) return { status: 200, body: { report: reportOf({ state: 'cancelled', cancel_reason: 'nobody' }, zero) } };
      return undefined;
    });
    render(<CorreosCampanaInforme />);
    await screen.findByTestId('correos-informe-sent');
    const percentages = screen.getAllByTestId('correos-informe-porcentaje').map((cell) => cell.textContent);
    expect(percentages.every((text) => text === '—')).toBe(true);
    expect(screen.getByTestId('correos-informe-resumen')).toHaveTextContent('Cancelada: no había nadie a quien enviar');
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('the state words and the list', () => {
  it('every state as a word, and why a campaign was cancelled', () => {
    expect(stateWord('draft')).toBe('Borrador');
    expect(stateWord('scheduled')).toBe('Programada');
    expect(stateWord('sending')).toBe('Enviándose');
    expect(stateWord('sent')).toBe('Enviada');
    expect(stateWord('sent_with_errors')).toBe('Enviada con errores');
    expect(stateWord('stopped')).toBe('Detenida');
    expect(stateWord('cancelled', 'by_admin')).toBe('Cancelada');
    expect(stateWord('cancelled', 'nobody')).toBe('Cancelada: no había nadie a quien enviar');
  });

  it('the tabs follow the state', () => {
    expect(campaignTabs('draft')).toContain('envio');
    expect(campaignTabs('scheduled')).not.toContain('envio');
    expect(campaignTabs('sending')).toEqual(expect.arrayContaining(['progreso', 'informe']));
  });

  it('the list: empty state, and rows with their state word', async () => {
    fakeFetch(() => ({ status: 200, body: { campaigns: [], page: 1, pageSize: 50, total: 0 } }));
    render(<CorreosCampanas />);
    expect(await screen.findByTestId('correos-campanas-vacio')).toHaveTextContent('Todavía no hay campañas');
    expect(screen.getByRole('button', { name: 'Nueva campaña' })).toBeInTheDocument();
    cleanup();

    fakeFetch((url) => {
      if (url.startsWith('/api/admin/correos/campanas?')) {
        return { status: 200, body: { campaigns: [{ ...campaignOf({ state: 'sent', editable: false }), subject: 'Enviada inventada' }], page: 1, pageSize: 50, total: 1 } };
      }
      if (url.endsWith('/informe')) return { status: 200, body: { report: reportOf({ state: 'sent' }) } };
      return undefined;
    });
    render(<CorreosCampanas />);
    const row = await screen.findByTestId('correos-campana-fila');
    expect(within(row).getByTestId('correos-campana-fila-estado')).toHaveTextContent('Enviada');
    await waitFor(() => expect(within(row).getByTestId('correos-campana-fila-personas')).toHaveTextContent('37'));
    expect(within(row).getByRole('link', { name: 'Enviada inventada' })).toHaveAttribute('href', `/admin/correos/campanas/${ID}/informe`);
  });

  it('the list: a started campaign whose report fails says the number could not be loaded, unlike a draft’s «—»', async () => {
    const DRAFT = '33333333-3333-4333-8333-333333333334';
    fakeFetch((url) => {
      if (url.startsWith('/api/admin/correos/campanas?')) {
        return {
          status: 200,
          body: {
            campaigns: [
              { ...campaignOf({ state: 'sent', editable: false }), subject: 'Enviada inventada' },
              { ...campaignOf(), id: DRAFT, subject: 'Borrador inventado' },
            ],
            page: 1,
            pageSize: 50,
            total: 2,
          },
        };
      }
      if (url.endsWith('/informe')) return { status: 500, body: { error: 'Algo falló.' } };
      return undefined;
    });
    render(<CorreosCampanas />);
    const [sent, draft] = await screen.findAllByTestId('correos-campana-fila');
    await waitFor(() => expect(within(sent).getByTestId('correos-campana-fila-personas')).toHaveTextContent('No se pudo cargar el número de personas'));
    expect(within(sent).getByTestId('correos-campana-fila-personas-error')).toBeVisible();
    expect(within(sent).getByTestId('correos-campana-fila-personas')).not.toHaveTextContent('—');
    expect(within(draft).getByTestId('correos-campana-fila-personas')).toHaveTextContent('—');
    expect(within(draft).getByTestId('correos-campana-fila-personas')).toHaveTextContent('Todavía no se fija');
    expect(within(draft).queryByTestId('correos-campana-fila-personas-error')).toBeNull();
  });

  it('S7: the daily limit field takes a positive whole number only', () => {
    expect(readLimitInput('500')).toBe(500);
    expect(readLimitInput('1.500')).toBe(1500);
    for (const bad of ['0', '-3', '2,5', 'diez', '', '1000001']) expect(readLimitInput(bad)).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('W3: the outcome of the test (release 10: «Enviar prueba»)', () => {
  function previewRoutes(test: Answer) {
    return fakeFetch((url, init) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf() } };
      if (url === `/api/admin/correos/campanas/${ID}/vista-previa`) return { status: 200, body: { subject: 'Campaña inventada', html: '<p>Hola</p>' } };
      if (url === `/api/admin/correos/campanas/${ID}/prueba` && init?.method === 'POST') return test;
      return undefined;
    });
  }

  it('mail not configured (503): «No se envió la prueba.» appears exactly once in the outcome notice', async () => {
    previewRoutes({ status: 503, body: { error: CAMPAIGN_MESSAGES.testNotConfigured, code: 'not_configured' } });
    render(<CorreosCampanaVistaPrevia viewer={{ id: ADMIN_A, email: 'admin@example.test' }} />);
    const button = await screen.findByTestId('correos-campana-prueba');
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    const text = notice.textContent ?? '';
    expect(text.split('No se envió la prueba.').length - 1).toBe(1);
    expect(text).toContain('El envío de correos no está configurado en este ambiente.');
    expect(text).not.toContain('Prueba enviada.');
  });

  it('sent (200): «Prueba enviada.» with the admin’s own address', async () => {
    previewRoutes({ status: 200, body: { status: 'sent', to: 'admin@example.test' } });
    render(<CorreosCampanaVistaPrevia viewer={{ id: ADMIN_A, email: 'admin@example.test' }} />);
    const button = await screen.findByTestId('correos-campana-prueba');
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    expect(notice).toHaveTextContent('Prueba enviada.');
    expect(notice).toHaveTextContent('admin@example.test');
    expect(notice).not.toHaveTextContent('No se envió la prueba.');
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('Release 10 (P1, P2, P11 to P14, P16 to P18): the test to a typed address on the screens', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  const answerOf = (status: number, body: unknown) => ({ status, body });

  it('the request: the own address (any capitals, spaces around) carries no `to`; a typed one is trimmed', () => {
    expect(addressPart('  ADMIN@Example.TEST ', 'admin@example.test')).toEqual({});
    expect(addressPart('  otra.persona@example.org  ', 'admin@example.test')).toEqual({ to: 'otra.persona@example.org' });
    // An account without an address: whatever is typed is sent as `to`, and the server decides.
    expect(addressPart('alguien@example.com', '')).toEqual({ to: 'alguien@example.com' });
  });

  it('the screen check is a convenience: empty and obviously-not-one-address only', () => {
    expect(screenCheck('   ')).toBe(TEST_ADDRESS_WORDS.empty);
    for (const bad of ['sin-arroba', 'a@example.com, b@example.com', 'a@example.com;b@example.com', 'a b@example.com', 'a@@example.com', '@example.com', 'a@'])
      expect(screenCheck(bad), bad).toBe(TEST_ADDRESS_WORDS.invalid);
    // Left to the server (C2): a shape the screen does not judge.
    expect(screenCheck('persona@sin-punto')).toBeNull();
    expect(screenCheck(' persona@example.com ')).toBeNull();
  });

  it('every answer of both routes has its own message; an unknown code is "could not be sent"', () => {
    const sent = describeTestAnswer(answerOf(200, { status: 'sent', to: 'servidor@example.org' }), { typed: 'otra@example.org' });
    expect(sent.tone).toBe('success');
    expect(sent.text).toContain('servidor@example.org');
    expect(sent.sentTo).toBe('servidor@example.org');
    const cases: [ReturnType<typeof answerOf>, string][] = [
      [answerOf(422, { status: 'not_sent', reason: 'address_invalid' }), TEST_ADDRESS_WORDS.invalid],
      [answerOf(422, { error: 'x', code: 'address_invalid' }), TEST_ADDRESS_WORDS.invalid],
      [answerOf(422, { status: 'not_sent', reason: 'address_blocked' }), TEST_ADDRESS_WORDS.blocked],
      [answerOf(422, { error: 'x', code: 'address_blocked' }), TEST_ADDRESS_WORDS.blocked],
      [answerOf(422, { status: 'not_sent', reason: 'typed_address_unsupported' }), TEST_ADDRESS_WORDS.unsupported],
      [answerOf(422, { error: 'x', code: 'typed_address_unsupported' }), TEST_ADDRESS_WORDS.unsupported],
      [answerOf(503, { status: 'not_configured' }), TEST_ADDRESS_WORDS.notConfigured],
      [answerOf(503, { error: 'x', code: 'not_configured' }), TEST_ADDRESS_WORDS.notConfigured],
      [answerOf(502, { error: 'x', code: 'not_sent' }), TEST_ADDRESS_WORDS.notSent],
      [answerOf(422, { status: 'not_sent', reason: 'host_refused' }), TEST_ADDRESS_WORDS.notSent],
      [answerOf(422, { status: 'not_sent', reason: 'algo_nuevo' }), TEST_ADDRESS_WORDS.notSent],
    ];
    for (const [answer, text] of cases) {
      const outcome = describeTestAnswer(answer);
      expect(outcome.text, JSON.stringify(answer)).toBe(text);
      expect(outcome.sentTo).toBeNull();
    }
    // The wait, in whole minutes from `retryAfterSeconds`, from either shape.
    expect(describeTestAnswer(answerOf(429, { status: 'not_sent', reason: 'over_ceiling', retryAfterSeconds: 125 })).text).toBe(
      'Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en unos 3 minutos.'
    );
    expect(describeTestAnswer(answerOf(429, { error: 'x', code: 'over_ceiling', retryAfterSeconds: 30 })).text).toBe(
      'Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en un minuto.'
    );
    // The blocked message never says which reason applies.
    expect(TEST_ADDRESS_WORDS.blocked).toMatch(/dada de baja o bloqueada/);
  });

  it('the memory is per admin, and a store that throws breaks nothing', () => {
    writeRemembered(ADMIN_A, 'recordada@example.org');
    expect(window.localStorage.getItem(rememberedKey(ADMIN_A))).toBe('recordada@example.org');
    expect(readRemembered(ADMIN_A)).toBe('recordada@example.org');
    expect(readRemembered(ADMIN_B)).toBeNull();
    // The store's very accessor throws (a blocked or private browser).
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(readRemembered(ADMIN_A)).toBeNull();
    expect(() => writeRemembered(ADMIN_A, 'otra@example.org')).not.toThrow();
  });

  function previewRoutes(test: (body: unknown) => Answer) {
    return fakeFetch((url, init) => {
      if (url === `/api/admin/correos/campanas/${ID}`) return { status: 200, body: { campaign: campaignOf() } };
      if (url === `/api/admin/correos/campanas/${ID}/vista-previa`) return { status: 200, body: { subject: 'Campaña inventada', html: '<p>Hola</p>' } };
      if (url === `/api/admin/correos/campanas/${ID}/prueba` && init?.method === 'POST')
        return test(typeof init.body === 'string' ? JSON.parse(init.body) : undefined);
      return undefined;
    });
  }
  const sentTo = (body: unknown) => ({ status: 200, body: { status: 'sent', to: (body as { to?: string } | undefined)?.to ?? 'admin@example.test' } });

  it('campaign preview: the field is labelled, described, filled with the own address; the own address sends no `to`', async () => {
    const calls = previewRoutes(sentTo);
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByLabelText(TEST_ADDRESS_WORDS.label);
    await waitFor(() => expect(field).toHaveValue('admin@example.test'));
    expect(field).toHaveAttribute('type', 'email');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAttribute('inputmode', 'email');
    expect(field).toHaveAttribute('placeholder', 'nombre@ejemplo.test');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('un solo mensaje, a esta única dirección'));
    expect(screen.getByTestId('correos-campana-vista-previa').textContent).not.toContain('solo a tu propia dirección');
    fireEvent.change(field, { target: { value: '  ADMIN@example.TEST ' } });
    const button = screen.getByTestId('correos-campana-prueba');
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    expect(notice).toHaveAttribute('role', 'status');
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toBeUndefined();
  });

  it('campaign preview: a typed address is sent trimmed, named from the server, remembered for this admin only; Enter sends', async () => {
    const calls = previewRoutes(sentTo);
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByTestId('correos-campana-prueba-destino');
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba')).not.toBeDisabled());
    fireEvent.change(field, { target: { value: '  otra.persona@example.org ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    expect(notice).toHaveTextContent('Prueba enviada.');
    expect(notice).toHaveTextContent('otra.persona@example.org');
    expect(calls.filter((call) => call.url.endsWith('/prueba')).map((call) => call.body)).toEqual([{ to: 'otra.persona@example.org' }]);
    expect(window.localStorage.getItem(rememberedKey(ADMIN_A))).toBe('otra.persona@example.org');
    expect(Object.keys(window.localStorage)).toEqual([rememberedKey(ADMIN_A)]);

    cleanup();
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba-destino')).toHaveValue('otra.persona@example.org'));
    cleanup();
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_B} />);
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba-destino')).toHaveValue('otra.admin@example.test'));
  });

  it('campaign preview: a refusal is an alert with its own message and nothing is remembered', async () => {
    previewRoutes(() => ({ status: 422, body: { error: 'x', code: 'address_blocked' } }));
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByTestId('correos-campana-prueba-destino');
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba')).not.toBeDisabled());
    fireEvent.change(field, { target: { value: 'baja@example.org' } });
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent(TEST_ADDRESS_WORDS.blocked);
    expect(window.localStorage.getItem(rememberedKey(ADMIN_A))).toBeNull();
  });

  it('campaign preview: the screen refuses an empty field without a request', async () => {
    const calls = previewRoutes(sentTo);
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByTestId('correos-campana-prueba-destino');
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba')).not.toBeDisabled());
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    expect(await screen.findByTestId('correos-campana-prueba-resultado')).toHaveTextContent(TEST_ADDRESS_WORDS.empty);
    expect(calls.filter((call) => call.url.endsWith('/prueba'))).toEqual([]);
  });

  it('campaign preview: with the browser store unavailable the page works and offers the own address', async () => {
    // The store's very accessor throws (a blocked or private browser).
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    previewRoutes(sentTo);
    render(<CorreosCampanaVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByTestId('correos-campana-prueba-destino');
    await waitFor(() => expect(field).toHaveValue('admin@example.test'));
    await waitFor(() => expect(screen.getByTestId('correos-campana-prueba')).not.toBeDisabled());
    fireEvent.change(field, { target: { value: 'otra.persona@example.org' } });
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    expect(await screen.findByTestId('correos-campana-prueba-resultado')).toHaveTextContent('Prueba enviada.');
  });

  it('sample preview: the own address sends no body, a typed one `{to}`; the wait and "not configured" are said', async () => {
    let next: Answer = { status: 200, body: { status: 'sent', to: 'admin@example.test' } };
    const calls = fakeFetch((url, init) => {
      if (url === '/api/admin/correos/vista-previa' && (init?.method ?? 'GET') === 'GET') return { status: 200, body: { subject: 'Ejemplo', html: '<p>Hola</p>' } };
      if (url === '/api/admin/correos/vista-previa' && init?.method === 'POST') return next;
      return undefined;
    });
    render(<CorreosVistaPrevia viewer={VIEWER_A} />);
    const field = await screen.findByLabelText(TEST_ADDRESS_WORDS.label);
    await waitFor(() => expect(field).toHaveValue('admin@example.test'));
    fireEvent.click(screen.getByTestId('correos-enviar-prueba'));
    expect(await screen.findByTestId('correos-resultado')).toHaveTextContent('Prueba enviada.');
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([undefined]);

    next = { status: 429, body: { status: 'not_sent', reason: 'over_ceiling', retryAfterSeconds: 600 } };
    fireEvent.change(field, { target: { value: ' otra.persona@example.org ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(screen.getByTestId('correos-resultado')).toHaveTextContent('Podrás enviar otra en unos 10 minutos.'));
    expect(screen.getByTestId('correos-resultado')).toHaveAttribute('role', 'alert');
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([undefined, { to: 'otra.persona@example.org' }]);
    // A refused test is not remembered: the address kept is the own one the first test went to.
    expect(window.localStorage.getItem(rememberedKey(ADMIN_A))).toBe('admin@example.test');

    next = { status: 503, body: { status: 'not_configured' } };
    fireEvent.click(screen.getByTestId('correos-enviar-prueba'));
    await waitFor(() => expect(screen.getByTestId('correos-resultado')).toHaveTextContent(TEST_ADDRESS_WORDS.notConfigured));
  });

  function editorRoutes(save: Answer, test: Answer = { status: 200, body: { status: 'sent', to: 'admin@example.test' } }) {
    return fakeFetch((url, init) => {
      if (url === `/api/admin/correos/campanas/${ID}` && init?.method === 'PATCH') return save;
      if (url === `/api/admin/correos/campanas/${ID}/prueba` && init?.method === 'POST') return test;
      return undefined;
    });
  }

  it('editor: «Guardar y enviar prueba» saves the unsaved edit first, then posts the test (P11)', async () => {
    const calls = editorRoutes({ status: 200, body: { ok: true } }, { status: 200, body: { status: 'sent', to: 'otra.persona@example.org' } });
    render(<CampaignEditor campaign={campaignOf()} viewer={VIEWER_A} />);
    const field = screen.getByLabelText(TEST_ADDRESS_WORDS.label);
    await waitFor(() => expect(field).toHaveValue('admin@example.test'));
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Asunto cambiado y sin guardar' } });
    fireEvent.change(field, { target: { value: ' otra.persona@example.org ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y enviar prueba' }));
    const notice = await screen.findByTestId('correos-editor-prueba-resultado');
    expect(notice).toHaveTextContent('Los cambios se guardaron.');
    expect(notice).toHaveTextContent('Prueba enviada.');
    expect(notice).toHaveTextContent('otra.persona@example.org');
    const sent = calls.filter((call) => call.method !== 'GET' || call.url.endsWith('/prueba'));
    expect(sent.map((call) => `${call.method} ${call.url}`)).toEqual([`PATCH /api/admin/correos/campanas/${ID}`, `POST /api/admin/correos/campanas/${ID}/prueba`]);
    expect((sent[0].body as { subject: string }).subject).toBe('Asunto cambiado y sin guardar');
    expect(sent[1].body).toEqual({ to: 'otra.persona@example.org' });
    expect(window.localStorage.getItem(rememberedKey(ADMIN_A))).toBe('otra.persona@example.org');
  });

  it('editor: with the own address the test carries no body', async () => {
    const calls = editorRoutes({ status: 200, body: { ok: true } });
    render(<CampaignEditor campaign={campaignOf()} viewer={VIEWER_A} />);
    await waitFor(() => expect(screen.getByLabelText(TEST_ADDRESS_WORDS.label)).toHaveValue('admin@example.test'));
    fireEvent.click(screen.getByTestId('correos-editor-guardar-prueba'));
    await screen.findByTestId('correos-editor-prueba-resultado');
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toBeUndefined();
  });

  it('editor: a refused save shows the save\'s message and sends no test', async () => {
    const calls = editorRoutes({ status: 422, body: { error: 'El correo necesita un asunto.', errors: ['El correo necesita un asunto.'] } });
    render(<CampaignEditor campaign={campaignOf()} viewer={VIEWER_A} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar-prueba'));
    await screen.findByText('No se guardó.');
    expect(screen.getByTestId('correos-editor-asunto')).toHaveAccessibleDescription(expect.stringContaining('El correo necesita un asunto.'));
    expect(calls.filter((call) => call.url.endsWith('/prueba'))).toEqual([]);
    expect(screen.queryByTestId('correos-editor-prueba-resultado')).toBeNull();
  });

  it('editor: Enter in the address field neither saves nor sends', async () => {
    const calls = editorRoutes({ status: 200, body: { ok: true } });
    render(<CampaignEditor campaign={campaignOf()} viewer={VIEWER_A} />);
    const field = screen.getByTestId('correos-editor-prueba-destino');
    // The key's default (the browser's implicit submit of the editor's form) is stopped, and nothing else runs.
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(calls.filter((call) => call.method !== 'GET')).toEqual([]);
    expect(screen.queryByTestId('correos-editor-resultado')).toBeNull();
  });

  it('editor: an A/B email sends the version shown', async () => {
    const calls = editorRoutes({ status: 200, body: { ok: true } });
    render(<CampaignEditor campaign={campaignOf({ abtestOn: true, subjectB: 'Asunto B', blocksB: null, abtestShare: 10, abtestWaitHours: 4 })} viewer={VIEWER_A} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar-prueba'));
    await screen.findByTestId('correos-editor-prueba-resultado');
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toEqual({ version: 'A' });
  });

  it('editor: a scheduled email says when it goes out and that saving changes it (P12)', () => {
    render(<CampaignEditor campaign={campaignOf({ state: 'scheduled', scheduled_at: '2031-03-14T13:30:00.000Z' })} viewer={VIEWER_A} />);
    const line = screen.getByTestId('correos-editor-prueba-programada');
    expect(line).toHaveTextContent('programada para el');
    expect(line).toHaveTextContent('2031');
    expect(line).toHaveTextContent('10:30');
    expect(line).toHaveTextContent('la programación se mantiene');
    expect(screen.getByRole('button', { name: 'Guardar y enviar prueba' })).toBeEnabled();
  });

  it('editor: an email that has started offers no test and says it is already going out (P13)', () => {
    render(<CampaignEditor campaign={campaignOf({ state: 'sending', editable: false })} viewer={VIEWER_A} />);
    expect(screen.queryByTestId('correos-editor-guardar-prueba')).toBeNull();
    expect(screen.queryByTestId('correos-editor-prueba-destino')).toBeNull();
    expect(screen.getByTestId('correos-editor-solo-lectura')).toHaveTextContent('Ya empezó a enviarse');
  });

  it('editor: a new email offers the test once it is saved, and says so; without a viewer nothing changes (N3)', () => {
    render(<CampaignEditor campaign={null} viewer={VIEWER_A} />);
    expect(screen.queryByTestId('correos-editor-guardar-prueba')).toBeNull();
    expect(screen.getByTestId('correos-editor-prueba-despues')).toHaveTextContent('cuando la campaña esté guardada');
    cleanup();
    render(<CampaignEditor campaign={campaignOf()} />);
    expect(screen.queryByTestId('correos-editor-guardar-prueba')).toBeNull();
    expect(screen.queryByTestId('correos-editor-prueba-despues')).toBeNull();
  });

  it('editor: a new email says the test comes after the first save, also as the new-email page draws it (no viewer); a saved one does not (fix 2, G2)', () => {
    render(<CampaignEditor campaign={null} />);
    expect(screen.queryByTestId('correos-editor-guardar-prueba')).toBeNull();
    expect(screen.getByTestId('correos-editor-prueba-despues')).toHaveTextContent('La prueba se puede enviar cuando la campaña esté guardada.');
    cleanup();
    render(<CampaignEditor campaign={campaignOf()} viewer={VIEWER_A} />);
    expect(screen.getByTestId('correos-editor-guardar-prueba')).toBeInTheDocument();
    expect(screen.queryByTestId('correos-editor-prueba-despues')).toBeNull();
    cleanup();
    render(<CampaignEditor campaign={campaignOf()} />);
    expect(screen.queryByTestId('correos-editor-prueba-despues')).toBeNull();
  });

  it('no real address in the field\'s words (P17)', () => {
    expect(TEST_ADDRESS_WORDS.placeholder).toMatch(/\.test$/);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('K4 and the release’s limits on the screens', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) files.push(full);
    }
  };
  walk(join(__dirname, '../../pages/admin/correos/campanas'));
  files.push(
    join(__dirname, '../../pages/admin/correos/limite-diario.tsx'),
    join(__dirname, '../../components/correos/CampaignEditor.tsx'),
    join(__dirname, '../../components/correos/CampaignFrame.tsx'),
    join(__dirname, '../../components/correos/campaign-screens.ts')
  );

  // Release 3 held the A/B test out of these screens; release 4 brings it (its own tests are in
  // campaign-screens-abtest.test.tsx). What stays: the screens call it «prueba A/B» and «versión», no other word.
  it('the A/B test has one name on the screens: no «variante», no «split test»', () => {
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/variante|split[ -]test/i);
  });

  it('no delete button for campaigns', () => {
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/Borrar campaña|Eliminar|method: 'DELETE'/);
  });

  it('every campaign page is guarded like its neighbours', () => {
    // Release 10: a page with the test field asks the same guard for the viewer (`correosAdminPage(context, {}, { viewer: true })`).
    for (const file of files.filter((f) => f.includes('/pages/'))) expect(readFileSync(file, 'utf8'), file).toMatch(/correosAdminPage\(context(\)|, )/);
  });

  it('the preview frame cannot run scripts', () => {
    const source = readFileSync(join(__dirname, '../../pages/admin/correos/campanas/[id]/vista-previa.tsx'), 'utf8');
    expect(source).toContain('sandbox=""');
  });
});
