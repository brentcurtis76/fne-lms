/**
 * Diseño 2027, release 4: the pure rules of the renegotiation pop-up (R4 contract row 12; PRD 8.4, A7a). Invented
 * data (datos.ts).
 */
import { describe, expect, it } from 'vitest';
import { borradorDesde, cambioCondicion, cambioPropuesto, cambios, hayProblemas, hitoNuevo, condicionNueva, ofrece, payloadDe, problemas } from '../forma';
import * as T from '../textos';
import { COND_KEY, HITO_1, HITO_2, IRENE, IRENE_ID, RAUL, RAUL_ID, renegociacion, vigentes } from './datos';

describe('the draft of a renegotiation', () => {
  it('starts from the agreed terms; a closed hito is fixed, its month as YYYY-MM', () => {
    const d = borradorDesde(vigentes());
    expect(d.fecha).toBe('2027-11-30');
    expect(d.nivelPrometido).toBe(3);
    expect(d.condiciones[0]).toMatchObject({ key: COND_KEY, provider: { id: RAUL_ID, name: RAUL } });
    expect(d.hitos.map((h) => [h.key, h.fijo, h.mesInicio])).toEqual([
      [HITO_1, true, '2027-03'],
      [HITO_2, false, '2027-08'],
    ]);
    expect(d.motivo).toBe('');
  });

  it('asks for a reason and for at least one change', () => {
    const v = vigentes();
    const p = problemas(borradorDesde(v), v, 2027);
    expect(p.motivo).toBe(T.MOTIVO_REQUERIDO);
    expect(p.sinCambios).toBe(T.SIN_CAMBIOS_AVISO);
    expect(hayProblemas(p)).toBe(true);
  });

  it('refuses a level not above the starting one, a date outside the year and an unfinished new hito or condición', () => {
    const v = vigentes();
    const d = { ...borradorDesde(v), motivo: 'Cambió el calendario', nivelPrometido: 1 as const, fecha: '2028-01-10' };
    d.hitos = [...d.hitos, hitoNuevo()];
    d.condiciones = [...d.condiciones, { ...condicionNueva(), texto: 'Un espacio en el consejo' }];
    const p = problemas(d, v, 2027);
    expect(p.nivel).toBe(T.NIVEL_BAJO);
    expect(p.fecha).toBe(T.FECHA_FUERA(2027));
    expect(Object.values(p.hitos)).toEqual([T.HITO_NOMBRE]);
    expect(Object.values(p.condiciones)).toEqual([T.CONDICION_PERSONA]);
  });

  it('builds the act payload: unchanged hitos as read, changed ones as written, new elements without key', () => {
    const v = vigentes();
    const d = borradorDesde(v);
    d.motivo = '  El semestre parte más tarde.  ';
    d.fecha = '2027-12-15';
    d.hitos = d.hitos.map((h) => (h.key === HITO_2 ? { ...h, mesInicio: '2027-09', fechaFin: '2027-11-30' } : h));
    d.condiciones = [...d.condiciones, { ...condicionNueva(), texto: 'Una sesión mensual', provider: { id: IRENE_ID, name: IRENE } }];
    expect(hayProblemas(problemas(d, v, 2027))).toBe(false);
    expect(payloadDe(d, v)).toEqual({
      reason: 'El semestre parte más tarde.',
      nivel_prometido: 3,
      fecha: '2027-12-15',
      evidencia: 'Las rúbricas de cada proyecto del segundo semestre.',
      condiciones: [
        { condicion_key: COND_KEY, texto: 'Una hora semanal protegida', provider_id: RAUL_ID },
        { texto: 'Una sesión mensual', provider_id: IRENE_ID },
      ],
      hitos: [
        { hito_key: HITO_1, nombre: 'Criterios comunes', mes_inicio: '2027-03-01', fecha_fin: '2027-04-02', evidencia: 'Acta de criterios' },
        { hito_key: HITO_2, nombre: 'Rúbricas en todos los proyectos', mes_inicio: '2027-09', fecha_fin: '2027-11-30', evidencia: 'Las rúbricas' },
      ],
    });
  });

  it('counts a condición as changed when its text or person changes, and a removed one as a change', () => {
    const v = vigentes();
    const d = borradorDesde(v);
    expect(cambioCondicion(d.condiciones[0], v)).toBeNull();
    expect(cambioCondicion({ ...d.condiciones[0], provider: { id: IRENE_ID, name: IRENE } }, v)).toBe('cambiada');
    expect(cambioCondicion(condicionNueva(), v)).toBe('nueva');
    const sin = { ...d, condiciones: [] };
    expect(cambios(sin, v).condicionesQuitadas.map((c) => c.condicion_key)).toEqual([COND_KEY]);
    expect(cambios(sin, v).alguno).toBe(true);
  });
});

describe('the proposed terms and the offers', () => {
  it('compares a proposed condición by key, text and the person’s name', () => {
    const v = vigentes().condiciones;
    const [same, other] = renegociacion().condiciones;
    expect(cambioPropuesto(same, v)).toBeNull();
    expect(cambioPropuesto(other, v)).toBe('nueva');
    expect(cambioPropuesto({ ...same, provider_name: IRENE }, v)).toBe('cambiada');
  });

  it('reads an offer with or without its condición', () => {
    const puede = [{ act: 'aceptar_renegociacion' }, { act: 'no_puedo', condicion_id: 'c-1' }];
    expect(ofrece(puede, 'aceptar_renegociacion')).toBe(true);
    expect(ofrece(puede, 'no_puedo')).toBe(false);
    expect(ofrece(puede, 'no_puedo', 'c-1')).toBe(true);
    expect(ofrece(puede, 'no_puedo', 'c-2')).toBe(false);
  });
});
