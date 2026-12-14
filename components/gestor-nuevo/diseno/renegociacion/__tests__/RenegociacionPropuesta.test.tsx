// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: the terms a renegotiation proposes and the answers (PRD 8.4, A7a). Invented data.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RenegociacionPropuesta from '../RenegociacionPropuesta';
import * as T from '../textos';
import { COND_ID_2, LUCIA, MARTA, renegociacion, vigentes } from './datos';
import type { Oferta } from '../forma';

function dibujar(puede: Oferta[], over: Partial<React.ComponentProps<typeof RenegociacionPropuesta>> = {}) {
  const fns = {
    onAceptar: vi.fn(),
    onRechazar: vi.fn(),
    onCuentaConmigo: vi.fn(),
    onNoPuedo: vi.fn(),
    onRetirar: vi.fn(),
  };
  render(
    <RenegociacionPropuesta
      renegociacion={renegociacion()}
      vigentes={vigentes()}
      realizadorName={MARTA}
      contraparteName={LUCIA}
      puede={puede}
      busy={null}
      error={null}
      {...fns}
      {...over}
    />
  );
  return fns;
}

describe('RenegociacionPropuesta', () => {
  it('shows who proposed, why, and what changed in words', () => {
    dibujar([]);
    expect(screen.getByTestId('renegociacion-linea')).toHaveTextContent('Marta Ríos propuso nuevos términos el 12 de junio de 2027.');
    expect(screen.getByTestId('renegociacion-motivo')).toHaveTextContent('El segundo semestre parte dos semanas más tarde.');
    expect(screen.getByTestId('renegociacion-fecha')).toHaveAttribute('data-cambio', 'si');
    expect(screen.getByTestId('renegociacion-fecha')).toHaveTextContent('15 de diciembre de 2027');
    expect(screen.getByTestId('renegociacion-nivel')).toHaveTextContent(T.SIN_CAMBIOS);
    const [, nueva] = screen.getAllByTestId('renegociacion-condicion');
    expect(within(nueva).getByTestId('renegociacion-condicion-cambio')).toHaveTextContent(T.NUEVA);
    expect(within(nueva).getByTestId('renegociacion-condicion-respuesta')).toHaveTextContent('Espera respuesta');
    expect(screen.getAllByTestId('renegociacion-hito-cambio')).toHaveLength(1);
    expect(screen.getByTestId('renegociacion-estado')).toHaveTextContent('Espera la respuesta de Lucía Mena.');
    expect(screen.getByTestId('renegociacion-estado')).toHaveTextContent('Falta la respuesta de 1 condición.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lets the contraparte accept with or without a comment, and asks a comment to keep the agreed terms', () => {
    const fns = dibujar([{ act: 'aceptar_renegociacion' }, { act: 'rechazar_renegociacion' }]);
    fireEvent.click(screen.getByTestId('renegociacion-rechazar'));
    expect(fns.onRechazar).not.toHaveBeenCalled();
    expect(screen.getByTestId('renegociacion-tu-respuesta')).toHaveTextContent(T.RECHAZO_REQUIERE);
    fireEvent.click(screen.getByTestId('renegociacion-aceptar'));
    expect(fns.onAceptar).toHaveBeenCalledWith(undefined);
    fireEvent.change(screen.getByLabelText(/Comentario para Marta Ríos/), { target: { value: 'Prefiero mantener la fecha.' } });
    fireEvent.click(screen.getByTestId('renegociacion-rechazar'));
    expect(fns.onRechazar).toHaveBeenCalledWith('Prefiero mantener la fecha.');
  });

  it('lets the provider of a new condición answer; «No puedo» needs a comment', () => {
    const r = renegociacion();
    r.condiciones[1] = { ...r.condiciones[1], mine: true };
    const fns = dibujar(
      [
        { act: 'cuenta_conmigo', condicion_id: COND_ID_2 },
        { act: 'no_puedo', condicion_id: COND_ID_2 },
      ],
      { renegociacion: r }
    );
    const mia = screen.getByTestId('renegociacion-tu-condicion');
    fireEvent.click(within(mia).getByTestId('renegociacion-no-puedo'));
    expect(fns.onNoPuedo).not.toHaveBeenCalled();
    expect(mia).toHaveTextContent(T.NO_PUEDO_REQUIERE);
    fireEvent.click(within(mia).getByTestId('renegociacion-cuenta-conmigo'));
    expect(fns.onCuentaConmigo).toHaveBeenCalledWith(COND_ID_2, undefined);
    fireEvent.change(within(mia).getByTestId('renegociacion-condicion-comentario'), { target: { value: 'Ese mes no estaré.' } });
    fireEvent.click(within(mia).getByTestId('renegociacion-no-puedo'));
    expect(fns.onNoPuedo).toHaveBeenCalledWith(COND_ID_2, 'Ese mes no estaré.');
  });

  it('lets the realizador withdraw, and says the contraparte already accepted', () => {
    const fns = dibujar([{ act: 'retirar_renegociacion' }], { renegociacion: renegociacion({ contraparte_accepted: true }) });
    expect(screen.getByTestId('renegociacion-estado')).toHaveTextContent('Lucía Mena ya aceptó los nuevos términos.');
    fireEvent.click(screen.getByTestId('renegociacion-retirar'));
    expect(fns.onRetirar).toHaveBeenCalledTimes(1);
  });

  it('shows the route’s refusal and holds the other buttons while one act runs', () => {
    dibujar([{ act: 'aceptar_renegociacion' }, { act: 'rechazar_renegociacion' }], {
      busy: 'aceptar_renegociacion',
      error: 'La promesa cambió mientras respondías.',
    });
    expect(screen.getByTestId('renegociacion-rechazar')).toBeDisabled();
    expect(screen.getByTestId('renegociacion-error')).toHaveTextContent('La promesa cambió mientras respondías.');
  });
});
