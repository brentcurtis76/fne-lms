// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: «Diseño 2027 del colegio» (`/diseno/colegio`, PRD 9 screen 13 as amended; S29, S19b, S20,
 * S11b). How the page finds its school (`?colegio=`, else the caller's one school through the rules that exist),
 * who reaches it (the boards' reader and the existing rules faked per invented person), the counters by state that
 * filter the table (drafts as a number, never a text), the table, the tabs as addresses, and the first tab's
 * requests (none from the browser).
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  D_1C,
  D_5A,
  D_6B,
  D_LID,
  SCHOOL_A,
  colegioBoard,
  contrapartes,
  fakeFetch,
  informe,
} from '../../components/gestor-nuevo/diseno/tableros/fakeTableros';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  readColegioBoard: vi.fn(),
  resolveYear: vi.fn(),
  checkLegadosAccess: vi.fn(),
  readSchoolName: vi.fn(),
  hasDirectivoPermission: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../lib/diseno/tableros/readers', () => ({
  readColegioBoard: mocks.readColegioBoard,
  resolveYear: mocks.resolveYear,
}));
vi.mock('../../../lib/diseno/legados', () => ({
  checkLegadosAccess: mocks.checkLegadosAccess,
  readSchoolName: mocks.readSchoolName,
}));
vi.mock('../../../lib/permissions/directivo', () => ({ hasDirectivoPermission: mocks.hasDirectivoPermission }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => b.label).join(' / ')}</nav>
      {children}
    </div>
  ),
}));

import ColegioPage, { getServerSideProps } from '../../../pages/diseno/colegio';

const SCHOOL_B = 202;
const SESSION = { session: 'own' };
const SERVICE = { service: true };
const DENIED = { hasPermission: false, schoolId: null, isAdmin: false, via: null };

type Person = 'ana' | 'sofia' | 'nora' | 'carla' | 'lucia' | 'diego' | 'hugo' | 'mario' | 'sofia2';

/**
 * The invented people under today's rules: «Legados»' rule (admin, assigned consultor of switched-on schools) and
 * the directivo rule; and what `diseno_board_counts` answers (overseers of a switched-on school only).
 */
function as(person: Person | null, opts: { schoolAOn?: boolean; verdict?: string } = {}) {
  const on = opts.schoolAOn ?? true;
  mocks.getServerSideUser.mockResolvedValue(person ? { id: `id-${person}` } : null);
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue(opts.verdict ?? 'allowed');
  mocks.resolveYear.mockResolvedValue(2027);
  mocks.readSchoolName.mockResolvedValue('Colegio Los Aromos');
  mocks.checkLegadosAccess.mockResolvedValue(
    person === 'nora'
      ? { kind: 'admin' }
      : person === 'sofia' && on
        ? { kind: 'consultor', schoolIds: [SCHOOL_A] }
        : person === 'sofia2'
          ? { kind: 'consultor', schoolIds: [SCHOOL_A, 303] }
          : { kind: 'none' }
  );
  mocks.hasDirectivoPermission.mockResolvedValue(
    person === 'ana'
      ? { hasPermission: true, schoolId: SCHOOL_A, isAdmin: false, via: 'equipo_directivo' }
      : person === 'mario'
        ? { hasPermission: true, schoolId: SCHOOL_B, isAdmin: false, via: 'consultor' }
        : DENIED
  );
  const overseerOfA = person === 'ana' || person === 'sofia' || person === 'sofia2' || person === 'nora';
  mocks.readColegioBoard.mockImplementation(async (_session: unknown, schoolId: number) =>
    schoolId === SCHOOL_A && on && overseerOfA ? { kind: 'ok', answer: colegioBoard() } : { kind: 'not_found' }
  );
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
  mocks.createServiceRoleClient.mockReturnValue(SERVICE);
  mocks.createPagesServerClient.mockReturnValue(SESSION);
  fetchFake = fakeFetch((url) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === `/api/diseno/contrapartes/${SCHOOL_A}`) return { status: 200, body: contrapartes() };
    if (u.pathname.endsWith('/candidatos')) return { status: 404, body: { error: 'No encontrado' } };
    if (u.pathname === '/api/diseno/informe-combinado/comunidades') return { status: 200, body: { school_id: SCHOOL_A, comunidades: [] } };
    if (u.pathname === '/api/diseno/informe-combinado/colegio') return { status: 200, body: informe(SCHOOL_A, null, Number(u.searchParams.get('year'))) };
    return { status: 404, body: { error: 'No encontrado' } };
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
  render(<ColegioPage {...props} />);
  await flush();
  await flush();
  return props;
}

describe('how the page finds its school', () => {
  it('Ana (equipo directivo, one school): her school, read with her own session for the design year', async () => {
    const result = await propsFor('ana');
    expect(result).toEqual({
      props: { kind: 'tablero', schoolId: SCHOOL_A, schoolName: 'Colegio Los Aromos', board: colegioBoard(), vista: 'cursos' },
    });
    expect(mocks.readColegioBoard).toHaveBeenCalledWith(SESSION, SCHOOL_A, 2027);
    expect(mocks.hasDirectivoPermission).toHaveBeenCalledWith(SERVICE, 'id-ana');
    expect(mocks.readSchoolName).toHaveBeenCalledWith(SERVICE, SCHOOL_A);
  });

  it('Sofía (consultor of one switched-on school): that school', async () => {
    const result = await propsFor('sofia');
    expect('props' in result && (await result.props)).toMatchObject({ kind: 'tablero', schoolId: SCHOOL_A });
    expect(mocks.hasDirectivoPermission).not.toHaveBeenCalled();
  });

  it('Nora (admin) without a school named: the calm sentence; with ?colegio=: the board', async () => {
    expect(await propsFor('nora')).toEqual({ props: { kind: 'elegir', year: 2027 } });
    expect(mocks.readColegioBoard).not.toHaveBeenCalled();
    mocks.checkLegadosAccess.mockClear();
    const named = await propsFor('nora', { colegio: String(SCHOOL_A) });
    expect('props' in named && (await named.props)).toMatchObject({ kind: 'tablero', schoolId: SCHOOL_A });
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
  });

  it('a consultor of several switched-on schools: the calm sentence', async () => {
    expect(await propsFor('sofia2')).toEqual({ props: { kind: 'elegir', year: 2027 } });
  });

  it('the calm sentence leads to «Legados»', async () => {
    render(<ColegioPage kind="elegir" year={2027} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Diseño 2027 del colegio');
    const aviso = screen.getByTestId('colegio-elegir-aviso');
    expect(aviso.textContent).toBe('Tienes acceso a varios colegios. Abre el diseño de un colegio desde su fila en «Legados».');
    expect(within(aviso).getByRole('link').getAttribute('href')).toBe('/diseno/legados');
  });

  it('a malformed school id or vista is not found before anyone is read', async () => {
    for (const query of [{ colegio: 'abc' }, { colegio: '0' }, { colegio: ['1', '2'] }, { vista: 'otra' }, { colegio: '1', vista: 'promesas' }]) {
      expect(await propsFor('nora', query)).toEqual({ notFound: true });
    }
    expect(mocks.getServerSideUser).not.toHaveBeenCalled();
  });
});

describe('who reaches it', () => {
  it('signed out, or held for a password change: not found, nothing read', async () => {
    expect(await propsFor(null)).toEqual({ notFound: true });
    expect(await propsFor('ana', {}, { verdict: 'blocked' })).toEqual({ notFound: true });
    expect(mocks.readColegioBoard).not.toHaveBeenCalled();
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
  });

  it.each(['carla', 'lucia', 'diego', 'hugo', 'mario'] as const)('%s: not found, with and without ?colegio= of school A', async (person) => {
    expect(await propsFor(person)).toEqual({ notFound: true });
    expect(await propsFor(person, { colegio: String(SCHOOL_A) })).toEqual({ notFound: true });
  });

  it('S20: school A switched off: Ana, Sofía and Nora get not found', async () => {
    expect(await propsFor('ana', {}, { schoolAOn: false })).toEqual({ notFound: true });
    expect(await propsFor('sofia', {}, { schoolAOn: false })).toEqual({ notFound: true });
    expect(await propsFor('nora', { colegio: String(SCHOOL_A) }, { schoolAOn: false })).toEqual({ notFound: true });
  });

  it('a design year, a board or a school name that cannot be read: not found', async () => {
    as('ana');
    mocks.resolveYear.mockResolvedValue(null);
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
    as('ana');
    mocks.readColegioBoard.mockResolvedValue({ kind: 'error' });
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
    as('ana');
    mocks.readSchoolName.mockResolvedValue(null);
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
    as('ana');
    mocks.checkLegadosAccess.mockRejectedValue(new Error('boom'));
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
  });
});

describe('the first tab: counters by state and the table', () => {
  it('S29: the counters say each state in words with its number, drafts as a number; no request from the browser', async () => {
    await renderFor('ana');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Diseño 2027 del colegio');
    const counters = screen.getAllByTestId('colegio-contador');
    expect(counters.map((c) => c.textContent)).toEqual(['3Prometidas', '4Borradores', '1Sin promesas']);
    expect(counters.every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true);
    const rows = screen.getAllByTestId('colegio-fila');
    expect(rows.map((r) => r.getAttribute('data-diseno'))).toEqual([D_1C, D_5A, D_6B, D_LID]);
    const a5 = rows[1];
    expect(a5.textContent).toContain('5° A');
    expect(a5.textContent).toContain('Marta Ríos');
    expect(a5.textContent).toContain('Entregado');
    expect(within(a5).getByTestId('colegio-fila-promesas').textContent).toBe('2 prometidas · 3 borradores');
    expect(within(a5).getByRole('link').getAttribute('href')).toBe(`/diseno/${D_5A}`);
    expect(within(rows[0]).getByTestId('colegio-fila-promesas').textContent).toBe('Aún no hay promesas');
    expect(rows[0].textContent).toContain('Sin legado');
    expect(rows[2].textContent).toContain('Legado cargado');
    expect(rows[3].textContent).toContain('Vía Liderazgo');
    expect(fetchFake.calls).toHaveLength(0);
  });

  it('pressing a counter filters the table and says so in words; pressing it again clears', async () => {
    await renderFor('ana');
    const prometidas = () => screen.getAllByTestId('colegio-contador').find((c) => c.getAttribute('data-filtro') === 'prometida') as HTMLElement;
    fireEvent.click(prometidas());
    expect(prometidas().getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByTestId('colegio-fila').map((r) => r.getAttribute('data-diseno'))).toEqual([D_5A, D_LID]);
    expect(screen.getByTestId('colegio-filtro').textContent).toContain('Filtrado por «Prometidas»: 2 de 4.');
    fireEvent.click(prometidas());
    expect(prometidas().getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByTestId('colegio-fila')).toHaveLength(4);
    expect(screen.queryByTestId('colegio-filtro')).toBeNull();
  });

  it('«Borradores» and «Sin promesas» filter too; «Quitar filtro» clears', async () => {
    await renderFor('ana');
    const counter = (f: string) => screen.getAllByTestId('colegio-contador').find((c) => c.getAttribute('data-filtro') === f) as HTMLElement;
    fireEvent.click(counter('borrador'));
    expect(screen.getAllByTestId('colegio-fila').map((r) => r.getAttribute('data-diseno'))).toEqual([D_5A, D_6B]);
    fireEvent.click(counter('sin_promesas'));
    expect(counter('borrador').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByTestId('colegio-fila').map((r) => r.getAttribute('data-diseno'))).toEqual([D_1C]);
    fireEvent.click(screen.getByTestId('colegio-quitar-filtro'));
    expect(screen.getAllByTestId('colegio-fila')).toHaveLength(4);
  });

  it('an empty board says so; no counters', async () => {
    render(<ColegioPage kind="tablero" schoolId={SCHOOL_A} schoolName="Colegio Los Aromos" vista="cursos" board={{ school_id: SCHOOL_A, year: 2027, disenos: [] }} />);
    expect(screen.getByTestId('colegio-vacio')).toBeTruthy();
    expect(screen.queryByTestId('colegio-contadores')).toBeNull();
  });

  it('no yellow button on the screen and nothing of release 4', async () => {
    await renderFor('ana');
    // The kit's yellow main action is the only element drawn with the accent background.
    expect(document.querySelectorAll('.bg-brand_accent')).toHaveLength(0);
    const html = document.body.innerHTML;
    for (const word of ['Renegociar', 'Declarar', 'Reclamo', 'Hacer una promesa']) expect(html).not.toContain(word);
  });
});

describe('the tabs are addresses', () => {
  it('each tab keeps the school and names its view', async () => {
    await renderFor('ana');
    expect(screen.getByTestId('tab-cursos').getAttribute('href')).toBe(`/diseno/colegio?colegio=${SCHOOL_A}`);
    expect(screen.getByTestId('tab-cursos').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('tab-contrapartes').getAttribute('href')).toBe(`/diseno/colegio?colegio=${SCHOOL_A}&vista=contrapartes`);
    expect(screen.getByTestId('tab-informe').getAttribute('href')).toBe(`/diseno/colegio?colegio=${SCHOOL_A}&vista=informe`);
    expect(screen.getByTestId('tab-informe').textContent).toBe('Informe del colegio');
  });

  it('S19b, Sofía on «Contrapartes»: the list for the board’s year, and no button', async () => {
    await renderFor('sofia', { vista: 'contrapartes' });
    expect(fetchFake.calls[0].url).toBe(`/api/diseno/contrapartes/${SCHOOL_A}?year=2027`);
    expect(screen.getAllByTestId('contraparte-fila')).toHaveLength(3);
    expect(screen.queryByTestId('contraparte-asignar')).toBeNull();
    expect(screen.queryByTestId('contraparte-cambiar')).toBeNull();
    expect(screen.getByTestId('marco').querySelector('nav')?.textContent).toBe('Gestor de Cambio / Diseño 2027 del colegio / Contrapartes');
  });

  it('«Informe del colegio»: the registros of the year before, the filter list asked once', async () => {
    await renderFor('ana', { vista: 'informe' });
    expect(fetchFake.calls.map((c) => c.url).sort()).toEqual(
      [
        `/api/diseno/informe-combinado/colegio?schoolId=${SCHOOL_A}&year=2026`,
        `/api/diseno/informe-combinado/comunidades?schoolId=${SCHOOL_A}`,
      ].sort()
    );
    expect(screen.getByTestId('informe-titulo').textContent).toBe('Registros 2026');
  });
});
