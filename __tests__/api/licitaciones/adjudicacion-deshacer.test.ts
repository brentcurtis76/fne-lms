// @vitest-environment node
/**
 * GENERA fixes F24b, LIC-D3: a confirmed award that has no contract yet can be
 * undone by the admin or the encargado of the tender's school
 * (POST /api/licitaciones/[id]/adjudicacion-deshacer). The tender goes back to
 * adjudicacion_pendiente with ganador_es_fne and fecha_adjudicacion cleared;
 * the award data and the Carta stay; one history row; no notification.
 * Uses the in-memory database. Synthetic data only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMocks } from 'node-mocks-http';
import { createMemoryTenderDb } from './memoryTenderDb';

const { h } = vi.hoisted(() => ({
  h: {
    db: null as any,
    roles: [] as Array<Record<string, unknown>>,
    signedIn: true,
    /** When set, the tender's estado is changed to this value just before the guarded update runs. */
    changeBeforeUpdate: null as null | Record<string, unknown>,
  },
}));

vi.mock('@/lib/api-auth', () => ({
  getApiUser: async () => (h.signedIn
    ? { user: { id: '11111111-1111-4111-8111-111111111111' }, error: null }
    : { user: null, error: new Error('signed out') }),
  createServiceRoleClient: () => {
    const client = h.db.client;
    return {
      ...client,
      from: (table: string) => {
        const chain = client.from(table);
        if (table !== 'licitaciones') return chain;
        // The stand-in answers an update with the list of rows it changed; maybeSingle()
        // answers as Supabase does: the one row, or null when none matched.
        const maybeSingle = chain.maybeSingle;
        chain.maybeSingle = async () => {
          const out = await maybeSingle();
          if (out.error || !Array.isArray(out.data)) return out;
          return out.data.length <= 1 ? { data: out.data[0] ?? null, error: null } : { data: null, error: { message: 'more than one row' } };
        };
        if (!h.changeBeforeUpdate) return chain;
        const update = chain.update;
        chain.update = (v: unknown) => {
          Object.assign(h.db.rows('licitaciones')[0], h.changeBeforeUpdate);
          return update(v);
        };
        return chain;
      },
    };
  },
  sendAuthError: (res: any, error: string, status: number) => res.status(status).json({ error }),
  sendApiResponse: (res: any, data: unknown, status = 200) => res.status(status).json({ data }),
  logApiRequest: vi.fn(),
  handleMethodNotAllowed: (res: any) => res.status(405).json({ error: 'method' }),
}));
vi.mock('@/utils/roleUtils', () => ({ getUserRoles: vi.fn(async () => h.roles) }));
vi.mock('@/lib/notificationService', () => ({ default: { triggerNotification: vi.fn(async () => undefined) } }));

import notificationService from '@/lib/notificationService';
import deshacer from '@/pages/api/licitaciones/[id]/adjudicacion-deshacer';

const LIC = '22222222-2222-4222-8222-222222222222';
const ATE_A = '33333333-3333-4333-8333-333333333333';
const CONTRATO = '55555555-5555-4555-8555-555555555555';

const ADMIN = [{ role_type: 'admin', school_id: null, is_active: true }];
const ENCARGADO = [{ role_type: 'encargado_licitacion', school_id: 1, is_active: true }];

const MENSAJE_CONTRATO = 'La licitación ya tiene un contrato: la confirmación no se puede deshacer.';
const MENSAJE_ESTADO = 'Solo se puede deshacer una adjudicación confirmada que aún no tiene contrato.';

const AWARD = {
  ganador_ate_id: ATE_A,
  monto_adjudicado_uf: 450.5,
  condiciones_pago: 'Pago inventado',
  fecha_oferta_ganadora: '2026-11-01',
  contacto_coordinacion_nombre: 'Persona Inventada',
  contacto_coordinacion_email: 'persona@inventada.test',
  contacto_coordinacion_telefono: '+56900000000',
  carta_adjudicacion_url: 'licitaciones/x/adjudicacion/c.docx',
};

function seed(over: Record<string, unknown> = {}) {
  h.db = createMemoryTenderDb();
  h.db.rows('licitaciones').push({
    id: LIC, school_id: 1, numero_licitacion: 'LIC-1-2026-001',
    estado: 'contrato_pendiente', ganador_es_fne: true, fecha_adjudicacion: '2026-11-20', contrato_id: null,
    ...AWARD, ...over,
  });
  h.db.rows('licitacion_ates').push({ id: ATE_A, licitacion_id: LIC, nombre_ate: 'Fundación Inventada', es_fne: true, es_ganador: true });
}

const tender = () => h.db.rows('licitaciones')[0];
const historial = () => h.db.rows('licitacion_historial');

async function call(method = 'POST') {
  const { req, res } = createMocks({ method: method as 'POST', query: { id: LIC }, body: {} as never });
  await deshacer(req, res);
  return { status: res._getStatusCode(), json: res._getJSONData() };
}

beforeEach(() => {
  h.roles = ENCARGADO;
  h.signedIn = true;
  h.changeBeforeUpdate = null;
  seed();
  vi.mocked(notificationService.triggerNotification).mockClear();
});

describe('adjudicacion-deshacer — what is undone', () => {
  it('from contrato_pendiente without contrato_id → 200, back to adjudicacion_pendiente, award data and Carta kept, one history row', async () => {
    const r = await call();
    expect(r.status).toBe(200);
    expect(tender()).toMatchObject({ estado: 'adjudicacion_pendiente', ganador_es_fne: null, fecha_adjudicacion: null, ...AWARD });
    expect(historial()).toHaveLength(1);
    expect(historial()[0]).toMatchObject({
      licitacion_id: LIC,
      accion: 'Confirmación de adjudicación deshecha',
      estado_anterior: 'contrato_pendiente',
      estado_nuevo: 'adjudicacion_pendiente',
    });
    // the providers' flags are not touched, and nothing else is written
    expect(h.db.rows('licitacion_ates')[0]).toMatchObject({ es_fne: true, es_ganador: true });
    expect(h.db.writes.map((w: any) => `${w.table}:${w.op}`)).toEqual(['licitaciones:update', 'licitacion_historial:insert']);
    await new Promise(r2 => setTimeout(r2, 0));
    expect(notificationService.triggerNotification).not.toHaveBeenCalled();
  });

  it('the update is guarded by the state read and by contrato_id null', async () => {
    await call();
    const update = h.db.writes.find((w: any) => w.table === 'licitaciones' && w.op === 'update');
    expect(update.values).toEqual({ estado: 'adjudicacion_pendiente', ganador_es_fne: null, fecha_adjudicacion: null });
    expect(update.filters).toEqual(expect.arrayContaining([`id=${LIC}`, 'estado=contrato_pendiente', 'contrato_id is null']));
  });

  it('from adjudicada_externo → 200 the same', async () => {
    seed({ estado: 'adjudicada_externo', ganador_es_fne: false });
    const r = await call();
    expect(r.status).toBe(200);
    expect(tender()).toMatchObject({ estado: 'adjudicacion_pendiente', ganador_es_fne: null, fecha_adjudicacion: null, ...AWARD });
    expect(historial()).toHaveLength(1);
    expect(historial()[0]).toMatchObject({ estado_anterior: 'adjudicada_externo', estado_nuevo: 'adjudicacion_pendiente' });
  });

  it('by an admin → 200', async () => {
    h.roles = ADMIN;
    const r = await call();
    expect(r.status).toBe(200);
    expect(tender().estado).toBe('adjudicacion_pendiente');
  });
});

describe('adjudicacion-deshacer — what is refused (nothing written)', () => {
  it('contrato_id set → 409', async () => {
    seed({ contrato_id: CONTRATO });
    const r = await call();
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE_CONTRATO);
    expect(h.db.writes).toHaveLength(0);
  });

  it('a contratos row with this tender\'s licitacion_id (not linked yet) → 409', async () => {
    h.db.rows('contratos').push({ id: CONTRATO, licitacion_id: LIC });
    const r = await call();
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE_CONTRATO);
    expect(h.db.writes).toHaveLength(0);
  });

  it('a contratos row of another tender does not block', async () => {
    h.db.rows('contratos').push({ id: CONTRATO, licitacion_id: '22222222-2222-4222-8222-999999999999' });
    const r = await call();
    expect(r.status).toBe(200);
  });

  it.each(['cerrada', 'adjudicacion_pendiente', 'contrato_generado', 'evaluacion_pendiente', 'borrador'])('from %s → 409', async (estado) => {
    seed({ estado });
    const r = await call();
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE_ESTADO);
    expect(h.db.writes).toHaveLength(0);
  });

  it('the state changed between the read and the write (the guarded update matches no row) → 409, no history row', async () => {
    h.changeBeforeUpdate = { estado: 'contrato_generado', contrato_id: CONTRATO };
    const r = await call();
    expect(r.status).toBe(409);
    expect(r.json.error).toBe(MENSAJE_ESTADO);
    expect(tender().estado).toBe('contrato_generado');
    expect(historial()).toHaveLength(0);
  });

  it('a failed contratos read → 500, nothing written', async () => {
    h.db.failSelect.contratos = 'synthetic read failure';
    const r = await call();
    expect(r.status).toBe(500);
    expect(h.db.writes).toHaveLength(0);
  });

  it('a failed update → 500, no history row', async () => {
    h.db.failWrite.match = (w: any) => w.table === 'licitaciones';
    const r = await call();
    expect(r.status).toBe(500);
    expect(historial()).toHaveLength(0);
  });

  it('encargado of another school → 403', async () => {
    h.roles = [{ role_type: 'encargado_licitacion', school_id: 2, is_active: true }];
    const r = await call();
    expect(r.status).toBe(403);
    expect(h.db.writes).toHaveLength(0);
  });

  it('Docente → 403', async () => {
    h.roles = [{ role_type: 'docente', school_id: 1, is_active: true }];
    const r = await call();
    expect(r.status).toBe(403);
    expect(h.db.writes).toHaveLength(0);
  });

  it('signed out → 401', async () => {
    h.signedIn = false;
    const r = await call();
    expect(r.status).toBe(401);
    expect(h.db.writes).toHaveLength(0);
  });

  it('GET → 405', async () => {
    const r = await call('GET');
    expect(r.status).toBe(405);
    expect(h.db.writes).toHaveLength(0);
  });

  it('an unknown tender → 404', async () => {
    h.db.rows('licitaciones').length = 0;
    const r = await call();
    expect(r.status).toBe(404);
    expect(h.db.writes).toHaveLength(0);
  });
});
