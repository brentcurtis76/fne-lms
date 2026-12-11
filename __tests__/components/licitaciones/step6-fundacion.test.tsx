// @vitest-environment jsdom
/**
 * GENERA fixes F24b, LIC-D3: in the award step each provider row carries a tick
 * «Es la Fundación (FNE)», outside the radio's label, that stores the tick and
 * reloads the list; section 4 offers only the confirmation that matches the
 * selected provider's tick. Synthetic data only.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicitacionDetail } from '@/types/licitaciones';

const { toastMock } = vi.hoisted(() => ({ toastMock: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-hot-toast', () => ({ toast: toastMock }));

import Step6Adjudicacion from '@/components/licitaciones/Step6Adjudicacion';

const fetchMock = vi.fn();
let ates: Array<Record<string, unknown>> = [];
let putOk = true;

function lic(over: Partial<LicitacionDetail> = {}): LicitacionDetail {
  return {
    id: 'lic-1', numero_licitacion: 'LIC-1-2026-001', estado: 'adjudicacion_pendiente', tipo_moneda: 'UF',
    ganador_ate_id: 'ate-a', carta_adjudicacion_url: 'licitaciones/lic-1/carta.docx', ganador_es_fne: null, contrato_id: null,
    ...over,
  } as unknown as LicitacionDetail;
}

const atesGets = () => fetchMock.mock.calls.filter(([u, o]) => String(u).endsWith('/ates') && !o?.method).length;
const puts = () => fetchMock.mock.calls
  .filter(([u, o]) => String(u).endsWith('/ates') && o?.method === 'PUT')
  .map(([u, o]) => ({ url: String(u), body: JSON.parse(o.body as string) }));

beforeEach(() => {
  putOk = true;
  ates = [
    { id: 'ate-a', nombre_ate: 'ATE Alfa Inventada', puntaje_total: 90, es_fne: false },
    { id: 'ate-b', nombre_ate: 'ATE Beta Inventada', puntaje_total: 80, es_fne: false },
  ];
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('confirm', vi.fn(() => true));
  fetchMock.mockImplementation(async (url: string, opts?: { method?: string; body?: string }) => {
    if (url.endsWith('/ates') && opts?.method === 'PUT') {
      if (!putOk) return { ok: false, status: 409, json: async () => ({ error: 'Otra ATE de esta licitación ya está marcada como la Fundación.' }) };
      const body = JSON.parse(opts.body as string);
      ates = ates.map(a => (a.id === body.ate_id ? { ...a, es_fne: body.es_fne } : a));
      return { ok: true, json: async () => ({ data: { ate: {} } }) };
    }
    if (url.endsWith('/ates')) return { ok: true, json: async () => ({ data: { ates } }) };
    return { ok: true, json: async () => ({ data: {} }) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

const SENT_FNE = 'La ATE seleccionada es la Fundación: la adjudicación continúa con el contrato.';
const SENT_EXT = 'La ATE seleccionada es un proveedor externo: la adjudicación cierra el proceso.';

describe('Step 6 — only the confirmation that matches the selected provider (LIC-D3)', () => {
  it('the selected provider ticked → only the «Proveedor FNE» button, with its sentence', async () => {
    ates[0].es_fne = true;
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Proveedor FNE/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Proveedor Externo/ })).not.toBeInTheDocument();
    expect(screen.getByText(SENT_FNE)).toBeInTheDocument();
    expect(screen.queryByText('¿El ATE adjudicado es proveedor registrado en FNE?')).not.toBeInTheDocument();
  });

  it('the selected provider not ticked → only the «Proveedor Externo» button, with its sentence', async () => {
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Proveedor Externo/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Proveedor FNE/ })).not.toBeInTheDocument();
    expect(screen.getByText(SENT_EXT)).toBeInTheDocument();
  });

  it('selecting another provider switches the button to that provider\'s tick', async () => {
    ates[1].es_fne = true;
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Proveedor Externo/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /ATE Beta Inventada/ }));
    expect(screen.getByRole('button', { name: /Proveedor FNE/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Proveedor Externo/ })).not.toBeInTheDocument();
  });
});

describe('Step 6 — the tick «Es la Fundación (FNE)» on each provider (LIC-D3)', () => {
  it('each row has the tick, with its test id, outside the radio\'s label', async () => {
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    const ticks = await screen.findAllByRole('checkbox', { name: 'Es la Fundación (FNE)' });
    expect(ticks).toHaveLength(2);
    for (const id of ['ate-a', 'ate-b']) {
      const tick = screen.getByTestId(`es-fundacion-${id}`);
      expect(ticks).toContain(tick);
      const radio = screen.getByRole('radio', { name: new RegExp(id === 'ate-a' ? 'ATE Alfa' : 'ATE Beta') });
      expect(radio.closest('label')!.contains(tick)).toBe(false);
    }
  });

  it('clicking it stores the tick with PUT { ate_id, es_fne } and reloads the list; the selected radio does not change', async () => {
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    const radioA = await screen.findByRole('radio', { name: /ATE Alfa Inventada/ });
    expect(radioA).toBeChecked();
    const before = atesGets();
    fireEvent.click(screen.getByTestId('es-fundacion-ate-b'));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]).toEqual({ url: '/api/licitaciones/lic-1/ates', body: { ate_id: 'ate-b', es_fne: true } });
    await waitFor(() => expect(atesGets()).toBe(before + 1));
    await waitFor(() => expect(screen.getByTestId('es-fundacion-ate-b')).toBeChecked());
    expect(screen.getByRole('radio', { name: /ATE Alfa Inventada/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /ATE Beta Inventada/ })).not.toBeChecked();
  });

  it('unticking sends es_fne false', async () => {
    ates[0].es_fne = true;
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('es-fundacion-ate-a'));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0].body).toEqual({ ate_id: 'ate-a', es_fne: false });
  });

  it('a refused tick shows the route\'s sentence and stores nothing', async () => {
    putOk = false;
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('es-fundacion-ate-b'));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('Otra ATE de esta licitación ya está marcada como la Fundación.'));
    await waitFor(() => expect(screen.getByTestId('es-fundacion-ate-b')).not.toBeChecked());
  });
});
