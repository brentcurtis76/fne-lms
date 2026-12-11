// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the browser's fetchers of the page of one promesa (`lib/diseno/promesas/client.ts`). The
 * addresses; the view kept only in its form and with only the known offers (an act of release 4 is dropped); the
 * act's body (the `expected…` keys from the view, the act's own keys only); the four kinds of answer. Invented ids.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actBody,
  actOnPromesa,
  fetchPromesaView,
  promesaActApi,
  promesaApi,
  promesaEditHref,
  promesaPageHref,
  readActResult,
  readPromesaView,
} from '../../../../lib/diseno/promesas/client';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';
const TERMS = '0f5a0000-0000-4000-8000-000000000001';
const COND = '0c5a0000-0000-4000-8000-000000000001';
const KEY = '0c5a0000-0000-4000-8000-0000000000a1';

const RAW = {
  promesa_id: PROMESA.toUpperCase(),
  diseno_id: DISENO,
  school_id: 501,
  year: 2027,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  state: 'propuesta',
  proposal_round: 1,
  revision: 4,
  terms_id: TERMS,
  practica_key: 'practica-inventada-1',
  area: 'evaluacion',
  via_name: 'Evaluación',
  proceso_name: null,
  practica_name: 'Construcción de rúbricas',
  nivel_partida: 1,
  nivel_prometido: 7,
  fecha: '2027-11-30',
  evidencia: 'Las rúbricas',
  dicha_ante_claustro: null,
  proposed_at: '2026-12-15T15:00:00Z',
  made_at: null,
  closed_at: null,
  realizador_name: 'Marta Ríos',
  contraparte_name: 'Lucía Mena',
  contraparte_accepted: false,
  necesita_contraparte: true,
  espera_realizador: false,
  proponer_bloqueado: 'algo',
  plazo_vencido: false,
  condiciones: [
    { condicion_id: COND, condicion_key: KEY, texto: 'Una hora', provider_name: 'Raúl Pinto', answer: 'pending', mine: true },
    { condicion_id: 'no-es-id', condicion_key: KEY, texto: 'x', answer: 'pending' },
  ],
  hitos: [],
  en_apoyo_de: null,
  sostienen: [],
  historia: [{ acted_at: '2026-12-15T15:00:00Z', act: 'proponer', actor_name: 'Marta Ríos', actor_kind: 'realizador', from_state: 'borrador', to_state: 'propuesta', proposal_round: 1, comment: null }],
  puede: [
    { act: 'cuenta_conmigo', condicion_id: COND },
    { act: 'no_puedo', condicion_id: COND },
    { act: 'renegociar' },
    { act: 'declarar_cumplimiento' },
    { act: 'cambio_contraparte' },
    { act: 'editar' },
  ],
  caller: { is_realizador: false, is_contraparte: false, is_provider: true },
  extra_key: 'nunca',
};

type Answer = { status: number; body: unknown } | 'throw';
let answer: Answer;
const fetchMock = vi.fn(async () => {
  if (answer === 'throw') throw new Error('network');
  const current = answer;
  return { status: current.status, json: async () => current.body } as Response;
});

beforeEach(() => {
  answer = { status: 200, body: RAW };
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('addresses', () => {
  it('names the page, the form, the view and the act', () => {
    expect(promesaPageHref(PROMESA)).toBe(`/diseno/promesas/${PROMESA}`);
    expect(promesaEditHref(DISENO, PROMESA)).toBe(`/diseno/${DISENO}/promesas/nueva?promesa=${PROMESA}`);
    expect(promesaApi(PROMESA)).toBe(`/api/diseno/promesas/${PROMESA}`);
    expect(promesaActApi(PROMESA)).toBe(`/api/diseno/promesas/${PROMESA}/acto`);
  });
});

describe('readPromesaView', () => {
  it('keeps the known keys, lower-cases ids, drops unknown offers, bad rows and bad levels', () => {
    const view = readPromesaView(RAW)!;
    expect(view.promesa_id).toBe(PROMESA);
    expect(view).not.toHaveProperty('extra_key');
    expect(view.nivel_prometido).toBeNull();
    expect(view.proponer_bloqueado).toBeNull();
    expect(view.condiciones).toHaveLength(1);
    expect(view.condiciones[0]).toMatchObject({ condicion_id: COND, answer: 'pending', mine: true, answer_comment: null });
    expect(view.puede).toEqual([{ act: 'cuenta_conmigo', condicion_id: COND }, { act: 'no_puedo', condicion_id: COND }, { act: 'editar' }]);
    expect(view.caller).toEqual({ is_realizador: false, is_contraparte: false, is_provider: true });
    expect(JSON.stringify(view)).not.toContain('undefined');
    expect(Object.values(view).some((v) => v === undefined)).toBe(false);
  });

  it('refuses an answer not of the route’s form', () => {
    expect(readPromesaView(null)).toBeNull();
    expect(readPromesaView([])).toBeNull();
    expect(readPromesaView({ ...RAW, state: 'inventado' })).toBeNull();
    expect(readPromesaView({ ...RAW, revision: -1 })).toBeNull();
    expect(readPromesaView({ ...RAW, caller: null })).toBeNull();
    expect(readPromesaView({ ...RAW, promesa_id: 'x' })).toBeNull();
  });

  it('reads an act’s answer', () => {
    expect(readActResult({ promesa_id: PROMESA, state: 'revocada', proposal_round: 1, terms_id: TERMS, revision: 5, deleted: false })).toEqual({
      promesa_id: PROMESA,
      state: 'revocada',
      proposal_round: 1,
      terms_id: TERMS,
      revision: 5,
      deleted: false,
    });
    expect(readActResult({ promesa_id: PROMESA, state: 'nada' })).toBeNull();
  });
});

describe('actBody', () => {
  const view = { state: 'propuesta' as const, proposal_round: 2, terms_id: null, revision: 9 };
  const base = { expectedState: 'propuesta', expectedRound: 2, expectedTermsId: null, expectedRevision: 9 };

  it('carries the expected keys from the view, expectedTermsId always present', () => {
    expect(actBody(view, { act: 'proponer' })).toEqual({ act: 'proponer', ...base });
    expect(Object.prototype.hasOwnProperty.call(actBody(view, { act: 'retirar' }), 'expectedTermsId')).toBe(true);
  });

  it('adds only the act’s own keys', () => {
    expect(actBody(view, { act: 'aceptar' })).toEqual({ act: 'aceptar', ...base });
    expect(actBody(view, { act: 'aceptar', comment: 'Bien' })).toEqual({ act: 'aceptar', ...base, comment: 'Bien' });
    expect(actBody(view, { act: 'devolver', comment: 'Ajusta' })).toEqual({ act: 'devolver', ...base, comment: 'Ajusta' });
    expect(actBody(view, { act: 'cuenta_conmigo', condicionId: COND })).toEqual({ act: 'cuenta_conmigo', ...base, condicionId: COND });
    expect(actBody(view, { act: 'no_puedo', condicionId: COND, comment: 'No' })).toEqual({ act: 'no_puedo', ...base, condicionId: COND, comment: 'No' });
    expect(actBody(view, { act: 'revocar', reason: 'Licencia' })).toEqual({ act: 'revocar', ...base, reason: 'Licencia' });
    expect(actBody(view, { act: 'eliminar' })).toEqual({ act: 'eliminar', ...base });
  });
});

describe('fetchPromesaView and actOnPromesa', () => {
  it('GET the view with the session’s cookies', async () => {
    const result = await fetchPromesaView(PROMESA);
    expect(result.kind).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(`/api/diseno/promesas/${PROMESA}`, expect.objectContaining({ method: 'GET', credentials: 'same-origin' }));
  });

  it('a 404 is not_found; a body not of the form or a network failure is failed', async () => {
    answer = { status: 404, body: { error: 'No encontrado' } };
    expect(await fetchPromesaView(PROMESA)).toEqual({ kind: 'not_found' });
    answer = { status: 200, body: { nada: true } };
    expect(await fetchPromesaView(PROMESA)).toEqual({ kind: 'failed' });
    answer = 'throw';
    expect(await fetchPromesaView(PROMESA)).toEqual({ kind: 'failed' });
    answer = { status: 500, body: { error: 'No se pudo cargar la promesa. Inténtalo de nuevo.' } };
    expect(await fetchPromesaView(PROMESA)).toEqual({ kind: 'failed', message: 'No se pudo cargar la promesa. Inténtalo de nuevo.' });
  });

  it('POSTs the act and gives a 409 as refused with the route’s sentence', async () => {
    answer = { status: 409, body: { error: 'Alguien cambió esta promesa mientras la tenías abierta.', code: 'stale' } };
    const view = { promesa_id: PROMESA, state: 'prometida' as const, proposal_round: 1, terms_id: TERMS, revision: 3 };
    const result = await actOnPromesa(view, { act: 'revocar', reason: 'Motivo' });
    expect(result).toEqual({ kind: 'refused', status: 409, message: 'Alguien cambió esta promesa mientras la tenías abierta.', code: 'stale' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/diseno/promesas/${PROMESA}/acto`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      act: 'revocar',
      expectedState: 'prometida',
      expectedRound: 1,
      expectedTermsId: TERMS,
      expectedRevision: 3,
      reason: 'Motivo',
    });
  });
});
