// @vitest-environment node
/**
 * Diseño 2027, release 3: what the promesa routes accept before any database call. The act route's acts are
 * exactly the release-3 acts a person performs in the shared state rows (no 'editar', no 'system', no release 4).
 */
import { describe, expect, it } from 'vitest';
import { TRANSITIONS } from '../../../../lib/diseno/shared';
import {
  PROMESA_ROUTE_ACTS,
  parseActBody,
  parseCreateBody,
  parsePromesaFields,
  parseRouteAct,
  parseSaveBody,
  releaseThreePersonActs,
} from '../../../../lib/diseno/promesas/requests';

const TERMS = '0f0f0f0f-0000-4000-8000-000000000001';
const COND = '0b0b0b0b-0000-4000-8000-000000000101';
const base = { expectedState: 'propuesta', expectedRound: 1, expectedTermsId: TERMS };

describe('the acts of the route', () => {
  it('are exactly the release-3 acts a person performs, without editar', () => {
    expect([...PROMESA_ROUTE_ACTS].sort()).toEqual([...releaseThreePersonActs()].sort());
    expect(PROMESA_ROUTE_ACTS).toEqual(['proponer', 'eliminar', 'aceptar', 'devolver', 'cuenta_conmigo', 'no_puedo', 'retirar', 'revocar']);
  });

  it('release 4, editar, system acts and unknown words are not acts of the route', () => {
    const release4 = [...new Set(TRANSITIONS.filter((t) => t.release === 4).map((t) => t.act))].filter(
      (a) => !(PROMESA_ROUTE_ACTS as readonly string[]).includes(a)
    );
    expect(release4.length).toBeGreaterThan(10);
    for (const act of [...release4, 'editar', 'cambio_contraparte', 'cambio_a_cargo', 'borrar', '', null, 7, 'PROPONER']) {
      expect(parseRouteAct(act)).toBeNull();
    }
    for (const act of PROMESA_ROUTE_ACTS) expect(parseRouteAct(act)).toBe(act);
  });
});

describe('parseActBody', () => {
  it('proponer needs expectedRevision (the revision reason)', () => {
    expect(parseActBody('proponer', { act: 'proponer', ...base, expectedState: 'borrador', expectedRound: 0 })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('proponer', { act: 'proponer', ...base, expectedRevision: null })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('proponer', { act: 'proponer', ...base, expectedRevision: '3' })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('proponer', { act: 'proponer', ...base, expectedRevision: -1 })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('proponer', { act: 'proponer', ...base, expectedState: 'borrador', expectedRound: 0, expectedRevision: 3 })).toEqual({
      ok: true,
      value: { act: 'proponer', expectedState: 'borrador', expectedRound: 0, expectedTermsId: TERMS, payload: { expected_revision: 3 } },
    });
  });

  it('every other act: expectedRevision optional, checked when given', () => {
    expect(parseActBody('aceptar', { act: 'aceptar', ...base })).toMatchObject({ ok: true, value: { payload: {} } });
    expect(parseActBody('aceptar', { act: 'aceptar', ...base, expectedRevision: 4 })).toMatchObject({ ok: true, value: { payload: { expected_revision: 4 } } });
    expect(parseActBody('aceptar', { act: 'aceptar', ...base, expectedRevision: 1.5 })).toEqual({ ok: false, reason: 'revision' });
  });

  it('each act’s own keys, in the database’s names', () => {
    expect(parseActBody('aceptar', { act: 'aceptar', ...base, comment: 'Bien.' })).toMatchObject({ ok: true, value: { payload: { comment: 'Bien.' } } });
    expect(parseActBody('devolver', { act: 'devolver', ...base, comment: 'Ajusta la fecha.' })).toMatchObject({
      ok: true,
      value: { act: 'devolver', payload: { comment: 'Ajusta la fecha.' } },
    });
    expect(parseActBody('cuenta_conmigo', { act: 'cuenta_conmigo', ...base, condicionId: COND.toUpperCase() })).toMatchObject({
      ok: true,
      value: { payload: { condicion_id: COND } },
    });
    expect(parseActBody('no_puedo', { act: 'no_puedo', ...base, condicionId: COND, comment: 'No tengo horas.' })).toMatchObject({
      ok: true,
      value: { payload: { condicion_id: COND, comment: 'No tengo horas.' } },
    });
    expect(parseActBody('revocar', { act: 'revocar', ...base, expectedState: 'prometida', reason: 'Cambio de curso.' })).toMatchObject({
      ok: true,
      value: { expectedState: 'prometida', payload: { reason: 'Cambio de curso.' } },
    });
    expect(parseActBody('retirar', { act: 'retirar', ...base })).toMatchObject({ ok: true });
    expect(parseActBody('eliminar', { act: 'eliminar', ...base, expectedState: 'borrador', expectedTermsId: null })).toMatchObject({
      ok: true,
      value: { expectedTermsId: null },
    });
  });

  it('a key the act needs, missing or blank: the database’s own message', () => {
    expect(parseActBody('devolver', { act: 'devolver', ...base })).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(parseActBody('devolver', { act: 'devolver', ...base, comment: '   ' })).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(parseActBody('no_puedo', { act: 'no_puedo', ...base, condicionId: COND })).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(parseActBody('cuenta_conmigo', { act: 'cuenta_conmigo', ...base })).toEqual({ ok: false, reason: 'missing', code: 'condicion_required' });
    expect(parseActBody('revocar', { act: 'revocar', ...base, reason: '' })).toEqual({ ok: false, reason: 'missing', code: 'reason_required' });
  });

  it('a key of another act, a wrong kind of value, or the common keys missing: body', () => {
    const bad: Array<[Parameters<typeof parseActBody>[0], Record<string, unknown>]> = [
      ['aceptar', { act: 'aceptar', ...base, reason: 'x' }],
      ['proponer', { act: 'proponer', ...base, expectedRevision: 1, comment: 'x' }],
      ['eliminar', { act: 'eliminar', ...base, state: 'prometida' }],
      ['aceptar', { act: 'aceptar', ...base, comment: 7 }],
      ['cuenta_conmigo', { act: 'cuenta_conmigo', ...base, condicionId: 'c1' }],
      ['aceptar', { act: 'aceptar', expectedRound: 1, expectedTermsId: TERMS }],
      ['aceptar', { act: 'aceptar', ...base, expectedState: 'aceptada' }],
      ['aceptar', { act: 'aceptar', ...base, expectedRound: -1 }],
      ['aceptar', { act: 'aceptar', ...base, expectedRound: '1' }],
      ['aceptar', { act: 'aceptar', expectedState: 'propuesta', expectedRound: 1 }],
      ['aceptar', { act: 'aceptar', ...base, expectedTermsId: 'terms' }],
    ];
    for (const [act, body] of bad) expect(parseActBody(act, body)).toEqual({ ok: false, reason: 'body' });
  });
});

describe('the save and the creation', () => {
  const fields = {
    practica_key: 'ev-1-1',
    nivel_partida: 1,
    nivel_prometido: 3,
    fecha: '2027-11-30',
    evidencia: 'Las rúbricas.',
    en_apoyo_de: null,
    condiciones: [{ texto: 'Una hora', provider_id: '0c0c0c0c-0000-4000-8000-000000000004' }, { condicion_key: COND, texto: null, provider_id: 'x' }],
    hitos: [{ nombre: 'Taller', mes_inicio: '2027-04', fecha_fin: '2027-05-31', evidencia: null }, {}],
  };

  it('fields: the known keys with values of their form pass as they are (values are the database’s to judge)', () => {
    expect(parsePromesaFields(fields)).toEqual(fields);
    expect(parsePromesaFields({})).toEqual({});
    expect(parsePromesaFields({ nivel_partida: 9 })).toEqual({ nivel_partida: 9 });
  });

  it('fields: an unknown key, expected_revision, a wrong kind or a non-object: null', () => {
    for (const raw of [
      null,
      [],
      'x',
      { expected_revision: 1 },
      { estado: 'prometida' },
      { nivel_partida: '1' },
      { fecha: 20271130 },
      { practica_key: null },
      { condiciones: {} },
      { condiciones: [{ texto: 'x' }] },
      { condiciones: [{ texto: 'x', provider_id: 'y', answer: 'cuenta_conmigo' }] },
      { hitos: [{ nombre: 3 }] },
      { hitos: [{ state: 'cerrado' }] },
      { evidencia: undefined },
    ]) {
      expect(parsePromesaFields(raw)).toBeNull();
    }
  });

  it('creation: { fields } only', () => {
    expect(parseCreateBody({ fields: { practica_key: 'ev-1-1' } })).toEqual({ ok: true, value: { practica_key: 'ev-1-1' } });
    for (const body of [undefined, null, {}, { fields: { practica_key: 'ev-1-1' }, expectedRevision: 0 }, { practica_key: 'ev-1-1' }]) {
      expect(parseCreateBody(body)).toEqual({ ok: false, reason: 'body' });
    }
  });

  it('save: expectedState and expectedRevision are required (the revision reason)', () => {
    expect(parseSaveBody({ expectedState: 'borrador', expectedRevision: 2, fields: { fecha: null } })).toEqual({
      ok: true,
      value: { expectedState: 'borrador', expectedRevision: 2, fields: { fecha: null } },
    });
    for (const body of [
      { expectedState: 'borrador', fields: {} },
      { expectedRevision: 2, fields: {} },
      { expectedState: 'borrador', expectedRevision: null, fields: {} },
      { expectedState: 'borrador', expectedRevision: '2', fields: {} },
      { expectedState: 'escrita', expectedRevision: 2, fields: {} },
    ]) {
      expect(parseSaveBody(body)).toEqual({ ok: false, reason: 'revision' });
    }
    for (const body of [null, [], { expectedState: 'borrador', expectedRevision: 2 }, { expectedState: 'borrador', expectedRevision: 2, fields: { x: 1 } }, { expectedState: 'borrador', expectedRevision: 2, fields: {}, act: 'proponer' }]) {
      expect(parseSaveBody(body)).toEqual({ ok: false, reason: 'body' });
    }
  });
});
