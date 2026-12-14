/**
 * Diseño 2027, release 4: the shape of `diseno_legado_cierres`'s answer (lib/diseno/legado/cierres.ts), and that it
 * fits the reader of the legado tab (components/gestor-nuevo/diseno/legado/Cierres.tsx, `shapeCierres`).
 */
import { describe, expect, it } from 'vitest';
import { shapeLegadoCierre, shapeLegadoCierres } from '../../../../lib/diseno/legado/cierres';
import { shapeCierres } from '../../../../components/gestor-nuevo/diseno/legado/Cierres';

const D_2027 = 'aaaaaaaa-0000-4000-8000-000000002027';

const row = (extra: Record<string, unknown> = {}) => ({
  state: 'cerrada_con_reparacion',
  via_name: 'Vía de la convivencia',
  proceso_name: 'Acompañamiento',
  practica_name: 'Asambleas de curso',
  realizador_name: 'Marta Ríos',
  nivel_partida: 1,
  nivel_prometido: 3,
  nivel_alcanzado: 2,
  evidence_links: [{ url: 'https://ejemplo.cl/acta', label: 'Acta' }],
  material_legado: [{ url: 'https://ejemplo.cl/guia', label: 'Guía' }],
  que_funciono: 'a',
  que_no_funciono: 'b',
  que_recomiendo: 'c',
  revoke_reason: null,
  closed_at: '2027-12-01T10:00:00Z',
  ...extra,
});

describe('shapeLegadoCierre', () => {
  it('keeps a final promesa with the contract keys only', () => {
    const out = shapeLegadoCierre(row({ score: 9, registro_nivel: 3 }));
    expect(out).toEqual(row());
  });

  it('drops a promesa that is not final, or a row of another form', () => {
    for (const state of ['prometida', 'borrador', 'en_reclamo', 'cumplimiento_declarado', 'otro']) {
      expect(shapeLegadoCierre(row({ state }))).toBeNull();
    }
    expect(shapeLegadoCierre(null)).toBeNull();
    expect(shapeLegadoCierre([row()])).toBeNull();
  });

  it('a level outside 0..4 is null; a link that is not https or not of the form is dropped; link keys are url and label only', () => {
    const out = shapeLegadoCierre(
      row({
        nivel_alcanzado: 7,
        nivel_partida: '1',
        evidence_links: [{ url: 'http://ejemplo.cl' }, { url: 'https://ejemplo.cl/x', label: '', note: 'n' }, 'x'],
      })
    );
    expect(out?.nivel_alcanzado).toBeNull();
    expect(out?.nivel_partida).toBeNull();
    expect(out?.evidence_links).toEqual([{ url: 'https://ejemplo.cl/x', label: null }]);
  });
});

describe('shapeLegadoCierres', () => {
  it('needs a uuid diseno_id, a positive whole year and a list', () => {
    expect(shapeLegadoCierres({ diseno_id: D_2027, year: 2027, cierres: [] })).toEqual({ diseno_id: D_2027, year: 2027, cierres: [] });
    expect(shapeLegadoCierres({ diseno_id: 'x', year: 2027, cierres: [] })).toBeNull();
    expect(shapeLegadoCierres({ diseno_id: D_2027, year: 2027.5, cierres: [] })).toBeNull();
    expect(shapeLegadoCierres({ diseno_id: D_2027, year: 2027, cierres: null })).toBeNull();
    expect(shapeLegadoCierres(null)).toBeNull();
  });

  it('what the route sends is read whole by the legado tab', () => {
    const answer = shapeLegadoCierres({ diseno_id: D_2027.toUpperCase(), year: 2027, cierres: [row(), row({ state: 'revocada', revoke_reason: 'r' })] });
    const read = shapeCierres(JSON.parse(JSON.stringify(answer)));
    expect(read?.disenoId).toBe(D_2027);
    expect(read?.year).toBe(2027);
    expect(read?.cierres).toHaveLength(2);
    expect(read?.cierres[0]).toMatchObject({
      state: 'cerrada_con_reparacion',
      practicaName: 'Asambleas de curso',
      realizadorName: 'Marta Ríos',
      nivelPartida: 1,
      nivelPrometido: 3,
      nivelAlcanzado: 2,
      evidenceLinks: [{ url: 'https://ejemplo.cl/acta', label: 'Acta' }],
      materialLegado: [{ url: 'https://ejemplo.cl/guia', label: 'Guía' }],
    });
    expect(read?.cierres[1].revokeReason).toBe('r');
  });
});
