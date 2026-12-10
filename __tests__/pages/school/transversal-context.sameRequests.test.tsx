// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): «Contexto Transversal» asks for the same things, in the
 * same order, whichever view draws it (gc3.md Part 3, D2, D3).
 *
 * Every case of `__tests__/helpers/gc3aScripts.tsx` (the classic pin's cases: every state, every write, the
 * moved «Volver a Selección de Escuelas», the vías and the two histories) runs once under today's look and
 * once under the new one, and the WHOLE ordered log must be equal: every `fetch` with its method, address
 * and body, every Supabase read, every `auth.*` call, every router push and every toast. The look is set by
 * hand (`useLook` answered by the fakes).
 *
 * Excluded by construction (D7): the frame's own reads. `MainLayout` is replaced by a marker in both looks,
 * so the reads the real frame does (its menu, its avatar, its notifications) are not in either log; the
 * new look draws its loading state inside the frame, which today's look does not.
 *
 * The kept pieces (D3): a late look (today's → new) while a history is open and the vías are drawn asks for
 * nothing again, the history stays open with its rows, and each piece's element is the same one.
 * Every person, school and course is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIRECTIVO, fakeFetch, fakes, requestsOf, resetFakes, setLook, settle } from '../../helpers/gc3aFakes';
import { SCRIPTS } from '../../helpers/gc3aScripts';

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

vi.mock('@/lib/diseno/statusClient', () => ({ DISENO_STATUS_PATH: '/api/school/diseno-2027/status', fetchDisenoStatus: async () => false }))
import TransversalContextDashboard from '@/pages/school/transversal-context/index';

beforeEach(() => {
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function run(script: (typeof SCRIPTS)[number], look: 'clasico' | 'nuevo') {
  cleanup();
  resetFakes(script.scenario, look);
  render(<TransversalContextDashboard />);
  await settle();
  for (const s of script.steps) {
    // eslint-disable-next-line no-await-in-loop
    await s.run();
  }
  const log = fakes.log;
  cleanup();
  return log;
}

const isNuevoDrawn = () => (document.querySelector('[data-marker="MainLayout"]')?.getAttribute('data-props') ?? '').includes('Gestor de Cambio');

describe('the same requests, in the same order, in both looks', () => {
  for (const script of SCRIPTS) {
    it(script.name, async () => {
      const clasico = await run(script, 'clasico');
      const nuevo = await run(script, 'nuevo');
      expect(nuevo).toEqual(clasico);
    });
  }

  it('the new look is really drawn in these runs (the crumbs reach the frame)', async () => {
    resetFakes({ session: 'u-directivo', roles: DIRECTIVO }, 'nuevo');
    render(<TransversalContextDashboard />);
    await settle();
    expect(isNuevoDrawn()).toBe(true);
    expect(screen.queryByTestId('course-card-c-libre')).not.toBeNull();
  });

  it('«Volver a Selección de Escuelas» (the moved handler) asks the same in both looks: the schools, then the shallow push', async () => {
    const script = SCRIPTS.find((s) => s.name === 'admin at a school goes back to the picker')!;
    for (const look of ['clasico', 'nuevo'] as const) {
      // eslint-disable-next-line no-await-in-loop
      const log = await run(script, look);
      const tail = log.slice(-2);
      expect(tail).toEqual([
        { fetch: 'GET /api/school/transversal-context/schools' },
        { 'router.push': '/school/transversal-context', rest: [undefined, { shallow: true }] },
      ]);
    }
  });
});

describe('a late look keeps the vías and the histories (D3)', () => {
  it('today’s → new with the structural history open: nothing read again, still open, each piece drawn once', async () => {
    resetFakes({ session: 'u-directivo', roles: DIRECTIVO }, 'clasico');
    render(<TransversalContextDashboard />);
    await settle();
    expect(isNuevoDrawn()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Historial — Contexto Estructural/ }));
    await settle();
    const before = requestsOf(fakes.log).length;

    await setLook('nuevo');
    await settle();

    expect(isNuevoDrawn()).toBe(true);
    expect(requestsOf(fakes.log).length).toBe(before);
    const historyReads = (requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes('change-history'));
    expect(historyReads).toHaveLength(1);
    const viaReads = (requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes('via-responsibles'));
    expect(viaReads).toHaveLength(1);
    const toggleAfter = screen.getByRole('button', { name: /Historial — Contexto Estructural/ });
    expect(toggleAfter).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Directiva Inventada')).toBeInTheDocument();
    // Each kept piece sits once, inside the new view's body.
    expect(screen.getAllByTestId('via-responsibles-section')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Historial — / })).toHaveLength(2);
    // ...and inside the new view (after its course list), not where today's view stood.
    const courses = screen.getByTestId('course-card-c-libre');
    expect(courses.compareDocumentPosition(screen.getByTestId('via-responsibles-section')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('[data-marker="ResponsiveFunctionalPageHeader"]')).toBeNull();
  });

  it('the questions history opened, then the look arrives: its rows stay, its read is not repeated', async () => {
    resetFakes({ session: 'u-directivo', roles: DIRECTIVO }, 'clasico');
    render(<TransversalContextDashboard />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Historial — Preguntas de Contexto/ }));
    await settle();
    const reads = () =>
      (requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes('feature=context_responses')).length;
    expect(reads()).toBe(1);
    await setLook('nuevo');
    await settle();
    expect(reads()).toBe(1);
    expect(screen.getByRole('button', { name: /Historial — Preguntas de Contexto/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('the vías read once across a late look, and the vía dialog’s state survives it', async () => {
    resetFakes({ session: 'u-directivo', roles: DIRECTIVO }, 'clasico');
    render(<TransversalContextDashboard />);
    await settle();
    fireEvent.click(screen.getByTestId('via-assign-liderazgo'));
    await settle();
    fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-luis' } });
    await settle();
    await setLook('nuevo');
    await settle();
    expect((requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes('via-responsibles'))).toHaveLength(1);
    expect(screen.getByTestId('via-modal-select')).toHaveValue('p-luis');
  });
});
