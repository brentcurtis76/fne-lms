/**
 * Diseño 2027, release 3: invented answers for the tests of the page that writes a promesa (Marta Ríos, a cargo of
 * the 5° A of «Colegio Los Aromos»; Lucía Mena, her contraparte; Raúl Pinto, a provider). Every id and name is
 * invented. A test helper: no `.test.` in its name.
 */
export const DISENO = '0a5a0000-0000-4000-8000-000000000001';
export const PROMESA = '0d5a0000-0000-4000-8000-000000000010';
export const PROMESA_OTRA = '0d5a0000-0000-4000-8000-000000000011';
export const PROMESA_ANA = '0d5a0000-0000-4000-8000-000000000012';
export const TERMS = '0e5a0000-0000-4000-8000-000000000020';
export const RAUL = '0b5a0000-0000-4000-8000-000000000005';
export const IRENE = '0b5a0000-0000-4000-8000-000000000002';
export const COND_1 = '0f5a0000-0000-4000-8000-000000000031';
export const COND_2 = '0f5a0000-0000-4000-8000-000000000032';
export const HITO_1 = '0f5a0000-0000-4000-8000-000000000041';
export const HITO_2 = '0f5a0000-0000-4000-8000-000000000042';

const niveles = (prefix: string) =>
  [0, 1, 2, 3, 4].map((nivel) => ({
    nivel,
    descriptores: nivel === 3 ? [] : [{ indicador: 'Rúbricas', texto: `${prefix} nivel ${nivel}` }],
  }));

/** The ruta (R3-A1, camelCase): two prácticas of Evaluación; the second already holds a draft. */
export const RUTA = {
  disenoId: DISENO,
  subjectKind: 'course',
  conNiveles: true,
  sinRegistro: false,
  vias: [
    {
      area: 'evaluacion',
      viaName: 'Evaluación',
      basis: 'registro',
      procesos: [
        {
          procesoName: 'Evaluación formativa',
          practicas: [
            {
              practicaKey: 'k-rubricas',
              practicaName: 'Construcción de rúbricas',
              niveles: niveles('Rúbricas'),
              nivelRegistro: 1,
              promesas: [],
              ocupada: false,
            },
            {
              practicaKey: 'k-auto',
              practicaName: 'Autoevaluación',
              niveles: niveles('Auto'),
              nivelRegistro: null,
              promesas: [{ promesaId: PROMESA_OTRA, state: 'borrador' }],
              ocupada: true,
            },
          ],
        },
      ],
    },
  ],
};

export const FORM = {
  diseno_id: DISENO,
  subject_kind: 'course' as const,
  subject_label: '5 BASICO A',
  contraparte: { status: 'resolved' as const, name: 'Lucía Mena' },
  audiencia: {
    count: 12,
    grupos: [
      { kind: 'comunidad' as const, name: 'Comunidad Norte' },
      { kind: 'equipo_directivo' as const, name: null },
      { kind: 'fne' as const, name: null },
    ],
  },
  apoyables: [
    {
      promesa_id: PROMESA_ANA,
      subject_kind: 'via' as const,
      subject_label: 'Liderazgo',
      realizador_name: 'Ana Fuentes',
      via_name: 'Liderazgo',
      practica_name: 'Tiempo protegido para las comunidades',
      state: 'prometida' as const,
    },
  ],
  ocupadas: [{ practica_key: 'k-auto', promesa_id: PROMESA_OTRA, state: 'borrador' as const }],
};

/** The view of Marta's draft as the route answers it (snake_case keys, the whole view). */
export function viewAnswer(over: Record<string, unknown> = {}) {
  return {
    promesa_id: PROMESA,
    diseno_id: DISENO,
    school_id: 501,
    year: 2027,
    subject_kind: 'course',
    subject_label: '5 BASICO A',
    state: 'borrador',
    proposal_round: 0,
    revision: 4,
    terms_id: TERMS,
    practica_key: 'k-rubricas',
    area: 'evaluacion',
    via_name: 'Evaluación',
    proceso_name: 'Evaluación formativa',
    practica_name: 'Construcción de rúbricas',
    nivel_partida: 1,
    nivel_prometido: 3,
    fecha: '2027-11-30',
    evidencia: 'Las rúbricas elaboradas por los niños',
    dicha_ante_claustro: null,
    proposed_at: null,
    made_at: null,
    closed_at: null,
    realizador_name: 'Marta Ríos',
    contraparte_name: 'Lucía Mena',
    contraparte_accepted: false,
    necesita_contraparte: false,
    espera_realizador: false,
    proponer_bloqueado: null,
    plazo_vencido: false,
    condiciones: [
      {
        condicion_id: COND_1,
        condicion_key: COND_1,
        texto: 'Una hora semanal protegida',
        provider_id: RAUL,
        provider_name: 'Raúl Pinto',
        answer: 'pending',
        answer_comment: null,
        answered_at: null,
        mine: false,
      },
    ],
    hitos: [
      {
        hito_id: HITO_1,
        hito_key: HITO_1,
        nombre: 'Acordar criterios',
        mes_inicio: '2027-03-01',
        fecha_fin: '2027-03-31',
        evidencia: 'Acta de acuerdos',
        state: 'pendiente',
      },
    ],
    en_apoyo_de: null,
    sostienen: [],
    historia: [],
    puede: [{ act: 'editar' }, { act: 'proponer' }, { act: 'eliminar' }],
    caller: { is_realizador: true, is_contraparte: false, is_provider: false },
    ...over,
  };
}
