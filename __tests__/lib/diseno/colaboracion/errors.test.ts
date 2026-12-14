// @vitest-environment node
/**
 * Diseño 2027, release 3: every error code of the collaborator and comment acts (R3-D4 details) maps to a status
 * and a plain Spanish sentence; the database's own text never passes.
 */
import { describe, expect, it } from 'vitest';
import {
  COLABORACION_GENERAL_SENTENCE,
  COLABORACION_INVALID_SENTENCES,
  COLABORACION_STATE_SENTENCES,
  mapColaboracionError,
} from '../../../../lib/diseno/colaboracion/errors';

describe('mapColaboracionError', () => {
  it('P0002 not_found: the one 404 body, whatever the message', () => {
    expect(mapColaboracionError({ code: 'P0002', message: 'not_found' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(mapColaboracionError({ code: 'P0002', message: 'anything else' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
  });

  const table: Array<[string, string, number, string]> = [
    ['22023', 'no_people', 400, 'Elige al menos a una persona para agregar.'],
    ['22023', 'too_many_people', 400, 'Puedes agregar hasta 100 personas a la vez.'],
    ['22023', 'cannot_add_self', 400, 'Ya estás a cargo de este curso, así que no necesitas agregarte.'],
    [
      '22023',
      'already_contraparte',
      400,
      'Una de las personas que elegiste es tu contraparte: ya ve el curso y comenta como contraparte. Quítala de la selección.',
    ],
    [
      '22023',
      'person_not_eligible',
      400,
      'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.',
    ],
    ['22023', 'invalid_part', 400, 'Esa parte de la promesa ya no está. Comenta la promesa completa o elige otra parte.'],
    ['22023', 'body_required', 400, 'Escribe tu comentario antes de enviarlo.'],
    ['22023', 'body_too_long', 400, 'Tu comentario es demasiado largo: puede tener hasta 4000 caracteres.'],
    ['22023', 'invalid_reply', 400, 'El comentario al que respondes no está en esta conversación.'],
    ['55000', 'comment_deleted', 409, 'Ese comentario fue eliminado, así que ya no se puede cambiar.'],
  ];
  it.each(table)('%s %s: %i with its sentence and the code', (code, message, status, sentence) => {
    expect(mapColaboracionError({ code, message: ` ${message} ` })).toEqual({ status, body: { error: sentence, code: message } });
  });

  it('every sentence of the tables is tested above, and none is the general one', () => {
    const keys = [...Object.keys(COLABORACION_INVALID_SENTENCES), ...Object.keys(COLABORACION_STATE_SENTENCES)].sort();
    expect(keys).toEqual(table.map((row) => row[1]).sort());
    for (const s of [...Object.values(COLABORACION_INVALID_SENTENCES), ...Object.values(COLABORACION_STATE_SENTENCES)]) {
      expect(s).not.toBe(COLABORACION_GENERAL_SENTENCE);
    }
  });

  it('a known code with an unknown message: its status, the general sentence, no code, no database text', () => {
    expect(mapColaboracionError({ code: '22023', message: 'invalid input syntax for type uuid' })).toEqual({
      status: 400,
      body: { error: COLABORACION_GENERAL_SENTENCE },
    });
    expect(mapColaboracionError({ code: '55000', message: 'year_confirmed' })).toEqual({
      status: 409,
      body: { error: COLABORACION_GENERAL_SENTENCE },
    });
    // A message of another table never crosses over.
    expect(mapColaboracionError({ code: '55000', message: 'body_required' }).body).toEqual({ error: COLABORACION_GENERAL_SENTENCE });
    expect(mapColaboracionError({ code: '22023', message: 'comment_deleted' }).body).toEqual({ error: COLABORACION_GENERAL_SENTENCE });
  });

  it('anything else: 500 with the general sentence', () => {
    for (const error of [{ code: '23505', message: 'duplicate key' }, { code: '42501' }, null, undefined, 'texto', {}]) {
      expect(mapColaboracionError(error)).toEqual({ status: 500, body: { error: COLABORACION_GENERAL_SENTENCE } });
    }
  });

  it('the inherited keys of an object are not messages', () => {
    expect(mapColaboracionError({ code: '22023', message: 'toString' }).body).toEqual({ error: COLABORACION_GENERAL_SENTENCE });
  });
});
