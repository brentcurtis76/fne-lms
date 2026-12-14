// @vitest-environment jsdom
/**
 * Release GC3, part A (redesign, Gestor de Cambio): the three school pieces (`components/school/
 * {ChangeHistorySection,CompletionStatusBadge,ViaResponsiblesSection}.tsx`).
 *
 * «classic, pinned»: today's markup of each piece in each of its states, and what it asked for, pinned
 * BEFORE the new look's return is added (`__tests__/helpers/pin.ts`; GC3A_PIECES_CLASICO_SHOW / _OUT /
 * _ACCEPT as there), drawn under today's look.
 *
 * «same requests»: every pinned case run in both looks asks for the same things in the same order.
 * The other blocks: one case per key of gc3.md Part 2 (CH-1 to CH-5, CS-1, CS-2, VR-1 to VR-5) in the new
 * look. The look is set by hand (`useLook` answered by the fakes); the real provider is the page's tests'.
 *
 * Every person, school and address below is invented.
 */
import React from 'react';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makePin, serialise } from '../../helpers/pin';
import {
  HISTORY,
  SCHOOL_ID,
  VIAS,
  fakeFetch,
  fakes,
  release,
  requestsOf,
  resetFakes,
  settle,
  stableIds,
  tick,
  type Scenario,
} from '../../helpers/gc3aFakes';

vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3aFakes')).useFakeLook }));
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

async function runCase(c: PieceCase, look: 'clasico' | 'nuevo') {
  cleanup();
  resetFakes({ session: 'u-inventado', roles: [], fetch: c.fetch }, look);
  render(c.draw());
  await settle();
  for (const [, run] of c.steps) {
    // eslint-disable-next-line no-await-in-loop
    await run();
  }
  const log = fakes.log;
  cleanup();
  return log;
}

describe('same requests in both looks', () => {
  for (const c of PIECE_CASES) {
    it(c.name, async () => {
      const clasico = await runCase(c, 'clasico');
      const nuevo = await runCase(c, 'nuevo');
      expect(nuevo).toEqual(clasico);
    });
  }
});

const nuevo = (scenarioFetch?: Scenario['fetch']) => resetFakes({ session: 'u-inventado', roles: [], fetch: scenarioFetch }, 'nuevo');
const historyRequests = () => (requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes('change-history')).map((r) => r.fetch);

describe('ChangeHistorySection, new look', () => {
  it('CH-1: closed, the kit card, the title, nothing read', async () => {
    nuevo();
    const { container } = render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" />);
    await settle();
    const toggle = screen.getByRole('button', { name: 'Historial — Contexto Estructural' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.firstElementChild?.className).toContain('nuevo:border');
    expect(screen.queryByText('No hay cambios registrados aún')).toBeNull();
    expect(historyRequests()).toEqual([]);
  });

  it('CH-2: open while reading: three skeleton rows, no total yet', async () => {
    nuevo({ 'GET /api/school/change-history': { hold: 'h', body: HISTORY } });
    const { container } = render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="migration_plan" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Historial — Plan de Migración/ }));
    await settle();
    expect(screen.getByRole('button', { name: /Historial — Plan de Migración/ })).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('[data-kit="skeleton"]')).toHaveLength(9);
    expect(historyRequests()).toEqual(['GET /api/school/change-history?school_id=42&feature=migration_plan&limit=10&offset=0']);
    await release('h');
    expect(container.querySelectorAll('[data-kit="skeleton"]')).toHaveLength(0);
  });

  it('CH-3: a failed read says so', async () => {
    nuevo({ 'GET /api/school/change-history': 'reject' });
    render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="context_responses" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Historial — Preguntas de Contexto/ }));
    await settle();
    expect(screen.getByText('Error al cargar el historial. Intente de nuevo.')).toBeInTheDocument();
  });

  it('CH-4: nothing recorded', async () => {
    nuevo({ 'GET /api/school/change-history': { body: { history: [], total: 0 } } });
    render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" title="Título inventado" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Título inventado' }));
    await settle();
    expect(screen.getByText('No hay cambios registrados aún')).toBeInTheDocument();
  });

  it('CH-5: rows, the total as a Count, «Ver más» then «Cargando...», no second read on reopening', async () => {
    nuevo({ 'GET /api/school/change-history?school_id=42&feature=transversal_context&limit=10&offset=2': { hold: 'more', body: { history: [], total: 3 } } });
    render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" fieldLabels={{ total_students: 'Total de estudiantes' }} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Historial — Contexto Estructural/ }));
    await settle();
    const toggle = screen.getByRole('button', { name: /Historial — Contexto Estructural/ });
    expect(within(toggle).getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Directiva Inventada')).toBeInTheDocument();
    expect(screen.getByText('hace 1 día')).toBeInTheDocument();
    expect(screen.getByText('Actualización')).toBeInTheDocument();
    expect(screen.getByText('Registro inicial')).toBeInTheDocument();
    expect(screen.getByText('Total de estudiantes')).toBeInTheDocument();
    expect(screen.getByText('1200')).toHaveClass('line-through');
    expect(screen.getByText('kinder, 3_basico')).toBeInTheDocument();
    expect(screen.getByText('campo_raro')).toBeInTheDocument();
    expect(screen.getByText('Sí')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver más' }));
    await settle();
    expect(screen.getByRole('button', { name: 'Cargando...' })).toBeDisabled();
    await release('more');
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeEnabled();
    fireEvent.click(toggle);
    await settle();
    fireEvent.click(toggle);
    await settle();
    expect(historyRequests()).toEqual([
      'GET /api/school/change-history?school_id=42&feature=transversal_context&limit=10&offset=0',
      'GET /api/school/change-history?school_id=42&feature=transversal_context&limit=10&offset=2',
    ]);
  });
});

describe('CompletionStatusBadge, new look', () => {
  it('CS-1: «Pendiente», a warning badge', async () => {
    nuevo();
    render(<CompletionStatusBadge isCompleted={false} />);
    const badge = screen.getByText('Pendiente');
    expect(badge).toHaveAttribute('data-tone', 'warning');
    expect(badge).not.toHaveAttribute('role');
  });

  it('CS-2: «Completado», a success badge with today’s role, focus, name and help lines', async () => {
    nuevo();
    render(
      <CompletionStatusBadge
        isCompleted
        completedByName="Directiva Inventada"
        completedAt="2026-03-01T12:00:00Z"
        lastUpdatedByName="Director Ficticio"
        lastUpdatedAt="2026-03-05T12:00:00Z"
      />
    );
    const badge = screen.getByRole('status', { name: 'Completado por Directiva Inventada' });
    expect(badge).toHaveAttribute('data-tone', 'success');
    expect(badge).toHaveAttribute('tabindex', '0');
    expect(badge).toHaveTextContent('Completado');
    expect(screen.queryByTestId('ayuda-flotante')).toBeNull();
    fireEvent.mouseEnter(badge);
    expect(screen.getByTestId('ayuda-flotante')).toHaveTextContent('Completado por Directiva Inventada el 1 de marzo de 2026.');
    expect(screen.getByTestId('ayuda-flotante')).toHaveTextContent('Última modificación por Director Ficticio el 5 de marzo de 2026.');
    fireEvent.mouseLeave(badge);
    expect(screen.queryByTestId('ayuda-flotante')).toBeNull();
    fireEvent.focus(badge);
    expect(screen.getByTestId('ayuda-flotante')).toBeInTheDocument();
    fireEvent.blur(badge);
    expect(screen.queryByTestId('ayuda-flotante')).toBeNull();
  });

  it('CS-2: nobody named, no help bubble; the name without a person', async () => {
    nuevo();
    render(<CompletionStatusBadge isCompleted />);
    const badge = screen.getByRole('status', { name: 'Completado' });
    fireEvent.mouseEnter(badge);
    expect(screen.queryByTestId('ayuda-flotante')).toBeNull();
  });
});

describe('ViaResponsiblesSection, new look', () => {
  it('VR-1: loading, a spinner in a card', async () => {
    nuevo({ 'GET /api/school/transversal-context/via-responsibles': 'pending' });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
  });

  it('VR-2: the read fails', async () => {
    nuevo({ 'GET /api/school/transversal-context/via-responsibles': { status: 500, body: { error: 'Lectura inventada fallida' } } });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    expect(screen.getByTestId('via-responsibles-error')).toHaveTextContent('Lectura inventada fallida');
    expect(screen.getByTestId('via-responsibles-error')).not.toHaveAttribute('role');
  });

  it('VR-5: rows; nothing when there is no vía', async () => {
    nuevo();
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    expect(screen.getByText('Registros del equipo directivo')).toBeInTheDocument();
    expect(screen.getByTestId('via-row-liderazgo')).toHaveTextContent('Sin responsable asignado');
    expect(screen.getByTestId('via-row-liderazgo')).toHaveTextContent('1 plantilla publicada');
    expect(screen.getByTestId('via-row-proposito')).toHaveTextContent('Persona Inventada · persona@ejemplo.invalid');
    expect(screen.getByTestId('via-pending-proposito')).toHaveTextContent('· 1 pendiente de entregar');
    expect(screen.getByTestId('via-assign-liderazgo')).toHaveTextContent('Asignar');
    expect(screen.getByTestId('via-resend-proposito')).toHaveTextContent('Reenviar');
    expect(screen.getByTestId('via-replace-proposito')).toHaveTextContent('Reemplazar');
    cleanup();
    nuevo({ 'GET /api/school/transversal-context/via-responsibles': { body: { vias: [], candidates: [], canWrite: true } } });
    const { container } = render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    expect(container.innerHTML).toBe('');
  });

  it('VR-5: read-only rows have no actions', async () => {
    nuevo({ 'GET /api/school/transversal-context/via-responsibles': { body: { ...VIAS, canWrite: false } } });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    expect(screen.getByTestId('via-row-liderazgo')).toBeInTheDocument();
    expect(screen.queryByTestId('via-assign-liderazgo')).toBeNull();
    expect(screen.queryByTestId('via-resend-proposito')).toBeNull();
  });

  it('VR-5 and VR-4: the kit dialog assigns; a refusal shows inside it, then outside it once closed', async () => {
    nuevo({
      'POST /api/school/transversal-context/via-responsibles': [
        { status: 409, body: { error: 'Ya comenzaron registros', templates: ['PRO Uno'] } },
        { body: { mode: 'assigned', details: [{ templateName: 'LID Equipo', outcome: 'created' }] } },
      ],
    });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    fireEvent.click(screen.getByTestId('via-assign-liderazgo'));
    await settle();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-testid', 'via-modal');
    expect(dialog).toHaveTextContent('Asignar responsable · Liderazgo');
    expect(dialog).toHaveTextContent('Elija a la persona del equipo directivo que responderá los registros de esta vía.');
    const select = screen.getByLabelText('Persona del equipo directivo');
    expect(select).toHaveAttribute('id', 'via-modal-select');
    expect(screen.getByTestId('via-modal-confirm')).toBeDisabled();
    fireEvent.change(select, { target: { value: 'p-luis' } });
    await settle();
    fireEvent.click(screen.getByTestId('via-modal-confirm'));
    await settle();
    expect(screen.getByTestId('via-modal-error')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('via-modal-error')).toHaveTextContent('Ya comenzaron registros (PRO Uno)');
    expect(screen.queryByTestId('via-responsibles-action-error')).toBeNull();
    fireEvent.click(screen.getByTestId('via-modal-close'));
    await settle();
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('via-responsibles-action-error')).toHaveTextContent('Ya comenzaron registros (PRO Uno)');
    fireEvent.click(screen.getByTestId('via-assign-liderazgo'));
    await settle();
    fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-ana' } });
    await settle();
    fireEvent.click(screen.getByTestId('via-modal-confirm'));
    await settle();
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('via-responsibles-notice')).toHaveTextContent('Liderazgo: Responsable asignado. LID Equipo: creado');
    expect((requestsOf(fakes.log) as Array<{ fetch?: string; body?: string }>).filter((r) => r.fetch?.startsWith('POST')).map((r) => JSON.parse(r.body!))).toEqual([
      { school_id: 42, area: 'liderazgo', user_id: 'p-luis', mode: 'assign' },
      { school_id: 42, area: 'liderazgo', user_id: 'p-ana', mode: 'assign' },
    ]);
  });

  it('VR-3: the notice closes with «Cerrar»', async () => {
    nuevo({ 'POST /api/school/transversal-context/via-responsibles': { body: { mode: 'resent', details: [] } } });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    fireEvent.click(screen.getByTestId('via-resend-proposito'));
    await settle();
    expect(screen.getByTestId('via-responsibles-notice')).toHaveTextContent('Propósito: Registros reenviados. No hay plantillas publicadas en esta vía todavía.');
    fireEvent.click(within(screen.getByTestId('via-responsibles-notice')).getByRole('button', { name: 'Cerrar' }));
    await settle();
    expect(screen.queryByTestId('via-responsibles-notice')).toBeNull();
  });

  it('VR-5: replacing with nobody else, closed by «Cancelar»; the focus goes back to the button that opened it', async () => {
    nuevo({ 'GET /api/school/transversal-context/via-responsibles': { body: { ...VIAS, candidates: [VIAS.candidates[0]] } } });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    fireEvent.click(screen.getByTestId('via-replace-proposito'));
    await settle();
    expect(screen.getByRole('dialog')).toHaveTextContent('Reemplazar responsable · Propósito');
    expect(screen.getByText('No hay otras personas activas en el equipo directivo de esta escuela.')).toBeInTheDocument();
    expect(screen.getByText('Solo es posible mientras la persona actual no haya comenzado ningún registro de esta vía.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await settle();
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('via-replace-proposito'));
  });

  it('VR-5: while saving, Escape and «Cancelar» do not close; «Guardando…»', async () => {
    nuevo({ 'POST /api/school/transversal-context/via-responsibles': { hold: 'post', body: { mode: 'replaced', details: [] } } });
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    fireEvent.click(screen.getByTestId('via-replace-proposito'));
    await settle();
    fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-luis' } });
    await settle();
    fireEvent.click(screen.getByTestId('via-modal-confirm'));
    await settle();
    expect(screen.getByTestId('via-modal-confirm')).toHaveTextContent('Guardando…');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await settle();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await release('post');
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('via-responsibles-notice')).toHaveTextContent('Propósito: Responsable reemplazado.');
  });
});
