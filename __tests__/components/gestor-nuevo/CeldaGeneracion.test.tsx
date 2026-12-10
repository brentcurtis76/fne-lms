// @vitest-environment jsdom
/**
 * Release GC3, part B: the two-state cell of «Matriz de Migración» in the new look. Its text, `disabled` and
 * `title` follow today's expressions for every combination of locked grade, write right and generation; a click
 * calls the page's handler only when it is enabled.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CeldaGeneracion } from '@/components/gestor-nuevo/CeldaGeneracion';

afterEach(cleanup);

/** Today's expressions (`pages/school/migration-plan/index.tsx`, the cell's button). */
const today = (isLocked: boolean, canWritePlan: boolean, isGT: boolean) => ({
  disabled: isLocked || !canWritePlan,
  title: isLocked ? 'Este nivel es siempre GT' : !canWritePlan ? 'Solo lectura' : `Clic para cambiar a ${isGT ? 'GI' : 'GT'}`,
});

describe('CeldaGeneracion', () => {
  const combos: Array<[boolean, boolean, 'GT' | 'GI']> = [];
  for (const isLocked of [true, false]) for (const canWritePlan of [true, false]) for (const g of ['GT', 'GI'] as const) combos.push([isLocked, canWritePlan, g]);

  it.each(combos)('locked %s, may write %s, %s: today’s text, title and disabled', (isLocked, canWritePlan, genType) => {
    const onClick = vi.fn();
    render(<CeldaGeneracion genType={genType} isLocked={isLocked} canWritePlan={canWritePlan} onClick={onClick} />);
    const cell = screen.getByRole('button');
    const expected = today(isLocked, canWritePlan, genType === 'GT');
    expect(cell.textContent).toBe(genType);
    expect(cell).toHaveAttribute('title', expected.title);
    if (expected.disabled) expect(cell).toBeDisabled();
    else expect(cell).not.toBeDisabled();
    fireEvent.click(cell);
    expect(onClick).toHaveBeenCalledTimes(expected.disabled ? 0 : 1);
    expect(cell).not.toHaveAttribute('aria-label');
  });

  it('GT is filled with the accent, GI dashed and neutral', () => {
    const { rerender } = render(<CeldaGeneracion genType="GT" isLocked={false} canWritePlan onClick={() => {}} />);
    expect(screen.getByRole('button').className).toContain('bg-brand_accent');
    expect(screen.getByRole('button').className).not.toContain('border-dashed');
    rerender(<CeldaGeneracion genType="GI" isLocked={false} canWritePlan onClick={() => {}} />);
    expect(screen.getByRole('button').className).toContain('border-dashed');
    expect(screen.getByRole('button').className).not.toContain('bg-brand_accent');
  });
});
