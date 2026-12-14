// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: the home «Diseño 2027» (`/diseno`). Who reaches it (getServerSideProps) and what it
 * shows: «Mis cursos» only, «Mi informe 2026» only, both for a person who keeps her course (S25), nothing (not
 * found). Invented people and ids; the database answers and the viewer are fakes.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

import DisenoInicioPage, { getServerSideProps } from '../../../pages/diseno/index';
import type { DisenoHomeFull } from '../../../lib/diseno/inicio/shapes';

const DISENO_6B = '0a6b0000-0000-4000-8000-000000000001';
const VERSION_6B = '0b6b0000-0000-4000-8000-000000000002';
const INFORME_6B = '0c6b0000-0000-4000-8000-000000000003';

const CURSO = {
  diseno_id: DISENO_6B, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '6° B', legado_entregado: true,
};
const INFORME = {
  informe_id: INFORME_6B, version_id: VERSION_6B, school_id: 501, school_name: 'Colegio Los Aromos', subject_label: '6° B',
  year: 2026, title: 'Informe del 6° B · 2026', authors: ['Rocío Inventada', 'Pedro Inventado'], written_on: '2026-12-02',
};

const context = {} as any;
const session = { rpc: vi.fn(), from: vi.fn() };
const service = { rpc: vi.fn(), from: vi.fn() };

/** Release 3's second read, empty: a person of release 2 with nothing new. */
const MORE_EMPTY = { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } };

function arrange(home: unknown, error: unknown = null) {
  session.rpc.mockImplementation(async (name: string) =>
    name === 'diseno_home_more' ? { data: MORE_EMPTY, error: null } : { data: home, error }
  );
}

async function propsFor(home: unknown): Promise<DisenoHomeFull> {
  arrange(home);
  const result = (await getServerSideProps(context)) as { props: { home: DisenoHomeFull } };
  return result.props.home;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-1' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('getServerSideProps', () => {
  it('reads the home with the person’s own session, never the service client', async () => {
    arrange({ mis_cursos: [CURSO], mi_informe: [] });
    const result = await getServerSideProps(context);
    expect(result).toHaveProperty('props.home.misCursos.0.disenoId', DISENO_6B);
    expect(session.rpc).toHaveBeenCalledWith('diseno_home');
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing on the home', () => arrange({ mis_cursos: [], mi_informe: [] })],
    ['a failed read', () => arrange(null, { message: 'boom' })],
    ['signed out', () => mocks.getServerSideUser.mockResolvedValue(null)],
    ['held for a password change', () => mocks.getForcedPasswordChangeVerdict.mockResolvedValue('required')],
    ['a read that throws', () => session.rpc.mockRejectedValue(new Error('network'))],
  ])('%s gets "not found"', async (_label, setUp) => {
    arrange({ mis_cursos: [CURSO], mi_informe: [INFORME] });
    setUp();
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
  });

  it('a person held for a password change is never read for', async () => {
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue('required');
    await getServerSideProps(context);
    expect(session.rpc).not.toHaveBeenCalled();
  });
});

describe('the page', () => {
  it('courses only: «Mis cursos» with the course, the school, its legado state and a link; no «Mi informe 2026»', async () => {
    const home = await propsFor({ mis_cursos: [CURSO, { ...CURSO, diseno_id: '0a1c0000-0000-4000-8000-000000000009', subject_label: '1° C', legado_entregado: false }], mi_informe: [] });
    render(<DisenoInicioPage home={home} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Diseño 2027' })).toBeInTheDocument();
    const cursos = screen.getByTestId('mis-cursos');
    expect(within(cursos).getByText('2 cursos a tu cargo')).toBeInTheDocument();
    const [first, second] = screen.getAllByTestId('mis-cursos-item');
    expect(within(first).getByText('6° B · 2027')).toBeInTheDocument();
    expect(within(first).getByText('Colegio Los Aromos')).toBeInTheDocument();
    expect(within(first).getByText('Legado recibido')).toBeInTheDocument();
    expect(within(first).getByTestId('mis-cursos-abrir')).toHaveAttribute('href', `/diseno/${DISENO_6B}`);
    expect(within(second).getByText('Aún sin legado')).toBeInTheDocument();
    expect(screen.queryByText('Mi informe 2026')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Gestor de Cambio / Diseño 2027');
  });

  it('informe only (Tomás): «Mi informe 2026» with course, title, authors and date; no «Mis cursos»', async () => {
    const home = await propsFor({ mis_cursos: [], mi_informe: [INFORME] });
    render(<DisenoInicioPage home={home} />);
    expect(screen.queryByText('Mis cursos')).not.toBeInTheDocument();
    const item = screen.getByTestId('mi-informe-item');
    expect(within(item).getByText('6° B · 2026 · Colegio Los Aromos')).toBeInTheDocument();
    expect(within(item).getByRole('heading', { name: 'Informe del 6° B · 2026' })).toBeInTheDocument();
    expect(within(item).getByText('Escrito por Rocío Inventada y Pedro Inventado · Escrito el 2 de diciembre de 2026')).toBeInTheDocument();
    expect(within(item).getByTestId('mi-informe-descargar')).toHaveAttribute('href', `/api/diseno/informes/${VERSION_6B}/archivo?descargar=1`);
  });

  it('«Leer» opens the PDF in the page and «Cerrar» closes it', async () => {
    const home = await propsFor({ mis_cursos: [], mi_informe: [INFORME] });
    render(<DisenoInicioPage home={home} />);
    expect(screen.queryByTestId('visor-falso')).not.toBeInTheDocument();
    const leer = screen.getByTestId('mi-informe-leer');
    expect(leer).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(leer);
    const visor = screen.getByTestId('visor-falso');
    expect(visor).toHaveAttribute('data-version', VERSION_6B);
    expect(visor).toHaveAttribute('data-descarga', 'false');
    expect(leer).toHaveAttribute('aria-expanded', 'true');
    expect(leer).toHaveTextContent('Cerrar');
    fireEvent.click(leer);
    expect(screen.queryByTestId('visor-falso')).not.toBeInTheDocument();
  });

  it('both, for a person who keeps her course (Elena): her 6° B in «Mis cursos» and the same informe in «Mi informe 2026»', async () => {
    const home = await propsFor({ mis_cursos: [CURSO], mi_informe: [INFORME] });
    render(<DisenoInicioPage home={home} />);
    expect(screen.getByText('1 curso a tu cargo')).toBeInTheDocument();
    expect(screen.getByTestId('mis-cursos-item')).toHaveTextContent('6° B · 2027');
    expect(screen.getByTestId('mi-informe-item')).toHaveTextContent('Informe del 6° B · 2026');
  });

  it('offers nothing that is not built yet', async () => {
    const home = await propsFor({ mis_cursos: [CURSO], mi_informe: [INFORME] });
    const { container } = render(<DisenoInicioPage home={home} />);
    for (const word of ['Esperan tu respuesta', 'Donde colaboro', 'Hacer una promesa', 'Promesas', 'Ruta', 'Personas', 'Conversación', 'del colegio']) {
      expect(container.textContent).not.toContain(word);
    }
    const links = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(links).toEqual([`/diseno/${DISENO_6B}`, `/api/diseno/informes/${VERSION_6B}/archivo?descargar=1`]);
  });
});
