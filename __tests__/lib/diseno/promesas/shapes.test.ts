// @vitest-environment node
/**
 * Diseño 2027, releases 3 and 4: the promesa shapes keep the database's own keys and only the known ones; they never
 * drop a promesa for its state (the database decides who reads what) and never add one. Release 4's view keys are
 * added only when the database sends them.
 */
import { describe, expect, it } from 'vitest';
import {
  shapeActAnswer,
  shapePromesaForm,
  shapePromesaPeople,
  shapePromesaView,
  shapePromesasOf,
  shapeSaveAnswer,
} from '../../../../lib/diseno/promesas/shapes';
import { D_5A, P, newPromesasWorld, promesasSession, seedPromesa } from './fakePromesas';

const ID = (n: number) => `0e0e0e0e-0000-4000-8000-${String(n).padStart(12, '0')}`;

const item = (n: number, state: string) => ({
  promesa_id: ID(n),
  practica_key: `ev-${n}`,
  state,
  area: 'evaluacion',
  via_name: 'Evaluación',
  proceso_name: null,
  practica_name: 'Rúbricas',
  nivel_partida: 1,
  nivel_prometido: 3,
  fecha: '2027-11-30',
  evidencia: 'Las rúbricas.',
  condiciones: [{ texto: 'Una hora', provider_name: 'Raúl Pinto' }],
  realizador_name: 'Marta Ríos',
  contraparte_name: null,
  proposal_round: 0,
  revision: 2,
  made_at: null,
  plazo_vencido: false,
  necesita_contraparte: false,
  en_apoyo_de: null,
});

describe('shapePromesasOf', () => {
  it('passes every promesa the database gave, whatever its state, in its order', () => {
    const raw = { diseno_id: D_5A, subject_kind: 'course', subject_label: '5 BASICO A', promesas: [item(1, 'borrador'), item(2, 'prometida'), item(3, 'revocada')] };
    const shaped = shapePromesasOf(raw)!;
    expect(shaped.promesas.map((p) => p.state)).toEqual(['borrador', 'prometida', 'revocada']);
    expect(shaped.promesas[0]).toEqual(item(1, 'borrador'));
  });

  it('drops unknown keys and entries without an id or a state; null for another form', () => {
    const raw = {
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5 BASICO A',
      secreto: 'x',
      promesas: [{ ...item(1, 'borrador'), answer_comment: 'privado', registro: { score: 3 } }, { ...item(2, 'borrador'), promesa_id: 'x' }, { ...item(3, 'otro') }],
    };
    const shaped = shapePromesasOf(raw)!;
    expect(Object.keys(shaped).sort()).toEqual(['diseno_id', 'promesas', 'subject_kind', 'subject_label']);
    expect(shaped.promesas).toHaveLength(1);
    expect(shaped.promesas[0]).not.toHaveProperty('answer_comment');
    expect(shaped.promesas[0]).not.toHaveProperty('registro');
    expect(shapePromesasOf({ diseno_id: D_5A, subject_kind: 'course' })).toBeNull();
    expect(shapePromesasOf([])).toBeNull();
  });
});

describe('shapePromesaView', () => {
  it('the fake database’s view passes whole, with the database’s offers and parts', async () => {
    const world = newPromesasWorld();
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    const raw = (await promesasSession(world, 'raul').rpc('diseno_promesa_view', { p_promesa_id: p.id })).data;
    const shaped = shapePromesaView(raw)!;
    expect(shaped).toEqual(raw);
    expect(shaped.caller).toEqual({ is_realizador: false, is_contraparte: false, is_provider: true });
    expect(shaped.puede).toEqual([
      { act: 'cuenta_conmigo', condicion_id: p.condiciones[0].id },
      { act: 'no_puedo', condicion_id: p.condiciones[0].id },
    ]);
  });

  it('an offer of an act of release 4 is passed with what it is about; a system act or an unknown word is not', async () => {
    const world = newPromesasWorld();
    const p = seedPromesa(world, {});
    const raw = (await promesasSession(world, 'marta').rpc('diseno_promesa_view', { p_promesa_id: p.id })).data as Record<string, unknown>;
    expect(raw.puede).toEqual([{ act: 'proponer' }, { act: 'eliminar' }, { act: 'editar' }]);
    const extra = [
      { act: 'renegociar' },
      { act: 'avance' },
      { act: 'declarar_hito', hito_key: ID(7).toUpperCase() },
      { act: 'responder_avance', avance_id: ID(8) },
      { act: 'hito_devolver', hito_key: 'x' },
      { act: 'cambio_a_cargo' },
      { act: 'reconocer' },
    ];
    const shaped = shapePromesaView({ ...raw, puede: [...(raw.puede as unknown[]), ...extra] })!;
    expect(shaped.puede).toEqual([
      { act: 'proponer' },
      { act: 'eliminar' },
      { act: 'editar' },
      { act: 'renegociar' },
      { act: 'avance' },
      { act: 'declarar_hito', hito_key: ID(7) },
      { act: 'responder_avance', avance_id: ID(8) },
    ]);
  });

  it('release 4: the new keys are shaped only when sent, each keeping only its known keys', async () => {
    const world = newPromesasWorld();
    const p = seedPromesa(world, { state: 'propuesta', round: 1, contraparte: 'lucia', condiciones: [{ provider: 'raul' }] });
    const raw = (await promesasSession(world, 'raul').rpc('diseno_promesa_view', { p_promesa_id: p.id })).data as Record<string, unknown>;
    const condicion = (raw.condiciones as Record<string, unknown>[])[0];
    const shaped = shapePromesaView({
      ...raw,
      condiciones: [{ ...condicion, alert_state: 'resolved', alert_answer_comment: 'Ya está.' }],
      cierre: {
        nivel_alcanzado: 3,
        evidence_links: [{ url: 'https://docs.example.org/e', label: 'Evidencia' }],
        material_legado: [{ url: 'https://docs.example.org/m', label: 'Guía', extra: 1 }],
        que_funciono: 'Las duplas.',
        que_no_funciono: 'El horario.',
        que_recomiendo: 'Empezar en marzo.',
        declared_at: '2027-11-20T12:00:00Z',
        satisfaccion_at: null,
        reconocimiento: null,
        revoke_reason: null,
        registro: { score: 3 },
      },
      reclamo: null,
      registro_posterior: null,
    })!;
    expect(shaped.condiciones[0]).toMatchObject({ alert_state: 'resolved', alert_comment: null, alert_at: null, alert_answer_comment: 'Ya está.' });
    expect(shaped.cierre).toEqual({
      nivel_alcanzado: 3,
      evidence_links: [{ url: 'https://docs.example.org/e', label: 'Evidencia' }],
      material_legado: [{ url: 'https://docs.example.org/m', label: 'Guía' }],
      que_funciono: 'Las duplas.',
      que_no_funciono: 'El horario.',
      que_recomiendo: 'Empezar en marzo.',
      declared_at: '2027-11-20T12:00:00Z',
      satisfaccion_at: null,
      reconocimiento: null,
      revoke_reason: null,
    });
    expect(shaped.reclamo).toBeNull();
    expect(shaped.registro_posterior).toBeNull();
    expect(shaped).not.toHaveProperty('avances');
    expect(shaped).not.toHaveProperty('reconocimientos');
    expect(shaped.hitos.every((h) => !('declared_at' in h))).toBe(true);
  });

  it('null for another form', () => {
    expect(shapePromesaView(null)).toBeNull();
    expect(shapePromesaView({ promesa_id: ID(1) })).toBeNull();
  });
});

describe('the other shapes', () => {
  it('form', () => {
    const raw = {
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5 BASICO A',
      contraparte: { status: 'none', name: null, contraparte_id: P.lucia.id },
      audiencia: { count: 6, grupos: [{ kind: 'comunidad', name: 'C1' }, { kind: 'otro', name: 'x' }] },
      apoyables: [],
      ocupadas: [{ practica_key: 'ev-1', promesa_id: ID(1), state: 'borrador', revision: 3 }],
    };
    expect(shapePromesaForm(raw)).toEqual({
      diseno_id: D_5A,
      subject_kind: 'course',
      subject_label: '5 BASICO A',
      contraparte: { status: 'none', name: null },
      audiencia: { count: 6, grupos: [{ kind: 'comunidad', name: 'C1' }] },
      apoyables: [],
      ocupadas: [{ practica_key: 'ev-1', promesa_id: ID(1), state: 'borrador', revision: 3 }],
    });
    expect(shapePromesaForm({ ...raw, contraparte: { status: 'quizas' } })).toBeNull();
  });

  it('people: never an email', () => {
    expect(shapePromesaPeople([{ person_id: P.raul.id, name: 'Raúl Pinto', role: 'docente', email: 'raul@ejemplo.invalid' }])).toEqual({
      people: [{ person_id: P.raul.id, name: 'Raúl Pinto', role: 'docente' }],
    });
    expect(shapePromesaPeople({})).toBeNull();
  });

  it('save and act answers', () => {
    expect(shapeSaveAnswer(ID(1).toUpperCase(), 1)).toEqual({ promesa_id: ID(1), revision: 1 });
    expect(shapeSaveAnswer('x', 1)).toBeNull();
    expect(shapeSaveAnswer(ID(1), 0)).toBeNull();
    const act = { promesa_id: ID(1), state: 'propuesta', proposal_round: 1, terms_id: ID(2), revision: 4, deleted: false };
    expect(shapeActAnswer({ ...act, extra: 1 })).toEqual(act);
    expect(shapeActAnswer({ ...act, state: 'aceptada' })).toBeNull();
    expect(shapeActAnswer({ ...act, state: 'cerrada_con_reparacion', nueva_promesa_id: ID(5).toUpperCase() })).toEqual({
      ...act,
      state: 'cerrada_con_reparacion',
      nueva_promesa_id: ID(5),
    });
    expect(shapeActAnswer({ ...act, nueva_promesa_id: null })).toEqual({ ...act, nueva_promesa_id: null });
  });
});
