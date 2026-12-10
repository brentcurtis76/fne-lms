// @vitest-environment jsdom
/**
 * Release GC4, part C2a: the editor's five pop-up views in the new look, each alone (not wired into the page
 * yet), gc4.md Part 2 E-13 and Part 3: each pop-up opens with today's texts, ids and test ids; the four kit
 * pop-ups close by Escape, the veil, the kit X and «Cancelar»/«Cerrar» through the page's setter; the delete
 * confirm (builder A's piece, as the editor will use it) does not close by Escape or the veil; the preview's
 * first focus is «Cerrar vista previa»; with a copy of the page's Escape handler around them, one Escape closes
 * only the top thing. Levels: a nameless `NivelMarca` beside the unchanged label. Every value is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ObjetivoDialogoNuevo from '@/components/gestor-nuevo/constructor/ObjetivoDialogoNuevo';
import ModuloDialogoNuevo from '@/components/gestor-nuevo/constructor/ModuloDialogoNuevo';
import IndicadorDialogoNuevo from '@/components/gestor-nuevo/constructor/IndicadorDialogoNuevo';
import VersionesDialogoNuevo from '@/components/gestor-nuevo/constructor/VersionesDialogoNuevo';
import VistaPreviaNuevo from '@/components/gestor-nuevo/constructor/VistaPreviaNuevo';
import ConfirmarEliminarDialogoNuevo from '@/components/gestor-nuevo/constructor/ConfirmarEliminarDialogoNuevo';
import { ENTITY_LABELS } from '@/types/assessment-builder';
import {
  AnfitrionEscape,
  formularioIndicador,
  indicador,
  indicadorProps,
  modulo,
  moduloProps,
  objetivo,
  objetivoProps,
  version,
  versionesProps,
  vistaPreviaProps,
} from '../../../helpers/gc4C2aFakes';

const fetchSpy = vi.fn();
const user = () => userEvent.setup({ pointerEventsCheck: 0 });
const veil = () => document.querySelector('[data-kit="dialog-veil"]') as HTMLElement;
const dialog = () => screen.getByRole('dialog');
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(() => {
  // No view asks the server for anything.
  expect(fetchSpy).not.toHaveBeenCalled();
  cleanup();
  vi.unstubAllGlobals();
  fetchSpy.mockReset();
});

/** The four ways a kit pop-up closes; each must call the page's setter with `false`, once. */
const CIERRES: Array<[string, (u: ReturnType<typeof user>, closeWord: string) => Promise<void>]> = [
  ['Escape', async (u) => { await u.keyboard('{Escape}'); }],
  ['the veil', async (u) => { await u.click(veil()); }],
  ['the kit X «Cerrar»', async (u) => { await u.click(within(dialog()).getAllByRole('button', { name: 'Cerrar' })[0]); }],
  ['the footer button', async (u, closeWord) => { await u.click(within(dialog()).getAllByRole('button', { name: closeWord }).at(-1)!); }],
];

describe('E-13 pop-up 1: objective', () => {
  it('closed: nothing drawn', () => {
    render(<ObjetivoDialogoNuevo {...objetivoProps({ isObjectiveModalOpen: false })} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('new: today\'s title, field ids, placeholders, «Crear»; the kit\'s medium size', () => {
    render(<ObjetivoDialogoNuevo {...objetivoProps()} />);
    expect(dialog()).toHaveAccessibleName(`Nuevo ${ENTITY_LABELS.objective}`);
    expect(dialog().className).toContain('max-w-md');
    const name = screen.getByLabelText(/^Nombre/);
    expect(name).toHaveAttribute('id', 'objective-name');
    expect(name).toHaveAttribute('placeholder', 'Ej: Proceso Generativo 1');
    expect(name).toHaveValue('Proceso inventado');
    const desc = screen.getByLabelText('Descripción');
    expect(desc).toHaveAttribute('id', 'objective-description');
    expect(desc).toHaveAttribute('placeholder', 'Descripción del objetivo...');
    expect(desc).toHaveAttribute('rows', '2');
    expect(button('Crear')).toBeEnabled();
    expect(button('Cancelar')).toBeInTheDocument();
    // No aria the page does not have today beyond the kit's own (accepted, D4).
    expect(name).not.toHaveAttribute('aria-required');
    expect(name).not.toHaveAttribute('aria-describedby');
  });

  it('editing: «Editar …» and «Actualizar»; saving: «Guardando...» disabled', () => {
    const { rerender } = render(<ObjetivoDialogoNuevo {...objetivoProps({ editingObjective: objetivo() })} />);
    expect(dialog()).toHaveAccessibleName(`Editar ${ENTITY_LABELS.objective}`);
    expect(button('Actualizar')).toBeEnabled();
    rerender(<ObjetivoDialogoNuevo {...objetivoProps({ editingObjective: objetivo(), isSaving: true })} />);
    expect(button('Guardando...')).toBeDisabled();
  });

  it('typing goes to the page\'s setter with today\'s spread; saving calls the page\'s handler', async () => {
    const props = objetivoProps();
    render(<ObjetivoDialogoNuevo {...props} />);
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: 'Otro' } });
    expect(props.setObjectiveForm).toHaveBeenLastCalledWith({ name: 'Otro', description: 'Un proceso inventado' });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Nueva' } });
    expect(props.setObjectiveForm).toHaveBeenLastCalledWith({ name: 'Proceso inventado', description: 'Nueva' });
    await user().click(button('Crear'));
    expect(props.handleSaveObjective).toHaveBeenCalledTimes(1);
  });

  it.each(CIERRES)('closes by %s through the page\'s setter', async (_label, close) => {
    const props = objetivoProps();
    render(<ObjetivoDialogoNuevo {...props} />);
    await close(user(), 'Cancelar');
    expect(props.setIsObjectiveModalOpen).toHaveBeenCalledWith(false);
    expect(props.handleSaveObjective).not.toHaveBeenCalled();
  });
});

describe('E-13 pop-up 2: module', () => {
  it('new: today\'s title, ids, placeholders and the two plain hints', () => {
    render(<ModuloDialogoNuevo {...moduloProps()} />);
    expect(dialog()).toHaveAccessibleName(`Nueva ${ENTITY_LABELS.module}`);
    expect(dialog().className).toContain('max-w-md');
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('id', 'module-name');
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('placeholder', 'Ej: Conocimiento del Estudiante');
    expect(screen.getByLabelText('Descripción')).toHaveAttribute('id', 'module-description');
    expect(screen.getByLabelText('Instrucciones')).toHaveAttribute('id', 'module-instructions');
    expect(screen.getByLabelText('Instrucciones')).toHaveAttribute(
      'placeholder',
      'Ej: Para evaluar esta práctica, revise los registros de entrevistas individuales y compare con el plan de acompañamiento...'
    );
    expect(
      screen.getByText('Breve resumen de esta práctica. Aparece como subtítulo bajo el nombre — siempre visible para el evaluador. (1-2 oraciones)')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Guía detallada para el evaluador. Aparece en un recuadro azul al expandir la sección. Explica qué evidencia buscar y cómo evaluar los indicadores.')
    ).toBeInTheDocument();
    // The hints stay plain lines, not linked to the fields (as today).
    expect(screen.getByLabelText('Descripción')).not.toHaveAttribute('aria-describedby');
    expect(button('Crear')).toBeEnabled();
  });

  it('editing and saving; setter and handler are the page\'s', async () => {
    const props = moduloProps({ editingModule: modulo() });
    const { rerender } = render(<ModuloDialogoNuevo {...props} />);
    expect(dialog()).toHaveAccessibleName(`Editar ${ENTITY_LABELS.module}`);
    fireEvent.change(screen.getByLabelText('Instrucciones'), { target: { value: 'Otra guía' } });
    expect(props.setModuleForm).toHaveBeenLastCalledWith({ name: 'Práctica inventada', description: 'Resumen inventado', instructions: 'Otra guía' });
    await user().click(button('Actualizar'));
    expect(props.handleSaveModule).toHaveBeenCalledTimes(1);
    rerender(<ModuloDialogoNuevo {...props} isSaving />);
    expect(button('Guardando...')).toBeDisabled();
  });

  it.each(CIERRES)('closes by %s through the page\'s setter', async (_label, close) => {
    const props = moduloProps();
    render(<ModuloDialogoNuevo {...props} />);
    await close(user(), 'Cancelar');
    expect(props.setIsModuleModalOpen).toHaveBeenCalledWith(false);
  });
});

describe('E-13 pop-up 3: indicator', () => {
  it('cobertura (new): today\'s title, ids, options, hints, save test id; wide', () => {
    render(<IndicadorDialogoNuevo {...indicadorProps()} />);
    expect(dialog()).toHaveAccessibleName('Nuevo Indicador');
    expect(dialog().className).toContain('max-w-2xl');
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('id', 'indicator-name');
    expect(screen.getByLabelText('Código')).toHaveAttribute('id', 'indicator-code');
    expect(screen.getByLabelText('Código')).toHaveAttribute('placeholder', 'Ej: P1.1');
    expect(screen.getByLabelText('Descripción')).toHaveAttribute('id', 'indicator-description');
    expect(screen.getByLabelText('Orientaciones para interpretar el indicador')).toHaveAttribute('id', 'indicator-evaluation-guidance');
    expect(screen.getByText(/^Instrucciones para la IA al generar el informe/)).toHaveTextContent(
      'Ejemplo: "Realizar esto más de una vez al año no es necesario — no señalar baja frecuencia como problema."'
    );
    const category = screen.getByLabelText(/^Categoría/);
    expect(category).toHaveAttribute('id', 'indicator-category');
    expect(category).toBeEnabled();
    expect(Array.from((category as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      'Cobertura (Sí/No)',
      'Frecuencia (Número)',
      'Profundidad (Niveles 0-4)',
      'Traspaso (Evidencia + Sugerencias)',
      'Detalle (Selección múltiple)',
    ]);
    expect(screen.queryByText('El primer indicador de cada práctica siempre es de tipo Cobertura')).toBeNull();
    expect(screen.getByTestId('indicator-save-btn')).toHaveTextContent('Crear');
    expect(screen.queryByTestId('frequency-min')).toBeNull();
  });

  it('first indicator locked: category disabled, no «Detalle», today\'s line', () => {
    render(<IndicadorDialogoNuevo {...indicadorProps({ isFirstIndicatorLocked: true })} />);
    const category = screen.getByLabelText(/^Categoría/) as HTMLSelectElement;
    expect(category).toBeDisabled();
    expect(Array.from(category.options).map((o) => o.value)).not.toContain('detalle');
    expect(screen.getByText('El primer indicador de cada práctica siempre es de tipo Cobertura')).toBeInTheDocument();
  });

  it('changing the category goes to the page\'s setter', () => {
    const props = indicadorProps();
    render(<IndicadorDialogoNuevo {...props} />);
    fireEvent.change(screen.getByLabelText(/^Categoría/), { target: { value: 'profundidad' } });
    expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...props.indicatorForm, category: 'profundidad' });
  });

  it('editing and saving: «Editar Indicador», «Actualizar», «Guardando...»', async () => {
    const props = indicadorProps({ editingIndicator: indicador() });
    const { rerender } = render(<IndicadorDialogoNuevo {...props} />);
    expect(dialog()).toHaveAccessibleName('Editar Indicador');
    await user().click(screen.getByTestId('indicator-save-btn'));
    expect(props.handleSaveIndicator).toHaveBeenCalledTimes(1);
    rerender(<IndicadorDialogoNuevo {...props} isSaving />);
    expect(screen.getByTestId('indicator-save-btn')).toHaveTextContent('Guardando...');
    expect(screen.getByTestId('indicator-save-btn')).toBeDisabled();
  });

  describe('frecuencia', () => {
    const frec = (over = {}) => formularioIndicador({ category: 'frecuencia', frequencyUnit: 'dia', frequencyUnitOptions: ['dia', 'semana'], ...over });

    it('today\'s texts, test ids and ids; the page\'s check is asked only here', () => {
      const props = indicadorProps({ indicatorForm: frec() });
      render(<IndicadorDialogoNuevo {...props} />);
      expect(screen.getByText('(selecciona al menos uno)')).toBeInTheDocument();
      expect(screen.getByText('El docente podrá elegir entre estas opciones al responder')).toBeInTheDocument();
      for (const unit of ['dia', 'semana', 'mes', 'trimestre', 'semestre', 'año']) {
        expect(screen.getByTestId(`frequency-allowed-unit-${unit}`)).toHaveAttribute('type', 'checkbox');
      }
      expect(screen.getByTestId('frequency-allowed-unit-dia')).toBeChecked();
      expect(screen.getByTestId('frequency-allowed-unit-mes')).not.toBeChecked();
      expect(screen.getByLabelText('Por día')).toBe(screen.getByTestId('frequency-allowed-unit-dia'));
      const def = screen.getByTestId('frequency-default-unit');
      expect(def).toHaveAttribute('id', 'frequency-default-unit');
      expect(screen.getByLabelText(/^Período por defecto/)).toBe(def);
      expect(Array.from((def as HTMLSelectElement).options).map((o) => o.textContent)).toEqual(['Por día', 'Por semana']);
      expect(screen.getByText('Se muestra seleccionado al docente hasta que elija otro período permitido')).toBeInTheDocument();
      expect(screen.getByText('El puntaje del indicador se normaliza entre el mínimo y el máximo. Requerido para publicar.')).toBeInTheDocument();
      expect(screen.getByLabelText('Valor mínimo')).toBe(screen.getByTestId('frequency-min'));
      expect(screen.getByLabelText('Valor máximo')).toBe(screen.getByTestId('frequency-max'));
      expect(screen.getByLabelText('Paso')).toBe(screen.getByTestId('frequency-step'));
      expect(screen.getByTestId('frequency-min')).toHaveAttribute('id', 'frequency-min');
      expect(screen.getByTestId('frequency-max')).toHaveAttribute('id', 'frequency-max');
      expect(screen.getByTestId('frequency-step')).toHaveAttribute('id', 'frequency-step');
      expect(screen.getByTestId('frequency-step')).toHaveAttribute('min', '0');
      expect(screen.getByTestId('frequency-min')).toHaveValue(0);
      expect(props.checkFrequencyConfig).toHaveBeenCalled();
      expect(screen.queryByTestId('frequency-config-hint')).toBeNull();
      expect(screen.queryByText('Debes seleccionar al menos un período')).toBeNull();
    });

    it('the page\'s check is not asked for another category', () => {
      const props = indicadorProps();
      render(<IndicadorDialogoNuevo {...props} />);
      expect(props.checkFrequencyConfig).not.toHaveBeenCalled();
    });

    it('a failing check shows «Para publicar: …» with its first error', () => {
      render(
        <IndicadorDialogoNuevo
          {...indicadorProps({ indicatorForm: frec(), checkFrequencyConfig: () => ({ valid: false, errors: ['Falta el máximo inventado', 'otro'] }) })}
        />
      );
      expect(screen.getByTestId('frequency-config-hint')).toHaveTextContent('Para publicar: Falta el máximo inventado');
    });

    it('ticking and unticking periods: today\'s handler (the default period follows)', () => {
      const form = frec();
      const props = indicadorProps({ indicatorForm: form });
      render(<IndicadorDialogoNuevo {...props} />);
      fireEvent.click(screen.getByTestId('frequency-allowed-unit-mes'));
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, frequencyUnitOptions: ['dia', 'semana', 'mes'] });
      fireEvent.click(screen.getByTestId('frequency-allowed-unit-dia'));
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, frequencyUnitOptions: ['semana'], frequencyUnit: 'semana' });
      fireEvent.click(screen.getByTestId('frequency-allowed-unit-semana'));
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, frequencyUnitOptions: ['dia'], frequencyUnit: 'dia' });
      fireEvent.change(screen.getByTestId('frequency-max'), { target: { value: '12' } });
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, frequencyMax: '12' });
      fireEvent.change(screen.getByTestId('frequency-default-unit'), { target: { value: 'semana' } });
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, frequencyUnit: 'semana' });
    });

    it('no period chosen: today\'s red line', () => {
      render(<IndicadorDialogoNuevo {...indicadorProps({ indicatorForm: frec({ frequencyUnitOptions: [], frequencyUnit: '' }) })} />);
      expect(screen.getByText('Debes seleccionar al menos un período')).toBeInTheDocument();
    });
  });

  it('traspaso: today\'s sample of the two disabled fields', () => {
    render(<IndicadorDialogoNuevo {...indicadorProps({ indicatorForm: formularioIndicador({ category: 'traspaso' }) })} />);
    expect(screen.getByText('Vista previa de campos Traspaso')).toBeInTheDocument();
    expect(screen.getByText('Los docentes verán estos dos campos al responder este indicador')).toBeInTheDocument();
    expect(screen.getByText('Enlace de Evidencia (URL)')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('https://...')).toBeDisabled();
    expect(screen.getByText('Sugerencias de Mejora')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Describe las sugerencias de mejora...')).toBeDisabled();
  });

  describe('detalle', () => {
    it('two empty options: no remove button, «Agregar opción», today\'s red line', () => {
      const props = indicadorProps({ indicatorForm: formularioIndicador({ category: 'detalle' }) });
      render(<IndicadorDialogoNuevo {...props} />);
      expect(screen.getByText('(mínimo 2, máximo 15)')).toBeInTheDocument();
      expect(screen.getByText('El evaluador podrá marcar todas las que aplican')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Opción 1')).toHaveAttribute('maxLength', '200');
      expect(screen.getByPlaceholderText('Opción 2')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Eliminar opción' })).toBeNull();
      expect(screen.getByText('Debes ingresar al menos 2 opciones')).toBeInTheDocument();
      fireEvent.click(button('Agregar opción'));
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...props.indicatorForm, detalleOptions: ['', '', ''] });
    });

    it('three filled options: remove buttons with today\'s name (no title), editing and removing by today\'s handlers', () => {
      const form = formularioIndicador({ category: 'detalle', detalleOptions: ['a', 'b', 'c'] });
      const props = indicadorProps({ indicatorForm: form });
      render(<IndicadorDialogoNuevo {...props} />);
      const removes = screen.getAllByRole('button', { name: 'Eliminar opción' });
      expect(removes).toHaveLength(3);
      expect(removes[0]).not.toHaveAttribute('title');
      expect(removes[0]).toHaveAttribute('type', 'button');
      expect(screen.queryByText('Debes ingresar al menos 2 opciones')).toBeNull();
      fireEvent.click(removes[1]);
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, detalleOptions: ['a', 'c'] });
      fireEvent.change(screen.getByPlaceholderText('Opción 3'), { target: { value: 'z' } });
      expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, detalleOptions: ['a', 'b', 'z'] });
    });

    it('fifteen options: no «Agregar opción»', () => {
      const form = formularioIndicador({ category: 'detalle', detalleOptions: Array.from({ length: 15 }, (_, i) => `o${i}`) });
      render(<IndicadorDialogoNuevo {...indicadorProps({ indicatorForm: form })} />);
      expect(screen.queryByRole('button', { name: 'Agregar opción' })).toBeNull();
    });
  });

  it('profundidad: the five unchanged labels, each with a nameless NivelMarca 0-4 beside it; today\'s setter per field', () => {
    const form = formularioIndicador({ category: 'profundidad', level3Descriptor: 'Ya' });
    const props = indicadorProps({ indicatorForm: form });
    render(<IndicadorDialogoNuevo {...props} />);
    expect(screen.getByText('(al menos uno requerido)')).toBeInTheDocument();
    const labels = ['Nivel 0 - No implementado', 'Nivel 1 - Inicial', 'Nivel 2 - En desarrollo', 'Nivel 3 - Consolidado', 'Nivel 4 - Ejemplar'];
    labels.forEach((label, nivel) => {
      const el = screen.getByText(label);
      expect(el.tagName).toBe('LABEL');
      expect(el).not.toHaveAttribute('for');
      const marca = within(el.parentElement as HTMLElement).getByTestId('nivel-marca');
      expect(marca.querySelectorAll('[data-on="true"]')).toHaveLength(nivel);
      // No name beside the bars: the label beside it says the level.
      expect(marca).toHaveTextContent('');
      expect(screen.getByPlaceholderText(`Descriptor para nivel ${nivel}...`)).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('Descriptor para nivel 3...')).toHaveValue('Ya');
    fireEvent.change(screen.getByPlaceholderText('Descriptor para nivel 2...'), { target: { value: 'Algo' } });
    expect(props.setIndicatorForm).toHaveBeenLastCalledWith({ ...form, level2Descriptor: 'Algo' });
  });

  it.each(CIERRES)('closes by %s through the page\'s setter', async (_label, close) => {
    const props = indicadorProps();
    render(<IndicadorDialogoNuevo {...props} />);
    await close(user(), 'Cancelar');
    expect(props.setIsIndicatorModalOpen).toHaveBeenCalledWith(false);
    expect(props.handleSaveIndicator).not.toHaveBeenCalled();
  });
});

describe('E-13 pop-up 4: versions', () => {
  it('loading: «Cargando versiones...»', () => {
    render(<VersionesDialogoNuevo {...versionesProps({ loadingVersions: true })} />);
    expect(dialog()).toHaveAccessibleName('Historial de Versiones');
    expect(screen.getByText('Cargando versiones...')).toBeInTheDocument();
  });

  it('empty: today\'s two lines', () => {
    render(<VersionesDialogoNuevo {...versionesProps({ versions: [] })} />);
    expect(screen.getByText('No hay versiones publicadas aún.')).toBeInTheDocument();
    expect(screen.getByText('Publica el template para crear la primera versión.')).toBeInTheDocument();
  });

  it('list: version, the date as today, the counts (objectives only when > 0)', () => {
    const v1 = version();
    const v2 = version({ id: 'ver-2', version: 2, stats: { objectives: 0, modules: 1, indicators: 4 } });
    render(<VersionesDialogoNuevo {...versionesProps({ versions: [v1, v2] })} />);
    expect(screen.getByText('Versión 1')).toBeInTheDocument();
    expect(screen.getByText('Versión 2')).toBeInTheDocument();
    const date = new Date(v1.createdAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    expect(screen.getAllByText(date)).toHaveLength(2);
    expect(screen.getByText('2 objetivos')).toBeInTheDocument();
    expect(screen.queryByText('0 objetivos')).toBeNull();
    expect(screen.getByText('3 prácticas generativas')).toBeInTheDocument();
    expect(screen.getByText('4 indicadores')).toBeInTheDocument();
  });

  it('today\'s unlabelled «×» is gone: the kit X «Cerrar» and the footer «Cerrar»', () => {
    render(<VersionesDialogoNuevo {...versionesProps()} />);
    expect(within(dialog()).queryByText('×')).toBeNull();
    expect(within(dialog()).getAllByRole('button', { name: 'Cerrar' })).toHaveLength(2);
  });

  it.each(CIERRES)('closes by %s through the page\'s setter', async (_label, close) => {
    const props = versionesProps();
    render(<VersionesDialogoNuevo {...props} />);
    await close(user(), 'Cerrar');
    expect(props.setIsVersionHistoryOpen).toHaveBeenCalledWith(false);
  });
});

describe('E-13 pop-up 5: preview (hand-made shell)', () => {
  it.each([
    ['closed', { isPreviewOpen: false }],
    ['no module', { previewModule: null }],
  ])('%s: nothing drawn', (_label, over) => {
    const { container } = render(<VistaPreviaNuevo {...vistaPreviaProps(over)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('today\'s role, aria and title; the first focus on «Cerrar vista previa»', () => {
    render(<VistaPreviaNuevo {...vistaPreviaProps()} />);
    const box = dialog();
    expect(box).toHaveAttribute('aria-modal', 'true');
    expect(box).toHaveAttribute('aria-labelledby', 'preview-modal-title');
    expect(document.getElementById('preview-modal-title')).toHaveTextContent('Vista Previa del Evaluador');
    expect(box).toHaveAccessibleName('Vista Previa del Evaluador');
    expect(screen.getByText('Así verá esta práctica quien complete el registro')).toBeInTheDocument();
    expect(document.activeElement).toBe(button('Cerrar vista previa'));
    // No kit X «Cerrar» beside today's own.
    expect(within(box).queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });

  it('closes by its X and by the veil through the page\'s setter; Escape is the page\'s (E:318), not the view\'s', async () => {
    const props = vistaPreviaProps();
    render(<VistaPreviaNuevo {...props} />);
    const u = user();
    await u.keyboard('{Escape}');
    expect(props.setIsPreviewOpen).not.toHaveBeenCalled();
    await u.click(button('Cerrar vista previa'));
    expect(props.setIsPreviewOpen).toHaveBeenLastCalledWith(false);
    (props.setIsPreviewOpen as ReturnType<typeof vi.fn>).mockClear();
    await u.click(screen.getByTestId('vista-previa-nuevo-velo'));
    expect(props.setIsPreviewOpen).toHaveBeenLastCalledWith(false);
    (props.setIsPreviewOpen as ReturnType<typeof vi.fn>).mockClear();
    await u.click(dialog());
    expect(props.setIsPreviewOpen).not.toHaveBeenCalled();
  });

  it('no answer yet: the module, instructions in a neutral notice, only the first indicator, today\'s hint and note', () => {
    render(<VistaPreviaNuevo {...vistaPreviaProps()} />);
    expect(screen.getByRole('heading', { level: 4, name: 'Práctica de muestra' })).toBeInTheDocument();
    expect(screen.getByText('Resumen de muestra')).toBeInTheDocument();
    expect(screen.getByText('Instrucciones de muestra').closest('[data-tone]')).toHaveAttribute('data-tone', 'neutral');
    const first = screen.getByRole('heading', { level: 5, name: 'Indicador de cobertura' });
    expect(screen.queryByRole('heading', { level: 5, name: 'Indicador de frecuencia' })).toBeNull();
    const card = first.parentElement as HTMLElement;
    expect(within(card).getByText('Cobertura').closest('[data-tone]')).toHaveAttribute('data-tone', 'neutral');
    expect(within(card).getByText('C1.1')).toBeInTheDocument();
    expect(within(card).getByText('Si se hace')).toBeInTheDocument();
    expect(screen.getByText('Seleccione Sí o No para ver cómo se comporta el registro')).toBeInTheDocument();
    const note = screen.getByText('Comportamiento real:');
    expect(note.closest('[data-tone]')).toHaveAttribute('data-tone', 'neutral');
    expect(note.closest('[data-tone]')).toHaveTextContent(
      'Comportamiento real: El primer indicador (Cobertura) actúa como filtro. Pruebe seleccionando Sí o No arriba para ver cómo cambia la vista del evaluador.'
    );
  });

  it('the Sí/No answers go to the page\'s setter', () => {
    const props = vistaPreviaProps();
    render(<VistaPreviaNuevo {...props} />);
    fireEvent.click(screen.getByLabelText('Sí'));
    expect(props.setPreviewCoberturaAnswer).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByLabelText('No'));
    expect(props.setPreviewCoberturaAnswer).toHaveBeenLastCalledWith(false);
  });

  it('«Sí»: every indicator in display order, per category; levels with a nameless NivelMarca beside the digit', () => {
    render(<VistaPreviaNuevo {...vistaPreviaProps({ previewCoberturaAnswer: true })} />);
    expect(screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent)).toEqual([
      'Indicador de cobertura',
      'Indicador de frecuencia',
      'Indicador profundo',
      'Indicador de traspaso',
      'Indicador de detalle',
      'Detalle sin opciones',
    ]);
    expect(screen.getByLabelText('Sí')).toBeChecked();
    expect(screen.getByPlaceholderText('Valor')).toBeDisabled();
    const prof = screen.getByRole('heading', { level: 5, name: 'Indicador profundo' }).parentElement as HTMLElement;
    const marcas = within(prof).getAllByTestId('nivel-marca');
    expect(marcas.map((m) => m.querySelectorAll('[data-on="true"]').length)).toEqual([0, 2, 4]);
    marcas.forEach((m) => expect(m).toHaveTextContent(''));
    expect(within(prof).getByText('0:').tagName).toBe('STRONG');
    expect(within(prof).getByText('Del todo')).toBeInTheDocument();
    expect(screen.getByText('Adjunte link a carpeta con evidencia de sus respuestas')).toBeInTheDocument();
    expect(screen.getByText('El archivo enlazado debe ser accesible para cualquier persona con el link')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('¿Con la experiencia adquirida, qué mejoras sugieres...?')).toBeDisabled();
    expect(screen.getAllByText('Selecciona todas las que aplican:')).toHaveLength(2);
    expect(screen.getByLabelText('Opción uno')).toBeDisabled();
    expect(screen.getByText('Sin opciones definidas')).toBeInTheDocument();
    expect(screen.queryByText('Seleccione Sí o No para ver cómo se comporta el registro')).toBeNull();
  });

  it('«No»: only the first indicator and today\'s two lines', () => {
    render(<VistaPreviaNuevo {...vistaPreviaProps({ previewCoberturaAnswer: false })} />);
    expect(screen.getAllByRole('heading', { level: 5 })).toHaveLength(1);
    expect(screen.getByText('Esta práctica no se implementa en este establecimiento')).toBeInTheDocument();
    expect(screen.getByText('Los demás indicadores no se mostrarán al evaluador')).toBeInTheDocument();
  });

  it('indicators not loaded yet, and none', () => {
    const { rerender } = render(<VistaPreviaNuevo {...vistaPreviaProps({ previewModule: modulo({ indicatorsLoaded: false }) })} />);
    expect(screen.getByText('Cargando indicadores...')).toBeInTheDocument();
    rerender(<VistaPreviaNuevo {...vistaPreviaProps({ previewModule: modulo({ indicatorsLoaded: true, indicators: [] }) })} />);
    expect(screen.getByText('Esta práctica aún no tiene indicadores.')).toBeInTheDocument();
    expect(screen.queryByText('Seleccione Sí o No para ver cómo se comporta el registro')).toBeNull();
  });
});

describe('E-13 pop-up 6: delete confirm (builder A\'s piece, as the editor will use it)', () => {
  it('not closed by Escape or the veil, no X; «Cancelar» and «Eliminar Permanentemente» are the page\'s', async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const { rerender } = render(
      <ConfirmarEliminarDialogoNuevo
        open
        question={<>¿Estás seguro de eliminar el template <strong>&quot;Registro inventado&quot;</strong>?</>}
        counts={{ instances: 1, responses: 2, snapshots: 3, modules: 4 }}
        modulesLabel={ENTITY_LABELS.modules.toLowerCase()}
        busy={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    );
    const u = user();
    await u.keyboard('{Escape}');
    await u.click(veil());
    expect(onCancel).not.toHaveBeenCalled();
    expect(within(dialog()).queryByRole('button', { name: 'Cerrar' })).toBeNull();
    expect(screen.getByText('• 4 prácticas generativas')).toBeInTheDocument();
    await u.click(button('Cancelar'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await u.click(button('Eliminar Permanentemente'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    rerender(
      <ConfirmarEliminarDialogoNuevo open question="q" busy onCancel={onCancel} onConfirm={onConfirm} />
    );
    expect(button('Eliminando...')).toBeDisabled();
  });
});

describe('Escape closes only the top thing (with a copy of the page\'s handler, E:315-328)', () => {
  it.each([
    ['the objective pop-up', { objective: true }, 'Editar Proceso Generativo'],
    ['the versions pop-up', { versions: true }, 'Historial de Versiones'],
    ['the preview', { preview: true }, 'Vista Previa del Evaluador'],
  ])('%s over an open inline question: the first Escape closes the pop-up only, the second the question', async (_label, inicial, title) => {
    render(<AnfitrionEscape inicial={{ ...inicial, pendingConfirm: true }} />);
    expect(dialog()).toHaveAccessibleName(title);
    const u = user();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('pregunta-en-linea')).toHaveTextContent('abierta');
    await u.keyboard('{Escape}');
    expect(screen.getByTestId('pregunta-en-linea')).toHaveTextContent('cerrada');
  });
});
