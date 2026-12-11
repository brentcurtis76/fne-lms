// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the combined informe (`InformeCombinado`, PRD 7.2, S18) with `fetch` faked. The year asked
 * is the board's year minus 1 and the title says it; each open row shows its bar AND its five counts in figures,
 * each beside its level mark; a protected row shows the PRD's sentence, no bar and no digit; no name or course; the
 * school's filter by community; the PDF link's address; one request per informe, none repeated on a re-render;
 * loading, failure with «Reintentar», not found, empty. Invented data.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import InformeCombinado, { groupByVia, registrosYear } from '../../../../../components/gestor-nuevo/diseno/tableros/InformeCombinado';
import { COMBINED_PROTECTED_SENTENCE } from '../../../../../lib/diseno/tableros/shapes';
import { COM_1_2, COM_5_6, NOT_FOUND, SCHOOL_A, fakeFetch, informe, type Route } from './fakeTableros';

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stub(route: Route) {
  const fake = fakeFetch(route);
  vi.stubGlobal('fetch', fake.fn);
  return fake;
}

const COMUNIDADES = [{ community_id: COM_5_6, community_name: 'Comunidad 5° y 6° básico', school_id: SCHOOL_A }];

const comunidadRoute: Route = (url) => {
  const u = new URL(url, 'http://x');
  if (u.pathname === '/api/diseno/informe-combinado/comunidad') {
    return { status: 200, body: informe(Number(u.searchParams.get('schoolId')), u.searchParams.get('communityId'), Number(u.searchParams.get('year'))) };
  }
  return NOT_FOUND;
};

describe('«Informe de mi comunidad»', () => {
  it('asks once, for the year before the board’s, and the title says that year', async () => {
    const fake = stub(comunidadRoute);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    expect(fake.calls).toEqual([
      {
        url: `/api/diseno/informe-combinado/comunidad?schoolId=${SCHOOL_A}&communityId=${COM_5_6}&year=2026`,
        method: 'GET',
        body: undefined,
      },
    ]);
    expect(registrosYear(2027)).toBe(2026);
    expect(screen.getByTestId('informe-titulo').textContent).toBe('Registros 2026');
    expect(screen.getByTestId('informe-aviso').textContent).toContain('los registros de tu comunidad sin nombres ni cursos');
  });

  it('each open row: the bar AND the five counts in figures, each beside its level mark', async () => {
    stub(comunidadRoute);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    const rows = screen.getAllByTestId('informe-practica');
    expect(rows).toHaveLength(3);
    const open = rows[0];
    expect(open.getAttribute('data-protegida')).toBe('false');
    expect(within(open).getByTestId('informe-barra').getAttribute('aria-hidden')).toBe('true');
    const figures = within(open).getAllByTestId('informe-cifra');
    expect(figures.map((f) => f.getAttribute('data-nivel'))).toEqual(['0', '1', '2', '3', '4']);
    expect(figures.map((f) => f.textContent)).toEqual([
      'Por Comenzar: 1',
      'Incipiente: 3',
      'En Desarrollo: 2',
      'Avanzado: 0',
      'Consolidado: 0',
    ]);
    for (const f of figures) expect(within(f).getByTestId('nivel-marca')).toBeTruthy();
    expect(within(open).getByTestId('informe-total').textContent).toBe('6 registros');
    // Segments only for levels with registros; widths from the counts.
    const segments = within(open).getByTestId('informe-barra').children;
    expect(segments).toHaveLength(3);
    expect((segments[1] as HTMLElement).style.width).toBe('50%');
  });

  it('a protected row: the PRD sentence, no bar, no figure, no digit at all', async () => {
    stub(comunidadRoute);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    const row = screen.getAllByTestId('informe-practica')[1];
    expect(row.getAttribute('data-protegida')).toBe('true');
    expect(within(row).getByTestId('informe-protegida').textContent).toBe(COMBINED_PROTECTED_SENTENCE);
    expect(COMBINED_PROTECTED_SENTENCE).toBe('Aún no hay suficientes registros para mostrar esta práctica sin identificar a nadie.');
    expect(within(row).queryByTestId('informe-barra')).toBeNull();
    expect(within(row).queryByTestId('informe-cifras')).toBeNull();
    expect(row.textContent).not.toMatch(/\d/);
  });

  it('groups by vía (in words) and proceso; no name of a person and no course anywhere', async () => {
    stub(comunidadRoute);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    const vias = screen.getAllByTestId('informe-via');
    expect(vias.map((v) => v.querySelector('h3')?.textContent)).toEqual(['Evaluación', 'Familias']);
    expect(within(vias[0]).getAllByTestId('informe-proceso').map((p) => p.querySelector('h4')?.textContent)).toEqual([
      'Evaluación formativa',
      'Evaluación auténtica',
    ]);
    const text = screen.getByTestId('informe-combinado').textContent ?? '';
    for (const word of ['Marta', 'Lucía', 'Carla', '5° A', 'BASICO']) expect(text).not.toContain(word);
  });

  it('«Descargar PDF» is a plain link to the PDF route, community scope, the registros’ year', async () => {
    const fake = stub(comunidadRoute);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    const link = screen.getByTestId('informe-pdf');
    expect(link.tagName).toBe('A');
    expect(link.textContent).toBe('Descargar PDF');
    expect(link.getAttribute('href')).toBe(
      `/api/diseno/informe-combinado/pdf?ambito=comunidad&schoolId=${SCHOOL_A}&communityId=${COM_5_6}&year=2026`
    );
    expect(fake.calls.some((c) => c.url.includes('/pdf'))).toBe(false);
  });

  it('with two communities a choice among them; each is asked once; a re-render asks nothing', async () => {
    const fake = stub(comunidadRoute);
    const dos = [...COMUNIDADES, { community_id: COM_1_2, community_name: 'Comunidad 1° y 2° básico', school_id: SCHOOL_A }];
    const view = render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={dos} />);
    await flush();
    expect(fake.calls).toHaveLength(1);
    fireEvent.change(screen.getByTestId('informe-comunidad'), { target: { value: COM_1_2 } });
    await flush();
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1].url).toContain(`communityId=${COM_1_2}`);
    fireEvent.change(screen.getByTestId('informe-comunidad'), { target: { value: COM_5_6 } });
    await flush();
    view.rerender(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={dos} />);
    await flush();
    expect(fake.calls).toHaveLength(2);
  });
});

describe('«Informe del colegio»', () => {
  const colegioRoute: Route = (url) => {
    const u = new URL(url, 'http://x');
    const year = Number(u.searchParams.get('year'));
    if (u.pathname === '/api/diseno/informe-combinado/comunidades') {
      return {
        status: 200,
        body: {
          school_id: SCHOOL_A,
          comunidades: [
            { community_id: COM_1_2, community_name: 'Comunidad 1° y 2° básico' },
            { community_id: COM_5_6, community_name: 'Comunidad 5° y 6° básico' },
          ],
        },
      };
    }
    if (u.pathname === '/api/diseno/informe-combinado/colegio') return { status: 200, body: informe(SCHOOL_A, null, year) };
    if (u.pathname === '/api/diseno/informe-combinado/comunidad') {
      return { status: 200, body: informe(SCHOOL_A, u.searchParams.get('communityId'), year) };
    }
    return NOT_FOUND;
  };

  it('asks the filter and the school informe (year minus 1) once each; the PDF link is the school’s', async () => {
    const fake = stub(colegioRoute);
    render(<InformeCombinado ambito="colegio" schoolId={SCHOOL_A} boardYear={2027} />);
    await flush();
    expect(fake.calls.map((c) => c.url).sort()).toEqual(
      [
        `/api/diseno/informe-combinado/colegio?schoolId=${SCHOOL_A}&year=2026`,
        `/api/diseno/informe-combinado/comunidades?schoolId=${SCHOOL_A}`,
      ].sort()
    );
    expect(screen.getByTestId('informe-titulo').textContent).toBe('Registros 2026');
    expect(screen.getByTestId('informe-pdf').getAttribute('href')).toBe(
      `/api/diseno/informe-combinado/pdf?ambito=colegio&schoolId=${SCHOOL_A}&year=2026`
    );
    expect(screen.getByTestId('informe-aviso').textContent).toContain('los registros del colegio sin nombres ni cursos');
  });

  it('the filter by community asks that community’s informe once; back to the whole school asks nothing', async () => {
    const fake = stub(colegioRoute);
    render(<InformeCombinado ambito="colegio" schoolId={SCHOOL_A} boardYear={2027} />);
    await flush();
    const select = screen.getByTestId('informe-filtro') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Todo el colegio',
      'Comunidad 1° y 2° básico',
      'Comunidad 5° y 6° básico',
    ]);
    fireEvent.change(select, { target: { value: COM_5_6 } });
    await flush();
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls[2].url).toBe(
      `/api/diseno/informe-combinado/comunidad?schoolId=${SCHOOL_A}&communityId=${COM_5_6}&year=2026`
    );
    expect(screen.getByTestId('informe-pdf').getAttribute('href')).toBe(
      `/api/diseno/informe-combinado/pdf?ambito=comunidad&schoolId=${SCHOOL_A}&communityId=${COM_5_6}&year=2026`
    );
    fireEvent.change(select, { target: { value: '' } });
    await flush();
    expect(fake.calls).toHaveLength(3);
  });

  it('no filter when the school has no community (or the list fails)', async () => {
    stub((url) => {
      if (url.includes('/comunidades')) return { status: 200, body: { school_id: SCHOOL_A, comunidades: [] } };
      return { status: 200, body: informe(SCHOOL_A, null, 2026) };
    });
    render(<InformeCombinado ambito="colegio" schoolId={SCHOOL_A} boardYear={2027} />);
    await flush();
    expect(screen.queryByTestId('informe-filtro')).toBeNull();
    expect(screen.getAllByTestId('informe-practica')).toHaveLength(3);
  });
});

describe('states', () => {
  it('loading while the answer is on its way; no PDF link yet', async () => {
    stub(() => 'hang');
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    expect(screen.getByText('Cargando el informe')).toBeTruthy();
    expect(screen.queryByTestId('informe-practica')).toBeNull();
    expect(screen.queryByTestId('informe-pdf')).toBeNull();
  });

  it('a failure offers «Reintentar», which asks again', async () => {
    let fail = true;
    const fake = stub((url) => (fail ? { status: 500, body: { error: 'No se pudo cargar el informe. Inténtalo de nuevo.' } } : comunidadRoute(url, {})));
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    expect(screen.getByTestId('informe-error').textContent).toContain('No se pudo cargar el informe.');
    expect(screen.queryByTestId('informe-pdf')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByTestId('informe-reintentar'));
    await flush();
    expect(fake.calls).toHaveLength(2);
    expect(screen.getAllByTestId('informe-practica')).toHaveLength(3);
  });

  it('a 404 says the informe is not available; an empty informe says so', async () => {
    stub(() => NOT_FOUND);
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    expect(screen.getByTestId('informe-no-disponible').textContent).toBe('Este informe no está disponible para ti.');
    cleanup();
    stub(() => ({ status: 200, body: { school_id: SCHOOL_A, community_id: COM_5_6, year: 2026, practicas: [] } }));
    render(<InformeCombinado ambito="comunidad" boardYear={2027} comunidades={COMUNIDADES} />);
    await flush();
    expect(screen.getByTestId('informe-vacio').textContent).toContain('Aún no hay registros de 2026 para mostrar');
  });
});

describe('groupByVia', () => {
  it('keeps the server’s order and groups by vía, then proceso', () => {
    const groups = groupByVia(informe(SCHOOL_A, null, 2026).practicas);
    expect(groups.map((g) => [g.area, g.procesos.map((p) => p.name)])).toEqual([
      ['evaluacion', ['Evaluación formativa', 'Evaluación auténtica']],
      ['familias', ['Encuentros con familias']],
    ]);
  });
});
