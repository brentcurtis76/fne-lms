// @vitest-environment node
/**
 * Diseño 2027, release 4: the act route's tables of body keys (`lib/diseno/seguimiento/payload.ts`,
 * `lib/diseno/cierre/payload.ts`) against the R4 contract, section 3: one table per act of release 4, every code a
 * key may answer with has its sentence, and the generic reader keeps to the table. Invented values.
 */
import { describe, expect, it } from 'vitest';
import { SEGUIMIENTO_ACT_SPECS, parseSpecKeys, specBodyKeys, type ActSpec } from '../../../../lib/diseno/seguimiento/payload';
import { CIERRE_ACT_SPECS } from '../../../../lib/diseno/cierre/payload';
import { PROMESA_ROUTE_ACTS_R4 } from '../../../../lib/diseno/promesas/requests';
import { PROMESA_INVALID_SENTENCES } from '../../../../lib/diseno/promesas/errors';

const ALL: Record<string, ActSpec> = { ...SEGUIMIENTO_ACT_SPECS, ...CIERRE_ACT_SPECS };
const HITO = '0c0c0c0c-0000-4000-8000-000000000201';

describe('the tables', () => {
  it('one table for each act of release 4 the route takes, no more', () => {
    expect(Object.keys(ALL).sort()).toEqual([...PROMESA_ROUTE_ACTS_R4].sort());
  });

  it('every code a key answers with has a sentence', () => {
    for (const spec of Object.values(ALL)) {
      for (const key of spec.keys) {
        for (const code of [key.missing, key.invalid]) if (code) expect(PROMESA_INVALID_SENTENCES).toHaveProperty(code);
      }
    }
  });

  it('the body keys of the contract (brackets), the payload keys of the database', () => {
    expect(specBodyKeys(ALL.avance)).toEqual(['texto', 'links', 'hitoKey']);
    expect(specBodyKeys(ALL.declarar_hito)).toEqual(['hitoKey', 'note', 'links', 'peopleNamed']);
    expect(specBodyKeys(ALL.renegociar)).toEqual(['reason', 'nivel_prometido', 'fecha', 'evidencia', 'condiciones', 'hitos']);
    expect(specBodyKeys(ALL.declarar_cumplimiento)).toEqual([
      'nivelAlcanzado',
      'evidenceLinks',
      'materialLegado',
      'queFunciono',
      'queNoFunciono',
      'queRecomiendo',
    ]);
    expect(ALL.declarar_cumplimiento.keys.map((k) => k.payload)).toEqual([
      'nivel_alcanzado',
      'evidence_links',
      'material_legado',
      'que_funciono',
      'que_no_funciono',
      'que_recomiendo',
    ]);
    expect(ALL.responder_avance.keys.map((k) => k.payload)).toEqual(['avance_id', 'comment']);
    expect(ALL.proponer_reparacion.keys.map((k) => k.payload)).toEqual(['texto', 'nueva_promesa_follows']);
    expect(Object.entries(ALL).filter(([, s]) => s.revisionRequired).map(([a]) => a).sort()).toEqual(
      ['declarar_cumplimiento', 'nueva_promesa', 'renegociar'].sort()
    );
  });
});

describe('parseSpecKeys', () => {
  it('links: the url and, when given, the label; nothing else', () => {
    expect(
      parseSpecKeys(ALL.avance, { texto: 'x', links: [{ url: 'https://a.example.org' }, { url: 'https://b.example.org', label: 'B' }] })
    ).toEqual({ ok: true, payload: { texto: 'x', links: [{ url: 'https://a.example.org' }, { url: 'https://b.example.org', label: 'B' }] } });
    expect(parseSpecKeys(ALL.avance, { texto: 'x', links: [{ url: 'https://a.example.org', label: null }] })).toEqual({
      ok: true,
      payload: { texto: 'x', links: [{ url: 'https://a.example.org' }] },
    });
    expect(parseSpecKeys(ALL.avance, { texto: 'x', links: 'https://a.example.org' })).toEqual({ ok: false, reason: 'missing', code: 'invalid_links' });
  });

  it('a value of the wrong form wins over a missing key; false and 0 are values, not missing', () => {
    expect(parseSpecKeys(ALL.declarar_hito, { hitoKey: 'x' })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.responder_alerta, { condicionId: HITO, resuelta: false })).toEqual({
      ok: true,
      payload: { condicion_id: HITO, resuelta: false },
    });
    expect(parseSpecKeys(CIERRE_ACT_SPECS.declarar_cumplimiento, { nivelAlcanzado: 0 })).toEqual({ ok: false, reason: 'missing', code: 'links_required' });
  });

  it('a text holding a NUL character (U+0000) is refused as a value of the wrong kind, never sent on', () => {
    const NUL = 'a\u0000b';
    const LINK = { url: 'https://a.example.org', label: 'A' };
    const TERMS = { reason: 'x', nivel_prometido: null, fecha: null, evidencia: null, condiciones: [], hitos: [] };
    const CUMPLE = {
      nivelAlcanzado: 3,
      evidenceLinks: [LINK],
      materialLegado: [LINK],
      queFunciono: 'x',
      queNoFunciono: 'x',
      queRecomiendo: 'x',
    };
    // Each answer is the one the same key gives today for a value that is not a string.
    expect(parseSpecKeys(ALL.avance, { texto: NUL })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.avance, { texto: 3 })).toEqual({ ok: false, reason: 'body' });
    for (const key of ['queFunciono', 'queNoFunciono', 'queRecomiendo']) {
      expect(parseSpecKeys(ALL.declarar_cumplimiento, { ...CUMPLE, [key]: NUL }), key).toEqual({ ok: false, reason: 'body' });
    }
    expect(parseSpecKeys(ALL.declarar_cumplimiento, CUMPLE).ok).toBe(true);
    expect(parseSpecKeys(ALL.proponer_reparacion, { texto: NUL, nuevaPromesaFollows: false })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.declarar_satisfaccion, { reconocimiento: NUL })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.hito_satisfaccion, { hitoKey: HITO, reconocimiento: NUL })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.avance, { texto: 'x', links: [{ url: 'https://a.example.org', label: NUL }] })).toEqual({
      ok: false,
      reason: 'missing',
      code: 'invalid_links',
    });
    expect(parseSpecKeys(ALL.avance, { texto: 'x', links: [{ url: 'https://a.example.org/\u0000' }] })).toEqual({
      ok: false,
      reason: 'missing',
      code: 'invalid_links',
    });
    expect(parseSpecKeys(ALL.declarar_cumplimiento, { ...CUMPLE, materialLegado: [{ url: LINK.url, label: NUL }] })).toEqual({
      ok: false,
      reason: 'missing',
      code: 'material_required',
    });
    expect(parseSpecKeys(ALL.rechazar_renegociacion, { comment: NUL })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.declarar_hito, { hitoKey: HITO, note: 'x', links: [LINK], peopleNamed: NUL })).toEqual({
      ok: false,
      reason: 'body',
    });
    expect(parseSpecKeys(ALL.renegociar, { ...TERMS, fecha: NUL })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.renegociar, { ...TERMS, hitos: [{ nombre: NUL }] })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.renegociar, { ...TERMS, hitos: [{ nombre: 3 }] })).toEqual({ ok: false, reason: 'body' });
    expect(parseSpecKeys(ALL.renegociar, { ...TERMS, condiciones: [{ texto: NUL, provider_id: HITO }] })).toEqual({
      ok: false,
      reason: 'body',
    });
    expect(parseSpecKeys(ALL.renegociar, { ...TERMS, condiciones: [{ texto: 'x', provider_id: HITO }], hitos: [{ nombre: 'y' }] }).ok).toBe(true);
  });

  it('present keys pass null on; optional keys leave null out', () => {
    const r = parseSpecKeys(ALL.renegociar, { reason: 'x', nivel_prometido: null, fecha: null, evidencia: null, condiciones: [], hitos: [] });
    expect(r).toEqual({ ok: true, payload: { reason: 'x', nivel_prometido: null, fecha: null, evidencia: null, condiciones: [], hitos: [] } });
    expect(parseSpecKeys(ALL.renegociar, { reason: 'x', nivel_prometido: null, fecha: null, evidencia: null, condiciones: null, hitos: [] })).toEqual({
      ok: false,
      reason: 'body',
    });
    expect(parseSpecKeys(ALL.avance, { texto: 'x', hitoKey: null, links: null })).toEqual({ ok: true, payload: { texto: 'x' } });
  });
});
