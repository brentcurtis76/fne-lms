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
  readLegadosList: vi.fn(),
  readSchoolName: vi.fn(),
  getUserRoles: vi.fn(),
  isDisenoOnForCaller: vi.fn(),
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
  readLegadosList: mocks.readLegadosList,
  readSchoolName: mocks.readSchoolName,
}));
vi.mock('../../../utils/roleUtils', () => ({ getUserRoles: mocks.getUserRoles }));
vi.mock('../../../lib/diseno/switch', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  isDisenoOnForCaller: mocks.isDisenoOnForCaller,
}));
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

import ColegioPage, { getServerSideProps } from '../../../pages/diseno/colegio';

const SCHOOL_B = 202;
const SCHOOL_C = 303;
const SESSION = { session: 'own' };
const SERVICE = { service: true };
const NAMES: Record<number, string> = {
  [SCHOOL_A]: 'Colegio Los Aromos',
  [SCHOOL_B]: 'Escuela El Maitén',
  [SCHOOL_C]: 'Escuela Los Robles',
};

type Person = 'ana' | 'ana2' | 'sofia' | 'sofia2' | 'nora' | 'carla' | 'lucia' | 'diego' | 'hugo' | 'mario';

/** Active roles as `getUserRoles` gives them (school B is off; school C, invented, is on). */
const ROLES: Record<Person, Array<{ role_type: string; school_id: number; from_cache?: boolean }>> = {
  ana: [{ role_type: 'equipo_directivo', school_id: SCHOOL_A }],
  ana2: [
    { role_type: 'equipo_directivo', school_id: SCHOOL_C },
    { role_type: 'equipo_directivo', school_id: SCHOOL_B },
    { role_type: 'equipo_directivo', school_id: SCHOOL_A },
  ],
  sofia: [{ role_type: 'consultor', school_id: SCHOOL_A }],
  sofia2: [{ role_type: 'consultor', school_id: SCHOOL_A }],
  nora: [{ role_type: 'admin', school_id: SCHOOL_A }],
  carla: [{ role_type: 'docente', school_id: SCHOOL_A }],
  lucia: [{ role_type: 'lider_comunidad', school_id: SCHOOL_A }],
  diego: [{ role_type: 'docente', school_id: SCHOOL_A }],
  hugo: [{ role_type: 'docente', school_id: SCHOOL_B }],
  mario: [{ role_type: 'consultor', school_id: SCHOOL_B }],
};

/**
 * The invented people under today's rules: «Legados»' rule and list (admin; assigned consultor of switched-on
 * schools), their own roles, the switch; and what `diseno_board_counts` answers (overseers of a switched-on school).
 */
function as(person: Person | null, opts: { schoolAOn?: boolean; verdict?: string } = {}) {
  const aOn = opts.schoolAOn ?? true;
  const isOn = (id: number) => (id === SCHOOL_A ? aOn : id === SCHOOL_C);
  mocks.getServerSideUser.mockResolvedValue(person ? { id: `id-${person}` } : null);
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue(opts.verdict ?? 'allowed');
  mocks.resolveYear.mockResolvedValue(2027);
  mocks.readSchoolName.mockImplementation(async (_service: unknown, id: number) => NAMES[id] ?? null);
  mocks.isDisenoOnForCaller.mockImplementation(async (_session: unknown, id: number) => isOn(id));
  mocks.getUserRoles.mockResolvedValue(person ? ROLES[person] : []);
  const consultorSchools = person === 'sofia' ? [SCHOOL_A] : person === 'sofia2' ? [SCHOOL_A, SCHOOL_C] : [];
  const onConsultor = consultorSchools.filter(isOn);
  mocks.checkLegadosAccess.mockResolvedValue(
    person === 'nora'
      ? { kind: 'admin' }
      : onConsultor.length > 0
        ? { kind: 'consultor', schoolIds: onConsultor }
        : { kind: 'none' }
  );
  mocks.readLegadosList.mockImplementation(async ({ access }: { access: { kind: string; schoolIds?: number[] } }) => ({
    kind: 'ok',
    list:
      access.kind === 'admin'
        ? {
            canSwitch: true,
            schools: [SCHOOL_A, SCHOOL_B, SCHOOL_C].map((id) => ({ id, name: NAMES[id], enabled: isOn(id), since: null })),
          }
        : {
            canSwitch: false,
            schools: (access.schoolIds ?? []).map((id) => ({ id, name: NAMES[id], enabled: true, since: null })),
          },
  }));
  const overseer = (id: number) =>
    person === 'nora' ||
    (person === 'ana' && id === SCHOOL_A) ||
    person === 'ana2' ||
    consultorSchools.includes(id);
  mocks.readColegioBoard.mockImplementation(async (_session: unknown, schoolId: number) =>
    isOn(schoolId) && overseer(schoolId) && schoolId === SCHOOL_A ? { kind: 'ok', answer: colegioBoard() } : { kind: 'not_found' }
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
  it('Ana (equipo directivo, one school): straight to her board, read with her own session for the design year', async () => {
    const result = await propsFor('ana');
    expect(result).toEqual({
      props: { kind: 'tablero', schoolId: SCHOOL_A, schoolName: 'Colegio Los Aromos', board: colegioBoard(), vista: 'cursos' },
    });
    expect(mocks.readColegioBoard).toHaveBeenCalledWith(SESSION, SCHOOL_A, 2027);
    expect(mocks.getUserRoles).toHaveBeenCalledWith(SESSION, 'id-ana');
    expect(mocks.readSchoolName).toHaveBeenCalledWith(SERVICE, SCHOOL_A);
  });

  it('Sofía (consultor of one switched-on school): straight to its board', async () => {
    const result = await propsFor('sofia');
    expect('props' in result && (await result.props)).toMatchObject({ kind: 'tablero', schoolId: SCHOOL_A });
  });

  it('Nora (admin) without a school named: the list «Elige un colegio» of the schools that are on, never B', async () => {
    expect(await propsFor('nora')).toEqual({
      props: {
        kind: 'elegir',
        year: 2027,
        schools: [
          { id: SCHOOL_A, name: 'Colegio Los Aromos' },
          { id: SCHOOL_C, name: 'Escuela Los Robles' },
        ],
      },
    });
    expect(mocks.readColegioBoard).not.toHaveBeenCalled();
    expect(mocks.getUserRoles).not.toHaveBeenCalled();
  });

  it('Nora with ?colegio=: the board; no school list is read', async () => {
    const named = await propsFor('nora', { colegio: String(SCHOOL_A) });
    expect('props' in named && (await named.props)).toMatchObject({ kind: 'tablero', schoolId: SCHOOL_A });
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
    expect(mocks.readLegadosList).not.toHaveBeenCalled();
  });

  it('Sofía with two switched-on schools: the list of both', async () => {
    expect(await propsFor('sofia2')).toEqual({
      props: {
        kind: 'elegir',
        year: 2027,
        schools: [
          { id: SCHOOL_A, name: 'Colegio Los Aromos' },
          { id: SCHOOL_C, name: 'Escuela Los Robles' },
        ],
      },
    });
  });

  it('Sofía with two schools of which one is off: straight to the one that is on', async () => {
    const result = await propsFor('sofia2', {}, { schoolAOn: false });
    // School A off: only C is left; its board is the database's to answer (here: not found).
    expect(mocks.readColegioBoard).toHaveBeenCalledWith(SESSION, SCHOOL_C, 2027);
    expect(result).toEqual({ notFound: true });
  });

  it('an equipo directivo of several schools: the list of every one that is on (all roles, never the first only)', async () => {
    expect(await propsFor('ana2')).toEqual({
      props: {
        kind: 'elegir',
        year: 2027,
        schools: [
          { id: SCHOOL_A, name: 'Colegio Los Aromos' },
          { id: SCHOOL_C, name: 'Escuela Los Robles' },
        ],
      },
    });
    expect(mocks.isDisenoOnForCaller).toHaveBeenCalledWith(SESSION, SCHOOL_B);
  });

  it('a role served from the roles cache is not trusted', async () => {
    as('ana');
    mocks.getUserRoles.mockResolvedValue([{ role_type: 'equipo_directivo', school_id: SCHOOL_A, from_cache: true }]);
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
  });

  it('the list: each school a link to its board; the menu id', async () => {
    const props = await propsFor('ana2');
    if (!('props' in props)) throw new Error('expected props');
    render(<ColegioPage {...await props.props} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Diseño 2027 del colegio');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Elige un colegio');
    const links = screen.getAllByTestId('colegio-elegir-enlace');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Colegio Los Aromos', `/diseno/colegio?colegio=${SCHOOL_A}`],
      ['Escuela Los Robles', `/diseno/colegio?colegio=${SCHOOL_C}`],
    ]);
    expect(document.body.textContent).not.toContain('Escuela El Maitén');
    expect(screen.getByTestId('marco').getAttribute('data-current-page')).toBe('diseno-colegio');
  });

  it('a failed list or school name: not found', async () => {
    as('nora');
    mocks.readLegadosList.mockResolvedValue({ kind: 'error' });
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
    as('ana2');
    mocks.readSchoolName.mockResolvedValue(null);
    expect(await getServerSideProps(context())).toEqual({ notFound: true });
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
    expect(screen.getByTestId('marco').getAttribute('data-current-page')).toBe('diseno-colegio');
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
