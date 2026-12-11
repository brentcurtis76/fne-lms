// @vitest-environment node
/**
 * «Diseño 2027», release 3: course names as people say them («5° A»), one function everywhere.
 */
import { describe, expect, it } from 'vitest';
import { GRADE_SHORT_STEMS, courseShortName, subjectShortLabel } from '@/lib/diseno/shared/courseName';
import { courseLabel } from '@/lib/diseno/ground/shapes';
import { GRADE_LEVEL_LABELS } from '@/types/assessment-builder';

const stored = (grade: string, letter: string) => `${grade.replace(/_/g, ' ').toUpperCase()} ${letter}`;

describe('courseShortName', () => {
  it('says básica, media and pre-básica as people say them', () => {
    expect(courseShortName('5_basico', '5 BASICO A')).toBe('5° A');
    expect(courseShortName('1_basico', '1 BASICO C')).toBe('1° C');
    expect(courseShortName('1_medio', '1 MEDIO A')).toBe('1° Medio A');
    expect(courseShortName('4_medio', '4 MEDIO J')).toBe('4° Medio J');
    expect(courseShortName('kinder', 'KINDER A')).toBe('Kínder A');
    expect(courseShortName('pre_kinder', 'PRE KINDER B')).toBe('Pre-kínder B');
    expect(courseShortName('medio_menor', 'MEDIO MENOR A')).toBe('Medio Menor A');
    expect(courseShortName('medio_mayor', 'MEDIO MAYOR A')).toBe('Medio Mayor A');
  });

  it('knows every grade code of the platform', () => {
    expect(Object.keys(GRADE_SHORT_STEMS).sort()).toEqual(Object.keys(GRADE_LEVEL_LABELS).sort());
  });

  it('never gives two different courses of one school the same short name', () => {
    const seen = new Map<string, string>();
    for (const grade of Object.keys(GRADE_SHORT_STEMS)) {
      for (const letter of 'ABCDEFGHIJ') {
        const short = courseShortName(grade, stored(grade, letter));
        expect(short).not.toBe(stored(grade, letter));
        expect(seen.has(short)).toBe(false);
        seen.set(short, `${grade}/${letter}`);
        expect(subjectShortLabel(stored(grade, letter))).toBe(short);
      }
    }
    expect(seen.size).toBe(16 * 10);
  });

  it('returns a name it does not understand unchanged, never empty', () => {
    expect(courseShortName('5_basico', 'Quinto Azul')).toBe('Quinto Azul');
    expect(courseShortName('5_basico', '6 BASICO A')).toBe('6 BASICO A');
    expect(courseShortName('sexto', '6 BASICO A')).toBe('6 BASICO A');
    expect(courseShortName('toString', 'X A')).toBe('X A');
    expect(courseShortName('5_basico', '')).toBe('');
    expect(courseShortName('5_basico', '5 BASICO')).toBe('5 BASICO');
  });

  it('leaves release 1 courseLabel as it was', () => {
    expect(courseLabel('5_basico', '5 BASICO A')).toBe('5° Básico A');
  });
});

describe('subjectShortLabel', () => {
  it('shortens a stored course label alone', () => {
    expect(subjectShortLabel('5 BASICO A')).toBe('5° A');
    expect(subjectShortLabel('1 MEDIO B', 'course')).toBe('1° Medio B');
    expect(subjectShortLabel('PRE KINDER A')).toBe('Pre-kínder A');
  });

  it('keeps a vía its own name and any unknown label unchanged', () => {
    expect(subjectShortLabel('Evaluación', 'via')).toBe('Evaluación');
    expect(subjectShortLabel('5 BASICO A', 'via')).toBe('5 BASICO A');
    expect(subjectShortLabel('Trabajo Docente')).toBe('Trabajo Docente');
    expect(subjectShortLabel('9 BASICO A')).toBe('9 BASICO A');
    expect(subjectShortLabel('')).toBe('');
  });
});
