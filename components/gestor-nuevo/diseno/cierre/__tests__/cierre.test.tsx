// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: the screens of closing a promesa (PRD 8.5; S15b, unit part). Each form hands the page
 * nothing until its required fields are filled, and then exactly the act's keys; the views draw only what the data
 * carries (R4-DECISIONS (f): a promesa «En reclamo» without the reclamo's words shows the state and nothing else).
 * Invented people and ids only (SCENARIOS.md).
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AbrirReclamo,
  AvisoReclamo,
  BotonDeclararCumplimiento,
  CierrePromesa,
  DeclararCumplimiento,
  NaceDe,
  NuevaPromesaCaja,
  Reconocimientos,
  RegistroPosterior,
  ReparacionForm,
  RespuestaReparacion,
  SatisfaccionCierre,
  validarEnlaces,
  type CierreView,
  type ReclamoView,
  type ReconocimientoView,
} from '..';

const MARTA = 'Marta Ríos';
const LUCIA = 'Lucía Mena';
const HITO_KEY = '0e5a0000-0000-4000-8000-0000000000b1';
const OTRA_PROMESA = '0d5a0000-0000-4000-8000-000000000009';

afterEach(() => cleanup());

const CIERRE: CierreView = {
  nivel_alcanzado: 2,
  evidence_links: [{ url: 'https://ejemplo.test/pauta', label: 'Pauta de los encuentros' }],
  material_legado: [{ url: 'https://ejemplo.test/guia', label: 'Guía para preparar un encuentro' }],
  que_funciono: 'Que los niños eligieran el tema.',
  que_no_funciono: 'Dejar el último encuentro para fin de año.',
  que_recomiendo: 'Fijar las fechas en marzo.',
  declared_at: '2027-11-28T15:00:00Z',
  satisfaccion_at: null,
  reconocimiento: null,
  revoke_reason: null,
};

const RECLAMO: ReclamoView = {
  texto: 'El encuentro del tercer trimestre no alcanzó a realizarse.',
  opened_by_name: LUCIA,
  opened_at: '2027-12-02T15:00:00Z',
  reparaciones: [
    {
      reparacion_id: 'r2',
      round_no: 2,
      texto: 'Realizaré el encuentro pendiente en marzo.',
      nueva_promesa_follows: true,
      proposed_at: '2027-12-05T15:00:00Z',
      decision: 'pending',
      decision_comment: null,
      decided_at: null,
    },
    {
      reparacion_id: 'r1',
      round_no: 1,
      texto: 'Lo conversaré con las familias.',
      nueva_promesa_follows: false,
      proposed_at: '2027-12-03T15:00:00Z',
      decision: 'returned',
      decision_comment: 'Falta una fecha.',
      decided_at: '2027-12-04T15:00:00Z',
    },
  ],
};

describe('«Declarar cumplimiento»', () => {
  it('the page can disable the button with the reason, which is read with it', () => {
    const onClick = vi.fn();
    render(<BotonDeclararCumplimiento onClick={onClick} disabledReason="Disponible cuando cierres tus hitos" />);
    const button = screen.getByTestId('acto-declarar-cumplimiento');
    expect(button).toBeDisabled();
    const reason = screen.getByTestId('declarar-cumplimiento-motivo');
    expect(reason).toHaveTextContent('Disponible cuando cierres tus hitos');
    expect(button.getAttribute('aria-describedby')).toBe(reason.id);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('enabled, it calls the page', () => {
    const onClick = vi.fn();
    render(<BotonDeclararCumplimiento onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Declarar cumplimiento' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('declarar-cumplimiento-motivo')).toBeNull();
  });

  it('hands nothing while a field is missing, and says why', () => {
    const onConfirm = vi.fn();
    render(<DeclararCumplimiento open nivelPrometido={2} busy={false} error={null} onClose={() => {}} onConfirm={onConfirm} />);
    expect(screen.getByText('Prometiste llegar a En Desarrollo.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('cumplimiento-confirmar'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('Elige el nivel que alcanzaron.')).toBeInTheDocument();
    expect(screen.getByText('Agrega al menos un enlace a la evidencia.')).toBeInTheDocument();
    expect(screen.getByText('Agrega al menos un enlace al material de legado.')).toBeInTheDocument();
    expect(screen.getAllByText('Escribe esta parte; es necesaria.')).toHaveLength(3);
  });

  it('hands exactly the act keys once everything is filled', () => {
    const onConfirm = vi.fn();
    render(<DeclararCumplimiento open busy={false} error={null} onClose={() => {}} onConfirm={onConfirm} />);
    const dialog = screen.getByTestId('cumplimiento-dialogo');
    fireEvent.change(within(dialog).getByLabelText(/Nivel alcanzado/), { target: { value: '2' } });
    const ev = screen.getByTestId('cumplimiento-evidencia');
    fireEvent.change(within(ev).getByTestId('cumplimiento-evidencia-url'), { target: { value: 'https://ejemplo.test/pauta ' } });
    fireEvent.change(within(ev).getByTestId('cumplimiento-evidencia-label'), { target: { value: 'Pauta' } });
    fireEvent.click(within(ev).getByTestId('cumplimiento-evidencia-agregar'));
    expect(within(ev).getAllByTestId('cumplimiento-evidencia-fila')).toHaveLength(2);
    const le = screen.getByTestId('cumplimiento-legado');
    fireEvent.change(within(le).getByTestId('cumplimiento-legado-url'), { target: { value: 'https://ejemplo.test/guia' } });
    fireEvent.change(within(le).getByTestId('cumplimiento-legado-label'), { target: { value: 'Guía' } });
    fireEvent.change(screen.getByTestId('cumplimiento-que-funciono'), { target: { value: ' Uno ' } });
    fireEvent.change(screen.getByTestId('cumplimiento-que-no-funciono'), { target: { value: 'Dos' } });
    fireEvent.change(screen.getByTestId('cumplimiento-que-recomiendo'), { target: { value: 'Tres' } });
    fireEvent.click(screen.getByTestId('cumplimiento-confirmar'));
    expect(onConfirm).toHaveBeenCalledWith({
      nivelAlcanzado: 2,
      evidenceLinks: [{ url: 'https://ejemplo.test/pauta', label: 'Pauta' }],
      materialLegado: [{ url: 'https://ejemplo.test/guia', label: 'Guía' }],
      queFunciono: 'Uno',
      queNoFunciono: 'Dos',
      queRecomiendo: 'Tres',
    });
  });

  it('a link needs an https address and a line saying what it is', () => {
    const bad = validarEnlaces([{ url: 'http://ejemplo.test', label: '' }], 'x');
    expect(bad.ok).toBe(false);
    expect(bad.errores[0]).toEqual({
      url: 'Escribe una dirección completa que empiece con https://.',
      label: 'Escribe una línea que diga qué es.',
    });
    expect(validarEnlaces([{ url: '', label: '' }], 'falta').lista).toBe('falta');
    const long = Array.from({ length: 12 }, (_, i) => ({ url: `https://ejemplo.test/${'a'.repeat(600)}${i}`, label: 'b'.repeat(190) }));
    expect(validarEnlaces(long, 'x').lista).toBe('La lista es demasiado larga. Quita algún enlace o acorta las líneas.');
  });

  it('shows the route refusal inside the window', () => {
    render(<DeclararCumplimiento open busy={false} error="La promesa cambió." onClose={() => {}} onConfirm={() => {}} />);
    expect(screen.getByTestId('cumplimiento-error')).toHaveTextContent('La promesa cambió.');
  });
});

describe('the contraparte answers the promesa', () => {
  it('needs the reconocimiento to declare satisfacción', () => {
    const onSatisfaccion = vi.fn();
    const onAbrirReclamo = vi.fn();
    render(
      <SatisfaccionCierre
        realizadorName={MARTA}
        declaredAt="2027-11-28T15:00:00Z"
        puedeSatisfaccion
        puedeReclamo
        busy={null}
        error={null}
        onSatisfaccion={onSatisfaccion}
        onAbrirReclamo={onAbrirReclamo}
      />
    );
    expect(screen.getByText('Marta Ríos declaró el cumplimiento de la promesa el 28 de noviembre de 2027.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('acto-declarar-satisfaccion'));
    expect(onSatisfaccion).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe tu reconocimiento; es necesario para declarar satisfacción.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Reconocimiento/), { target: { value: ' Gracias, Marta. ' } });
    fireEvent.click(screen.getByTestId('acto-declarar-satisfaccion'));
    expect(onSatisfaccion).toHaveBeenCalledWith('Gracias, Marta.');
    fireEvent.click(screen.getByTestId('acto-abrir-reclamo'));
    expect(onAbrirReclamo).toHaveBeenCalledTimes(1);
  });

  it('draws nothing when no act is offered, and only the offered one otherwise', () => {
    const props = { realizadorName: MARTA, declaredAt: null, busy: null, error: null, onSatisfaccion: () => {}, onAbrirReclamo: () => {} };
    const { container, rerender } = render(<SatisfaccionCierre {...props} puedeSatisfaccion={false} puedeReclamo={false} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SatisfaccionCierre {...props} puedeSatisfaccion={false} puedeReclamo />);
    expect(screen.queryByTestId('acto-declarar-satisfaccion')).toBeNull();
    expect(screen.getByTestId('acto-abrir-reclamo')).toBeInTheDocument();
  });

  it('the reclamo says it is not blame and needs its words', () => {
    const onConfirm = vi.fn();
    render(<AbrirReclamo open realizadorName={MARTA} busy={false} error={null} onClose={() => {}} onConfirm={onConfirm} />);
    expect(screen.getByTestId('reclamo-no-es-culpa')).toHaveTextContent('Un reclamo no es una culpa');
    fireEvent.click(screen.getByTestId('reclamo-confirmar'));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('reclamo-campo'), { target: { value: 'Faltó un encuentro.' } });
    fireEvent.click(screen.getByTestId('reclamo-confirmar'));
    expect(onConfirm).toHaveBeenCalledWith('Faltó un encuentro.');
  });
});

describe('«El cierre de esta promesa»', () => {
  it('draws the declared cumplimiento with the level in words and the links', () => {
    render(<CierrePromesa state="cumplimiento_declarado" cierre={CIERRE} reclamo={null} realizadorName={MARTA} contraparteName={LUCIA} />);
    expect(screen.getByTestId('cierre-nivel-alcanzado')).toHaveTextContent('En Desarrollo');
    const ev = screen.getByTestId('cierre-evidencia');
    expect(within(ev).getByRole('link', { name: /Pauta de los encuentros/ })).toHaveAttribute('href', 'https://ejemplo.test/pauta');
    expect(screen.getByTestId('cierre-que-recomiendo')).toHaveTextContent('Fijar las fechas en marzo.');
    expect(screen.queryByTestId('cierre-paso-reclamo')).toBeNull();
  });

  it('a reader without the reclamo words sees «En reclamo» and nothing else of it', () => {
    render(<CierrePromesa state="en_reclamo" cierre={CIERRE} reclamo={null} realizadorName={MARTA} contraparteName={LUCIA} />);
    expect(screen.getByTestId('cierre-solo-en-reclamo')).toHaveTextContent('En reclamo');
    expect(screen.queryByTestId('reclamo-texto')).toBeNull();
    expect(screen.queryByTestId('reparacion-texto')).toBeNull();
  });

  it('with the words, the reclamo and each round in order, with its answer', () => {
    render(
      <CierrePromesa state="en_reclamo" cierre={CIERRE} reclamo={RECLAMO} realizadorName={MARTA} contraparteName={LUCIA}>
        <p data-testid="paso-de-la-pagina">x</p>
      </CierrePromesa>
    );
    expect(screen.queryByTestId('cierre-solo-en-reclamo')).toBeNull();
    expect(screen.getByTestId('reclamo-texto')).toHaveTextContent(RECLAMO.texto);
    const textos = screen.getAllByTestId('reparacion-texto').map((n) => n.textContent);
    expect(textos).toEqual(['«Lo conversaré con las familias.»', '«Realizaré el encuentro pendiente en marzo.»']);
    expect(screen.getAllByTestId('reparacion-decision').map((n) => n.textContent)).toEqual(['Devuelta', 'Espera respuesta']);
    expect(screen.getByTestId('reparacion-comentario')).toHaveTextContent('«Falta una fecha.»');
    expect(screen.getByTestId('paso-de-la-pagina')).toBeInTheDocument();
  });

  it('a satisfied promesa shows the reconocimiento; a revoked one its reason; none draws nothing', () => {
    const { rerender, container } = render(
      <CierrePromesa
        state="cumplida"
        cierre={{ ...CIERRE, satisfaccion_at: '2027-12-01T15:00:00Z', reconocimiento: 'Gracias por el camino.' }}
        reclamo={null}
        realizadorName={MARTA}
        contraparteName={LUCIA}
      />
    );
    expect(screen.getByTestId('cierre-reconocimiento')).toHaveTextContent('«Gracias por el camino.»');
    expect(screen.getByText('Satisfacción de Lucía Mena')).toBeInTheDocument();
    rerender(
      <CierrePromesa
        state="revocada"
        cierre={{ ...CIERRE, declared_at: null, revoke_reason: 'Cambió el horario del curso.' }}
        reclamo={null}
        realizadorName={MARTA}
        contraparteName={LUCIA}
      />
    );
    expect(screen.getByTestId('cierre-motivo')).toHaveTextContent('Cambió el horario del curso.');
    rerender(<CierrePromesa state="prometida" cierre={null} reclamo={null} realizadorName={MARTA} contraparteName={LUCIA} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('the page notice says a reclamo is not blame', () => {
    render(<AvisoReclamo />);
    expect(screen.getByTestId('aviso-reclamo')).toHaveTextContent(
      'Un reclamo no es una culpa: nombra la diferencia entre lo prometido y lo recibido, para hacerse cargo juntos.'
    );
  });
});

describe('reparación', () => {
  it('the realizador proposes it with or without a new promesa', () => {
    const onConfirm = vi.fn();
    render(
      <ReparacionForm contraparteName={LUCIA} practicaName="Encuentros de familia" devueltaComentario="Falta una fecha." busy={false} error={null} onConfirm={onConfirm} />
    );
    expect(screen.getByTestId('reparacion-form-devuelta')).toHaveTextContent('«Falta una fecha.»');
    expect(screen.getByText('Lucía podrá aceptarla o devolvértela con un comentario.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('acto-proponer-reparacion'));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Cómo me hago cargo/), { target: { value: 'Haré el encuentro en marzo.' } });
    fireEvent.click(screen.getByLabelText('Haré una nueva promesa a partir de esta'));
    fireEvent.click(screen.getByTestId('acto-proponer-reparacion'));
    expect(onConfirm).toHaveBeenCalledWith({ texto: 'Haré el encuentro en marzo.', nuevaPromesaFollows: true });
  });

  it('the contraparte accepts, or returns it only with a comment', () => {
    const onAceptar = vi.fn();
    const onDevolver = vi.fn();
    render(
      <RespuestaReparacion realizadorName={MARTA} puedeAceptar puedeDevolver busy={null} error={null} onAceptar={onAceptar} onDevolver={onDevolver} />
    );
    fireEvent.click(screen.getByTestId('acto-devolver-reparacion'));
    expect(onDevolver).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe un comentario; es necesario para devolver.')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('respuesta-reparacion-comentario'), { target: { value: 'Falta la fecha.' } });
    fireEvent.click(screen.getByTestId('acto-devolver-reparacion'));
    expect(onDevolver).toHaveBeenCalledWith('Falta la fecha.');
    fireEvent.click(screen.getByTestId('acto-aceptar-reparacion'));
    expect(onAceptar).toHaveBeenCalledTimes(1);
  });

  it('the new promesa box names where it comes from and calls the page', () => {
    const onStart = vi.fn();
    render(<NuevaPromesaCaja comprometida practicaName="Encuentros de familia" busy={false} error={null} onStart={onStart} />);
    expect(screen.getByTestId('nueva-promesa-caja')).toHaveTextContent('«Nace de la promesa Encuentros de familia»');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar la nueva promesa' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});

describe('reconocimientos', () => {
  const LIST: ReconocimientoView[] = [
    { reconocimiento_id: 'a', hito_key: HITO_KEY, author_name: 'Carla Núñez', texto: 'Gracias por abrir el camino.', created_at: '2027-05-31T15:00:00Z', mine: false },
    { reconocimiento_id: 'b', hito_key: null, author_name: 'Irene Soto', texto: 'Qué buen cierre.', created_at: '2027-12-01T15:00:00Z', mine: true },
  ];

  it('keeps those of its hito and has no form unless allowed', () => {
    render(<Reconocimientos reconocimientos={LIST} hitoKey={HITO_KEY} puede={false} busy={false} error={null} onAdd={() => {}} />);
    const items = screen.getAllByTestId('reconocimiento');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('Carla Núñez');
    expect(screen.queryByTestId('reconocimiento-form')).toBeNull();
  });

  it('nothing to read and nothing to add draws nothing', () => {
    const { container } = render(<Reconocimientos reconocimientos={[]} hitoKey={null} puede={false} busy={false} error={null} onAdd={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('adds a short one (280 at most) and empties the field when the page says it is done', async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    render(<Reconocimientos reconocimientos={LIST} hitoKey={null} puede busy={false} error={null} onAdd={onAdd} />);
    expect(screen.getByText('Tu reconocimiento')).toBeInTheDocument();
    const field = screen.getByLabelText(/Deja un reconocimiento/) as HTMLTextAreaElement;
    expect(field.maxLength).toBe(280);
    fireEvent.click(screen.getByTestId('reconocimiento-dejar'));
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'Gracias, Marta.' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('reconocimiento-dejar'));
    });
    expect(onAdd).toHaveBeenCalledWith('Gracias, Marta.', null);
    expect(field.value).toBe('');
  });
});

describe('the two lines', () => {
  it('«Registro posterior» with the level in words and its month, only when given', () => {
    const { container, rerender } = render(<RegistroPosterior registro={{ nivel: 3, registered_month: '2027-09' }} />);
    expect(screen.getByTestId('registro-posterior')).toHaveTextContent('Registro posterior:Avanzado(septiembre de 2027)');
    rerender(<RegistroPosterior registro={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('«Nace de» links to the earlier promesa', () => {
    render(<NaceDe naceDe={{ promesa_id: OTRA_PROMESA, practica_name: 'Encuentros de familia', state: 'cerrada_con_reparacion' }} />);
    expect(screen.getByText('Nace de la promesa «Encuentros de familia».')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver promesa: Encuentros de familia' })).toHaveAttribute('href', `/diseno/promesas/${OTRA_PROMESA}`);
  });
});
