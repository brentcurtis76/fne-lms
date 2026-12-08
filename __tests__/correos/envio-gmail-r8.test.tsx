// @vitest-environment jsdom
/**
 * Release 8, part 8d1, scenario E7 on the summary before sending (`/admin/correos/campanas/[id]/envio`): when the
 * preview route says Gmail will clip version A (or B, while the A/B test is on), the confirmation shows «Gmail
 * mostrará este correo cortado»; below the limit nothing shows; sending stays possible. Invented campaigns and
 * lists; every route is a fake `fetch`.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('next/router', () => ({ useRouter: () => router }));
vi.mock('../../lib/correos-host/page-guard', () => ({ correosAdminPage: vi.fn() }));

import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import { GMAIL_CLIP_MESSAGES } from '../../lib/correos';
import CorreosCampanaEnvio from '../../pages/admin/correos/campanas/[id]/envio';

const ID = '55555555-5555-4555-8555-555555555555';
const LIST_A = '66666666-6666-4666-8666-666666666661';
const CAMPAIGN_URL = `/api/admin/correos/campanas/${ID}`;

function campaignOf(overrides: Partial<CampaignDetail> = {}): CampaignDetail {
  return {
    id: ID,
    subject: 'Asunto A inventado',
    previewLine: 'Línea A',
    blocks: [{ kind: 'text', body: 'Texto inventado.' }],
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
  blocksB: [{ kind: 'text', body: 'Texto B inventado.' }],
  abtestShare: 10,
  abtestWaitHours: 4,
};

function routes(campaign: CampaignDetail, sizes: { A: boolean; B: boolean }) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url}`);
    const answer = (() => {
      if (url === CAMPAIGN_URL && method === 'GET') return { status: 200, body: { campaign } };
      if (url === CAMPAIGN_URL && method === 'PATCH') return { status: 200, body: { ok: true } };
      if (url === '/api/admin/correos/listas') return { status: 200, body: { lists: [{ id: LIST_A, name: 'Lista inventada A', archived_at: null }] } };
      if (url === '/api/admin/correos/campanas/destinatarios') return { status: 200, body: { people: 3000 } };
      if (url === `${CAMPAIGN_URL}/vista-previa`) return { status: 200, body: { subject: 'A', html: '<p>A</p>', text: 'A', bytes: sizes.A ? 99000 : 4000, tooLarge: sizes.A } };
      if (url === `${CAMPAIGN_URL}/vista-previa?version=B`) return { status: 200, body: { subject: 'B', html: '<p>B</p>', text: 'B', bytes: sizes.B ? 99000 : 4000, tooLarge: sizes.B } };
      return { status: 404, body: { error: 'No encontrada' } };
    })();
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

async function openSummary() {
  render(<CorreosCampanaEnvio />);
  await screen.findByText('Lista inventada A');
  await waitFor(() => expect(screen.getByTestId('correos-envio-continuar')).toBeEnabled());
  fireEvent.click(screen.getByTestId('correos-envio-continuar'));
  await screen.findByTestId('correos-envio-numero');
  await waitFor(() => expect(screen.getByTestId('correos-envio-numero')).not.toHaveTextContent('Contando'));
}

beforeEach(() => {
  router.query = { id: ID };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('E7: the Gmail warning in the summary before sending', () => {
  it('over the limit (no A/B): the warning with its help, and sending stays possible', async () => {
    const calls = routes(campaignOf(), { A: true, B: false });
    await openSummary();
    const warning = await screen.findByTestId('correos-envio-gmail-cortado');
    expect(warning).toHaveTextContent(GMAIL_CLIP_MESSAGES.title);
    expect(warning).toHaveTextContent(GMAIL_CLIP_MESSAGES.help);
    expect(screen.getByTestId('correos-envio-gmail-cortado-version').textContent).toBe('');
    expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled();
    expect(screen.getByTestId('correos-envio-modo-programar')).toBeInTheDocument();
    // Without the A/B test only version A is asked.
    expect(calls.filter((call) => call.includes('vista-previa'))).toEqual([`GET ${CAMPAIGN_URL}/vista-previa`]);
  });

  it('under the limit: nothing shows', async () => {
    const calls = routes(campaignOf(), { A: false, B: false });
    await openSummary();
    await waitFor(() => expect(calls).toContain(`GET ${CAMPAIGN_URL}/vista-previa`));
    // Give the answer time to land, then check that no warning came with it.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId('correos-envio-gmail-cortado')).toBeNull();
    expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled();
  });

  it('A/B, version A over the limit: the warning names version A', async () => {
    routes(campaignOf(AB_FIELDS), { A: true, B: false });
    await openSummary();
    expect(await screen.findByTestId('correos-envio-gmail-cortado-version')).toHaveTextContent('Pasa con la versión A.');
  });

  it('A/B, version B over the limit: the warning names version B', async () => {
    const calls = routes(campaignOf(AB_FIELDS), { A: false, B: true });
    await openSummary();
    expect(await screen.findByTestId('correos-envio-gmail-cortado-version')).toHaveTextContent('Pasa con la versión B.');
    expect(screen.getByTestId('correos-envio-gmail-cortado')).toHaveTextContent(GMAIL_CLIP_MESSAGES.title);
    expect(screen.getByTestId('correos-envio-enviar')).toBeEnabled();
    expect(calls.filter((call) => call.includes('vista-previa')).sort()).toEqual([`GET ${CAMPAIGN_URL}/vista-previa`, `GET ${CAMPAIGN_URL}/vista-previa?version=B`]);
  });

  it('A/B, both over the limit: one warning names both', async () => {
    routes(campaignOf(AB_FIELDS), { A: true, B: true });
    await openSummary();
    expect(await screen.findByTestId('correos-envio-gmail-cortado-version')).toHaveTextContent('Pasa con las versiones A y B.');
    expect(screen.getAllByTestId('correos-envio-gmail-cortado')).toHaveLength(1);
  });

  it('A/B, both under the limit: nothing shows', async () => {
    const calls = routes(campaignOf(AB_FIELDS), { A: false, B: false });
    await openSummary();
    await waitFor(() => expect(calls).toContain(`GET ${CAMPAIGN_URL}/vista-previa?version=B`));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId('correos-envio-gmail-cortado')).toBeNull();
  });
});
