// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: «Diseño 2027 de mi comunidad» (`/diseno/comunidad`, PRD 9 screen 12; S10, S11b, S18, S20).
 * Who reaches it (getServerSideProps, the boards' reader faked per invented person), what the board shows (courses,
 * promesas by state with their next hito, the diseño linked only where the answer carries its id), the tab «Informe
 * de mi comunidad» only when the answer allows it, and no request from the browser on the first tab.
 */
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComunidadBoard } from '../../../lib/diseno/tableros/shapes';
import {
  COM_5_6,
  D_1C,
  D_5A,
  P_5A,
  SCHOOL_A,
  boardCarla,
  boardDiego,
  boardLucia,
  fakeFetch,
  informe,
} from '../../components/gestor-nuevo/diseno/tableros/fakeTableros';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  readComunidadBoard: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../lib/diseno/tableros/readers', () => ({ readComunidadBoard: mocks.readComunidadBoard }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({
    children,
    breadcrumbs,
    currentPage,
  }: {
    children: React.ReactNode;
    breadcrumbs: Array<{ label: string }>;
    currentPage: string;
  }) => (
    <div data-testid="marco" data-current-page={currentPage}>
      <nav aria-label="Migas">{breadcrumbs.map((b) => b.label).join(' / ')}</nav>
      {children}
    </div>
  ),
}));

import ComunidadPage, { getServerSideProps } from '../../../pages/diseno/comunidad';

type Person = 'carla' | 'lucia' | 'diego' | 'ana' | 'sofia' | 'nora' | 'hugo' | 'mario';

const SESSION = { session: 'own' };

/** What `diseno_community_board` answers each invented person (school A on; Hugo's school B off). */
function boardOf(person: Person, schoolAOn = true): { kind: 'ok'; answer: ComunidadBoard } | { kind: 'not_found' } {
  if (!schoolAOn) return { kind: 'not_found' };
  if (person === 'carla') return { kind: 'ok', answer: boardCarla() };
  if (person === 'lucia') return { kind: 'ok', answer: boardLucia() };
  if (person === 'diego') return { kind: 'ok', answer: boardDiego() };
  // Ana, Sofía and Nora belong to no community; Hugo's school is off; Mario has no community.
  return { kind: 'not_found' };
}

function as(person: Person | null, opts: { schoolAOn?: boolean; verdict?: string } = {}) {
  mocks.getServerSideUser.mockResolvedValue(person ? { id: `id-${person}` } : null);
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue(opts.verdict ?? 'allowed');
  mocks.readComunidadBoard.mockImplementation(async () => (person ? boardOf(person, opts.schoolAOn ?? true) : { kind: 'not_found' }));
}

const context = (query: Record<string, string | string[]> = {}) => ({ query, req: {}, res: {} }) as never;

async function propsFor(person: Person | null, query: Record<string, string | string[]> = {}, opts: { schoolAOn?: boolean; verdict?: string } = {}) {
  as(person, opts);
  return getServerSideProps(context(query));
}

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

let fetchFake: ReturnType<typeof fakeFetch>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServiceRoleClient.mockReturnValue({ service: true });
  mocks.createPagesServerClient.mockReturnValue(SESSION);
  fetchFake = fakeFetch((url) => {
    const u = new URL(url, 'http://x');
    return {
      status: 200,
      body: informe(Number(u.searchParams.get('schoolId')), u.searchParams.get('communityId'), Number(u.searchParams.get('year'))),
    };
  });
  vi.stubGlobal('fetch', fetchFake.fn);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderFor(person: Person, query: Record<string, string | string[]> = {}) {
  const result = await propsFor(person, query);
  if (!('props' in result)) throw new Error('expected props');
  const props = await result.props;
  render(<ComunidadPage {...props} />);
  await flush();
  return props;
}

describe('who reaches it', () => {
  it('signed out, or held for a password change: not found, nothing read', async () => {
    expect(await propsFor(null)).toEqual({ notFound: true });
    expect(mocks.readComunidadBoard).not.toHaveBeenCalled();
    expect(await propsFor('carla', {}, { verdict: 'blocked' })).toEqual({ notFound: true });
    expect(mocks.readComunidadBoard).not.toHaveBeenCalled();
  });

  it('reads the board with the person’s own session and the function’s own year', async () => {
    await propsFor('carla');
    expect(mocks.readComunidadBoard).toHaveBeenCalledWith(SESSION, undefined);
  });

  it.each(['ana', 'sofia', 'nora', 'hugo', 'mario'] as const)('%s, with no community board: not found, as a wrong address', async (person) => {
    expect(await propsFor(person)).toEqual({ notFound: true });
  });

  it('S20: with school A switched off, Carla and Lucía get not found too', async () => {
    expect(await propsFor('carla', {}, { schoolAOn: false })).toEqual({ notFound: true });
    expect(await propsFor('lucia', { vista: 'informe' }, { schoolAOn: false })).toEqual({ notFound: true });
  });

  it('an unknown vista is not found before anything is read; a failed or throwing read is not found', async () => {
    expect(await propsFor('lucia', { vista: 'otra' })).toEqual({ notFound: true });
    expect(await propsFor('lucia', { vista: ['informe', 'informe'] })).toEqual({ notFound: true });
    expect(mocks.getServerSideUser).not.toHaveBeenCalled();
    as('lucia');
    mocks.readComunidadBoard.mockResolvedValue({ kind: 'error' });
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
    mocks.readComunidadBoard.mockRejectedValue(new Error('boom'));
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
  });

  it('the informe’s tab for a member the answer does not let ask it (Carla, Diego): not found', async () => {
    expect(await propsFor('carla', { vista: 'informe' })).toEqual({ notFound: true });
    expect(await propsFor('diego', { vista: 'informe' })).toEqual({ notFound: true });
  });

  it('Lucía, the leader, opens both tabs', async () => {
    expect(await propsFor('lucia')).toEqual({ props: { board: boardLucia(), vista: 'cursos' } });
    expect(await propsFor('lucia', { vista: 'informe' })).toEqual({ props: { board: boardLucia(), vista: 'informe' } });
  });
});

describe('the board', () => {
  it('S10, Carla: the courses of her community, Marta’s promesa made, its state in words and its next hito; the práctica opens the promesa; no informe tab', async () => {
    await renderFor('carla');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Diseño 2027 de mi comunidad');
    expect(screen.getByTestId('marco').textContent).toContain('Comunidad 5° y 6° básico · Colegio Los Aromos');
    const cursos = screen.getAllByTestId('comunidad-curso');
    expect(cursos).toHaveLength(2);
    expect(within(cursos[0]).getByTestId('comunidad-curso-nombre').textContent).toBe('5° A');
    expect(within(cursos[0]).queryByTestId('comunidad-curso-enlace')).toBeNull();
    expect(cursos[0].textContent).toContain('A cargo: Marta Ríos');
    expect(within(cursos[0]).getByTestId('comunidad-curso-estados').textContent).toBe('1 prometida');
    const promesa = within(cursos[0]).getByTestId('comunidad-promesa');
    expect(promesa.textContent).toContain('Construcción de rúbricas con estudiantes');
    expect(promesa.textContent).toContain('Prometida');
    expect(within(promesa).getByTestId('comunidad-promesa-hito').textContent).toBe('Hito 2 · 30 de junio de 2027');
    // The answer lists only promesas Carla may read: the práctica opens its page; the course stays plain text.
    const enlace = within(promesa).getByTestId('comunidad-promesa-enlace');
    expect(enlace.textContent).toBe('Construcción de rúbricas con estudiantes');
    expect(enlace.getAttribute('href')).toBe(`/diseno/promesas/${P_5A}`);
    expect(promesa.querySelectorAll('a')).toHaveLength(1);
    expect(within(cursos[1]).getByTestId('comunidad-curso-estados').textContent).toBe('Aún no hay promesas');
    expect(screen.queryByTestId('tab-informe')).toBeNull();
    expect(fetchFake.calls).toHaveLength(0);
  });

  it('Lucía: the 5° A is a link to its diseño; the two tabs are addresses', async () => {
    await renderFor('lucia');
    // The menu marks its entry by this id (the sidebar's DISENO_COMUNIDAD_CHILD_ID).
    expect(screen.getByTestId('marco').getAttribute('data-current-page')).toBe('diseno-comunidad');
    const link = screen.getByTestId('comunidad-curso-enlace');
    expect(link.getAttribute('href')).toBe(`/diseno/${D_5A}`);
    expect(screen.getByTestId('tab-cursos').getAttribute('href')).toBe('/diseno/comunidad');
    expect(screen.getByTestId('tab-cursos').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('tab-informe').getAttribute('href')).toBe('/diseno/comunidad?vista=informe');
    expect(screen.getByTestId('tab-informe').textContent).toBe('Informe de mi comunidad');
    expect(fetchFake.calls).toHaveLength(0);
  });

  it('S11b, Diego: his own community only; nothing of the 5° A', async () => {
    await renderFor('diego');
    expect(screen.getAllByTestId('comunidad-curso')).toHaveLength(1);
    expect(screen.getByTestId('comunidad-curso-enlace').getAttribute('href')).toBe(`/diseno/${D_1C}`);
    const html = document.body.innerHTML;
    expect(html).not.toContain(D_5A);
    expect(html).not.toContain(P_5A);
    expect(html).not.toContain('Marta');
  });

  it('S18, Lucía’s informe tab: one request, for the year before the board’s; the title says it; a re-render asks nothing', async () => {
    const props = await renderFor('lucia', { vista: 'informe' });
    expect(fetchFake.calls.map((c) => c.url)).toEqual([
      `/api/diseno/informe-combinado/comunidad?schoolId=${SCHOOL_A}&communityId=${COM_5_6}&year=2026`,
    ]);
    expect(screen.getByTestId('informe-titulo').textContent).toBe('Registros 2026');
    expect(screen.getByTestId('tab-informe').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('marco').querySelector('nav')?.textContent).toBe(
      'Gestor de Cambio / Diseño 2027 de mi comunidad / Informe de mi comunidad'
    );
    cleanup();
    const view = render(<ComunidadPage {...props} />);
    await flush();
    view.rerender(<ComunidadPage {...props} />);
    await flush();
    expect(fetchFake.calls).toHaveLength(2);
  });

  it('a community with no course says so', async () => {
    as('carla');
    const board = boardCarla();
    board.comunidades[0].cursos = [];
    render(<ComunidadPage board={board} vista="cursos" />);
    expect(screen.getByTestId('comunidad-vacia').textContent).toContain('Aún no hay cursos en esta comunidad');
  });

  it('two communities: one section each, named with their school; the vías under «Vías del colegio»', async () => {
    const board = boardLucia();
    const other = boardDiego().comunidades[0];
    other.cursos.push({ diseno_id: null, subject_kind: 'via', subject_label: 'Liderazgo', a_cargo_name: 'Ana Fuentes', por_estado: { prometida: 1 }, promesas: [] });
    board.comunidades.push(other);
    render(<ComunidadPage board={board} vista="cursos" />);
    const sections = screen.getAllByTestId('comunidad-seccion');
    expect(sections.map((s) => s.querySelector('h2')?.textContent)).toEqual([
      'Comunidad 5° y 6° básico · Colegio Los Aromos',
      'Comunidad 1° y 2° básico · Colegio Los Aromos',
    ]);
    expect(within(sections[1]).getByText('Vías del colegio')).toBeTruthy();
    expect(within(sections[1]).getByText('Vía Liderazgo')).toBeTruthy();
  });
});
