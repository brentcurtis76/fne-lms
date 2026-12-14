// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: the menu entry «Diseño 2027» under «Gestor de Cambio» in the ACTUAL Sidebar (A1, PRD 9).
 * It shows only when ONE quiet GET /api/diseno/menu answers 200 `{ show: true }`; never by role, admins included.
 * Release 3 (PRD 9): the same one answer also says «Diseño 2027 de mi comunidad» (`comunidad`) and «Diseño 2027 del
 * colegio» (`colegio`), drawn right after «Diseño 2027», each current on its own address only, in both looks and in
 * the phone menu. After an act of the component succeeds, its request helpers signal that the menu may have changed
 * and the entries are asked for again (only the newest answer counts); without a signal, one request as before.
 * Invented accounts; fakes only.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from '@/components/layout/Sidebar';
import { fetchDisenoMenu, signalDisenoMenuChanged } from '@/lib/diseno/menuClient';
import { requestDiseno } from '@/lib/diseno/contrapartes/client';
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
    look: 'clasico' as 'clasico' | 'nuevo',
    router: { asPath: '/dashboard', push: vi.fn(), prefetch: vi.fn(), events: { on: vi.fn(), off: vi.fn() } },
    permissions: { hasPermission: () => false, hasAnyPermission: () => false, hasAllPermissions: () => false, loading: false },
  };
});

vi.mock('next/router', () => ({ useRouter: () => mocks.router }));
vi.mock('@supabase/auth-helpers-react', () => ({ useSupabaseClient: () => mocks.supabase, useUser: () => null }));
vi.mock('@/contexts/PermissionContext', () => ({ usePermissions: () => mocks.permissions }));
vi.mock('@/contexts/LookContext', () => ({ useLook: () => ({ look: mocks.look, setLook: () => {} }) }));
vi.mock('@/components/notifications/ModernNotificationCenter', () => ({ default: () => null }));
vi.mock('@/utils/navigationManager', () => ({ navigationManager: { prefetchRoute: vi.fn() } }));
vi.mock('@/lib/featureFlags', () => ({ isFeatureEnabled: () => false }));

const MENU = '/api/diseno/menu';
const fetchMock = vi.fn();
let menuAnswer: () => Promise<unknown>;

const answer = (status: number, body: unknown) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

function sidebar(roles: UserRoleType[], id: string | null = 'inventada-cuenta-1', phone = false) {
  return (
    <Sidebar user={id ? ({ id } as any) : null} currentPage="dashboard"
      isDesktop={!phone} isDesktopCollapsed={false} isMobileOpen={phone}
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
  mocks.look = 'clasico';
  mocks.router.asPath = '/dashboard';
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

const COMUNIDAD = 'Diseño 2027 de mi comunidad';
const COLEGIO = 'Diseño 2027 del colegio';
const NEW_HREFS = ['/diseno', '/diseno/comunidad', '/diseno/colegio'];
const hrefs = () => Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
const link = (href: string) => document.querySelector(`a[href="${href}"]`) as HTMLAnchorElement | null;

/** Opens «Gestor de Cambio» unless it is already open (an admin always has «Legados» in it). */
async function openGestorIfClosed() {
  await act(async () => {});
  if (!link('/diseno/legados')) await openGestor();
}

/** Current in the classic look = the child's current style; in the new look = `aria-current="page"`. */
function isCurrent(href: string): boolean {
  const a = link(href);
  if (!a) throw new Error(`no entry ${href}`);
  return mocks.look === 'nuevo' ? a.getAttribute('aria-current') === 'page' : /(^|\s)font-medium(\s|$)/.test(a.className);
}

describe('release 3: «Diseño 2027 de mi comunidad» and «Diseño 2027 del colegio»', () => {
  it.each([
    ['comunidad alone', { show: false, comunidad: true, colegio: false }, ['/diseno/comunidad']],
    ['colegio alone', { show: false, comunidad: false, colegio: true }, ['/diseno/colegio']],
    ['diseno and comunidad', { show: true, comunidad: true, colegio: false }, ['/diseno', '/diseno/comunidad']],
    ['comunidad and colegio', { show: false, comunidad: true, colegio: true }, ['/diseno/comunidad', '/diseno/colegio']],
    ['all three', { show: true, comunidad: true, colegio: true }, NEW_HREFS],
  ])('%s: exactly those entries, after «Diseño 2027»\'s place and before «Legados», in the PRD\'s order', async (_l, body, shown) => {
    render(sidebar(['admin']));
    await openGestor();
    const without = hrefs();
    expect(without.filter((href) => NEW_HREFS.includes(href ?? ''))).toEqual([]);
    menuAnswer = () => answer(200, body);
    document.body.innerHTML = '';
    render(sidebar(['admin'], 'inventada-cuenta-2'));
    await openGestor();
    const withThem = hrefs();
    expect(withThem.filter((href) => NEW_HREFS.includes(href ?? ''))).toEqual(shown);
    expect(withThem.filter((href) => !NEW_HREFS.includes(href ?? ''))).toEqual(without);
    const legados = withThem.indexOf('/diseno/legados');
    expect(withThem.slice(legados - shown.length, legados)).toEqual(shown);
    expect(screen.queryByText(COMUNIDAD) !== null).toBe(body.comunidad);
    expect(screen.queryByText(COLEGIO) !== null).toBe(body.colegio);
    expect(screen.queryByText('Diseño 2027') !== null).toBe(body.show);
    expect(menuCalls()).toHaveLength(2);
  });

  it('the texts and addresses of the two new entries', async () => {
    menuAnswer = () => answer(200, { show: true, comunidad: true, colegio: true });
    render(sidebar(['docente']));
    await openGestor();
    expect(screen.getByText(COMUNIDAD).closest('a')).toHaveAttribute('href', '/diseno/comunidad');
    expect(screen.getByText(COLEGIO).closest('a')).toHaveAttribute('href', '/diseno/colegio');
    expect(screen.getByText('Diseño 2027').closest('a')).toHaveAttribute('href', '/diseno');
  });

  it.each([
    ['a 200 with every key false', () => answer(200, { show: false, comunidad: false, colegio: false })],
    ['a 200 whose keys are truthy but not true', () => answer(200, { show: 'true', comunidad: 1, colegio: 'yes' })],
    ['a 404', () => answer(404, { error: 'No encontrado' })],
    ['a 500 that says yes', () => answer(500, { show: true, comunidad: true, colegio: true })],
    ['a failed request', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('none on %s: the menu of today, one request, no log', async (_l, reply) => {
    render(sidebar(['admin']));
    await openGestor();
    const today = hrefs();
    menuAnswer = reply;
    document.body.innerHTML = '';
    const log = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    render(sidebar(['admin'], 'inventada-cuenta-2'));
    await openGestor();
    expect(hrefs()).toEqual(today);
    expect(screen.queryByText(COMUNIDAD)).not.toBeInTheDocument();
    expect(screen.queryByText(COLEGIO)).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
    expect(log.mock.calls.some((call) => JSON.stringify(call).includes('diseno'))).toBe(false);
    expect(warn.mock.calls.some((call) => JSON.stringify(call).includes('diseno'))).toBe(false);
    log.mockRestore();
    warn.mockRestore();
  });

  it('nothing is shown before the answer arrives', async () => {
    let release: (value: unknown) => void = () => {};
    menuAnswer = () => new Promise((resolve) => { release = resolve; });
    render(sidebar(['admin']));
    await openGestor();
    expect(screen.queryByText(COMUNIDAD)).not.toBeInTheDocument();
    expect(screen.queryByText(COLEGIO)).not.toBeInTheDocument();
    await act(async () => release({ ok: true, status: 200, json: () => Promise.resolve({ show: false, comunidad: true, colegio: true }) }));
    await openGestorIfClosed();
    expect(screen.getByText(COMUNIDAD)).toBeInTheDocument();
    expect(screen.getByText(COLEGIO)).toBeInTheDocument();
    expect(menuCalls()).toHaveLength(1);
  });

  it('one request per mount for the three entries, also when the sidebar renders again', async () => {
    menuAnswer = () => answer(200, { show: true, comunidad: true, colegio: true });
    const view = render(sidebar(['equipo_directivo']));
    await openGestor();
    view.rerender(sidebar(['equipo_directivo']));
    await act(async () => {});
    expect(menuCalls()).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/diseno/'))).toHaveLength(1);
    view.unmount();
    render(sidebar(['equipo_directivo']));
    await openGestor();
    expect(menuCalls()).toHaveLength(2);
  });

  it('a yes for one account is not shown to the next one', async () => {
    menuAnswer = () => answer(200, { show: false, comunidad: true, colegio: true });
    const view = render(sidebar(['docente']));
    await openGestor();
    expect(screen.getByText(COMUNIDAD)).toBeInTheDocument();
    menuAnswer = () => answer(404, { error: 'No encontrado' });
    view.rerender(sidebar(['docente'], 'inventada-cuenta-2'));
    await act(async () => {});
    expect(screen.queryByText(COMUNIDAD)).not.toBeInTheDocument();
    expect(screen.queryByText(COLEGIO)).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
  });

  describe.each([['clasico'], ['nuevo']] as const)('the current mark, look %s', (look) => {
    it.each([
      ['/diseno', '/diseno'],
      ['/diseno/1b2c3d4e-0000-4000-8000-00000000000a', '/diseno'],
      ['/diseno/promesas/1b2c3d4e-0000-4000-8000-00000000000b', '/diseno'],
      ['/diseno/comunidad', '/diseno/comunidad'],
      ['/diseno/comunidad?filtro=prometida', '/diseno/comunidad'],
      ['/diseno/colegio', '/diseno/colegio'],
      ['/diseno/colegio?vista=contrapartes', '/diseno/colegio'],
    ])('on %s only %s is current among the three', async (path, current) => {
      mocks.look = look;
      mocks.router.asPath = path;
      menuAnswer = () => answer(200, { show: true, comunidad: true, colegio: true });
      render(sidebar(['admin']));
      await openGestorIfClosed();
      for (const href of NEW_HREFS) expect([href, isCurrent(href)]).toEqual([href, href === current]);
    });
  });

  it.each([['clasico'], ['nuevo']] as const)('the phone menu (look %s) draws the same entries and marks', async (look) => {
    mocks.look = look;
    mocks.router.asPath = '/diseno/colegio';
    menuAnswer = () => answer(200, { show: true, comunidad: true, colegio: true });
    render(sidebar(['admin'], 'inventada-cuenta-1', true));
    await openGestorIfClosed();
    expect(hrefs().filter((href) => NEW_HREFS.includes(href ?? ''))).toEqual(NEW_HREFS);
    expect(NEW_HREFS.map(isCurrent)).toEqual([false, false, true]);
    expect(menuCalls()).toHaveLength(1);
  });
});

type Release = (value: unknown) => void;
const held = (body: unknown, into: Release[]) => () =>
  new Promise((resolve) => {
    into.push(() => resolve({ ok: true, status: 200, json: () => Promise.resolve(body) }));
  });
const ACT_URL = '/api/diseno/promesas/1b2c3d4e-0000-4000-8000-00000000000b/acto';

describe('the menu asks again after an act of the component', () => {
  beforeEach(() => {
    fetchMock.mockImplementation((url: string, init?: { method?: string }) => {
      if (url === MENU) return menuAnswer();
      if (url === ACT_URL) return init?.method === 'POST' ? answer(200, { ok: true }) : answer(200, {});
      if (url === '/api/diseno/legados') return answer(404, { error: 'No encontrado' });
      return answer(200, { hasPasantia: false });
    });
  });

  it('waiting, then answered: after the successful act the entry is gone', async () => {
    menuAnswer = () => answer(200, { show: true, comunidad: false, colegio: false });
    render(sidebar(['admin']));
    await openGestor();
    expect(screen.getByText('Diseño 2027').closest('a')).toHaveAttribute('href', '/diseno');
    menuAnswer = () => answer(200, { show: false, comunidad: false, colegio: false });
    await act(async () => {
      await requestDiseno(ACT_URL, { method: 'POST', body: { act: 'responder' } }, (body) => body);
    });
    await openGestorIfClosed();
    expect(link('/diseno/legados')).not.toBeNull();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
  });

  it('absent, then the signal: present when the flags say so', async () => {
    render(sidebar(['admin']));
    await openGestor();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    menuAnswer = () => answer(200, { show: true, comunidad: true, colegio: false });
    await act(async () => signalDisenoMenuChanged());
    await openGestorIfClosed();
    expect(screen.getByText('Diseño 2027').closest('a')).toHaveAttribute('href', '/diseno');
    expect(screen.getByText(COMUNIDAD).closest('a')).toHaveAttribute('href', '/diseno/comunidad');
    expect(screen.queryByText(COLEGIO)).not.toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
  });

  it('an older answer that arrives after a newer one is ignored', async () => {
    const pending: Release[] = [];
    menuAnswer = () => answer(200, { show: true });
    render(sidebar(['admin']));
    await openGestor();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
    menuAnswer = held({ show: true }, pending);
    await act(async () => signalDisenoMenuChanged());
    menuAnswer = held({ show: false }, pending);
    await act(async () => signalDisenoMenuChanged());
    expect(menuCalls()).toHaveLength(3);
    await act(async () => pending[1](undefined));
    await openGestorIfClosed();
    expect(link('/diseno/legados')).not.toBeNull();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
    await act(async () => pending[0](undefined));
    await openGestorIfClosed();
    expect(link('/diseno/legados')).not.toBeNull();
    expect(screen.queryByText('Diseño 2027')).not.toBeInTheDocument();
  });

  it('the first answer, late after a signal\'s newer answer, is ignored too', async () => {
    const pending: Release[] = [];
    menuAnswer = held({ show: false }, pending);
    render(sidebar(['admin']));
    await openGestor();
    menuAnswer = () => answer(200, { show: true });
    await act(async () => signalDisenoMenuChanged());
    await openGestorIfClosed();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
    await act(async () => pending[0](undefined));
    await openGestorIfClosed();
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
    expect(menuCalls()).toHaveLength(2);
  });

  it('no signal: exactly one request, also after a GET or a refused write of the component', async () => {
    menuAnswer = () => answer(200, { show: true });
    const view = render(sidebar(['docente']));
    await openGestor();
    view.rerender(sidebar(['docente']));
    await act(async () => {
      await requestDiseno(ACT_URL, { method: 'GET' }, (body) => body);
    });
    fetchMock.mockImplementationOnce(() => answer(409, { error: 'Ya cambió' }));
    await act(async () => {
      await requestDiseno(ACT_URL, { method: 'POST', body: {} }, (body) => body);
    });
    await act(async () => {});
    expect(menuCalls()).toHaveLength(1);
    expect(screen.getByText('Diseño 2027')).toBeInTheDocument();
  });

  it('nobody signed in: a signal asks nothing; an unmounted menu no longer listens', async () => {
    render(sidebar(['docente'], null));
    await openGestor();
    await act(async () => signalDisenoMenuChanged());
    expect(menuCalls()).toHaveLength(0);
    document.body.innerHTML = '';
    const view = render(sidebar(['docente']));
    await openGestor();
    expect(menuCalls()).toHaveLength(1);
    view.unmount();
    await act(async () => signalDisenoMenuChanged());
    expect(menuCalls()).toHaveLength(1);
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
