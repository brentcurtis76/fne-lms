/**
 * Test helper (not a test) of the boards' screens: invented data of SCENARIOS.md (school A «Colegio Los Aromos»)
 * and a `fetch` that answers by address and records every request.
 */
import { vi } from 'vitest';
import type { ColegioBoard, ComunidadBoard, CombinedInforme } from '../../../../../lib/diseno/tableros/shapes';
import type { ContrapartesSchool } from '../../../../../lib/diseno/contrapartes/shapes';

export const SCHOOL_A = 101;
export const COM_5_6 = '0c5a0000-0000-4000-8000-000000000001';
export const COM_1_2 = '0c5a0000-0000-4000-8000-000000000002';
export const D_5A = '0a5a0000-0000-4000-8000-000000000001';
export const D_6B = '0a5a0000-0000-4000-8000-000000000002';
export const D_1C = '0a5a0000-0000-4000-8000-000000000003';
export const D_LID = '0a5a0000-0000-4000-8000-000000000004';
export const P_5A = '0d5a0000-0000-4000-8000-000000000001';
export const MARTA = '0b5a0000-0000-4000-8000-000000000001';
export const ELENA = '0b5a0000-0000-4000-8000-000000000002';
export const DIEGO = '0b5a0000-0000-4000-8000-000000000003';
export const ANA = '0b5a0000-0000-4000-8000-000000000004';
export const LUCIA = '0b5a0000-0000-4000-8000-000000000005';
export const PABLO = '0b5a0000-0000-4000-8000-000000000006';
export const ASSIGN_ANA = '0e5a0000-0000-4000-8000-000000000001';

/** Carla's (a member's) board: Marta's 5° A with one promesa made; no link, no informe. */
export function boardCarla(): ComunidadBoard {
  return {
    year: 2027,
    comunidades: [
      {
        community_id: COM_5_6,
        community_name: 'Comunidad 5° y 6° básico',
        school_id: SCHOOL_A,
        school_name: 'Colegio Los Aromos',
        is_leader: false,
        puede_pedir_informe: false,
        cursos: [
          {
            diseno_id: null,
            subject_kind: 'course',
            subject_label: '5 BASICO A',
            a_cargo_name: 'Marta Ríos',
            por_estado: { prometida: 1 },
            promesas: [
              {
                promesa_id: P_5A,
                practica_name: 'Construcción de rúbricas con estudiantes',
                state: 'prometida',
                proximo_hito: { nombre: 'Hito 2', fecha_fin: '2027-06-30' },
              },
            ],
          },
          {
            diseno_id: null,
            subject_kind: 'course',
            subject_label: '6 BASICO B',
            a_cargo_name: 'Elena Paz',
            por_estado: {},
            promesas: [],
          },
        ],
      },
    ],
  };
}

/** Lucía's (the leader's) board: the same, the diseño linked (she reads its legado) and the informe offered. */
export function boardLucia(): ComunidadBoard {
  const board = boardCarla();
  const com = board.comunidades[0];
  com.is_leader = true;
  com.puede_pedir_informe = true;
  com.cursos[0].diseno_id = D_5A;
  return board;
}

/** Diego's board: his own community, with his 1° C and nothing of the 5° A. */
export function boardDiego(): ComunidadBoard {
  return {
    year: 2027,
    comunidades: [
      {
        community_id: COM_1_2,
        community_name: 'Comunidad 1° y 2° básico',
        school_id: SCHOOL_A,
        school_name: 'Colegio Los Aromos',
        is_leader: false,
        puede_pedir_informe: false,
        cursos: [
          { diseno_id: D_1C, subject_kind: 'course', subject_label: '1 BASICO C', a_cargo_name: 'Diego Lara', por_estado: {}, promesas: [] },
        ],
      },
    ],
  };
}

/** The school board of school A for 2027 (numbers only; drafts as a number). */
export function colegioBoard(): ColegioBoard {
  return {
    school_id: SCHOOL_A,
    year: 2027,
    disenos: [
      { diseno_id: D_1C, subject_kind: 'course', subject_label: '1 BASICO C', a_cargo_name: 'Diego Lara', legado_state: 'sin_legado', por_estado: {} },
      {
        diseno_id: D_5A,
        subject_kind: 'course',
        subject_label: '5 BASICO A',
        a_cargo_name: 'Marta Ríos',
        legado_state: 'entregado',
        por_estado: { prometida: 2, borrador: 3 },
      },
      { diseno_id: D_6B, subject_kind: 'course', subject_label: '6 BASICO B', a_cargo_name: 'Elena Paz', legado_state: 'cargado', por_estado: { borrador: 1 } },
      { diseno_id: D_LID, subject_kind: 'via', subject_label: 'Liderazgo', a_cargo_name: 'Ana Fuentes', legado_state: 'entregado', por_estado: { prometida: 1 } },
    ],
  };
}

/** The tab «Contrapartes»: Ana with an assignment (Pablo), Diego waiting, Marta with her leader. */
export function contrapartes(): ContrapartesSchool {
  return {
    school_id: SCHOOL_A,
    year: 2027,
    people: [
      {
        person_id: ANA,
        person_name: 'Ana Fuentes',
        waits: false,
        assignment: {
          assignment_id: ASSIGN_ANA,
          contraparte_id: PABLO,
          contraparte_name: 'Pablo Rey',
          assigned_by_name: 'Nora Vidal',
          assigned_at: '2027-03-01T12:00:00+00:00',
        },
        subjects: [
          { diseno_id: D_LID, subject_kind: 'via', subject_label: 'Liderazgo', contraparte_id: PABLO, contraparte_name: 'Pablo Rey', how: 'assigned' },
        ],
      },
      {
        person_id: DIEGO,
        person_name: 'Diego Lara',
        waits: true,
        assignment: null,
        subjects: [
          { diseno_id: D_1C, subject_kind: 'course', subject_label: '1 BASICO C', contraparte_id: null, contraparte_name: null, how: 'none' },
        ],
      },
      {
        person_id: MARTA,
        person_name: 'Marta Ríos',
        waits: false,
        assignment: null,
        subjects: [
          { diseno_id: D_5A, subject_kind: 'course', subject_label: '5 BASICO A', contraparte_id: LUCIA, contraparte_name: 'Lucía Mena', how: 'leader' },
        ],
      },
    ],
  };
}

/** An informe: one open row, one protected row, one row of another vía. No name, no course. */
export function informe(schoolId: number, communityId: string | null, year: number): CombinedInforme {
  return {
    school_id: schoolId,
    community_id: communityId,
    year,
    practicas: [
      {
        area: 'evaluacion',
        proceso_name: 'Evaluación formativa',
        practica_name: 'Construcción de rúbricas',
        practica_key: 'evaluacion:rubricas',
        protected: false,
        por_nivel: [1, 3, 2, 0, 0],
      },
      {
        area: 'evaluacion',
        proceso_name: 'Evaluación auténtica',
        practica_name: 'Portafolio de evidencias',
        practica_key: 'evaluacion:portafolio',
        protected: true,
      },
      {
        area: 'familias',
        proceso_name: 'Encuentros con familias',
        practica_name: 'Encuentros dirigidos por estudiantes',
        practica_key: 'familias:encuentros',
        protected: false,
        por_nivel: [0, 1, 2, 3, 1],
      },
    ],
  };
}

export type Answer = { status: number; body?: unknown } | 'throw' | 'hang';
export type Route = (url: string, init: RequestInit) => Answer;

/** A `fetch` that answers through `route` and records [url, init] of every call. */
export function fakeFetch(route: Route) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
    const answer = route(url, init ?? {});
    if (answer === 'throw') throw new Error('network');
    if (answer === 'hang') return new Promise<Response>(() => undefined);
    return { status: answer.status, json: async () => answer.body } as Response;
  });
  return { fn, calls };
}

export const NOT_FOUND = { status: 404, body: { error: 'No encontrado' } };
