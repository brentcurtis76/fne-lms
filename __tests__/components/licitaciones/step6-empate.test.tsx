// @vitest-environment jsdom
/**
 * GENERA fixes F24c send-back 1, LIC-D16: when the award routes refuse a tied
 * tender (409 with the tie sentence), Step 6 shows that sentence the way it
 * shows the route's other refusals (an error toast) and does not confirm.
 * No screen change was needed for this: the step already shows json.error.
 * Synthetic data only.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicitacionDetail } from '@/types/licitaciones';

const { toastMock } = vi.hoisted(() => ({ toastMock: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-hot-toast', () => ({ toast: toastMock }));

import Step6Adjudicacion from '@/components/licitaciones/Step6Adjudicacion';
import { MENSAJE_EMPATE } from '@/lib/licitaciones/empate';

const ATE_A = { id: 'ate-a', nombre_ate: 'ATE Alfa Inventada', puntaje_total: 86, monto_propuesto: 400 };
const ATE_B = { id: 'ate-b', nombre_ate: 'ATE Beta Inventada', puntaje_total: 86, monto_propuesto: 400 };
const fetchMock = vi.fn();

function lic(): LicitacionDetail {
  return {
    id: 'lic-1', numero_licitacion: 'LIC-1-2026-001', estado: 'adjudicacion_pendiente', tipo_moneda: 'UF',
    ganador_ate_id: 'ate-a', carta_adjudicacion_url: null, ganador_es_fne: null, contrato_id: null,
  } as unknown as LicitacionDetail;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('confirm', vi.fn(() => true));
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/ates')) return { ok: true, json: async () => ({ data: { ates: [ATE_A, ATE_B] } }) };
    if (url.endsWith('/adjudicacion')) return { ok: false, status: 409, json: async () => ({ error: MENSAJE_EMPATE }) };
    return { ok: true, json: async () => ({ data: {} }) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Step 6 — a tied tender is refused with the tie sentence (LIC-D16)', () => {
  it('confirming shows the sentence and never calls the confirmation', async () => {
    const onRefresh = vi.fn();
    render(<Step6Adjudicacion licitacion={lic()} isAdmin onRefresh={onRefresh} />);
    await screen.findByRole('radio', { name: /ATE Beta Inventada/ });
    fireEvent.click(screen.getByRole('button', { name: /Proveedor externo|Externo/i }));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith(MENSAJE_EMPATE));
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/adjudicacion-confirmar'))).toBe(false);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
