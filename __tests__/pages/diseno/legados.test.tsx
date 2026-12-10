// @vitest-environment jsdom
/**
 * Diseño 2027, release 1: the page «Legados» (`/diseno/legados`). Who reaches it (getServerSideProps, the
 * invented people of SCENARIOS.md) and what it shows (loading, empty, load error with «Reintentar», the
 * switch with its confirmations, the control disabled while sending, a failed change in a Notice).
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PEOPLE, SCHOOL_A, SCHOOL_B, newWorld, serviceClient, sessionClient, type PersonKey } from '../../api/diseno/fakeWorld';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
  checkLegadosAccess: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
// The real rule, watched: the forced-password tests prove it is never asked.
vi.mock('../../../lib/diseno/legados', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/diseno/legados')>();
  mocks.checkLegadosAccess.mockImplementation(actual.checkLegadosAccess);
  return { ...actual, checkLegadosAccess: mocks.checkLegadosAccess };
});
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => b.label).join(' / ')}</nav>
      {children}
    </div>
  ),
}));

import LegadosPage, { getServerSideProps } from '../../../pages/diseno/legados';

const context = {} as any;

function signIn(who: PersonKey | null, on: number[] = [SCHOOL_A]) {
  const world = newWorld(on);
  const session = who ? sessionClient(world, who) : { rpc: vi.fn(), from: vi.fn() };
  const service = serviceClient();
  mocks.getServerSideUser.mockResolvedValue(who ? { id: PEOPLE[who].id } : null);
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
  return { session, service };
}

describe('getServerSideProps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  });

  it('asks the forced-password rule for the verified person, on the service client', async () => {
    const { service } = signIn('nora');
    await getServerSideProps(context);
    expect(mocks.getForcedPasswordChangeVerdict).toHaveBeenCalledTimes(1);
    expect(mocks.getForcedPasswordChangeVerdict).toHaveBeenCalledWith(service, PEOPLE.nora.id);
  });

  it.each([
    ['held for a password change', 'required'],
    ['whose state cannot be read', 'unavailable'],
  ])('Nora (admin) %s gets "not found"; no access check and no database call', async (_label, verdict) => {
    const { session, service } = signIn('nora');
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue(verdict);
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
    expect(session.from).not.toHaveBeenCalled();
  });

  it('a forced-password check that throws is "not found", with no access check', async () => {
    signIn('nora');
    mocks.getForcedPasswordChangeVerdict.mockRejectedValue(new Error('fetch failed'));
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
  });

  it('Sofía (consultor) held for a password change gets "not found"', async () => {
    const { session } = signIn('sofia');
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue('required');
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
    expect(mocks.checkLegadosAccess).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('Nora (admin) gets the page with the switch', async () => {
    signIn('nora');
    await expect(getServerSideProps(context)).resolves.toEqual({ props: { canSwitch: true } });
  });

  it('Nora gets it even when no school is on', async () => {
    signIn('nora', []);
    await expect(getServerSideProps(context)).resolves.toEqual({ props: { canSwitch: true } });
  });

  it('Sofía (consultor of school A, on) gets the page without the switch', async () => {
    signIn('sofia');
    await expect(getServerSideProps(context)).resolves.toEqual({ props: { canSwitch: false } });
  });

  it('Sofía gets "not found" when all her schools are off', async () => {
    signIn('sofia', [SCHOOL_B]);
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
  });

  it.each(['ana', 'marta', 'hugo', 'mario'] as PersonKey[])('%s gets "not found"', async (who) => {
    signIn(who, [SCHOOL_A, SCHOOL_B].filter((id) => who !== 'mario' || id === SCHOOL_A));
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
  });

  it('a signed-out visitor gets "not found", not a redirect', async () => {
    signIn(null);
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('a failure while checking is "not found"', async () => {
    signIn('nora');
    mocks.createServiceRoleClient.mockImplementation(() => {
      throw new Error('Server configuration error');
    });
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
  });
});

const ROWS = [
  { id: SCHOOL_A, name: 'Colegio Los Aromos', enabled: true, since: '2026-12-11T13:00:00.000Z' },
  { id: SCHOOL_B, name: 'Escuela El Maitén', enabled: false, since: null },
];

const answer = (status: number, body: unknown) => Promise.resolve({ status, ok: status === 200, json: () => Promise.resolve(body) });

describe('the page', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the crumbs, the title and the loading state, then the table for an admin', async () => {
    let finish!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    render(<LegadosPage canSwitch />);
    expect(screen.getByRole('navigation', { name: 'Migas' })).toHaveTextContent('Gestor de Cambio / Legados');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Legados');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando los colegios');
    await act(async () => finish(await answer(200, { canSwitch: true, schools: ROWS })));
    const rows = await screen.findAllByTestId('legados-fila');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Activo')).toBeInTheDocument();
    expect(within(rows[0]).getByText('11 de diciembre de 2026')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Inactivo')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Colegio Los Aromos' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).not.toBeChecked();
    expect(screen.getByRole('columnheader', { name: 'Desde' })).toBeInTheDocument();
  });

  it('shows no switch to a consultor', async () => {
    fetchMock.mockImplementation(() => answer(200, { canSwitch: false, schools: [{ ...ROWS[0], since: null }] }));
    render(<LegadosPage canSwitch={false} />);
    await screen.findAllByTestId('legados-fila');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Diseño 2027' })).not.toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    fetchMock.mockImplementation(() => answer(200, { canSwitch: true, schools: [] }));
    render(<LegadosPage canSwitch />);
    expect(await screen.findByText('No hay colegios para mostrar')).toBeInTheDocument();
  });

  it('shows a load error with «Reintentar», which asks again', async () => {
    fetchMock.mockImplementationOnce(() => answer(500, { error: 'x' }));
    render(<LegadosPage canSwitch />);
    expect(await screen.findByText('No se pudo cargar la lista de colegios.')).toBeInTheDocument();
    fetchMock.mockImplementationOnce(() => answer(200, { canSwitch: true, schools: ROWS }));
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findAllByTestId('legados-fila')).toHaveLength(2);
  });

  it('turning on asks first, saying the equipo directivo will be told; nothing is sent on «Cancelar»', async () => {
    fetchMock.mockImplementation(() => answer(200, { canSwitch: true, schools: ROWS }));
    render(<LegadosPage canSwitch />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    expect(dialog).toHaveTextContent('¿Activar Diseño 2027 en Escuela El Maitén?');
    expect(dialog).toHaveTextContent(
      'El equipo directivo del colegio recibirá un aviso y un correo para preparar el Contexto Transversal 2027.'
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')).toBe(false);
  });

  it('turning on: the PUT, the control disabled while sending, the list read again', async () => {
    let finishPut!: (value: unknown) => void;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Promise((resolve) => (finishPut = resolve));
      return answer(200, { canSwitch: true, schools: ROWS });
    });
    render(<LegadosPage canSwitch />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Activar' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).toBeDisabled());
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Colegio Los Aromos' })).toBeDisabled();
    const put = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')!;
    expect(put[0]).toBe(`/api/diseno/legados/${SCHOOL_B}`);
    expect(JSON.parse(String((put[1] as RequestInit).body))).toEqual({ enabled: true });
    fetchMock.mockImplementation(() =>
      answer(200, { canSwitch: true, schools: [ROWS[0], { ...ROWS[1], enabled: true, since: '2026-12-11T15:00:00.000Z' }] })
    );
    await act(async () => finishPut(await answer(200, { enabled: true, changed: true })));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).toBeChecked());
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).not.toBeDisabled();
    expect(screen.queryByTestId('legados-fallo')).not.toBeInTheDocument();
  });

  it('turning off says the school stops seeing it, what was prepared is kept and nobody is told', async () => {
    fetchMock.mockImplementation(() => answer(200, { canSwitch: true, schools: ROWS }));
    render(<LegadosPage canSwitch />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Diseño 2027 en Colegio Los Aromos' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    expect(dialog).toHaveTextContent('¿Desactivar Diseño 2027 en Colegio Los Aromos?');
    expect(dialog).toHaveTextContent('El colegio deja de ver Diseño 2027. Lo que ya se preparó se conserva y no se avisa a nadie.');
    expect(within(dialog).getByRole('button', { name: 'Desactivar' })).toBeInTheDocument();
  });

  it('a failed change shows in a Notice and the switch keeps its state', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PUT' ? answer(500, { error: 'x' }) : answer(200, { canSwitch: true, schools: ROWS })
    );
    render(<LegadosPage canSwitch />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Activar' }));
    expect(await screen.findByTestId('legados-fallo')).toHaveTextContent(
      'No se pudo activar Diseño 2027 en Escuela El Maitén. Inténtalo de nuevo.'
    );
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Diseño 2027 en Escuela El Maitén' })).not.toBeDisabled();
  });
});
