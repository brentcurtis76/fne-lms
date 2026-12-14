// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: the page of one course's diseño (`/diseno/<id>`), its tab «Legado» (`?vista=legado`). A
 * legado (S5a), no legado (S6a), and the same "not found" for every refusal (S25, S11a, S28). Invented people and
 * ids; the database answers and the viewer are fakes; the parts release 3 mounts (ruta, people, conversation) are
 * fakes too, so the cases stay about the page.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => b.label).join(' / ')}</nav>
      {children}
    </div>
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/visor', () => ({
  default: ({ versionId, withDownload }: { versionId: string; withDownload?: boolean }) => (
    <div data-testid="visor-falso" data-version={versionId} data-descarga={String(withDownload !== false)} />
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/ruta/RutaCurso', () => ({ default: () => <div data-testid="ruta-falsa" /> }));
vi.mock('../../../components/gestor-nuevo/diseno/personas/PersonasCurso', () => ({ default: () => <div data-testid="personas-falsas" /> }));
vi.mock('../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({ default: () => <div data-testid="conversacion-falsa" /> }));

import DisenoCursoPage, { getServerSideProps } from '../../../pages/diseno/[id]';
import type { DisenoPage } from '../../../lib/diseno/reader';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const VERSION_5A = '0b5a0000-0000-4000-8000-000000000002';
const INFORME_5A = '0c5a0000-0000-4000-8000-000000000003';

const LEGADO = {
  informe_id: INFORME_5A, informe_year: 2026, informe_subject_label: '5° A', version_id: VERSION_5A, version_no: 2,
  title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], written_on: '2026-12-02', covers_whole_course: false,
  vias: ['evaluacion', 'convivencia'], via_labels: ['Convivencia', 'Evaluación'], informe_persons: ['Tomás Vera'],
  delivered_at: '2026-12-11T13:00:00Z',
};
const PAGE = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5° A', area: null, a_cargo_name: 'Marta Ríos', legado: LEGADO,
};

const session = { rpc: vi.fn(), from: vi.fn() };
const service = { rpc: vi.fn(), from: vi.fn() };
const contextFor = (id: unknown, query: Record<string, unknown> = {}) => ({ params: { id }, query }) as any;

async function propsFor(page: unknown) {
  session.rpc.mockResolvedValue({ data: page, error: null });
  const result = (await getServerSideProps(contextFor(DISENO_5A, { vista: 'legado' }))) as {
    props: React.ComponentProps<typeof DisenoCursoPage> & { page: DisenoPage };
  };
  return result.props;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-1' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('getServerSideProps', () => {
  it('reads the page with the person’s own session and the id in lower case', async () => {
    session.rpc.mockResolvedValue({ data: PAGE, error: null });
    const result = await getServerSideProps(contextFor(DISENO_5A.toUpperCase()));
    expect(result).toHaveProperty('props.page.disenoId', DISENO_5A);
    expect(session.rpc).toHaveBeenCalledWith('diseno_page', { p_diseno_id: DISENO_5A });
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it.each(['abc', '5a', `${DISENO_5A}/x`, [DISENO_5A], undefined])('a malformed id (%j) is "not found" before anything is asked', async (id) => {
    await expect(getServerSideProps(contextFor(id))).resolves.toEqual({ notFound: true });
    expect(mocks.getServerSideUser).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['no answer (not a reader, a school that is off, a role lost, an unknown id)', () => session.rpc.mockResolvedValue({ data: null, error: null })],
    ['a failed read', () => session.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })],
    ['a read that throws', () => session.rpc.mockRejectedValue(new Error('network'))],
    ['signed out', () => mocks.getServerSideUser.mockResolvedValue(null)],
    ['held for a password change', () => mocks.getForcedPasswordChangeVerdict.mockResolvedValue('unavailable')],
  ])('%s gets the same "not found"', async (_label, setUp) => {
    session.rpc.mockResolvedValue({ data: PAGE, error: null });
    setUp();
    await expect(getServerSideProps(contextFor(DISENO_5A))).resolves.toEqual({ notFound: true });
  });
});

describe('the page', () => {
  it('with a legado: the course, school, year, the person a cargo, «Lo deja», the informe and the viewer', async () => {
    render(<DisenoCursoPage {...await propsFor(PAGE)} />);
    expect(screen.getByRole('heading', { level: 1, name: '5° A' })).toBeInTheDocument();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
    expect(screen.getByText('A cargo: Marta Ríos · Colegio Los Aromos')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A');
    const legado = screen.getByTestId('curso-legado');
    expect(within(legado).getByTestId('curso-legado-deja')).toHaveTextContent('Lo deja Tomás Vera, a cargo del 5° A en 2026');
    expect(within(legado).getByRole('heading', { name: 'Informe del 5° A · 2026' })).toBeInTheDocument();
    expect(within(legado).getByText('Vías: Convivencia, Evaluación · Escrito por Rocío Inventada · Escrito el 2 de diciembre de 2026')).toBeInTheDocument();
    expect(within(legado).getByText('Entregado el 11 de diciembre de 2026, 10:00')).toBeInTheDocument();
    const visor = within(legado).getByTestId('visor-falso');
    expect(visor).toHaveAttribute('data-version', VERSION_5A);
    expect(visor).toHaveAttribute('data-descarga', 'true');
  });

  it('a whole-course informe says «Todo el curso»; a person who keeps her course reads no «Lo deja»', async () => {
    render(<DisenoCursoPage {...await propsFor({ ...PAGE, legado: { ...LEGADO, covers_whole_course: true, via_labels: [], informe_persons: [] } })} />);
    expect(screen.getByText(/^Todo el curso · /)).toBeInTheDocument();
    expect(screen.queryByTestId('curso-legado-deja')).not.toBeInTheDocument();
  });

  it('three tabs, «Legado» current, and nothing of release 4', async () => {
    const { container } = render(<DisenoCursoPage {...await propsFor(PAGE)} />);
    const tabs = within(screen.getByRole('navigation', { name: 'Secciones del diseño' })).getAllByRole('link');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Promesas', 'Legado', 'Ruta']);
    expect(tabs.map((tab) => tab.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    for (const word of ['Avance', 'avance', 'Renegociar', 'Reclamo', 'Reparación', 'Declarar', 'Cerrar el hito', 'cumplimiento', 'Satisfacción', 'Reconocimiento']) {
      expect(container.textContent).not.toContain(word);
    }
    for (const link of Array.from(container.querySelectorAll('a'))) {
      expect(link.getAttribute('href')).toMatch(new RegExp(`^/diseno/${DISENO_5A}(\\?vista=(legado|ruta))?$`));
    }
  });

  it('without legado (S6a): «Este curso aún no tiene legado» and no viewer', async () => {
    render(<DisenoCursoPage {...await propsFor({ ...PAGE, subject_label: '1° C', a_cargo_name: 'Diego Lara', legado: null })} />);
    expect(screen.getByRole('heading', { level: 1, name: '1° C' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Este curso aún no tiene legado' })).toBeInTheDocument();
    expect(screen.queryByTestId('visor-falso')).not.toBeInTheDocument();
  });

  it('several people leave it: «Lo dejan …»', async () => {
    render(<DisenoCursoPage {...await propsFor({ ...PAGE, legado: { ...LEGADO, informe_persons: ['Ana Inventada', 'Tomás Vera'] } })} />);
    expect(screen.getByTestId('curso-legado-deja')).toHaveTextContent('Lo dejan Ana Inventada y Tomás Vera, a cargo del 5° A en 2026');
  });
});
