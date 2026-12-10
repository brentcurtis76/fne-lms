// @vitest-environment jsdom
/**
 * Release GC4, part A: the «Constructor de Registros» list asks for the same things, in the same order, in both
 * looks and when the look arrives late (gc4.md Part 3, `P.sameRequests`). The page's own requests are compared:
 * `auth.getSession`, every Supabase read with its chain, every `fetch` with its options, the router's pushes and
 * the toasts. The frame's own reads are excluded by construction (the frame is a marker that reads nothing,
 * D10). Each of the four answers to the two questions (delete yes/no, archive yes/no) gives the same requests in
 * both looks; in the new look `window.confirm` is never called (the kit's window asks), in today's it is, with
 * the same words. Every account and template is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch, fx, logText, reset, settle, type Scenario } from '../../helpers/gc3bFakes';
import {
  ADMIN_ID,
  T_DRAFT,
  T_LID,
  T_OLD,
  T_PUB,
  clickAction,
  clickText,
  flush,
  listaScenario,
  stubConfirm,
} from '../../helpers/gc4AFakes';
import { AuthHarness, account, auth } from '../../helpers/lookAuthHarness';

vi.mock('next/router', async () => ({ useRouter: (await import('../../helpers/gc3bFakes')).useFakeRouter }));
vi.mock('next/link', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeLink }));
vi.mock('@supabase/auth-helpers-react', async () => {
  const f = await import('../../helpers/gc3bFakes');
  const h = await import('../../helpers/lookAuthHarness');
  return { useSupabaseClient: () => f.client, useSessionContext: h.useSessionContext };
});
vi.mock('@/contexts/AuthContext', async () => ({ useAuth: (await import('../../helpers/lookAuthHarness')).useAuth }));
vi.mock('react-hot-toast', async () => {
  const f = await import('../../helpers/gc3bFakes');
  return { toast: f.toast, default: f.toast };
});
vi.mock('@/components/layout/MainLayout', async () => ({ default: (await import('../../helpers/gc3bFakes')).FakeMainLayout }));
vi.mock('@/components/layout/FunctionalPageHeader', async () => ({
  ResponsiveFunctionalPageHeader: (await import('../../helpers/gc4AFakes')).SearchingHeader,
}));

import { LookProvider } from '@/contexts/LookContext';
import AssessmentBuilderIndex from '@/pages/admin/assessment-builder/index';

const tree = () => (
  <AuthHarness>
    <LookProvider>
      <AssessmentBuilderIndex />
    </LookProvider>
  </AuthHarness>
);

type Look = 'nuevo' | 'clasico';
type Step = (look: Look) => Promise<void>;

/** The log without the browser's question (asked only in today's look; checked apart). */
const withoutQuestions = () =>
  logText()
    .split('\n')
    .filter((line) => !line.startsWith('{"window.confirm"'))
    .join('\n');

async function run(look: Look, scenario: Scenario, steps: Step[] = [], answers: boolean[] = []) {
  cleanup();
  reset(scenario);
  const confirmSpy = stubConfirm(answers);
  auth.startWith(account(ADMIN_ID, look));
  render(tree());
  await settle();
  for (const step of steps) await step(look);
  const result = { full: logText(), requests: withoutQuestions(), asked: confirmSpy.mock.calls.map((c) => c[0]) };
  cleanup();
  return result;
}

/** Answers the question in the look's own way: the kit's window in the new look (today's box is stubbed). */
const answer =
  (yes: boolean): Step =>
  async (look) => {
    if (look !== 'nuevo') return;
    fireEvent.click(screen.getByTestId(yes ? 'assessment-builder-confirm-confirm' : 'assessment-builder-confirm-cancel'));
    await flush();
  };
const action =
  (name: string, title: string): Step =>
  async () => {
    await clickAction(document.body, name, title);
  };
const text =
  (words: string): Step =>
  async () => {
    await clickText(document.body, words);
  };

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.removeAttribute('data-look');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const OPENING: Array<[string, () => Scenario]> = [
  ['an admin with templates', () => listaScenario()],
  ['a consultor', () => listaScenario({ roles: ['consultor'] })],
  ['neither admin nor consultor', () => listaScenario({ roles: ['docente'] })],
  ['no session (sent to /login)', () => listaScenario({ session: null })],
  ['the templates fail (toast)', () => listaScenario({ templates: { status: 500, body: { error: 'Error inventado' } } })],
];

const DELETE_Q = `¿Estás seguro de eliminar el template "${T_DRAFT.name}"? Esta acción no se puede deshacer.`;
const ARCHIVE_Q = `¿Estás seguro de archivar el template "${T_PUB.name}"? No podrá ser usado para nuevos registros.`;

const QUESTIONS: Array<[string, Step[], boolean, string]> = [
  ['delete a draft, «no»', [action(T_DRAFT.name, 'Eliminar'), answer(false)], false, DELETE_Q],
  ['delete a draft, «yes»', [action(T_DRAFT.name, 'Eliminar'), answer(true)], true, DELETE_Q],
  ['archive, «no»', [action(T_PUB.name, 'Archivar'), answer(false)], false, ARCHIVE_Q],
  ['archive, «yes»', [action(T_PUB.name, 'Archivar'), answer(true)], true, ARCHIVE_Q],
];

describe('«Constructor de Registros» list: the same requests in both looks', () => {
  it.each(OPENING)('on opening: %s', async (_name, scenario) => {
    const classic = await run('clasico', scenario());
    const nuevo = await run('nuevo', scenario());
    expect(classic.full.length).toBeGreaterThan(0);
    expect(nuevo.full).toBe(classic.full);
  });

  it.each(QUESTIONS)('%s: the same requests; the browser’s box only in today’s look', async (_name, steps, yes, question) => {
    const classic = await run('clasico', listaScenario(), steps, [yes]);
    const nuevo = await run('nuevo', listaScenario(), steps, [yes]);
    expect(classic.asked).toEqual([question]);
    expect(nuevo.asked).toEqual([]);
    expect(nuevo.full).toBe(nuevo.requests);
    expect(nuevo.requests).toBe(classic.requests);
    if (yes) expect(classic.requests).toMatch(/"method":"(DELETE|POST)"/);
    else expect(classic.requests).not.toMatch(/"method":"(DELETE|POST)"/);
  });

  it('the filters, the search and the archived tab: the same requests', async () => {
    const steps: Step[] = [
      async () => {
        const [status] = Array.from(document.querySelectorAll('select'));
        fireEvent.change(status, { target: { value: 'published' } });
        await flush();
      },
      text('Archivados'),
      action(T_OLD.name, 'Restaurar'),
    ];
    const classic = await run('clasico', listaScenario(), steps);
    const nuevo = await run('nuevo', listaScenario(), steps);
    expect(classic.full).toContain('archive?action=restore');
    expect(nuevo.full).toBe(classic.full);
  });

  it('the delete-with-data pop-up, «Cancelar» then confirmed: the same requests', async () => {
    const steps: Step[] = [
      text('Archivados'),
      action(T_OLD.name, 'Eliminar'),
      text('Cancelar'),
      action(T_OLD.name, 'Eliminar'),
      text('Eliminar Permanentemente'),
    ];
    const classic = await run('clasico', listaScenario(), steps);
    const nuevo = await run('nuevo', listaScenario(), steps);
    expect(classic.full).toContain('?confirm=true');
    expect(nuevo.full).toBe(classic.full);
  });

  it('the duplicate pop-up (a grade vía and a school-level vía): the same requests', async () => {
    const steps: Step[] = [
      action(T_PUB.name, 'Duplicar'),
      text('Cancelar'),
      action(T_LID.name, 'Duplicar'),
      text('Duplicar Template'),
    ];
    const classic = await run('clasico', listaScenario(), steps);
    const nuevo = await run('nuevo', listaScenario(), steps);
    expect(classic.full).toContain('/duplicate');
    expect(classic.full).toContain('"router.push":"/admin/assessment-builder/tpl-copia"');
    expect(nuevo.full).toBe(classic.full);
  });

  it('the look arrives late: the view swaps once, nothing is asked again, the frame stays mounted', async () => {
    const classic = await run('clasico', listaScenario());
    reset(listaScenario());
    auth.startWith(null);
    render(tree());
    await auth.signIn(ADMIN_ID);
    await settle();
    expect(screen.queryByTestId('constructor-lista-nuevo')).toBeNull();
    expect(logText()).toBe(classic.full);
    const mounts = fx.frameMounts;

    await auth.profileArrives(account(ADMIN_ID, 'nuevo'));
    await settle();

    expect(screen.getByTestId('constructor-lista-nuevo')).toBeInTheDocument();
    expect(logText()).toBe(classic.full);
    expect(fx.frameMounts).toBe(mounts);
    expect(document.querySelectorAll('[data-marker="MainLayout"]')).toHaveLength(1);
  });
});
