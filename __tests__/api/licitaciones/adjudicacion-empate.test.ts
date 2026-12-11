// @vitest-environment node
/**
 * GENERA fixes F24c send-back 1, LIC-D16 (Brent, 20 Nov 2026: "Commission
 * breaks it") — the award step. A tender already in adjudicacion_pendiente
 * (for example from before the tie build) whose stored top totals tie has no
 * winner: saving a chosen winner (POST adjudicacion) and confirming the award
 * (POST adjudicacion-confirmar) are both refused with 409 and the tie sentence,
 * and nothing is written. Without a tie, both work as before. Synthetic data only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';

const { h } = vi.hoisted(() => ({
  h: {
    licitacion: {} as Record<string, unknown>,
    totals: [] as Array<{ id: string; puntaje_total: number | null }>,
    totalsFail: false,
    totalsReads: [] as Array<Array<{ method: string; args: unknown[] }>>,
    writes: [] as Array<{ table: string; kind: string }>,
  },
}));

vi.mock('@/lib/api-auth', async () => {
  const { createRecordingSupabase, has, opArgs, selects } = await import('../../helpers/recordingSupabase');
  const fake = createRecordingSupabase();
  fake.state.respond = (req) => {
    if (has(req, 'update')) {
      h.writes.push({ table: req.target, kind: 'update' });
      return { data: { ...h.licitacion, ...(opArgs(req, 'update')?.[0] as object) }, error: null };
    }
    if (has(req, 'insert')) { h.writes.push({ table: req.target, kind: 'insert' }); return { data: null, error: null }; }
    if (req.target === 'licitacion_ates' && selects(req).some(s => s.includes('puntaje_total'))) {
      h.totalsReads.push(req.ops);
      return h.totalsFail
        ? { data: null, error: { message: 'puntajes inventados caídos' } }
        : { data: h.totals, error: null };
    }
    if (req.target === 'licitaciones') return { data: h.licitacion, error: null };
    if (req.target === 'licitacion_ates') return { data: { id: 'ok', nombre_ate: 'ATE Sintética' }, error: null };
    if (req.target === 'schools') return { data: { name: 'Escuela Inventada' }, error: null };
    return { data: null, error: null };
  };
  return {
    getApiUser: async () => ({ user: { id: '11111111-1111-4111-8111-111111111111' }, error: null }),
    createServiceRoleClient: () => fake.client,
    sendAuthError: (res: any, error: string, status: number) => res.status(status).json({ error }),
    sendApiResponse: (res: any, data: unknown, status = 200) => res.status(status).json({ data }),
    logApiRequest: vi.fn(),
    handleMethodNotAllowed: (res: any) => res.status(405).json({ error: 'method' }),
  };
});
vi.mock('@/utils/roleUtils', () => ({
  getUserRoles: vi.fn(async () => [{ role_type: 'encargado_licitacion', is_active: true, school_id: 1 }]),
}));
vi.mock('@/lib/notificationService', () => ({ default: { triggerNotification: vi.fn(async () => undefined) } }));

import adjudicacion from '@/pages/api/licitaciones/[id]/adjudicacion';
import confirmar from '@/pages/api/licitaciones/[id]/adjudicacion-confirmar';

const MENSAJE = 'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.';
const LIC = '22222222-2222-4222-8222-222222222222';
const ATE_A = '33333333-3333-4333-8333-333333333333';
const ATE_B = '44444444-4444-4444-8444-444444444444';
const ATE_C = '55555555-5555-4555-8555-555555555555';

beforeEach(() => {
  h.writes = []; h.totalsReads = []; h.totalsFail = false;
  h.licitacion = {
    id: LIC, estado: 'adjudicacion_pendiente', school_id: 1, ganador_ate_id: ATE_A,
    carta_adjudicacion_url: null, numero_licitacion: 'LIC-1-2026-001',
  };
  h.totals = [
    { id: ATE_A, puntaje_total: 86 },
    { id: ATE_B, puntaje_total: 86 },
    { id: ATE_C, puntaje_total: 70 },
  ];
});

async function call(route: typeof adjudicacion, body: unknown) {
  const { req, res } = createMocks({ method: 'POST', query: { id: LIC }, body: body as never });
  await route(req, res);
  return { status: res._getStatusCode(), json: res._getJSONData() };
}

describe('adjudicacion (save) — a tie at the top lets no chosen winner through (LIC-D16)', () => {
  it('refuses to save B as winner while A and B tie at 86: 409, the tie sentence, nothing written', async () => {
    const r = await call(adjudicacion, { ganador_ate_id: ATE_B });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE);
    expect(h.writes).toEqual([]);
  });

  it('reads only the tender\'s providers with a proposal', async () => {
    await call(adjudicacion, { ganador_ate_id: ATE_B });
    expect(h.totalsReads).toHaveLength(1);
    expect(h.totalsReads[0]).toContainEqual({ method: 'eq', args: ['licitacion_id', LIC] });
    expect(h.totalsReads[0]).toContainEqual({ method: 'not', args: ['propuesta_url', 'is', null] });
  });

  it('a tie on second place only: the save works as before', async () => {
    h.totals = [{ id: ATE_A, puntaje_total: 90 }, { id: ATE_B, puntaje_total: 86 }, { id: ATE_C, puntaje_total: 86 }];
    const r = await call(adjudicacion, { ganador_ate_id: ATE_A });
    expect(r.status).toBe(200);
    expect(h.writes.some(w => w.table === 'licitaciones' && w.kind === 'update')).toBe(true);
  });

  it('a failed read of the totals: 500, nothing written', async () => {
    h.totalsFail = true;
    const r = await call(adjudicacion, { ganador_ate_id: ATE_A });
    expect(r.status).toBe(500);
    expect(h.writes).toEqual([]);
  });
});

describe('adjudicacion-confirmar — a tie at the top is not confirmed (LIC-D16)', () => {
  it('refuses to confirm while A and B tie at 86, with or without the selected id: 409, the tie sentence, nothing written', async () => {
    for (const body of [{ es_fne: false, ganador_ate_id: ATE_A }, { es_fne: false }]) {
      h.writes = [];
      const r = await call(confirmar, body);
      expect(r.status).toBe(409);
      expect(r.json.error).toBe(MENSAJE);
      expect(h.writes).toEqual([]);
    }
  });

  it('without a tie: confirms as before', async () => {
    h.totals = [{ id: ATE_A, puntaje_total: 90 }, { id: ATE_B, puntaje_total: 86 }];
    const r = await call(confirmar, { es_fne: false, ganador_ate_id: ATE_A });
    expect(r.status).toBe(200);
    expect(r.json.data.licitacion.estado).toBe('adjudicada_externo');
  });

  it('a failed read of the totals: 500, nothing written', async () => {
    h.totalsFail = true;
    const r = await call(confirmar, { es_fne: false, ganador_ate_id: ATE_A });
    expect(r.status).toBe(500);
    expect(h.writes).toEqual([]);
  });
});
