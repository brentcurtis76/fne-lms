// @vitest-environment jsdom
/**
 * Diseño 2027, release 4 (R4-U7 point 1 and 3): after a refused send the first refusal is scrolled into view and gets
 * the focus (or its field does), in the pop-ups and inline forms; the condición-alert pop-up fills the phone screen
 * like the others. jsdom draws nothing, so the scroll is seen as the call on the element. Invented data.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../formulario/PersonaCondicion', () => ({
  default: ({ label }: { label: React.ReactNode }) => <div>{label}</div>,
}));

import { AvisarCondicion } from '../renegociacion/AlertaCondicion';
import RenegociarPromesa from '../renegociacion/RenegociarPromesa';
import AvanceFormulario from '../seguimiento/AvanceFormulario';
import { DeclararCumplimiento } from '../cierre/DeclararCumplimiento';
import { Reconocimientos } from '../cierre/Reconocimientos';
import { VENTANA_TELEFONO, mostrarRechazo } from '../rechazo';
import * as RT from '../renegociacion/textos';
import { LUCIA, RAUL, vigentes } from '../renegociacion/__tests__/datos';

let scrolled: Element[] = [];
const original = Element.prototype.scrollIntoView;

beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this);
  });
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

describe('mostrarRechazo', () => {
  it('takes the first refusal in reading order: a field marked invalid wins over a later alert', () => {
    const box = document.createElement('div');
    box.innerHTML =
      '<p>Intro</p><textarea aria-invalid="true" aria-describedby="x-help x-error"></textarea><span id="x-help">Ayuda</span><span id="x-error">Falta el texto.</span><div role="alert">Otra</div>';
    document.body.appendChild(box);
    expect(mostrarRechazo(box)).toBe(true);
    expect(scrolled).toEqual([box.querySelector('#x-error')]);
    expect(document.activeElement).toBe(box.querySelector('textarea'));
    box.remove();
  });

  it('focuses an alert itself when it is the first refusal, and says false when there is none', () => {
    const box = document.createElement('div');
    box.innerHTML = '<div role="status">Nota</div><div role="alert">El servidor dijo que no.</div>';
    document.body.appendChild(box);
    const alert = box.querySelector('[role="alert"]') as HTMLElement;
    expect(mostrarRechazo(box)).toBe(true);
    expect(scrolled).toEqual([alert]);
    expect(document.activeElement).toBe(alert);
    expect(alert.getAttribute('tabindex')).toBe('-1');
    const empty = document.createElement('div');
    expect(mostrarRechazo(empty)).toBe(false);
    box.remove();
  });
});

describe('a refused send is brought into view', () => {
  it('Renegociar: an empty send scrolls to the reason field’s sentence and focuses the field', () => {
    render(
      <RenegociarPromesa
        open
        disenoId="00000000-0000-4000-8000-000000000099"
        year={2027}
        contraparteName={LUCIA}
        vigentes={vigentes()}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onProponer={vi.fn()}
      />
    );
    const dialog = screen.getByTestId('renegociar-dialogo');
    fireEvent.click(within(dialog).getByTestId('renegociar-proponer'));
    const motivo = within(dialog).getByTestId('renegociar-motivo');
    expect(motivo).toHaveAttribute('aria-invalid', 'true');
    expect(document.activeElement).toBe(motivo);
    expect(scrolled.length).toBe(1);
    expect(scrolled[0]).toHaveTextContent(RT.MOTIVO_REQUERIDO);
  });

  it('Renegociar: a refusal from the page (a 409) is scrolled into view and focused', () => {
    const props = {
      open: true,
      disenoId: '00000000-0000-4000-8000-000000000099',
      year: 2027,
      contraparteName: LUCIA,
      vigentes: vigentes(),
      busy: false,
      onClose: vi.fn(),
      onProponer: vi.fn(),
    };
    const { rerender } = render(<RenegociarPromesa {...props} error={null} />);
    expect(scrolled).toEqual([]);
    rerender(<RenegociarPromesa {...props} error="Alguien cambió esta promesa mientras la tenías abierta." />);
    const alert = screen.getByTestId('renegociar-error');
    expect(scrolled).toEqual([alert]);
    expect(document.activeElement).toBe(alert);
  });

  it('Avisar (condición alert): the empty send is shown, and the window fills the phone screen like the others', () => {
    render(
      <AvisarCondicion
        open
        condicionTexto="Una hora semanal protegida"
        providerName={RAUL}
        contraparteName={LUCIA}
        busy={false}
        error={null}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    const dialog = screen.getByTestId('avisar-dialogo');
    expect(dialog.className).toContain(VENTANA_TELEFONO);
    fireEvent.click(within(dialog).getByTestId('avisar-confirmar'));
    const campo = within(dialog).getByTestId('avisar-comentario');
    expect(document.activeElement).toBe(campo);
    expect(scrolled.length).toBe(1);
  });

  it('Avance: the server’s refusal is scrolled into view and focused', async () => {
    const onConfirm = vi.fn(async () => 'No se pudo guardar.');
    render(<AvanceFormulario open hitos={[]} contraparteName={LUCIA} onClose={vi.fn()} onConfirm={onConfirm} />);
    const dialog = screen.getByTestId('avance-dialogo');
    fireEvent.change(within(dialog).getByTestId('avance-texto'), { target: { value: 'Hicimos la primera sesión.' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('avance-confirmar'));
    });
    const error = await within(dialog).findByTestId('avance-error');
    await waitFor(() => expect(document.activeElement).toBe(error));
    expect(scrolled).toContain(error);
  });

  it('Cumplimiento: an empty send goes to the first missing field (the level)', () => {
    render(<DeclararCumplimiento open nivelPrometido={3} busy={false} error={null} onClose={vi.fn()} onConfirm={vi.fn()} />);
    const dialog = screen.getByTestId('cumplimiento-dialogo');
    fireEvent.click(within(dialog).getByTestId('cumplimiento-confirmar'));
    expect(document.activeElement).toBe(within(dialog).getByTestId('cumplimiento-nivel'));
    expect(scrolled.length).toBe(1);
  });

  it('Reconocimiento (inline): an empty send and a refusal from the page are shown', () => {
    const props = { reconocimientos: [], hitoKey: null, puede: true, busy: false, onAdd: vi.fn() };
    const { rerender } = render(<Reconocimientos {...props} error={null} />);
    const form = screen.getByTestId('reconocimiento-form');
    fireEvent.click(within(form).getByRole('button'));
    expect(document.activeElement).toBe(within(form).getByRole('textbox'));
    expect(scrolled.length).toBe(1);
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Gracias por la sesión.' } });
    rerender(<Reconocimientos {...props} error="No se pudo guardar." />);
    expect(document.activeElement).toBe(screen.getByTestId('reconocimiento-error'));
    expect(scrolled.length).toBe(2);
  });
});

describe('a send that is not refused is left alone (send-back 1, minor)', () => {
  it('Avance: a send that went through closes the window and moves neither the focus nor the scroll', async () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn(async () => null);
    render(<AvanceFormulario open hitos={[]} contraparteName={LUCIA} onClose={onClose} onConfirm={onConfirm} />);
    const dialog = screen.getByTestId('avance-dialogo');
    fireEvent.change(within(dialog).getByTestId('avance-texto'), { target: { value: 'Hicimos la primera sesión.' } });
    const boton = within(dialog).getByTestId('avance-confirmar');
    boton.focus();
    const antes = document.activeElement;
    await act(async () => {
      fireEvent.click(boton);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(scrolled).toEqual([]);
    expect(document.activeElement).toBe(antes);
    expect(within(dialog).queryByTestId('avance-error')).toBeNull();
  });

  it('Avance: the window closed, or gone, while its send is on its way does not throw when the answer comes', async () => {
    let refuse!: (value: string) => void;
    const onConfirm = vi.fn(() => new Promise<string>((r) => (refuse = r)));
    const props = { hitos: [], contraparteName: LUCIA, onClose: vi.fn(), onConfirm };
    const { rerender, unmount } = render(<AvanceFormulario open {...props} />);
    fireEvent.change(screen.getByTestId('avance-texto'), { target: { value: 'Hicimos la primera sesión.' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('avance-confirmar'));
    });
    rerender(<AvanceFormulario open={false} {...props} />);
    unmount();
    await act(async () => {
      refuse('No se pudo guardar.');
    });
    expect(scrolled).toEqual([]);

    let accept!: (value: null) => void;
    const onConfirm2 = vi.fn(() => new Promise<null>((r) => (accept = r)));
    const second = render(<AvanceFormulario open {...props} onConfirm={onConfirm2} />);
    fireEvent.change(screen.getByTestId('avance-texto'), { target: { value: 'Otra sesión.' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('avance-confirmar'));
    });
    second.unmount();
    await act(async () => {
      accept(null);
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
