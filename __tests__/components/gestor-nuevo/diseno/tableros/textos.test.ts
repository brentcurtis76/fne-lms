/**
 * Diseño 2027, release 3: the words of the boards (`components/gestor-nuevo/diseno/tableros/textos.ts`). States in
 * words (singular and plural), every state in the order once, drafts as a number, dates without a clock, the
 * notice of 12b, the legado's words of «Legados».
 */
import { describe, expect, it } from 'vitest';
import { PROMESA_STATES } from '../../../../../lib/diseno/shared';
import {
  LEGADO_BADGE,
  STATE_ORDER,
  counterName,
  elSubject,
  fechaLarga,
  porEstadoLine,
  proximoHitoDe,
  proximoHitoLine,
  rolesLine,
  sinContraparteNotice,
  stateWord,
} from '../../../../../components/gestor-nuevo/diseno/tableros/textos';

describe('states in words', () => {
  it('the order holds every state exactly once', () => {
    expect([...STATE_ORDER].sort()).toEqual([...PROMESA_STATES].sort());
  });

  it('singular, plural and the counter’s name', () => {
    expect(stateWord('prometida', 1)).toBe('prometida');
    expect(stateWord('prometida', 2)).toBe('prometidas');
    expect(stateWord('borrador', 3)).toBe('borradores');
    expect(stateWord('cumplimiento_declarado', 1)).toBe('con cumplimiento declarado');
    expect(counterName('prometida')).toBe('Prometidas');
    expect(counterName('borrador')).toBe('Borradores');
  });

  it('the line: made promesas first, drafts last, as numbers; null when none', () => {
    expect(porEstadoLine({ borrador: 3, prometida: 2, revocada: 1 })).toBe('2 prometidas · 1 revocada · 3 borradores');
    expect(porEstadoLine({ borrador: 0 })).toBeNull();
    expect(porEstadoLine({})).toBeNull();
  });
});

describe('names and dates', () => {
  it('the short course name and the vía', () => {
    expect(elSubject('5 BASICO A', 'course')).toBe('el 5° A');
    expect(elSubject('Liderazgo', 'via')).toBe('la vía Liderazgo');
  });

  it('a date of the answer, without clock or time zone; the next hito', () => {
    expect(fechaLarga('2027-06-30')).toBe('30 de junio de 2027');
    expect(fechaLarga('2027-13-01')).toBeNull();
    expect(fechaLarga(null)).toBeNull();
    expect(proximoHitoLine({ nombre: 'Hito 2', fecha_fin: '2027-07-01' })).toBe('Hito 2 · 1 de julio de 2027');
    expect(proximoHitoLine({ nombre: 'Cierre', fecha_fin: null })).toBe('Cierre');
    expect(proximoHitoLine(null)).toBe('Sin hitos por delante');
  });

  it('a revoked promesa has no next hito: the board shows its empty mark, whatever the answer gives', () => {
    const hito = { nombre: 'Hito 2', fecha_fin: '2027-07-01' };
    expect(proximoHitoDe({ state: 'revocada', proximo_hito: hito })).toBe('—');
    expect(proximoHitoDe({ state: 'revocada', proximo_hito: null })).toBe('—');
    expect(proximoHitoDe({ state: 'prometida', proximo_hito: hito })).toBe('Hito 2 · 1 de julio de 2027');
    expect(proximoHitoDe({ state: 'prometida', proximo_hito: null })).toBe('Sin hitos por delante');
  });

  it('the notice of picture 12b, the roles, the legado’s words', () => {
    expect(sinContraparteNotice(1)).toBe('1 persona no puede proponer sus promesas porque no tiene contraparte.');
    expect(sinContraparteNotice(3)).toBe('3 personas no pueden proponer sus promesas porque no tienen contraparte.');
    expect(rolesLine(['equipo_directivo', 'otro', 'docente'])).toBe('Equipo directivo, Docente');
    expect(LEGADO_BADGE.entregado.text).toBe('Entregado');
    expect(LEGADO_BADGE.cargado.text).toBe('Legado cargado');
    expect(LEGADO_BADGE.sin_legado.text).toBe('Sin legado');
  });
});
