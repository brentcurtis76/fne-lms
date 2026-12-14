// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the page of one promesa (`/diseno/promesas/<id>`). The view is read on the server with the
 * person's own session through `diseno_promesa_view` (the reader the view route uses); every refusal is the same
 * "not found" as a wrong address: a malformed id, nobody signed in, a forced password change, the database's NULL
 * (S11b: Diego, Hugo, Mario; S29: Ana, Sofía, Nora on a draft; a school that is off), a failed read, an answer not
 * of the form. Invented people and ids; the database answers and the viewer are fakes.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  createApiSupabaseClient: vi.fn(),
  requireVerifiedCaller: vi.fn(),
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string; href?: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => `${b.label}${b.href ? `(${b.href})` : ''}`).join(' / ')}</nav>
      {children}
    </div>
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({
  default: () => <div data-testid="conversacion-falsa" />,
}));

import PromesaPage, { getServerSideProps } from '../../../pages/diseno/promesas/[id]';
import type { PromesaView } from '../../../lib/diseno/promesas/client';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';

const RAW = {
  promesa_id: PROMESA,
  diseno_id: DISENO,
  school_id: 501,
  year: 2027,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  state: 'prometida',
  proposal_round: 1,
  revision: 6,
  terms_id: null,
  practica_key: 'practica-inventada-1',
  area: 'evaluacion',
  via_name: 'Evaluación',
  proceso_name: null,
  practica_name: 'Construcción de rúbricas',
  nivel_partida: 1,
  nivel_prometido: 3,
  fecha: '2027-11-30',
  evidencia: 'Las rúbricas',
  dicha_ante_claustro: null,
  proposed_at: '2026-12-14T15:00:00Z',
  made_at: '2026-12-16T15:00:00Z',
  closed_at: null,
  realizador_name: 'Marta Ríos',
  contraparte_name: 'Lucía Mena',
  contraparte_accepted: true,
  necesita_contraparte: true,
  espera_realizador: false,
  proponer_bloqueado: null,
  plazo_vencido: false,
  condiciones: [],
  hitos: [],
  en_apoyo_de: null,
  sostienen: [],
  historia: [],
  puede: [],
  caller: { is_realizador: false, is_contraparte: false, is_provider: false },
};

const session = { rpc: vi.fn(), from: vi.fn() };
const service = { rpc: vi.fn(), from: vi.fn() };
const contextFor = (id: unknown) => ({ params: { id } }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-1' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
  session.rpc.mockResolvedValue({ data: RAW, error: null });
});

afterEach(() => cleanup());

describe('getServerSideProps', () => {
  it('reads the view with the person’s own session and the id in lower case', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA.toUpperCase()))) as { props: { view: PromesaView } };
    expect(session.rpc).toHaveBeenCalledWith('diseno_promesa_view', { p_promesa_id: PROMESA });
    expect(service.rpc).not.toHaveBeenCalled();
    expect(result.props.view.promesa_id).toBe(PROMESA);
    expect(result.props.view.state).toBe('prometida');
    expect(JSON.parse(JSON.stringify(result.props.view))).toEqual(result.props.view);
  });

  it('a 404 from the view is the page’s not found, exactly as a wrong address', async () => {
    session.rpc.mockResolvedValue({ data: null, error: null });
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
    expect(await getServerSideProps(contextFor('no-es-un-id'))).toEqual({ notFound: true });
    expect(await getServerSideProps(contextFor(undefined))).toEqual({ notFound: true });
  });

  it('nobody signed in, a forced password change, a failed read and a strange answer are not found too', async () => {
    mocks.getServerSideUser.mockResolvedValueOnce(null);
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
    mocks.getForcedPasswordChangeVerdict.mockResolvedValueOnce('must_change');
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
    session.rpc.mockResolvedValueOnce({ data: null, error: { message: 'fallo inventado' } });
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
    session.rpc.mockResolvedValueOnce({ data: { promesa_id: PROMESA }, error: null });
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
    session.rpc.mockRejectedValueOnce(new Error('red'));
    expect(await getServerSideProps(contextFor(PROMESA))).toEqual({ notFound: true });
  });
});

describe('the page', () => {
  it('draws the promesa with its breadcrumbs, and nothing to act on for the audience (S10)', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: true }} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(
      `Diseño 2027(/diseno) / 5° A(/diseno/${DISENO}) / Construcción de rúbricas`
    );
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Prometida');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('moving in the browser from one promesa to another draws the second, and its acts go to the second', async () => {
    const OTRA = '0d5a0000-0000-4000-8000-000000000002';
    const puede = [{ act: 'revocar' }];
    const caller = { is_realizador: true, is_contraparte: false, is_provider: false };
    // By the function asked: the page's server also reads the course and the menu (R4-U7), answered here as nothing.
    session.rpc.mockImplementation(async (name: string, args: { p_promesa_id?: string }) => {
      if (name !== 'diseno_promesa_view') return { data: null, error: null };
      if (args.p_promesa_id === OTRA) {
        return { data: { ...RAW, promesa_id: OTRA, practica_name: 'Retroalimentación oral', revision: 2, puede, caller }, error: null };
      }
      return { data: { ...RAW, puede, caller }, error: null };
    });
    const first = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const second = (await getServerSideProps(contextFor(OTRA))) as { props: { view: PromesaView } };
    const fetchMock = vi.fn(async () => ({ status: 500, json: async () => ({ error: 'fallo inventado' }) }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { rerender } = render(<PromesaPage view={first.props.view} propios={{ inicio: true, curso: true }} />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Construcción de rúbricas');
      // Next keeps the page mounted on a move in the browser: only its props change.
      expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(
        `Diseño 2027(/diseno) / 5° A(/diseno/${DISENO}) / Construcción de rúbricas`
      );
      // The second page's server says neither address is the person's: its breadcrumbs follow it, not the first's.
      rerender(<PromesaPage view={second.props.view} propios={{ inicio: false, curso: false }} />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Retroalimentación oral');
      expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Retroalimentación oral');
      expect(screen.queryByText('Construcción de rúbricas')).toBeNull();
      fireEvent.click(screen.getByTestId('acto-revocar'));
      fireEvent.change(screen.getByTestId('revocar-motivo'), { target: { value: 'Cambió el plan' } });
      await act(async () => {
        fireEvent.click(screen.getByTestId('revocar-confirmar'));
      });
      const posts = fetchMock.mock.calls.filter((c) => (c as unknown[])[1] && ((c as unknown[])[1] as RequestInit).method === 'POST');
      expect(posts).toHaveLength(1);
      expect((posts[0] as unknown[])[0]).toBe(`/api/diseno/promesas/${OTRA}/acto`);
      expect(JSON.parse(((posts[0] as unknown[])[1] as RequestInit).body as string)).toMatchObject({ act: 'revocar', expectedRevision: 2 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
