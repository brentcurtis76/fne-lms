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
    // In a pop-up the page is never asked to scroll (send-back 2); jsdom has no layout, so nothing scrolls at all.
    expect(scrolled).toEqual([]);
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
    expect(scrolled).toEqual([]);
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
    expect(scrolled).toEqual([]);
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
    expect(scrolled).toEqual([]);
  });

  it('Cumplimiento: an empty send goes to the first missing field (the level)', () => {
    render(<DeclararCumplimiento open nivelPrometido={3} busy={false} error={null} onClose={vi.fn()} onConfirm={vi.fn()} />);
    const dialog = screen.getByTestId('cumplimiento-dialogo');
    fireEvent.click(within(dialog).getByTestId('cumplimiento-confirmar'));
    expect(document.activeElement).toBe(within(dialog).getByTestId('cumplimiento-nivel'));
    expect(scrolled).toEqual([]);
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

/**
 * Send-back 2: in a pop-up only its own scrolling body moves; the veil around it, an outer wrapper and the page do
 * not. jsdom has no layout, so each scrolling element gets its overflow (inline style), its heights and its box drawn
 * by hand; the sentence's box is placed below the fold.
 */
describe('a refusal in a pop-up scrolls only the pop-up’s own body (send-back 2)', () => {
  function caja(top: number, height: number): DOMRect {
    return { top, bottom: top + height, height, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  }
  function desplazable(element: HTMLElement, clientHeight: number, scrollHeight: number) {
    element.style.overflowY = 'auto';
    Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight });
    Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
  }
  function ventana() {
    const veil = document.createElement('div');
    veil.innerHTML =
      '<div role="dialog"><div data-x="wrapper"><div data-x="body"><div data-x="box"><p>Intro</p>' +
      '<textarea aria-invalid="true" aria-describedby="m-error"></textarea><span id="m-error">Falta el motivo.</span>' +
      '</div></div></div></div>';
    document.body.appendChild(veil);
    puestos.push(veil);
    const q = (selector: string) => veil.querySelector(selector) as HTMLElement;
    return { veil, wrapper: q('[data-x="wrapper"]'), body: q('[data-x="body"]'), box: q('[data-x="box"]'), frase: q('#m-error') };
  }
  /** The veil, a wrapper inside the pop-up and the body all scroll; the sentence's box is at `fraseTop`. */
  function todoDesplazable(v: ReturnType<typeof ventana>, fraseTop: number) {
    desplazable(v.veil, 844, 1100);
    desplazable(v.wrapper, 776, 1200);
    desplazable(v.body, 640, 2000);
    v.veil.getBoundingClientRect = () => caja(0, 844);
    v.wrapper.getBoundingClientRect = () => caja(68, 776);
    v.body.getBoundingClientRect = () => caja(120, 640);
    v.frase.getBoundingClientRect = () => caja(fraseTop, 20);
  }

  /**
   * Boxes for every element of a window the test does not build itself (the kit's: the sentence is drawn only after
   * the send). In the whole unit run every jsdom file shares one window (vitest 0.34 with threads off), and an earlier
   * file can leave its own getBoundingClientRect on HTMLElement.prototype, which hides a stub on Element.prototype:
   * every box was then empty, the sentence counted as in view and nothing scrolled. So the stub goes on
   * HTMLElement.prototype itself, and whatever was there before is given back after the test.
   */
  function cajasPara(dibujar: (element: Element) => DOMRect) {
    const proto = HTMLElement.prototype;
    const antes = Object.getOwnPropertyDescriptor(proto, 'getBoundingClientRect');
    Object.defineProperty(proto, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function (this: Element) {
        return dibujar(this);
      },
    });
    deshacer.push(() => {
      if (antes) Object.defineProperty(proto, 'getBoundingClientRect', antes);
      else delete (proto as Partial<HTMLElement>).getBoundingClientRect;
    });
  }

  let scrollTo: ReturnType<typeof vi.spyOn>;
  let puestos: HTMLElement[] = [];
  let deshacer: Array<() => void> = [];
  beforeEach(() => {
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    deshacer.forEach((paso) => paso());
    deshacer = [];
    puestos.forEach((element) => element.remove());
    puestos = [];
  });

  it('(a) centres the sentence in the body; the outer wrapper, the veil and the page do not move', () => {
    const v = ventana();
    todoDesplazable(v, 900);
    expect(mostrarRechazo(v.box)).toBe(true);
    // 0 + (900 + 10) - (120 + 640 / 2)
    expect(v.body.scrollTop).toBe(470);
    expect(v.wrapper.scrollTop).toBe(0);
    expect(v.veil.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(document.body.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(v.box.querySelector('textarea'));
  });

  it('(a) the body’s new position is clamped to its range', () => {
    const v = ventana();
    todoDesplazable(v, 3000);
    mostrarRechazo(v.box);
    expect(v.body.scrollTop).toBe(2000 - 640);
    expect(v.wrapper.scrollTop).toBe(0);
    expect(v.veil.scrollTop).toBe(0);
    expect(scrolled).toEqual([]);
  });

  it('(a) with no scrolling element inside the pop-up nothing moves, not even the scrollable veil around it', () => {
    const v = ventana();
    desplazable(v.veil, 844, 1100);
    v.veil.getBoundingClientRect = () => caja(0, 844);
    v.frase.getBoundingClientRect = () => caja(900, 20);
    expect(mostrarRechazo(v.box)).toBe(true);
    expect(v.veil.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
    expect(document.activeElement).toBe(v.box.querySelector('textarea'));
  });

  it('(b) outside a pop-up the page scrolls to the sentence as before', () => {
    const page = document.createElement('div');
    page.innerHTML =
      '<div data-x="box"><textarea aria-invalid="true" aria-describedby="r-error"></textarea><span id="r-error">Falta el texto.</span></div>';
    document.body.appendChild(page);
    puestos.push(page);
    desplazable(page, 400, 2000);
    const box = page.querySelector('[data-x="box"]') as HTMLElement;
    expect(mostrarRechazo(box)).toBe(true);
    expect(scrolled).toEqual([page.querySelector('#r-error')]);
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.calls).toEqual([[{ block: 'center', inline: 'nearest' }]]);
    expect(page.scrollTop).toBe(0);
    expect(document.activeElement).toBe(box.querySelector('textarea'));
  });

  it('(c) a sentence already in view in the body: nothing moves', () => {
    const v = ventana();
    todoDesplazable(v, 400);
    v.body.scrollTop = 300;
    expect(mostrarRechazo(v.box)).toBe(true);
    expect(v.body.scrollTop).toBe(300);
    expect(v.wrapper.scrollTop).toBe(0);
    expect(v.veil.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
    expect(document.activeElement).toBe(v.box.querySelector('textarea'));
  });

  it('(d) from a body already scrolled, the move adds to where it was', () => {
    const v = ventana();
    todoDesplazable(v, 900);
    v.body.scrollTop = 200;
    expect(mostrarRechazo(v.box)).toBe(true);
    // 200 + (900 + 10) - (120 + 640 / 2)
    expect(v.body.scrollTop).toBe(670);
    expect(v.wrapper.scrollTop).toBe(0);
    expect(v.veil.scrollTop).toBe(0);
    expect(scrolled).toEqual([]);
  });

  it('(d) a border on the body (its clientTop) moves the view’s top edge down', () => {
    const v = ventana();
    todoDesplazable(v, 900);
    Object.defineProperty(v.body, 'clientTop', { configurable: true, value: 3 });
    expect(mostrarRechazo(v.box)).toBe(true);
    // 0 + (900 + 10) - (120 + 3 + 640 / 2)
    expect(v.body.scrollTop).toBe(467);
    expect(v.veil.scrollTop).toBe(0);
    expect(scrolled).toEqual([]);
  });

  it('(d) a sentence above the view: the move stops at the top (0), never below it', () => {
    const v = ventana();
    todoDesplazable(v, 50);
    v.body.scrollTop = 100;
    expect(mostrarRechazo(v.box)).toBe(true);
    // 100 + (50 + 10) - (120 + 640 / 2) = -280, clamped to 0
    expect(v.body.scrollTop).toBe(0);
    expect(v.wrapper.scrollTop).toBe(0);
    expect(v.veil.scrollTop).toBe(0);
    expect(scrolled).toEqual([]);
    expect(document.activeElement).toBe(v.box.querySelector('textarea'));
  });

  it('Renegociar, with the kit’s own window: an empty send scrolls its body and leaves the veil and the page alone', () => {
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
    expect(dialog.getAttribute('role')).toBe('dialog');
    const body = dialog.children[1] as HTMLElement;
    const veil = dialog.parentElement as HTMLElement;
    expect(veil.getAttribute('data-kit')).toBe('dialog-veil');
    desplazable(body, 640, 2000);
    desplazable(veil, 844, 1100);
    const vistos = new Set<Element>();
    cajasPara((element) => {
      vistos.add(element);
      if (element === body) return caja(120, 640);
      if (element === veil) return caja(0, 844);
      return caja(900, 20);
    });
    fireEvent.click(within(dialog).getByTestId('renegociar-proponer'));
    const motivo = within(dialog).getByTestId('renegociar-motivo');
    expect(document.activeElement).toBe(motivo);
    // The boxes measured were the drawn ones: the body's and the sentence of the reason field.
    const frase = document.getElementById(motivo.getAttribute('aria-describedby')!.split(' ').find((id) => id.endsWith('-error'))!);
    expect(frase).not.toBeNull();
    expect(vistos.has(body)).toBe(true);
    expect(vistos.has(frase!)).toBe(true);
    expect(body.scrollTop).toBe(470);
    expect(veil.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
  });
});
