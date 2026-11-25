// @vitest-environment jsdom
/**
 * Release GC2, U8: the shared level mark of the new look fills 0 to 4 bars and prints the name only when given.
 * No title, no accessible name (gc2.md N3, N4).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NivelMarca } from '@/components/gestor-nuevo/NivelMarca';

function filled(container: HTMLElement) {
  return Array.from(container.querySelectorAll('i')).map((i) => i.getAttribute('data-on'));
}

describe('NivelMarca', () => {
  it.each([0, 1, 2, 3, 4])('level %i fills that many of the four bars', (nivel) => {
    const { container } = render(<NivelMarca nivel={nivel} />);
    const bars = filled(container);
    expect(bars).toHaveLength(4);
    expect(bars.filter((b) => b === 'true')).toHaveLength(nivel);
    expect(bars.slice(0, nivel).every((b) => b === 'true')).toBe(true);
  });

  it('prints the given name, and no text without one', () => {
    const { rerender } = render(<NivelMarca nivel={2} nombre="En Desarrollo" />);
    expect(screen.getByTestId('nivel-marca').textContent).toBe('En Desarrollo');
    rerender(<NivelMarca nivel={2} />);
    expect(screen.getByTestId('nivel-marca').textContent).toBe('');
  });

  it('has no title and no accessible name; the bars are hidden from assistive technology', () => {
    const { container } = render(<NivelMarca nivel={3} nombre="Avanzado" />);
    expect(container.querySelector('[title]')).toBeNull();
    expect(container.querySelector('[aria-label],[aria-labelledby],[role]')).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')?.querySelectorAll('i')).toHaveLength(4);
    expect(container.textContent).not.toMatch(/Nivel \d de 4/);
  });
});
