// @vitest-environment jsdom
/**
 * Release GC3, part B: the percentage ring of «Plan de Migración»'s new view. The figure is printed exactly as
 * given; the arc is the share of the circle; the ring is hidden from screen readers; the current year is marked.
 */
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AnilloPorcentaje } from '@/components/gestor-nuevo/AnilloPorcentaje';

afterEach(cleanup);

const CIRCUMFERENCE = 2 * Math.PI * 32;

function arc(container: HTMLElement) {
  return container.querySelector('[data-part="arco"]');
}

describe('AnilloPorcentaje', () => {
  it.each([0, 1, 40, 50, 83, 100])('prints «%i%» and draws that share of the ring', (value) => {
    const { container, getByTestId } = render(<AnilloPorcentaje porcentaje={value} />);
    expect(getByTestId('anillo-porcentaje').textContent).toBe(`${value}%`);
    if (value === 0) {
      expect(arc(container)).toBeNull();
    } else {
      const [filled, total] = arc(container)!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
      expect(total).toBeCloseTo(CIRCUMFERENCE, 6);
      expect(filled / total).toBeCloseTo(value / 100, 6);
    }
  });

  it('a figure over 100 is printed as given; the arc stays a full ring', () => {
    const { container, getByTestId } = render(<AnilloPorcentaje porcentaje={130} />);
    expect(getByTestId('anillo-porcentaje').textContent).toBe('130%');
    const [filled, total] = arc(container)!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(filled).toBeCloseTo(total, 6);
  });

  it('the ring is hidden from screen readers, the figure is text; colours are token classes', () => {
    const { container } = render(<AnilloPorcentaje porcentaje={25} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('circle')!.getAttribute('class')).toBe('stroke-gray-200');
    expect(arc(container)!.getAttribute('class')).toBe('stroke-brand_accent');
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('marks the current year', () => {
    const { getByTestId, rerender } = render(<AnilloPorcentaje porcentaje={50} />);
    expect(getByTestId('anillo-porcentaje')).toHaveAttribute('data-actual', 'false');
    expect(getByTestId('anillo-porcentaje').className).not.toContain('ring-brand_accent');
    rerender(<AnilloPorcentaje porcentaje={50} actual />);
    expect(getByTestId('anillo-porcentaje')).toHaveAttribute('data-actual', 'true');
    expect(getByTestId('anillo-porcentaje').className).toContain('ring-brand_accent');
  });
});
