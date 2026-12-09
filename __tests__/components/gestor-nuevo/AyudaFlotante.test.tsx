// @vitest-environment jsdom
/**
 * Release GC3, part A: `components/gestor-nuevo/AyudaFlotante.tsx`, the help bubble of the completion badge
 * in the new look. Drawn only while open; no role and no name of its own; token classes only.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AyudaFlotante from '@/components/gestor-nuevo/AyudaFlotante';

describe('AyudaFlotante', () => {
  it('draws nothing while closed', () => {
    const { container } = render(
      <span className="relative">
        <AyudaFlotante abierta={false}>Texto inventado</AyudaFlotante>
      </span>
    );
    expect(container.querySelector('[data-testid="ayuda-flotante"]')).toBeNull();
    expect(screen.queryByText('Texto inventado')).toBeNull();
  });

  it('while open draws its words above its holder, with no role or name of its own', () => {
    render(
      <span className="relative" role="status" aria-label="Completado por Persona Inventada">
        <AyudaFlotante abierta>
          <span className="block">Línea uno.</span>
          <span className="block">Línea dos.</span>
        </AyudaFlotante>
      </span>
    );
    const bubble = screen.getByTestId('ayuda-flotante');
    expect(bubble).toHaveTextContent('Línea uno.Línea dos.');
    expect(bubble).not.toHaveAttribute('role');
    expect(bubble.getAttributeNames().filter((n) => n.startsWith('aria-'))).toEqual([]);
    expect(bubble.className).toContain('absolute');
    expect(bubble.className).toContain('bottom-full');
    expect(bubble.className).toContain('bg-brand_primary');
    expect(bubble.className).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(screen.getByRole('status', { name: 'Completado por Persona Inventada' })).toContainElement(bubble);
  });
});
