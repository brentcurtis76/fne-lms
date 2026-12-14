// @vitest-environment node
/**
 * Diseño 2027, release 4: the readers of the closing keys of the view (`lib/diseno/cierre/shapes.ts`) and of the
 * realising keys (`lib/diseno/seguimiento/shapes.ts`, `lib/diseno/seguimiento/view.ts`): only the known keys, entries
 * without an id dropped, nothing filled in that the database did not send. Invented values.
 */
import { describe, expect, it } from 'vitest';
import {
  readCierre,
  readNaceDe,
  readPuedeReconocer,
  readReclamo,
  readRegistroPosterior,
  readReparacion,
} from '../../../../lib/diseno/cierre/shapes';
import { readCondicionAlerta, readHitoDetalle, readLinks, readTerminoAnterior } from '../../../../lib/diseno/seguimiento/shapes';
import { readNuevaPromesaId, readViewR4 } from '../../../../lib/diseno/seguimiento/view';

const ID = (n: number) => `0e0e0e0e-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('closing readers', () => {
  it('cierre of a revoked promesa: only its reason', () => {
    expect(readCierre({ revoke_reason: 'Cambió la persona a cargo del curso' })).toEqual({
      nivel_alcanzado: null,
      evidence_links: [],
      material_legado: [],
      que_funciono: null,
      que_no_funciono: null,
      que_recomiendo: null,
      declared_at: null,
      satisfaccion_at: null,
      reconocimiento: null,
      revoke_reason: 'Cambió la persona a cargo del curso',
    });
    expect(readCierre(null)).toBeNull();
    expect(readCierre([])).toBeNull();
  });

  it('reclamo and reparaciones: a decision outside the three is dropped; the opener’s id never passes', () => {
    expect(readReparacion({ reparacion_id: ID(1), decision: 'accepted', round_no: 2 })).toMatchObject({ decision: 'accepted', round_no: 2 });
    expect(readReparacion({ reparacion_id: ID(1), decision: 'aceptada' })).toBeNull();
    const reclamo = readReclamo({ texto: 'x', opened_by: ID(9), opened_by_name: 'Lucía Mena', reparaciones: 'no' })!;
    expect(reclamo).toEqual({ texto: 'x', opened_by_name: 'Lucía Mena', opened_at: null, reparaciones: [] });
  });

  it('puede_reconocer is never null; nace_de needs an id and a state; registro posterior needs a level', () => {
    expect(readPuedeReconocer(undefined)).toEqual({ promesa: false, hito_keys: [] });
    expect(readPuedeReconocer({ promesa: 'true', hito_keys: [ID(1).toUpperCase()] })).toEqual({ promesa: false, hito_keys: [ID(1)] });
    expect(readNaceDe({ promesa_id: ID(1), state: 'cerrada_con_reparacion' })).toEqual({
      promesa_id: ID(1),
      practica_name: '-',
      state: 'cerrada_con_reparacion',
    });
    expect(readNaceDe({ promesa_id: ID(1), state: 'cerrada' })).toBeNull();
    expect(readRegistroPosterior({ nivel: 5, registered_month: '2027-10' })).toBeNull();
    expect(readRegistroPosterior({ nivel: 0, registered_month: '2027-10', answers: [1] })).toEqual({ nivel: 0, registered_month: '2027-10' });
  });
});

describe('realising readers', () => {
  it('a group of keys is read whole when any of it is sent, else left out', () => {
    expect(readHitoDetalle({ hito_key: ID(1) })).toEqual({});
    expect(readHitoDetalle({ closed_at: '2027-06-01T12:00:00Z' })).toMatchObject({ closed_at: '2027-06-01T12:00:00Z', declared_links: [] });
    expect(readCondicionAlerta({})).toEqual({});
    expect(readCondicionAlerta({ alert_state: 'otro' })).toMatchObject({ alert_state: 'none' });
  });

  it('links without a url are dropped', () => {
    expect(readLinks([{ url: 'https://a.example.org', label: 'A', extra: 1 }, { label: 'sin url' }, 'x'])).toEqual([
      { url: 'https://a.example.org', label: 'A' },
    ]);
  });

  it('past terms read either id names', () => {
    expect(readTerminoAnterior({ terms_id: ID(1), terms_no: 1, kind: 'renegotiation', status: 'declined' })).toMatchObject({
      terms_id: ID(1),
      terms_no: 1,
      kind: 'renegotiation',
      status: 'declined',
    });
    expect(readTerminoAnterior({ id: ID(2), no: 2, kind: 'otra' })).toMatchObject({ terms_id: ID(2), terms_no: 2, kind: null });
    expect(readTerminoAnterior({ no: 2 })).toBeNull();
  });

  it('the view’s release-4 keys only when sent; nueva_promesa_id likewise', () => {
    expect(readViewR4({}, () => null, () => null)).toEqual({});
    expect(readViewR4({ reclamo: null, avances: null }, () => null, () => null)).toEqual({ reclamo: null, avances: [] });
    expect(readNuevaPromesaId({})).toEqual({});
    expect(readNuevaPromesaId({ nueva_promesa_id: ID(3) })).toEqual({ nueva_promesa_id: ID(3) });
  });
});
