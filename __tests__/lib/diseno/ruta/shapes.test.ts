// @vitest-environment node
/**
 * Diseño 2027, release 3: the shapes of the tab «Ruta» (`lib/diseno/ruta/shapes.ts`). Copies field by field,
 * never works out a level, and applies the database's one-open-promesa rule. Invented keys and ids.
 */
import { describe, expect, it } from 'vitest';
import type { Level } from '../../../../lib/diseno/shared';
import { holdsPractica, shapeRuta, shapeRutaLevels, shapeRutaPromesas } from '../../../../lib/diseno/ruta/shapes';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const P1 = '0d5a0000-0000-4000-8000-000000000001';

describe('shapeRutaLevels', () => {
  it('keeps only whole levels 0..4, the first row of a key, and nothing for an answer of another form', () => {
    const levels = shapeRutaLevels([
      { practica_key: 'a:x', nivel: 0 },
      { practica_key: 'a:x', nivel: 3 },
      { practica_key: 'a:y', nivel: -1 },
      { practica_key: 'a:z', nivel: null },
      { practica_key: '', nivel: 2 },
      'nonsense',
    ]);
    expect([...levels]).toEqual([['a:x', 0]]);
    expect(shapeRutaLevels(null).size).toBe(0);
    expect(shapeRutaLevels({ practica_key: 'a:x', nivel: 1 }).size).toBe(0);
  });
});

describe('shapeRutaPromesas', () => {
  it('groups by práctica key, drops rows without a uuid or a known state, ignores unknown keys', () => {
    const byKey = shapeRutaPromesas({
      promesas: [
        { promesa_id: P1.toUpperCase(), practica_key: 'a:x', state: 'propuesta', revision: 2, extra: 'x' },
        { promesa_id: 'nope', practica_key: 'a:x', state: 'borrador' },
        { promesa_id: P1, practica_key: 'a:y', state: 'inventado' },
      ],
    });
    expect([...byKey]).toEqual([['a:x', [{ promesaId: P1, state: 'propuesta' }]]]);
    expect(shapeRutaPromesas(null).size).toBe(0);
  });
});

describe('holdsPractica', () => {
  it('open states hold the práctica; final states free it', () => {
    for (const state of ['borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo'] as const) {
      expect(holdsPractica([{ promesaId: P1, state }])).toBe(true);
    }
    for (const state of ['revocada', 'cumplida', 'cerrada_con_reparacion'] as const) {
      expect(holdsPractica([{ promesaId: P1, state }])).toBe(false);
    }
    expect(holdsPractica([])).toBe(false);
  });
});

describe('shapeRuta', () => {
  const base = {
    diseno_id: DISENO,
    subject_kind: 'via',
    vias: [{ area: 'liderazgo', via_name: 'Liderazgo', basis: 'published' }],
    practicas: [
      { practica_key: 'liderazgo:a', area: 'liderazgo', proceso_name: null, practica_name: 'A', niveles: [{ nivel: 9, descriptores: [{ texto: 'x' }] }] },
      { practica_key: 'liderazgo:a', area: 'liderazgo', proceso_name: null, practica_name: 'A otra vez', niveles: [] },
      { practica_key: 'otra:b', area: 'otra', proceso_name: null, practica_name: 'Fuera de las vías', niveles: [] },
    ],
  };

  it('refuses an answer of another form', () => {
    expect(shapeRuta(null, new Map(), new Map())).toBeNull();
    expect(shapeRuta({ ...base, diseno_id: 'x' }, new Map(), new Map())).toBeNull();
    expect(shapeRuta({ ...base, vias: null }, new Map(), new Map())).toBeNull();
  });

  it('keeps a key once, leaves out a práctica of a vía not given, always five levels, and only known level texts', () => {
    const ruta = shapeRuta(base, new Map(), new Map())!;
    expect(ruta.subjectKind).toBe('via');
    expect(ruta.sinRegistro).toBe(true);
    expect(ruta.vias[0].procesos).toHaveLength(1);
    const [only] = ruta.vias[0].procesos[0].practicas;
    expect(ruta.vias[0].procesos[0].practicas).toHaveLength(1);
    expect(only.practicaName).toBe('A');
    expect(only.niveles.map((n) => n.nivel)).toEqual([0, 1, 2, 3, 4]);
    expect(only.niveles.every((n) => n.descriptores.length === 0)).toBe(true);
  });

  it('a level given for a key sets it; levels for keys outside the ruta are ignored', () => {
    const ruta = shapeRuta(base, new Map<string, Level>([['liderazgo:a', 2], ['otra:b', 3]]), new Map())!;
    expect(ruta.vias[0].procesos[0].practicas[0].nivelRegistro).toBe(2);
    expect(ruta.conNiveles).toBe(true);
    expect(ruta.sinRegistro).toBe(false);
  });
});
