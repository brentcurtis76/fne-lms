// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: the pop-up «Renegociar la promesa» (PRD 8.4; picture 09a). The person search of «Quién lo
 * aporta» is replaced by a fake that picks an invented person; nothing else is faked.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../formulario/PersonaCondicion', () => ({
  default: ({ value, onChange, label }: { value: { id: string; name: string } | null; onChange: (p: { id: string; name: string }) => void; label: React.ReactNode }) => (
    <div>
      <span>{label}</span>
      <span data-testid="persona-valor">{value?.name ?? ''}</span>
      <button type="button" onClick={() => onChange({ id: '00000000-0000-4000-8000-0000000000a2', name: 'Irene Soto' })} data-testid="persona-elegir">
        elegir
      </button>
    </div>
  ),
}));

import RenegociarPromesa from '../RenegociarPromesa';
import * as T from '../textos';
import { HITO_2, IRENE_ID, LUCIA, vigentes } from './datos';

function abrir(over: Partial<React.ComponentProps<typeof RenegociarPromesa>> = {}) {
  const onProponer = vi.fn();
  const onClose = vi.fn();
  render(
    <RenegociarPromesa
      open
      disenoId="00000000-0000-4000-8000-000000000099"
      year={2027}
      contraparteName={LUCIA}
      vigentes={vigentes()}
      busy={false}
      error={null}
      onClose={onClose}
      onProponer={onProponer}
      {...over}
    />
  );
  return { onProponer, onClose, dialog: screen.getByTestId('renegociar-dialogo') };
}

describe('RenegociarPromesa', () => {
  it('names the window and says the agreed promesa stands until the contraparte answers', () => {
    const { dialog } = abrir();
    expect(screen.getByRole('dialog', { name: T.RENEGOCIAR_TITULO })).toBeInTheDocument();
    expect(within(dialog).getByTestId('renegociar-intro')).toHaveTextContent(
      'Renegociar a tiempo es hacerse cargo. Tu promesa actual sigue en pie hasta que Lucía responda.'
    );
    expect(within(dialog).getByTestId('renegociar-fecha-antes')).toHaveTextContent(T.SIN_CAMBIOS);
    expect(within(dialog).getByLabelText(/¿Qué cambió\?/)).toBeInTheDocument();
  });

  it('sends nothing without a reason or without a change, and says why', () => {
    const { dialog, onProponer } = abrir();
    fireEvent.click(within(dialog).getByTestId('renegociar-proponer'));
    expect(onProponer).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(T.MOTIVO_REQUERIDO);
    expect(within(dialog).getByTestId('renegociar-sin-cambios')).toHaveTextContent(T.SIN_CAMBIOS_AVISO);
  });

  it('shows «Ahora» for a changed date and hands the act payload to the page', () => {
    const { dialog, onProponer } = abrir();
    fireEvent.change(within(dialog).getByTestId('renegociar-fecha'), { target: { value: '2027-12-15' } });
    expect(within(dialog).getByTestId('renegociar-fecha-antes')).toHaveTextContent('Ahora: 30 de noviembre de 2027');
    fireEvent.change(within(dialog).getByTestId('renegociar-motivo'), { target: { value: 'El semestre parte más tarde.' } });
    fireEvent.click(within(dialog).getByTestId('renegociar-proponer'));
    expect(onProponer).toHaveBeenCalledTimes(1);
    const payload = onProponer.mock.calls[0][0];
    expect(payload).toMatchObject({ reason: 'El semestre parte más tarde.', fecha: '2027-12-15', nivel_prometido: 3 });
    expect(payload.hitos.map((h: { hito_key?: string }) => h.hito_key)).toEqual([vigentes().hitos[0].hito_key, HITO_2]);
  });

  it('keeps a closed hito as it is, with no way to remove it', () => {
    const { dialog } = abrir();
    const hitos = within(dialog).getAllByTestId('renegociar-hito');
    expect(within(hitos[0]).getByTestId('renegociar-hito-fijo')).toHaveTextContent(T.HITO_CERRADO_FIJO);
    expect(within(hitos[0]).queryByTestId('renegociar-hito-quitar')).toBeNull();
    expect(within(hitos[1]).getByRole('button', { name: `${T.QUITAR_HITO} 2` })).toBeInTheDocument();
  });

  it('marks a new condición and says its provider will be asked', () => {
    const { dialog, onProponer } = abrir();
    fireEvent.click(within(dialog).getByTestId('renegociar-condicion-agregar'));
    const nueva = within(dialog).getAllByTestId('renegociar-condicion')[1];
    fireEvent.change(within(nueva).getByTestId('renegociar-condicion-texto'), { target: { value: 'Una sesión mensual' } });
    fireEvent.click(within(nueva).getByTestId('persona-elegir'));
    expect(within(nueva).getByTestId('renegociar-condicion-cambio')).toHaveTextContent('Nueva');
    expect(within(nueva).getByTestId('renegociar-condicion-cambio')).toHaveTextContent('Se le preguntará a Irene Soto.');
    fireEvent.change(within(dialog).getByTestId('renegociar-motivo'), { target: { value: 'Necesito acompañamiento.' } });
    fireEvent.click(within(dialog).getByTestId('renegociar-proponer'));
    expect(onProponer.mock.calls[0][0].condiciones[1]).toEqual({ texto: 'Una sesión mensual', provider_id: IRENE_ID });
  });

  it('shows the route’s refusal and keeps the window while busy', () => {
    const { dialog, onClose } = abrir({ error: 'Ya hay una renegociación abierta.', busy: true });
    expect(within(dialog).getByTestId('renegociar-error')).toHaveTextContent('Ya hay una renegociación abierta.');
    expect(within(dialog).getByTestId('renegociar-cancelar')).toBeDisabled();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});
