// @vitest-environment node
/**
 * Diseño 2027, release 3: every refusal of `diseno_promesa_save` and `diseno_promesa_act` (migration
 * 20261213100200, with the revision mend) becomes its status and its Spanish sentence; the database's own text
 * never reaches a browser. Release 4: the codes of the R4 contract, section 3 (migrations 20261214100000 and
 * 20261214100100), and the sentences an act words its own way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PROMESA_GENERAL_SENTENCE,
  PROMESA_INVALID_SENTENCES,
  PROMESA_STATE_SENTENCES,
  STALE_SENTENCE,
  PROMESA_ACT_SENTENCES,
  invalidSentenceFor,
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
/** Release 4 (R4 contract, section 3: "M11 codes", "M12 codes"). */
const R4_22023 = [
  'texto_required',
  'text_too_long',
  'links_required',
  'invalid_links',
  'unknown_hito',
  'unknown_avance',
  'unknown_condicion',
  'reconocimiento_required',
  'answer_required',
  'note_required',
  'nivel_alcanzado_required',
  'material_required',
  'texts_required',
];
const R4_55000 = [
  'renegotiation_open',
  'hito_not_open',
  'hito_not_declared',
  'already_answered',
  'alert_open',
  'alert_not_open',
  'plazo_vigente',
  'reparacion_pending',
  'no_pending_reparacion',
  'not_closed',
  'hitos_abiertos',
];
const ALL_55000 = ['stale', 'invalid_transition', 'practica_taken', 'promesa_waits', 'no_contraparte', 'already_accepted', ...R4_55000];

describe('mapPromesaError', () => {
  it.each([...new Set([...SAVE_22023, ...ACT_22023, ...R4_22023])])('22023 %s: 400 with its own sentence and the code', (message) => {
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
    expect(Object.keys(PROMESA_INVALID_SENTENCES).sort()).toEqual([...new Set([...SAVE_22023, ...ACT_22023, ...R4_22023])].sort());
    expect(Object.keys(PROMESA_STATE_SENTENCES).sort()).toEqual([...ALL_55000].sort());
  });

  it('every 22023 and 55000 message the release 4 migrations raise has its own sentence (read from the files, not a list)', () => {
    const files = ['20261214100000_diseno_realising.sql', '20261214100100_diseno_closing.sql'];
    const raised = { '22023': new Set<string>(), '55000': new Set<string>() };
    for (const file of files) {
      const sql = readFileSync(join(process.cwd(), 'supabase', 'migrations', file), 'utf8');
      for (const m of sql.matchAll(/RAISE EXCEPTION '([a-z_]+)' USING ERRCODE = '(22023|55000)'/gi)) {
        raised[m[2] as '22023' | '55000'].add(m[1]);
      }
    }
    expect(raised['55000'].has('hitos_abiertos')).toBe(true);
    for (const message of raised['22023']) expect(Object.keys(PROMESA_INVALID_SENTENCES), message).toContain(message);
    for (const message of raised['55000']) expect(Object.keys(PROMESA_STATE_SENTENCES), message).toContain(message);
  });

  it('hitos_abiertos: 409, its code and a sentence that says what to do', () => {
    expect(mapPromesaError({ code: '55000', message: 'hitos_abiertos' }, 'declarar_cumplimiento')).toEqual({
      status: 409,
      body: {
        error: 'Aún hay hitos abiertos. Cierra o retira cada hito antes de declarar el cumplimiento.',
        code: 'hitos_abiertos',
      },
    });
  });

  it('an act words a code its own way where the general sentence would mislead; the code stays the database’s', () => {
    expect(mapPromesaError({ code: '22023', message: 'reason_required' }, 'renegociar')).toEqual({
      status: 400,
      body: { error: 'Escribe por qué quieres renegociar la promesa.', code: 'reason_required' },
    });
    expect(mapPromesaError({ code: '22023', message: 'reason_required' }, 'revocar').body.error).toBe(PROMESA_INVALID_SENTENCES.reason_required);
    expect(mapPromesaError({ code: '55000', message: 'already_accepted' }, 'aceptar_renegociacion').body).toEqual({
      error: PROMESA_ACT_SENTENCES.aceptar_renegociacion.already_accepted,
      code: 'already_accepted',
    });
    expect(mapPromesaError({ code: '22023', message: 'some new check' }, 'renegociar')).toEqual({ status: 400, body: { error: PROMESA_GENERAL_SENTENCE } });
    expect(invalidSentenceFor('toString', 'comment_required')).toBe(PROMESA_INVALID_SENTENCES.comment_required);
    expect(invalidSentenceFor('avance', 'toString')).toBeNull();
    for (const [act, table] of Object.entries(PROMESA_ACT_SENTENCES)) {
      for (const [code, sentence] of Object.entries(table)) {
        expect(Object.keys({ ...PROMESA_INVALID_SENTENCES, ...PROMESA_STATE_SENTENCES })).toContain(code);
        expect(sentence, `${act} ${code}`).not.toContain('_');
      }
    }
  });

  it('a reclamo is not blame: its sentence says so plainly', () => {
    expect(invalidSentenceFor('abrir_reclamo', 'texto_required')).toMatch(/no busca culpables/);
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
