// @vitest-environment jsdom
/**
 * «Diseño 2027», release 1: «Contexto Transversal» (`pages/school/transversal-context/index.tsx`) with the
 * switch's one question.
 *
 * Off (or not the caller's): every case of the classic pin (`__tests__/helpers/gc3aScripts.tsx`), in both
 * looks, draws the same document and asks the same things in the same order as with no question at all; the
 * only request added is the status GET. On: in the main view of both looks, the year row «2026» | «2027 · en
 * preparación» with «2026» chosen and today's content as it is; switching hides without unmounting (nothing is
 * asked again, the vías stay the same element); the 2027 tab never calls today's write routes; nothing is
 * written before «Guardar»; a consultor sees no control; there is no «Legado» column.
 * Every person, school and course is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serialise } from '../../helpers/pin';
import { CONSULTOR, DIRECTIVO, SCHOOL_ID, fakeFetch, fakes, requestsOf, resetFakes, settle, stableIds, type Scenario } from '../../helpers/gc3aFakes';
import { SCRIPTS } from '../../helpers/gc3aScripts';

const statusMode = vi.hoisted(() => ({ asks: false }));

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3aFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { useSupabaseClient: () => f.client };
});
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3aFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3aFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc3aFakes')).FakeHeader,
}));
vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3aFakes')).useFakeLook }));
// The real browser reader of the switch when a case asks; otherwise a silent `false`, as the pinned tests have it.
vi.mock('@/lib/diseno/statusClient', async () => {
  const actual = await vi.importActual<typeof import('@/lib/diseno/statusClient')>('@/lib/diseno/statusClient');
  return {
    DISENO_STATUS_PATH: actual.DISENO_STATUS_PATH,
    fetchDisenoStatus: (id: number) => (statusMode.asks ? actual.fetchDisenoStatus(id) : Promise.resolve(false)),
  };
});

import TransversalContextDashboard from '@/pages/school/transversal-context/index';

const STATUS = 'GET /api/school/diseno-2027/status';
const YEAR_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const C5A = 'cccccccc-0000-4000-8000-000000000001';
const MARTA = 'aaaaaaaa-0000-4000-8000-000000000004';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const DIEGO = 'aaaaaaaa-0000-4000-8000-000000000008';

const yearBody = (canWrite: boolean, status: 'preparing' | 'confirmed' = 'preparing') => ({
  designYear: 2027,
  has2026Context: true,
  canWrite,
  year: {
    id: YEAR_ID,
    year: 2027,
    status,
    programmeStage: 3,
    stageConfirmed: true,
    stage2026: 2,
    confirmedAt: status === 'confirmed' ? '2026-12-11T15:00:00Z' : null,
  },
  courses: [
    {
      id: C5A,
      gradeLevel: '5_basico',
      courseName: '5 BASICO A',
      disposition: 'continues',
      linked: true,
      person2026: { id: TOMAS, name: 'Tomás Vera' },
      assignment: null,
    },
  ],
  vias: [],
});
const CANDIDATES = {
  courses: [
    { id: DIEGO, name: 'Diego Lara' },
    { id: MARTA, name: 'Marta Ríos' },
    { id: TOMAS, name: 'Tomás Vera' },
  ],
  vias: [],
};

beforeEach(() => {
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  statusMode.asks = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const isStatus = (entry: unknown) => typeof entry === 'object' && entry !== null && String((entry as any).fetch ?? '').startsWith(STATUS);
const isDiseno = (entry: unknown) =>
  typeof entry === 'object' && entry !== null && String((entry as any).fetch ?? '').includes('/api/school/diseno-2027/');

/** One case, start to end: the document after each stage and the whole log. */
async function runScript(script: (typeof SCRIPTS)[number], look: 'clasico' | 'nuevo', asks: boolean) {
  cleanup();
  // What the run before left on the body (a pop-up's scroll lock) is not this run's.
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  statusMode.asks = asks;
  const scenario: Scenario = { ...script.scenario, fetch: { ...(script.scenario.fetch ?? {}), [STATUS]: { body: { on: false } } } };
  resetFakes(scenario, look);
  render(<TransversalContextDashboard />);
  await settle();
  const pages = [stableIds(serialise(document.body))];
  for (const s of script.steps) {
    // eslint-disable-next-line no-await-in-loop
    await s.run();
    pages.push(stableIds(serialise(document.body)));
  }
  const log = [...fakes.log];
  cleanup();
  return { pages, log };
}

describe('off: the page draws and asks what it does today, plus the one status request', () => {
  for (const look of ['clasico', 'nuevo'] as const) {
    for (const script of SCRIPTS) {
      it(`${look}: ${script.name}`, async () => {
        const today = await runScript(script, look, false);
        const off = await runScript(script, look, true);
        expect(off.pages).toEqual(today.pages);
        expect(off.log.filter((e) => !isStatus(e))).toEqual(today.log);
        const asked = off.log.filter(isStatus);
        expect(asked.length).toBeLessThanOrEqual(1);
        for (const a of asked) expect(a).toEqual({ fetch: `${STATUS}?school_id=${SCHOOL_ID}` });
      });
    }
  }

  it('a directivo at their school is asked about exactly once', async () => {
    const script = SCRIPTS.find((s) => s.name === 'directivo: the whole screen, the two histories')!;
    const off = await runScript(script, 'clasico', true);
    expect(off.log.filter(isStatus)).toHaveLength(1);
  });
});

function onScenario(roles: typeof DIRECTIVO, canWrite: boolean, extra: Record<string, unknown> = {}): Scenario {
  return {
    session: canWrite ? 'u-directivo' : 'u-consultor',
    roles,
    query: canWrite ? undefined : { school_id: String(SCHOOL_ID) },
    fetch: {
      [STATUS]: { body: { on: true } },
      'GET /api/school/diseno-2027/year': { body: yearBody(canWrite) },
      'GET /api/school/diseno-2027/candidates': { body: CANDIDATES },
      'POST /api/school/diseno-2027/': { body: { ok: true, id: null } },
      ...(extra as any),
    },
  };
}

/** Shown: neither the attribute nor an own `display: none`. */
function expectShown(el: HTMLElement) {
  expect(el).not.toHaveAttribute('hidden');
  expect(el.style.display).not.toBe('none');
}
/** Hidden: the attribute (for assistive technology) and an own `display: none` (no class can beat it). */
function expectHidden(el: HTMLElement) {
  expect(el).toHaveAttribute('hidden');
  expect(el.style.display).toBe('none');
}

const writesOf = (log: unknown[]) =>
  (requestsOf(log) as Array<{ fetch?: string }>).filter((r) => r.fetch && !r.fetch.startsWith('GET '));

describe.each(['clasico', 'nuevo'] as const)('on (%s)', (look) => {
  async function open(scenario: Scenario) {
    statusMode.asks = true;
    resetFakes(scenario, look);
    render(<TransversalContextDashboard />);
    await settle();
  }

  it('the year row, «2026» chosen and today’s content as it is', async () => {
    await open(onScenario(DIRECTIVO, true));
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['2026', '2027 · en preparación']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tablist', { name: 'Año del contexto transversal' })).toBeTruthy();
    const card = screen.getByTestId('course-card-c-libre');
    expect(card.closest('[hidden]')).toBeNull();
    expectShown(screen.getByTestId('contexto-2026'));
    expectHidden(screen.getByTestId('contexto-2027'));
    if (look === 'clasico') expectHidden(screen.getByTestId('contexto-2027').parentElement!);

    // 2026 asks what it asks today: the same requests as a run with the switch off, apart from the 2027 ones.
    const onLog = requestsOf(fakes.log).filter((e) => !isDiseno(e));
    cleanup();
    statusMode.asks = false;
    resetFakes({ session: 'u-directivo', roles: DIRECTIVO }, look);
    render(<TransversalContextDashboard />);
    await settle();
    expect(onLog).toEqual(requestsOf(fakes.log));
  });

  it('switching hides without unmounting: nothing asked again, the vías stay the same element', async () => {
    await open(onScenario(DIRECTIVO, true));
    const vias = screen.getByTestId('via-responsibles-section');
    const card = screen.getByTestId('course-card-c-libre');
    const before = requestsOf(fakes.log).length;

    fireEvent.click(screen.getByRole('tab', { name: '2027 · en preparación' }));
    await settle();
    expect(card.closest('[hidden]')).not.toBeNull();
    expect(card.isConnected).toBe(true);
    expectHidden(screen.getByTestId('contexto-2026'));
    expect(screen.getByTestId('contexto-2026').contains(card)).toBe(true);
    expectShown(screen.getByTestId('contexto-2027'));
    if (look === 'clasico') expectShown(screen.getByTestId('contexto-2027').parentElement!);
    expect(screen.getByText('Personas a cargo en 2027')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '2026' }));
    await settle();
    expect(card.closest('[hidden]')).toBeNull();
    expectShown(screen.getByTestId('contexto-2026'));
    expectHidden(screen.getByTestId('contexto-2027'));
    if (look === 'clasico') expectHidden(screen.getByTestId('contexto-2027').parentElement!);
    expect(screen.getByTestId('via-responsibles-section')).toBe(vias);
    expect(screen.getByTestId('course-card-c-libre')).toBe(card);
    expect(requestsOf(fakes.log).length).toBe(before);
  });

  it('each tab controls a panel that exists, and each panel is named by its tab', async () => {
    await open(onScenario(DIRECTIVO, true));
    const panels = {
      '2026': screen.getByTestId('contexto-2026'),
      '2027': screen.getByTestId('contexto-2027'),
    };
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    for (const [at, year] of (['2026', '2027'] as const).entries()) {
      const tab = tabs[at];
      const panel = panels[year];
      const controls = tab.getAttribute('aria-controls');
      expect(controls).toBeTruthy();
      expect(document.getElementById(controls!)).toBe(panel);
      expect(panel).toHaveAttribute('role', 'tabpanel');
      expect(panel).toHaveAttribute('aria-labelledby', tab.id);
      expect(document.getElementById(tab.id)).toBe(tab);
    }
    // The 2026 panel is the one shown, and the accessible tree finds it by its tab's name.
    expect(screen.getByRole('tabpanel', { name: '2026' })).toBe(panels['2026']);
  });

  it('nothing is written before «Guardar», and the 2027 tab never calls today’s write routes', async () => {
    await open(onScenario(DIRECTIVO, true));
    fireEvent.click(screen.getByRole('tab', { name: '2027 · en preparación' }));
    await settle();
    const panel = screen.getByTestId('contexto-2027');
    fireEvent.change(within(panel).getByRole('combobox', { name: 'A cargo en 2027 de 5° Básico A' }), { target: { value: DIEGO } });
    await settle();
    expect(writesOf(fakes.log)).toEqual([]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Guardar' }));
    await settle();
    const writes = writesOf(fakes.log);
    expect(writes).toEqual([
      {
        fetch: 'POST /api/school/diseno-2027/assign',
        body: JSON.stringify({ school_id: SCHOOL_ID, school_year_id: YEAR_ID, course_year_id: C5A, person_id: DIEGO }),
      },
    ]);
    expect(JSON.stringify(fakes.log)).not.toMatch(/(POST|PUT|PATCH|DELETE) \/api\/school\/transversal-context/);
    expect(panel.textContent).not.toMatch(/legado/i);
  });

  it('a consultor (Sofía) sees the 2027 tab without any control', async () => {
    await open(onScenario(CONSULTOR, false));
    fireEvent.click(screen.getByRole('tab', { name: '2027 · en preparación' }));
    await settle();
    const panel = screen.getByTestId('contexto-2027');
    expect(within(panel).queryAllByRole('combobox')).toEqual([]);
    expect(within(panel).queryAllByRole('button')).toEqual([]);
    expect(within(panel).getByText('Tomás Vera')).toBeTruthy();
    expect(panel.textContent).not.toMatch(/legado/i);
    expect((requestsOf(fakes.log) as Array<{ fetch?: string }>).some((r) => r.fetch?.includes('/candidates'))).toBe(false);
  });

  it('once confirmed the tab reads «2027»', async () => {
    await open(onScenario(DIRECTIVO, true, { 'GET /api/school/diseno-2027/year': { body: yearBody(true, 'confirmed') } }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['2026', '2027']);
  });

  it('no tabs on the picker, the denial or while loading', async () => {
    await open({ session: 'u-admin', roles: [{ role_type: 'admin', school_id: null }], fetch: { [STATUS]: { body: { on: true } } } });
    expect(screen.queryAllByRole('tab')).toEqual([]);
    cleanup();
    await open({ session: 'u-docente', roles: [{ role_type: 'docente', school_id: SCHOOL_ID }], fetch: { [STATUS]: { body: { on: true } } } });
    expect(screen.queryAllByRole('tab')).toEqual([]);
    expect(fakes.log.filter(isStatus)).toEqual([]);
    cleanup();
    await open({ session: 'pending', roles: DIRECTIVO, fetch: { [STATUS]: { body: { on: true } } } });
    expect(screen.queryAllByRole('tab')).toEqual([]);
  });
});
