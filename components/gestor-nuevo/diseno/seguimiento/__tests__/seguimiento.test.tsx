// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: the screens that follow a promesa (PRD 8.3; S15b, S21 as far as a unit test reaches).
 * The buttons are exactly the `puede` entries that name a hito or an avance; nothing is sent while a required field
 * is empty; the bodies handed to the page carry the contract's keys; a refusal stays in the window; the Gantt keeps a
 * dated list in the document. Invented people (SCENARIOS.md) and ids.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AvanceFormulario, AvancesLista, CartaGantt, HitosLista, RespuestaHito } from '..';
import type { SeguimientoAvance, SeguimientoHito, SeguimientoOferta } from '..';
import { ganttBarra, ganttMeses, ganttPosicion, hitoMeses, hitosCuenta, validarEnlaces } from '../textos';

const K1 = '0e5a0000-0000-4000-8000-0000000000b1';
const K2 = '0e5a0000-0000-4000-8000-0000000000b2';
const K3 = '0e5a0000-0000-4000-8000-0000000000b3';
const K4 = '0e5a0000-0000-4000-8000-0000000000b4';
const AV1 = '0a7a0000-0000-4000-8000-000000000001';
const AV2 = '0a7a0000-0000-4000-8000-000000000002';

function hito(n: number, key: string, extra: Partial<SeguimientoHito> = {}): SeguimientoHito {
  return {
    hito_id: `0e5a0000-0000-4000-8000-00000000000${n}`,
    hito_key: key,
    nombre: `Hito de prueba ${n}`,
    mes_inicio: null,
    fecha_fin: null,
    evidencia: null,
    state: 'pendiente',
    ...extra,
  };
}

const HITOS: SeguimientoHito[] = [
  hito(1, K1, {
    mes_inicio: '2027-03-01',
    fecha_fin: '2027-03-31',
    state: 'cerrado',
    declared_at: '2027-03-28T15:00:00Z',
    declared_links: [{ url: 'https://ejemplo.cl/acta', label: 'Acta de criterios' }],
    reconocimiento: 'Gracias por abrir el camino.',
    closed_at: '2027-04-02T15:00:00Z',
  }),
  hito(2, K2, {
    mes_inicio: '2027-06-01',
    fecha_fin: '2027-06-30',
    state: 'cumplimiento_declarado',
    declared_at: '2027-06-10T15:00:00Z',
    declared_note: 'Irene observó dos clases.',
    declared_links: [{ url: 'https://ejemplo.cl/pauta', label: null }],
    people_named: 'Irene Soto',
  }),
  hito(3, K3, { mes_inicio: '2027-08-01', fecha_fin: '2027-10-31', evidencia: 'Las rúbricas del semestre.' }),
  hito(4, K4, { mes_inicio: '2027-07-01', fecha_fin: '2027-07-31', state: 'devuelto', returned_comment: 'Falta la pauta.' }),
];

const noop = async () => null;

function lista(puede: SeguimientoOferta[], handlers: Partial<React.ComponentProps<typeof HitosLista>> = {}) {
  return render(
    <HitosLista
      hitos={HITOS}
      fecha="2027-11-30"
      puede={puede}
      realizadorName="Marta Ríos"
      contraparteName="Lucía Mena"
      onDeclarar={noop}
      onSatisfaccion={noop}
      onDevolver={noop}
      {...handlers}
    />,
  );
}

describe('textos', () => {
  it('works out the Gantt months, bars and positions', () => {
    const m = ganttMeses(2027, HITOS, '2027-11-30');
    expect(m).toEqual({ desde: 3, hasta: 11 });
    expect(ganttMeses(2027, [hito(1, K1, { mes_inicio: '2027-01-01', fecha_fin: '2027-12-15' })], '2027-11-30')).toEqual({ desde: 1, hasta: 12 });
    expect(ganttBarra(HITOS[2], 2027)).toEqual({ inicio: 8, fin: 10 });
    expect(ganttBarra(hito(9, K1), 2027)).toBeNull();
    expect(ganttPosicion('2026-06-12', 2027, m)).toBeNull();
    const hoy = ganttPosicion('2027-06-12', 2027, m) as number;
    expect(hoy).toBeGreaterThan(3 / 9);
    expect(hoy).toBeLessThan(4 / 9);
  });

  it('says months, counts and checks links', () => {
    expect(hitoMeses('2027-04-01', '2027-05-31')).toBe('Abril a mayo');
    expect(hitoMeses('2027-06-01', '2027-06-30')).toBe('Junio');
    expect(hitosCuenta(HITOS, 1)).toBe('1 de 4 cerrados · 1 espera tu respuesta');
    expect(validarEnlaces([{ url: '', label: '' }], true).error).toMatch(/al menos un enlace/);
    expect(validarEnlaces([{ url: 'http://ejemplo.cl', label: '' }], false).fila).toBe(0);
    expect(validarEnlaces([{ url: 'https://ejemplo.cl/b', label: '  ' }], true).links).toEqual([{ url: 'https://ejemplo.cl/b' }]);
    expect(validarEnlaces([{ url: ' https://ejemplo.cl/a ', label: ' A ' }, { url: '', label: '' }], true)).toEqual({
      links: [{ url: 'https://ejemplo.cl/a', label: 'A' }],
      error: null,
      fila: null,
    });
  });
});

describe('CartaGantt', () => {
  it('draws one row per hito, «Hoy» and the closing row, and keeps the dated list', () => {
    render(<CartaGantt year={2027} hitos={HITOS} fecha="2027-11-30" today="2027-06-12" />);
    expect(screen.getByRole('heading', { name: 'Carta Gantt 2027' })).toBeInTheDocument();
    const dibujo = screen.getByTestId('carta-gantt-dibujo');
    expect(dibujo).toHaveAttribute('aria-hidden', 'true');
    expect(within(dibujo).getAllByTestId('carta-gantt-fila')).toHaveLength(4);
    expect(within(dibujo).getByText('Hoy · 12 jun')).toBeInTheDocument();
    expect(within(dibujo).getByText('✓ Cerrado')).toBeInTheDocument();
    const listaFechas = screen.getByTestId('carta-gantt-lista');
    expect(within(listaFechas).getAllByTestId('carta-gantt-item')).toHaveLength(4);
    expect(within(listaFechas).getByText('30 de noviembre de 2027')).toBeInTheDocument();
    expect(within(listaFechas).getByText('Cumplimiento declarado')).toBeInTheDocument();
  });

  it('draws no «Hoy» outside the promesa year', () => {
    render(<CartaGantt year={2027} hitos={HITOS} fecha="2027-11-30" today="2026-12-13" />);
    expect(screen.queryByText(/^Hoy · /)).toBeNull();
  });
});

describe('HitosLista', () => {
  it('shows each state in words and no button when nothing is offered', () => {
    lista([]);
    const items = screen.getAllByTestId('seguimiento-hito');
    expect(items.map((i) => i.getAttribute('data-state'))).toEqual(['cerrado', 'cumplimiento_declarado', 'pendiente', 'devuelto']);
    expect(screen.getByText('Devuelto')).toBeInTheDocument();
    expect(screen.getByText('«Gracias por abrir el camino.»')).toBeInTheDocument();
    expect(screen.getByText('Falta la pauta.')).toBeInTheDocument();
    expect(screen.getByText('https://ejemplo.cl/pauta')).toBeInTheDocument();
    expect(screen.getByText('Irene Soto')).toBeInTheDocument();
    expect(screen.getByTestId('seguimiento-hito-cierre')).toHaveTextContent('30 de noviembre de 2027 · El cierre de toda promesa');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('declares a hito only with a note and a link, and hands the contract keys', async () => {
    const onDeclarar = vi.fn(async () => null);
    lista([{ act: 'declarar_hito', hito_key: K3 }, { act: 'declarar_hito', hito_key: K4 }], { onDeclarar });
    expect(screen.getAllByTestId('seguimiento-hito-declarar')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Declarar cumplimiento del hito 3' }));
    const dialog = await screen.findByTestId('declarar-hito-dialogo');
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('declarar-hito-confirmar'));
    });
    expect(onDeclarar).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Escribe qué se hizo.')).toBeInTheDocument();
    expect(within(dialog).getByText('Agrega al menos un enlace a la evidencia.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByTestId('declarar-hito-nota'), { target: { value: ' Hicimos las rúbricas. ' } });
    fireEvent.change(within(dialog).getByTestId('declarar-hito-enlaces-url-0'), { target: { value: 'https://ejemplo.cl/r' } });
    fireEvent.change(within(dialog).getByTestId('declarar-hito-enlaces-label-0'), { target: { value: 'Rúbricas' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('declarar-hito-confirmar'));
    });
    expect(onDeclarar).toHaveBeenCalledWith({ hitoKey: K3, note: 'Hicimos las rúbricas.', links: [{ url: 'https://ejemplo.cl/r', label: 'Rúbricas' }] });
    expect(screen.queryByTestId('declarar-hito-dialogo')).toBeNull();
  });

  it('keeps the window open with the page sentence on a refusal', async () => {
    const onSatisfaccion = vi.fn(async () => 'La promesa cambió mientras tanto.');
    lista([{ act: 'hito_satisfaccion', hito_key: K2 }, { act: 'hito_devolver', hito_key: K2 }], { onSatisfaccion });
    expect(screen.getByTestId('seguimiento-hitos-cuenta')).toHaveTextContent('1 de 4 cerrados · 1 espera tu respuesta');
    expect(screen.getByTestId('seguimiento-hito-devolver')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('seguimiento-hito-satisfaccion'));
    const dialog = await screen.findByTestId('satisfaccion-hito-dialogo');
    fireEvent.change(within(dialog).getByTestId('satisfaccion-hito-texto'), { target: { value: 'Gracias, Marta.' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('satisfaccion-hito-confirmar'));
    });
    expect(onSatisfaccion).toHaveBeenCalledWith({ hitoKey: K2, reconocimiento: 'Gracias, Marta.' });
    expect(within(dialog).getByTestId('satisfaccion-hito-error')).toHaveTextContent('La promesa cambió mientras tanto.');
  });

  it('returns a hito only with a comment', async () => {
    const onDevolver = vi.fn(async () => null);
    lista([{ act: 'hito_devolver', hito_key: K2 }], { onDevolver });
    fireEvent.click(screen.getByTestId('seguimiento-hito-devolver'));
    const dialog = await screen.findByTestId('devolver-hito-dialogo');
    expect(within(dialog).getByText(/Devolver no es rechazar: Marta/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('devolver-hito-confirmar'));
    });
    expect(onDevolver).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByTestId('devolver-hito-comentario'), { target: { value: 'Falta un enlace.' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('devolver-hito-confirmar'));
    });
    expect(onDevolver).toHaveBeenCalledWith({ hitoKey: K2, comment: 'Falta un enlace.' });
  });
});

describe('RespuestaHito', () => {
  it('sends the reconocimiento and is yellow only when the page says so', async () => {
    const onSatisfaccion = vi.fn(async () => null);
    const { rerender } = render(
      <RespuestaHito hito={HITOS[1]} numero={2} realizadorName="Marta Ríos" puedeDevolver={false} onSatisfaccion={onSatisfaccion} onDevolver={noop} />,
    );
    expect(screen.getByTestId('respuesta-hito-linea')).toHaveTextContent('Hito 2 · Hito de prueba 2. Marta lo declaró cumplido el 10 de junio.');
    expect(screen.queryByTestId('respuesta-hito-devolver')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    });
    expect(onSatisfaccion).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('respuesta-hito-texto'), { target: { value: 'Se ve una rúbrica viva.' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    });
    expect(onSatisfaccion).toHaveBeenCalledWith({ hitoKey: K2, reconocimiento: 'Se ve una rúbrica viva.' });
    rerender(
      <RespuestaHito hito={HITOS[1]} numero={2} realizadorName="Marta Ríos" puedeDevolver principal onSatisfaccion={onSatisfaccion} onDevolver={noop} />,
    );
    expect(screen.getByTestId('respuesta-hito-devolver')).toBeInTheDocument();
  });
});

const AVANCES: SeguimientoAvance[] = [
  {
    avance_id: AV1,
    hito_key: K2,
    texto: 'Hicimos la observación en aula.',
    links: [{ url: 'https://ejemplo.cl/notas', label: 'Notas' }],
    author_name: 'Marta Ríos',
    created_at: '2027-06-05T15:00:00Z',
    answer_text: null,
    answered_by_name: null,
    answered_at: null,
  },
  {
    avance_id: AV2,
    hito_key: null,
    texto: 'Terminaron su primera rúbrica.',
    links: [],
    author_name: 'Marta Ríos',
    created_at: '2027-05-22T15:00:00Z',
    answer_text: 'Qué buena idea.',
    answered_by_name: 'Lucía Mena',
    answered_at: '2027-05-23T15:00:00Z',
  },
];

describe('AvancesLista', () => {
  it('shows the avances and answers only where offered', async () => {
    const onResponder = vi.fn(async () => null);
    render(
      <AvancesLista
        avances={AVANCES}
        hitos={HITOS}
        puede={[{ act: 'responder_avance', avance_id: AV1 }, { act: 'responder_avance', avance_id: AV2 }]}
        onResponder={onResponder}
      />,
    );
    expect(screen.getByTestId('seguimiento-avances-cuenta')).toHaveTextContent('2 notas');
    expect(screen.getByText('5 de junio de 2027')).toBeInTheDocument();
    expect(screen.getByText('· Sobre el hito 2')).toBeInTheDocument();
    expect(screen.getByText('Qué buena idea.')).toBeInTheDocument();
    expect(screen.queryByTestId('seguimiento-avances-agregar')).toBeNull();
    const responder = screen.getAllByTestId('seguimiento-avance-responder');
    expect(responder).toHaveLength(1);
    fireEvent.click(responder[0]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('avance-respuesta-enviar'));
    });
    expect(onResponder).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('avance-respuesta-texto'), { target: { value: 'Lo vemos el jueves.' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('avance-respuesta-enviar'));
    });
    expect(onResponder).toHaveBeenCalledWith({ avanceId: AV1, comment: 'Lo vemos el jueves.' });
    expect(screen.queryByTestId('avance-responder-form')).toBeNull();
  });
});

describe('AvanceFormulario', () => {
  it('sends the text, the hito and the links', async () => {
    const onConfirm = vi.fn(async () => null);
    const onClose = vi.fn();
    render(<AvanceFormulario open hitos={HITOS} contraparteName="Lucía Mena" onClose={onClose} onConfirm={onConfirm} />);
    const dialog = await screen.findByTestId('avance-dialogo');
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('avance-confirmar'));
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Escribe qué avanzaste.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByTestId('avance-texto'), { target: { value: 'Ajustamos la rúbrica.' } });
    fireEvent.change(within(dialog).getByTestId('avance-sobre'), { target: { value: K3 } });
    await act(async () => {
      fireEvent.click(within(dialog).getByTestId('avance-confirmar'));
    });
    expect(onConfirm).toHaveBeenCalledWith({ texto: 'Ajustamos la rúbrica.', links: [], hitoKey: K3 });
    expect(onClose).toHaveBeenCalled();
  });
});
