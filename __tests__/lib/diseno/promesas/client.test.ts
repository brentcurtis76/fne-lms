// @vitest-environment jsdom
/**
 * Diseño 2027, releases 3 and 4: the browser's fetchers of the page of one promesa (`lib/diseno/promesas/client.ts`).
 * The addresses; the view kept only in its form and with only the known offers (release 4's acts kept with what they
 * are about; a system act or an unknown word dropped); release 4's view keys only when the database sends them; the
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
const TERMS2 = '0f5a0000-0000-4000-8000-000000000002';
const HITO = '0b5a0000-0000-4000-8000-0000000000b1';
const AVANCE = '0e5a0000-0000-4000-8000-000000000001';
const REPARACION = '0e5a0000-0000-4000-8000-000000000002';
const RECONOCIMIENTO = '0e5a0000-0000-4000-8000-000000000003';

/** Release 4's keys of the view, as the R4 contract (section 4) gives them, with keys nobody may receive. */
const R4_HITO = {
  hito_id: '0b5a0000-0000-4000-8000-000000000001',
  hito_key: HITO,
  nombre: 'Taller',
  mes_inicio: '2027-05-01',
  fecha_fin: '2027-06-30',
  evidencia: 'Fotos',
  state: 'cumplimiento_declarado',
  declared_at: '2027-06-20T12:00:00Z',
  declared_note: 'Hecho con el curso.',
  declared_links: [{ url: 'https://docs.example.org/acta' }, { url: 7 }],
  people_named: 'Irene Soto',
  reconocimiento: null,
  closed_at: null,
  returned_comment: null,
  secreto: 'x',
};
const R4_CONDICION = {
  condicion_id: COND,
  condicion_key: KEY,
  texto: 'Una hora',
  provider_name: 'Raúl Pinto',
  answer: 'cuenta_conmigo',
  mine: false,
  alert_state: 'not_met',
  alert_comment: 'No llegó la hora.',
  alert_at: '2027-06-01T12:00:00Z',
  alert_answer_comment: null,
};
const R4_KEYS = {
  avances: [
    { avance_id: AVANCE, hito_key: null, texto: 'Primera sesión hecha.', links: [], author_name: 'Marta Ríos', created_at: '2027-05-02T13:00:00Z', answer_text: null, answered_by_name: null, answered_at: null, author_id: 'secreto' },
    { avance_id: 'no-es-id', texto: 'x' },
  ],
  renegociacion: {
    terms_id: TERMS2,
    terms_no: 2,
    reason: 'Cambió el calendario.',
    nivel_prometido: 3,
    fecha: '2027-12-15',
    evidencia: 'Las rúbricas',
    created_at: '2027-06-10T12:00:00Z',
    contraparte_accepted: false,
    condiciones: [{ condicion_id: COND, condicion_key: KEY, texto: 'Una hora', provider_name: 'Raúl Pinto', answer: 'pending', mine: false, alert_state: 'none' }],
    hitos: [{ hito_id: '0b5a0000-0000-4000-8000-000000000002', hito_key: HITO, nombre: 'Taller', state: 'pendiente', declared_links: null }],
  },
  terminos_anteriores: [
    { id: TERMS, no: 1, kind: 'original', status: 'agreed', nivel_partida: 1, nivel_prometido: 3, fecha: '2027-11-30', evidencia: 'Las rúbricas', reason: null, decided_at: '2027-03-01T12:00:00Z' },
  ],
  cierre: null,
  reclamo: {
    texto: 'Esperaba el taller en junio.',
    opened_by_name: 'Lucía Mena',
    opened_at: '2027-07-01T12:00:00Z',
    opened_by: 'secreto',
    reparaciones: [
      { reparacion_id: REPARACION, round_no: 1, texto: 'Un taller extra.', nueva_promesa_follows: true, proposed_at: '2027-07-03T12:00:00Z', decision: 'pending', decision_comment: null, decided_at: null },
      { reparacion_id: REPARACION, decision: 'otra' },
    ],
  },
  reconocimientos: [
    { reconocimiento_id: RECONOCIMIENTO, hito_key: HITO, author_name: 'Carla Núñez', texto: 'Gracias.', created_at: '2027-06-01T12:00:00Z', mine: false, author_id: 'secreto' },
  ],
  puede_reconocer: { promesa: false, hito_keys: [HITO, 'x'] },
  nace_de: { promesa_id: PROMESA, practica_name: 'Construcción de rúbricas', state: 'cerrada_con_reparacion' },
  registro_posterior: { nivel: 2, registered_month: '2027-10', score: 2.4 },
  puede: [
    { act: 'hito_satisfaccion', hito_key: HITO },
    { act: 'responder_avance', avance_id: AVANCE },
    { act: 'aceptar_renegociacion' },
    { act: 'hito_devolver', hito_key: 'no-es-id' },
    { act: 'cambio_a_cargo' },
  ],
};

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
    expect(view.puede).toEqual([
      { act: 'cuenta_conmigo', condicion_id: COND },
      { act: 'no_puedo', condicion_id: COND },
      { act: 'renegociar' },
      { act: 'declarar_cumplimiento' },
      { act: 'editar' },
    ]);
    expect(view.caller).toEqual({ is_realizador: false, is_contraparte: false, is_provider: true });
    expect(JSON.stringify(view)).not.toContain('undefined');
    expect(Object.values(view).some((v) => v === undefined)).toBe(false);
  });

  it('a release-3 answer reads as before: no release-4 key is added', () => {
    const view = readPromesaView(RAW)!;
    for (const key of ['avances', 'renegociacion', 'terminos_anteriores', 'cierre', 'reclamo', 'reconocimientos', 'puede_reconocer', 'nace_de', 'registro_posterior']) {
      expect(view).not.toHaveProperty(key);
    }
    expect(view.condiciones[0]).not.toHaveProperty('alert_state');
  });

  it('release 4: the new keys, each kept in its form; offers name their hito, avance or condición', () => {
    const view = readPromesaView({ ...RAW, state: 'en_renegociacion', ...R4_KEYS, hitos: [R4_HITO], condiciones: [R4_CONDICION] })!;
    expect(view.hitos[0]).toMatchObject({
      hito_key: HITO,
      state: 'cumplimiento_declarado',
      declared_note: 'Hecho con el curso.',
      declared_links: [{ url: 'https://docs.example.org/acta', label: null }],
      people_named: 'Irene Soto',
      reconocimiento: null,
    });
    expect(view.condiciones[0]).toMatchObject({ alert_state: 'not_met', alert_comment: 'No llegó la hora.', alert_answer_comment: null });
    expect(view.avances).toEqual([
      {
        avance_id: AVANCE,
        hito_key: null,
        texto: 'Primera sesión hecha.',
        links: [],
        author_name: 'Marta Ríos',
        created_at: '2027-05-02T13:00:00Z',
        answer_text: null,
        answered_by_name: null,
        answered_at: null,
      },
    ]);
    expect(view.renegociacion).toMatchObject({ terms_id: TERMS2, terms_no: 2, reason: 'Cambió el calendario.', contraparte_accepted: false });
    expect(view.renegociacion?.hitos[0]).toMatchObject({ hito_key: HITO, declared_links: [] });
    expect(view.renegociacion?.condiciones[0]).toMatchObject({ condicion_id: COND, alert_state: 'none' });
    expect(view.terminos_anteriores).toEqual([
      {
        terms_id: TERMS,
        terms_no: 1,
        kind: 'original',
        status: 'agreed',
        nivel_partida: 1,
        nivel_prometido: 3,
        fecha: '2027-11-30',
        evidencia: 'Las rúbricas',
        reason: null,
        decided_at: '2027-03-01T12:00:00Z',
      },
    ]);
    expect(view.cierre).toBeNull();
    expect(view.reclamo).toEqual({
      texto: 'Esperaba el taller en junio.',
      opened_by_name: 'Lucía Mena',
      opened_at: '2027-07-01T12:00:00Z',
      reparaciones: [
        {
          reparacion_id: REPARACION,
          round_no: 1,
          texto: 'Un taller extra.',
          nueva_promesa_follows: true,
          proposed_at: '2027-07-03T12:00:00Z',
          decision: 'pending',
          decision_comment: null,
          decided_at: null,
        },
      ],
    });
    expect(view.reconocimientos).toEqual([
      { reconocimiento_id: RECONOCIMIENTO, hito_key: HITO, author_name: 'Carla Núñez', texto: 'Gracias.', created_at: '2027-06-01T12:00:00Z', mine: false },
    ]);
    expect(view.puede_reconocer).toEqual({ promesa: false, hito_keys: [HITO] });
    expect(view.nace_de).toEqual({ promesa_id: PROMESA, practica_name: 'Construcción de rúbricas', state: 'cerrada_con_reparacion' });
    expect(view.registro_posterior).toEqual({ nivel: 2, registered_month: '2027-10' });
    expect(view.puede).toEqual([
      { act: 'hito_satisfaccion', hito_key: HITO },
      { act: 'responder_avance', avance_id: AVANCE },
      { act: 'aceptar_renegociacion' },
    ]);
    expect(JSON.stringify(view)).not.toContain('secreto');
    expect(JSON.stringify(view)).not.toContain('score');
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

  it('reads nueva_promesa_id only when the database sends it', () => {
    const done = { promesa_id: PROMESA, state: 'cerrada_con_reparacion', proposal_round: 1, terms_id: TERMS, revision: 9, deleted: false };
    expect(readActResult({ ...done, nueva_promesa_id: TERMS2.toUpperCase() })).toEqual({ ...done, nueva_promesa_id: TERMS2 });
    expect(readActResult({ ...done, nueva_promesa_id: null })).toEqual({ ...done, nueva_promesa_id: null });
    expect(readActResult({ ...done, nueva_promesa_id: 'x' })).toEqual({ ...done, nueva_promesa_id: null });
    expect(readActResult(done)).not.toHaveProperty('nueva_promesa_id');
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

  it('release 4: the route’s body keys as given, nothing undefined', () => {
    expect(actBody(view, { act: 'avance', texto: 'Hecho', hitoKey: undefined })).toEqual({ act: 'avance', ...base, texto: 'Hecho' });
    expect(actBody(view, { act: 'declarar_hito', hitoKey: HITO, note: 'Nota', links: [{ url: 'https://docs.example.org/a' }] })).toEqual({
      act: 'declarar_hito',
      ...base,
      hitoKey: HITO,
      note: 'Nota',
      links: [{ url: 'https://docs.example.org/a' }],
    });
    expect(actBody(view, { act: 'responder_alerta', condicionId: COND, resuelta: false })).toEqual({
      act: 'responder_alerta',
      ...base,
      condicionId: COND,
      resuelta: false,
    });
    expect(actBody(view, { act: 'nueva_promesa' })).toEqual({ act: 'nueva_promesa', ...base });
    expect(actBody(view, { act: 'proponer_reparacion', texto: 'Un taller', nuevaPromesaFollows: false })).toEqual({
      act: 'proponer_reparacion',
      ...base,
      texto: 'Un taller',
      nuevaPromesaFollows: false,
    });
  });
});

describe('fetchPromesaView and actOnPromesa', () => {
  it('both carry a deadline (R4-U6): the request gets an abort signal', async () => {
    await fetchPromesaView(PROMESA);
    await actOnPromesa({ promesa_id: PROMESA, state: 'prometida', proposal_round: 1, terms_id: TERMS, revision: 3 }, { act: 'avance', texto: 'x', links: [], hitoKey: null });
    for (const call of fetchMock.mock.calls as unknown as Array<[string, RequestInit]>) expect(call[1].signal).toBeInstanceOf(AbortSignal);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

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
