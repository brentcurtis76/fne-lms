// @vitest-environment node
/**
 * «Diseño 2027», release 1: the refusal map of the ground's database acts and the small shared helpers.
 * Every message of migration 20261211100200 has its own sentence; nothing else of the database's text passes.
 */
import { describe, expect, it } from 'vitest';
import { GENERAL_SENTENCE, INVALID_SENTENCES, STATE_SENTENCES, mapGroundError } from '@/lib/diseno/ground/errors';
import { courseLabel, isUuid, profileName, sortCourses } from '@/lib/diseno/ground/shapes';

describe('mapGroundError', () => {
  it('knows every message the acts raise', () => {
    expect(Object.keys(INVALID_SENTENCES).sort()).toEqual(
      [
        'bad_year',
        'year_not_open',
        'no_context',
        'bad_stage',
        'unknown_grade',
        'grade_mapping_missing',
        'level_full',
        'bad_disposition',
        'bad_subject',
        'person_not_eligible',
        'bad_area',
        'no_courses',
      ].sort()
    );
    expect(Object.keys(STATE_SENTENCES).sort()).toEqual(['course_closed', 'stage_unconfirmed', 'year_confirmed']);
    const all = [...Object.values(INVALID_SENTENCES), ...Object.values(STATE_SENTENCES)];
    expect(new Set(all).size).toBe(all.length);
  });

  it('maps codes to statuses', () => {
    expect(mapGroundError({ code: 'P0002', message: 'not_found' })).toEqual({ status: 404, body: { error: 'No encontrado' } });
    expect(mapGroundError({ code: '22023', message: 'level_full' })).toEqual({
      status: 400,
      body: { error: INVALID_SENTENCES.level_full, code: 'level_full' },
    });
    expect(mapGroundError({ code: '55000', message: 'course_closed' })).toEqual({
      status: 409,
      body: { error: STATE_SENTENCES.course_closed, code: 'course_closed' },
    });
  });

  it('an unknown message, a known message under the wrong code, or no error at all get the general sentence', () => {
    expect(mapGroundError({ code: '22023', message: 'otra cosa' })).toEqual({ status: 400, body: { error: GENERAL_SENTENCE } });
    expect(mapGroundError({ code: '55000', message: 'level_full' })).toEqual({ status: 409, body: { error: GENERAL_SENTENCE } });
    expect(mapGroundError({ code: '22023', message: 'toString' })).toEqual({ status: 400, body: { error: GENERAL_SENTENCE } });
    expect(mapGroundError(null)).toEqual({ status: 500, body: { error: GENERAL_SENTENCE } });
  });
});

describe('shapes', () => {
  it('isUuid', () => {
    expect(isUuid('aaaaaaaa-0000-4000-8000-000000000001')).toBe(true);
    expect(isUuid('aaaaaaaa-0000-4000-8000-00000000000')).toBe(false);
    expect(isUuid(7)).toBe(false);
  });

  it('courseLabel shows the platform name of a stored course name, else the name as it is', () => {
    expect(courseLabel('5_basico', '5 BASICO A')).toBe('5° Básico A');
    expect(courseLabel('kinder', 'KINDER B')).toBe('Kinder B');
    expect(courseLabel('5_basico', '5° Básico A')).toBe('5° Básico A');
    expect(courseLabel('nivel_raro', 'NIVEL RARO A')).toBe('NIVEL RARO A');
  });

  it('profileName never uses the e-mail', () => {
    expect(profileName({ first_name: 'Ana', last_name: 'Fuentes', name: 'x' })).toBe('Ana Fuentes');
    expect(profileName({ name: 'Elena Paz' })).toBe('Elena Paz');
    expect(profileName({ name: null, email: 'a@ejemplo.invalid' } as any)).toBe('Sin nombre');
  });

  it('sortCourses: grade order, then name', () => {
    const rows = [
      { gradeLevel: '1_medio', courseName: '1 MEDIO A' },
      { gradeLevel: 'kinder', courseName: 'KINDER B' },
      { gradeLevel: 'kinder', courseName: 'KINDER A' },
      { gradeLevel: 'nivel_raro', courseName: 'X' },
    ];
    expect(sortCourses(rows).map((r) => r.courseName)).toEqual(['KINDER A', 'KINDER B', '1 MEDIO A', 'X']);
  });
});
