// @vitest-environment node
/**
 * GENERA fixes F24b, LIC-D3: the providers route (PUT) marks one provider of a
 * tender as the Fundación (es_fne). A change of ONLY the tick is accepted up to
 * and including adjudicacion_pendiente; any other change keeps the evaluation
 * lock; a second provider ticked is refused. Synthetic data only.
 */
import { Readable } from 'stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createResponse } from 'node-mocks-http';
import { createMemoryTenderDb } from './memoryTenderDb';

const { h } = vi.hoisted(() => ({
  h: {
    db: null as any,
    roles: [] as Array<Record<string, unknown>>,
  },
}));

vi.mock('@/lib/api-auth', () => ({
  getApiUser: async () => ({ user: { id: '11111111-1111-4111-8111-111111111111' }, error: null }),
  createServiceRoleClient: () => h.db.client,
  sendAuthError: (res: any, error: string, status: number) => res.status(status).json({ error }),
  sendApiResponse: (res: any, data: unknown, status = 200) => res.status(status).json({ data }),
  logApiRequest: vi.fn(),
  handleMethodNotAllowed: (res: any) => res.status(405).json({ error: 'method' }),
}));
vi.mock('@/utils/roleUtils', () => ({ getUserRoles: vi.fn(async () => h.roles) }));

import atesHandler from '@/pages/api/licitaciones/[id]/ates';
import { MENSAJE_ADJUDICADA, MENSAJE_EVALUACION_INICIADA, MENSAJE_OTRA_FUNDACION } from '@/lib/licitaciones/estados';

const TENDER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_TENDER_ID = '22222222-2222-4222-8222-999999999999';
const ATE_A = '33333333-3333-4333-8333-333333333331';
const ATE_B = '33333333-3333-4333-8333-333333333332';
const ATE_OTHER = '33333333-3333-4333-8333-333333333339';

const ADMIN = [{ role_type: 'admin', school_id: null, is_active: true }];
const ENCARGADO = [{ role_type: 'encargado_licitacion', school_id: 1, is_active: true }];
const DOCENTE = [{ role_type: 'docente', school_id: 1, is_active: true }];

async function put(body: unknown) {
  const req: any = Readable.from([JSON.stringify(body)]);
  req.method = 'PUT';
  req.query = { id: TENDER_ID };
  req.headers = { 'content-type': 'application/json' };
  const res = createResponse();
  await atesHandler(req, res);
  return res;
}

function seed(estado: string) {
  h.db = createMemoryTenderDb();
  h.db.rows('licitaciones').push(
    { id: TENDER_ID, school_id: 1, estado },
    { id: OTHER_TENDER_ID, school_id: 1, estado },
  );
  h.db.rows('licitacion_ates').push(
    { id: ATE_A, licitacion_id: TENDER_ID, nombre_ate: 'Fundación Inventada', es_fne: false, notas: null },
    { id: ATE_B, licitacion_id: TENDER_ID, nombre_ate: 'ATE Externa Inventada', es_fne: false, notas: null },
    { id: ATE_OTHER, licitacion_id: OTHER_TENDER_ID, nombre_ate: 'ATE de otra licitación', es_fne: false, notas: null },
  );
}

const ate = (id: string) => h.db.rows('licitacion_ates').find((r: any) => r.id === id);
const historial = () => h.db.rows('licitacion_historial');
const ateWrites = () => h.db.writes.filter((w: any) => w.table === 'licitacion_ates');

beforeEach(() => {
  h.roles = ENCARGADO;
  seed('adjudicacion_pendiente');
});

describe('PUT { ate_id, es_fne } — the Fundación tick', () => {
  it('in adjudicacion_pendiente → 200, stored, one history row naming the provider', async () => {
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).es_fne).toBe(true);
    expect(historial()).toHaveLength(1);
    expect(historial()[0]).toMatchObject({
      licitacion_id: TENDER_ID,
      accion: 'ATE marcada como la Fundación: Fundación Inventada',
      estado_anterior: 'adjudicacion_pendiente',
      estado_nuevo: 'adjudicacion_pendiente',
    });
  });

  it('untick → 200, stored, «ATE desmarcada como la Fundación»', async () => {
    ate(ATE_A).es_fne = true;
    const res = await put({ ate_id: ATE_A, es_fne: false });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).es_fne).toBe(false);
    expect(historial()).toHaveLength(1);
    expect(historial()[0].accion).toBe('ATE desmarcada como la Fundación: Fundación Inventada');
  });

  it('by an admin → 200, as by the encargado', async () => {
    h.roles = ADMIN;
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).es_fne).toBe(true);
  });

  it('also accepted before the evaluation (propuestas_pendientes) and during it (evaluacion_pendiente)', async () => {
    for (const estado of ['propuestas_pendientes', 'evaluacion_pendiente']) {
      seed(estado);
      const res = await put({ ate_id: ATE_A, es_fne: true });
      expect(res.statusCode).toBe(200);
      expect(ate(ATE_A).es_fne).toBe(true);
    }
  });

  it('in contrato_pendiente → 409 MENSAJE_ADJUDICADA, nothing written', async () => {
    seed('contrato_pendiente');
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData()).toEqual({ error: MENSAJE_ADJUDICADA });
    expect(h.db.writes).toHaveLength(0);
    expect(ate(ATE_A).es_fne).toBe(false);
  });

  it('in cerrada → 409 MENSAJE_ADJUDICADA, nothing written', async () => {
    seed('cerrada');
    const res = await put({ ate_id: ATE_A, es_fne: false });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData()).toEqual({ error: MENSAJE_ADJUDICADA });
    expect(h.db.writes).toHaveLength(0);
  });

  it('a second provider ticked → 409 with the sentence, nothing stored', async () => {
    ate(ATE_A).es_fne = true;
    const res = await put({ ate_id: ATE_B, es_fne: true });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData()).toEqual({ error: MENSAJE_OTRA_FUNDACION });
    expect(MENSAJE_OTRA_FUNDACION).toBe('Otra ATE de esta licitación ya está marcada como la Fundación.');
    expect(h.db.writes).toHaveLength(0);
    expect(ate(ATE_A).es_fne).toBe(true);
    expect(ate(ATE_B).es_fne).toBe(false);
  });

  it('ticking again the provider already ticked → 200 (it is not "another" provider)', async () => {
    ate(ATE_A).es_fne = true;
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).es_fne).toBe(true);
  });

  it('a ticked provider of ANOTHER tender does not block this one', async () => {
    ate(ATE_OTHER).es_fne = true;
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).es_fne).toBe(true);
  });

  it('es_fne together with another field in evaluacion_pendiente → 409 MENSAJE_EVALUACION_INICIADA (today\'s lock)', async () => {
    seed('evaluacion_pendiente');
    const res = await put({ ate_id: ATE_A, es_fne: true, notas: 'Nota inventada' });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData()).toEqual({ error: MENSAJE_EVALUACION_INICIADA });
    expect(h.db.writes).toHaveLength(0);
  });

  it('es_fne together with another field in adjudicacion_pendiente → 409 MENSAJE_EVALUACION_INICIADA', async () => {
    const res = await put({ ate_id: ATE_A, es_fne: true, nombre_ate: 'Otro nombre' });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData()).toEqual({ error: MENSAJE_EVALUACION_INICIADA });
    expect(h.db.writes).toHaveLength(0);
  });

  it('a provider of another tender → 404, as today', async () => {
    const res = await put({ ate_id: ATE_OTHER, es_fne: true });
    expect(res.statusCode).toBe(404);
    expect(h.db.writes).toHaveLength(0);
  });

  it('the Docente → 403, as today', async () => {
    h.roles = DOCENTE;
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(403);
    expect(h.db.writes).toHaveLength(0);
  });

  it('the encargado of another school → 403, as today', async () => {
    h.roles = [{ role_type: 'encargado_licitacion', school_id: 2, is_active: true }];
    const res = await put({ ate_id: ATE_A, es_fne: true });
    expect(res.statusCode).toBe(403);
    expect(h.db.writes).toHaveLength(0);
  });

  it('es_fne not a boolean → 400, nothing written', async () => {
    const res = await put({ ate_id: ATE_A, es_fne: 'si' });
    expect(res.statusCode).toBe(400);
    expect(h.db.writes).toHaveLength(0);
  });

  it('another PUT (only notas) before the evaluation → 200 with no tick history row, as today', async () => {
    seed('propuestas_pendientes');
    const res = await put({ ate_id: ATE_A, notas: 'Nota inventada' });
    expect(res.statusCode).toBe(200);
    expect(ate(ATE_A).notas).toBe('Nota inventada');
    expect(historial()).toHaveLength(0);
  });
});
