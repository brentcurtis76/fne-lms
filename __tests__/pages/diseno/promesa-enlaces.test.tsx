// @vitest-environment jsdom
/**
 * Diseño 2027, release 4 (R4-U7 point 4): the promesa page links to `/diseno` and to the course only when that address
 * is the person's. A person whose only part was to answer has neither: the breadcrumbs are plain text there, and once
 * an act went through and the menu says the home is no longer theirs, the link of «Ya no puedes ver esta promesa.»
 * goes to the platform's start page («Mi Panel», `/dashboard`) instead of the not-found home. Invented people and ids;
 * the database answers, the viewer and `fetch` are fakes.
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
import { signalDisenoMenuChanged } from '../../../lib/diseno/menuClient';
import { promesaCrumbsPropias } from '../../../components/gestor-nuevo/diseno/promesa/textos';
import type { PromesaView } from '../../../lib/diseno/promesas/client';
import type { EnlacesPropios } from '../../../components/gestor-nuevo/diseno/promesa/textos';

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
  caller: { is_realizador: false, is_contraparte: false, is_provider: true },
};

const session = { rpc: vi.fn(), from: vi.fn() };
const contextFor = (id: unknown) => ({ params: { id } }) as any;
let menu: unknown = null;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-1' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue({ rpc: vi.fn(), from: vi.fn() });
  menu = null;
  session.rpc.mockImplementation(async (name: string) => {
    if (name === 'diseno_promesa_view') return { data: RAW, error: null };
    if (name === 'diseno_menu') return { data: menu, error: null };
    // diseno_page: the database answers nothing to a person who does not read this course.
    return { data: null, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A promise the test settles when it wants (a request still on its way). */
function aplazado<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const MENU_SI = { status: 200, json: async () => ({ show: true, comunidad: false, colegio: false }) } as unknown as Response;
const MENU_NO = { status: 404, body: null, json: async () => ({ error: 'No encontrado' }) } as unknown as Response;
const nunca = () => new Promise<never>(() => {});

describe('a read of the links that never answers does not hold the page (send-back 1, point 1)', () => {
  it('the course read stalls: after the short deadline the page answers, the course is plain text, the home as read', async () => {
    vi.useFakeTimers();
    menu = { diseno: true, comunidad: false, colegio: false };
    session.rpc.mockImplementation((name: string) => {
      if (name === 'diseno_promesa_view') return Promise.resolve({ data: RAW, error: null });
      if (name === 'diseno_menu') return Promise.resolve({ data: menu, error: null });
      return nunca();
    });
    let settled: unknown;
    void getServerSideProps(contextFor(PROMESA)).then((r) => {
      settled = r;
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(600);
    expect(settled).toMatchObject({ props: { view: { promesa_id: PROMESA }, propios: { inicio: true, curso: false } } });
  });

  it('the menu read stalls: after the short deadline the page answers and the home is plain text', async () => {
    vi.useFakeTimers();
    session.rpc.mockImplementation((name: string) => {
      if (name === 'diseno_promesa_view') return Promise.resolve({ data: RAW, error: null });
      if (name === 'diseno_menu') return nunca();
      return Promise.resolve({ data: null, error: null });
    });
    let settled: unknown;
    void getServerSideProps(contextFor(PROMESA)).then((r) => {
      settled = r;
    });
    await vi.advanceTimersByTimeAsync(1600);
    expect(settled).toMatchObject({ props: { view: { promesa_id: PROMESA }, propios: { inicio: false, curso: false } } });
  });

  it('both stall: the page still answers, with no link to either', async () => {
    vi.useFakeTimers();
    session.rpc.mockImplementation((name: string) =>
      name === 'diseno_promesa_view' ? Promise.resolve({ data: RAW, error: null }) : nunca()
    );
    let settled: unknown;
    void getServerSideProps(contextFor(PROMESA)).then((r) => {
      settled = r;
    });
    await vi.advanceTimersByTimeAsync(1600);
    expect(settled).toMatchObject({ props: { view: { promesa_id: PROMESA }, propios: { inicio: false, curso: false } } });
  });
});

describe('the home link after an act never leads to an old answer (send-back 1, point 2)', () => {
  it('the promesa answers 404 before the menu does: no link to the home meanwhile, nor after the menu says no', async () => {
    const puede = [{ act: 'revocar' }];
    const caller = { is_realizador: true, is_contraparte: false, is_provider: false };
    session.rpc.mockImplementation(async (name: string) =>
      name === 'diseno_promesa_view' ? { data: { ...RAW, puede, caller }, error: null } : { data: null, error: null }
    );
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const menuLento = aplazado<Response>();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return {
          status: 200,
          json: async () => ({ promesa_id: PROMESA, state: 'revocada', proposal_round: 1, terms_id: null, revision: 7, deleted: false }),
        } as unknown as Response;
      }
      if (url === '/api/diseno/menu') return menuLento.promise;
      return MENU_NO;
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: true }} />);
    fireEvent.click(screen.getByTestId('acto-revocar'));
    fireEvent.change(screen.getByTestId('revocar-motivo'), { target: { value: 'Cambió el plan' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('revocar-confirmar'));
    });
    await screen.findByTestId('promesa-no-disponible');
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(`Diseño 2027 / 5° A(/diseno/${DISENO})`);
    expect(screen.queryByText(/Volver a Diseño/)).toBeNull();
    await act(async () => {
      menuLento.resolve(MENU_NO);
    });
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(`Diseño 2027 / 5° A(/diseno/${DISENO})`);
    expect(screen.getByTestId('promesa-ir-mi-panel')).toHaveAttribute('href', '/dashboard');
  });

  it('an older menu answer that arrives after a newer one does not bring the home link back', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const primero = aplazado<Response>();
    const segundo = aplazado<Response>();
    const pedidos = [primero, segundo];
    vi.stubGlobal('fetch', vi.fn(() => (pedidos.shift() ?? segundo).promise));
    render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: false }} />);
    await act(async () => {
      signalDisenoMenuChanged();
      signalDisenoMenuChanged();
    });
    await act(async () => {
      segundo.resolve(MENU_NO);
    });
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    await act(async () => {
      primero.resolve(MENU_SI);
    });
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
  });

  it('the newest answer counts: the home link comes back when the latest menu says it is theirs', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const menuLento = aplazado<Response>();
    vi.stubGlobal('fetch', vi.fn(() => menuLento.promise));
    render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: false }} />);
    await act(async () => {
      signalDisenoMenuChanged();
    });
    // While the request is on its way the step is plain text, never a link that may lead to "not found".
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    await act(async () => {
      menuLento.resolve(MENU_SI);
    });
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027(/diseno) / 5° A / Construcción de rúbricas');
  });
});

describe('moving to another promesa takes the new page’s links (send-back 1, point 3)', () => {
  it('the second promesa’s server answer is adopted, and a request of the first page that answers late is ignored', async () => {
    const OTRA = '0d5a0000-0000-4000-8000-000000000002';
    const first = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const second = { ...first.props.view, promesa_id: OTRA, practica_name: 'Retroalimentación oral' };
    const menuLento = aplazado<Response>();
    vi.stubGlobal('fetch', vi.fn(() => menuLento.promise));
    const { rerender, unmount } = render(<PromesaPage view={first.props.view} propios={{ inicio: false, curso: false }} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    await act(async () => {
      signalDisenoMenuChanged();
    });
    rerender(<PromesaPage view={second} propios={{ inicio: true, curso: false }} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027(/diseno) / 5° A / Retroalimentación oral');
    rerender(<PromesaPage view={first.props.view} propios={{ inicio: false, curso: false }} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    await act(async () => {
      menuLento.resolve(MENU_SI);
    });
    // The answer belonged to the request asked before the moves: the page keeps its own server's answer.
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    unmount();
  });

  it('a request still on its way when the page goes away does not throw', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const menuLento = aplazado<Response>();
    vi.stubGlobal('fetch', vi.fn(() => menuLento.promise));
    const { unmount } = render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: false }} />);
    await act(async () => {
      signalDisenoMenuChanged();
    });
    unmount();
    await act(async () => {
      menuLento.resolve(MENU_SI);
    });
    expect(screen.queryByRole('navigation', { name: 'Migas' })).toBeNull();
  });
});

describe('which addresses are the person’s', () => {
  it('the server reads the course and the menu with the person’s own session; nothing answered is "not theirs"', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView; propios: EnlacesPropios } };
    expect(session.rpc).toHaveBeenCalledWith('diseno_page', { p_diseno_id: DISENO });
    expect(session.rpc).toHaveBeenCalledWith('diseno_menu');
    expect(result.props.propios).toEqual({ inicio: false, curso: false });
    menu = { diseno: true, comunidad: false, colegio: false };
    const again = (await getServerSideProps(contextFor(PROMESA))) as { props: { propios: EnlacesPropios } };
    expect(again.props.propios).toEqual({ inicio: true, curso: false });
  });

  it('a step whose address is not theirs is plain text in the breadcrumbs', async () => {
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView; propios: EnlacesPropios } };
    render(<PromesaPage view={result.props.view} propios={result.props.propios} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Diseño 2027 / 5° A / Construcción de rúbricas');
    expect(promesaCrumbsPropias(result.props.view, { inicio: true, curso: false })).toEqual([
      { label: 'Diseño 2027', href: '/diseno' },
      { label: '5° A' },
      { label: 'Construcción de rúbricas' },
    ]);
    expect(promesaCrumbsPropias(result.props.view, { inicio: true, curso: true })[1]).toEqual({ label: '5° A', href: `/diseno/${DISENO}` });
  });

  it('after an act the home is asked again: nothing left sends «back» to Mi Panel, not to the not-found home', async () => {
    const puede = [{ act: 'revocar' }];
    const caller = { is_realizador: true, is_contraparte: false, is_provider: false };
    session.rpc.mockImplementation(async (name: string) =>
      name === 'diseno_promesa_view' ? { data: { ...RAW, puede, caller }, error: null } : { data: null, error: null }
    );
    const result = (await getServerSideProps(contextFor(PROMESA))) as { props: { view: PromesaView } };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return {
          status: 200,
          json: async () => ({ promesa_id: PROMESA, state: 'revocada', proposal_round: 1, terms_id: null, revision: 7, deleted: false }),
        } as unknown as Response;
      }
      // The view read again and the menu: nothing of Diseño 2027 is theirs any more.
      return { status: 404, body: null, json: async () => ({ error: 'No encontrado' }) } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PromesaPage view={result.props.view} propios={{ inicio: true, curso: true }} />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(`Diseño 2027(/diseno) / 5° A(/diseno/${DISENO})`);
    fireEvent.click(screen.getByTestId('acto-revocar'));
    fireEvent.change(screen.getByTestId('revocar-motivo'), { target: { value: 'Cambió el plan' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('revocar-confirmar'));
    });
    expect(fetchMock.mock.calls.some((c) => c[0] === '/api/diseno/menu')).toBe(true);
    const link = await screen.findByTestId('promesa-ir-mi-panel');
    expect(link).toHaveAttribute('href', '/dashboard');
    expect(link).toHaveTextContent('Ir a Mi Panel');
    expect(screen.queryByText(/Volver a Diseño/)).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent(`Diseño 2027 / 5° A(/diseno/${DISENO})`);
  });
});
