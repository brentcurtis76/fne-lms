// @vitest-environment node
/**
 * Diseño 2027, release 3: every error code of the contraparte acts (R3-D2 details) maps to a status and a plain
 * Spanish sentence; the database's own text never passes.
 */
import { describe, expect, it } from 'vitest';
import {
  CONTRAPARTE_GENERAL_SENTENCE,
  CONTRAPARTE_INVALID_SENTENCES,
  CONTRAPARTE_STATE_SENTENCES,
  mapContraparteError,
} from '../../../../lib/diseno/contrapartes/errors';

describe('mapContraparteError', () => {
  it('P0002 not_found: the one 404 body, whatever the message', () => {
    expect(mapContraparteError({ code: 'P0002', message: 'not_found' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(mapContraparteError({ code: 'P0002', message: 'anything else' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
  });

  const table: Array<[string, string, number, string]> = [
    ['22023', 'bad_year', 400, 'Las contrapartes se asignan para 2027 o un año posterior.'],
    ['22023', 'not_a_cargo', 400, 'Esa persona no está a cargo de un curso ni de una vía del colegio ese año.'],
    ['22023', 'own_contraparte', 400, 'Nadie puede ser su propia contraparte. Elige a otra persona.'],
    ['22023', 'person_not_eligible', 400, 'Esa persona no puede ser contraparte: necesita un rol activo en el colegio.'],
    ['22023', 'not_a_candidate', 400, 'Esa persona no está entre quienes puedes elegir. Elige a alguien de la lista.'],
    ['55000', 'contraparte_assigned', 409, 'Tu colegio ya te asignó una contraparte, así que no necesitas elegir.'],
    ['55000', 'already_chosen', 409, 'Ya elegiste tu contraparte. Esa elección vale para todas las promesas de este diseño.'],
  ];
  it.each(table)('%s %s: %i with its sentence and the code', (code, message, status, sentence) => {
    expect(mapContraparteError({ code, message: ` ${message} ` })).toEqual({ status, body: { error: sentence, code: message } });
  });

  it('every sentence of the tables is tested above, and none is the general one', () => {
    const keys = [...Object.keys(CONTRAPARTE_INVALID_SENTENCES), ...Object.keys(CONTRAPARTE_STATE_SENTENCES)].sort();
    expect(keys).toEqual(table.map((row) => row[1]).sort());
    for (const s of [...Object.values(CONTRAPARTE_INVALID_SENTENCES), ...Object.values(CONTRAPARTE_STATE_SENTENCES)]) {
      expect(s).not.toBe(CONTRAPARTE_GENERAL_SENTENCE);
    }
  });

  it('a known code with an unknown message: its status, the general sentence, no code, no database text', () => {
    expect(mapContraparteError({ code: '22023', message: 'invalid input syntax for type uuid' })).toEqual({
      status: 400,
      body: { error: CONTRAPARTE_GENERAL_SENTENCE },
    });
    expect(mapContraparteError({ code: '55000', message: 'year_confirmed' })).toEqual({
      status: 409,
      body: { error: CONTRAPARTE_GENERAL_SENTENCE },
    });
    // A message of another table never crosses over.
    expect(mapContraparteError({ code: '55000', message: 'not_a_candidate' }).body).toEqual({ error: CONTRAPARTE_GENERAL_SENTENCE });
    expect(mapContraparteError({ code: '22023', message: 'already_chosen' }).body).toEqual({ error: CONTRAPARTE_GENERAL_SENTENCE });
  });

  it('anything else: 500 with the general sentence', () => {
    for (const error of [{ code: '23505', message: 'duplicate key' }, { code: '42501' }, null, undefined, 'texto', {}]) {
      expect(mapContraparteError(error)).toEqual({ status: 500, body: { error: CONTRAPARTE_GENERAL_SENTENCE } });
    }
  });

  it('the inherited keys of an object are not messages', () => {
    expect(mapContraparteError({ code: '22023', message: 'toString' }).body).toEqual({ error: CONTRAPARTE_GENERAL_SENTENCE });
  });
});
