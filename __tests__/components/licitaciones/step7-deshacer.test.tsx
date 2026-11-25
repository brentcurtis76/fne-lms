// @vitest-environment jsdom
/**
 * GENERA fixes F24b, LIC-D3: step 7 offers «Deshacer confirmación» for a
 * confirmed award that has no contract yet (contrato_pendiente without
 * contrato_id, adjudicada_externo), with an inline confirmation; the route
 * decides. Synthetic data only.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicitacionDetail } from '@/types/licitaciones';

const { toastMock } = vi.hoisted(() => ({ toastMock: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-hot-toast', () => ({ toast: toastMock }));

import Step7Contrato from '@/components/licitaciones/Step7Contrato';

const fetchMock = vi.fn();
let answer: { ok: boolean; status: number; body: unknown } = { ok: true, status: 200, body: { data: {} } };

function lic(over: Partial<LicitacionDetail> = {}): LicitacionDetail {
  return {
    id: 'lic-1', numero_licitacion: 'LIC-1-2026-001', estado: 'contrato_pendiente', tipo_moneda: 'UF',
    ganador_ate_id: 'ate-a', carta_adjudicacion_url: 'licitaciones/lic-1/carta.docx', ganador_es_fne: true, contrato_id: null,
    ...over,
  } as unknown as LicitacionDetail;
}

const ASK = '¿Deshacer la confirmación? La licitación vuelve a «Adjudicación pendiente»; los datos de la adjudicación y la Carta se mantienen.';
const undoCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/adjudicacion-deshacer'));

beforeEach(() => {
  answer = { ok: true, status: 200, body: { data: {} } };
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => ({ ok: answer.ok, status: answer.status, json: async () => answer.body }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Step 7 — where «Deshacer confirmación» is offered', () => {
  it('contrato_pendiente without contrato_id: shown (admin and non-admin)', () => {
    const { unmount } = render(<Step7Contrato licitacion={lic()} isAdmin onRefresh={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Deshacer confirmación' })).toBeInTheDocument();
    unmount();
    render(<Step7Contrato licitacion={lic()} isAdmin={false} onRefresh={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Deshacer confirmación' })).toBeInTheDocument();
  });

  it('adjudicada_externo: shown, next to «Cerrar Licitacion» and the upload', () => {
    render(<Step7Contrato licitacion={lic({ estado: 'adjudicada_externo', ganador_es_fne: false })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Deshacer confirmación' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar Licitacion' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Seleccionar Archivo' })).toBeInTheDocument();
  });

  it('adjudicada_externo with contrato_id: not shown', () => {
    render(<Step7Contrato licitacion={lic({ estado: 'adjudicada_externo', ganador_es_fne: false, contrato_id: 'contrato-1' })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Deshacer confirmación' })).not.toBeInTheDocument();
  });

  it('contrato_pendiente with contrato_id: not shown', () => {
    render(<Step7Contrato licitacion={lic({ contrato_id: 'contrato-1' })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Deshacer confirmación' })).not.toBeInTheDocument();
  });

  it('contrato_generado and cerrada: not shown', () => {
    const { unmount } = render(<Step7Contrato licitacion={lic({ estado: 'contrato_generado', contrato_id: 'contrato-1' })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Deshacer confirmación' })).not.toBeInTheDocument();
    unmount();
    render(<Step7Contrato licitacion={lic({ estado: 'cerrada', ganador_es_fne: false })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Deshacer confirmación' })).not.toBeInTheDocument();
  });

  it('«Generar Contrato» and the Carta warning are still in the contrato_pendiente view', () => {
    render(<Step7Contrato licitacion={lic({ carta_adjudicacion_url: null })} isAdmin onRefresh={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Generar Contrato/ })).toBeInTheDocument();
    expect(screen.getByText(/Falta la Carta de adjudicación generada/)).toBeInTheDocument();
  });
});

describe('Step 7 — the inline confirmation of the undo', () => {
  it('asks inline; «Cancelar» does nothing', () => {
    const onRefresh = vi.fn();
    render(<Step7Contrato licitacion={lic()} isAdmin onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer confirmación' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText(ASK)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deshacer confirmación' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('«Confirmar» POSTs to the undo route and calls onRefresh', async () => {
    const onRefresh = vi.fn();
    render(<Step7Contrato licitacion={lic({ estado: 'adjudicada_externo', ganador_es_fne: false })} isAdmin onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer confirmación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(undoCalls()).toHaveLength(1);
    expect(undoCalls()[0][0]).toBe('/api/licitaciones/lic-1/adjudicacion-deshacer');
    expect(undoCalls()[0][1]).toMatchObject({ method: 'POST' });
  });

  it('an error answer shows its sentence and does not refresh', async () => {
    answer = { ok: false, status: 409, body: { error: 'La licitación ya tiene un contrato: la confirmación no se puede deshacer.' } };
    const onRefresh = vi.fn();
    render(<Step7Contrato licitacion={lic()} isAdmin onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer confirmación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('La licitación ya tiene un contrato: la confirmación no se puede deshacer.'));
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
