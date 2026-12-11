// @vitest-environment jsdom
/**
 * GENERA fixes F20b — the evaluation screen /licitaciones/[id]/evaluacion.
 * LIC-B3: the date field defaults to the day in Chile and shows the stored
 * date again when the evaluation is reopened.
 * Synthetic data only.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { h } = vi.hoisted(() => ({
  h: {
    detail: {} as Record<string, unknown>,
    evalData: {} as Record<string, unknown>,
  },
}));

vi.mock('next/router', () => ({ useRouter: () => ({ query: { id: 'lic-1' }, push: vi.fn() }) }));
vi.mock('@supabase/auth-helpers-react', () => ({
  useSupabaseClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) } }),
}));
vi.mock('react-hot-toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/MainLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import EvaluacionPage from '@/pages/licitaciones/[id]/evaluacion';

const fetchMock = vi.fn();

const tender = (overrides: Record<string, unknown> = {}) => ({
  id: 'lic-1', numero_licitacion: 'LIC-1-2026-001', nombre_licitacion: 'Licitación inventada',
  estado: 'evaluacion_pendiente', tipo_moneda: 'UF', peso_evaluacion_tecnica: 70, peso_evaluacion_economica: 30,
  hora_inicio_evaluacion: null, hora_fin_evaluacion: null, school_id: 1,
  ...overrides,
});

const evaluation = (overrides: Record<string, unknown> = {}) => ({
  committee: [], scores: [],
  ates: [{ id: 'ate-a', nombre_ate: 'ATE Inventada A', monto_propuesto: null }],
  criterios: [{ id: 'crit-1', nombre_criterio: 'Criterio inventado', puntaje_maximo: 100, orden: 1 }],
  fecha_evaluacion: null,
  ...overrides,
});

beforeEach(() => {
  h.detail = tender();
  h.evalData = evaluation();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/auth/my-roles') return { ok: true, json: async () => ({ roles: [{ role_type: 'admin' }] }) };
    if (url === '/api/licitaciones/lic-1') return { ok: true, json: async () => ({ data: { licitacion: h.detail } }) };
    if (url === '/api/licitaciones/lic-1/evaluacion') return { ok: true, json: async () => ({ data: h.evalData }) };
    return { ok: true, json: async () => ({ data: {} }) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); });

async function renderPage() {
  render(<EvaluacionPage />);
  await screen.findByText('Licitación inventada');
}

const dateInput = () => document.getElementById('fecha-evaluacion') as HTMLInputElement;

describe('evaluation screen — the evaluation date (LIC-B3)', () => {
  it('defaults to the day in Chile when UTC is already the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T02:30:00Z')); // 23:30 on 19 Nov in Santiago
    await renderPage();
    expect(dateInput().value).toBe('2026-11-19');
  });

  it('shows the stored date again when the evaluation is reopened', async () => {
    h.evalData = evaluation({ fecha_evaluacion: '2026-11-05' });
    await renderPage();
    await waitFor(() => expect(dateInput().value).toBe('2026-11-05'));
  });
});

describe('evaluation screen — the amount field names the tender\'s currency (LIC-B2)', () => {
  it('a UF tender: «Monto propuesto (UF)», cents allowed, a UF example', async () => {
    await renderPage();
    const input = screen.getByLabelText('Monto propuesto (UF)') as HTMLInputElement;
    expect(input.getAttribute('step')).toBe('0.01');
    expect(input.getAttribute('placeholder')).toBe('450');
    expect(screen.queryByText(/Monto propuesto \(CLP\)/)).not.toBeInTheDocument();
  });

  it('a tender in pesos: «Monto propuesto (CLP)», whole pesos, a peso example', async () => {
    h.detail = tender({ tipo_moneda: 'CLP' });
    await renderPage();
    const input = screen.getByLabelText('Monto propuesto (CLP)') as HTMLInputElement;
    expect(input.getAttribute('step')).toBe('1');
    expect(input.getAttribute('placeholder')).toBe('15000000');
  });
});

describe('evaluation screen — «Generar Acta» (LIC-B5)', () => {
  const ready = (overrides: Record<string, unknown> = {}) => evaluation({
    committee: [
      { nombre: 'Persona Inventada Uno', rut: null, cargo: null, orden: 1 },
      { nombre: 'Persona Inventada Dos', rut: null, cargo: null, orden: 2 },
      { nombre: 'Persona Inventada Tres', rut: null, cargo: null, orden: 3 },
    ],
    scores: [{ ate_id: 'ate-a', criterio_id: 'crit-1', puntaje: 80, comentario: null }],
    ates: [{ id: 'ate-a', nombre_ate: 'ATE Inventada A', monto_propuesto: 450 }],
    ...overrides,
  });

  it('is offered when the programme has criteria and the evaluation is complete', async () => {
    h.evalData = ready();
    await renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: /Generar Acta/ })).toBeEnabled());
    expect(screen.queryByText(/no tiene criterios de evaluación activos/)).not.toBeInTheDocument();
  });

  it('without active criteria: a short notice, and no «Generar Acta»', async () => {
    h.evalData = ready({ criterios: [], scores: [] });
    await renderPage();
    expect(await screen.findByText(/no tiene criterios de evaluación activos/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generar Acta/ })).not.toBeInTheDocument();
  });

  it('a failed save stops «Generar Acta»: no Acta is asked for and the error is shown', async () => {
    const { toast } = await import('react-hot-toast');
    h.evalData = ready();
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, opts?: { method?: string }) => {
      if (url === '/api/licitaciones/lic-1/evaluacion' && opts?.method === 'POST') {
        return { ok: false, json: async () => ({ error: 'Fallo inventado al guardar' }) };
      }
      return base(url, opts);
    });
    await renderPage();
    const button = await screen.findByRole('button', { name: /Generar Acta/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Fallo inventado al guardar'));
    await waitFor(() => expect(screen.getByRole('button', { name: /Generar Acta/ })).toBeEnabled());
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('generate-acta'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// F24c, LIC-D16 (Brent, 20 Nov 2026: "Commission breaks it"): a tie at the top shows «Empate»
// and holds the Acta until the commission changes its scores.
// ---------------------------------------------------------------------------
describe('evaluation screen — a tie at the top (LIC-D16)', () => {
  const MENSAJE = 'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.';
  const twoProviders = () => evaluation({
    committee: [
      { nombre: 'Persona Inventada Uno', rut: null, cargo: null, orden: 1 },
      { nombre: 'Persona Inventada Dos', rut: null, cargo: null, orden: 2 },
      { nombre: 'Persona Inventada Tres', rut: null, cargo: null, orden: 3 },
    ],
    ates: [
      { id: 'ate-a', nombre_ate: 'ATE Inventada A', monto_propuesto: null },
      { id: 'ate-b', nombre_ate: 'ATE Inventada B', monto_propuesto: null },
    ],
  });
  const type = (id: string, value: string) =>
    fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
  const rankingRow = (name: string) => {
    const rows = Array.from(document.querySelectorAll('tbody tr')) as HTMLElement[];
    return rows.find(r => r.textContent?.includes(name))!;
  };
  const uploadButton = () => screen.getByRole('button', { name: /Subir Acta Firmada/ });

  async function typeTie() {
    h.evalData = twoProviders();
    await renderPage();
    await waitFor(() => expect(document.getElementById('score-ate-a-crit-1')).not.toBeNull());
    type('score-ate-a-crit-1', '80');
    type('monto-ate-a', '400');
    type('score-ate-b-crit-1', '80');
    type('monto-ate-b', '400');
  }

  it('two providers with the same scores and amount: «Empate» on each, no star, the sentence, both buttons held', async () => {
    await typeTie();
    await waitFor(() => expect(rankingRow('ATE Inventada B')).toBeTruthy());
    for (const name of ['ATE Inventada A', 'ATE Inventada B']) {
      const row = rankingRow(name);
      expect(row.textContent).toContain('Empate');
      expect(row.textContent).not.toContain('★');
    }
    expect(screen.getByText(MENSAJE)).toBeInTheDocument();
    const acta = screen.getByRole('button', { name: /Generar Acta/ });
    expect(acta).toBeDisabled();
    expect(acta.getAttribute('title')).toBe(MENSAJE);
    expect(uploadButton()).toBeDisabled();
  });

  it('changing one score breaks the tie: one star, no sentence, both buttons enabled', async () => {
    await typeTie();
    await waitFor(() => expect(screen.getByText(MENSAJE)).toBeInTheDocument());
    type('score-ate-b-crit-1', '70');
    await waitFor(() => expect(screen.queryByText(MENSAJE)).not.toBeInTheDocument());
    expect(rankingRow('ATE Inventada A').textContent).toContain('★');
    expect(rankingRow('ATE Inventada B').textContent).not.toContain('★');
    expect(document.querySelector('tbody')!.textContent).not.toContain('Empate');
    const acta = screen.getByRole('button', { name: /Generar Acta/ });
    expect(acta).toBeEnabled();
    expect(acta.getAttribute('title')).not.toBe(MENSAJE);
    expect(uploadButton()).toBeEnabled();
  });
});

// ---------------------------------------------------------------------------
// F24c send-back 1, item 2: uploading the signed Acta after the commission resolved a saved tie on the
// screen. The edited evaluation is saved first (and the server's answer about a tie respected); when the
// advance is refused the screen does not claim success and the upload control stays for another try.
// ---------------------------------------------------------------------------
describe('evaluation screen — uploading the signed Acta after resolving a tie (LIC-D16)', () => {
  const MENSAJE = 'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.';
  // A saved 80/80 tie with equal amounts.
  const savedTie = () => evaluation({
    committee: [
      { nombre: 'Persona Inventada Uno', rut: null, cargo: null, orden: 1 },
      { nombre: 'Persona Inventada Dos', rut: null, cargo: null, orden: 2 },
      { nombre: 'Persona Inventada Tres', rut: null, cargo: null, orden: 3 },
    ],
    scores: [
      { ate_id: 'ate-a', criterio_id: 'crit-1', puntaje: 80, comentario: null },
      { ate_id: 'ate-b', criterio_id: 'crit-1', puntaje: 80, comentario: null },
    ],
    ates: [
      { id: 'ate-a', nombre_ate: 'ATE Inventada A', monto_propuesto: 400 },
      { id: 'ate-b', nombre_ate: 'ATE Inventada B', monto_propuesto: 400 },
    ],
  });
  const type = (id: string, value: string) =>
    fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
  const uploadButton = () => screen.getByRole('button', { name: /Subir Acta Firmada/ });
  const posts = () => fetchMock.mock.calls
    .filter(([, opts]) => (opts as { method?: string } | undefined)?.method === 'POST')
    .map(([u]) => String(u));

  let saveAnswer: { ok: boolean; json: Record<string, unknown> };
  let advanceAnswer: { ok: boolean; json: Record<string, unknown> };

  beforeEach(() => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    saveAnswer = { ok: true, json: { data: { saved: true, empate: [] } } };
    advanceAnswer = { ok: true, json: { data: {} } };
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, opts?: { method?: string }) => {
      if (url === '/api/licitaciones/lic-1/evaluacion' && opts?.method === 'POST') {
        return { ok: saveAnswer.ok, json: async () => saveAnswer.json };
      }
      if (url === '/api/licitaciones/lic-1/upload') return { ok: true, json: async () => ({ data: { id: 'doc-1' } }) };
      if (url === '/api/licitaciones/lic-1/advance') return { ok: advanceAnswer.ok, json: async () => advanceAnswer.json };
      return base(url, opts);
    });
  });

  async function resolveTieAndUpload() {
    h.evalData = savedTie();
    await renderPage();
    await waitFor(() => expect(screen.getByText(MENSAJE)).toBeInTheDocument());
    type('score-ate-b-crit-1', '70');
    await waitFor(() => expect(screen.queryByText(MENSAJE)).not.toBeInTheDocument());
    await waitFor(() => expect(uploadButton()).toBeEnabled());
    const file = new File(['acta'], 'acta-firmada.pdf', { type: 'application/pdf' });
    fireEvent.change(document.getElementById('acta-upload') as HTMLInputElement, { target: { files: [file] } });
  }

  it('saves the edited evaluation before the upload and the advance', async () => {
    await resolveTieAndUpload();
    await waitFor(() => expect(posts()).toContain('/api/licitaciones/lic-1/advance'));
    expect(posts()).toEqual([
      '/api/licitaciones/lic-1/evaluacion',
      '/api/licitaciones/lic-1/upload',
      '/api/licitaciones/lic-1/advance',
    ]);
    const saveCall = fetchMock.mock.calls.find(([u, o]) =>
      u === '/api/licitaciones/lic-1/evaluacion' && (o as { method?: string })?.method === 'POST')!;
    const sent = JSON.parse((saveCall[1] as { body: string }).body);
    expect(sent.scores).toContainEqual(expect.objectContaining({ ate_id: 'ate-b', criterio_id: 'crit-1', puntaje: 70 }));
  });

  it('a refused advance: the error is shown, no success is claimed and the upload control stays for another try', async () => {
    const { toast } = await import('react-hot-toast');
    advanceAnswer = { ok: false, json: { error: MENSAJE } };
    await resolveTieAndUpload();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MENSAJE));
    await waitFor(() => expect(uploadButton()).toBeEnabled());
    expect(screen.queryByText('Acta firmada subida correctamente')).not.toBeInTheDocument();
    expect(document.getElementById('acta-upload')).not.toBeNull();
  });

  it('the save answers a tie: no upload, no advance, the sentence is shown and the control stays', async () => {
    const { toast } = await import('react-hot-toast');
    saveAnswer = { ok: true, json: { data: { saved: true, empate: ['ate-a', 'ate-b'] } } };
    await resolveTieAndUpload();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MENSAJE));
    expect(posts()).toEqual(['/api/licitaciones/lic-1/evaluacion']);
    await waitFor(() => expect(uploadButton()).toBeEnabled());
  });

  it('a failed save: no upload, no advance', async () => {
    const { toast } = await import('react-hot-toast');
    saveAnswer = { ok: false, json: { error: 'Fallo inventado al guardar' } };
    await resolveTieAndUpload();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Fallo inventado al guardar'));
    expect(posts()).toEqual(['/api/licitaciones/lic-1/evaluacion']);
    await waitFor(() => expect(uploadButton()).toBeEnabled());
  });
});

// ---------------------------------------------------------------------------
// F24c send-back 1, item 3: a cleared score is sent as cleared, so the stored score is removed and the
// saved totals match the live ranking (both treat the provider as never scored on that criterion).
// ---------------------------------------------------------------------------
describe('evaluation screen — a cleared score is saved as cleared (F24c send-back 1)', () => {
  it('clearing B\'s stored score sends it in cleared_scores and not in scores; the live ranking gives A the star', async () => {
    h.evalData = evaluation({
      committee: [
        { nombre: 'Persona Inventada Uno', rut: null, cargo: null, orden: 1 },
        { nombre: 'Persona Inventada Dos', rut: null, cargo: null, orden: 2 },
        { nombre: 'Persona Inventada Tres', rut: null, cargo: null, orden: 3 },
      ],
      scores: [
        { ate_id: 'ate-a', criterio_id: 'crit-1', puntaje: 80, comentario: null },
        { ate_id: 'ate-b', criterio_id: 'crit-1', puntaje: 80, comentario: null },
      ],
      ates: [
        { id: 'ate-a', nombre_ate: 'ATE Inventada A', monto_propuesto: 400 },
        { id: 'ate-b', nombre_ate: 'ATE Inventada B', monto_propuesto: 400 },
      ],
    });
    await renderPage();
    await waitFor(() => expect((document.getElementById('score-ate-b-crit-1') as HTMLInputElement).value).toBe('80'));
    fireEvent.change(document.getElementById('score-ate-b-crit-1') as HTMLInputElement, { target: { value: '' } });
    await waitFor(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr')) as HTMLElement[];
      expect(rows.find(r => r.textContent?.includes('ATE Inventada A'))!.textContent).toContain('★');
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Evaluacion/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u, o]) =>
      u === '/api/licitaciones/lic-1/evaluacion' && (o as { method?: string })?.method === 'POST')).toBe(true));
    const saveCall = fetchMock.mock.calls.find(([u, o]) =>
      u === '/api/licitaciones/lic-1/evaluacion' && (o as { method?: string })?.method === 'POST')!;
    const sent = JSON.parse((saveCall[1] as { body: string }).body);
    expect(sent.cleared_scores).toEqual([{ ate_id: 'ate-b', criterio_id: 'crit-1' }]);
    expect(sent.scores).toEqual([{ ate_id: 'ate-a', criterio_id: 'crit-1', puntaje: 80, comentario: null }]);
  });
});
