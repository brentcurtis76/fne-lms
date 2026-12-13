/**
 * Invented data for the renegotiation tests (SCENARIOS.md people: Marta Ríos a cargo, Lucía Mena contraparte, Raúl
 * Pinto provider, Irene Soto collaborator). Ids are made up.
 */
import type { CondicionAlertaVista, RenegociacionVista, TerminosVigentes } from '../forma';

export const MARTA = 'Marta Ríos';
export const LUCIA = 'Lucía Mena';
export const RAUL = 'Raúl Pinto';
export const IRENE = 'Irene Soto';

export const RAUL_ID = '00000000-0000-4000-8000-0000000000a1';
export const IRENE_ID = '00000000-0000-4000-8000-0000000000a2';
export const COND_KEY = '00000000-0000-4000-8000-0000000000c1';
export const COND_ID = '00000000-0000-4000-8000-0000000000d1';
export const COND_ID_2 = '00000000-0000-4000-8000-0000000000d2';
export const HITO_1 = '00000000-0000-4000-8000-0000000000e1';
export const HITO_2 = '00000000-0000-4000-8000-0000000000e2';
export const TERMS = '00000000-0000-4000-8000-0000000000f1';

export function vigentes(): TerminosVigentes {
  return {
    nivel_partida: 1,
    nivel_prometido: 3,
    fecha: '2027-11-30',
    evidencia: 'Las rúbricas de cada proyecto del segundo semestre.',
    condiciones: [{ condicion_key: COND_KEY, texto: 'Una hora semanal protegida', provider_id: RAUL_ID, provider_name: RAUL }],
    hitos: [
      { hito_key: HITO_1, nombre: 'Criterios comunes', mes_inicio: '2027-03-01', fecha_fin: '2027-04-02', evidencia: 'Acta de criterios', state: 'cerrado' },
      { hito_key: HITO_2, nombre: 'Rúbricas en todos los proyectos', mes_inicio: '2027-08-01', fecha_fin: '2027-10-30', evidencia: 'Las rúbricas', state: 'pendiente' },
    ],
  };
}

export function renegociacion(over: Partial<RenegociacionVista> = {}): RenegociacionVista {
  return {
    terms_id: TERMS,
    terms_no: 2,
    reason: 'El segundo semestre parte dos semanas más tarde.',
    nivel_prometido: 3,
    fecha: '2027-12-15',
    evidencia: 'Las rúbricas de cada proyecto del segundo semestre.',
    created_at: '2027-06-12T15:00:00Z',
    contraparte_accepted: false,
    condiciones: [
      {
        condicion_id: COND_ID,
        condicion_key: COND_KEY,
        texto: 'Una hora semanal protegida',
        provider_name: RAUL,
        answer: 'cuenta_conmigo',
        answer_comment: null,
        answered_at: null,
        mine: false,
      },
      {
        condicion_id: COND_ID_2,
        condicion_key: '00000000-0000-4000-8000-0000000000c2',
        texto: 'Una sesión mensual de acompañamiento',
        provider_name: IRENE,
        answer: 'pending',
        answer_comment: null,
        answered_at: null,
        mine: false,
      },
    ],
    hitos: [
      { hito_key: HITO_1, nombre: 'Criterios comunes', mes_inicio: '2027-03-01', fecha_fin: '2027-04-02', evidencia: 'Acta de criterios' },
      { hito_key: HITO_2, nombre: 'Rúbricas en todos los proyectos', mes_inicio: '2027-09-01', fecha_fin: '2027-11-30', evidencia: 'Las rúbricas' },
    ],
    ...over,
  };
}

export function alerta(over: Partial<CondicionAlertaVista> = {}): CondicionAlertaVista {
  return {
    condicion_id: COND_ID,
    texto: 'Una hora semanal protegida',
    provider_name: RAUL,
    mine: false,
    alert_state: 'none',
    alert_comment: null,
    alert_at: null,
    alert_answer_comment: null,
    ...over,
  };
}
