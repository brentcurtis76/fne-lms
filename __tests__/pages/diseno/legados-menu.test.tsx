// @vitest-environment jsdom
/**
 * Diseño 2027, release 1: the menu entry «Legados» under «Gestor de Cambio» in the ACTUAL Sidebar (PRD 9).
 * Admins always see it; a consultor only when ONE quiet GET /api/diseno/legados answers 200 with a school;
 * nobody else sees it or causes that request. Invented accounts; fakes only.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from '@/components/layout/Sidebar';
import type { UserRoleType } from '@/types/roles';

const mocks = vi.hoisted(() => {
  const from = vi.fn(() => {
    const query: any = {
      select: vi.fn(() => query),
      eq: vi.fn(() => Promise.resolve({ count: 0, error: null, data: [] })),
      not: vi.fn(() => query),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    return query;
  });
  return {
    supabase: { from },
    router: { asPath: '/dashboard', push: vi.fn(), prefetch: vi.fn(), events: { on: vi.fn(), off: vi.fn() } },
    permissions: { hasPermission: () => false, hasAnyPermission: () => false, hasAllPermissions: () => false, loading: false },
  };
});

vi.mock('next/router', () => ({ useRouter: () => mocks.router }));
vi.mock('@supabase/auth-helpers-react', () => ({ useSupabaseClient: () => mocks.supabase, useUser: () => null }));
vi.mock('@/contexts/PermissionContext', () => ({ usePermissions: () => mocks.permissions }));
vi.mock('@/components/notifications/ModernNotificationCenter', () => ({ default: () => null }));
vi.mock('@/utils/navigationManager', () => ({ navigationManager: { prefetchRoute: vi.fn() } }));
vi.mock('@/lib/featureFlags', () => ({ isFeatureEnabled: () => false }));

const LIST = '/api/diseno/legados';
const fetchMock = vi.fn();
let legadosAnswer: () => Promise<unknown>;

const answer = (status: number, body: unknown) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

function sidebar(roles: UserRoleType[], id: string | null = 'inventada-cuenta-1') {
  return (
    <Sidebar user={id ? ({ id } as any) : null} currentPage="dashboard"
      isDesktop isDesktopCollapsed={false} isMobileOpen={false}
      isAdmin={roles.includes('admin')} userRole={roles[0]} userRoles={roles}
      onDesktopToggle={() => {}} onMobileClose={() => {}} onLogout={() => {}} />
  );
}

const legadosCalls = () => fetchMock.mock.calls.filter(([url]) => url === LIST);

async function openGestor() {
  await act(async () => {});
  const group = screen.queryByTestId('sidebar-item-assessment-builder');
  if (group) fireEvent.click(group);
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  legadosAnswer = () => answer(404, { error: 'No encontrado' });
  fetchMock.mockImplementation((url: string) => (url === LIST ? legadosAnswer() : answer(200, { hasPasantia: false })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('«Legados» in the Sidebar', () => {
  it('an admin sees it, and no request is made for it', async () => {
    render(sidebar(['admin']));
    await openGestor();
    const link = screen.getByText('Legados').closest('a');
    expect(link).toHaveAttribute('href', '/diseno/legados');
    expect(legadosCalls()).toHaveLength(0);
  });

  it('a consultor with a school on sees it after ONE quiet request', async () => {
    legadosAnswer = () => answer(200, { canSwitch: false, schools: [{ id: 501, name: 'Colegio Los Aromos', enabled: true, since: null }] });
    render(sidebar(['consultor']));
    await openGestor();
    expect(screen.getByText('Legados').closest('a')).toHaveAttribute('href', '/diseno/legados');
    expect(legadosCalls()).toHaveLength(1);
    expect(legadosCalls()[0][1]).toEqual({ credentials: 'same-origin' });
  });

  it.each([
    ['a 404', () => answer(404, { error: 'No encontrado' })],
    ['a 200 with no school', () => answer(200, { canSwitch: false, schools: [] })],
    ['a 500', () => answer(500, { schools: [{ id: 501 }] })],
    ['a failed request', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('a consultor gets no entry on %s, with no toast and no log', async (_label, reply) => {
    legadosAnswer = reply;
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    render(sidebar(['consultor']));
    await openGestor();
    expect(screen.queryByText('Legados')).not.toBeInTheDocument();
    expect(legadosCalls()).toHaveLength(1);
    expect(log.mock.calls.some((call) => JSON.stringify(call).includes('legados'))).toBe(false);
    expect(warn.mock.calls.some((call) => JSON.stringify(call).includes('legados'))).toBe(false);
    log.mockRestore();
    warn.mockRestore();
  });

  it('asks once per mount, also when the sidebar renders again', async () => {
    legadosAnswer = () => answer(200, { canSwitch: false, schools: [{ id: 501, name: 'Colegio Los Aromos', enabled: true, since: null }] });
    const view = render(sidebar(['consultor']));
    await openGestor();
    view.rerender(sidebar(['consultor']));
    await act(async () => {});
    expect(legadosCalls()).toHaveLength(1);
  });

  it.each([
    [['docente']],
    [['equipo_directivo']],
    [['lider_comunidad']],
    [['lider_generacion']],
    [['supervisor_de_red']],
    [['community_manager']],
    [['encargado_licitacion']],
    [['docente', 'equipo_directivo']],
  ] as UserRoleType[][][])('%j never sees it and makes no request', async (roles) => {
    legadosAnswer = () => answer(200, { canSwitch: false, schools: [{ id: 501, name: 'Colegio Los Aromos', enabled: true, since: null }] });
    render(sidebar(roles));
    await openGestor();
    expect(screen.queryByText('Legados')).not.toBeInTheDocument();
    expect(legadosCalls()).toHaveLength(0);
  });

  it('nobody signed in: no entry, no request', async () => {
    render(sidebar(['consultor'], null));
    await openGestor();
    expect(screen.queryByText('Legados')).not.toBeInTheDocument();
    expect(legadosCalls()).toHaveLength(0);
  });
});
