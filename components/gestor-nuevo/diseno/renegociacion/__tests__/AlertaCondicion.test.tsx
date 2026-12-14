// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: the alert «Esta condición no se está cumpliendo» and the provider's answer (PRD 8.2).
 * Invented data.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AlertaCondicion from '../AlertaCondicion';
import * as T from '../textos';
import { COND_ID, LUCIA, MARTA, alerta } from './datos';
import type { CondicionAlertaVista, Oferta } from '../forma';

function dibujar(condicion: CondicionAlertaVista, puede: Oferta[], over: Partial<React.ComponentProps<typeof AlertaCondicion>> = {}) {
  const onAvisar = vi.fn();
  const onResponder = vi.fn();
  const view = render(
    <AlertaCondicion
      condicion={condicion}
      realizadorName={MARTA}
      contraparteName={LUCIA}
      puede={puede}
      busy={null}
      error={null}
      onAvisar={onAvisar}
      onResponder={onResponder}
      {...over}
    />
  );
  return { onAvisar, onResponder, ...view };
}

describe('AlertaCondicion', () => {
  it('draws nothing when there is no alert and none is offered', () => {
    const { container } = dibujar(alerta(), []);
    expect(container).toBeEmptyDOMElement();
  });

  it('lets the realizador raise it; the comment is required', async () => {
    const { onAvisar } = dibujar(alerta(), [{ act: 'alerta_condicion', condicion_id: COND_ID }]);
    fireEvent.click(screen.getByRole('button', { name: `${T.AVISAR}: Una hora semanal protegida` }));
    const dialog = await screen.findByTestId('avisar-dialogo');
    expect(within(dialog).getByTestId('avisar-aviso')).toHaveTextContent('Le avisaremos a Raúl Pinto y a Lucía Mena. Raúl Pinto podrá responder.');
    fireEvent.click(within(dialog).getByTestId('avisar-confirmar'));
    expect(onAvisar).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(T.QUE_PASA_REQUERIDO);
    fireEvent.change(within(dialog).getByTestId('avisar-comentario'), { target: { value: '  En mayo no hubo hora protegida.  ' } });
    fireEvent.click(within(dialog).getByTestId('avisar-confirmar'));
    expect(onAvisar).toHaveBeenCalledWith(COND_ID, 'En mayo no hubo hora protegida.');
  });

  it('shows an open alert in words and that the provider has not answered yet', () => {
    dibujar(alerta({ alert_state: 'not_met', alert_comment: 'En mayo no hubo hora protegida.', alert_at: '2027-06-03T14:00:00Z' }), []);
    expect(screen.getByTestId('alerta-badge')).toHaveTextContent('No se está cumpliendo');
    expect(screen.getByTestId('alerta-estado')).toHaveTextContent('Marta Ríos avisó el 3 de junio de 2027:');
    expect(screen.getByTestId('alerta-comentario')).toHaveTextContent('«En mayo no hubo hora protegida.»');
    expect(screen.getByTestId('alerta-espera')).toHaveTextContent('Espera la respuesta de Raúl Pinto.');
  });

  it('lets the provider answer resolved or not, the comment optional', () => {
    const { onResponder } = dibujar(alerta({ alert_state: 'not_met', alert_comment: 'Sin hora.', mine: true }), [
      { act: 'responder_alerta', condicion_id: COND_ID },
    ]);
    expect(screen.queryByTestId('alerta-espera')).toBeNull();
    fireEvent.click(screen.getByTestId('alerta-no-resuelta'));
    expect(onResponder).toHaveBeenLastCalledWith(COND_ID, false, undefined);
    fireEvent.change(screen.getByTestId('alerta-respuesta-comentario'), { target: { value: 'Desde junio está en el horario.' } });
    fireEvent.click(screen.getByTestId('alerta-resuelta'));
    expect(onResponder).toHaveBeenLastCalledWith(COND_ID, true, 'Desde junio está en el horario.');
  });

  it('shows a resolved alert with the provider’s answer', () => {
    dibujar(alerta({ alert_state: 'resolved', alert_comment: 'Sin hora.', alert_answer_comment: 'Ya está en el horario.' }), []);
    expect(screen.getByTestId('alerta-badge')).toHaveTextContent('Resuelta');
    expect(screen.getByTestId('alerta-estado')).toHaveTextContent('Respuesta de Raúl Pinto:');
    expect(screen.getByTestId('alerta-respuesta')).toHaveTextContent('«Ya está en el horario.»');
  });
});
