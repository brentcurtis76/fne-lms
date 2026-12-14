// @vitest-environment node
/**
 * Diseño 2027, releases 3 and 4: what the promesa routes accept before any database call. The act route's acts are
 * exactly the acts a person performs in the shared state rows (no 'editar', no 'system'); release 4's acts read the
 * body keys of the R4 contract, section 3, and refuse any other key.
 */
import { describe, expect, it } from 'vitest';
import { TRANSITIONS } from '../../../../lib/diseno/shared';
import {
  PROMESA_ROUTE_ACTS,
  PROMESA_ROUTE_ACTS_R3,
  PROMESA_ROUTE_ACTS_R4,
  actNeedsRevision,
  parseActBody,
  parseCreateBody,
  parsePromesaFields,
  parseRouteAct,
  parseSaveBody,
  releaseFourPersonActs,
  releaseThreePersonActs,
} from '../../../../lib/diseno/promesas/requests';

const TERMS = '0f0f0f0f-0000-4000-8000-000000000001';
const COND = '0b0b0b0b-0000-4000-8000-000000000101';
const base = { expectedState: 'propuesta', expectedRound: 1, expectedTermsId: TERMS };

describe('the acts of the route', () => {
  it('are exactly the acts a person performs in releases 3 and 4, without editar', () => {
    expect([...PROMESA_ROUTE_ACTS_R3].sort()).toEqual([...releaseThreePersonActs()].sort());
    expect(PROMESA_ROUTE_ACTS_R3).toEqual(['proponer', 'eliminar', 'aceptar', 'devolver', 'cuenta_conmigo', 'no_puedo', 'retirar', 'revocar']);
    expect([...PROMESA_ROUTE_ACTS_R4]).toEqual(releaseFourPersonActs());
    expect(PROMESA_ROUTE_ACTS_R4).toHaveLength(19);
    expect(PROMESA_ROUTE_ACTS).toEqual([...PROMESA_ROUTE_ACTS_R3, ...PROMESA_ROUTE_ACTS_R4]);
    const personActs = new Set(TRANSITIONS.filter((t) => t.actorKind !== 'system' && t.act !== 'editar').map((t) => t.act));
    expect([...PROMESA_ROUTE_ACTS].sort()).toEqual([...personActs].sort());
  });

  it('editar, system acts and unknown words are not acts of the route', () => {
    for (const act of ['editar', 'cambio_contraparte', 'cambio_a_cargo', 'borrar', '', null, 7, 'PROPONER', 'RENEGOCIAR', 'reconocer']) {
      expect(parseRouteAct(act)).toBeNull();
    }
    for (const act of PROMESA_ROUTE_ACTS) expect(parseRouteAct(act)).toBe(act);
  });

  it('expectedRevision is required for proponer, renegociar, declarar_cumplimiento and nueva_promesa only', () => {
    expect(PROMESA_ROUTE_ACTS.filter(actNeedsRevision)).toEqual(['proponer', 'renegociar', 'declarar_cumplimiento', 'nueva_promesa']);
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
      ['aceptar', { act: 'aceptar', ...base, comment: 'a\u0000b' }],
      ['revocar', { act: 'revocar', ...base, reason: 'a\u0000b' }],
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

  it('fields: a text holding a NUL character (U+0000) is refused as a value of the wrong kind, never sent on', () => {
    for (const key of ['practica_key', 'fecha', 'evidencia', 'en_apoyo_de']) {
      expect(parsePromesaFields({ [key]: 'a\u0000b' }), key).toBeNull();
      expect(parsePromesaFields({ [key]: 3 }), key).toBeNull();
      expect(parseCreateBody({ fields: { [key]: 'a\u0000b' } }), key).toEqual({ ok: false, reason: 'body' });
      expect(parseSaveBody({ expectedState: 'borrador', expectedRevision: 2, fields: { [key]: 'a\u0000b' } }), key).toEqual({
        ok: false,
        reason: 'body',
      });
    }
    expect(parsePromesaFields({ fecha: null, evidencia: null, en_apoyo_de: null })).toEqual({ fecha: null, evidencia: null, en_apoyo_de: null });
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

const HITO = '0c0c0c0c-0000-4000-8000-000000000201';
const AVANCE = '0d0d0d0d-0000-4000-8000-000000000301';
const P = { expectedState: 'prometida', expectedRound: 1, expectedTermsId: TERMS };
const ok = (act: string, payload: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  ok: true,
  value: { act, expectedState: 'prometida', expectedRound: 1, expectedTermsId: TERMS, payload, ...extra },
});
const LINK = { url: 'https://docs.example.org/plan', label: 'Plan de clase' };

describe('parseActBody, release 4 (R4 contract, section 3)', () => {
  it('each act sends its keys under the database’s names; ids in lower case', () => {
    expect(parseActBody('avance', { act: 'avance', ...P, texto: 'Primera sesión hecha.', links: [LINK], hitoKey: HITO.toUpperCase() })).toEqual(
      ok('avance', { texto: 'Primera sesión hecha.', links: [LINK], hito_key: HITO })
    );
    expect(parseActBody('avance', { act: 'avance', ...P, texto: 'Sin hito.', hitoKey: null })).toEqual(ok('avance', { texto: 'Sin hito.' }));
    expect(
      parseActBody('declarar_hito', { act: 'declarar_hito', ...P, hitoKey: HITO, note: 'Hecho con el curso.', links: [{ url: LINK.url }], peopleNamed: 'Irene Soto' })
    ).toEqual(ok('declarar_hito', { hito_key: HITO, note: 'Hecho con el curso.', links: [{ url: LINK.url }], people_named: 'Irene Soto' }));
    expect(parseActBody('alerta_condicion', { act: 'alerta_condicion', ...P, condicionId: COND, comment: 'No llegó la hora.' })).toEqual(
      ok('alerta_condicion', { condicion_id: COND, comment: 'No llegó la hora.' })
    );
    expect(parseActBody('dicha_ante_claustro', { act: 'dicha_ante_claustro', ...P, fecha: '2027-04-12' })).toEqual(
      ok('dicha_ante_claustro', { fecha: '2027-04-12' })
    );
    expect(parseActBody('hito_satisfaccion', { act: 'hito_satisfaccion', ...P, hitoKey: HITO, reconocimiento: 'Gracias, Marta.' })).toEqual(
      ok('hito_satisfaccion', { hito_key: HITO, reconocimiento: 'Gracias, Marta.' })
    );
    expect(parseActBody('hito_devolver', { act: 'hito_devolver', ...P, hitoKey: HITO, comment: 'Falta el enlace.' })).toEqual(
      ok('hito_devolver', { hito_key: HITO, comment: 'Falta el enlace.' })
    );
    expect(parseActBody('responder_avance', { act: 'responder_avance', ...P, avanceId: AVANCE, comment: 'Bien.' })).toEqual(
      ok('responder_avance', { avance_id: AVANCE, comment: 'Bien.' })
    );
    expect(parseActBody('responder_alerta', { act: 'responder_alerta', ...P, condicionId: COND, resuelta: false })).toEqual(
      ok('responder_alerta', { condicion_id: COND, resuelta: false })
    );
    expect(parseActBody('aceptar_renegociacion', { act: 'aceptar_renegociacion', ...P, expectedState: 'en_renegociacion' })).toMatchObject({
      ok: true,
      value: { payload: {} },
    });
    expect(parseActBody('retirar_renegociacion', { act: 'retirar_renegociacion', ...P, expectedRevision: 7 })).toMatchObject({
      ok: true,
      value: { payload: { expected_revision: 7 } },
    });
  });

  it('renegociar: reason and the new terms under the save’s names, every key present, null allowed', () => {
    const terms = {
      nivel_prometido: 3,
      fecha: '2027-11-30',
      evidencia: null,
      condiciones: [{ condicion_key: null, texto: 'Una hora', provider_id: COND }],
      hitos: [{ hito_key: HITO, nombre: 'Taller', mes_inicio: '2027-05', fecha_fin: '2027-06-30', evidencia: 'Fotos' }],
    };
    expect(parseActBody('renegociar', { act: 'renegociar', ...P, expectedRevision: 5, reason: 'Cambió el calendario.', ...terms })).toEqual(
      ok('renegociar', { reason: 'Cambió el calendario.', ...terms, expected_revision: 5 })
    );
    expect(parseActBody('renegociar', { act: 'renegociar', ...P, reason: 'x', ...terms })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('renegociar', { act: 'renegociar', ...P, expectedRevision: 5, reason: ' ', ...terms })).toEqual({
      ok: false,
      reason: 'missing',
      code: 'reason_required',
    });
    const { hitos: _h, ...withoutHitos } = terms;
    void _h;
    expect(parseActBody('renegociar', { act: 'renegociar', ...P, expectedRevision: 5, reason: 'x', ...withoutHitos })).toEqual({ ok: false, reason: 'body' });
    expect(
      parseActBody('renegociar', { act: 'renegociar', ...P, expectedRevision: 5, reason: 'x', ...terms, hitos: [{ nombre: 'T', estado: 'cerrado' }] })
    ).toEqual({ ok: false, reason: 'body' });
  });

  it('the closing acts', () => {
    const cumplimiento = {
      nivelAlcanzado: 0,
      evidenceLinks: [LINK],
      materialLegado: [LINK],
      queFunciono: 'Las duplas.',
      queNoFunciono: 'El horario.',
      queRecomiendo: 'Empezar en marzo.',
    };
    expect(parseActBody('declarar_cumplimiento', { act: 'declarar_cumplimiento', ...P, expectedRevision: 9, ...cumplimiento })).toEqual(
      ok('declarar_cumplimiento', {
        nivel_alcanzado: 0,
        evidence_links: [LINK],
        material_legado: [LINK],
        que_funciono: 'Las duplas.',
        que_no_funciono: 'El horario.',
        que_recomiendo: 'Empezar en marzo.',
        expected_revision: 9,
      })
    );
    const refused = (over: Record<string, unknown>) =>
      parseActBody('declarar_cumplimiento', { act: 'declarar_cumplimiento', ...P, expectedRevision: 9, ...cumplimiento, ...over });
    expect(refused({ nivelAlcanzado: 5 })).toEqual({ ok: false, reason: 'missing', code: 'nivel_alcanzado_required' });
    expect(refused({ nivelAlcanzado: undefined })).toEqual({ ok: false, reason: 'missing', code: 'nivel_alcanzado_required' });
    expect(refused({ evidenceLinks: [] })).toEqual({ ok: false, reason: 'missing', code: 'links_required' });
    expect(refused({ evidenceLinks: [{ url: 3 }] })).toEqual({ ok: false, reason: 'missing', code: 'invalid_links' });
    expect(refused({ materialLegado: [{ url: LINK.url }] })).toEqual({ ok: false, reason: 'missing', code: 'material_required' });
    expect(refused({ queRecomiendo: '' })).toEqual({ ok: false, reason: 'missing', code: 'texts_required' });
    expect(refused({ expectedRevision: undefined })).toEqual({ ok: false, reason: 'revision' });

    expect(parseActBody('abrir_reclamo', { act: 'abrir_reclamo', ...P, texto: 'Esperaba el taller en junio.' })).toEqual(
      ok('abrir_reclamo', { texto: 'Esperaba el taller en junio.' })
    );
    expect(parseActBody('declarar_satisfaccion', { act: 'declarar_satisfaccion', ...P, reconocimiento: 'Gracias.' })).toEqual(
      ok('declarar_satisfaccion', { reconocimiento: 'Gracias.' })
    );
    expect(parseActBody('proponer_reparacion', { act: 'proponer_reparacion', ...P, texto: 'Un taller extra.', nuevaPromesaFollows: true })).toEqual(
      ok('proponer_reparacion', { texto: 'Un taller extra.', nueva_promesa_follows: true })
    );
    expect(parseActBody('proponer_reparacion', { act: 'proponer_reparacion', ...P, texto: 'Un taller extra.' })).toEqual({ ok: false, reason: 'body' });
    expect(parseActBody('aceptar_reparacion', { act: 'aceptar_reparacion', ...P })).toEqual(ok('aceptar_reparacion', {}));
    expect(parseActBody('devolver_reparacion', { act: 'devolver_reparacion', ...P })).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(parseActBody('nueva_promesa', { act: 'nueva_promesa', ...P })).toEqual({ ok: false, reason: 'revision' });
    expect(parseActBody('nueva_promesa', { act: 'nueva_promesa', ...P, expectedRevision: 2 })).toEqual(ok('nueva_promesa', { expected_revision: 2 }));
  });

  it('a missing key gets the database’s own code', () => {
    const miss = (act: Parameters<typeof parseActBody>[0], body: Record<string, unknown>) => parseActBody(act, { act, ...P, ...body });
    expect(miss('avance', {})).toEqual({ ok: false, reason: 'missing', code: 'texto_required' });
    expect(miss('declarar_hito', { hitoKey: HITO, links: [LINK] })).toEqual({ ok: false, reason: 'missing', code: 'note_required' });
    expect(miss('declarar_hito', { hitoKey: HITO, note: 'x', links: [] })).toEqual({ ok: false, reason: 'missing', code: 'links_required' });
    expect(miss('declarar_hito', { note: 'x', links: [LINK] })).toEqual({ ok: false, reason: 'body' });
    expect(miss('alerta_condicion', { comment: 'x' })).toEqual({ ok: false, reason: 'missing', code: 'condicion_required' });
    expect(miss('alerta_condicion', { condicionId: COND })).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(miss('dicha_ante_claustro', {})).toEqual({ ok: false, reason: 'missing', code: 'invalid_fecha' });
    expect(miss('dicha_ante_claustro', { fecha: '12-04-2027' })).toEqual({ ok: false, reason: 'missing', code: 'invalid_fecha' });
    expect(miss('hito_satisfaccion', { hitoKey: HITO })).toEqual({ ok: false, reason: 'missing', code: 'reconocimiento_required' });
    expect(miss('responder_avance', { avanceId: AVANCE, comment: '  ' })).toEqual({ ok: false, reason: 'missing', code: 'answer_required' });
    expect(miss('responder_alerta', { condicionId: COND })).toEqual({ ok: false, reason: 'body' });
    expect(miss('rechazar_renegociacion', {})).toEqual({ ok: false, reason: 'missing', code: 'comment_required' });
    expect(miss('abrir_reclamo', {})).toEqual({ ok: false, reason: 'missing', code: 'texto_required' });
    expect(miss('declarar_satisfaccion', {})).toEqual({ ok: false, reason: 'missing', code: 'reconocimiento_required' });
  });

  it('a key of another act, a snake-case body key or a value of the wrong kind is the body’s 400', () => {
    const bad = (act: Parameters<typeof parseActBody>[0], body: Record<string, unknown>) => parseActBody(act, { act, ...P, ...body });
    expect(bad('avance', { texto: 'x', hito_key: HITO })).toEqual({ ok: false, reason: 'body' });
    expect(bad('avance', { texto: 'x', comment: 'y' })).toEqual({ ok: false, reason: 'body' });
    expect(bad('avance', { texto: 3 })).toEqual({ ok: false, reason: 'body' });
    expect(bad('avance', { texto: 'x', links: [{ url: LINK.url, label: 'x', extra: 1 }] })).toEqual({ ok: false, reason: 'missing', code: 'invalid_links' });
    expect(bad('hito_devolver', { hitoKey: 'no-es-id', comment: 'x' })).toEqual({ ok: false, reason: 'body' });
    expect(bad('responder_alerta', { condicionId: COND, resuelta: 'si' })).toEqual({ ok: false, reason: 'body' });
    expect(bad('aceptar_reparacion', { comment: 'x' })).toEqual({ ok: false, reason: 'body' });
    expect(bad('nueva_promesa', { expectedRevision: 1, practica_key: 'ev-1-1' })).toEqual({ ok: false, reason: 'body' });
    expect(bad('retirar_renegociacion', { expectedState: 'aceptada' })).toEqual({ ok: false, reason: 'body' });
  });
});
