/**
 * Diseño 2027, release 3: the shapes of the two boards and of the combined informe. Only known keys pass; ids must
 * be ids; nothing is computed; a protected row of the combined informe carries no number, and a NULL count is never
 * turned into a zero.
 */
import { describe, expect, it } from 'vitest';
import {
  COMBINED_PROTECTED_SENTENCE,
  shapeColegioBoard,
  shapeCombinedCommunities,
  shapeCombinedInforme,
  shapeComunidadBoard,
} from '../../../../lib/diseno/tableros/shapes';

const ID = '0d0d0d0d-0000-4000-8000-000000000001';
const C = '0e0e0e0e-0000-4000-8000-000000000001';

describe('shapeComunidadBoard', () => {
  it('is null for an answer that is not of the function’s form', () => {
    expect(shapeComunidadBoard(null)).toBeNull();
    expect(shapeComunidadBoard([])).toBeNull();
    expect(shapeComunidadBoard({ year: 2027 })).toBeNull();
    expect(shapeComunidadBoard({ year: '2027', comunidades: [] })).toBeNull();
  });

  it('keeps the year and an empty list; drops a community whose id is not an id', () => {
    expect(shapeComunidadBoard({ year: 2027, comunidades: [] })).toEqual({ year: 2027, comunidades: [] });
    expect(
      shapeComunidadBoard({ year: 2027, comunidades: [{ community_id: 'x', school_id: 501, cursos: [] }] })
    ).toEqual({ year: 2027, comunidades: [] });
  });

  it('a course: the id only when given, upper-case ids lowered, unknown states and hito dates dropped', () => {
    const shaped = shapeComunidadBoard({
      year: 2027,
      comunidades: [
        {
          community_id: C.toUpperCase(),
          community_name: '',
          school_id: 501,
          school_name: 'Colegio Los Aromos',
          is_leader: 'true',
          puede_pedir_informe: true,
          cursos: [
            {
              diseno_id: ID.toUpperCase(),
              subject_kind: 'via',
              subject_label: 'Liderazgo',
              a_cargo_name: '',
              por_estado: { prometida: 1, revocada: -1, inventado: 3 },
              promesas: [
                { promesa_id: ID, practica_name: 'Conducción', state: 'prometida', proximo_hito: { nombre: 'H1', fecha_fin: 'mañana' } },
                { promesa_id: ID, practica_name: 'x', state: 'inventado', proximo_hito: null },
              ],
            },
            { diseno_id: null, subject_kind: 'otro', subject_label: 'x' },
          ],
        },
      ],
    });
    expect(shaped).toEqual({
      year: 2027,
      comunidades: [
        {
          community_id: C,
          community_name: 'Sin nombre',
          school_id: 501,
          school_name: 'Colegio Los Aromos',
          is_leader: false,
          puede_pedir_informe: true,
          cursos: [
            {
              diseno_id: ID,
              subject_kind: 'via',
              subject_label: 'Liderazgo',
              a_cargo_name: null,
              por_estado: { prometida: 1 },
              promesas: [{ promesa_id: ID, practica_name: 'Conducción', state: 'prometida', proximo_hito: { nombre: 'H1', fecha_fin: null } }],
            },
          ],
        },
      ],
    });
  });
});

describe('shapeColegioBoard', () => {
  it('is null for an answer that is not rows', () => {
    expect(shapeColegioBoard(null, 501, 2027)).toBeNull();
    expect(shapeColegioBoard({}, 501, 2027)).toBeNull();
  });

  it('groups per diseño in the order given; a NULL state is a diseño with no number; an unknown legado drops the row', () => {
    expect(
      shapeColegioBoard(
        [
          { subject_kind: 'course', subject_label: '5 BASICO A', diseno_id: ID, a_cargo_name: 'Marta Ríos', legado_state: 'entregado', state: null, count: 0 },
          { subject_kind: 'course', subject_label: 'x', diseno_id: C, a_cargo_name: 'x', legado_state: 'perdido', state: 'borrador', count: 1 },
          'fila',
        ],
        501,
        2027
      )
    ).toEqual({
      school_id: 501,
      year: 2027,
      disenos: [
        { diseno_id: ID, subject_kind: 'course', subject_label: '5 BASICO A', a_cargo_name: 'Marta Ríos', legado_state: 'entregado', por_estado: {} },
      ],
    });
  });
});

describe('shapeCombinedInforme', () => {
  it('numbers only when not protected and all five are whole numbers; otherwise protected with no number key', () => {
    const rows = [
      { area: 'evaluacion', proceso_name: 'P', practica_name: 'A', practica_key: 'k1', protected: false, n0: 1, n1: 2, n2: 3, n3: 4, n4: 5 },
      { area: 'evaluacion', proceso_name: 'P', practica_name: 'B', practica_key: 'k2', protected: true, n0: null, n1: null, n2: null, n3: null, n4: null },
      { area: 'evaluacion', proceso_name: 'P', practica_name: 'C', practica_key: 'k3', protected: false, n0: 1, n1: null, n2: 3, n3: 4, n4: 5 },
      { area: 'evaluacion', proceso_name: 'P', practica_name: 'D', practica_key: 'k4', protected: null, n0: 1, n1: 1, n2: 1, n3: 1, n4: 1 },
      { area: 'evaluacion', proceso_name: 'P', practica_name: 'E', practica_key: 'k5', protected: false, n0: 1.5, n1: 1, n2: 1, n3: 1, n4: 1 },
    ];
    const shaped = shapeCombinedInforme(rows, 501, C, 2026)!;
    expect(shaped.practicas.map((p) => ('por_nivel' in p ? p.por_nivel : p.protected))).toEqual([[1, 2, 3, 4, 5], true, true, true, true]);
    for (const p of shaped.practicas.slice(1)) expect(Object.keys(p)).not.toContain('por_nivel');
    expect(shaped).toMatchObject({ school_id: 501, community_id: C, year: 2026 });
  });

  it('is null for an answer that is not rows', () => {
    expect(shapeCombinedInforme(null, 501, null, 2026)).toBeNull();
  });

  it('the PRD’s sentence for a protected row', () => {
    expect(COMBINED_PROTECTED_SENTENCE).toBe(
      'Aún no hay suficientes registros para mostrar esta práctica sin identificar a nadie.'
    );
  });
});

describe('shapeCombinedCommunities', () => {
  it('keeps id and name only; drops a row whose id is not an id', () => {
    expect(
      shapeCombinedCommunities(
        [
          { community_id: C, community_name: 'Comunidad 5° y 6° básico', generation_id: 'x' },
          { community_id: 'x', community_name: 'y' },
        ],
        501
      )
    ).toEqual({ school_id: 501, comunidades: [{ community_id: C, community_name: 'Comunidad 5° y 6° básico' }] });
    expect(shapeCombinedCommunities({}, 501)).toBeNull();
  });
});
