/**
 * Release GC4, part C1 (redesign, Gestor de Cambio): invented data and prop sets for the unit tests of the
 * editor's three section views in the new look (`EditorCabeceraNuevo`, `EditorObjetivosNuevo`,
 * `EditorDemoNuevo`). Every handler and setter is a `vi.fn()`, so a test can see what the view asked the page
 * to do. The views are not wired into the page yet; these props stand in for the page's own state.
 *
 * Every person, address, template, objective, module and indicator here is invented.
 */
import { vi } from 'vitest';
import type { AssessmentTemplate } from '@/types/assessment-builder';
import type { EditorCabeceraNuevoProps } from '@/components/gestor-nuevo/constructor/EditorCabeceraNuevo';
import type { EditorObjetivosNuevoProps } from '@/components/gestor-nuevo/constructor/EditorObjetivosNuevo';
import type { EditorDemoNuevoProps } from '@/components/gestor-nuevo/constructor/EditorDemoNuevo';
import type {
  IndicadorEditor,
  ModuloEditor,
  ObjetivoEditor,
} from '@/components/gestor-nuevo/constructor/editorNuevo';

export const TEMPLATE_ID = 'tpl-editor-inventado';

/** An invented template; `status` and `is_archived` as asked. */
export function plantilla(over: Partial<AssessmentTemplate> = {}): AssessmentTemplate {
  return {
    id: TEMPLATE_ID,
    area: 'evaluacion',
    version: '3',
    name: 'Registro inventado',
    description: 'Descripción inventada',
    status: 'draft',
    scoring_config: {} as AssessmentTemplate['scoring_config'],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    is_archived: false,
    ...over,
  } as AssessmentTemplate;
}

export function indicador(over: Partial<IndicadorEditor> = {}): IndicadorEditor {
  return {
    id: 'ind-inventado',
    moduleId: 'mod-1',
    code: undefined,
    name: 'Indicador inventado',
    description: undefined,
    category: 'profundidad',
    frequencyConfig: undefined,
    frequencyUnitOptions: undefined,
    level0Descriptor: undefined,
    level1Descriptor: undefined,
    level2Descriptor: undefined,
    level3Descriptor: undefined,
    level4Descriptor: undefined,
    detalleOptions: undefined,
    evaluationGuidance: undefined,
    displayOrder: 2,
    weight: 1,
    visibilityCondition: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

export function modulo(over: Partial<ModuloEditor> = {}): ModuloEditor {
  return {
    id: 'mod-1',
    template_id: TEMPLATE_ID,
    objective_id: 'obj-1',
    name: 'Práctica inventada',
    description: 'Una práctica inventada',
    display_order: 1,
    weight: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  };
}

export function objetivo(over: Partial<ObjetivoEditor> = {}): ObjetivoEditor {
  return {
    id: 'obj-1',
    template_id: TEMPLATE_ID,
    name: 'Proceso inventado',
    description: 'Un proceso inventado',
    display_order: 1,
    weight: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  };
}

/** The head view's props: an admin on a draft with one module, nothing asked. */
export function cabeceraProps(over: Partial<EditorCabeceraNuevoProps> = {}): EditorCabeceraNuevoProps {
  return {
    template: plantilla(),
    isDraft: true,
    isArchived: false,
    canEdit: true,
    isAdmin: true,
    usageStats: null,
    modules: [modulo()],
    isEditingTemplate: false,
    setIsEditingTemplate: vi.fn(),
    templateForm: { name: 'Registro inventado', description: 'Descripción inventada' },
    setTemplateForm: vi.fn(),
    isSaving: false,
    handleUpdateTemplate: vi.fn(),
    openVersionHistory: vi.fn(),
    pendingConfirm: null,
    executeConfirm: vi.fn(),
    cancelConfirm: vi.fn(),
    isDeleting: false,
    handleDelete: vi.fn(),
    isArchiving: false,
    handleRestore: vi.fn(),
    isDuplicating: false,
    confirmDuplicate: vi.fn(),
    confirmArchive: vi.fn(),
    isPublishing: false,
    handlePublish: vi.fn(),
    publishStep: null,
    setPublishStep: vi.fn(),
    deliveryPreviewText: 'Calculando cuántos cursos lo recibirán…',
    executePublish: vi.fn(),
    ...over,
  };
}

/** A published template's head, as the page derives it. */
export function cabeceraPublicada(over: Partial<EditorCabeceraNuevoProps> = {}): EditorCabeceraNuevoProps {
  return cabeceraProps({ template: plantilla({ status: 'published' }), isDraft: false, ...over });
}

/** An archived template's head, as the page derives it (archived: no editing). */
export function cabeceraArchivada(over: Partial<EditorCabeceraNuevoProps> = {}): EditorCabeceraNuevoProps {
  return cabeceraProps({
    template: plantilla({ status: 'published', is_archived: true }),
    isDraft: false,
    isArchived: true,
    canEdit: false,
    ...over,
  });
}

/** The tree view's props: an admin who can edit, no objective yet. */
export function objetivosProps(over: Partial<EditorObjetivosNuevoProps> = {}): EditorObjetivosNuevoProps {
  return {
    objectives: [],
    setObjectives: vi.fn(),
    modules: [],
    canEdit: true,
    openObjectiveModal: vi.fn(),
    openModuleModal: vi.fn(),
    openIndicatorModal: vi.fn(),
    toggleModuleExpand: vi.fn(),
    openModulePreview: vi.fn(),
    pendingConfirm: null,
    executeConfirm: vi.fn(),
    cancelConfirm: vi.fn(),
    confirmDeleteObjective: vi.fn(),
    confirmDeleteModule: vi.fn(),
    confirmDeleteIndicator: vi.fn(),
    ...over,
  };
}

/** One open objective with one expanded module of two indicators (the first a locked cobertura). */
export function arbolAbierto(): Pick<EditorObjetivosNuevoProps, 'objectives' | 'modules'> {
  return {
    objectives: [objetivo({ isExpanded: true })],
    modules: [
      modulo({
        isExpanded: true,
        indicatorsLoaded: true,
        instructions: 'Instrucciones inventadas',
        indicators: [
          indicador({ id: 'ind-cob', name: 'Cobertura inventada', category: 'cobertura', displayOrder: 1, code: 'C-01' }),
          indicador({ id: 'ind-prof', name: 'Profundidad inventada', category: 'profundidad', displayOrder: 2 }),
        ],
      }),
    ],
  };
}

export const USUARIO_DEMO = {
  id: 'grant-1',
  user_id: 'user-demo-1',
  email: 'demo.inventada@example.test',
  full_name: 'Persona Inventada',
  granted_at: '2026-03-04T12:00:00Z',
};

export const RESULTADO_DEMO = { id: 'user-busca-1', email: 'busca.inventada@example.test', full_name: 'Buscada Inventada' };

/** The demo view's props: an admin on a published template, the section closed. */
export function demoProps(over: Partial<EditorDemoNuevoProps> = {}): EditorDemoNuevoProps {
  return {
    template: plantilla({ status: 'published' }),
    isArchived: false,
    isAdmin: true,
    isDemoSectionOpen: false,
    handleDemoSectionToggle: vi.fn(),
    copyDemoLink: vi.fn(),
    demoSearchQuery: '',
    setDemoSearchQuery: vi.fn(),
    demoSearching: false,
    demoSearchResults: [],
    selectedDemoUsers: [],
    setSelectedDemoUsers: vi.fn(),
    grantingAccess: false,
    handleGrantDemoAccess: vi.fn(),
    demoUsers: [],
    loadingDemoUsers: false,
    revokingUserId: null,
    handleRevokeDemoAccess: vi.fn(),
    ...over,
  };
}

/** Runs the state updater a view handed to a setter `vi.fn()` (its last call) on `prev`. */
export function runUpdater<T>(setter: unknown, prev: T): T {
  const calls = (setter as { mock: { calls: unknown[][] } }).mock.calls;
  const arg = calls[calls.length - 1][0];
  return typeof arg === 'function' ? (arg as (p: T) => T)(prev) : (arg as T);
}
