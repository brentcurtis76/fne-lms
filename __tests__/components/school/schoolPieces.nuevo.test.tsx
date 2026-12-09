// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): the three school pieces (`components/school/
 * {ChangeHistorySection,CompletionStatusBadge,ViaResponsiblesSection}.tsx`).
 *
 * «classic, pinned»: today's markup of each piece in each of its states, and what it asked for, pinned
 * BEFORE the new look's return is added (`__tests__/helpers/pin.ts`; GC3A_PIECES_CLASICO_SHOW / _OUT /
 * _ACCEPT as there). The look is not provided, so it counts as today's.
 *
 * Every person, school and address below is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import { HISTORY, SCHOOL_ID, VIAS, fakeFetch, fakes, release, resetFakes, settle, stableIds, tick, type Scenario } from '../../helpers/gc3aFakes';
import ChangeHistorySection from '@/components/school/ChangeHistorySection';
import CompletionStatusBadge from '@/components/school/CompletionStatusBadge';
import ViaResponsiblesSection from '@/components/school/ViaResponsiblesSection';

const HERE = dirname(fileURLToPath(import.meta.url));
const { pinned, digestsFileHolds } = makePin(join(HERE, 'schoolPieces.clasico.digests.json'), 'GC3A_PIECES_CLASICO');

beforeEach(() => {
  // What an earlier test file left on the body (a pop-up's scroll lock) is not this page's.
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

interface PieceCase {
  name: string;
  fetch?: Scenario['fetch'];
  draw: () => React.ReactElement;
  steps: Array<[string, () => Promise<void>]>;
}

const click = async (el: Element) => {
  fireEvent.click(el);
  await settle();
};
const CT = /Historial — Contexto Estructural/;

const PIECE_CASES: PieceCase[] = [
  {
    name: 'history: closed, opened while loading, its rows, more, closed',
    fetch: { 'GET /api/school/change-history?school_id=42&feature=transversal_context&limit=10&offset=0': { hold: 'first', body: HISTORY } },
    draw: () => <ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" fieldLabels={{ total_students: 'Total de estudiantes' }} />,
    steps: [
      ['open', () => click(screen.getByRole('button', { name: CT }))],
      ['the rows arrive', () => release('first')],
      ['more', () => click(screen.getByRole('button', { name: 'Ver más' }))],
      ['close', () => click(screen.getByRole('button', { name: CT }))],
      ['open again (no second read)', () => click(screen.getByRole('button', { name: CT }))],
    ],
  },
  {
    name: 'history: «Cargando...» while more load',
    fetch: { 'GET /api/school/change-history?school_id=42&feature=migration_plan&limit=10&offset=2': { hold: 'more', body: { history: [], total: 3 } } },
    draw: () => <ChangeHistorySection schoolId={SCHOOL_ID} feature="migration_plan" />,
    steps: [
      ['open', () => click(screen.getByRole('button', { name: /Historial — Plan de Migración/ }))],
      ['more', () => click(screen.getByRole('button', { name: 'Ver más' }))],
      ['the more arrive', () => release('more')],
    ],
  },
  {
    name: 'history: its read fails',
    fetch: { 'GET /api/school/change-history': 'reject' },
    draw: () => <ChangeHistorySection schoolId={SCHOOL_ID} feature="context_responses" title="Un título inventado" />,
    steps: [['open', () => click(screen.getByRole('button', { name: /Un título inventado/ }))]],
  },
  {
    name: 'history: nothing recorded (and a refused read)',
    fetch: { 'GET /api/school/change-history': { status: 403, body: {} } },
    draw: () => <ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" />,
    steps: [['open', () => click(screen.getByRole('button', { name: CT }))]],
  },
  {
    name: 'completion: pending',
    draw: () => <CompletionStatusBadge isCompleted={false} completedByName="Directiva Inventada" />,
    steps: [],
  },
  {
    name: 'completion: done, its tooltip by pointer and by keyboard',
    draw: () => (
      <CompletionStatusBadge
        isCompleted
        completedByName="Directiva Inventada"
        completedAt="2026-03-01T12:00:00Z"
        lastUpdatedByName="Director Ficticio"
        lastUpdatedAt="2026-03-05T12:00:00Z"
      />
    ),
    steps: [
      ['pointer over', async () => { fireEvent.mouseEnter(screen.getByRole('status')); await settle(1); }],
      ['pointer away', async () => { fireEvent.mouseLeave(screen.getByRole('status')); await settle(1); }],
      ['focus', async () => { fireEvent.focus(screen.getByRole('status')); await settle(1); }],
      ['blur', async () => { fireEvent.blur(screen.getByRole('status')); await settle(1); }],
    ],
  },
  {
    name: 'completion: done, only the last change named',
    draw: () => <CompletionStatusBadge isCompleted lastUpdatedByName="Director Ficticio" lastUpdatedAt="2026-03-05T12:00:00Z" />,
    steps: [['pointer over', async () => { fireEvent.mouseEnter(screen.getByRole('status')); await settle(1); }]],
  },
  {
    name: 'completion: done, nobody named (no tooltip)',
    draw: () => <CompletionStatusBadge isCompleted />,
    steps: [['pointer over', async () => { fireEvent.mouseEnter(screen.getByRole('status')); await settle(1); }]],
  },
  {
    name: 'vías: loading, then its rows',
    fetch: { 'GET /api/school/transversal-context/via-responsibles': { hold: 'vias', body: VIAS } },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [['the rows arrive', () => release('vias')]],
  },
  {
    name: 'vías: read-only rows',
    fetch: { 'GET /api/school/transversal-context/via-responsibles': { body: { ...VIAS, canWrite: false } } },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [],
  },
  {
    name: 'vías: no vía (nothing drawn)',
    fetch: { 'GET /api/school/transversal-context/via-responsibles': { body: { vias: [], candidates: [], canWrite: true } } },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [],
  },
  {
    name: 'vías: the read fails',
    fetch: { 'GET /api/school/transversal-context/via-responsibles': 'reject' },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [],
  },
  {
    name: 'vías: assign through the dialog, saving, done',
    fetch: { 'POST /api/school/transversal-context/via-responsibles': { hold: 'post', body: { mode: 'assigned', details: [{ templateName: 'LID Equipo', outcome: 'created' }] } } },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [
      ['open', () => click(screen.getByTestId('via-assign-liderazgo'))],
      ['choose', async () => { fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-luis' } }); await settle(); }],
      ['confirm', () => click(screen.getByTestId('via-modal-confirm'))],
      ['Escape while saving does nothing', async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); await settle(); }],
      ['the answer arrives', async () => { await release('post'); await tick(); }],
    ],
  },
  {
    name: 'vías: a refusal inside the dialog, then outside it',
    fetch: { 'POST /api/school/transversal-context/via-responsibles': { status: 409, body: { error: 'Ya comenzaron registros', templates: ['PRO Uno', 'PRO Dos'] } } },
    draw: () => <ViaResponsiblesSection schoolId={SCHOOL_ID} />,
    steps: [
      ['open «Reemplazar»', () => click(screen.getByTestId('via-replace-proposito'))],
      ['choose and confirm', async () => {
        fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-luis' } });
        await settle();
        await click(screen.getByTestId('via-modal-confirm'));
      }],
      ['close by the X', async () => { await click(screen.getByTestId('via-modal-close')); await tick(); }],
      ['resend, refused', () => click(screen.getByTestId('via-resend-proposito'))],
    ],
  },
];

describe('classic, pinned', () => {
  for (const c of PIECE_CASES) {
    pinned(c.name, async () => {
      resetFakes({ session: 'u-inventado', roles: [], fetch: c.fetch });
      render(c.draw());
      await settle();
      const stages: string[] = [];
      let seen = 0;
      const stage = (label: string) => {
        stages.push(stableIds(`── ${label}\n${serialise(document.body)}\n${JSON.stringify(fakes.log.slice(seen), null, 1)}`));
        seen = fakes.log.length;
      };
      stage('first drawing');
      for (const [label, run] of c.steps) {
        // eslint-disable-next-line no-await-in-loop
        await run();
        stage(label);
      }
      return stages;
    });
  }
  digestsFileHolds(PIECE_CASES.length);
});
