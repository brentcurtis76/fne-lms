// @vitest-environment jsdom
/**
 * Redesign, release GC2, builder 1: the new registro view (`components/assessment-form/nuevo/`), item by
 * item of gc2.md Part 2 (A1-A18, C1-C4, C6), the view's part of C5, what must not appear (N1-N6), the
 * per-práctica counts (U7) and the demo model's absent groups. The view is fed through the real adapters
 * (`modeloDesdeFormulario`, `modeloDemo`) from invented hook values; the children are the real ones (the
 * real `HelpButton`, the real new inputs, the real kit pieces). Every name and value is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RegistroNuevo from '@/components/assessment-form/nuevo/RegistroNuevo';
import { RegistroCargandoNuevo, RegistroErrorNuevo } from '@/components/assessment-form/nuevo/RegistroEstadosNuevo';
import { modeloDemo, modeloDesdeFormulario, type RegistroNuevoModelo } from '@/components/assessment-form/nuevo/registroNuevoModelo';
import { progresoDePractica, progresoTotal } from '@/components/assessment-form/nuevo/practicaProgreso';
import { idDePractica } from '@/components/assessment-form/nuevo/PracticaNuevo';
import type { ModuleData, ObjectiveData, ResponseData } from '@/components/assessment';

vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), pathname: '/x', query: {}, asPath: '/x' }) }));

afterEach(() => cleanup());

// ── Invented data. ──

const MOD_GATE: ModuleData = {
  id: 'mod-gate',
  name: 'Práctica Con Compuerta',
  description: 'Descripción inventada uno',
  instructions: 'Instrucciones inventadas',
  displayOrder: 1,
  weight: 1,
  indicators: [
    { id: 'cob', code: 'C1', name: 'Cobertura Inventada', category: 'cobertura', displayOrder: 1, weight: 1 },
    { id: 'frec', code: 'F1', name: 'Frecuencia Inventada', category: 'frecuencia', displayOrder: 2, weight: 1, frequencyConfig: { type: 'number', min: 1, max: 20, step: 2 } },
    { id: 'prof', code: 'P1', name: 'Profundidad Inventada', category: 'profundidad', displayOrder: 3, weight: 1, level2Descriptor: 'Descriptor inventado dos' },
  ],
};
const MOD_OPEN: ModuleData = {
  id: 'mod-open',
  name: 'Práctica Sin Compuerta',
  displayOrder: 2,
  weight: 1,
  indicators: [
    { id: 'tras', code: 'T1', name: 'Traspaso Inventado', category: 'traspaso', displayOrder: 1, weight: 1 },
    { id: 'det', code: 'D1', name: 'Detalle Inventado', category: 'detalle', displayOrder: 2, weight: 1, detalle_options: ['Opción A', 'Opción B'] },
    { id: 'inact', code: 'X1', name: 'Inactivo Inventado', category: 'profundidad', displayOrder: 3, weight: 1, isActiveThisYear: false },
  ],
};
const OBJECTIVES: ObjectiveData[] = [
  { id: 'obj-1', name: 'Objetivo Inventado', description: 'Descripción del objetivo', displayOrder: 1, weight: 1, modules: [MOD_GATE, MOD_OPEN] },
  { id: 'obj-2', name: 'Objetivo Vacío', displayOrder: 2, weight: 1, modules: [] },
];

type Over = Record<string, any>;

/** The hook's return and its decisions, invented; `over` replaces any of them. */
function formulario(over: Over = {}) {
  const fn = () => vi.fn();
  const form: any = {
    user: { id: 'u' },
    loading: false,
    loadError: null,
    loadedScope: 'u:i',
    submitting: false,
    avatarUrl: '',
    instance: { status: 'in_progress', transformationYear: 2, courseInfo: { courseName: '3° Inventado', gradeLevel: '3_basico' } },
    template: { name: 'Plantilla Inventada', area: 'evaluacion' },
    modules: [MOD_GATE, MOD_OPEN],
    objectives: OBJECTIVES,
    responses: {} as Record<string, ResponseData>,
    progress: { total: 5, answered: 2, percentage: 40 },
    expandedModules: new Set(['mod-gate', 'mod-open']),
    confirmSubmitOpen: false,
    leaving: false,
    draftState: { ready: true, saving: false, pendingCount: 0, recovery: [], storageError: false, saveError: null, lastSavedAt: null },
    saveRefusal: null,
    scope: 'u:i',
    draftSession: {},
    saving: false,
    hasUnsavedChanges: false,
    fetchAssessment: fn(),
    toggleModule: fn(),
    handleResponseChange: fn(),
    describeRefusal: (reasons: string[]) => reasons.map((r) => `descrito: ${r}`),
    handleManualSave: fn(),
    handleBack: fn(),
    recoverDraft: fn(),
    handleSubmit: fn(),
    confirmSubmit: fn(),
    handleLogout: fn(),
    discardRecoveryDrafts: fn(),
    cancelSubmitConfirm: fn(),
    decide: fn(),
    assignee: { canEdit: true, canSubmit: true },
    leaveUrl: null,
    stayAfterLeaveQuestion: fn(),
    leaveAfterLeaveQuestion: fn(),
  };
  const decisions: any = {
    isCompleted: false,
    canSubmit: true,
    gradeLabel: '3° Básico',
    generationLabel: 'Generación Innova (GI)',
    statusLabel: 'En progreso',
    canEdit: true,
    showSaveButton: true,
    saveDisabled: true,
    showSubmitButton: true,
    submitDisabled: true,
    showSubmitUnavailable: false,
    showRecovery: false,
    showSaveStatus: true,
  };
  for (const [k, v] of Object.entries(over)) {
    if (k in decisions) decisions[k] = v;
    else form[k] = v;
  }
  return { form, decisions };
}

function dibuja(over: Over = {}) {
  const { form, decisions } = formulario(over);
  const modelo = modeloDesdeFormulario(form, decisions);
  const view = render(<RegistroNuevo modelo={modelo} />);
  return { form, decisions, modelo, view };
}

const tid = (id: string) => screen.queryByTestId(id);

// ── A1 ──
describe('A1 load error and loading, inside the frame', () => {
  it('the alert with today texts; «Reintentar carga» calls the load', () => {
    const onRetry = vi.fn();
    render(<RegistroErrorNuevo loadError="Falla inventada" onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('No pudimos cargar el registro')).toBeInTheDocument();
    expect(within(alert).getByText('Falla inventada')).toBeInTheDocument();
    expect(within(alert).getByText('Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('retry-assessment-load'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('retry-assessment-load')).toHaveTextContent('Reintentar carga');
  });
  it('loading reads «Cargando...»', () => {
    render(<RegistroCargandoNuevo />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando...');
  });
});

// ── A2, A18 ──
describe('A2 header and A18 help', () => {
  it('eyebrow from AREA_LABELS, title from the template, today help button beside it', () => {
    dibuja();
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Evaluación')).toBeInTheDocument();
    expect(within(header).getByRole('heading', { level: 1 })).toHaveTextContent('Plantilla Inventada');
    expect(within(header).getByRole('button', { name: 'Ayuda y tutoriales' })).toBeInTheDocument();
  });
  it('fallbacks «Registro» for both', () => {
    dibuja({ template: null });
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Registro', { selector: 'p' })).toBeInTheDocument();
    expect(within(header).getByRole('heading', { level: 1 })).toHaveTextContent('Registro');
  });
});

// ── A3, A15, C4 ──
describe('A3 back, save and send; A15; C4', () => {
  it('«Volver a registros» calls the hook; leaving reads «Guardando y volviendo...» and is disabled', () => {
    const { form } = dibuja();
    fireEvent.click(screen.getByTestId('assessment-back-button'));
    expect(form.handleBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('assessment-back-button')).toHaveTextContent('Volver a registros');
    cleanup();
    dibuja({ leaving: true });
    expect(screen.getByTestId('assessment-back-button')).toHaveTextContent('Guardando y volviendo...');
    expect(screen.getByTestId('assessment-back-button')).toBeDisabled();
  });
  it('«Guardando...» while saving; «Guardar» by showSaveButton and saveDisabled', () => {
    const { form } = dibuja({ saving: true, saveDisabled: false });
    expect(within(screen.getByTestId('registro-tira')).getByText('Guardando...')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('assessment-save-button'));
    expect(form.handleManualSave).toHaveBeenCalledTimes(1);
    cleanup();
    dibuja({ saveDisabled: true });
    expect(screen.getByTestId('assessment-save-button')).toBeDisabled();
    expect(within(screen.getByTestId('registro-tira')).queryByText('Guardando...')).toBeNull();
    cleanup();
    dibuja({ showSaveButton: false });
    expect(tid('assessment-save-button')).toBeNull();
  });
  it('«Enviar» / «Enviando...» by showSubmitButton, submitDisabled (A15) and submitting', () => {
    const { form } = dibuja({ submitDisabled: false });
    expect(screen.getByTestId('assessment-submit-button')).toHaveTextContent('Enviar');
    fireEvent.click(screen.getByTestId('assessment-submit-button'));
    expect(form.handleSubmit).toHaveBeenCalledTimes(1);
    cleanup();
    dibuja({ submitDisabled: true });
    expect(screen.getByTestId('assessment-submit-button')).toBeDisabled();
    cleanup();
    dibuja({ submitting: true });
    expect(screen.getByTestId('assessment-submit-button')).toHaveTextContent('Enviando...');
    cleanup();
    dibuja({ showSubmitButton: false });
    expect(tid('assessment-submit-button')).toBeNull();
  });
  it('«Sin autorización para enviar» with today title; not for an archived registro (C4)', () => {
    dibuja({ showSubmitUnavailable: true, showSubmitButton: false });
    const unavailable = screen.getByTestId('assessment-submit-unavailable');
    expect(unavailable).toHaveTextContent('Sin autorización para enviar');
    expect(unavailable).toHaveAttribute('title', 'Solo el docente responsable puede enviar este registro');
    cleanup();
    dibuja({ showSubmitUnavailable: true, showSubmitButton: false, instance: { status: 'archived', courseInfo: {} } });
    expect(tid('assessment-submit-unavailable')).toBeNull();
  });
});

// ── A4 ──
describe('A4 the context', () => {
  it('five cells with today labels, values and testids; «Estado» a badge', () => {
    dibuja();
    const dl = screen.getByTestId('assessment-context-summary');
    for (const term of ['Curso', 'Nivel', 'Año de transformación', 'Generación', 'Estado']) expect(within(dl).getByText(term)).toBeInTheDocument();
    expect(screen.getByTestId('assessment-context-course')).toHaveTextContent('3° Inventado');
    expect(screen.getByTestId('assessment-context-grade')).toHaveTextContent('3° Básico');
    expect(screen.getByTestId('assessment-context-year')).toHaveTextContent('Año 2');
    expect(screen.getByTestId('assessment-context-generation')).toHaveTextContent('Generación Innova (GI)');
    expect(screen.getByTestId('assessment-context-status')).toHaveTextContent('En progreso');
    expect(screen.getByTestId('assessment-context-status').querySelector('[data-tone]')).not.toBeNull();
  });
  it('today fallbacks', () => {
    dibuja({ instance: { status: 'in_progress' }, gradeLabel: '' });
    expect(screen.getByTestId('assessment-context-course')).toHaveTextContent('Sin curso asignado');
    expect(screen.getByTestId('assessment-context-grade')).toHaveTextContent('Sin nivel');
    expect(screen.getByTestId('assessment-context-year')).toHaveTextContent('Sin año');
  });
});

// ── A5 ──
describe('A5 a draft found in this browser', () => {
  const recovery = [
    { key: 'k1', savedAt: '2026-11-18T22:10:00.000Z', answers: {} },
    { key: 'k2', savedAt: '2026-11-18T23:10:00.000Z', answers: {} },
  ];
  it('the notice with today title and body; one recover button per draft; discard', () => {
    const { form } = dibuja({ showRecovery: true, canEdit: false, draftState: { ready: true, saving: false, pendingCount: 0, recovery, storageError: false, saveError: null, lastSavedAt: null } });
    const notice = screen.getByTestId('registro-nuevo-borrador');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent('Encontramos un borrador pendiente en este navegador');
    expect(notice).toHaveTextContent('Puedes recuperarlo para continuar. Sus respuestas reemplazarán las correspondientes del formulario; las demás se conservarán. Si otra persona o pestaña actualizó el registro, revisa antes de recuperar.');
    const buttons = screen.getAllByTestId('recover-assessment-draft');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveTextContent(`Recuperar borrador (${new Date(recovery[0].savedAt).toLocaleString('es-CL')})`);
    fireEvent.click(buttons[1]);
    expect(form.recoverDraft).toHaveBeenCalledWith('k2');
    fireEvent.click(screen.getByTestId('discard-assessment-drafts'));
    expect(form.discardRecoveryDrafts).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('discard-assessment-drafts')).toHaveTextContent('Descartar borradores y usar las respuestas del servidor');
    // Inputs locked by canEdit until one is chosen.
    expect(screen.getByRole('button', { name: 'Sí: Cobertura Inventada' })).toBeDisabled();
  });
  it('no notice without showRecovery', () => {
    dibuja();
    expect(tid('registro-nuevo-borrador')).toBeNull();
  });
});

// ── A6 ──
describe('A6 the save status', () => {
  const state = (o: Over) => ({ ready: true, saving: false, pendingCount: 0, recovery: [], storageError: false, saveError: null, lastSavedAt: null, ...o });
  it('the three status lines by saving and pending, aria-live polite, in the strip', () => {
    dibuja();
    const status = screen.getByTestId('assessment-save-status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('registro-tira')).toContainElement(status);
    expect(status).toHaveTextContent('Respuestas guardadas en el servidor.');
    cleanup();
    dibuja({ hasUnsavedChanges: true });
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent('Cambios pendientes de guardar en el servidor.');
    cleanup();
    dibuja({ saving: true, hasUnsavedChanges: true });
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent('Guardando respuestas…');
  });
  it('«Último guardado» when lastSavedAt', () => {
    const at = '2026-11-19T15:00:02.000Z';
    dibuja({ draftState: state({ lastSavedAt: at }) });
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent(`Último guardado: ${new Date(at).toLocaleTimeString('es-CL')}`);
  });
  it('not drawn without showSaveStatus', () => {
    dibuja({ showSaveStatus: false });
    expect(tid('assessment-save-status')).toBeNull();
  });
  it('the draft line keeps today condition: under the status line, or inside the red notice when it shows', () => {
    const line = 'Hay un borrador de tus cambios en este navegador para recuperarlos al volver.';
    dibuja({ hasUnsavedChanges: true });
    expect(screen.getByTestId('assessment-save-status')).toHaveTextContent(line);
    expect(tid('registro-nuevo-guardado-fallo')).toBeNull();
    cleanup();
    dibuja({ hasUnsavedChanges: true, draftState: state({ storageError: true }) });
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    dibuja({ hasUnsavedChanges: true, draftState: state({ saveError: 'Error inventado al guardar' }) });
    expect(screen.getByTestId('registro-nuevo-guardado-fallo')).toHaveTextContent(line);
    expect(screen.getByTestId('assessment-save-status')).not.toHaveTextContent(line);
    expect(screen.getAllByText(line)).toHaveLength(1);
  });
  it('the red notice: saveError, then the refusal list described', () => {
    dibuja({ hasUnsavedChanges: true, saveRefusal: ['motivo uno', 'motivo dos'], draftState: state({ saveError: 'Error inventado al guardar' }) });
    const notice = screen.getByTestId('registro-nuevo-guardado-fallo');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent('Error inventado al guardar');
    const list = within(notice).getByTestId('assessment-save-refusal');
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['descrito: motivo uno', 'descrito: motivo dos']);
    cleanup();
    dibuja({ saveRefusal: ['motivo'], draftState: state({ saveError: null }) });
    expect(tid('assessment-save-refusal')).toBeNull();
    cleanup();
    dibuja({ showSaveStatus: false, draftState: state({ saveError: 'Error' }) });
    expect(tid('registro-nuevo-guardado-fallo')).toBeNull();
  });
});

// ── A7 ──
describe('A7 storage warning', () => {
  it('today text, role alert', () => {
    dibuja({ draftState: { ready: true, saving: false, pendingCount: 0, recovery: [], storageError: true, saveError: null, lastSavedAt: null } });
    const notice = screen.getByTestId('registro-nuevo-respaldo');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent('No pudimos asegurar el respaldo en este navegador. No cierres la página con cambios pendientes; espera la confirmación del guardado en el servidor.');
  });
});

// ── A8 ──
describe('A8 progress and completed', () => {
  it('«Progreso», the count, the bar dark under 100 and yellow at 100', () => {
    dibuja();
    const strip = screen.getByTestId('registro-tira');
    expect(within(strip).getByText('Progreso')).toBeInTheDocument();
    expect(screen.getByTestId('registro-tira-progreso')).toHaveTextContent('2 de 5 indicadores (40%)');
    expect(strip.querySelector('[data-lleno]')).toHaveAttribute('data-lleno', 'false');
    expect(strip.querySelector('[data-lleno]')).toHaveStyle({ width: '40%' });
    cleanup();
    dibuja({ progress: { total: 5, answered: 5, percentage: 100 } });
    expect(screen.getByTestId('registro-tira').querySelector('[data-lleno]')).toHaveAttribute('data-lleno', 'true');
  });
  it('isCompleted: the green notice, role status, today title and paragraph', () => {
    dibuja({ isCompleted: true });
    const notice = screen.getByTestId('registro-nuevo-completado');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveAttribute('data-tone', 'success');
    expect(notice).toHaveTextContent('Registro completado');
    expect(notice).toHaveTextContent('Los informes individuales y del colegio se generarán una vez que todas las personas responsables hayan completado sus registros y los asesores correspondientes hayan aportado su retroalimentación al proceso.');
    cleanup();
    dibuja();
    expect(tid('registro-nuevo-completado')).toBeNull();
  });
});

// ── A9 ──
describe('A9 processes or flat prácticas', () => {
  it('per objective «Proceso Generativo: name», its description, its prácticas; an empty one shows today line', () => {
    dibuja();
    expect(screen.getByRole('heading', { level: 2, name: 'Proceso Generativo: Objetivo Inventado' })).toBeInTheDocument();
    expect(screen.getByText('Descripción del objetivo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Proceso Generativo: Objetivo Vacío' })).toBeInTheDocument();
    expect(screen.getByText('Sin prácticas generativas en este proceso generativo')).toBeInTheDocument();
  });
  it('without objectives: the flat modules', () => {
    dibuja({ objectives: [] });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(tid('registro-nuevo-practica-mod-gate')).not.toBeNull();
    expect(tid('registro-nuevo-practica-mod-open')).not.toBeNull();
  });
});

// ── A10, C6 ──
describe('A10 and C6 the práctica', () => {
  it('one header button with aria-expanded and today aria-label; toggleModule', () => {
    const { form } = dibuja({ expandedModules: new Set(['mod-gate']) });
    const open = screen.getByRole('button', { name: 'Contraer Práctica Con Compuerta' });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    const closed = screen.getByRole('button', { name: 'Expandir Práctica Sin Compuerta' });
    expect(closed).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(closed);
    expect(form.toggleModule).toHaveBeenCalledWith('mod-open');
  });
  it('description, «n indicador(es) · X de Y respondidos» from active indicators and the gated count', () => {
    dibuja({ responses: { cob: { coverageValue: true }, frec: { frequencyValue: 2 } } });
    expect(screen.getByText('Descripción inventada uno')).toBeInTheDocument();
    expect(screen.getByTestId('registro-nuevo-practica-cuenta-mod-gate')).toHaveTextContent('3 indicadores · 2 de 3 respondidos');
    // The inactive indicator is not counted, today's plural rule.
    expect(screen.getByTestId('registro-nuevo-practica-cuenta-mod-open')).toHaveTextContent('2 indicadores · 0 de 2 respondidos');
  });
  it('one indicator reads «indicador»', () => {
    const single: ModuleData = { ...MOD_OPEN, id: 'mod-1i', indicators: [MOD_OPEN.indicators[0]] };
    dibuja({ objectives: [], modules: [single] });
    expect(screen.getByTestId('registro-nuevo-practica-cuenta-mod-1i')).toHaveTextContent('1 indicador · 0 de 1 respondidos');
  });
  it('gate «no»: «No implementada», only the gate indicator, today line; count gated', () => {
    dibuja({ responses: { cob: { coverageValue: false } } });
    const card = screen.getByTestId('registro-nuevo-practica-mod-gate');
    expect(within(card).getByText('No implementada')).toBeInTheDocument();
    expect(within(card).getByText('Esta práctica no se implementa en este establecimiento')).toBeInTheDocument();
    expect(within(card).queryByText('Frecuencia Inventada')).toBeNull();
    expect(screen.getByTestId('registro-nuevo-practica-cuenta-mod-gate')).toHaveTextContent('3 indicadores · 1 de 1 respondidos');
  });
  it('instructions only when expanded', () => {
    dibuja({ expandedModules: new Set() });
    expect(screen.queryByText('Instrucciones inventadas')).toBeNull();
    cleanup();
    dibuja();
    expect(screen.getByText('Instrucciones inventadas')).toBeInTheDocument();
  });
});

// ── A11 ──
describe('A11 the indicator row', () => {
  it('a check mark when answered, the code chip, the kind label, the name', () => {
    dibuja({ responses: { cob: { coverageValue: true } } });
    const answered = screen.getByTestId('registro-nuevo-indicador-cob');
    expect(within(answered).getByTestId('registro-nuevo-respondido')).toBeInTheDocument();
    expect(within(answered).getByText('C1')).toBeInTheDocument();
    expect(within(answered).getByText('Cobertura')).toBeInTheDocument();
    expect(within(answered).getByRole('heading', { level: 4 })).toHaveTextContent('Cobertura Inventada');
    expect(within(screen.getByTestId('registro-nuevo-indicador-frec')).queryByTestId('registro-nuevo-respondido')).toBeNull();
  });
});

// ── A12 ──
describe('A12 the five inputs', () => {
  it('cobertura: today aria-labels; the values sent', () => {
    const { form } = dibuja();
    fireEvent.click(screen.getByRole('button', { name: 'Sí: Cobertura Inventada' }));
    fireEvent.click(screen.getByRole('button', { name: 'No: Cobertura Inventada' }));
    expect(form.handleResponseChange.mock.calls).toEqual([['cob', 'coverageValue', true], ['cob', 'coverageValue', false]]);
  });
  it('frecuencia: testids, aria-labels, placeholder, config limits, «veces por», unit labels; null when cleared', () => {
    const { form } = dibuja({ responses: { cob: { coverageValue: true } } });
    const value = screen.getByTestId('frecuencia-value-input');
    expect(value).toHaveAttribute('aria-label', 'Cantidad de frecuencia');
    expect(value).toHaveAttribute('placeholder', '0');
    expect(value).toHaveAttribute('min', '1');
    expect(value).toHaveAttribute('max', '20');
    expect(value).toHaveAttribute('step', '2');
    expect(screen.getByText('veces por')).toBeInTheDocument();
    const unit = screen.getByTestId('frecuencia-unit-select');
    expect(unit).toHaveAttribute('aria-label', 'Unidad de frecuencia');
    expect(within(unit).getAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.change(value, { target: { value: '4' } });
    expect(form.handleResponseChange.mock.calls).toEqual([['frec', 'frequencyValue', 4]]);
  });
  it('frecuencia: a cleared field sends null, never NaN', () => {
    const { form } = dibuja({ responses: { cob: { coverageValue: true }, frec: { frequencyValue: 3, frequencyUnit: 'semana' } } });
    fireEvent.change(screen.getByTestId('frecuencia-value-input'), { target: { value: '' } });
    expect(form.handleResponseChange.mock.calls).toEqual([['frec', 'frequencyValue', null]]);
  });
  it('frecuencia: the default unit is emitted once when a value exists without a unit', () => {
    const { form } = dibuja({ responses: { cob: { coverageValue: true }, frec: { frequencyValue: 3 } } });
    expect(form.handleResponseChange.mock.calls).toEqual([['frec', 'frequencyUnit', expect.any(String)]]);
  });
  it('profundidad: «n. label», the descriptor, the level mark without name instead of a coloured edge', () => {
    const { form } = dibuja({ responses: { cob: { coverageValue: true } } });
    const row = screen.getByTestId('registro-nuevo-indicador-prof');
    for (const text of ['0. Por Comenzar', '1. Incipiente', '2. En Desarrollo', '3. Avanzado', '4. Consolidado']) {
      expect(within(row).getByRole('button', { name: new RegExp(`^${text.replace('.', '\\.')}`) })).toBeInTheDocument();
    }
    expect(within(row).getByText('Descriptor inventado dos')).toBeInTheDocument();
    const marks = within(row).getAllByTestId('nivel-marca');
    expect(marks).toHaveLength(5);
    expect(marks[3].querySelectorAll('[data-on="true"]')).toHaveLength(3);
    expect(marks.every((m) => m.children.length === 1)).toBe(true);
    expect(row.innerHTML).not.toMatch(/border-l-/);
    fireEvent.click(within(row).getByRole('button', { name: /^2\. En Desarrollo/ }));
    expect(form.handleResponseChange).toHaveBeenCalledWith('prof', 'profundityLevel', 2);
  });
  it('traspaso: today ids, labels, placeholders, help line; the values sent', () => {
    const { form } = dibuja();
    const link = screen.getByLabelText('Link a carpeta con evidencia');
    expect(link).toHaveAttribute('id', 'evidence-link-tras');
    expect(link).toHaveAttribute('placeholder', 'https://...');
    const mejoras = screen.getByLabelText('Mejoras sugeridas');
    expect(mejoras).toHaveAttribute('id', 'improvement-tras');
    expect(mejoras).toHaveAttribute('placeholder', '¿Con la experiencia adquirida, qué mejoras sugieres para la implementación de esta práctica?');
    expect(screen.getByText('El archivo o carpeta enlazada debe ser accesible para cualquier persona con el link')).toBeInTheDocument();
    fireEvent.change(link, { target: { value: 'https://example.invalid/x' } });
    expect(form.handleResponseChange).toHaveBeenCalledWith('tras', 'subResponses', { evidence_link: 'https://example.invalid/x' });
  });
  it('detalle: today ids and texts; the selection sent; no options line', () => {
    const { form } = dibuja();
    expect(screen.getByText('Selecciona todas las que aplican')).toBeInTheDocument();
    const b = document.getElementById('detalle-det-1') as HTMLInputElement;
    expect(b).not.toBeNull();
    fireEvent.click(b);
    expect(form.handleResponseChange).toHaveBeenCalledWith('det', 'subResponses', { selected_options: ['Opción B'] });
    cleanup();
    const bare: ModuleData = { ...MOD_OPEN, id: 'mod-bare', indicators: [{ ...MOD_OPEN.indicators[1], detalle_options: [] }] };
    dibuja({ objectives: [], modules: [bare], expandedModules: new Set(['mod-bare']) });
    expect(screen.getByText('Sin opciones definidas para este indicador.')).toBeInTheDocument();
  });
  it('every input disabled when canEdit is false', () => {
    dibuja({ canEdit: false, responses: { cob: { coverageValue: true } } });
    expect(screen.getByRole('button', { name: 'Sí: Cobertura Inventada' })).toBeDisabled();
    expect(screen.getByTestId('frecuencia-value-input')).toBeDisabled();
    expect(screen.getByTestId('frecuencia-unit-select')).toBeDisabled();
    expect(within(screen.getByTestId('registro-nuevo-indicador-prof')).getAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByLabelText('Link a carpeta con evidencia')).toBeDisabled();
    expect(document.getElementById('detalle-det-0')).toBeDisabled();
  });
});

// ── A13 ──
describe('A13 the view times nothing', () => {
  it('an answer goes straight to handleResponseChange and no timer is set', () => {
    vi.useFakeTimers();
    try {
      const { form } = dibuja();
      fireEvent.click(screen.getByRole('button', { name: 'Sí: Cobertura Inventada' }));
      fireEvent.click(screen.getByTestId('registro-indice-mod-open'));
      expect(form.handleResponseChange).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ── A16, C3 ──
describe('C3 read-only lines', () => {
  it('a non-editing assignee: «Solo lectura…»', () => {
    dibuja({ assignee: { canEdit: false, canSubmit: false } });
    expect(screen.getByTestId('registro-nuevo-solo-lectura')).toHaveTextContent('Solo lectura: puedes ver las respuestas, pero no modificarlas.');
  });
  it('archived: «Este registro está archivado…» whatever the assignee', () => {
    dibuja({ instance: { status: 'archived', courseInfo: {} } });
    expect(screen.getByTestId('registro-nuevo-solo-lectura')).toHaveTextContent('Este registro está archivado: puedes ver las respuestas, pero no modificarlas.');
  });
  it('completed, or an editing assignee: no line', () => {
    dibuja({ isCompleted: true, assignee: { canEdit: false } });
    expect(tid('registro-nuevo-solo-lectura')).toBeNull();
    cleanup();
    dibuja();
    expect(tid('registro-nuevo-solo-lectura')).toBeNull();
  });
});

// ── A17 ──
describe('A17 the send dialog', () => {
  it('kit dialog with today testids, title in the span with today id, body; Cancelar first focus', async () => {
    const { form } = dibuja({ confirmSubmitOpen: true });
    const dialog = screen.getByTestId('assessment-submit-confirm');
    expect(dialog).toHaveAttribute('role', 'dialog');
    const title = document.getElementById('assessment-submit-confirm-title');
    expect(title?.tagName).toBe('SPAN');
    expect(title).toHaveTextContent('¿Enviar el registro?');
    expect(dialog).toHaveTextContent('Al enviar, el registro queda completado y no podrás modificar tus respuestas. Tus respuestas pendientes se guardarán antes de enviar.');
    await act(async () => {});
    expect(document.activeElement).toBe(screen.getByTestId('assessment-submit-cancel'));
    expect(screen.getByTestId('assessment-submit-cancel')).toHaveTextContent('Cancelar');
    expect(screen.getByTestId('assessment-submit-confirm-button')).toHaveTextContent('Sí, enviar');
    fireEvent.click(screen.getByTestId('assessment-submit-cancel'));
    expect(form.cancelSubmitConfirm).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('assessment-submit-confirm-button'));
    expect(form.confirmSubmit).toHaveBeenCalledTimes(1);
  });
  it('closed: not drawn', () => {
    dibuja();
    expect(tid('assessment-submit-confirm')).toBeNull();
  });
});

// ── C1 ──
describe('C1 the strip and the index', () => {
  it('the strip sticks under the top bar', () => {
    dibuja();
    expect(screen.getByTestId('registro-tira').className).toMatch(/\bsticky\b/);
  });
  it('the index: named «Índice del registro», desktop only, per objective its name, «Sin prácticas»', () => {
    dibuja();
    const nav = screen.getByRole('navigation', { name: 'Índice del registro' });
    expect(nav.className).toMatch(/(^| )hidden( |$)/);
    expect(nav.className).toMatch(/(^| )lg:grid( |$)/);
    expect(within(nav).getByText('Objetivo Inventado')).toBeInTheDocument();
    expect(within(nav).getByText('Sin prácticas')).toBeInTheDocument();
  });
  it('per práctica: dot all/some/none, «No impl.» when gate no, else «answered/total»', () => {
    dibuja({ responses: { tras: { subResponses: { evidence_link: 'x' } }, det: { subResponses: { selected_options: ['Opción A'] } } } });
    const gate = screen.getByTestId('registro-indice-mod-gate');
    const open = screen.getByTestId('registro-indice-mod-open');
    expect(gate).toHaveTextContent('0/1');
    expect(gate.querySelector('[data-punto]')).toHaveAttribute('data-punto', 'nada');
    expect(open).toHaveTextContent('2/2');
    expect(open.querySelector('[data-punto]')).toHaveAttribute('data-punto', 'todo');
    cleanup();
    dibuja({ responses: { cob: { coverageValue: true }, frec: { frequencyValue: 1, frequencyUnit: 'semana' } } });
    expect(screen.getByTestId('registro-indice-mod-gate')).toHaveTextContent('2/3');
    expect(screen.getByTestId('registro-indice-mod-gate').querySelector('[data-punto]')).toHaveAttribute('data-punto', 'parte');
    cleanup();
    dibuja({ responses: { cob: { coverageValue: false } } });
    expect(screen.getByTestId('registro-indice-mod-gate')).toHaveTextContent('No impl.');
  });
  it('a click expands only a collapsed práctica and scrolls to it', () => {
    // With `threads: false` every jsdom test file of a run shares one window, and another file may leave its
    // own `scrollIntoView` on `HTMLElement.prototype`, which would hide a fake set on `Element.prototype`
    // alone. So the fake goes on every prototype from the práctica's card up to `Element`, and each one's own
    // property is put back as it was afterwards (also when an expectation throws).
    const scroll = vi.fn();
    const { form } = dibuja({ expandedModules: new Set(['mod-gate']) });
    const card = screen.getByTestId('registro-nuevo-practica-mod-open');
    expect(document.getElementById(idDePractica('mod-open'))).toBe(card);
    expect(document.getElementById(idDePractica('mod-gate'))).toBe(screen.getByTestId('registro-nuevo-practica-mod-gate'));
    const protos: object[] = [];
    for (let p = Object.getPrototypeOf(card); p && p !== Node.prototype; p = Object.getPrototypeOf(p)) protos.push(p);
    expect(protos.includes(Element.prototype)).toBe(true);
    const saved = protos.map((p) => Object.getOwnPropertyDescriptor(p, 'scrollIntoView'));
    try {
      for (const p of protos) Object.defineProperty(p, 'scrollIntoView', { configurable: true, writable: true, value: scroll });
      fireEvent.click(screen.getByTestId('registro-indice-mod-gate'));
      expect(form.toggleModule).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('registro-indice-mod-open'));
      expect(form.toggleModule).toHaveBeenCalledTimes(1);
      expect(form.toggleModule).toHaveBeenCalledWith('mod-open');
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(scroll.mock.instances[1]).toBe(screen.getByTestId('registro-nuevo-practica-mod-open'));
    } finally {
      protos.forEach((p, i) => {
        const before = saved[i];
        if (before) Object.defineProperty(p, 'scrollIntoView', before);
        else Reflect.deleteProperty(p, 'scrollIntoView');
      });
    }
  });
});

// ── C2 ──
describe('C2 «Para enviar faltan…»', () => {
  it('plural and singular under the strip', () => {
    dibuja({ progress: { total: 5, answered: 2, percentage: 40 } });
    expect(screen.getByTestId('registro-tira-faltan')).toHaveTextContent('Para enviar faltan 3 indicadores por responder.');
    cleanup();
    dibuja({ progress: { total: 5, answered: 4, percentage: 80 } });
    expect(screen.getByTestId('registro-tira-faltan')).toHaveTextContent('Para enviar falta 1 indicador por responder.');
  });
  it('not at 100 %, not with a draft to recover, not without «Enviar», never «faltan 0»', () => {
    for (const over of [
      { progress: { total: 5, answered: 5, percentage: 100 } },
      { showRecovery: true },
      { showSubmitButton: false },
      { progress: { total: 0, answered: 0, percentage: 0 } },
    ]) {
      dibuja(over);
      expect(tid('registro-tira-faltan')).toBeNull();
      cleanup();
    }
  });
});

// ── C5, the view's part ──
describe('C5 the leave question, the view part', () => {
  it('the docente adapter carries the hook question: closed while leaveUrl is null, open with an address', () => {
    const stay = vi.fn();
    const leave = vi.fn();
    const { form, decisions } = formulario({ leaveUrl: null, stayAfterLeaveQuestion: stay, leaveAfterLeaveQuestion: leave });
    expect(modeloDesdeFormulario(form, decisions).salida?.pregunta).toEqual({ url: null, quedarse: stay, salir: leave });
    render(<RegistroNuevo modelo={modeloDesdeFormulario(form, decisions)} />);
    expect(tid('assessment-leave-confirm')).toBeNull();
    cleanup();
    dibuja({ leaveUrl: '/dashboard', stayAfterLeaveQuestion: stay, leaveAfterLeaveQuestion: leave });
    expect(tid('assessment-leave-confirm')).not.toBeNull();
  });
  it('given a question: today text, «Cancelar» stays, «Aceptar» leaves', () => {
    const { form, decisions } = formulario();
    const quedarse = vi.fn();
    const salir = vi.fn();
    const modelo = modeloDesdeFormulario(form, decisions);
    modelo.salida = { ...modelo.salida!, pregunta: { url: '/dashboard', quedarse, salir } };
    render(<RegistroNuevo modelo={modelo} />);
    const box = screen.getByTestId('assessment-leave-confirm');
    expect(box).toHaveTextContent('Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?');
    fireEvent.click(screen.getByTestId('assessment-leave-confirm-cancel'));
    expect(quedarse).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('assessment-leave-confirm-cancel')).toHaveTextContent('Cancelar');
    fireEvent.click(screen.getByTestId('assessment-leave-confirm-confirm'));
    expect(salir).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('assessment-leave-confirm-confirm')).toHaveTextContent('Aceptar');
  });
});

// ── U7 ──
describe('U7 per-práctica counts and the demo model', () => {
  const RESP: Record<string, ResponseData> = {
    cob: { coverageValue: true },
    frec: { frequencyValue: 1 },
    tras: { subResponses: { improvement_suggestions: 'texto' } },
    inact: { profundityLevel: 2 },
  };
  it('the sum over the prácticas equals the registro count (gated, ungated, inactive)', () => {
    expect(progresoDePractica(MOD_GATE, RESP)).toEqual({ total: 3, answered: 2 });
    expect(progresoDePractica(MOD_OPEN, RESP)).toEqual({ total: 2, answered: 1 });
    expect(progresoTotal(OBJECTIVES, [], RESP)).toEqual({ total: 5, answered: 3, percentage: 60 });
    const gated = { ...RESP, cob: { coverageValue: false } };
    expect(progresoDePractica(MOD_GATE, gated)).toEqual({ total: 1, answered: 1 });
    expect(progresoTotal([], [MOD_GATE, MOD_OPEN], gated)).toEqual({ total: 3, answered: 2, percentage: 67 });
    expect(progresoTotal([], [], {})).toEqual({ total: 0, answered: 0, percentage: 0 });
  });

  const demoPage = () => ({
    template: { name: 'Demo Inventada', area: 'evaluacion' },
    progress: { total: 5, answered: 5, percentage: 100 },
    objectives: OBJECTIVES,
    modules: [MOD_GATE, MOD_OPEN],
    responses: {},
    expandedModules: new Set<string>(),
    toggleModule: vi.fn(),
    handleResponseChange: vi.fn(),
    year: 2,
    setYear: vi.fn(),
    generationType: 'GT' as const,
    setGenerationType: vi.fn(),
    handleReset: vi.fn(),
    handleViewResults: vi.fn(),
  });
  it('the demo model has no save status, send, context, draft or leaving group', () => {
    const modelo = modeloDemo(demoPage());
    for (const group of ['guardado', 'envio', 'contexto', 'borrador', 'salida'] as const) expect(modelo).not.toHaveProperty(group);
    render(<RegistroNuevo modelo={modelo} />);
    for (const id of ['assessment-save-status', 'assessment-save-button', 'assessment-submit-button', 'assessment-submit-unavailable', 'assessment-context-summary', 'recover-assessment-draft', 'assessment-back-button', 'registro-tira-faltan', 'registro-nuevo-solo-lectura']) {
      expect(tid(id)).toBeNull();
    }
    expect(screen.queryByRole('button', { name: 'Ayuda y tutoriales' })).toBeNull();
  });
  it('the demo group: banner, #demo-year, GT/GI, «Reiniciar», «Ver Resultados», «Volver a Demos», «Todos los indicadores respondidos»', () => {
    const page = demoPage();
    render(<RegistroNuevo modelo={modeloDemo(page)} />);
    expect(screen.getByText('MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica.')).toBeInTheDocument();
    const year = screen.getByLabelText('Año:') as HTMLSelectElement;
    expect(year.id).toBe('demo-year');
    expect(year.value).toBe('2');
    expect([...year.options].map((o) => o.textContent)).toEqual(['Año 1', 'Año 2', 'Año 3', 'Año 4', 'Año 5']);
    fireEvent.change(year, { target: { value: '4' } });
    expect(page.setYear).toHaveBeenCalledWith(4);
    fireEvent.click(screen.getByRole('button', { name: 'GI' }));
    expect(page.setGenerationType).toHaveBeenCalledWith('GI');
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }));
    expect(page.handleReset).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ver Resultados' }));
    expect(page.handleViewResults).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Volver a Demos' })).toHaveAttribute('href', '/demo/assessments');
    expect(screen.getByText('Todos los indicadores respondidos')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Demo Inventada');
  });
  it('the demo under 100 %: «Ver Resultados» disabled, no «Todos los indicadores respondidos»; header fallbacks', () => {
    render(<RegistroNuevo modelo={modeloDemo({ ...demoPage(), template: null, progress: { total: 5, answered: 1, percentage: 20 } })} />);
    expect(screen.getByRole('button', { name: 'Ver Resultados' })).toBeDisabled();
    expect(screen.queryByText('Todos los indicadores respondidos')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Evaluación Demo');
    expect(within(screen.getByRole('banner')).getByText('Evaluación', { selector: 'p' })).toBeInTheDocument();
  });
});

// ── N1-N6 ──
describe('N1-N6 what must not appear', () => {
  const ALLOWED_NAMES = /^(Índice del registro|Ayuda y tutoriales|Cerrar|(Sí|No): .+|Cantidad de frecuencia|Unidad de frecuencia|(Expandir|Contraer) .+)$/;
  const busy = (): Over => ({
    confirmSubmitOpen: true,
    submitting: true,
    saving: true,
    hasUnsavedChanges: true,
    isCompleted: false,
    showRecovery: true,
    responses: { cob: { coverageValue: true }, frec: { frequencyValue: 2, frequencyUnit: 'semana' }, prof: { profundityLevel: 3 } },
    draftState: { ready: true, saving: true, pendingCount: 1, recovery: [{ key: 'k', savedAt: '2026-11-18T22:10:00.000Z', answers: {} }], storageError: true, saveError: 'Error', lastSavedAt: '2026-11-18T22:10:00.000Z' },
    saveRefusal: ['x'],
  });
  const states: Array<[string, () => RegistroNuevoModelo]> = [
    ['docente, every notice', () => { const { form, decisions } = formulario(busy()); return modeloDesdeFormulario(form, decisions); }],
    ['docente, read-only archived', () => { const { form, decisions } = formulario({ instance: { status: 'archived' }, assignee: { canEdit: false } }); return modeloDesdeFormulario(form, decisions); }],
    ['demo', () => modeloDemo({ template: null, progress: { total: 1, answered: 1, percentage: 100 }, objectives: OBJECTIVES, modules: [], responses: { prof: { profundityLevel: 2 } }, expandedModules: new Set(['mod-gate', 'mod-open']), toggleModule: vi.fn(), handleResponseChange: vi.fn(), year: 1, setYear: vi.fn(), generationType: 'GT', setGenerationType: vi.fn(), handleReset: vi.fn(), handleViewResults: vi.fn() })],
  ];
  for (const [name, make] of states) {
    it(`${name}: no dashed line, no level key or axis, no forbidden names, roles or titles`, () => {
      const modelo = make();
      if (modelo.salida) modelo.salida.pregunta = { url: '/x', quedarse: vi.fn(), salir: vi.fn() };
      render(<RegistroNuevo modelo={modelo} />);
      const html = document.body.innerHTML;
      expect(html).not.toMatch(/border-dashed|stroke-dasharray|strokeDasharray/); // N1
      expect(document.body.textContent).not.toMatch(/Nivel esperado|Niveles:/); // N1
      expect(document.body.textContent).not.toMatch(/\bcumple\b/i); // N2
      for (const selector of ['[role="radio"]', '[role="radiogroup"]', '[aria-checked]', '[aria-pressed]', '[role="group"]', '[aria-busy]']) {
        expect(document.querySelectorAll(selector)).toHaveLength(0); // N3
      }
      expect(html).not.toMatch(/Vistas del panel/); // N3
      for (const el of document.querySelectorAll('[aria-label]')) expect(el.getAttribute('aria-label')).toMatch(ALLOWED_NAMES); // N3
      expect(html).not.toMatch(/Nivel \d de 4/); // N4
      expect(html).not.toContain('course-unavailable-8a'); // N5
      expect(document.querySelectorAll('[data-testid="nivel-marca"] [title], [data-testid="nivel-marca"][title]')).toHaveLength(0);
      cleanup();
    });
  }
});
