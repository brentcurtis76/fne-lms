// @vitest-environment node
/**
 * LIC-D16 (GENERA fixes F24c): a tie at the top of an evaluation picks no winner
 * (Brent, 20 Nov 2026: "Commission breaks it"). One pure helper names the
 * providers tied at the top; the evaluation route, the Acta route, the advance
 * route and the evaluation screen all use it. Synthetic data only.
 */
import { describe, expect, it } from 'vitest';
import { empateEnPrimerLugar, MENSAJE_EMPATE } from '@/lib/licitaciones/empate';

describe('empateEnPrimerLugar', () => {
  it('names the two tied at the top of three', () => {
    const ids = empateEnPrimerLugar([
      { id: 'a', puntaje_total: 86 },
      { id: 'b', puntaje_total: 66 },
      { id: 'c', puntaje_total: 86 },
    ]);
    expect(new Set(ids)).toEqual(new Set(['a', 'c']));
    expect(ids).toHaveLength(2);
  });

  it('names all three when three tie at the top', () => {
    const ids = empateEnPrimerLugar([
      { id: 'a', puntaje_total: 70 },
      { id: 'b', puntaje_total: 70 },
      { id: 'c', puntaje_total: 70 },
    ]);
    expect(new Set(ids)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('a tie on second place only is no tie', () => {
    expect(empateEnPrimerLugar([
      { id: 'a', puntaje_total: 90 },
      { id: 'b', puntaje_total: 70 },
      { id: 'c', puntaje_total: 70 },
    ])).toEqual([]);
  });

  it('a single provider is never a tie', () => {
    expect(empateEnPrimerLugar([{ id: 'a', puntaje_total: 86 }])).toEqual([]);
  });

  it('an empty list is no tie', () => {
    expect(empateEnPrimerLugar([])).toEqual([]);
  });

  it('ignores rows with a null or undefined total', () => {
    expect(empateEnPrimerLugar([
      { id: 'a', puntaje_total: 86 },
      { id: 'b', puntaje_total: null },
      { id: 'c', puntaje_total: undefined },
    ])).toEqual([]);
    expect(new Set(empateEnPrimerLugar([
      { id: 'a', puntaje_total: 86 },
      { id: 'b', puntaje_total: null },
      { id: 'c', puntaje_total: 86 },
    ]))).toEqual(new Set(['a', 'c']));
    expect(empateEnPrimerLugar([
      { id: 'a', puntaje_total: null },
      { id: 'b', puntaje_total: null },
    ])).toEqual([]);
  });

  it('86 and 86.0 are tied; 86.1 and 86 are not', () => {
    expect(new Set(empateEnPrimerLugar([
      { id: 'a', puntaje_total: 86 },
      { id: 'b', puntaje_total: 86.0 },
    ]))).toEqual(new Set(['a', 'b']));
    expect(empateEnPrimerLugar([
      { id: 'a', puntaje_total: 86.1 },
      { id: 'b', puntaje_total: 86 },
    ])).toEqual([]);
  });

  it('the sentence the commission reads', () => {
    expect(MENSAJE_EMPATE).toBe(
      'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.'
    );
  });
});
