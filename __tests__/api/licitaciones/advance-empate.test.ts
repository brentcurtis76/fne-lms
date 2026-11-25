// @vitest-environment node
/**
 * GENERA fixes F24c, LIC-D16 (Brent, 20 Nov 2026: "Commission breaks it") —
 * POST /api/licitaciones/[id]/advance. A hand-made signed Acta must not carry a
 * tie at the top into the award: evaluacion_pendiente → adjudicacion_pendiente
 * is refused while the stored totals tie. The real advanceState runs against
 * the small in-memory database. Synthetic data only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { createMemoryTenderDb } from './memoryTenderDb';

const { h } = vi.hoisted(() => ({ h: { db: null as any, client: null as any, reads: [] as Array<{ table: string; cols: string }> } }));

vi.mock('@/lib/api-auth', () => ({
  getApiUser: async () => ({ user: { id: '11111111-1111-4111-8111-111111111111' }, error: null }),
  createServiceRoleClient: () => h.client,
  sendAuthError: (res: any, error: string, status: number) => res.status(status).json({ error }),
  sendApiResponse: (res: any, data: unknown, status = 200) => res.status(status).json({ data }),
  logApiRequest: vi.fn(),
  handleMethodNotAllowed: (res: any) => res.status(405).json({ error: 'method' }),
}));
vi.mock('@/utils/roleUtils', () => ({
  getUserRoles: vi.fn(async () => [{ role_type: 'admin', is_active: true }]),
}));
vi.mock('@/lib/notificationService', () => ({
  default: { triggerNotification: vi.fn(async () => undefined) },
}));

import handler from '@/pages/api/licitaciones/[id]/advance';

const MENSAJE = 'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.';
const LIC = '22222222-2222-4222-8222-222222222222';
const ATE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ATE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function seed(estado: string, totals: [number | null, number | null]) {
  const db = createMemoryTenderDb();
  db.tables.licitaciones = [{ id: LIC, school_id: 1, estado, numero_licitacion: 'LIC-1-2026-001' }];
  db.tables.licitacion_ates = [
    { id: ATE_A, licitacion_id: LIC, nombre_ate: 'ATE Inventada A', propuesta_url: 'x/a.pdf', puntaje_total: totals[0], es_ganador: totals[0] !== null },
    { id: ATE_B, licitacion_id: LIC, nombre_ate: 'ATE Inventada B', propuesta_url: 'x/b.pdf', puntaje_total: totals[1], es_ganador: totals[1] === totals[0] },
  ];
  db.tables.licitacion_documentos = [{ id: 'd1', licitacion_id: LIC, tipo: 'evaluacion_firmada', nombre: 'acta-firmada-a-mano.pdf' }];
  db.tables.licitacion_historial = [];
  db.tables.schools = [];
  return db;
}

/** The memory client, with every select recorded (table and columns asked for). */
function recording(db: ReturnType<typeof createMemoryTenderDb>) {
  return {
    ...db.client,
    from: (table: string) => {
      const chain = db.client.from(table);
      const select = chain.select;
      chain.select = (cols?: string, opts?: unknown) => {
        h.reads.push({ table, cols: String(cols ?? '') });
        return select(cols, opts);
      };
      return chain;
    },
  };
}

function use(db: ReturnType<typeof createMemoryTenderDb>) {
  h.db = db;
  h.reads = [];
  h.client = recording(db);
}

async function advance(target_estado: string) {
  const { req, res } = createMocks({ method: 'POST', query: { id: LIC }, body: { target_estado } });
  await handler(req as any, res as any);
  return { status: res._getStatusCode(), json: res._getJSONData() };
}

const tender = () => h.db.tables.licitaciones[0];

beforeEach(() => { use(seed('evaluacion_pendiente', [86, 86])); });

describe('advance — a tie at the top does not move on to the award (LIC-D16)', () => {
  it('a signed Acta and two providers tied at the top: 409 with the sentence, the state unchanged', async () => {
    const r = await advance('adjudicacion_pendiente');
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE);
    expect(tender().estado).toBe('evaluacion_pendiente');
    expect(h.db.writes).toEqual([]);
  });

  it('without a tie: advances as today', async () => {
    use(seed('evaluacion_pendiente', [86, 70]));
    const r = await advance('adjudicacion_pendiente');
    expect(r.status).toBe(200);
    expect(tender().estado).toBe('adjudicacion_pendiente');
    expect(h.db.tables.licitacion_historial.map((x: any) => x.accion)).toEqual(['Avanzado a Adjudicacion Pendiente']);
  });

  it('a provider without a proposal does not count for the tie', async () => {
    use(seed('evaluacion_pendiente', [86, 70]));
    h.db.tables.licitacion_ates.push({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', licitacion_id: LIC, propuesta_url: null, puntaje_total: 86 });
    const r = await advance('adjudicacion_pendiente');
    expect(r.status).toBe(200);
    expect(tender().estado).toBe('adjudicacion_pendiente');
  });

  it('a failed read of the providers: 500, the state unchanged', async () => {
    h.db.failSelect.licitacion_ates = 'synthetic failure';
    const r = await advance('adjudicacion_pendiente');
    expect(r.status).toBe(500);
    expect(tender().estado).toBe('evaluacion_pendiente');
    expect(h.db.writes).toEqual([]);
  });

  it('other targets never read the providers\' totals (propuestas_pendientes → evaluacion_pendiente)', async () => {
    use(seed('propuestas_pendientes', [86, 86]));
    const r = await advance('evaluacion_pendiente');
    expect(r.status).toBe(200);
    expect(tender().estado).toBe('evaluacion_pendiente');
    expect(h.reads.some(x => x.table === 'licitacion_ates' && x.cols.includes('puntaje_total'))).toBe(false);
  });
});
