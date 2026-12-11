// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: the menu entry «Diseño 2027» under «Gestor de Cambio» in the ACTUAL Sidebar (A1, PRD 9).
 * It shows only when ONE quiet GET /api/diseno/menu answers 200 `{ show: true }`; never by role, admins included.
 * Invented accounts; fakes only.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from '@/components/layout/Sidebar';
import { fetchDisenoMenu } from '@/lib/diseno/menuClient';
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

const MENU = '/api/diseno/menu';
const fetchMock = vi.fn();
let menuAnswer: () => Promise<unknown>;

const answer = (status: number, body: unknown) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

function sidebar(roles: UserRoleType[], id: string | null = 'inventada-cuenta-1') {
  return (
    <Sidebar user={id ? ({ id } as any) : null} currentPage="dashboard"
      isDesktop isDesktopCollapsed={false} isMobileOpen={false}
      isAdmin={roles.includes('admin')} userRole={roles[0]} userRoles={roles}
      onDesktopToggle={() => {}} onMobileClose={() => {}} onLogout={() => {}} />
  );
}

const menuCalls = () => fetchMock.mock.calls.filter(([url]) => url === MENU);

async function openGestor() {
  await act(async () => {});
  const group = screen.queryByTestId('sidebar-item-assessment-builder');
  if (group) fireEvent.click(group);
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  menuAnswer = () => answer(404, { error: 'No encontrado' });
  fetchMock.mockImplementation((url: string) => {
    if (url === MENU) return menuAnswer();
    if (url === '/api/diseno/legados') return answer(404, { error: 'No encontrado' });
    return answer(200, { hasPasantia: false });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('«Diseño 2027» in the Sidebar', () => {
  it.each([[['docente']], [['admin']], [['consultor']], [['equipo_directivo']]] as UserRoleType[][][])(
    '%j sees it after ONE quiet request that says yes',
    async (roles) => {
      menuAnswer = () => answer(200, { show: true });
      render(sidebar(roles));
      await openGestor();
      expect(screen.getByText('Diseño 2027').closest('a')).toHaveAttribute('href', '/diseno');
      expect(menuCalls()).toHaveLength(1);
      expect(menuCalls()[0][1]).toEqual({ method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } });
    }
  );

  it.each([
    ['a no (404)', () => answer(404, { error: 'No encontrado' })],
    ['a 200 that does not say yes', () => answer(200, { show: false })],
    ['a 200 with another body', () => answer(200, { hasPasantia: true })],
    ['a 500', () => answer(500, { show: true })],
    ['a failed request', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('nobody sees it on %s, with no toast and no log', async (_label, reply) => {
    menuAnswer = reply;
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    render(sidebar(['admin']));
    await openGestor();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(1);
    expect(log.mock.calls.some((call) => JSON.stringify(call).includes('diseno'))).toBe(false);
    expect(warn.mock.calls.some((call) => JSON.stringify(call).includes('diseno'))).toBe(false);
    log.mockRestore();
    warn.mockRestore();
  });

  it('an admin without it keeps every other entry of «Gestor de Cambio», in the same order', async () => {
    render(sidebar(['admin']));
    await openGestor();
    const without = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    menuAnswer = () => answer(200, { show: true });
    document.body.innerHTML = '';
    render(sidebar(['admin'], 'inventada-cuenta-2'));
    await openGestor();
    const withIt = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(withIt.filter((href) => href !== '/diseno')).toEqual(without);
    expect(withIt.indexOf('/diseno')).toBe(withIt.indexOf('/diseno/legados') - 1);
  });

  it('is absent while the answer has not arrived', async () => {
    let release: (value: unknown) => void = () => {};
    menuAnswer = () => new Promise((resolve) => { release = resolve; });
    render(sidebar(['docente']));
    await openGestor();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    await act(async () => release({ ok: true, status: 200, json: () => Promise.resolve({ show: true }) }));
    await openGestor();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
  });

  it('asks once per mount, also when the sidebar renders again', async () => {
    menuAnswer = () => answer(200, { show: true });
    const view = render(sidebar(['docente']));
    await openGestor();
    view.rerender(sidebar(['docente']));
    await act(async () => {});
    expect(menuCalls()).toHaveLength(1);
  });

  it('a yes for one account is not shown to the next one', async () => {
    menuAnswer = () => answer(200, { show: true });
    const view = render(sidebar(['docente']));
    await openGestor();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
    menuAnswer = () => answer(404, { error: 'No encontrado' });
    view.rerender(sidebar(['docente'], 'inventada-cuenta-2'));
    await act(async () => {});
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
  });

  it('nobody signed in: no entry, no request', async () => {
    render(sidebar(['docente'], null));
    await openGestor();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(0);
  });
});

describe('fetchDisenoMenu', () => {
  it('is true only for 200 { show: true }', async () => {
    menuAnswer = () => answer(200, { show: true });
    await expect(fetchDisenoMenu()).resolves.toBe(true);
    menuAnswer = () => answer(200, null);
    await expect(fetchDisenoMenu()).resolves.toBe(false);
    menuAnswer = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')) });
    await expect(fetchDisenoMenu()).resolves.toBe(false);
  });
});
