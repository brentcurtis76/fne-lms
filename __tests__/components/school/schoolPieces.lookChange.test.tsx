// @vitest-environment jsdom
/**
 * Release GC3, part A, send-back 1 (redesign, Gestor de Cambio): the three kept school pieces keep their
 * ELEMENTS when the look changes under them (a late profile, scenario decision D3). For each piece, in both
 * directions: the root, the history's toggle (and «Ver más»), the vía buttons that open the dialog, and the
 * completion badge are the same DOM elements before and after; the focus on them survives; the open state
 * survives and nothing is read again; the vía dialog still gives the focus back to the button that opened it.
 * Going there and back gives today's markup again, byte for byte; the new look's comes back with the same
 * elements, attributes and texts (an attribute the new look adds to a kept element, as `type` or `data-tone`,
 * comes at the end of the element's list when the look arrives late: the same attributes, in another order).
 *
 * The look is set by hand (`useLook` answered by the fakes, `setLook` as a late profile). Every person and
 * school below is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHOOL_ID, fakeFetch, fakes, requestsOf, resetFakes, setLook, settle, tick } from '../../helpers/gc3aFakes';

vi.mock('@/contexts/LookContext', async () => ({ useLook: (await import('../../helpers/gc3aFakes')).useFakeLook }));
import ChangeHistorySection from '@/components/school/ChangeHistorySection';
import CompletionStatusBadge from '@/components/school/CompletionStatusBadge';
import ViaResponsiblesSection from '@/components/school/ViaResponsiblesSection';

type Look = 'clasico' | 'nuevo';
const OTHER: Record<Look, Look> = { clasico: 'nuevo', nuevo: 'clasico' };
const DIRECTIONS: Array<[string, Look]> = [
  ['today’s look → the new look → today’s look', 'clasico'],
  ['the new look → today’s look → the new look', 'nuevo'],
];

beforeEach(() => {
  // What an earlier test file left on the body (a pop-up's scroll lock) is not this page's.
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-06T12:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Before the look changes: what «the same markup» will mean on coming back to `first`. */
function markupOf(container: HTMLElement, first: Look) {
  const html = container.innerHTML;
  const copy = container.cloneNode(true);
  return {
    cameBack: () => {
      if (first === 'clasico') expect(container.innerHTML).toBe(html);
      else expect(container.isEqualNode(copy)).toBe(true);
    },
  };
}

const reads = (part: string) =>
  (requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.includes(part)).map((r) => r.fetch);
const CT = /Historial — Contexto Estructural/;

describe('ChangeHistorySection keeps its elements when the look changes', () => {
  it.each(DIRECTIONS)('%s: the root and the open toggle are the same, the focus stays, read once', async (_name, first) => {
    resetFakes({ session: 'u-inventado', roles: [] }, first);
    const { container } = render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" />);
    await settle();
    const root = container.firstElementChild;
    const toggle = screen.getByRole('button', { name: CT });
    toggle.focus();
    fireEvent.click(toggle);
    await settle();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Directiva Inventada')).toBeInTheDocument();
    const before = markupOf(container, first);
    const rootClass = root?.getAttribute('class');

    await setLook(OTHER[first]);
    await settle();
    expect(container.firstElementChild).toBe(root);
    expect(root?.getAttribute('class')).not.toBe(rootClass);
    expect(screen.getByRole('button', { name: CT })).toBe(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(toggle);
    expect(screen.getByText('Directiva Inventada')).toBeInTheDocument();

    await setLook(first);
    await settle();
    expect(container.firstElementChild).toBe(root);
    expect(screen.getByRole('button', { name: CT })).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    before.cameBack();
    expect(reads('change-history')).toEqual(['GET /api/school/change-history?school_id=42&feature=transversal_context&limit=10&offset=0']);
  });

  it.each(DIRECTIONS)('%s: «Ver más» is the same element and keeps the focus', async (_name, first) => {
    resetFakes({ session: 'u-inventado', roles: [] }, first);
    render(<ChangeHistorySection schoolId={SCHOOL_ID} feature="transversal_context" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: CT }));
    await settle();
    const more = screen.getByRole('button', { name: 'Ver más' });
    more.focus();

    await setLook(OTHER[first]);
    await settle();
    expect(screen.getByRole('button', { name: 'Ver más' })).toBe(more);
    expect(document.activeElement).toBe(more);
    expect(more.getAttribute('type')).toBe(OTHER[first] === 'nuevo' ? 'button' : null);

    await setLook(first);
    await settle();
    expect(screen.getByRole('button', { name: 'Ver más' })).toBe(more);
    expect(document.activeElement).toBe(more);
  });
});

describe('ViaResponsiblesSection keeps its elements when the look changes', () => {
  it.each(DIRECTIONS)('%s: the root, the rows’ buttons and the focus on them survive; the markup comes back', async (_name, first) => {
    resetFakes({ session: 'u-inventado', roles: [] }, first);
    const { container } = render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    const root = screen.getByTestId('via-responsibles-section');
    const assign = screen.getByTestId('via-assign-liderazgo');
    const resend = screen.getByTestId('via-resend-proposito');
    const replace = screen.getByTestId('via-replace-proposito');
    replace.focus();
    const html = container.innerHTML;
    const before = markupOf(container, first);

    await setLook(OTHER[first]);
    await settle();
    expect(screen.getByTestId('via-responsibles-section')).toBe(root);
    expect(screen.getByTestId('via-assign-liderazgo')).toBe(assign);
    expect(screen.getByTestId('via-resend-proposito')).toBe(resend);
    expect(screen.getByTestId('via-replace-proposito')).toBe(replace);
    expect(document.activeElement).toBe(replace);
    expect(container.innerHTML).not.toBe(html);

    await setLook(first);
    await settle();
    expect(screen.getByTestId('via-responsibles-section')).toBe(root);
    expect(screen.getByTestId('via-replace-proposito')).toBe(replace);
    expect(document.activeElement).toBe(replace);
    before.cameBack();
    expect(reads('via-responsibles')).toHaveLength(1);
  });

  it.each([
    ['opened in today’s look, closed in the new look', 'clasico' as Look],
    ['opened in the new look, closed in today’s look', 'nuevo' as Look],
  ])('the dialog %s: still open with its choice, and the focus goes back to the same button', async (_name, first) => {
    resetFakes({ session: 'u-inventado', roles: [] }, first);
    render(<ViaResponsiblesSection schoolId={SCHOOL_ID} />);
    await settle();
    const trigger = screen.getByTestId('via-replace-proposito');
    trigger.focus();
    fireEvent.click(trigger);
    await settle();
    expect(screen.getByRole('dialog')).toHaveTextContent('Reemplazar responsable · Propósito');
    fireEvent.change(screen.getByTestId('via-modal-select'), { target: { value: 'p-luis' } });
    await settle();

    await setLook(OTHER[first]);
    await settle();
    expect(screen.getByRole('dialog')).toHaveTextContent('Reemplazar responsable · Propósito');
    expect(screen.getByTestId('via-modal-select')).toHaveValue('p-luis');
    expect(screen.getByTestId('via-replace-proposito')).toBe(trigger);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await settle();
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('via-replace-proposito')).toBe(trigger);
    expect(document.activeElement).toBe(trigger);
    expect((requestsOf(fakes.log) as Array<{ fetch?: string }>).filter((r) => r.fetch?.startsWith('POST'))).toEqual([]);
  });
});

describe('CompletionStatusBadge keeps its element when the look changes', () => {
  it.each(DIRECTIONS)('%s: the focused badge is the same, its help stays open', async (_name, first) => {
    resetFakes({ session: 'u-inventado', roles: [] }, first);
    const { container } = render(
      <CompletionStatusBadge isCompleted completedByName="Directiva Inventada" completedAt="2026-03-01T12:00:00Z" />
    );
    const badge = screen.getByRole('status', { name: 'Completado por Directiva Inventada' });
    badge.focus();
    await settle(1);
    expect(badge).toHaveTextContent('Completado por Directiva Inventada el 1 de marzo de 2026.');
    const before = markupOf(container, first);

    await setLook(OTHER[first]);
    await settle(1);
    expect(screen.getByRole('status', { name: 'Completado por Directiva Inventada' })).toBe(badge);
    expect(document.activeElement).toBe(badge);
    expect(badge).toHaveTextContent('Completado por Directiva Inventada el 1 de marzo de 2026.');
    expect(badge.hasAttribute('data-tone')).toBe(OTHER[first] === 'nuevo');

    await setLook(first);
    await settle(1);
    expect(screen.getByRole('status', { name: 'Completado por Directiva Inventada' })).toBe(badge);
    expect(document.activeElement).toBe(badge);
    before.cameBack();
  });
});
