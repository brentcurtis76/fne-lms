// @vitest-environment node
/**
 * «Diseño 2027», release 3: the states of a promesa, a condición and a hito equal the database's CHECK lists, each
 * with its words; «Plazo vencido» in Chile's day.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONDICION_ALERT_INFO,
  CONDICION_ALERT_STATES,
  CONDICION_ANSWERS,
  CONDICION_ANSWER_INFO,
  HITO_STATES,
  HITO_STATE_INFO,
  PROMESA_STATES,
  PROMESA_STATE_INFO,
  chileDay,
  isPlazoVencido,
  promesaStateInfo,
} from '@/lib/diseno/shared/states';

const MIGRATION = resolve(__dirname, '../../../../supabase/migrations/20261213100200_diseno_promesas.sql');
const sql = readFileSync(MIGRATION, 'utf8');

/** The quoted words of the first `CHECK (<column> IN (...))` after `anchor`. */
function checkList(anchor: string, column: string): string[] {
  const from = sql.indexOf(anchor);
  expect(from).toBeGreaterThanOrEqual(0);
  const re = new RegExp(`CHECK \\(${column} IN \\(([^)]*)\\)`);
  const m = re.exec(sql.slice(from));
  expect(m).not.toBeNull();
  return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
}

const TONES = ['neutral', 'success', 'warning', 'error', 'info', 'accent'];

describe('promesa states', () => {
  it('are exactly the database list, in its order', () => {
    expect(PROMESA_STATES).toEqual(checkList('CREATE TABLE public.diseno_promesa (', 'state'));
    expect(Object.keys(PROMESA_STATE_INFO)).toEqual([...PROMESA_STATES]);
  });

  it('carry the badge words of PRD 8.1 and an existing kit tone', () => {
    expect(PROMESA_STATES.map((s) => PROMESA_STATE_INFO[s].text)).toEqual([
      'Borrador',
      'Propuesta',
      'Devuelta',
      'Prometida',
      'En renegociación',
      'Revocada',
      'Cumplimiento declarado',
      'Cumplida',
      'En reclamo',
      'Cerrada con reparación',
    ]);
    for (const s of PROMESA_STATES) {
      expect(PROMESA_STATE_INFO[s].state).toBe(s);
      expect(TONES).toContain(PROMESA_STATE_INFO[s].tone);
    }
  });

  it('marks final, audience and release', () => {
    const pick = (f: (s: (typeof PROMESA_STATE_INFO)[keyof typeof PROMESA_STATE_INFO]) => boolean) =>
      PROMESA_STATES.filter((s) => f(PROMESA_STATE_INFO[s]));
    expect(pick((i) => i.final)).toEqual(['revocada', 'cumplida', 'cerrada_con_reparacion']);
    expect(pick((i) => !i.visibleToAudience)).toEqual(['borrador', 'propuesta', 'devuelta']);
    expect(pick((i) => i.release === 3)).toEqual(['borrador', 'propuesta', 'devuelta', 'prometida', 'revocada']);
    expect(promesaStateInfo('nope')).toBeNull();
  });
});

describe('condición and hito states', () => {
  it('are exactly the database lists', () => {
    expect(CONDICION_ANSWERS).toEqual(checkList('CREATE TABLE public.diseno_condicion (', 'answer'));
    expect(CONDICION_ALERT_STATES).toEqual(checkList('CREATE TABLE public.diseno_condicion (', 'alert_state'));
    expect(HITO_STATES).toEqual(checkList('CREATE TABLE public.diseno_hito (', 'state'));
  });

  it('carry their words', () => {
    expect(CONDICION_ANSWERS.map((a) => CONDICION_ANSWER_INFO[a].text)).toEqual(['Espera respuesta', 'Cuenta conmigo', 'No puedo']);
    expect(CONDICION_ALERT_INFO.none.badge).toBeNull();
    expect(CONDICION_ALERT_INFO.not_met.badge?.text).toBe('No se está cumpliendo');
    expect(CONDICION_ALERT_INFO.resolved.badge?.text).toBe('Resuelta');
    expect(HITO_STATES.map((h) => HITO_STATE_INFO[h].text)).toEqual(['Pendiente', 'Cumplimiento declarado', 'Cerrado', 'Devuelto']);
    for (const h of HITO_STATES) expect(TONES).toContain(HITO_STATE_INFO[h].tone);
  });
});

describe('Plazo vencido', () => {
  it('follows the database rule: prometida or en_renegociacion, date before today', () => {
    expect(isPlazoVencido('2027-11-30', 'prometida', '2027-12-01')).toBe(true);
    expect(isPlazoVencido('2027-11-30', 'en_renegociacion', '2027-12-01')).toBe(true);
    expect(isPlazoVencido('2027-11-30', 'prometida', '2027-11-30')).toBe(false);
    for (const s of PROMESA_STATES.filter((x) => x !== 'prometida' && x !== 'en_renegociacion')) {
      expect(isPlazoVencido('2027-01-01', s, '2027-12-31')).toBe(false);
    }
    expect(isPlazoVencido(null, 'prometida', '2027-12-31')).toBe(false);
    expect(isPlazoVencido('2027-02-30', 'prometida', '2027-12-31')).toBe(false);
    expect(isPlazoVencido('2027-11-30', 'prometida', 'mañana')).toBe(false);
    expect(isPlazoVencido('2027-11-30', 'otra', '2027-12-31')).toBe(false);
    expect(isPlazoVencido('2027-11-30', 'prometida', new Date('invalid'))).toBe(false);
  });

  it('compares in Chile\'s day, not UTC', () => {
    // 1 Dec 2027 02:00 UTC is still 30 Nov in Santiago (UTC-3 in summer).
    const instant = new Date('2027-12-01T02:00:00Z');
    expect(chileDay(instant)).toBe('2027-11-30');
    expect(isPlazoVencido('2027-11-30', 'prometida', instant)).toBe(false);
    expect(isPlazoVencido('2027-11-30', 'prometida', new Date('2027-12-01T04:00:00Z'))).toBe(true);
    // Winter (UTC-4): 1 Jul 2027 03:30 UTC is 30 Jun in Santiago.
    expect(chileDay(new Date('2027-07-01T03:30:00Z'))).toBe('2027-06-30');
  });
});
