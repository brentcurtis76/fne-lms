// @vitest-environment node
/**
 * Diseño 2027, release 3: every refusal of `diseno_promesa_save` and `diseno_promesa_act` (migration
 * 20261213100200, with the revision mend) becomes its status and its Spanish sentence; the database's own text
 * never reaches a browser.
 */
import { describe, expect, it } from 'vitest';
import {
  PROMESA_GENERAL_SENTENCE,
  PROMESA_INVALID_SENTENCES,
  PROMESA_STATE_SENTENCES,
  STALE_SENTENCE,
  mapPromesaError,
} from '../../../../lib/diseno/promesas/errors';

/** Every message the two functions raise, by code (the migration's text, read at its lines). */
const SAVE_22023 = [
  'invalid_fields',
  'unknown_field',
  'practica_required',
  'unknown_practica',
  'practica_frozen',
  'invalid_nivel',
  'invalid_fecha',
  'invalid_evidencia',
  'invalid_en_apoyo_de',
  'invalid_condiciones',
  'provider_not_eligible',
  'unknown_condicion',
  'invalid_hitos',
  'unknown_hito',
];
const ACT_22023 = [
  'invalid_payload',
  'comment_too_long',
  'comment_required',
  'reason_required',
  'condicion_required',
  'not_your_condicion',
  'condicion_not_pending',
  'invalid_niveles',
  'invalid_fecha',
  'evidencia_required',
  'hito_required',
  'hito_incomplete',
  'condicion_incomplete',
  'provider_not_eligible',
];
const ALL_55000 = ['stale', 'invalid_transition', 'practica_taken', 'promesa_waits', 'no_contraparte', 'already_accepted'];

describe('mapPromesaError', () => {
  it.each([...new Set([...SAVE_22023, ...ACT_22023])])('22023 %s: 400 with its own sentence and the code', (message) => {
    const mapped = mapPromesaError({ code: '22023', message });
    expect(mapped.status).toBe(400);
    expect(mapped.body.code).toBe(message);
    expect(mapped.body.error).toBe(PROMESA_INVALID_SENTENCES[message]);
    expect(mapped.body.error).not.toBe(PROMESA_GENERAL_SENTENCE);
    expect(mapped.body.error).not.toContain('_');
  });

  it.each(ALL_55000)('55000 %s: 409 with its own sentence and the code', (message) => {
    const mapped = mapPromesaError({ code: '55000', message });
    expect(mapped.status).toBe(409);
    expect(mapped.body).toEqual({ error: PROMESA_STATE_SENTENCES[message], code: message });
    expect(mapped.body.error).not.toContain('_');
  });

  it('the tables hold exactly the messages the functions raise', () => {
    expect(Object.keys(PROMESA_INVALID_SENTENCES).sort()).toEqual([...new Set([...SAVE_22023, ...ACT_22023])].sort());
    expect(Object.keys(PROMESA_STATE_SENTENCES).sort()).toEqual([...ALL_55000].sort());
  });

  it('stale: someone else changed it, reload', () => {
    expect(mapPromesaError({ code: '55000', message: 'stale' }).body.error).toBe(STALE_SENTENCE);
    expect(STALE_SENTENCE).toMatch(/Alguien cambió esta promesa/);
    expect(STALE_SENTENCE).toMatch(/Vuelve a cargarla/);
  });

  it('S13: no_contraparte says that the school has not yet assigned one and that the draft is kept', () => {
    const sentence = mapPromesaError({ code: '55000', message: 'no_contraparte' }).body.error;
    expect(sentence).toMatch(/^Tu colegio aún no te ha asignado una contraparte/);
    expect(sentence).toMatch(/borrador queda guardado/);
  });

  it('P0002: the one 404 body, whatever the message', () => {
    expect(mapPromesaError({ code: 'P0002', message: 'not_found' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(mapPromesaError({ code: 'P0002', message: 'anything' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
  });

  it('an unknown message keeps its status, with the general sentence and no code', () => {
    expect(mapPromesaError({ code: '22023', message: 'some new check' })).toEqual({ status: 400, body: { error: PROMESA_GENERAL_SENTENCE } });
    expect(mapPromesaError({ code: '55000', message: 'toString' })).toEqual({ status: 409, body: { error: PROMESA_GENERAL_SENTENCE } });
  });

  it('any other code, a throw value or nothing: 500, never the database text', () => {
    for (const error of [{ code: 'XX000', message: 'relation "diseno_promesa" internal detail' }, { code: '57014' }, null, undefined, 'texto']) {
      const mapped = mapPromesaError(error);
      expect(mapped).toEqual({ status: 500, body: { error: PROMESA_GENERAL_SENTENCE } });
    }
  });
});
