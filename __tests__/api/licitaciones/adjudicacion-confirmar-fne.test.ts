// @vitest-environment node
/**
 * GENERA fixes F24b, LIC-D3: the confirmation route accepts only the decision
 * that matches the Fundación tick of the stored winner (es_fne of
 * licitacion_ates, read scoped to the tender). A mismatch is refused with 409
 * and a plain sentence, nothing written; a failed read answers 500.
 * Synthetic data only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const { h } = vi.hoisted(() => ({
  h: {
    licitacion: {} as Record<string, unknown>,
    winnerEsFne: false as boolean | undefined,
    winnerReadFails: false,
    updates: [] as Array<{ table: string; payload: unknown }>,
    inserts: [] as string[],
    winnerReads: [] as Array<Array<{ method: string; args: unknown[] }>>,
  },
}));

vi.mock('@/lib/api-auth', async () => {
  const { createRecordingSupabase, has, opArgs } = await import('../../helpers/recordingSupabase');
  const fake = createRecordingSupabase();
  fake.state.respond = (req) => {
    if (has(req, 'update')) {
      h.updates.push({ table: req.target, payload: opArgs(req, 'update')?.[0] });
      return { data: { ...h.licitacion, ...(opArgs(req, 'update')?.[0] as object) }, error: null };
    }
    if (has(req, 'insert')) { h.inserts.push(req.target); return { data: null, error: null }; }
    if (req.target === 'licitaciones') return { data: h.licitacion, error: null };
    if (req.target === 'licitacion_ates') {
      const select = String(opArgs(req, 'select')?.[0] ?? '');
      if (select.includes('es_fne')) {
        h.winnerReads.push(req.ops);
        if (h.winnerReadFails) return { data: null, error: { message: 'synthetic read failure' } };
        return { data: { id: h.licitacion.ganador_ate_id, es_fne: h.winnerEsFne }, error: null };
      }
      if (select.includes('puntaje_total')) return { data: [], error: null };
      return { data: { nombre_ate: 'ATE Sintética' }, error: null };
    }
    if (req.target === 'schools') return { data: { name: 'Escuela Inventada' }, error: null };
    return { data: null, error: null };
  };
  return {
    getApiUser: async () => ({ user: { id: '11111111-1111-4111-8111-111111111111' }, error: null }),
    createServiceRoleClient: () => fake.client,
    sendAuthError: (res: any, error: string, status: number) => res.status(status).json({ error }),
    sendApiResponse: (res: any, data: unknown) => res.status(200).json({ data }),
    logApiRequest: vi.fn(),
    handleMethodNotAllowed: (res: any) => res.status(405).json({ error: 'method' }),
  };
});
vi.mock('@/utils/roleUtils', () => ({
  getUserRoles: vi.fn(async () => [{ role_type: 'encargado_licitacion', is_active: true, school_id: 1 }]),
}));
vi.mock('@/lib/notificationService', () => ({ default: { triggerNotification: vi.fn(async () => undefined) } }));

import notificationService from '@/lib/notificationService';
import confirmar from '@/pages/api/licitaciones/[id]/adjudicacion-confirmar';

const LIC = '22222222-2222-4222-8222-222222222222';
const ATE_A = '33333333-3333-4333-8333-333333333333';

const NO_ES_FUNDACION = 'El ganador no está marcado como la Fundación: confírmelo como proveedor externo.';
const ES_FUNDACION = 'El ganador está marcado como la Fundación: confirme la adjudicación como Proveedor FNE.';

beforeEach(() => {
  h.updates = []; h.inserts = []; h.winnerReads = [];
  h.winnerEsFne = false; h.winnerReadFails = false;
  h.licitacion = {
    id: LIC, estado: 'adjudicacion_pendiente', school_id: 1, ganador_ate_id: ATE_A,
    carta_adjudicacion_url: 'licitaciones/x/adjudicacion/c.docx', numero_licitacion: 'LIC-1-2026-001',
  };
  vi.mocked(notificationService.triggerNotification).mockClear();
});

async function call(body: unknown) {
  const { req, res } = createMocks({ method: 'POST', query: { id: LIC }, body: body as never });
  await confirmar(req, res);
  return { status: res._getStatusCode(), json: res._getJSONData() };
}

describe('adjudicacion-confirmar — the decision must match the winner\'s Fundación tick (LIC-D3)', () => {
  it('es_fne true for an unticked stored winner → 409 with the sentence, nothing written', async () => {
    h.winnerEsFne = false;
    const r = await call({ es_fne: true, ganador_ate_id: ATE_A });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(NO_ES_FUNDACION);
    expect(h.updates).toHaveLength(0);
    expect(h.inserts).toHaveLength(0);
    await new Promise(r2 => setTimeout(r2, 0));
    expect(notificationService.triggerNotification).not.toHaveBeenCalled();
  });

  it('es_fne false for a ticked winner → 409 with the sentence, nothing written', async () => {
    h.winnerEsFne = true;
    const r = await call({ es_fne: false, ganador_ate_id: ATE_A });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(ES_FUNDACION);
    expect(h.updates).toHaveLength(0);
    expect(h.inserts).toHaveLength(0);
  });

  it('an older client that sends only es_fne is checked too', async () => {
    h.winnerEsFne = true;
    const r = await call({ es_fne: false });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(ES_FUNDACION);
    expect(h.updates).toHaveLength(0);
  });

  it('a ticked winner confirmed as the Fundación → 200, contrato_pendiente, as today', async () => {
    h.winnerEsFne = true;
    const r = await call({ es_fne: true, ganador_ate_id: ATE_A });
    expect(r.status).toBe(200);
    expect(h.updates[0]).toMatchObject({ table: 'licitaciones', payload: { estado: 'contrato_pendiente' } });
  });

  it('an unticked winner confirmed as external → 200, adjudicada_externo, as today', async () => {
    h.winnerEsFne = false;
    const r = await call({ es_fne: false, ganador_ate_id: ATE_A });
    expect(r.status).toBe(200);
    expect(h.updates[0]).toMatchObject({ table: 'licitaciones', payload: { estado: 'adjudicada_externo' } });
  });

  it('reads the stored winner, scoped to this tender', async () => {
    h.winnerEsFne = false;
    await call({ es_fne: false, ganador_ate_id: ATE_A });
    expect(h.winnerReads).toHaveLength(1);
    const eqs = h.winnerReads[0].filter(o => o.method === 'eq').map(o => o.args);
    expect(eqs).toContainEqual(['id', ATE_A]);
    expect(eqs).toContainEqual(['licitacion_id', LIC]);
  });

  it('a failed read of the winner → 500, nothing written', async () => {
    h.winnerReadFails = true;
    const r = await call({ es_fne: false, ganador_ate_id: ATE_A });
    expect(r.status).toBe(500);
    expect(h.updates).toHaveLength(0);
    expect(h.inserts).toHaveLength(0);
  });

  it('the saved-winner guard still answers first (409 GANADOR_NO_GUARDADO)', async () => {
    const r = await call({ es_fne: true, ganador_ate_id: '44444444-4444-4444-8444-444444444444' });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('El ganador seleccionado no está guardado. Guarde la adjudicación y vuelva a confirmar.');
    expect(h.winnerReads).toHaveLength(0);
  });
});
