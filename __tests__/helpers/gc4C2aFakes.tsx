/**
 * Release GC4, part C2a (redesign, Gestor de Cambio): invented prop sets for the unit tests of the editor's five
 * pop-up views in the new look (`ObjetivoDialogoNuevo`, `ModuloDialogoNuevo`, `IndicadorDialogoNuevo`,
 * `VersionesDialogoNuevo`, `VistaPreviaNuevo`), and a stand-in host that holds the page's pop-up state with a copy
 * of the page's Escape handler (E:315-328), for the «Escape closes only the top one» cases. The views are not
 * wired into the page yet; these props stand in for the page's own state. The next builder (C2b) can reuse the
 * factories and repeat the Escape cases on the real page.
 *
 * Every template, module, indicator and version here is invented.
 */
import React from 'react';
import { vi } from 'vitest';
import { DEFAULT_FREQUENCY_UNIT_OPTIONS } from '@/types/assessment-builder';
import ObjetivoDialogoNuevo, { type ObjetivoDialogoNuevoProps } from '@/components/gestor-nuevo/constructor/ObjetivoDialogoNuevo';
import type { ModuloDialogoNuevoProps } from '@/components/gestor-nuevo/constructor/ModuloDialogoNuevo';
import type { IndicadorDialogoNuevoProps, IndicatorForm } from '@/components/gestor-nuevo/constructor/IndicadorDialogoNuevo';
import VersionesDialogoNuevo, { type VersionesDialogoNuevoProps, type VersionEditor } from '@/components/gestor-nuevo/constructor/VersionesDialogoNuevo';
import VistaPreviaNuevo, { type VistaPreviaNuevoProps } from '@/components/gestor-nuevo/constructor/VistaPreviaNuevo';
import { indicador, modulo, objetivo } from './gc4CFakes';

export { indicador, modulo, objetivo, runUpdater } from './gc4CFakes';

export function objetivoProps(over: Partial<ObjetivoDialogoNuevoProps> = {}): ObjetivoDialogoNuevoProps {
  return {
    isObjectiveModalOpen: true,
    setIsObjectiveModalOpen: vi.fn(),
    editingObjective: null,
    objectiveForm: { name: 'Proceso inventado', description: 'Un proceso inventado' },
    setObjectiveForm: vi.fn(),
    isSaving: false,
    handleSaveObjective: vi.fn(),
    ...over,
  };
}

export function moduloProps(over: Partial<ModuloDialogoNuevoProps> = {}): ModuloDialogoNuevoProps {
  return {
    isModuleModalOpen: true,
    setIsModuleModalOpen: vi.fn(),
    editingModule: null,
    moduleForm: { name: 'Práctica inventada', description: 'Resumen inventado', instructions: 'Guía inventada' },
    setModuleForm: vi.fn(),
    isSaving: false,
    handleSaveModule: vi.fn(),
    ...over,
  };
}

/** The page's empty indicator form (its initial `indicatorForm`, E:214-231). */
export function formularioIndicador(over: Partial<IndicatorForm> = {}): IndicatorForm {
  return {
    code: '',
    name: '',
    description: '',
    evaluationGuidance: '',
    category: 'cobertura',
    frequencyUnit: DEFAULT_FREQUENCY_UNIT_OPTIONS[0],
    frequencyUnitOptions: [...DEFAULT_FREQUENCY_UNIT_OPTIONS],
    frequencyMin: '0',
    frequencyMax: '',
    frequencyStep: '1',
    level0Descriptor: '',
    level1Descriptor: '',
    level2Descriptor: '',
    level3Descriptor: '',
    level4Descriptor: '',
    detalleOptions: ['', ''],
    ...over,
  };
}

export function indicadorProps(over: Partial<IndicadorDialogoNuevoProps> = {}): IndicadorDialogoNuevoProps {
  return {
    isIndicatorModalOpen: true,
    setIsIndicatorModalOpen: vi.fn(),
    editingIndicator: null,
    isFirstIndicatorLocked: false,
    indicatorForm: formularioIndicador(),
    setIndicatorForm: vi.fn(),
    isSaving: false,
    handleSaveIndicator: vi.fn(),
    checkFrequencyConfig: vi.fn(() => ({ valid: true, errors: [] })),
    ...over,
  };
}

export function version(over: Partial<VersionEditor> = {}): VersionEditor {
  return {
    id: 'ver-1',
    version: 1,
    createdAt: '2026-03-04T15:30:00Z',
    stats: { objectives: 2, modules: 3, indicators: 9 },
    ...over,
  };
}

export function versionesProps(over: Partial<VersionesDialogoNuevoProps> = {}): VersionesDialogoNuevoProps {
  return {
    isVersionHistoryOpen: true,
    setIsVersionHistoryOpen: vi.fn(),
    loadingVersions: false,
    versions: [version()],
    ...over,
  };
}

/** A module with one indicator of each category, loaded, in a shuffled display order. */
export function moduloConIndicadores() {
  return modulo({
    name: 'Práctica de muestra',
    description: 'Resumen de muestra',
    instructions: 'Instrucciones de muestra',
    indicatorsLoaded: true,
    indicators: [
      indicador({ id: 'i-prof', category: 'profundidad', name: 'Indicador profundo', displayOrder: 3, level0Descriptor: 'Nada aún', level2Descriptor: 'A medias', level4Descriptor: 'Del todo' }),
      indicador({ id: 'i-cob', category: 'cobertura', name: 'Indicador de cobertura', displayOrder: 1, code: 'C1.1', description: 'Si se hace' }),
      indicador({ id: 'i-frec', category: 'frecuencia', name: 'Indicador de frecuencia', displayOrder: 2 }),
      indicador({ id: 'i-tras', category: 'traspaso', name: 'Indicador de traspaso', displayOrder: 4 }),
      indicador({ id: 'i-det', category: 'detalle', name: 'Indicador de detalle', displayOrder: 5, detalleOptions: ['Opción uno', 'Opción dos'] }),
      indicador({ id: 'i-det2', category: 'detalle', name: 'Detalle sin opciones', displayOrder: 6, detalleOptions: [] }),
    ],
  });
}

export function vistaPreviaProps(over: Partial<VistaPreviaNuevoProps> = {}): VistaPreviaNuevoProps {
  return {
    isPreviewOpen: true,
    setIsPreviewOpen: vi.fn(),
    previewModule: moduloConIndicadores(),
    previewCoberturaAnswer: null,
    setPreviewCoberturaAnswer: vi.fn(),
    ...over,
  };
}

/**
 * A stand-in for the editor page around three of the new pop-ups: it holds the page's state with `useState`
 * and carries a copy of the page's Escape handler (E:315-328, same order, same early returns), so a test can
 * see that one Escape closes only the top thing, as on the page. `pendingConfirm` stands for an inline question
 * left open behind the pop-ups.
 */
export function AnfitrionEscape({
  inicial,
}: {
  inicial: { preview?: boolean; objective?: boolean; versions?: boolean; pendingConfirm?: boolean };
}) {
  const [isPreviewOpen, setIsPreviewOpen] = React.useState(Boolean(inicial.preview));
  const [isObjectiveModalOpen, setIsObjectiveModalOpen] = React.useState(Boolean(inicial.objective));
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = React.useState(Boolean(inicial.versions));
  const [pendingConfirm, setPendingConfirm] = React.useState<{ key: string } | null>(
    inicial.pendingConfirm ? { key: 'delete-objective-obj-1' } : null
  );
  const [objectiveForm, setObjectiveForm] = React.useState({ name: '', description: '' });
  const [previewCoberturaAnswer, setPreviewCoberturaAnswer] = React.useState<boolean | null>(null);

  // Copy of the page's handler (E:315-328), with the states this stand-in holds.
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isPreviewOpen) { setIsPreviewOpen(false); return; }
      if (isObjectiveModalOpen) { setIsObjectiveModalOpen(false); return; }
      if (isVersionHistoryOpen) { setIsVersionHistoryOpen(false); return; }
      if (pendingConfirm !== null) { setPendingConfirm(null); return; }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, isObjectiveModalOpen, isVersionHistoryOpen, pendingConfirm]);

  return (
    <>
      <p data-testid="pregunta-en-linea">{pendingConfirm ? 'abierta' : 'cerrada'}</p>
      <ObjetivoDialogoNuevo
        isObjectiveModalOpen={isObjectiveModalOpen}
        setIsObjectiveModalOpen={setIsObjectiveModalOpen}
        editingObjective={inicial.objective ? objetivo() : null}
        objectiveForm={objectiveForm}
        setObjectiveForm={setObjectiveForm}
        isSaving={false}
        handleSaveObjective={() => {}}
      />
      <VersionesDialogoNuevo
        isVersionHistoryOpen={isVersionHistoryOpen}
        setIsVersionHistoryOpen={setIsVersionHistoryOpen}
        loadingVersions={false}
        versions={[]}
      />
      <VistaPreviaNuevo
        isPreviewOpen={isPreviewOpen}
        setIsPreviewOpen={setIsPreviewOpen}
        previewModule={moduloConIndicadores()}
        previewCoberturaAnswer={previewCoberturaAnswer}
        setPreviewCoberturaAnswer={setPreviewCoberturaAnswer}
      />
    </>
  );
}
