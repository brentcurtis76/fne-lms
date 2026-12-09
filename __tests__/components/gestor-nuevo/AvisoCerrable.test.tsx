// @vitest-environment jsdom
/**
 * Release GC3, part A: `components/gestor-nuevo/AvisoCerrable.tsx`, the kit's notice with a close button.
 * The close button keeps the test id it is given and today's `title` «Cerrar» (its only name); the notice
 * keeps its test id, its tone and the role «status».
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AvisoCerrable from '@/components/gestor-nuevo/AvisoCerrable';

describe('AvisoCerrable', () => {
  it.each(['warning', 'success'] as const)('a %s notice with its words, its role and a close button', (tone) => {
    const onCerrar = vi.fn();
    render(
      <AvisoCerrable tone={tone} data-testid="aviso-inventado" cerrarTestId="aviso-inventado-dismiss" onCerrar={onCerrar}>
        <p>Texto inventado</p>
      </AvisoCerrable>
    );
    const notice = screen.getByTestId('aviso-inventado');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveAttribute('data-tone', tone);
    expect(notice).toHaveTextContent('Texto inventado');
    const close = screen.getByTestId('aviso-inventado-dismiss');
    expect(close.tagName).toBe('BUTTON');
    expect(close).toHaveAttribute('title', 'Cerrar');
    expect(close).toHaveAttribute('type', 'button');
    expect(close).not.toHaveAttribute('aria-label');
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBe(close);
    expect(notice).toContainElement(close);
    fireEvent.click(close);
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });
});
