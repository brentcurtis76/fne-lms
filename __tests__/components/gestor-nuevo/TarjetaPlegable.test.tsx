// @vitest-environment jsdom
/**
 * Release GC3, part C: the collapsible card of the new results view. Its head is one button that calls the
 * caller's toggle; its body is drawn only while open; it adds no `aria-expanded` and no name (gc3.md 7.6).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { TarjetaPlegable } from '@/components/gestor-nuevo/TarjetaPlegable';

describe('TarjetaPlegable', () => {
  it('closed: the head is one plain button, the body is not drawn; a click asks the caller', () => {
    const onAlternar = vi.fn();
    render(
      <TarjetaPlegable abierta={false} onAlternar={onAlternar} cabecera={<h4>Cabeza inventada</h4>}>
        <p>Cuerpo inventado</p>
      </TarjetaPlegable>
    );
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveTextContent('Cabeza inventada');
    expect(button.getAttribute('aria-expanded')).toBeNull();
    expect(button.getAttribute('aria-label')).toBeNull();
    expect(button.getAttribute('aria-controls')).toBeNull();
    expect(screen.queryByText('Cuerpo inventado')).toBeNull();
    fireEvent.click(button);
    expect(onAlternar).toHaveBeenCalledTimes(1);
  });

  it('open: the body is drawn under the head; it closes only when the caller says so', () => {
    const onAlternar = vi.fn();
    const { rerender } = render(
      <TarjetaPlegable abierta onAlternar={onAlternar} cabecera={<h4>Cabeza inventada</h4>}>
        <p>Cuerpo inventado</p>
      </TarjetaPlegable>
    );
    expect(screen.getByText('Cuerpo inventado')).toBeInTheDocument();
    expect(screen.getByRole('button')).not.toContainElement(screen.getByText('Cuerpo inventado'));
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Cuerpo inventado')).toBeInTheDocument();
    rerender(
      <TarjetaPlegable abierta={false} onAlternar={onAlternar} cabecera={<h4>Cabeza inventada</h4>}>
        <p>Cuerpo inventado</p>
      </TarjetaPlegable>
    );
    expect(screen.queryByText('Cuerpo inventado')).toBeNull();
  });
});
