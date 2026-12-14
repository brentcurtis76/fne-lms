// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the shell's own pieces of one diseño's page. The tab «Promesas» (rows, states in words,
 * «Plazo vencido», level marks, the two empty states), the words and addresses (`parseVista`, the hrefs, the first
 * sentence of a promesa for a course and for a school vía), and `LegadoLector`, exported from `CursoLegado.tsx`,
 * which draws exactly what the tab «Legado» draws. Invented people and ids.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../../components/gestor-nuevo/diseno/visor', () => ({
  default: ({ versionId, title }: { versionId: string; title: string }) => (
    <div data-testid="visor-falso" data-version={versionId} data-title={title} />
  ),
}));
vi.mock('../../../../../components/gestor-nuevo/diseno/ruta/RutaCurso', () => ({ default: () => <div data-testid="ruta-falsa" /> }));
vi.mock('../../../../../components/gestor-nuevo/diseno/personas/PersonasCurso', () => ({ default: () => <div data-testid="personas-falsas" /> }));
vi.mock('../../../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({ default: () => <div data-testid="conversacion-falsa" /> }));

import PromesasCurso from '../../../../../components/gestor-nuevo/diseno/curso/PromesasCurso';
import {
  cursoPromesas,
  diaPalabras,
  nuevaPromesaHref,
  parseVista,
  primeraFrase,
  promesaHref,
  vistaHref,
  type CursoPromesa,
} from '../../../../../components/gestor-nuevo/diseno/curso/textos';
import CursoLegado, { LegadoLector, dejaLine, disenoCrumbs } from '../../../../../components/gestor-nuevo/diseno/CursoLegado';
import type { DisenoLegado, DisenoPage } from '../../../../../lib/diseno/reader';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const P1 = '0d5a0000-0000-4000-8000-000000000011';
const P2 = '0d5a0000-0000-4000-8000-000000000012';

const promesa = (over: Partial<CursoPromesa> = {}): CursoPromesa => ({
  promesaId: P1,
  state: 'prometida',
  practicaName: 'Construcción de rúbricas',
  viaName: 'Evaluación',
  nivelPartida: 1,
  nivelPrometido: 3,
  fecha: '2027-11-30',
  plazoVencido: false,
  ...over,
});

afterEach(cleanup);

describe('the words and addresses', () => {
  it('parseVista: none or a known tab; anything else is null', () => {
    expect(parseVista(undefined)).toBe('promesas');
    expect(parseVista('promesas')).toBe('promesas');
    expect(parseVista('legado')).toBe('legado');
    expect(parseVista('ruta')).toBe('ruta');
    for (const raw of ['', 'Legado', 'otra', ' ruta', ['legado'], 1, null]) expect(parseVista(raw)).toBeNull();
  });

  it('the addresses', () => {
    expect(vistaHref(DISENO, 'promesas')).toBe(`/diseno/${DISENO}`);
    expect(vistaHref(DISENO, 'legado')).toBe(`/diseno/${DISENO}?vista=legado`);
    expect(vistaHref(DISENO, 'ruta')).toBe(`/diseno/${DISENO}?vista=ruta`);
    expect(nuevaPromesaHref(DISENO)).toBe(`/diseno/${DISENO}/promesas/nueva`);
    expect(promesaHref(P1)).toBe(`/diseno/promesas/${P1}`);
  });

  it('the first sentence: a course, a school vía, a draft with gaps', () => {
    expect(primeraFrase(promesa(), '5 BASICO A', 'course')).toBe(
      'Prometo que en la práctica Construcción de rúbricas, de la vía Evaluación, en el 5° A, nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027.'
    );
    expect(primeraFrase(promesa({ viaName: 'Liderazgo', nivelPartida: 0, nivelPrometido: 4, fecha: '2027-06-01' }), 'Liderazgo', 'via')).toBe(
      'Prometo que en la práctica Construcción de rúbricas, de la vía Liderazgo, en nuestro colegio, nuestro nivel pasará de Por Comenzar a Consolidado al 1 de junio de 2027.'
    );
    expect(primeraFrase(promesa({ viaName: null, nivelPartida: 2, nivelPrometido: null, fecha: null }), '5° A', 'course')).toBe(
      'Prometo que en la práctica Construcción de rúbricas, en el 5° A, nuestro nivel pasará de En Desarrollo a … al ….'
    );
    expect(diaPalabras('2027-13-01')).toBeNull();
    expect(diaPalabras(null)).toBeNull();
  });

  it('cursoPromesas copies only what a row draws', () => {
    const copied = cursoPromesas([
      {
        promesa_id: P1, state: 'borrador', practica_name: 'X', via_name: null, nivel_partida: null, nivel_prometido: 2,
        fecha: null, plazo_vencido: false, evidencia: 'secreto', revision: 3,
      } as never,
    ]);
    expect(copied).toEqual([
      { promesaId: P1, state: 'borrador', practicaName: 'X', viaName: null, nivelPartida: null, nivelPrometido: 2, fecha: null, plazoVencido: false },
    ]);
  });
});

describe('the tab «Promesas»', () => {
  it('rows: a link with the sentence, the state in words, «Plazo vencido» only where the list says so, the level marks', () => {
    render(
      <PromesasCurso
        promesas={[promesa({ plazoVencido: true }), promesa({ promesaId: P2, state: 'propuesta', nivelPartida: null, nivelPrometido: 2 })]}
        subjectLabel="5 BASICO A"
        subjectKind="course"
        isACargo={false}
      />
    );
    const list = screen.getByRole('list', { name: 'Promesas de este diseño' });
    const rows = within(list).getAllByTestId('curso-promesa');
    expect(rows.map((r) => r.getAttribute('data-promesa'))).toEqual([P1, P2]);
    expect(within(rows[0]).getByRole('link')).toHaveAttribute('href', `/diseno/promesas/${P1}`);
    expect(within(rows[0]).getByTestId('curso-promesa-estado')).toHaveTextContent('Prometida');
    expect(within(rows[0]).getByTestId('curso-promesa-plazo-vencido')).toHaveTextContent('Plazo vencido');
    expect(within(rows[0]).getByTestId('curso-promesa-niveles')).toHaveTextContent('Nivel de partida: Incipiente');
    expect(within(rows[0]).getByTestId('curso-promesa-niveles')).toHaveTextContent('Nivel prometido: Avanzado');

    expect(within(rows[1]).getByRole('link')).toHaveAttribute('href', `/diseno/promesas/${P2}`);
    expect(within(rows[1]).getByTestId('curso-promesa-estado')).toHaveTextContent('Propuesta');
    expect(within(rows[1]).queryByTestId('curso-promesa-plazo-vencido')).not.toBeInTheDocument();
    expect(within(rows[1]).queryByTestId('curso-promesa-partida')).not.toBeInTheDocument();
    expect(within(rows[1]).getByTestId('curso-promesa-prometido')).toHaveAttribute('data-nivel', '2');
    expect(within(rows[1]).getByTestId('curso-promesa-niveles')).toHaveTextContent('Nivel prometido: En Desarrollo');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('every state of release 3 is said in words', () => {
    const states = ['borrador', 'propuesta', 'devuelta', 'prometida', 'revocada'] as const;
    render(
      <PromesasCurso
        promesas={states.map((state, i) => promesa({ promesaId: `0d5a0000-0000-4000-8000-00000000002${i}`, state }))}
        subjectLabel="5 BASICO A"
        subjectKind="course"
        isACargo
      />
    );
    expect(screen.getAllByTestId('curso-promesa-estado').map((b) => b.textContent)).toEqual([
      'Borrador',
      'Propuesta',
      'Devuelta',
      'Prometida',
      'Revocada',
    ]);
  });

  it('empty, for the person a cargo and for anybody else', () => {
    render(<PromesasCurso promesas={[]} subjectLabel="5 BASICO A" subjectKind="course" isACargo />);
    expect(screen.getByRole('heading', { level: 2, name: 'Aún no hay promesas' })).toBeInTheDocument();
    expect(screen.getByText('Cuando hagas una promesa, aparecerá aquí. Empieza con «Hacer una promesa».')).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    cleanup();
    render(<PromesasCurso promesas={[]} subjectLabel="5 BASICO A" subjectKind="course" isACargo={false} />);
    expect(screen.getByTestId('curso-promesas-vacio').textContent).toBe('No hay promesas para mostrar');
  });
});

const LEGADO: DisenoLegado = {
  informeId: '0c5a0000-0000-4000-8000-000000000003',
  informeYear: 2026,
  informeSubjectLabel: '5° A',
  versionId: '0b5a0000-0000-4000-8000-000000000002',
  versionNo: 2,
  title: 'Informe del 5° A · 2026',
  authors: ['Rocío Inventada'],
  writtenOn: '2026-12-02',
  coversWholeCourse: false,
  viaLabels: ['Convivencia', 'Evaluación'],
  informePersons: ['Tomás Vera'],
  deliveredAt: '2026-12-11T13:00:00Z',
};
const PAGE: DisenoPage = {
  disenoId: DISENO,
  schoolId: 501,
  schoolName: 'Colegio Los Aromos',
  year: 2027,
  subjectKind: 'course',
  subjectLabel: '5° A',
  aCargoName: 'Marta Ríos',
  legado: LEGADO,
};

describe('LegadoLector', () => {
  it('is exported and draws what the tab «Legado» draws', () => {
    const alone = render(<LegadoLector legado={LEGADO} subjectKind="course" />);
    const aloneHtml = alone.getByTestId('curso-legado').outerHTML;
    expect(alone.getByTestId('curso-legado-deja')).toHaveTextContent('Lo deja Tomás Vera, a cargo del 5° A en 2026');
    expect(alone.getByRole('heading', { level: 2, name: 'Informe del 5° A · 2026' })).toBeInTheDocument();
    expect(alone.getByText('Vías: Convivencia, Evaluación · Escrito por Rocío Inventada · Escrito el 2 de diciembre de 2026')).toBeInTheDocument();
    expect(alone.getByText('Entregado el 11 de diciembre de 2026, 10:00')).toBeInTheDocument();
    expect(alone.getByTestId('visor-falso')).toHaveAttribute('data-version', LEGADO.versionId);
    cleanup();

    render(<CursoLegado page={PAGE} vista="legado" isACargo={false} callerPersonId="x" promesas={null} />);
    expect(screen.getByTestId('curso-legado').outerHTML).toBe(aloneHtml);
  });

  it('a vía says «Lo deja … (vía, año)»; release 2’s helpers keep their form', () => {
    render(<LegadoLector legado={{ ...LEGADO, informeSubjectLabel: 'Liderazgo' }} subjectKind="via" />);
    expect(screen.getByTestId('curso-legado-deja')).toHaveTextContent('Lo deja Tomás Vera (Liderazgo, 2026)');
    expect(dejaLine({ ...LEGADO, informePersons: ['A', 'B'] }, 'course')).toBe('Lo dejan A y B, a cargo del 5° A en 2026');
    expect(disenoCrumbs(PAGE)).toEqual([{ label: 'Diseño 2027' }, { label: '5° A' }]);
  });
});
