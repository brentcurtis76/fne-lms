// @vitest-environment node
/**
 * «Diseño 2027», release 3: the five levels, their names and their marks; nothing clamped.
 */
import { describe, expect, it } from 'vitest';
import { LEVELS, LEVEL_NAMES, isLevel, levelMark, levelName, nextLevel } from '@/lib/diseno/shared/levels';
import { MATURITY_LEVELS } from '@/types/assessment-builder';

describe('levels', () => {
  it('names the five levels exactly as the platform does, in order', () => {
    expect(LEVELS).toEqual([0, 1, 2, 3, 4]);
    expect(LEVELS.map((n) => LEVEL_NAMES[n])).toEqual(['Por Comenzar', 'Incipiente', 'En Desarrollo', 'Avanzado', 'Consolidado']);
    expect(LEVELS.map((n) => LEVEL_NAMES[n])).toEqual(MATURITY_LEVELS.map((l) => l.label));
  });

  it('accepts only the integers 0 to 4', () => {
    for (const n of LEVELS) expect(isLevel(n)).toBe(true);
    for (const x of [-1, 5, 2.5, '2', null, undefined, NaN, Infinity, {}]) {
      expect(isLevel(x)).toBe(false);
      expect(levelName(x)).toBeNull();
      expect(levelMark(x)).toBeNull();
      expect(nextLevel(x)).toBeNull();
    }
  });

  it('gives a mark with text, never colour alone', () => {
    expect(levelName(2)).toBe('En Desarrollo');
    expect(levelMark(2)).toEqual({ level: 2, mark: 'N2', name: 'En Desarrollo', label: 'Nivel 2: En Desarrollo' });
    expect(levelMark(0)?.mark).toBe('N0');
  });

  it('suggests only the next level up', () => {
    expect(nextLevel(1)).toBe(2);
    expect(nextLevel(4)).toBeNull();
  });
});
