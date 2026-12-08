// @vitest-environment jsdom
/**
 * Release 4 (the A/B test) on the screens: the editor, the send step, the preview and test, the progress with
 * the hand pick, the report side by side and the campaigns list. Scenario ids from SCENARIOS-correos-r4.md:
 * A1, A2, A4, A5, A6, C8, E1 to E5. Invented campaigns and lists only; every route is a fake `fetch` that records
 * what the page asked.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));
vi.mock('../../lib/correos-host/page-guard', () => ({ correosAdminPage: vi.fn() }));

import {
  AB_MESSAGES,
  AB_REPORT_HINT,
  abtestGroups,
  abtestGroupsSentence,
  abtestPlanSentence,
  abtestReportHint,
  abtestSizeHint,
  abtestTooSmall,
  canPickWinner,
  formatChileDateTime,
  groupRows,
  noDecisionSentence,
  pickRefusalSentence,
  reportRows,
  sortRefusals,
  UNKNOWN_PICKER,
  winnerSentence,
  type AbtestReport,
  type CampaignReport,
  type ReportCounts,
} from '../../components/correos/campaign-screens';
import { CampaignEditor } from '../../components/correos/CampaignEditor';
import { LIVE_PREVIEW_URL } from '../../components/correos/LiveEmail';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import type { Block } from '../../lib/correos/types';
import { CAMPAIGN_MESSAGES } from '../../lib/correos/campaigns';
import { stringToRich } from '../../lib/correos/rich';
import CorreosCampanaContenido from '../../pages/admin/correos/campanas/[id]/index';
import CorreosCampanaEnvio from '../../pages/admin/correos/campanas/[id]/envio';
import CorreosCampanaProgreso from '../../pages/admin/correos/campanas/[id]/progreso';
import CorreosCampanaInforme from '../../pages/admin/correos/campanas/[id]/informe';
import CorreosCampanaVistaPrevia from '../../pages/admin/correos/campanas/[id]/vista-previa';
import CorreosCampanas from '../../pages/admin/correos/campanas/index';

const ID = '55555555-5555-4555-8555-555555555555';
const LIST_A = '66666666-6666-4666-8666-666666666661';
const PICKER = '77777777-7777-4777-8777-777777777777';

const BLOCKS: Block[] = [
  { kind: 'text', title: 'Hola A', body: 'El texto **A** inventado.' },
  { kind: 'button', label: 'Ver más', link: 'https://example.test/mas' },
];

/**
 * Release 8 (T7, changed on purpose): what a save from the editor stores for these blocks. A text written before
 * release 8 opens formatted in the rich editor and is saved in its rich form (`stringToRich`); other kinds as they are.
 */
const SAVED: Block[] = BLOCKS.map((block) => (block.kind === 'text' && typeof block.body === 'string' ? { ...block, body: stringToRich(block.body) } : block));

/** Writes into a rich text editor as the admin's typing does: the editor's own change, which reaches the form. */
function writeRich(element: HTMLElement, content: Array<{ type: 'text'; text: string; marks?: { type: string }[] }>) {
  const editor = (element as unknown as { editor?: { commands: { setContent: (doc: unknown, emit: boolean) => boolean } } }).editor;
  if (!editor) throw new Error('not a rich text editor');
  act(() => {
    editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content }] }, true);
  });
}

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: ID,
    subject: 'Asunto A inventado',
    previewLine: 'Línea A',
    blocks: BLOCKS,
    target_list_ids: [LIST_A],
    state: 'draft',
    editable: true,
    scheduled_at: null,
    send_started_at: null,
    completed_at: null,
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    created_at: '2026-12-03T12:00:00Z',
    updated_at: '2026-12-03T12:00:00Z',
    ...overrides,
  };
}

const AB_FIELDS: Partial<CampaignDetail> = {
  abtestOn: true,
  subjectB: 'Asunto B inventado',
  previewLineB: 'Línea B',
  blocksB: null,
  abtestShare: 10,
  abtestWaitHours: 4,
};

const ZERO_REASONS = { erased: 0, blocked: 0, left_all: 0, left_lists: 0, policy: 0 };

function countsOf(values: Partial<ReportCounts>): ReportCounts {
  return {
    people: 0,
    sent: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    bounced_permanent: 0,
    complained: 0,
    unsubscribed: 0,
    skipped: 0,
    skipped_by_reason: ZERO_REASONS,
    failed: 0,
    unknown: 0,
    cancelled: 0,
    waiting: 0,
    in_flight: 0,
    went_today_campaign: 0,
    ...values,
  };
}

const TEST_A = countsOf({ people: 120, sent: 120, delivered: 118, opened: 40, clicked: 3, bounced: 2, bounced_permanent: 1, complained: 1, unsubscribed: 1, went_today_campaign: 120 });
const TEST_B = countsOf({ people: 120, sent: 119, delivered: 117, opened: 45, clicked: 7, bounced: 2, bounced_permanent: 2, complained: 0, unsubscribed: 2, skipped: 1, skipped_by_reason: { ...ZERO_REASONS, left_all: 1 }, went_today_campaign: 119 });
const REST = countsOf({ people: 960, sent: 900, delivered: 890, opened: 300, clicked: 40, bounced: 10, bounced_permanent: 5, complained: 1, unsubscribed: 4, waiting: 60, went_today_campaign: 900 });

function sum(a: ReportCounts, b: ReportCounts, c: ReportCounts): ReportCounts {
  const out = countsOf({});
  for (const key of Object.keys(out) as (keyof ReportCounts)[]) {
    if (key === 'skipped_by_reason') {
      out.skipped_by_reason = { ...ZERO_REASONS };
      for (const reason of Object.keys(ZERO_REASONS) as (keyof typeof ZERO_REASONS)[]) {
        out.skipped_by_reason[reason] = a.skipped_by_reason[reason] + b.skipped_by_reason[reason] + c.skipped_by_reason[reason];
      }
    } else (out[key] as number) = (a[key] as number) + (b[key] as number) + (c[key] as number);
  }
  return out;
}

function abtestOf(overrides: Partial<AbtestReport> = {}): AbtestReport {
  return {
    share: 10,
    wait_hours: 4,
    phase: 'decided',
    decision_due_at: null,
    winner: 'B',
    decided_how: 'clicks',
    decided_at: '2026-12-03T20:00:00Z',
    decided_by: null,
    numbers: {
      A: { sent: 120, delivered: 118, clicked: 3, opened: 40 },
      B: { sent: 119, delivered: 117, clicked: 7, opened: 45 },
      compared: 'clicks',
    },
    slices: { test_a: TEST_A, test_b: TEST_B, rest: REST },
    ...overrides,
  };
}

function reportOf(overrides: Partial<CampaignReport> = {}): CampaignReport {
  return {
    campaign_id: ID,
    state: 'sending',
    target_list_ids: [LIST_A],
    scheduled_at: null,
    send_started_at: '2026-12-03T13:00:00Z',
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    completed_at: null,
    counts: sum(TEST_A, TEST_B, REST),
    went_today: 1139,
    daily_limit: 100000,
    abtest: abtestOf(),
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

/** Release 10: the signed-in admin as the page guard gives it (invented). */
const VIEWER = { id: '55555555-5555-4555-8555-555555555555', email: 'admin.inventado@example.test' };
const CAMPAIGN_URL = `/api/admin/correos/campanas/${ID}`;
/**
 * Release 8 (changed on purpose): the calls that could store something. The live email beside the form (part 8d2)
 * asks its route a moment after each change; that route stores nothing, so «nothing sent» leaves it out.
 */
const saving = (calls: { url: string; method: string; body: unknown }[]) => calls.filter((call) => call.url !== LIVE_PREVIEW_URL);
const patches = (calls: { url: string; method: string; body: unknown }[]) => calls.filter((call) => call.method === 'PATCH').map((call) => call.body as Record<string, unknown>);

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  router.query = { id: ID };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------------------------------------

describe('A1: the A/B option is off by default; off stores nothing about it', () => {
  const saveOk = () => fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));

  it('off: the switch is off and no field of version B is shown', () => {
    render(<CampaignEditor campaign={campaignOf()} />);
    expect(screen.getByRole('switch', { name: /Prueba A\/B/ })).not.toBeChecked();
    expect(screen.queryByTestId('correos-editor-asunto-b')).toBeNull();
    expect(screen.queryByTestId('correos-editor-ab-porcentaje')).toBeNull();
  });

  it('a campaign that never had A/B: the saved body is exactly release 3’s, with no A/B field', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)).toEqual([{ subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: SAVED, listIds: [LIST_A] }]);
  });

  it('a new campaign: the created body carries no A/B field', async () => {
    const calls = fakeFetch((url, init) => (url === '/api/admin/correos/campanas' && init?.method === 'POST' ? { status: 201, body: { id: ID } } : undefined));
    render(<CampaignEditor campaign={null} />);
    fireEvent.change(screen.getByTestId('correos-editor-asunto'), { target: { value: 'Nueva inventada' } });
    writeRich(screen.getByTestId('correos-bloque-texto'), [{ type: 'text', text: 'Un texto inventado.' }]);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const post = calls.find((call) => call.method === 'POST')!.body as Record<string, unknown>;
    expect(Object.keys(post).sort()).toEqual(['blocks', 'listIds', 'previewLine', 'subject']);
  });

  it('switched on and off again before any save: still nothing about A/B is sent', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf()} />);
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    fireEvent.click(toggle);
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'B a medias' } });
    fireEvent.click(toggle);
    expect(screen.queryByTestId('correos-editor-asunto-b')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(Object.keys(patches(calls)[0]).sort()).toEqual(['blocks', 'listIds', 'previewLine', 'subject']);
  });

  it('a campaign that had A/B on and is switched off is saved with abtestOn: false only', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf({ ...AB_FIELDS, blocksB: [{ kind: 'text', body: 'Propio B.' }] })} />);
    expect(screen.getByRole('switch', { name: /Prueba A\/B/ })).toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)).toEqual([{ subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: SAVED, listIds: [LIST_A], abtestOn: false }]);
  });
});

describe('Release 5: a warning under the switch before version B is thrown away', () => {
  const WARNING = 'correos-editor-ab-aviso-eliminar';

  it('the sentence of the warning', () => {
    expect(AB_MESSAGES.removeB).toBe('Al guardar se eliminará la versión B (su asunto y su contenido). Esta acción no se puede deshacer.');
  });

  it('a test stored on and switched off: the warning is shown under the switch, as a notice', () => {
    render(<CampaignEditor campaign={campaignOf(AB_FIELDS)} />);
    expect(screen.queryByTestId(WARNING)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    const warning = screen.getByTestId(WARNING);
    expect(warning).toHaveTextContent(AB_MESSAGES.removeB);
    expect(warning).toHaveAttribute('data-tone', 'warning');
  });

  it('switched on again: the warning is gone', () => {
    render(<CampaignEditor campaign={campaignOf(AB_FIELDS)} />);
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    fireEvent.click(toggle);
    expect(screen.getByTestId(WARNING)).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByTestId(WARNING)).toBeNull();
  });

  it('a campaign that never had a test: no warning, off or switched on and off again', () => {
    render(<CampaignEditor campaign={campaignOf()} />);
    expect(screen.queryByTestId(WARNING)).toBeNull();
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(screen.queryByTestId(WARNING)).toBeNull();
  });

  it('a new campaign: no warning', () => {
    render(<CampaignEditor campaign={null} />);
    expect(screen.queryByTestId(WARNING)).toBeNull();
  });

  it('after the switch-off is saved, the test is no longer stored: the warning goes', async () => {
    fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));
    render(<CampaignEditor campaign={campaignOf(AB_FIELDS)} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    expect(screen.getByTestId(WARNING)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(screen.queryByTestId(WARNING)).toBeNull();
  });
});

describe('A2: on, version B’s fields, the defaults and its own content', () => {
  it('defaults 10 and 4, and one sentence with the numbers chosen', () => {
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    expect(screen.getByTestId('correos-editor-ab-porcentaje')).toHaveValue('10');
    expect(screen.getByTestId('correos-editor-ab-espera')).toHaveValue('4');
    expect(screen.getByTestId('correos-editor-ab-plan')).toHaveTextContent(
      'El 10 % recibe la versión A y otro 10 % la versión B. 4 horas después del último correo de prueba, la versión con más clics se envía sola al resto.'
    );
    fireEvent.change(screen.getByTestId('correos-editor-ab-porcentaje'), { target: { value: '25' } });
    fireEvent.change(screen.getByTestId('correos-editor-ab-espera'), { target: { value: '1' } });
    expect(screen.getByTestId('correos-editor-ab-plan')).toHaveTextContent('El 25 % recibe la versión A y otro 25 % la versión B. 1 hora después');
    expect(screen.getByTestId('correos-editor-ab-mismo')).toBeChecked();
  });

  it('subject B is required: the form says so beside it and sends nothing', async () => {
    const calls = fakeFetch(() => ({ status: 200, body: { ok: true } }));
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    expect(screen.getByTestId('correos-editor-asunto-b')).toHaveAccessibleDescription(expect.stringContaining('Escribe el asunto de la versión B'));
    expect(saving(calls)).toHaveLength(0);
  });

  it('a share or a wait out of range is refused by the form, nothing sent', async () => {
    const calls = fakeFetch(() => ({ status: 200, body: { ok: true } }));
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'B' } });
    for (const [share, wait] of [['0', '4'], ['51', '4'], ['2,5', '4'], ['10', '0'], ['10', '73'], ['10', '']]) {
      fireEvent.change(screen.getByTestId('correos-editor-ab-porcentaje'), { target: { value: share } });
      fireEvent.change(screen.getByTestId('correos-editor-ab-espera'), { target: { value: wait } });
      fireEvent.click(screen.getByTestId('correos-editor-guardar'));
      await screen.findByText('No se guardó.');
    }
    expect(saving(calls)).toHaveLength(0);
  });

  it('own content starts as a copy of A’s blocks, then differs; the same block editor', async () => {
    const calls = fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));
    render(<CampaignEditor campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'Asunto B inventado' } });
    fireEvent.click(screen.getByTestId('correos-editor-ab-propio'));
    const bSection = screen.getByTestId('correos-editor-bloques-b');
    expect(within(bSection).getAllByTestId('correos-b-bloque').map((card) => card.getAttribute('data-kind'))).toEqual(['text', 'button']);
    // Release 8 (changed on purpose): the rich editor shows the copy formatted (bold, no symbols).
    expect(within(bSection).getByTestId('correos-b-bloque-texto')).toHaveTextContent('El texto A inventado.');
    // A later change to A does not reach B.
    writeRich(screen.getByTestId('correos-bloque-texto'), [{ type: 'text', text: 'A cambió después.' }]);
    expect(within(bSection).getByTestId('correos-b-bloque-texto')).toHaveTextContent('El texto A inventado.');
    // B is edited with the same editor: moved, changed.
    writeRich(within(bSection).getByTestId('correos-b-bloque-texto'), [
      { type: 'text', text: 'El texto ' },
      { type: 'text', text: 'B', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' propio.' },
    ]);
    fireEvent.click(within(bSection).getByRole('button', { name: 'Bajar el bloque 1 de la versión B' }));
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)).toEqual([
      {
        subject: 'Asunto A inventado',
        previewLine: 'Línea A',
        blocks: [{ kind: 'text', title: 'Hola A', body: stringToRich('A cambió después.') }, BLOCKS[1]],
        listIds: [LIST_A],
        abtestOn: true,
        subjectB: 'Asunto B inventado',
        previewLineB: '',
        blocksB: [BLOCKS[1], { kind: 'text', title: 'Hola A', body: stringToRich('El texto **B** propio.') }],
        abtestShare: 10,
        abtestWaitHours: 4,
      },
    ]);
  });

  it('back to «the same content» asks once, then sends blocksB: null', async () => {
    const calls = fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));
    render(<CampaignEditor campaign={campaignOf({ ...AB_FIELDS, blocksB: [{ kind: 'text', body: 'Propio B.' }] })} />);
    expect(screen.getByTestId('correos-editor-ab-propio')).toBeChecked();
    fireEvent.click(screen.getByTestId('correos-editor-ab-mismo'));
    expect(await screen.findByText('¿Usar el mismo contenido que la versión A?')).toBeInTheDocument();
    // Kept: nothing changes.
    fireEvent.click(screen.getByTestId('correos-editor-confirmar-cancel'));
    await waitFor(() => expect(screen.getByTestId('correos-editor-ab-propio')).toBeChecked());
    expect(screen.getByTestId('correos-editor-bloques-b')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-editor-ab-mismo'));
    fireEvent.click(await screen.findByTestId('correos-editor-confirmar-confirm'));
    await waitFor(() => expect(screen.queryByTestId('correos-editor-bloques-b')).toBeNull());
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)[0]).toMatchObject({ abtestOn: true, subjectB: 'Asunto B inventado', previewLineB: 'Línea B', blocksB: null, abtestShare: 10, abtestWaitHours: 4 });
  });

  it('the server’s 422 is shown beside version B’s fields, its 409 as it comes', async () => {
    const errors = [
      CAMPAIGN_MESSAGES.abtestSubjectB,
      CAMPAIGN_MESSAGES.abtestShareInvalid,
      CAMPAIGN_MESSAGES.abtestWaitInvalid,
      `${CAMPAIGN_MESSAGES.abtestBlocksBPrefix}El bloque 1 (texto) no tiene texto.`,
    ];
    const sorted = sortRefusals([...errors, CAMPAIGN_MESSAGES.abtestPreviewLineBInvalid, 'El correo necesita un asunto.']);
    expect(sorted.subjectB).toBe(CAMPAIGN_MESSAGES.abtestSubjectB);
    expect(sorted.previewLineB).toBe(CAMPAIGN_MESSAGES.abtestPreviewLineBInvalid);
    expect(sorted.share).toBe(CAMPAIGN_MESSAGES.abtestShareInvalid);
    expect(sorted.wait).toBe(CAMPAIGN_MESSAGES.abtestWaitInvalid);
    expect(sorted.blocksB?.[0]).toEqual({ body: errors[3] });
    expect(sorted.subject).toBe('El correo necesita un asunto.');
    expect(sorted.blocks).toEqual({});

    let answer: { status: number; body: unknown } = { status: 422, body: { error: errors[0], errors } };
    fakeFetch(() => answer);
    render(<CampaignEditor campaign={campaignOf({ ...AB_FIELDS, blocksB: [{ kind: 'text', body: 'x' }] })} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('No se guardó.');
    expect(screen.getByTestId('correos-editor-asunto-b')).toHaveAccessibleDescription(expect.stringContaining(CAMPAIGN_MESSAGES.abtestSubjectB));
    expect(screen.getByTestId('correos-editor-ab-porcentaje')).toHaveAccessibleDescription(expect.stringContaining(CAMPAIGN_MESSAGES.abtestShareInvalid));
    expect(screen.getByTestId('correos-editor-ab-espera')).toHaveAccessibleDescription(expect.stringContaining(CAMPAIGN_MESSAGES.abtestWaitInvalid));
    expect(screen.getByTestId('correos-b-bloque-texto')).toHaveAccessibleDescription(expect.stringContaining('no tiene texto'));
    expect(screen.getByTestId('correos-bloque-texto')).not.toHaveAccessibleDescription(expect.stringContaining('no tiene texto'));

    answer = { status: 409, body: { error: CAMPAIGN_MESSAGES.abtestLocked } };
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent(CAMPAIGN_MESSAGES.abtestLocked));
  });

  it('read-only (a started campaign): the A/B settings in words, no control', () => {
    render(<CampaignEditor campaign={campaignOf({ ...AB_FIELDS, abtestShare: 15, abtestWaitHours: 6, blocksB: [{ kind: 'text', body: 'Propio B.' }], state: 'sending', editable: false })} />);
    const box = screen.getByTestId('correos-editor-ab-solo-lectura');
    expect(box).toHaveTextContent('Asunto B inventado');
    expect(box).toHaveTextContent('Contenido propio para la versión B');
    expect(box).toHaveTextContent('15 %');
    expect(box).toHaveTextContent(abtestPlanSentence(15, 6));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByTestId('correos-editor-ab-porcentaje')).toBeNull();
    // Release 8 (changed on purpose): the rich editor's surface cannot be written in and says so.
    expect(screen.getByTestId('correos-b-bloque-texto')).toHaveAttribute('contenteditable', 'false');
    expect(screen.getByTestId('correos-b-bloque-texto')).toHaveAttribute('aria-readonly', 'true');
    expect(screen.queryByTestId('correos-b-agregar-texto')).toBeNull();
  });

  it('read-only without A/B: nothing about it is shown', () => {
    render(<CampaignEditor campaign={campaignOf({ state: 'sent', editable: false })} />);
    expect(screen.queryByTestId('correos-editor-ab-solo-lectura')).toBeNull();
    expect(screen.queryByText(/Prueba A\/B/)).toBeNull();
  });
});

describe('A scheduled campaign without A/B cannot get one in the editor', () => {
  const saveOk = () => fakeFetch((url, init) => (url === CAMPAIGN_URL && init?.method === 'PATCH' ? { status: 200, body: { ok: true } } : undefined));
  const SCHEDULED: Partial<CampaignDetail> = { state: 'scheduled', scheduled_at: '2026-12-10T12:00:00Z' };

  it('scheduled, A/B off: the switch is disabled and says why; a forced save sends no request', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf({ ...SCHEDULED })} />);
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
    expect(screen.getByTestId('correos-editor-ab-programada')).toHaveTextContent(AB_MESSAGES.scheduledNoAdd);
    expect(toggle).toHaveAccessibleDescription(expect.stringContaining(AB_MESSAGES.scheduledNoAdd));
    expect(screen.queryByTestId('correos-editor-asunto-b')).toBeNull();

    // A page opened while the campaign was a draft, with A/B turned on, and then given the scheduled campaign:
    // its save is refused by the form itself, and nothing reaches the route.
    cleanup();
    const stale = render(<CampaignEditor key="same" campaign={campaignOf()} />);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'B inventado' } });
    stale.rerender(<CampaignEditor key="same" campaign={campaignOf({ ...SCHEDULED })} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent(AB_MESSAGES.scheduledNoAdd));
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('No se guardó.');
    // While it is on there, it can still be turned off (but not on again).
    const onToggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    expect(onToggle).toBeEnabled();
    fireEvent.click(onToggle);
    expect(screen.getByRole('switch', { name: /Prueba A\/B/ })).toBeDisabled();
    expect(saving(calls)).toHaveLength(0);
  });

  it('scheduled, A/B off: saving the content without A/B still works as today', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf({ ...SCHEDULED })} />);
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)).toEqual([{ subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: SAVED, listIds: [LIST_A] }]);
  });

  it('scheduled, A/B on: version B can still be edited, and the test turned off', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf({ ...SCHEDULED, ...AB_FIELDS })} />);
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    expect(toggle).toBeEnabled();
    expect(toggle).toBeChecked();
    expect(screen.queryByTestId('correos-editor-ab-programada')).toBeNull();
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'Asunto B cambiado' } });
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)[0]).toMatchObject({ abtestOn: true, subjectB: 'Asunto B cambiado' });

    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    // Switched off but not saved yet: it can still be switched on again.
    expect(screen.getByRole('switch', { name: /Prueba A\/B/ })).toBeEnabled();
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]).toEqual({ subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: SAVED, listIds: [LIST_A], abtestOn: false });
  });

  it('the server keeps the same sentence as the screens (the kit holds its own copy)', () => {
    expect(CAMPAIGN_MESSAGES.abtestScheduledNoAdd).toBe(AB_MESSAGES.scheduledNoAdd);
  });

  it('the page still holds the draft, the campaign was scheduled elsewhere: the server\'s 409 sentence, no success, then the switch is locked', async () => {
    let current = campaignOf();
    const calls = fakeFetch((url, init) => {
      const method = init?.method ?? 'GET';
      if (url === CAMPAIGN_URL && method === 'GET') return { status: 200, body: { campaign: current } };
      if (url === CAMPAIGN_URL && method === 'PATCH') return { status: 409, body: { error: CAMPAIGN_MESSAGES.abtestScheduledNoAdd } };
      return undefined;
    });
    render(<CorreosCampanaContenido />);
    const toggle = await screen.findByRole('switch', { name: /Prueba A\/B/ });
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'B inventado' } });
    // Another tab schedules it now; this page does not know.
    current = campaignOf({ ...SCHEDULED });
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await waitFor(() => expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent(AB_MESSAGES.scheduledNoAdd));
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent('No se guardó.');
    expect(screen.queryByText('Cambios guardados.')).toBeNull();
    expect(patches(calls)).toHaveLength(1);
    // The fresh state is read: the switch says why, and once turned off it cannot be turned on again.
    await screen.findByTestId('correos-editor-ab-programada');
    expect(screen.getByTestId('correos-editor-resultado')).toHaveTextContent(AB_MESSAGES.scheduledNoAdd);
    fireEvent.click(screen.getByRole('switch', { name: /Prueba A\/B/ }));
    expect(screen.getByRole('switch', { name: /Prueba A\/B/ })).toBeDisabled();
    expect(calls.filter((call) => call.method === 'GET' && call.url === CAMPAIGN_URL)).toHaveLength(2);
  });

  it('a draft: unchanged, the switch is free and nothing is said about a schedule', async () => {
    const calls = saveOk();
    render(<CampaignEditor campaign={campaignOf()} />);
    const toggle = screen.getByRole('switch', { name: /Prueba A\/B/ });
    expect(toggle).toBeEnabled();
    expect(screen.queryByTestId('correos-editor-ab-programada')).toBeNull();
    fireEvent.click(toggle);
    fireEvent.change(screen.getByTestId('correos-editor-asunto-b'), { target: { value: 'B inventado' } });
    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    expect(patches(calls)[0]).toMatchObject({ abtestOn: true, subjectB: 'B inventado' });
  });
});

// ---------------------------------------------------------------------------------------------------------

function envioRoutes(
  people: number | (() => number | Promise<number>),
  initial: CampaignDetail,
  options: { startAnswer?: Answer | (() => Answer); scheduleAnswer?: Answer } = {}
) {
  let current = initial;
  const count = async () => (typeof people === 'function' ? people() : people);
  const calls = fakeFetch(async (url, init) => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    const method = init?.method ?? 'GET';
    if (url === CAMPAIGN_URL && method === 'GET') return { status: 200, body: { campaign: current } };
    if (url === CAMPAIGN_URL && method === 'PATCH') {
      current = { ...current, target_list_ids: body.listIds, ...(body.abtestOn === false ? { abtestOn: false, subjectB: null, previewLineB: null, blocksB: null } : {}) };
      return { status: 200, body: { ok: true } };
    }
    if (url === '/api/admin/correos/listas') return { status: 200, body: { lists: [{ id: LIST_A, name: 'Lista inventada A', archived_at: null }] } };
    if (url === '/api/admin/correos/campanas/destinatarios') return { status: 200, body: { people: await count() } };
    if (url === `${CAMPAIGN_URL}/enviar`) return (typeof options.startAnswer === 'function' ? options.startAnswer() : options.startAnswer) ?? { status: 200, body: { ok: true, people: await count(), already: false } };
    if (url === `${CAMPAIGN_URL}/programar`) return options.scheduleAnswer ?? { status: 200, body: { ok: true } };
    return undefined;
  });
  return calls;
}

async function openConfirmStep() {
  await screen.findByText('Lista inventada A');
  await waitFor(() => expect(screen.getByTestId('correos-envio-continuar')).toBeEnabled());
  fireEvent.click(screen.getByTestId('correos-envio-continuar'));
  await screen.findByTestId('correos-envio-numero');
  await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).not.toHaveTextContent('Contando'));
}

describe('A4: people per version and the size hint, before sending or scheduling', () => {
  it('the rule of the database: greatest(1, floor(N × share / 100)) per version, the rest the remainder', () => {
    expect(abtestGroups(12000, 10)).toEqual({ perVersion: 1200, rest: 9600 });
    expect(abtestGroups(30, 10)).toEqual({ perVersion: 3, rest: 24 });
    expect(abtestGroups(2, 10)).toEqual({ perVersion: 1, rest: 0 });
    expect(abtestGroups(3, 50)).toEqual({ perVersion: 1, rest: 1 });
    expect(abtestGroups(100, 50)).toEqual({ perVersion: 50, rest: 0 });
    expect(abtestGroups(1, 10)).toBeNull();
    expect(abtestGroups(0, 10)).toBeNull();
  });

  it('the hint at 999 people per version, and not at 1,000', () => {
    expect(abtestSizeHint(999)).toBe('Con 999 personas por versión, el resultado de la prueba será solo una orientación.');
    expect(abtestSizeHint(120)).toBe('Con 120 personas por versión, el resultado de la prueba será solo una orientación.');
    expect(abtestSizeHint(1000)).toBeNull();
  });

  it('the send step says how many get A, B and the winner, and warns; it blocks nothing', async () => {
    const calls = envioRoutes(30, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-ab-grupos')).toHaveTextContent('3 personas reciben la versión A, 3 personas la versión B y 24 personas esperan la versión ganadora.');
    expect(screen.getByTestId('correos-envio-ab-orientacion')).toHaveTextContent('Con 3 personas por versión, el resultado de la prueba será solo una orientación.');
    expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled();
    expect(screen.getByTestId('correos-envio-modo-programar')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    // The lists' save of the send step writes nothing about A/B (release 3's body).
    expect(Object.keys(patches(calls)[0]).sort()).toEqual(['blocks', 'listIds', 'previewLine', 'subject']);
  });

  it('20,000 people at 10 %: 2,000 per version, no hint', async () => {
    envioRoutes(20000, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-ab-grupos')).toHaveTextContent('2.000 personas reciben la versión A, 2.000 personas la versión B y 16.000 personas esperan');
    expect(screen.queryByTestId('correos-envio-ab-orientacion')).toBeNull();
  });

  it('each verb agrees with its own number: one person, several, and mixed', () => {
    expect(abtestGroupsSentence(1, 1)).toBe('Prueba A/B: 1 persona recibe la versión A, 1 persona la versión B y 1 persona espera la versión ganadora.');
    expect(abtestGroupsSentence(8, 24)).toBe('Prueba A/B: 8 personas reciben la versión A, 8 personas la versión B y 24 personas esperan la versión ganadora.');
    expect(abtestGroupsSentence(1, 5)).toBe('Prueba A/B: 1 persona recibe la versión A, 1 persona la versión B y 5 personas esperan la versión ganadora.');
    expect(abtestGroupsSentence(4, 1)).toBe('Prueba A/B: 4 personas reciben la versión A, 4 personas la versión B y 1 persona espera la versión ganadora.');
    expect(abtestGroupsSentence(1, 0)).toBe('Prueba A/B: 1 persona recibe la versión A, 1 persona la versión B y 0 personas esperan la versión ganadora.');
  });

  it('the send step with one person per version and one waiting says «recibe» and «espera»', async () => {
    envioRoutes(3, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-ab-grupos')).toHaveTextContent(
      'Prueba A/B: 1 persona recibe la versión A, 1 persona la versión B y 1 persona espera la versión ganadora.'
    );
  });

  it('the send step with one person per version and five waiting says «recibe» and «esperan»', async () => {
    envioRoutes(7, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-ab-grupos')).toHaveTextContent(
      'Prueba A/B: 1 persona recibe la versión A, 1 persona la versión B y 5 personas esperan la versión ganadora.'
    );
  });

  it('without A/B the send step says nothing about it', async () => {
    envioRoutes(30, campaignOf());
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.queryByTestId('correos-envio-ab')).toBeNull();
    expect(screen.queryByTestId('correos-envio-ab-pequena')).toBeNull();
  });
});

describe('A5: an audience too small for A/B: no send, no schedule, the offer to send without it', () => {
  it('one person is too small; two are not', () => {
    expect(abtestTooSmall(1)).toBe(true);
    expect(abtestTooSmall(2)).toBe(false);
    expect(abtestTooSmall(0)).toBe(false);
    expect(abtestTooSmall(null)).toBe(false);
  });

  it('the message; neither «Enviar ahora» nor «Programar»; «Enviar sin prueba A/B» asks once, saves abtestOn: false and comes back to the usual step', async () => {
    const calls = envioRoutes(1, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-ab-pequena')).toHaveTextContent('Estas listas tienen muy pocas personas para una prueba A/B.');
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(screen.queryByTestId('correos-envio-modo-programar')).toBeNull();
    expect(screen.queryByTestId('correos-envio-fecha')).toBeNull();

    fireEvent.click(screen.getByTestId('correos-envio-sin-ab'));
    expect(await screen.findByText('¿Enviar sin prueba A/B?')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await screen.findByTestId('correos-envio-enviar');
    expect(screen.queryByTestId('correos-envio-ab-pequena')).toBeNull();
    expect(screen.getByTestId('correos-envio-modo-programar')).toBeInTheDocument();
    const saves = patches(calls);
    expect(saves[saves.length - 1]).toEqual({ subject: 'Asunto A inventado', previewLine: 'Línea A', blocks: BLOCKS, listIds: [LIST_A], abtestOn: false });
    // Nothing was sent or scheduled meanwhile.
    expect(calls.some((call) => call.url.endsWith('/enviar') || call.url.endsWith('/programar'))).toBe(false);

    // The usual step asks as today, once the people have been counted again.
    await waitFor(() => expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled());
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 1 persona?')).toBeInTheDocument();
  });

  it('declining the question changes nothing', async () => {
    const calls = envioRoutes(1, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    fireEvent.click(screen.getByTestId('correos-envio-sin-ab'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-cancel'));
    await waitFor(() => expect(screen.queryByText('¿Enviar sin prueba A/B?')).toBeNull());
    expect(patches(calls).some((body) => 'abtestOn' in body)).toBe(false);
    expect(screen.getByTestId('correos-envio-ab-pequena')).toBeInTheDocument();
  });

  it('the server’s ab_too_small to «Enviar ahora» shows the same message and the same offer', async () => {
    const calls = envioRoutes(30, campaignOf({ ...AB_FIELDS }), {
      startAnswer: { status: 422, body: { error: CAMPAIGN_MESSAGES.abTooSmall, code: 'ab_too_small' } },
    });
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    expect(await screen.findByTestId('correos-envio-ab-pequena')).toHaveTextContent('Estas listas tienen muy pocas personas para una prueba A/B.');
    expect(screen.getByTestId('correos-envio-sin-ab')).toBeInTheDocument();
    expect(screen.queryByTestId('correos-envio-enviar')).toBeNull();
    expect(screen.queryByTestId('correos-envio-modo-programar')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    expect(calls.filter((call) => call.url.endsWith('/programar'))).toHaveLength(0);
  });

  it('after the server’s ab_too_small, «Enviar sin prueba A/B» counts again and only the new number can be confirmed', async () => {
    // 30 people when the step opens; the audience then shrinks to one.
    let now = 30;
    let release: () => void = () => undefined;
    let held = false;
    let starts = 0;
    const calls = envioRoutes(
      () => (held ? new Promise<number>((resolve) => (release = () => resolve(now))) : now),
      campaignOf({ ...AB_FIELDS }),
      // The first start is refused as too small; once A/B is removed, the start goes through.
      { startAnswer: () => (starts++ === 0 ? { status: 422, body: { error: CAMPAIGN_MESSAGES.abTooSmall, code: 'ab_too_small' } } : undefined) }
    );
    const counts = () => calls.filter((call) => call.url === '/api/admin/correos/campanas/destinatarios');
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 30 personas.');
    expect(counts()).toHaveLength(1);
    now = 1;
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 30 personas?')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await screen.findByTestId('correos-envio-ab-pequena');
    // The refusal itself already throws the 30 away and counts again.
    await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 1 persona.'));
    expect(counts()).toHaveLength(2);

    held = true;
    fireEvent.click(screen.getByTestId('correos-envio-sin-ab'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    // While the new count is not there, nothing can be sent or scheduled.
    await waitFor(() => expect(counts()).toHaveLength(3));
    expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Contando a las personas…');
    expect(screen.getByTestId('correos-envio-enviar')).toBeDisabled();
    expect(counts()[2].body).toEqual({ listIds: [LIST_A] });
    held = false;
    release();
    await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 1 persona.'));
    await waitFor(() => expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled());

    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText('¿Enviar ahora a 1 persona?')).toBeInTheDocument();
    expect(screen.queryByText('¿Enviar ahora a 30 personas?')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/correos/campanas/${ID}/progreso`));
    // Two send requests: the refused one and the one confirmed with the new number; none after a stale count.
    const sends = calls.filter((call) => call.url.endsWith('/enviar'));
    expect(sends).toHaveLength(2);
    expect(sends.every((call) => JSON.stringify(call.body) === JSON.stringify({ listIds: [LIST_A] }))).toBe(true);
    expect(calls.findIndex((call) => call === sends[1])).toBeGreaterThan(calls.indexOf(counts()[2]));
  });

  it('a refusal of «Programar» that is not about the time counts the people again', async () => {
    let now = 30;
    const calls = envioRoutes(() => now, campaignOf(), {
      scheduleAnswer: { status: 422, body: { error: CAMPAIGN_MESSAGES.nobody } },
    });
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
    fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2099-01-02' } });
    fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:00' } });
    now = 0;
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(screen.getByTestId('correos-envio-resultado')).toHaveTextContent(CAMPAIGN_MESSAGES.nobody));
    await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 0 personas.'));
    expect(screen.getByTestId('correos-envio-enviar')).toBeDisabled();
    expect(calls.filter((call) => call.url === '/api/admin/correos/campanas/destinatarios')).toHaveLength(2);
  });
});

describe('the send step after a refusal: locked while the campaign is read again; a stale confirmation sends nothing', () => {
  /** The send step's routes, with the campaign read (GET) held on demand. */
  function heldRoutes(people: () => number, initial: CampaignDetail, answers: { start?: Answer; schedule?: Answer } = {}) {
    let hold = false;
    let open: () => void = () => undefined;
    const calls = fakeFetch(async (url, init) => {
      const method = init?.method ?? 'GET';
      if (url === CAMPAIGN_URL && method === 'GET') {
        if (hold) await new Promise<void>((resolve) => (open = resolve));
        return { status: 200, body: { campaign: initial } };
      }
      if (url === CAMPAIGN_URL && method === 'PATCH') return { status: 200, body: { ok: true } };
      if (url === '/api/admin/correos/listas') return { status: 200, body: { lists: [{ id: LIST_A, name: 'Lista inventada A', archived_at: null }] } };
      if (url === '/api/admin/correos/campanas/destinatarios') return { status: 200, body: { people: people() } };
      if (url === `${CAMPAIGN_URL}/enviar`) return answers.start ?? { status: 200, body: { ok: true, people: people(), already: false } };
      if (url === `${CAMPAIGN_URL}/programar`) return answers.schedule ?? { status: 200, body: { ok: true } };
      return undefined;
    });
    return {
      calls,
      holdReads: () => {
        hold = true;
      },
      release: () => {
        hold = false;
        open();
      },
    };
  }
  const requests = (calls: { url: string; method: string }[]) => calls.filter((call) => call.method !== 'GET').length;

  it.each([
    ['«Enviar ahora» refused (not startable)', 'now', { start: { status: 409, body: { error: CAMPAIGN_MESSAGES.notStartable, code: 'not_startable' } } }],
    ['«Enviar ahora» refused as too small for A/B', 'now', { start: { status: 422, body: { error: CAMPAIGN_MESSAGES.abTooSmall, code: 'ab_too_small' } } }],
    ['«Programar» refused (nobody left)', 'later', { schedule: { status: 422, body: { error: CAMPAIGN_MESSAGES.nobody } } }],
  ] as const)('%s: every button stays disabled until the read has ended, and no request can start', async (_name, mode, answers) => {
    const routes = heldRoutes(() => 30, campaignOf({ ...AB_FIELDS }), answers);
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    if (mode === 'later') {
      fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
      fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2099-01-02' } });
      fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:00' } });
    }
    routes.holdReads();
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    fireEvent.click(await screen.findByTestId('correos-envio-confirmar-confirm'));
    await screen.findByTestId('correos-envio-resultado');
    const before = requests(routes.calls);
    await waitFor(() => expect(routes.calls.filter((call) => call.method === 'GET' && call.url === CAMPAIGN_URL).length).toBeGreaterThanOrEqual(4));
    // The read of countAgain is pending: nothing on the screen can start anything.
    for (const id of ['correos-envio-enviar', 'correos-envio-volver', 'correos-envio-sin-ab', 'correos-envio-continuar']) {
      const button = screen.queryByTestId(id);
      if (button) {
        expect(button).toBeDisabled();
        fireEvent.click(button);
      }
    }
    expect(screen.queryByTestId('correos-envio-confirmar-confirm')).toBeNull();
    expect(screen.queryByTestId('correos-envio-continuar')).toBeNull();
    expect(requests(routes.calls)).toBe(before);
    // Once the read has ended, the people are counted again and the screen is free again.
    routes.release();
    await waitFor(() => expect(screen.getByTestId('correos-envio-volver')).toBeEnabled());
    await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 30 personas.'));
    expect(routes.calls.filter((call) => call.url === '/api/admin/correos/campanas/destinatarios')).toHaveLength(2);
  });

  it.each([
    ['«Enviar ahora»', 'now', '¿Enviar ahora a 30 personas?', 'No se envió.'],
    ['«Programar»', 'later', '¿Programar el envío', 'No se programó.'],
  ] as const)('%s confirmed after the number changed under the open question: no request, the warning', async (_name, mode, question, title) => {
    let now = 30;
    const routes = heldRoutes(() => now, campaignOf({ ...AB_FIELDS }));
    render(<CorreosCampanaEnvio />);
    await openConfirmStep();
    if (mode === 'later') {
      fireEvent.click(screen.getByTestId('correos-envio-modo-programar'));
      fireEvent.change(screen.getByTestId('correos-envio-fecha'), { target: { value: '2099-01-02' } });
      fireEvent.change(screen.getByTestId('correos-envio-hora'), { target: { value: '10:00' } });
    }
    fireEvent.click(screen.getByTestId('correos-envio-enviar'));
    expect(await screen.findByText(new RegExp(question.replace(/[?¿]/g, '.')))).toBeInTheDocument();
    // Under the open question, the step is opened again and counts a different number.
    now = 25;
    fireEvent.click(screen.getByTestId('correos-envio-volver'));
    fireEvent.click(await screen.findByTestId('correos-envio-continuar'));
    await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).toHaveTextContent('Se enviará a 25 personas.'));
    fireEvent.click(screen.getByTestId('correos-envio-confirmar-confirm'));
    await waitFor(() => expect(screen.getByTestId('correos-envio-resultado')).toHaveTextContent('La cantidad de personas cambió. Revisa el número y confirma de nuevo.'));
    expect(screen.getByTestId('correos-envio-resultado')).toHaveTextContent(title);
    expect(routes.calls.filter((call) => call.url.endsWith('/enviar') || call.url.endsWith('/programar'))).toHaveLength(0);
    expect(router.push).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('A6: preview and test send of version A and version B', () => {
  function previewRoutes() {
    return fakeFetch((url, init) => {
      if (url === CAMPAIGN_URL) return { status: 200, body: { campaign: campaignOf({ ...AB_FIELDS }) } };
      if (url === `${CAMPAIGN_URL}/vista-previa`) return { status: 200, body: { subject: 'Asunto A inventado', html: '<p>A</p>' } };
      if (url === `${CAMPAIGN_URL}/vista-previa?version=B`) return { status: 200, body: { subject: 'Asunto B inventado', html: '<p>B</p>' } };
      if (url === `${CAMPAIGN_URL}/prueba` && init?.method === 'POST') return { status: 200, body: { status: 'sent', to: 'admin.inventado@example.test' } };
      return undefined;
    });
  }

  it('the choice switches the preview to ?version=B and the test sends {version: "B"}; the confirmation names it', async () => {
    const calls = previewRoutes();
    render(<CorreosCampanaVistaPrevia viewer={VIEWER} />);
    expect(await screen.findByTestId('correos-campana-preview-asunto')).toHaveTextContent('Asunto A inventado');
    fireEvent.click(screen.getByTestId('correos-campana-version-b'));
    await waitFor(() => expect(screen.getByTestId('correos-campana-preview-asunto')).toHaveTextContent('Asunto B inventado'));
    expect(screen.getByTestId('correos-campana-version-b')).toHaveAttribute('aria-pressed', 'true');
    const button = screen.getByTestId('correos-campana-prueba');
    expect(button).toHaveTextContent('Enviar una prueba de la versión B');
    fireEvent.click(button);
    const notice = await screen.findByTestId('correos-campana-prueba-resultado');
    expect(notice).toHaveTextContent('Prueba de la versión B enviada.');
    expect(notice).toHaveTextContent('Enviamos la versión B a admin.inventado@example.test.');
    const test = calls.find((call) => call.url.endsWith('/prueba'));
    expect(test?.body).toEqual({ version: 'B' });
  });

  it('version A is sent as {version: "A"} and named', async () => {
    const calls = previewRoutes();
    render(<CorreosCampanaVistaPrevia viewer={VIEWER} />);
    await screen.findByTestId('correos-campana-preview-asunto');
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    expect(await screen.findByTestId('correos-campana-prueba-resultado')).toHaveTextContent('Prueba de la versión A enviada.');
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toEqual({ version: 'A' });
  });

  it('without A/B: no choice, the preview and the test as in release 3', async () => {
    const calls = fakeFetch((url, init) => {
      if (url === CAMPAIGN_URL) return { status: 200, body: { campaign: campaignOf() } };
      if (url === `${CAMPAIGN_URL}/vista-previa`) return { status: 200, body: { subject: 'Asunto A inventado', html: '<p>A</p>' } };
      if (url === `${CAMPAIGN_URL}/prueba` && init?.method === 'POST') return { status: 200, body: { status: 'sent', to: 'admin.inventado@example.test' } };
      return undefined;
    });
    render(<CorreosCampanaVistaPrevia viewer={VIEWER} />);
    await screen.findByTestId('correos-campana-preview-asunto');
    expect(screen.queryByTestId('correos-campana-version')).toBeNull();
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    expect(await screen.findByTestId('correos-campana-prueba-resultado')).toHaveTextContent('Prueba enviada.');
    expect(calls.filter((call) => call.url.includes('vista-previa')).map((call) => call.url)).toEqual([`${CAMPAIGN_URL}/vista-previa`]);
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toBeUndefined();
  });

  it('release 10 (P15): version B to a typed address sends {version: "B", to} with the address trimmed', async () => {
    const calls = previewRoutes();
    render(<CorreosCampanaVistaPrevia viewer={VIEWER} />);
    await screen.findByTestId('correos-campana-preview-asunto');
    fireEvent.click(screen.getByTestId('correos-campana-version-b'));
    await waitFor(() => expect(screen.getByTestId('correos-campana-preview-asunto')).toHaveTextContent('Asunto B inventado'));
    fireEvent.change(screen.getByTestId('correos-campana-prueba-destino'), { target: { value: '  otra.persona@example.org ' } });
    fireEvent.click(screen.getByTestId('correos-campana-prueba'));
    await screen.findByTestId('correos-campana-prueba-resultado');
    expect(calls.find((call) => call.url.endsWith('/prueba'))?.body).toEqual({ version: 'B', to: 'otra.persona@example.org' });
    window.localStorage.clear();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('C8: the wait and the hand pick on the progress page', () => {
  const WAITING = abtestOf({ phase: 'waiting', winner: null, decided_how: null, decided_at: null, numbers: null, decision_due_at: '2026-12-03T22:30:00Z', slices: { test_a: TEST_A, test_b: TEST_B, rest: countsOf({ people: 960, waiting: 960 }) } });

  it('the buttons: started, not stopped or closed, no decision', () => {
    const base = { state: 'sending' as const, send_started_at: '2026-12-03T13:00:00Z', abtest: WAITING };
    expect(canPickWinner(base)).toBe(true);
    expect(canPickWinner({ ...base, abtest: abtestOf({ phase: 'testing', winner: null, decided_how: null }) })).toBe(true);
    expect(canPickWinner({ ...base, abtest: abtestOf() })).toBe(false);
    expect(canPickWinner({ ...base, state: 'stopped' })).toBe(false);
    expect(canPickWinner({ ...base, state: 'sent' })).toBe(false);
    expect(canPickWinner({ ...base, state: 'scheduled', send_started_at: null })).toBe(false);
    expect(canPickWinner({ ...base, abtest: undefined })).toBe(false);
  });

  it('each refusal of the route has its own plain sentence', () => {
    expect(pickRefusalSentence('already_decided', 'B')).toBe('Esta prueba ya tiene una versión ganadora: la versión B. No se puede elegir otra.');
    expect(pickRefusalSentence('stopped')).toBe('Esta campaña se detuvo: ya no se elige una versión ganadora.');
    expect(pickRefusalSentence('not_started')).toBe('La versión ganadora se puede elegir solo cuando la campaña ya empezó a enviarse.');
    expect(pickRefusalSentence('closed')).toBe('Esta campaña ya terminó: ya no se elige una versión ganadora.');
    expect(pickRefusalSentence('not_abtest')).toBe('Esta campaña no tiene prueba A/B.');
    expect(pickRefusalSentence('version_invalid')).toBe('Elige la versión A o la versión B.');
    expect(pickRefusalSentence('campaign_not_found')).toBe('No encontramos esa campaña.');
    expect(pickRefusalSentence('otra_cosa')).toBeNull();
  });

  function progressRoutes(first: CampaignReport, pickAnswer: Answer) {
    let report = first;
    return fakeFetch((url, init) => {
      if (url === CAMPAIGN_URL) return { status: 200, body: { campaign: campaignOf({ ...AB_FIELDS, state: report.state, editable: false }) } };
      if (url === `${CAMPAIGN_URL}/informe`) return { status: 200, body: { report } };
      if (url === `${CAMPAIGN_URL}/ganador` && init?.method === 'POST') {
        if (pickAnswer?.status === 200) report = reportOf({ abtest: abtestOf({ decided_how: 'hand', decided_by: PICKER }) });
        return pickAnswer;
      }
      return undefined;
    });
  }

  it('waiting: the phase, when the decision is taken (Chile time), how many wait; picking B asks once, then posts', async () => {
    const calls = progressRoutes(reportOf({ abtest: WAITING }), { status: 200, body: { ok: true, winner: 'B', how: 'hand', rest_released: 960, campaign_state: 'sending' } });
    render(<CorreosCampanaProgreso />);
    expect(await screen.findByTestId('correos-progreso-ab-fase')).toHaveTextContent('La prueba terminó. Se espera el resultado antes de enviar al resto.');
    expect(screen.getByTestId('correos-progreso-ab-decision')).toHaveTextContent(`La versión ganadora se elige sola el ${formatChileDateTime('2026-12-03T22:30:00Z')} (hora de Chile).`);
    expect(screen.getByTestId('correos-progreso-ab-decision')).toHaveTextContent('19:30');
    expect(screen.getByTestId('correos-progreso-ab-resto')).toHaveTextContent('Esperan la versión ganadora: 960 personas.');
    fireEvent.click(screen.getByTestId('correos-progreso-elegir-b'));
    expect(await screen.findByText('La versión B se enviará al resto de las personas. Esta decisión no se puede cambiar.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('correos-progreso-confirmar-confirm'));
    expect(await screen.findByText('Elegiste la versión B.')).toBeInTheDocument();
    expect(calls.find((call) => call.url.endsWith('/ganador'))?.body).toEqual({ version: 'B' });
    // After the decision the buttons are gone.
    await waitFor(() => expect(screen.queryByTestId('correos-progreso-elegir-a')).toBeNull());
    expect(screen.queryByTestId('correos-progreso-elegir-b')).toBeNull();
  });

  it('declined: nothing is posted', async () => {
    const calls = progressRoutes(reportOf({ abtest: WAITING }), { status: 200, body: { ok: true } });
    render(<CorreosCampanaProgreso />);
    fireEvent.click(await screen.findByTestId('correos-progreso-elegir-a'));
    fireEvent.click(await screen.findByTestId('correos-progreso-confirmar-cancel'));
    await waitFor(() => expect(screen.queryByTestId('correos-progreso-confirmar-confirm')).toBeNull());
    expect(calls.some((call) => call.url.endsWith('/ganador'))).toBe(false);
  });

  it('a refusal (already decided) is said in plain words, naming the version that won', async () => {
    progressRoutes(reportOf({ abtest: WAITING }), { status: 409, body: { error: CAMPAIGN_MESSAGES.pickAlreadyDecided, code: 'already_decided', winner: 'A', how: 'clicks' } });
    render(<CorreosCampanaProgreso />);
    fireEvent.click(await screen.findByTestId('correos-progreso-elegir-b'));
    fireEvent.click(await screen.findByTestId('correos-progreso-confirmar-confirm'));
    const notice = await screen.findByTestId('correos-progreso-resultado');
    expect(notice).toHaveTextContent('No se eligió la versión.');
    expect(notice).toHaveTextContent('Esta prueba ya tiene una versión ganadora: la versión A. No se puede elegir otra.');
  });

  it('testing: the test is going out; the buttons are there', async () => {
    progressRoutes(reportOf({ abtest: abtestOf({ phase: 'testing', winner: null, decided_how: null, decided_at: null, numbers: null }) }), undefined);
    render(<CorreosCampanaProgreso />);
    expect(await screen.findByTestId('correos-progreso-ab-fase')).toHaveTextContent('La prueba se está enviando: el 10 % recibe la versión A y otro 10 % la versión B.');
    expect(screen.getByTestId('correos-progreso-elegir-a')).toBeInTheDocument();
  });

  it('decided: which version and why; no buttons', async () => {
    progressRoutes(reportOf(), undefined);
    render(<CorreosCampanaProgreso />);
    expect(await screen.findByTestId('correos-progreso-ab-ganador')).toHaveTextContent('Ganó la versión B: 6,0 % de clics frente a 2,5 %.');
    expect(screen.getByTestId('correos-progreso-ab-fase')).toHaveTextContent('Decidida: el resto recibe la versión B.');
    expect(screen.queryByTestId('correos-progreso-elegir-a')).toBeNull();
  });

  it('stopped without a decision: no winner was chosen; no buttons', async () => {
    progressRoutes(reportOf({ state: 'stopped', abtest: abtestOf({ phase: null, winner: null, decided_how: null, decided_at: null, numbers: null }) }), undefined);
    render(<CorreosCampanaProgreso />);
    expect(await screen.findByTestId('correos-progreso-ab-fase')).toHaveTextContent('no se eligió ninguna');
    expect(screen.queryByTestId('correos-progreso-elegir-a')).toBeNull();
  });

  it('without A/B the page shows nothing about it', async () => {
    fakeFetch((url) => {
      if (url === CAMPAIGN_URL) return { status: 200, body: { campaign: campaignOf({ state: 'sending', editable: false }) } };
      if (url === `${CAMPAIGN_URL}/informe`) return { status: 200, body: { report: reportOf({ abtest: undefined }) } };
      return undefined;
    });
    render(<CorreosCampanaProgreso />);
    await screen.findByTestId('correos-progreso-numeros');
    expect(screen.queryByTestId('correos-progreso-ab')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('E1 to E5: the report side by side', () => {
  function reportRoutes(report: CampaignReport, extra: Record<string, unknown> = {}) {
    return fakeFetch((url) => {
      if (url === CAMPAIGN_URL) return { status: 200, body: { campaign: campaignOf({ ...AB_FIELDS, state: report.state, editable: false }) } };
      if (url === `${CAMPAIGN_URL}/informe`) return { status: 200, body: { report, ...extra } };
      return undefined;
    });
  }

  it('E1: both test groups, each number exactly the route’s, percentages as today’s rows, «aproximado» on opens', async () => {
    reportRoutes(reportOf());
    render(<CorreosCampanaInforme />);
    await screen.findByTestId('correos-informe-ab');
    for (const [prefix, counts] of [['correos-informe-a', TEST_A], ['correos-informe-b', TEST_B]] as const) {
      const expected = groupRows(counts);
      expect(expected.map((row) => row.key)).toEqual(['sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed']);
      for (const row of expected) {
        const line = screen.getByTestId(`${prefix}-${row.key}`);
        expect(within(line).getByTestId('correos-informe-cantidad')).toHaveTextContent(String(row.count));
        expect(within(line).getByTestId('correos-informe-porcentaje')).toHaveTextContent(row.percent);
        const same = reportRows(counts).find((r) => r.key === row.key)!;
        expect(row.percent).toBe(same.percent);
      }
      expect(within(screen.getByTestId(`${prefix}-opened`)).getByText('Aperturas (aproximado)')).toBeInTheDocument();
    }
    expect(within(screen.getByTestId('correos-informe-b-clicked')).getByTestId('correos-informe-cantidad')).toHaveTextContent('7');
    expect(within(screen.getByTestId('correos-informe-a-sent')).getByTestId('correos-informe-porcentaje')).toHaveTextContent('100,0 %');
    expect(screen.getByTestId('correos-informe-version-b')).toHaveTextContent('Ganadora');
    expect(screen.getByTestId('correos-informe-version-a')).not.toHaveTextContent('Ganadora');
  });

  it('E1: a group with nothing sent shows «—», never a division by zero', async () => {
    reportRoutes(reportOf({ abtest: abtestOf({ slices: { test_a: countsOf({ people: 3 }), test_b: TEST_B, rest: REST } }) }));
    render(<CorreosCampanaInforme />);
    await screen.findByTestId('correos-informe-ab');
    expect(within(screen.getByTestId('correos-informe-a-delivered')).getByTestId('correos-informe-porcentaje')).toHaveTextContent('—');
  });

  it('E2: each way of deciding in one sentence', () => {
    expect(winnerSentence(abtestOf())).toBe('Ganó la versión B: 6,0 % de clics frente a 2,5 %.');
    expect(
      winnerSentence(abtestOf({ numbers: { A: { sent: 1000, delivered: 1000, clicked: 29, opened: 300 }, B: { sent: 1000, delivered: 1000, clicked: 41, opened: 310 }, compared: 'clicks' } }))
    ).toBe('Ganó la versión B: 4,1 % de clics frente a 2,9 %.');
    expect(winnerSentence(abtestOf({ winner: 'A', decided_how: 'opens', numbers: { A: { sent: 100, delivered: 100, clicked: 2, opened: 35 }, B: { sent: 100, delivered: 100, clicked: 3, opened: 30 }, compared: 'opens' } }))).toBe(
      'Hubo muy pocos clics para decidir (menos de 10 en cada versión), así que decidieron las aperturas: ganó la versión A, con 35,0 % de aperturas frente a 30,0 %.'
    );
    expect(winnerSentence(abtestOf({ winner: 'A', decided_how: 'tie' }))).toBe('Empate: se envió la versión A.');
    expect(winnerSentence(abtestOf({ winner: 'A', decided_how: 'nothing_to_compare' }))).toBe('No hubo datos para comparar: se envió la versión A.');
    const hand = abtestOf({ decided_how: 'hand', decided_by: PICKER, decided_at: '2026-12-03T20:00:00Z' });
    expect(winnerSentence(hand, 'Ana Inventada')).toBe(`La versión B fue elegida a mano por Ana Inventada, el ${formatChileDateTime('2026-12-03T20:00:00Z')}.`);
    expect(winnerSentence(hand, null)).toBe(`La versión B fue elegida a mano por ${UNKNOWN_PICKER}, el ${formatChileDateTime('2026-12-03T20:00:00Z')}.`);
    expect(winnerSentence(hand, 'alguien@example.test')).toContain(UNKNOWN_PICKER);
    expect(winnerSentence(abtestOf({ winner: null, decided_how: null }))).toBeNull();
  });

  it('E2: without a decision, what is awaited and when; stopped or closed without one, that none was chosen', () => {
    const waiting = abtestOf({ phase: 'waiting', winner: null, decided_how: null, decision_due_at: '2026-12-03T22:30:00Z' });
    expect(noDecisionSentence('sending', waiting)).toBe(`La prueba terminó y se espera el resultado: la versión ganadora se elige el ${formatChileDateTime('2026-12-03T22:30:00Z')} (hora de Chile).`);
    expect(noDecisionSentence('sending', abtestOf({ phase: 'testing', winner: null, decided_how: null }))).toMatch(/se están enviando/);
    expect(noDecisionSentence('stopped', abtestOf({ phase: null, winner: null, decided_how: null }))).toMatch(/no se eligió ninguna/);
    expect(noDecisionSentence('sent', abtestOf({ phase: null, winner: null, decided_how: null }))).toBe('La campaña terminó sin elegir una versión ganadora.');
  });

  it('E2: the hand pick on the page names who picked (from the route), or «una persona administradora»', async () => {
    reportRoutes(reportOf({ abtest: abtestOf({ decided_how: 'hand', decided_by: PICKER }) }), { decided_by_name: 'Ana Inventada' });
    render(<CorreosCampanaInforme />);
    expect(await screen.findByTestId('correos-informe-ab-resultado')).toHaveTextContent('La versión B fue elegida a mano por Ana Inventada, el');
    cleanup();
    reportRoutes(reportOf({ abtest: abtestOf({ decided_how: 'hand', decided_by: PICKER }) }), { decided_by_name: null });
    render(<CorreosCampanaInforme />);
    expect(await screen.findByTestId('correos-informe-ab-resultado')).toHaveTextContent('elegida a mano por una persona administradora');
  });

  it('E3: the hint below 1,000 people per version, not from 1,000; a tie is said so', async () => {
    expect(abtestReportHint(abtestOf())).toBe(AB_REPORT_HINT);
    const big = countsOf({ people: 1000 });
    expect(abtestReportHint(abtestOf({ slices: { test_a: big, test_b: big, rest: REST } }))).toBeNull();
    expect(abtestReportHint(abtestOf({ slices: { test_a: big, test_b: countsOf({ people: 999 }), rest: REST } }))).toBe(AB_REPORT_HINT);

    reportRoutes(reportOf({ state: 'sent', abtest: abtestOf({ winner: 'A', decided_how: 'tie' }) }));
    render(<CorreosCampanaInforme />);
    expect(await screen.findByTestId('correos-informe-ab-resultado')).toHaveTextContent('Empate: se envió la versión A.');
    expect(screen.getByTestId('correos-informe-ab-orientacion')).toHaveTextContent('Con tan pocas personas por versión, este resultado es solo una orientación.');
  });

  it('E4: the rest apart, under the winner; the whole-campaign rows stay and equal the three groups', async () => {
    const report = reportOf();
    reportRoutes(report);
    render(<CorreosCampanaInforme />);
    const rest = await screen.findByTestId('correos-informe-resto');
    expect(rest).toHaveTextContent('Resto de las personas, versión B');
    for (const row of groupRows(REST)) {
      expect(within(screen.getByTestId(`correos-informe-resto-${row.key}`)).getByTestId('correos-informe-cantidad')).toHaveTextContent(String(row.count));
    }
    for (const row of reportRows(report.counts)) {
      const line = screen.getByTestId(`correos-informe-${row.key}`);
      expect(within(line).getByTestId('correos-informe-cantidad')).toHaveTextContent(new Intl.NumberFormat('es-CL').format(row.count));
      const key = row.key as keyof ReportCounts;
      if (typeof TEST_A[key] === 'number') expect(row.count).toBe((TEST_A[key] as number) + (TEST_B[key] as number) + (REST[key] as number));
    }
    expect(screen.getByTestId('correos-informe-total')).toHaveTextContent('Toda la campaña');
  });

  it('E4: before a decision the rest says it waits for the winner', async () => {
    reportRoutes(reportOf({ abtest: abtestOf({ phase: 'waiting', winner: null, decided_how: null, decision_due_at: '2026-12-03T22:30:00Z' }) }));
    render(<CorreosCampanaInforme />);
    expect(await screen.findByTestId('correos-informe-resto')).toHaveTextContent('Resto de las personas (esperan la versión ganadora)');
    expect(screen.getByTestId('correos-informe-ab-resultado')).toHaveTextContent('se espera el resultado');
  });

  it('E5: a report without the abtest key shows nothing of A/B', async () => {
    reportRoutes(reportOf({ abtest: undefined }));
    render(<CorreosCampanaInforme />);
    await screen.findByTestId('correos-informe-sent');
    expect(screen.queryByTestId('correos-informe-ab')).toBeNull();
    expect(screen.queryByTestId('correos-informe-total')).toBeNull();
    expect(screen.queryByText(/versión/i)).toBeNull();
  });
});

describe('the campaigns list: a small «A/B» mark, nothing else', () => {
  it('only on campaigns with abtest_on', async () => {
    const row = (id: string, subject: string, abtest_on: boolean) => ({
      id,
      subject,
      state: 'draft',
      target_list_ids: [],
      scheduled_at: null,
      send_started_at: null,
      completed_at: null,
      stopped_at: null,
      cancelled_at: null,
      cancel_reason: null,
      created_at: '2026-12-03T12:00:00Z',
      updated_at: '2026-12-03T12:00:00Z',
      abtest_on,
      abtest_winner: null,
    });
    fakeFetch((url) =>
      url.startsWith('/api/admin/correos/campanas?page=')
        ? { status: 200, body: { campaigns: [row(ID, 'Con prueba inventada', true), row(LIST_A, 'Sin prueba inventada', false)], page: 1, pageSize: 50, total: 2 } }
        : undefined
    );
    render(<CorreosCampanas />);
    const rows = await screen.findAllByTestId('correos-campana-fila');
    expect(within(rows[0]).getByTestId('correos-campana-fila-ab')).toHaveTextContent('A/B');
    expect(within(rows[1]).queryByTestId('correos-campana-fila-ab')).toBeNull();
  });
});
