// @vitest-environment node
/**
 * Diseño 2027, release 3: the shapes and readers of the home's new keys and of the menu's three entries, and
 * `isHomeEmpty` for both a release 2 home and a whole one. Invented ids and names; a fake session client.
 */
import { describe, expect, it, vi } from 'vitest';
import { isHomeEmpty, type DisenoHome } from '../../../../lib/diseno/reader';
import { joinHome, shapeHomeMore, shapeMenu, type DisenoHomeMoreRaw } from '../../../../lib/diseno/inicio/shapes';
import { readDisenoHomeFull, readDisenoMenu } from '../../../../lib/diseno/inicio/reader';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const DISENO_6B = '0a6b0000-0000-4000-8000-000000000002';
const PROMESA_1 = '0d5a0000-0000-4000-8000-000000000011';

const MORE_EMPTY = { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } };
const RAW_EMPTY: DisenoHomeMoreRaw = { cursos: [], dondeColaboro: [], esperan: { promesas: [], comentarios: [] } };
const CURSO = {
  disenoId: DISENO_5A, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course' as const,
  subjectLabel: '5° A', legadoEntregado: true,
};
const DONDE = {
  disenoId: DISENO_6B, schoolId: 501, schoolName: 'Colegio Los Aromos', year: 2027, subjectKind: 'course' as const,
  subjectLabel: '6° B', legadoEntregado: false, aCargoName: 'Elena Paz', colaboradores: ['Irene Soto'], colaboradoresCount: 1,
  promesasPorEstado: {}, contraparteName: null,
};
const ESPERA = {
  promesaId: PROMESA_1, disenoId: DISENO_5A, subjectKind: 'course' as const, subjectLabel: '5° A', realizadorName: 'Marta Ríos',
  practicaName: 'Lectura compartida', as: 'contraparte' as const, condicionId: null, condicionTexto: null, since: null,
  proposalRound: 1, revision: 1, kind: 'propuesta' as const, hitoKey: null,
};
const EMPTY_HOME: DisenoHome = { misCursos: [], miInforme: [] };

describe('shapeHomeMore', () => {
  it('accepts the always-whole empty answer', () => {
    expect(shapeHomeMore(MORE_EMPTY)).toEqual(RAW_EMPTY);
  });

  it.each([
    ['null', null],
    ['a list', []],
    ['no cursos', { donde_colaboro: [], esperan: { promesas: [], comentarios: [] } }],
    ['no donde_colaboro', { cursos: [], esperan: { promesas: [], comentarios: [] } }],
    ['no esperan', { cursos: [], donde_colaboro: [] }],
    ['esperan as a list', { cursos: [], donde_colaboro: [], esperan: [] }],
    ['no comentarios', { cursos: [], donde_colaboro: [], esperan: { promesas: [] } }],
    ['release 2’s home', { mis_cursos: [], mi_informe: [] }],
  ])('is null for %s', (_label, data) => {
    expect(shapeHomeMore(data)).toBeNull();
  });

  it('drops rows whose ids or numbers are not of their kind', () => {
    const shaped = shapeHomeMore({
      cursos: [{ diseno_id: 'abc' }, { diseno_id: DISENO_5A, colaboradores: ['Irene Soto', 3, ' '], colaboradores_count: 1 }],
      donde_colaboro: [{ diseno_id: DISENO_6B, school_id: 'x', year: 2027 }],
      esperan: {
        promesas: [{ promesa_id: PROMESA_1, diseno_id: DISENO_5A, as: 'otro', proposal_round: 1, revision: 1 }, { promesa_id: PROMESA_1, diseno_id: DISENO_5A, as: 'contraparte', proposal_round: 1, revision: 'x' }],
        comentarios: [{ diseno_id: DISENO_5A, open: -1 }],
      },
    });
    expect(shaped).toEqual({
      cursos: [{ disenoId: DISENO_5A, colaboradores: ['Irene Soto'], colaboradoresCount: 1, promesasPorEstado: {}, contraparteName: null }],
      dondeColaboro: [],
      esperan: { promesas: [], comentarios: [] },
    });
  });
});

describe('shapeHomeMore, release 4: the kinds of «Esperan tu respuesta»', () => {
  const HITO = '0e5a0000-0000-4000-8000-000000000021';
  const COND = '0c5a0000-0000-4000-8000-000000000031';
  const base = {
    promesa_id: PROMESA_1, diseno_id: DISENO_5A, subject_kind: 'course', subject_label: '5° A', realizador_name: 'Marta Ríos',
    practica_name: 'Lectura compartida', as: 'contraparte', condicion_id: null, condicion_texto: null, since: null,
    proposal_round: 1, revision: 1,
  };
  const shape = (...promesas: unknown[]) => shapeHomeMore({ ...MORE_EMPTY, esperan: { promesas, comentarios: [] } })?.esperan.promesas;

  it('a release 3 entry (no kind) is a proposal and is copied as before', () => {
    expect(shape(base)).toEqual([ESPERA]);
    expect(shape({ ...base, kind: null })).toEqual([ESPERA]);
    expect(shape({ ...base, kind: 'propuesta', hito_key: null })).toEqual([ESPERA]);
  });

  it('copies each kind the contract names, with the hito key for a hito only', () => {
    const out = shape(
      { ...base, kind: 'renegociacion' },
      { ...base, kind: 'renegociacion', as: 'provider', condicion_id: COND, condicion_texto: 'Sala de computación' },
      { ...base, kind: 'hito', hito_key: HITO.toUpperCase() },
      { ...base, kind: 'alerta', as: 'provider', condicion_id: COND, condicion_texto: 'Sala de computación' },
      { ...base, kind: 'cumplimiento', hito_key: HITO },
      { ...base, kind: 'reparacion' },
    );
    expect(out?.map((e) => [e.kind, e.as, e.hitoKey, e.condicionId])).toEqual([
      ['renegociacion', 'contraparte', null, null],
      ['renegociacion', 'provider', null, COND],
      ['hito', 'contraparte', HITO, null],
      ['alerta', 'provider', null, COND],
      ['cumplimiento', 'contraparte', null, null],
      ['reparacion', 'contraparte', null, null],
    ]);
  });

  it('drops an unknown kind and a kind with a part the contract does not give it', () => {
    expect(shape(
      { ...base, kind: 'otra' },
      { ...base, kind: 3 },
      { ...base, kind: 'hito', as: 'provider' },
      { ...base, kind: 'alerta', as: 'contraparte' },
      { ...base, kind: 'cumplimiento', as: 'provider' },
      { ...base, kind: 'reparacion', as: 'provider' },
    )).toEqual([]);
  });

  it('a hito whose key is not an id keeps the entry with no key', () => {
    expect(shape({ ...base, kind: 'hito', hito_key: 'x' })?.[0]).toMatchObject({ kind: 'hito', hitoKey: null });
  });
});

describe('joinHome', () => {
  it('keeps release 2’s keys as they are and puts the extras in «Mis cursos»’ order', () => {
    const home: DisenoHome = { misCursos: [CURSO, { ...CURSO, disenoId: DISENO_6B }], miInforme: [] };
    const extra = (disenoId: string) => ({ disenoId, colaboradores: [], colaboradoresCount: 0, promesasPorEstado: {}, contraparteName: null });
    const full = joinHome(home, { ...RAW_EMPTY, cursos: [extra(DISENO_6B), extra(DISENO_5A)] });
    expect(full.misCursos).toBe(home.misCursos);
    expect(full.miInforme).toBe(home.miInforme);
    expect(full.misCursosMas.map((c) => c.disenoId)).toEqual([DISENO_5A, DISENO_6B]);
  });

  it('a course the second answer does not name gets no extras', () => {
    const full = joinHome({ misCursos: [CURSO], miInforme: [] }, RAW_EMPTY);
    expect(full.misCursosMas).toEqual([]);
  });
});

describe('shapeMenu', () => {
  it('copies each entry only when it is exactly true', () => {
    expect(shapeMenu({ diseno: true, comunidad: 'true', colegio: 1, year: 2027 })).toEqual({ diseno: true, comunidad: false, colegio: false });
    expect(shapeMenu({})).toEqual({ diseno: false, comunidad: false, colegio: false });
  });

  it.each([[null], [true], [[true]], ['x']])('is null for %j', (data) => {
    expect(shapeMenu(data)).toBeNull();
  });
});

describe('isHomeEmpty', () => {
  it('judges a release 2 home as before', () => {
    expect(isHomeEmpty(EMPTY_HOME)).toBe(true);
    expect(isHomeEmpty({ misCursos: [CURSO], miInforme: [] })).toBe(false);
  });

  it('is false for a person with only «Donde colaboro» (Irene) or only something waiting (Lucía)', () => {
    expect(isHomeEmpty({ ...EMPTY_HOME, misCursosMas: [], dondeColaboro: [DONDE], esperan: { promesas: [], comentarios: [] } })).toBe(false);
    expect(isHomeEmpty({ ...EMPTY_HOME, misCursosMas: [], dondeColaboro: [], esperan: { promesas: [ESPERA], comentarios: [] } })).toBe(false);
    expect(isHomeEmpty({ ...EMPTY_HOME, misCursosMas: [], dondeColaboro: [], esperan: { promesas: [], comentarios: [{ disenoId: DISENO_5A, schoolName: '', subjectKind: 'course', subjectLabel: '5° A', open: 1 }] } })).toBe(false);
  });

  it('is true for a whole home with nothing in it', () => {
    expect(isHomeEmpty({ ...EMPTY_HOME, misCursosMas: [], dondeColaboro: [], esperan: { promesas: [], comentarios: [] } })).toBe(true);
  });
});

describe('the readers', () => {
  const client = (answers: Record<string, unknown>) =>
    ({ rpc: vi.fn(async (name: string) => answers[name] ?? { data: null, error: { message: 'unknown' } }) }) as any;

  it('readDisenoHomeFull asks the two functions by name and joins them', async () => {
    const session = client({
      diseno_home: { data: { mis_cursos: [], mi_informe: [] }, error: null },
      diseno_home_more: { data: { ...MORE_EMPTY, donde_colaboro: [{ diseno_id: DISENO_6B, school_id: 501, year: 2027 }] }, error: null },
    });
    const result = await readDisenoHomeFull(session);
    expect(result.kind).toBe('ok');
    expect(session.rpc.mock.calls.map((c: unknown[]) => c[0]).sort()).toEqual(['diseno_home', 'diseno_home_more']);
    expect(session.rpc.mock.calls.every((c: unknown[]) => c.length === 1)).toBe(true);
  });

  it('readDisenoHomeFull fails whole when either call fails', async () => {
    await expect(readDisenoHomeFull(client({ diseno_home: { data: { mis_cursos: [], mi_informe: [] }, error: null } }))).resolves.toEqual({ kind: 'error' });
    await expect(readDisenoHomeFull(client({ diseno_home_more: { data: MORE_EMPTY, error: null } }))).resolves.toEqual({ kind: 'error' });
  });

  it('readDisenoMenu makes one call and is null on an error or a throw', async () => {
    const session = client({ diseno_menu: { data: { diseno: true, comunidad: false, colegio: true, year: 2027 }, error: null } });
    await expect(readDisenoMenu(session)).resolves.toEqual({ diseno: true, comunidad: false, colegio: true });
    expect(session.rpc).toHaveBeenCalledTimes(1);
    expect(session.rpc).toHaveBeenCalledWith('diseno_menu');
    await expect(readDisenoMenu(client({ diseno_menu: { data: { diseno: true }, error: { message: 'boom' } } }))).resolves.toBeNull();
    const throwing = { rpc: vi.fn(async () => { throw new Error('network'); }) } as any;
    await expect(readDisenoMenu(throwing)).resolves.toBeNull();
  });
});
