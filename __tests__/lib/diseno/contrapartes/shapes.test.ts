// @vitest-environment node
/**
 * Diseño 2027, release 3: the shapes of the contraparte functions' answers keep the function's own keys, only the
 * known ones, and drop rows whose ids are not ids. Invented ids only.
 */
import { describe, expect, it } from 'vitest';
import {
  shapeAssignAnswer,
  shapeChooseAnswer,
  shapeContraparteView,
  shapeContrapartesSchool,
  shapeNameableContrapartes,
} from '../../../../lib/diseno/contrapartes/shapes';
import { parseRequestYear } from '../../../../lib/diseno/contrapartes/readers';

const D = '0d0d0d0d-0000-4000-8000-000000000001';
const X = '0c0c0c0c-0000-4000-8000-000000000002';
const Y = '0c0c0c0c-0000-4000-8000-000000000003';

describe('shapeContraparteView', () => {
  it('keeps candidates only when the person must choose', () => {
    const raw = {
      diseno_id: D,
      subject_kind: 'via',
      subject_label: 'Liderazgo',
      contraparte_name: null,
      caller_is_contraparte: false,
      caller_is_a_cargo: true,
      must_choose: false,
      candidates: [{ person_id: X, name: 'Pablo Rey' }],
    };
    expect(shapeContraparteView(raw)?.candidates).toEqual([]);
    expect(shapeContraparteView({ ...raw, must_choose: true })?.candidates).toEqual([{ person_id: X, name: 'Pablo Rey' }]);
  });

  it('drops a candidate that is not an id; refuses an answer without a diseño id or kind', () => {
    const raw = {
      diseno_id: D,
      subject_kind: 'course',
      must_choose: true,
      candidates: [{ person_id: 'x', name: 'A' }, { person_id: X, name: '' }, 'texto'],
    };
    expect(shapeContraparteView(raw)).toEqual({
      diseno_id: D,
      subject_kind: 'course',
      subject_label: '-',
      contraparte_name: null,
      caller_is_contraparte: false,
      caller_is_a_cargo: false,
      must_choose: true,
      candidates: [{ person_id: X, name: 'Sin nombre' }],
    });
    expect(shapeContraparteView({ ...raw, diseno_id: 'x' })).toBeNull();
    expect(shapeContraparteView({ ...raw, subject_kind: 'school' })).toBeNull();
    expect(shapeContraparteView([])).toBeNull();
    expect(shapeContraparteView(null)).toBeNull();
  });
});

describe('shapeContrapartesSchool', () => {
  it('keeps known keys, drops a subject with an unknown how and an assignment without ids', () => {
    const shaped = shapeContrapartesSchool({
      school_id: 501,
      year: 2027,
      people: [
        {
          person_id: X,
          person_name: 'Marta Ríos',
          waits: true,
          assignment: { assignment_id: 'x', contraparte_id: Y },
          subjects: [
            { diseno_id: D, subject_kind: 'course', subject_label: '5° A', contraparte_id: null, contraparte_name: 'ignored', how: 'none' },
            { diseno_id: D, subject_kind: 'course', subject_label: '5° A', how: 'guessed' },
          ],
        },
        { person_id: 'no-id' },
      ],
    });
    expect(shaped).toEqual({
      school_id: 501,
      year: 2027,
      people: [
        {
          person_id: X,
          person_name: 'Marta Ríos',
          waits: true,
          assignment: null,
          subjects: [
            { diseno_id: D, subject_kind: 'course', subject_label: '5° A', contraparte_id: null, contraparte_name: null, how: 'none' },
          ],
        },
      ],
    });
  });

  it('refuses an answer that is not of the function’s form', () => {
    expect(shapeContrapartesSchool({ school_id: 501, year: 2027 })).toBeNull();
    expect(shapeContrapartesSchool({ school_id: '501', year: 2027, people: [] })).toBeNull();
    expect(shapeContrapartesSchool([])).toBeNull();
  });
});

describe('the other answers', () => {
  it('candidates: an array of people with their roles', () => {
    expect(shapeNameableContrapartes([{ person_id: X, name: 'Lucía Mena', roles: ['lider_comunidad', 7, ''] }, { name: 'x' }])).toEqual({
      candidates: [{ person_id: X, name: 'Lucía Mena', roles: ['lider_comunidad'] }],
    });
    expect(shapeNameableContrapartes({})).toBeNull();
  });

  it('assign: an id, or null for an ended or empty act', () => {
    expect(shapeAssignAnswer(X.toUpperCase())).toEqual({ ok: true, assignment_id: X });
    expect(shapeAssignAnswer(null)).toEqual({ ok: true, assignment_id: null });
    expect(shapeAssignAnswer('x')).toBeNull();
    expect(shapeAssignAnswer({})).toBeNull();
  });

  it('choose: the function’s three keys', () => {
    expect(shapeChooseAnswer({ diseno_id: D, contraparte_id: X, contraparte_name: 'Lucía Mena', extra: 1 })).toEqual({
      diseno_id: D,
      contraparte_id: X,
      contraparte_name: 'Lucía Mena',
    });
    expect(shapeChooseAnswer({ diseno_id: D })).toBeNull();
  });
});

describe('parseRequestYear', () => {
  it('absent is undefined; four digits are a year; anything else is null', () => {
    for (const raw of [undefined, null, '']) expect(parseRequestYear(raw)).toBeUndefined();
    expect(parseRequestYear(2027)).toBe(2027);
    expect(parseRequestYear('2028')).toBe(2028);
    for (const raw of ['27', '02027', '2027.0', ' 2027', 2027.5, 27, 'dos mil', true, [2027], {}]) expect(parseRequestYear(raw)).toBeNull();
  });
});
