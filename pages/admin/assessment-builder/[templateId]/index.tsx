import { useSupabaseClient } from '@supabase/auth-helpers-react';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import MainLayout from '@/components/layout/MainLayout';
import { ResponsiveFunctionalPageHeader } from '@/components/layout/FunctionalPageHeader';
import {
  ClipboardList,
  ArrowLeft,
  Save,
  Plus,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Upload,
  Copy,
  History,
  Lock,
  Eye,
  X,
  Target,
  Archive,
  RotateCcw,
  UserPlus,
  Link2,
  Search,
  Play,
} from 'lucide-react';
import type {
  AssessmentTemplate,
  AssessmentModule,
  AssessmentObjective,
  TransformationArea,
  IndicatorCategory,
  FrequencyUnit,
  MappedIndicator,
  UpdateTemplateRequest,
  CreateModuleRequest,
  UpdateModuleRequest,
  CreateObjectiveRequest,
  UpdateObjectiveRequest,
} from '@/types/assessment-builder';
import {
  AREA_LABELS,
  AREA_CODES,
  CATEGORY_LABELS,
  ENTITY_LABELS,
  FREQUENCY_UNIT_OPTIONS,
  FREQUENCY_UNIT_LABELS,
  DEFAULT_FREQUENCY_UNIT_OPTIONS,
} from '@/types/assessment-builder';
import { buildFrequencyConfig, validateFrequencyConfig } from '@/lib/services/assessment-builder/frequencyConfig';
import { validateProfundidadDescriptors } from '@/lib/validation/profundidadValidator';
import { useLook } from '@/contexts/LookContext';
import EditorNuevo from '@/components/gestor-nuevo/constructor/EditorNuevo';
import { CRUMBS_CONSTRUCTOR_HIJO } from '@/components/gestor-nuevo/constructor/constructorNuevo';

const STATUS_LABELS: Record<string, { label: string; bgColor: string; textColor: string }> = {
  draft: { label: 'Borrador', bgColor: 'bg-yellow-100', textColor: 'text-yellow-800' },
  published: { label: 'Publicado', bgColor: 'bg-amber-100', textColor: 'text-amber-800' },
  archived: { label: 'Archivado', bgColor: 'bg-gray-100', textColor: 'text-gray-800' },
};

// The app's toaster sits bottom-right, over the indicator modal's action buttons, and a toast never expires
// while hovered. Errors raised from that modal show at the top so the admin can fix the form and retry at once.
const INDICATOR_MODAL_TOAST = { position: 'top-center' } as const;

// The builder consumes the exact camelCase shape the indicator API returns
// (mapIndicatorRow), so derive it rather than maintaining a parallel interface.
type IndicatorData = MappedIndicator;

interface ModuleWithIndicators extends Omit<AssessmentModule, 'indicators'> {
  indicators?: IndicatorData[];
  isExpanded?: boolean;
  indicatorsLoaded?: boolean;
}

type ObjectiveWithModules = AssessmentObjective & {
  isExpanded?: boolean;
}

/**
 * Publish refusal for an instrument without indicators, or null. A práctica
 * whose indicators were loaded into the page counts those (edits made in the
 * page included); one never opened counts the indicator_count the modules
 * list carries. The publish route refuses the same case with the same message.
 */
export function publishIndicatorBlocker(
  modules: Array<{ indicator_count?: number | null; indicators?: unknown[]; indicatorsLoaded?: boolean }>
): string | null {
  const total = modules.reduce((sum, m) => {
    const loaded = m.indicators?.length ?? 0;
    return sum + (m.indicatorsLoaded ? loaded : Math.max(loaded, Number(m.indicator_count) || 0));
  }, 0);
  return total === 0 ? 'El template debe tener al menos un indicador para ser publicado' : null;
}

/** GC-3c: state of the delivery preview shown in the publish confirmation. */
export type PublishDeliveryPreview =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; target: 'course_docente' | 'school_responsible' | null; courses: number; schools: number };

/** GC-3c: the one line under «¿Publicar este template?». */
export function publishDeliveryPreviewText(preview: PublishDeliveryPreview): string {
  if (preview.status === 'loading') return 'Calculando cuántos cursos lo recibirán…';
  if (preview.status === 'error') return 'No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.';
  if (preview.target === 'course_docente' && preview.courses > 0) {
    return `Al publicar, ${preview.courses} curso(s) con docente asignado recibirán este registro.`;
  }
  if (preview.target === 'school_responsible' && preview.schools > 0) {
    return `Al publicar, ${preview.schools} escuela(s) con responsable asignado recibirán este registro.`;
  }
  return 'Por ahora ningún curso recibirá este registro; llegará cuando se asigne un docente o responsable.';
}

/**
 * Body for the duplicate route (which requires a name). «Duplicar» on a live
 * instrument makes a copy: «<name> (copia)». «Editar (Nueva Versión)» on an
 * archived instrument keeps the name: the route numbers the new draft in the
 * instrument's own version scope (vía + grade, or vía + name without grade), so
 * the same name makes it the next version of that instrument. Both keep the
 * instrument's grade. Names are whitespace-trimmed, as the list page does (the
 * name column has no length limit).
 */
export function buildEditorDuplicateBody(template: {
  name: string;
  grade_id?: number | null;
  is_archived?: boolean | null;
}): { name: string; grade_id: number | null } {
  const name = String(template.name ?? '').trim();
  return {
    name: template.is_archived === true ? name : `${name} (copia)`,
    grade_id: template.grade_id ?? null,
  };
}

const TemplateEditor: React.FC = () => {
  const router = useRouter();
  const { templateId } = router.query;
  // Next hands out a new router object once the dynamic query is ready. Auth and the template load
  // must not re-run for that: a reload resets `loading` and collapses a tree the user already expanded.
  const routerRef = useRef(router);
  routerRef.current = router;
  const supabase = useSupabaseClient();
  const [user, setUser] = useState<any>(null);
  const userId: string | undefined = user?.id;
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Template state
  const [template, setTemplate] = useState<AssessmentTemplate | null>(null);
  const [modules, setModules] = useState<ModuleWithIndicators[]>([]);
  const [objectives, setObjectives] = useState<ObjectiveWithModules[]>([]);

  // Edit template modal
  const [isEditingTemplate, setIsEditingTemplate] = useState(false);
  const [templateForm, setTemplateForm] = useState<{ name: string; description: string }>({
    name: '',
    description: '',
  });

  // Objective modal
  const [isObjectiveModalOpen, setIsObjectiveModalOpen] = useState(false);
  const [editingObjective, setEditingObjective] = useState<ObjectiveWithModules | null>(null);
  const [objectiveForm, setObjectiveForm] = useState<{
    name: string;
    description: string;
  }>({
    name: '',
    description: '',
  });

  // Module modal
  const [isModuleModalOpen, setIsModuleModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<ModuleWithIndicators | null>(null);
  const [moduleObjectiveId, setModuleObjectiveId] = useState<string | null>(null);
  const [moduleForm, setModuleForm] = useState<{
    name: string;
    description: string;
    instructions: string;
  }>({
    name: '',
    description: '',
    instructions: '',
  });

  // Indicator modal
  const [isIndicatorModalOpen, setIsIndicatorModalOpen] = useState(false);
  const [indicatorModuleId, setIndicatorModuleId] = useState<string | null>(null);
  const [editingIndicator, setEditingIndicator] = useState<IndicatorData | null>(null);
  // Whether the first indicator (cobertura-locked) is being created/edited
  const [isFirstIndicatorLocked, setIsFirstIndicatorLocked] = useState(false);
  const [indicatorForm, setIndicatorForm] = useState<{
    code: string;
    name: string;
    description: string;
    evaluationGuidance: string;
    category: IndicatorCategory;
    frequencyUnit: string;
    frequencyUnitOptions: FrequencyUnit[];
    frequencyMin: string;
    frequencyMax: string;
    frequencyStep: string;
    level0Descriptor: string;
    level1Descriptor: string;
    level2Descriptor: string;
    level3Descriptor: string;
    level4Descriptor: string;
    detalleOptions: string[];
  }>({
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
  });

  // Publishing state
  const [isPublishing, setIsPublishing] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<any[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Usage stats for warning banner
  const [usageStats, setUsageStats] = useState<{
    instanceCount: number;
    responseCount: number;
    hasResponses: boolean;
  } | null>(null);
  const [showEditWarning, setShowEditWarning] = useState(false);
  const [hasAcknowledgedWarning, setHasAcknowledgedWarning] = useState(false);

  // Archive/Delete state
  const [isArchiving, setIsArchiving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmData, setDeleteConfirmData] = useState<{
    counts?: { instances: number; responses: number; snapshots: number; modules: number };
  } | null>(null);

  // Preview modal state
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewModule, setPreviewModule] = useState<ModuleWithIndicators | null>(null);
  const [previewCoberturaAnswer, setPreviewCoberturaAnswer] = useState<boolean | null>(null);

  // Demo access state
  const [isDemoSectionOpen, setIsDemoSectionOpen] = useState(false);
  const [demoUsers, setDemoUsers] = useState<Array<{
    id: string;
    user_id: string;
    email: string;
    full_name: string;
    granted_at: string;
  }>>([]);
  const [loadingDemoUsers, setLoadingDemoUsers] = useState(false);
  const [demoSearchQuery, setDemoSearchQuery] = useState('');
  const [demoSearchResults, setDemoSearchResults] = useState<Array<{
    id: string;
    email: string;
    full_name: string;
  }>>([]);
  const [demoSearching, setDemoSearching] = useState(false);
  const [selectedDemoUsers, setSelectedDemoUsers] = useState<string[]>([]);
  const [grantingAccess, setGrantingAccess] = useState(false);
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);

  // Inline confirmation state (replaces window.confirm)
  const [pendingConfirm, setPendingConfirm] = useState<{
    key: string;
    onConfirm: () => void;
  } | null>(null);

  // Publish flow: a single inline confirmation. The former second step
  // ("¿Crear evaluaciones para docentes existentes?") sent upgradeExisting:true
  // to a grade-blind upgrade path and was removed (PROC-CONTAIN-01 A-01); the
  // publish API now rejects that flag with HTTP 409.
  const [publishStep, setPublishStep] = useState<null | 'confirm'>(null);
  // GC-3c: how many courses will receive it; a newer request wins.
  const [deliveryPreview, setDeliveryPreview] = useState<PublishDeliveryPreview>({ status: 'loading' });
  const deliveryPreviewRequest = useRef(0);

  const requestConfirm = (key: string, onConfirm: () => void) => {
    setPendingConfirm({ key, onConfirm });
  };

  const cancelConfirm = () => {
    setPendingConfirm(null);
  };

  const executeConfirm = () => {
    if (pendingConfirm) {
      const fn = pendingConfirm.onConfirm;
      setPendingConfirm(null);
      fn();
    }
  };

  // Close any open modal on Escape key (A-3)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isPreviewOpen) { setIsPreviewOpen(false); return; }
      if (isObjectiveModalOpen) { setIsObjectiveModalOpen(false); return; }
      if (isModuleModalOpen) { setIsModuleModalOpen(false); return; }
      if (isIndicatorModalOpen) { setIsIndicatorModalOpen(false); return; }
      if (isVersionHistoryOpen) { setIsVersionHistoryOpen(false); return; }
      if (publishStep !== null) { setPublishStep(null); return; }
      if (pendingConfirm !== null) { setPendingConfirm(null); return; }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, isObjectiveModalOpen, isModuleModalOpen, isIndicatorModalOpen, isVersionHistoryOpen, publishStep, pendingConfirm]);

  // Check auth and permissions
  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        routerRef.current.push('/login');
        return;
      }
      setUser(session.user);

      const { data: profileData } = await supabase
        .from('profiles')
        .select('avatar_url')
        .eq('id', session.user.id)
        .single();

      if (profileData?.avatar_url) {
        setAvatarUrl(profileData.avatar_url);
      }

      const { data: roles } = await supabase
        .from('user_roles')
        .select('role_type')
        .eq('user_id', session.user.id)
        .eq('is_active', true);

      const hasAdminAccess = roles?.some(r => ['admin', 'consultor'].includes(r.role_type)) || false;
      const adminRole = roles?.some((r: any) => r.role_type === 'admin') || false;
      setHasPermission(hasAdminAccess);
      setIsAdmin(adminRole);
    };

    checkAuth();
  }, [supabase]);

  // Fetch template and modules
  const fetchTemplate = useCallback(async () => {
    if (!templateId || typeof templateId !== 'string' || !userId || hasPermission === false) return;

    setLoading(true);
    try {
      // Fetch template
      const templateRes = await fetch(`/api/admin/assessment-builder/templates/${templateId}`);
      if (!templateRes.ok) {
        const data = await templateRes.json();
        throw new Error(data.error || 'Error al cargar el template');
      }
      const templateData = await templateRes.json();
      setTemplate(templateData.template);
      setTemplateForm({
        name: templateData.template.name,
        description: templateData.template.description || '',
      });
      // Store usage stats for published templates
      if (templateData.usageStats) {
        setUsageStats(templateData.usageStats);
      }

      // Fetch objectives
      const objectivesRes = await fetch(`/api/admin/assessment-builder/templates/${templateId}/objectives`);
      if (objectivesRes.ok) {
        const objectivesData = await objectivesRes.json();
        setObjectives((objectivesData.objectives || []).map((o: AssessmentObjective) => ({ ...o, isExpanded: false })));
      }

      // Fetch modules
      const modulesRes = await fetch(`/api/admin/assessment-builder/templates/${templateId}/modules`);
      if (modulesRes.ok) {
        const modulesData = await modulesRes.json();
        setModules((modulesData.modules || []).map((m: AssessmentModule) => ({ ...m, isExpanded: false })));
      }
    } catch (error: any) {
      console.error('Error fetching template:', error);
      toast.error(error.message || 'Error al cargar el template');
      routerRef.current.push('/admin/assessment-builder');
    } finally {
      setLoading(false);
    }
  }, [templateId, userId, hasPermission]);

  useEffect(() => {
    if (userId && hasPermission === true && templateId) {
      fetchTemplate();
    }
  }, [userId, hasPermission, templateId, fetchTemplate]);

  // Update template
  const handleUpdateTemplate = async () => {
    if (!template) return;

    setIsSaving(true);
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: templateForm.name.trim(),
          description: templateForm.description.trim() || undefined,
        } as UpdateTemplateRequest),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al actualizar el template');
      }

      const data = await response.json();
      setTemplate(data.template);
      setIsEditingTemplate(false);
      toast.success('Template actualizado');
    } catch (error: any) {
      console.error('Error updating template:', error);
      toast.error(error.message || 'Error al actualizar el template');
    } finally {
      setIsSaving(false);
    }
  };

  // Objective CRUD
  const openObjectiveModal = (objective?: ObjectiveWithModules) => {
    if (objective) {
      setEditingObjective(objective);
      setObjectiveForm({
        name: objective.name,
        description: objective.description || '',
      });
    } else {
      setEditingObjective(null);
      setObjectiveForm({ name: '', description: '' });
    }
    setIsObjectiveModalOpen(true);
  };

  const handleSaveObjective = async () => {
    if (!template) return;
    if (!objectiveForm.name.trim()) {
      toast.error('El nombre del objetivo es requerido');
      return;
    }

    setIsSaving(true);
    try {
      if (editingObjective) {
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/objectives/${editingObjective.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: objectiveForm.name.trim(),
              description: objectiveForm.description.trim() || undefined,
            } as UpdateObjectiveRequest),
          }
        );

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Error al actualizar el objetivo');
        }

        const data = await response.json();
        setObjectives(prev =>
          prev.map(o => (o.id === editingObjective.id ? { ...data.objective, isExpanded: o.isExpanded } : o))
        );
        toast.success(`${ENTITY_LABELS.objective} actualizado`);
      } else {
        const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/objectives`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            template_id: template.id,
            name: objectiveForm.name.trim(),
            description: objectiveForm.description.trim() || undefined,
          } as CreateObjectiveRequest),
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Error al crear el objetivo');
        }

        const data = await response.json();
        setObjectives(prev => [...prev, { ...data.objective, isExpanded: false }]);
        toast.success(`${ENTITY_LABELS.objective} creado`);
      }

      setIsObjectiveModalOpen(false);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al guardar el objetivo';
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteObjective = async (objective: ObjectiveWithModules) => {
    if (!template) return;

    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/objectives/${objective.id}`,
        { method: 'DELETE' }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al eliminar el objetivo');
      }

      setObjectives(prev => prev.filter(o => o.id !== objective.id));
      // Remove modules that belonged to this objective from state
      setModules(prev => prev.filter(m => m.objective_id !== objective.id));
      toast.success(`${ENTITY_LABELS.objective} eliminado`);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al eliminar el objetivo';
      toast.error(msg);
    }
  };

  // Module CRUD
  const openModuleModal = (objectiveId?: string, module?: ModuleWithIndicators) => {
    setModuleObjectiveId(objectiveId || null);
    if (module) {
      setEditingModule(module);
      setModuleForm({
        name: module.name,
        description: module.description || '',
        instructions: module.instructions || '',
      });
    } else {
      setEditingModule(null);
      setModuleForm({ name: '', description: '', instructions: '' });
    }
    setIsModuleModalOpen(true);
  };

  const handleSaveModule = async () => {
    if (!template) return;
    if (!moduleForm.name.trim()) {
      toast.error(`El nombre de la ${ENTITY_LABELS.module} es requerido`);
      return;
    }

    setIsSaving(true);
    try {
      if (editingModule) {
        // Update module
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/modules/${editingModule.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: moduleForm.name.trim(),
              description: moduleForm.description.trim() || undefined,
              instructions: moduleForm.instructions.trim() || undefined,
            } as UpdateModuleRequest),
          }
        );

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || `Error al actualizar la ${ENTITY_LABELS.module}`);
        }

        const data = await response.json();
        setModules(prev =>
          prev.map(m => (m.id === editingModule.id ? { ...data.module, isExpanded: m.isExpanded } : m))
        );
        toast.success(`${ENTITY_LABELS.module} actualizada`);
      } else {
        // Create module
        const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/modules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            template_id: template.id,
            name: moduleForm.name.trim(),
            description: moduleForm.description.trim() || undefined,
            instructions: moduleForm.instructions.trim() || undefined,
            objective_id: moduleObjectiveId || undefined,
          } as CreateModuleRequest),
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || `Error al crear la ${ENTITY_LABELS.module}`);
        }

        const data = await response.json();
        setModules(prev => [...prev, { ...data.module, isExpanded: false }]);
        toast.success(`${ENTITY_LABELS.module} creada`);
      }

      setIsModuleModalOpen(false);
    } catch (error: any) {
      console.error('Error saving module:', error);
      toast.error(error.message || `Error al guardar la ${ENTITY_LABELS.module.toLowerCase()}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteModule = async (module: ModuleWithIndicators) => {
    if (!template) return;

    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/modules/${module.id}`,
        { method: 'DELETE' }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || `Error al eliminar la ${ENTITY_LABELS.module}`);
      }

      setModules(prev => prev.filter(m => m.id !== module.id));
      toast.success(`${ENTITY_LABELS.module} eliminada`);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : `Error al eliminar la ${ENTITY_LABELS.module}`;
      toast.error(msg);
    }
  };

  // Generate indicator code from area + objective order + module order + indicator order
  const generateIndicatorCode = (moduleId: string, existingCount: number): string => {
    if (!template) return '';
    const areaCode = AREA_CODES[template.area] || '';
    const module = modules.find((m) => m.id === moduleId);
    if (!module) return '';

    // Find objective order
    const objective = objectives.find((o) => o.id === module.objective_id);
    const objOrder = objective ? objectives.indexOf(objective) + 1 : 1;

    // Find module order within its objective
    const objectiveModules = modules.filter((m) => m.objective_id === module.objective_id);
    const modOrder = objectiveModules.indexOf(module) + 1;

    // Next indicator order
    const indOrder = existingCount + 1;

    return `${areaCode}${objOrder}.${modOrder}.${indOrder}`;
  };

  /**
   * Prefills the frecuencia fields from an indicator's stored config. The
   * allowed periods come from frequency_config.allowed_units when present
   * (published contract), else the legacy frequency_unit_options column. A
   * legacy default unit such as "veces" is not a period, so the default falls
   * back to the first allowed period.
   */
  const frequencyFormFromIndicator = (indicator: IndicatorData) => {
    const config = indicator.frequencyConfig;
    const allowed: FrequencyUnit[] =
      config?.allowed_units && config.allowed_units.length > 0
        ? config.allowed_units
        : indicator.frequencyUnitOptions && indicator.frequencyUnitOptions.length > 0
          ? indicator.frequencyUnitOptions
          : [...DEFAULT_FREQUENCY_UNIT_OPTIONS];
    const storedUnit = config?.unit;
    const frequencyUnit = storedUnit && (allowed as string[]).includes(storedUnit) ? storedUnit : allowed[0];
    const asField = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
    return {
      frequencyUnit,
      frequencyUnitOptions: [...allowed],
      frequencyMin: asField(config?.min),
      frequencyMax: asField(config?.max),
      frequencyStep: asField(config?.step),
    };
  };

  /** Parses the frecuencia fields into the config the API stores; NaN for blanks so the validator reports them. */
  const frequencyConfigFromForm = () => {
    const num = (raw: string) => (raw.trim() === '' ? Number.NaN : Number(raw));
    return buildFrequencyConfig(editingIndicator?.frequencyConfig, indicatorForm.frequencyUnit, {
      min: num(indicatorForm.frequencyMin),
      max: num(indicatorForm.frequencyMax),
      step: num(indicatorForm.frequencyStep),
      allowed_units: indicatorForm.frequencyUnitOptions,
    });
  };

  // Indicator CRUD
  const openIndicatorModal = (moduleId: string, indicator?: IndicatorData) => {
    setIndicatorModuleId(moduleId);

    const module = modules.find((m) => m.id === moduleId);
    const currentIndicators = module?.indicators || [];

    if (indicator) {
      // Editing: first indicator (display_order === 1) is locked to cobertura
      const isFirst = indicator.displayOrder === 1 && currentIndicators.length > 0;
      setIsFirstIndicatorLocked(isFirst);
      setEditingIndicator(indicator);
      setIndicatorForm({
        code: indicator.code || '',
        name: indicator.name,
        description: indicator.description || '',
        evaluationGuidance: indicator.evaluationGuidance || '',
        category: indicator.category,
        ...frequencyFormFromIndicator(indicator),
        level0Descriptor: indicator.level0Descriptor || '',
        level1Descriptor: indicator.level1Descriptor || '',
        level2Descriptor: indicator.level2Descriptor || '',
        level3Descriptor: indicator.level3Descriptor || '',
        level4Descriptor: indicator.level4Descriptor || '',
        detalleOptions: indicator.detalleOptions && indicator.detalleOptions.length > 0
          ? indicator.detalleOptions
          : ['', ''],
      });
    } else {
      // Creating new: first indicator of module must be cobertura
      const isFirst = currentIndicators.length === 0;
      setIsFirstIndicatorLocked(isFirst);
      setEditingIndicator(null);

      // Auto-generate code
      const autoCode = generateIndicatorCode(moduleId, currentIndicators.length);

      setIndicatorForm({
        code: autoCode,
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
      });
    }
    setIsIndicatorModalOpen(true);
  };

  const handleSaveIndicator = async () => {
    if (!template || !indicatorModuleId) return;
    if (!indicatorForm.name.trim()) {
      toast.error('El nombre del indicador es requerido', INDICATOR_MODAL_TOAST);
      return;
    }

    // For profundidad, require at least one level descriptor (shared validator)
    if (indicatorForm.category === 'profundidad') {
      const result = validateProfundidadDescriptors([
        indicatorForm.level0Descriptor,
        indicatorForm.level1Descriptor,
        indicatorForm.level2Descriptor,
        indicatorForm.level3Descriptor,
        indicatorForm.level4Descriptor,
      ]);
      if (!result.valid) {
        toast.error(result.error!, INDICATOR_MODAL_TOAST);
        return;
      }
    }

    // For frecuencia, require the full publish-time contract (same validator
    // the publish endpoint enforces, so the admin learns about gaps here).
    if (indicatorForm.category === 'frecuencia') {
      if (indicatorForm.frequencyUnitOptions.length === 0) {
        toast.error('Los indicadores de frecuencia requieren al menos un período permitido', INDICATOR_MODAL_TOAST);
        return;
      }
      const check = validateFrequencyConfig(frequencyConfigFromForm());
      if (!check.valid) {
        toast.error(`Configuración de frecuencia incompleta: ${check.errors[0]}`, INDICATOR_MODAL_TOAST);
        return;
      }
    }

    // For detalle, validate options
    if (indicatorForm.category === 'detalle') {
      const filledOptions = indicatorForm.detalleOptions.map(o => o.trim()).filter(o => o.length > 0);
      if (filledOptions.length < 2) {
        toast.error('Los indicadores de detalle requieren al menos 2 opciones', INDICATOR_MODAL_TOAST);
        return;
      }
      const unique = new Set(filledOptions.map(o => o.toLowerCase()));
      if (unique.size !== filledOptions.length) {
        toast.error('Las opciones de detalle no pueden repetirse', INDICATOR_MODAL_TOAST);
        return;
      }
    }

    setIsSaving(true);
    try {
      const body: any = {
        name: indicatorForm.name.trim(),
        description: indicatorForm.description.trim() || null,
        evaluationGuidance: indicatorForm.evaluationGuidance.trim() || null,
        category: indicatorForm.category,
      };

      if (indicatorForm.code.trim()) {
        body.code = indicatorForm.code.trim();
      }

      if (indicatorForm.category === 'frecuencia') {
        // Full config (unit, min/max/step, allowed_units) merged onto the
        // existing one so any field the modal doesn't expose isn't wiped.
        body.frequencyConfig = frequencyConfigFromForm();
        body.frequencyUnitOptions = indicatorForm.frequencyUnitOptions;
      }

      if (indicatorForm.category === 'profundidad') {
        body.level0Descriptor = indicatorForm.level0Descriptor.trim() || null;
        body.level1Descriptor = indicatorForm.level1Descriptor.trim() || null;
        body.level2Descriptor = indicatorForm.level2Descriptor.trim() || null;
        body.level3Descriptor = indicatorForm.level3Descriptor.trim() || null;
        body.level4Descriptor = indicatorForm.level4Descriptor.trim() || null;
      }

      if (indicatorForm.category === 'detalle') {
        body.detalleOptions = indicatorForm.detalleOptions.map(o => o.trim()).filter(o => o.length > 0);
      }

      if (editingIndicator) {
        // Update indicator
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/modules/${indicatorModuleId}/indicators/${editingIndicator.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        );

        if (!response.ok) {
          const data = await response.json();
          const details = Array.isArray(data.details) && data.details.length > 0 ? ` ${data.details.join('; ')}` : '';
          throw new Error(`${data.error || 'Error al actualizar el indicador'}${details}`);
        }

        const data = await response.json();
        setModules(prev =>
          prev.map(m =>
            m.id === indicatorModuleId
              ? {
                  ...m,
                  indicators: (m.indicators || []).map(ind =>
                    ind.id === editingIndicator.id ? data.indicator : ind
                  ),
                }
              : m
          )
        );
        toast.success('Indicador actualizado');
        // F1: saved, but some year expectations no longer fit the new rules;
        // publishing stays blocked until they are corrected.
        if (Array.isArray(data.expectationWarnings) && data.expectationWarnings.length > 0) {
          toast(
            `Atención: ${data.expectationWarnings.length} expectativa(s) ya no calzan con las nuevas reglas ` +
              `y deben corregirse en Expectativas antes de publicar. ${data.expectationWarnings.join('; ')}`,
            { icon: '⚠️', duration: 12000, id: 'indicator-expectation-warnings' }
          );
        }
      } else {
        // Create indicator
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/modules/${indicatorModuleId}/indicators`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        );

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Error al crear el indicador');
        }

        const data = await response.json();
        setModules(prev =>
          prev.map(m =>
            m.id === indicatorModuleId
              ? { ...m, indicators: [...(m.indicators || []), data.indicator] }
              : m
          )
        );
        toast.success('Indicador creado');
      }

      setIsIndicatorModalOpen(false);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al guardar el indicador';
      toast.error(msg, INDICATOR_MODAL_TOAST);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteIndicator = async (moduleId: string, indicator: IndicatorData) => {
    if (!template) return;

    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/modules/${moduleId}/indicators/${indicator.id}`,
        { method: 'DELETE' }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al eliminar el indicador');
      }

      setModules(prev =>
        prev.map(m =>
          m.id === moduleId
            ? { ...m, indicators: (m.indicators || []).filter(ind => ind.id !== indicator.id) }
            : m
        )
      );
      toast.success('Indicador eliminado');
      toast('Los códigos de indicadores pueden no coincidir con el orden actual', { icon: '\u26A0\uFE0F', duration: 4000 });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al eliminar el indicador';
      toast.error(msg);
    }
  };

  // Publishing functions
  const handlePublish = async () => {
    if (!template) return;

    if (modules.length === 0) {
      toast.error(`El template debe tener al menos una ${ENTITY_LABELS.module.toLowerCase()} para ser publicado`);
      return;
    }

    const indicatorBlocker = publishIndicatorBlocker(modules);
    if (indicatorBlocker) {
      toast.error(indicatorBlocker);
      return;
    }

    // Open inline publish confirmation (step 1)
    setPublishStep('confirm');
    void loadDeliveryPreview(template.id);
    return;
  };

  // GC-3c: never blocks «Sí, publicar»; only fills the line under the question.
  const loadDeliveryPreview = async (templateId: string) => {
    const requestId = ++deliveryPreviewRequest.current;
    setDeliveryPreview({ status: 'loading' });
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${templateId}/delivery-preview`);
      if (!response.ok) throw new Error('preview failed');
      const data = await response.json();
      if (requestId !== deliveryPreviewRequest.current) return;
      setDeliveryPreview({
        status: 'ready',
        target: data?.target === 'course_docente' || data?.target === 'school_responsible' ? data.target : null,
        courses: Number(data?.courses) || 0,
        schools: Number(data?.schools) || 0,
      });
    } catch {
      if (requestId !== deliveryPreviewRequest.current) return;
      setDeliveryPreview({ status: 'error' });
    }
  };

  const executePublish = async () => {
    if (!template) return;
    setPublishStep(null);
    setIsPublishing(true);
    try {
      // Never sends upgradeExisting: the publish API rejects it (409) and the
      // grade-blind upgrade flow no longer exists in this UI.
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al publicar');
      }

      const data = await response.json();
      setTemplate(prev => prev ? { ...prev, status: 'published', version: data.template.version } : null);

      toast.success(data.message || 'Template publicado correctamente');
    } catch (error: any) {
      console.error('Error publishing:', error);
      toast.error(error.message || 'Error al publicar template');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDuplicate = async () => {
    if (!template) return;
    setIsDuplicating(true);
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildEditorDuplicateBody(template)),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al duplicar');
      }

      const data = await response.json();
      toast.success('Nueva versión borrador creada. Ahora puedes editar.');
      // Navigate to the new template
      router.push(`/admin/assessment-builder/${data.template.id}`);
    } catch (error: any) {
      console.error('Error duplicating:', error);
      toast.error(error.message || 'Error al duplicar template');
    } finally {
      setIsDuplicating(false);
    }
  };

  const openVersionHistory = async () => {
    if (!template) return;
    setIsVersionHistoryOpen(true);
    setLoadingVersions(true);

    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/versions`);
      if (response.ok) {
        const data = await response.json();
        setVersions(data.versions || []);
      }
    } catch (error) {
      console.error('Error loading versions:', error);
    } finally {
      setLoadingVersions(false);
    }
  };

  // Archive a published template
  const handleArchive = async () => {
    if (!template || template.status !== 'published' || template.is_archived) return;

    setIsArchiving(true);
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/archive`, {
        method: 'POST',
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al archivar template');
      }

      toast.success('Template archivado correctamente');
      router.push('/admin/assessment-builder');
    } catch (error: any) {
      console.error('Error archiving:', error);
      toast.error(error.message || 'Error al archivar template');
    } finally {
      setIsArchiving(false);
    }
  };

  // Restore an archived template
  const handleRestore = async () => {
    if (!template || !template.is_archived) return;

    setIsArchiving(true);
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}/archive?action=restore`, {
        method: 'POST',
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al restaurar template');
      }

      toast.success('Template restaurado correctamente');
      // Reload to update is_archived state
      fetchTemplate();
    } catch (error: any) {
      console.error('Error restoring:', error);
      toast.error(error.message || 'Error al restaurar template');
    } finally {
      setIsArchiving(false);
    }
  };

  // Delete template (with confirmation for templates with data)
  const handleDelete = async () => {
    if (!template) return;

    // Draft templates - use inline confirmation
    if (template.status === 'draft') {
      requestConfirm('delete-draft-template', () => executeDelete());
      return;
    }

    // Non-archived published templates can't be deleted
    if (!template.is_archived) {
      toast.error('Los templates publicados deben ser archivados antes de eliminarse');
      return;
    }

    // Check for related data first
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/admin/assessment-builder/templates/${template.id}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (data.requiresConfirmation) {
        // Show confirmation modal
        setDeleteConfirmData({ counts: data.counts });
        setShowDeleteConfirm(true);
        setIsDeleting(false);
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || 'Error al eliminar template');
      }

      toast.success('Template eliminado correctamente');
      router.push('/admin/assessment-builder');
    } catch (error: any) {
      console.error('Error deleting:', error);
      toast.error(error.message || 'Error al eliminar template');
      setIsDeleting(false);
    }
  };

  // Execute delete with confirmation
  const executeDelete = async (withConfirm = false) => {
    if (!template) return;

    setIsDeleting(true);
    try {
      const url = withConfirm
        ? `/api/admin/assessment-builder/templates/${template.id}?confirm=true`
        : `/api/admin/assessment-builder/templates/${template.id}`;

      const response = await fetch(url, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al eliminar template');
      }

      toast.success('Template eliminado correctamente');
      router.push('/admin/assessment-builder');
    } catch (error: any) {
      console.error('Error deleting:', error);
      toast.error(error.message || 'Error al eliminar template');
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const toggleModuleExpand = async (moduleId: string) => {
    const module = modules.find(m => m.id === moduleId);
    if (!module) return;

    // If expanding and indicators not loaded yet, fetch them
    if (!module.isExpanded && !module.indicatorsLoaded && template) {
      try {
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/modules/${moduleId}/indicators`
        );
        if (response.ok) {
          const data = await response.json();
          setModules(prev =>
            prev.map(m =>
              m.id === moduleId
                ? { ...m, isExpanded: true, indicators: data.indicators || [], indicatorsLoaded: true }
                : m
            )
          );
          return;
        }
      } catch (error) {
        console.error('Error fetching indicators:', error);
      }
    }

    setModules(prev =>
      prev.map(m => (m.id === moduleId ? { ...m, isExpanded: !m.isExpanded } : m))
    );
  };

  // Open preview modal for a module — fetches indicators first if not yet loaded
  const openModulePreview = async (module: ModuleWithIndicators) => {
    let moduleToPreview = module;
    if (!module.indicatorsLoaded && template) {
      try {
        const response = await fetch(
          `/api/admin/assessment-builder/templates/${template.id}/modules/${module.id}/indicators`
        );
        if (response.ok) {
          const data = await response.json();
          moduleToPreview = { ...module, indicators: data.indicators || [], indicatorsLoaded: true };
          setModules(prev => prev.map(m => m.id === module.id ? moduleToPreview : m));
        }
      } catch (error) {
        console.error('Error fetching indicators for preview:', error);
      }
    }
    setPreviewModule(moduleToPreview);
    setPreviewCoberturaAnswer(null);
    setIsPreviewOpen(true);
  };

  // Demo access functions
  const fetchDemoUsers = useCallback(async () => {
    if (!template) return;
    setLoadingDemoUsers(true);
    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/demo-access`
      );
      if (response.ok) {
        const data = await response.json();
        setDemoUsers(data.demo_access || []);
      }
    } catch (error) {
      console.error('Error fetching demo users:', error);
    } finally {
      setLoadingDemoUsers(false);
    }
  }, [template]);

  const handleDemoSectionToggle = () => {
    const next = !isDemoSectionOpen;
    setIsDemoSectionOpen(next);
    if (next && demoUsers.length === 0) {
      fetchDemoUsers();
    }
  };

  useEffect(() => {
    if (!demoSearchQuery || demoSearchQuery.length < 2) {
      setDemoSearchResults([]);
      return;
    }
    const timeout = setTimeout(async () => {
      setDemoSearching(true);
      try {
        const response = await fetch(
          `/api/admin/users/search?q=${encodeURIComponent(demoSearchQuery)}`
        );
        if (response.ok) {
          const data = await response.json();
          // Filter out users who already have demo access
          const existingIds = new Set(demoUsers.map(u => u.user_id));
          setDemoSearchResults(
            (data.users || []).filter((u: any) => !existingIds.has(u.id))
          );
        }
      } catch (error) {
        console.error('Error searching users:', error);
      } finally {
        setDemoSearching(false);
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [demoSearchQuery, demoUsers]);

  // Redesign, release GC4: the new look (an account that chose it) draws its own view of this page's state;
  // while the look is unknown it counts as today's.
  const isNuevo = useLook().look === 'nuevo';

  const handleGrantDemoAccess = async () => {
    if (!template || selectedDemoUsers.length === 0) return;
    setGrantingAccess(true);
    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/demo-access`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_ids: selectedDemoUsers }),
        }
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al otorgar acceso demo');
      }
      toast.success('Acceso demo otorgado');
      setSelectedDemoUsers([]);
      setDemoSearchQuery('');
      setDemoSearchResults([]);
      fetchDemoUsers();
    } catch (error: any) {
      toast.error(error.message || 'Error al otorgar acceso demo');
    } finally {
      setGrantingAccess(false);
    }
  };

  const handleRevokeDemoAccess = async (userId: string) => {
    if (!template) return;
    setRevokingUserId(userId);
    try {
      const response = await fetch(
        `/api/admin/assessment-builder/templates/${template.id}/demo-access`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_ids: [userId] }),
        }
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al revocar acceso demo');
      }
      toast.success('Acceso demo revocado');
      setDemoUsers(prev => prev.filter(u => u.user_id !== userId));
    } catch (error: any) {
      toast.error(error.message || 'Error al revocar acceso demo');
    } finally {
      setRevokingUserId(null);
    }
  };

  const copyDemoLink = async () => {
    if (!template) return;
    const url = `${window.location.origin}/demo/assessments/${template.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Enlace copiado al portapapeles');
    } catch {
      toast.error('No se pudo copiar el enlace');
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem('rememberMe');
    sessionStorage.removeItem('sessionOnly');
    router.push('/login');
  };

  // Inline confirm wrappers — defined here so they appear after all handlers (A, ID-1)
  const confirmDeleteObjective = (objective: ObjectiveWithModules) => {
    requestConfirm(`delete-objective-${objective.id}`, () => handleDeleteObjective(objective));
  };

  const confirmDeleteModule = (module: ModuleWithIndicators) => {
    requestConfirm(`delete-module-${module.id}`, () => handleDeleteModule(module));
  };

  const confirmDeleteIndicator = (moduleId: string, indicator: IndicatorData) => {
    requestConfirm(`delete-indicator-${indicator.id}`, () => handleDeleteIndicator(moduleId, indicator));
  };

  const confirmDuplicate = () => {
    requestConfirm('duplicate-template', () => handleDuplicate());
  };

  const confirmArchive = () => {
    requestConfirm('archive-template', () => handleArchive());
  };

  // The new look: the same states on the same conditions, in the same order, inside the frame. Every value,
  // setter and handler below is the page's own; nothing is held by the view (a restore remounts it).
  if (isNuevo) {
    const estado =
      loading || hasPermission === null ? 'cargando' : hasPermission === false ? 'denegado' : !template ? 'no-encontrado' : 'principal';
    // Today's derived values (below, before the main return), worked out the same way.
    const nuevoIsDraft = template?.status === 'draft';
    const nuevoIsArchived = template?.is_archived === true;
    const nuevoCanEdit = !nuevoIsArchived && isAdmin;
    return (
      <MainLayout
        user={user}
        currentPage="assessment-builder"
        pageTitle=""
        breadcrumbs={CRUMBS_CONSTRUCTOR_HIJO}
        isAdmin={estado !== 'denegado'}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <EditorNuevo
          estado={estado}
          template={estado === 'principal' ? template : null}
          cabecera={{
            isDraft: nuevoIsDraft,
            isArchived: nuevoIsArchived,
            canEdit: nuevoCanEdit,
            isAdmin,
            usageStats,
            modules,
            isEditingTemplate,
            setIsEditingTemplate,
            templateForm,
            setTemplateForm,
            isSaving,
            handleUpdateTemplate,
            openVersionHistory,
            pendingConfirm,
            executeConfirm,
            cancelConfirm,
            isDeleting,
            handleDelete,
            isArchiving,
            handleRestore,
            isDuplicating,
            confirmDuplicate,
            confirmArchive,
            isPublishing,
            handlePublish,
            publishStep,
            setPublishStep,
            deliveryPreviewText: publishDeliveryPreviewText(deliveryPreview),
            executePublish,
          }}
          objetivos={{
            objectives,
            setObjectives,
            modules,
            canEdit: nuevoCanEdit,
            openObjectiveModal,
            openModuleModal,
            openIndicatorModal,
            toggleModuleExpand,
            openModulePreview,
            pendingConfirm,
            executeConfirm,
            cancelConfirm,
            confirmDeleteObjective,
            confirmDeleteModule,
            confirmDeleteIndicator,
          }}
          demo={{
            isArchived: nuevoIsArchived,
            isAdmin,
            isDemoSectionOpen,
            handleDemoSectionToggle,
            copyDemoLink,
            demoSearchQuery,
            setDemoSearchQuery,
            demoSearching,
            demoSearchResults,
            selectedDemoUsers,
            setSelectedDemoUsers,
            grantingAccess,
            handleGrantDemoAccess,
            demoUsers,
            loadingDemoUsers,
            revokingUserId,
            handleRevokeDemoAccess,
          }}
          objetivo={{
            isObjectiveModalOpen,
            setIsObjectiveModalOpen,
            editingObjective,
            objectiveForm,
            setObjectiveForm,
            isSaving,
            handleSaveObjective,
          }}
          modulo={{
            isModuleModalOpen,
            setIsModuleModalOpen,
            editingModule,
            moduleForm,
            setModuleForm,
            isSaving,
            handleSaveModule,
          }}
          indicador={{
            isIndicatorModalOpen,
            setIsIndicatorModalOpen,
            editingIndicator,
            isFirstIndicatorLocked,
            indicatorForm,
            setIndicatorForm,
            isSaving,
            handleSaveIndicator,
            checkFrequencyConfig: () => validateFrequencyConfig(frequencyConfigFromForm()),
          }}
          versiones={{
            isVersionHistoryOpen,
            setIsVersionHistoryOpen,
            loadingVersions,
            versions,
          }}
          vistaPrevia={{
            isPreviewOpen,
            setIsPreviewOpen,
            previewModule,
            previewCoberturaAnswer,
            setPreviewCoberturaAnswer,
          }}
          eliminar={{
            open: showDeleteConfirm && !!deleteConfirmData,
            counts: deleteConfirmData?.counts,
            busy: isDeleting,
            onCancel: () => {
              setShowDeleteConfirm(false);
              setDeleteConfirmData(null);
            },
            onConfirm: () => executeDelete(true),
          }}
        />
      </MainLayout>
    );
  }

  // Loading state
  if (loading || hasPermission === null) {
    return (
      <div className="min-h-screen bg-brand_light flex justify-center items-center">
        <p className="text-xl text-brand_primary">Cargando...</p>
      </div>
    );
  }

  // Access denied
  if (hasPermission === false) {
    return (
      <MainLayout
        user={user}
        currentPage="assessment-builder"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <div className="flex flex-col justify-center items-center min-h-[50vh]">
          <div className="text-center p-8">
            <h1 className="text-2xl font-semibold text-brand_primary mb-4">Acceso Denegado</h1>
            <p className="text-gray-700 mb-6">No tienes permiso para editar templates de registro.</p>
            <Link href="/dashboard" legacyBehavior>
              <a className="px-6 py-2 bg-brand_primary text-white rounded-lg shadow hover:bg-opacity-90 transition-colors">
                Ir al Panel
              </a>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  if (!template) {
    return (
      <MainLayout
        user={user}
        currentPage="assessment-builder"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={true}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <div className="flex flex-col justify-center items-center min-h-[50vh]">
          <div className="text-center p-8">
            <h1 className="text-2xl font-semibold text-brand_primary mb-4">Template no encontrado</h1>
            <Link href="/admin/assessment-builder" legacyBehavior>
              <a className="px-6 py-2 bg-brand_primary text-white rounded-lg shadow hover:bg-opacity-90 transition-colors">
                Volver a la lista
              </a>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  const statusStyle = STATUS_LABELS[template.status] || STATUS_LABELS.draft;
  const isDraft = template.status === 'draft';
  const isArchived = template.is_archived === true;
  // canEdit: Allow editing if not archived AND user is admin (consultors are read-only)
  const canEdit = !isArchived && isAdmin;

  return (
    <MainLayout
      user={user}
      currentPage="assessment-builder"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={true}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      <ResponsiveFunctionalPageHeader
        icon={<ClipboardList />}
        title="Constructor de Registros"
        subtitle={template.name}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Back button */}
        <Link href="/admin/assessment-builder" legacyBehavior>
          <a className="inline-flex items-center text-sm text-gray-600 hover:text-brand_primary mb-6">
            <ArrowLeft className="w-4 h-4 mr-1" />
            Volver a la lista
          </a>
        </Link>

        {/* Warning banner for published templates with responses */}
        {!isDraft && usageStats?.hasResponses && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 text-amber-500">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="flex-1">
                <h4 className="text-sm font-medium text-amber-800">
                  Este template tiene registros en uso
                </h4>
                <p className="text-sm text-amber-700 mt-1">
                  Hay {usageStats.instanceCount} registro{usageStats.instanceCount !== 1 ? 's' : ''} asignado{usageStats.instanceCount !== 1 ? 's' : ''} con {usageStats.responseCount} respuesta{usageStats.responseCount !== 1 ? 's' : ''} registrada{usageStats.responseCount !== 1 ? 's' : ''}.
                  Los cambios que realices afectarán a los nuevos registros. Las respuestas existentes mantendrán su snapshot actual.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Template Info Card */}
        <div className="bg-white shadow-md rounded-lg overflow-hidden mb-6">
          <div className="p-6 border-b border-gray-200">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                {isEditingTemplate ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                      <input
                        type="text"
                        value={templateForm.name}
                        onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                      <textarea
                        value={templateForm.description}
                        onChange={(e) => setTemplateForm({ ...templateForm, description: e.target.value })}
                        rows={2}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={handleUpdateTemplate}
                        disabled={isSaving}
                        className="px-3 py-1.5 bg-brand_primary text-white rounded text-sm hover:bg-brand_primary/90 disabled:opacity-50"
                      >
                        {isSaving ? 'Guardando...' : 'Guardar'}
                      </button>
                      <button
                        onClick={() => {
                          setIsEditingTemplate(false);
                          setTemplateForm({ name: template.name, description: template.description || '' });
                        }}
                        className="px-3 py-1.5 text-gray-600 hover:text-gray-900 text-sm"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 mb-2">
                      <h2 className="text-xl font-semibold text-brand_primary">{template.name}</h2>
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${statusStyle.bgColor} ${statusStyle.textColor}`}>
                        {statusStyle.label}
                      </span>
                    </div>
                    {template.description && (
                      <p className="text-sm text-gray-600 mb-2">{template.description}</p>
                    )}
                    <div className="flex items-center gap-4 text-sm text-gray-500">
                      <span>Vía de Evolución: {AREA_LABELS[template.area]}</span>
                      <span>Versión: {template.version}</span>
                    </div>
                  </>
                )}
              </div>
              {!isEditingTemplate && (
                <div className="flex items-center gap-2">
                  {canEdit && (
                    <button
                      onClick={() => setIsEditingTemplate(true)}
                      aria-label="Editar información del template"
                      className="p-2 text-gray-500 hover:text-brand_primary hover:bg-gray-100 rounded-lg transition-colors"
                      title="Editar información"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={openVersionHistory}
                    aria-label="Ver historial de versiones"
                    className="p-2 text-gray-500 hover:text-brand_primary hover:bg-gray-100 rounded-lg transition-colors"
                    title="Historial de versiones"
                  >
                    <History className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Publishing Actions */}
          <div className="px-6 py-4 bg-gray-50 flex items-center justify-between">
            {isDraft ? (
              <>
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Edit2 className="w-4 h-4" />
                  <span>{isAdmin ? 'Modo edición - Puedes modificar el template' : 'Modo lectura - Solo visualización'}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isAdmin && (
                    pendingConfirm?.key === 'delete-draft-template' ? (
                      <span className="flex items-center gap-2">
                        <button
                          onClick={executeConfirm}
                          className="px-3 py-2 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700"
                        >
                          ¿Eliminar?
                        </button>
                        <button
                          onClick={cancelConfirm}
                          className="px-3 py-2 text-xs text-gray-600 hover:text-gray-900"
                        >
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={handleDelete}
                        disabled={isDeleting}
                        className="inline-flex items-center px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
                        title="Eliminar template"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        {isDeleting ? 'Eliminando...' : 'Eliminar'}
                      </button>
                    )
                  )}
                  <Link href={`/admin/assessment-builder/${template.id}/expectations`} legacyBehavior>
                    <a className="inline-flex items-center px-4 py-2 bg-amber-600 text-white rounded-lg shadow hover:bg-amber-700 transition-colors text-sm font-medium">
                      <Target className="w-4 h-4 mr-2" />
                      Calibración
                    </a>
                  </Link>
                  {isAdmin && (
                    publishStep === 'confirm' ? (
                      <span className="flex items-center gap-2">
                        <span className="flex flex-col">
                          <span className="text-xs text-gray-600">¿Publicar este template?</span>
                          <span data-testid="publish-delivery-preview" className="text-xs text-gray-500">
                            {publishDeliveryPreviewText(deliveryPreview)}
                          </span>
                        </span>
                        <button
                          data-testid="publish-confirm-btn"
                          onClick={() => executePublish()}
                          className="px-3 py-1.5 text-xs bg-brand_accent text-white rounded-lg hover:bg-amber-400"
                        >
                          Sí, publicar
                        </button>
                        <button
                          data-testid="publish-cancel-btn"
                          onClick={() => setPublishStep(null)}
                          className="px-3 py-1.5 text-xs text-gray-600 hover:text-gray-900"
                        >
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        data-testid="publish-btn"
                        onClick={handlePublish}
                        disabled={isPublishing || modules.length === 0}
                        className="inline-flex items-center px-4 py-2 bg-brand_accent text-white rounded-lg shadow hover:bg-amber-400 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                        title={modules.length === 0 ? `Agrega ${ENTITY_LABELS.modules.toLowerCase()} e indicadores antes de publicar` : 'Publicar template'}
                      >
                        <Upload className="w-4 h-4 mr-2" />
                        {isPublishing ? 'Publicando...' : 'Publicar'}
                      </button>
                    )
                  )}
                </div>
              </>
            ) : isArchived ? (
              <>
                <div className="flex items-center gap-2 text-sm text-amber-700">
                  <Archive className="w-4 h-4" />
                  <span>Template archivado v{template.version} - No disponible para nuevos registros</span>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="inline-flex items-center px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
                      title="Eliminar template"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      {isDeleting ? 'Eliminando...' : 'Eliminar'}
                    </button>
                    <button
                      onClick={handleRestore}
                      disabled={isArchiving}
                      className="inline-flex items-center px-4 py-2 bg-brand_accent text-white rounded-lg shadow hover:bg-amber-400 transition-colors text-sm font-medium disabled:opacity-50"
                    >
                      <RotateCcw className="w-4 h-4 mr-2" />
                      {isArchiving ? 'Restaurando...' : 'Restaurar'}
                    </button>
                    {pendingConfirm?.key === 'duplicate-template' ? (
                      <span className="flex items-center gap-2">
                        <button
                          onClick={executeConfirm}
                          className="px-3 py-2 text-xs bg-brand_primary text-white rounded-lg hover:bg-brand_primary/90"
                        >
                          ¿Confirmar?
                        </button>
                        <button
                          onClick={cancelConfirm}
                          className="px-3 py-2 text-xs text-gray-600 hover:text-gray-900"
                        >
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={confirmDuplicate}
                        disabled={isDuplicating}
                        className="inline-flex items-center px-4 py-2 bg-brand_primary text-white rounded-lg shadow hover:bg-brand_primary/90 transition-colors text-sm font-medium disabled:opacity-50"
                      >
                        <Edit2 className="w-4 h-4 mr-2" />
                        {isDuplicating ? 'Creando borrador...' : 'Editar (Nueva Versión)'}
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-sm text-brand_accent">
                  <Edit2 className="w-4 h-4" />
                  <span>{isAdmin ? `Template publicado v${template.version} - Puedes editar` : `Template publicado v${template.version} - Solo lectura`}</span>
                  {usageStats?.hasResponses && (
                    <span className="text-xs text-amber-600 ml-2">(con {usageStats.responseCount} respuestas)</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/demo/assessments/${template.id}`} legacyBehavior>
                    <a className="inline-flex items-center px-4 py-2 bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 transition-colors text-sm font-medium">
                      <Play className="w-4 h-4 mr-2" />
                      Probar Demo
                    </a>
                  </Link>
                  {isAdmin && (
                    pendingConfirm?.key === 'archive-template' ? (
                      <span className="flex items-center gap-2">
                        <button
                          onClick={executeConfirm}
                          className="px-3 py-2 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700"
                        >
                          ¿Archivar?
                        </button>
                        <button
                          onClick={cancelConfirm}
                          className="px-3 py-2 text-xs text-gray-600 hover:text-gray-900"
                        >
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={confirmArchive}
                        disabled={isArchiving}
                        className="inline-flex items-center px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
                        title="Archivar template"
                      >
                        <Archive className="w-4 h-4 mr-2" />
                        {isArchiving ? 'Archivando...' : 'Archivar'}
                      </button>
                    )
                  )}
                  <Link href={`/admin/assessment-builder/${template.id}/expectations`} legacyBehavior>
                    <a className="inline-flex items-center px-4 py-2 bg-amber-600 text-white rounded-lg shadow hover:bg-amber-700 transition-colors text-sm font-medium">
                      <Target className="w-4 h-4 mr-2" />
                      Calibración
                    </a>
                  </Link>
                  {isAdmin && (
                    pendingConfirm?.key === 'duplicate-template' ? (
                      <span className="flex items-center gap-2">
                        <button
                          onClick={executeConfirm}
                          className="px-3 py-2 text-xs bg-brand_primary text-white rounded-lg hover:bg-brand_primary/90"
                        >
                          ¿Confirmar?
                        </button>
                        <button
                          onClick={cancelConfirm}
                          className="px-3 py-2 text-xs text-gray-600 hover:text-gray-900"
                        >
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={confirmDuplicate}
                        disabled={isDuplicating}
                        className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg shadow hover:bg-gray-200 transition-colors text-sm font-medium disabled:opacity-50"
                        title="Crear copia borrador"
                      >
                        <Copy className="w-4 h-4 mr-2" />
                        {isDuplicating ? 'Duplicando...' : 'Duplicar'}
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Objectives Section (3-level hierarchy) */}
        <div className="bg-white shadow-md rounded-lg overflow-hidden mb-4">
          <div className="p-6 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-brand_primary">{ENTITY_LABELS.objectives}</h3>
              <p className="text-sm text-gray-500">{objectives.length} objetivo{objectives.length !== 1 ? 's' : ''}</p>
            </div>
            {canEdit && (
              <button
                data-testid="add-objective-btn"
                onClick={() => openObjectiveModal()}
                className="inline-flex items-center px-3 py-2 bg-brand_primary text-white rounded-lg shadow hover:bg-brand_primary/90 transition-colors text-sm font-medium"
              >
                <Plus className="w-4 h-4 mr-1" />
                Agregar {ENTITY_LABELS.objective}
              </button>
            )}
          </div>

          {objectives.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardList className="mx-auto h-12 w-12 text-gray-300" />
              <h4 className="mt-4 text-lg font-medium text-gray-900">Sin {ENTITY_LABELS.objectives.toLowerCase()}</h4>
              <p className="mt-2 text-sm text-gray-500">
                Agrega {ENTITY_LABELS.objectives.toLowerCase()} para organizar las {ENTITY_LABELS.modules.toLowerCase()} e indicadores que componen el registro
              </p>
              {canEdit && (
                <button
                  onClick={() => openObjectiveModal()}
                  className="mt-4 inline-flex items-center px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Agregar {ENTITY_LABELS.objective}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {objectives.map((objective, objIndex) => {
                // Get modules that belong to this objective
                const objectiveModules = modules.filter(m => m.objective_id === objective.id);

                return (
                  <div key={objective.id} data-testid="objective-card" className="p-4">
                    {/* Objective header */}
                    <div className="flex items-center gap-3">
                      <div className="flex-shrink-0 text-gray-400">
                        <GripVertical className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          onClick={() => setObjectives(prev =>
                            prev.map(o => o.id === objective.id ? { ...o, isExpanded: !o.isExpanded } : o)
                          )}
                          aria-expanded={objective.isExpanded ?? false}
                          aria-label={`${objective.isExpanded ? 'Contraer' : 'Expandir'} ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                          className="flex items-center gap-2 text-left w-full"
                        >
                          {objective.isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-gray-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-gray-400" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-gray-400">#{objIndex + 1}</span>
                              <span className="font-semibold text-brand_primary">{objective.name}</span>
                              <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">
                                {objectiveModules.length} {objectiveModules.length !== 1 ? ENTITY_LABELS.modules.toLowerCase() : ENTITY_LABELS.module.toLowerCase()}
                              </span>
                            </div>
                            {objective.description && (
                              <p className="text-sm text-gray-500 truncate">{objective.description}</p>
                            )}
                          </div>
                        </button>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openObjectiveModal(objective)}
                            aria-label={`Editar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                            className="p-2 text-gray-500 hover:text-brand_primary hover:bg-gray-100 rounded-lg transition-colors"
                            title={`Editar ${ENTITY_LABELS.objective.toLowerCase()}`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          {pendingConfirm?.key === `delete-objective-${objective.id}` ? (
                            <span className="flex items-center gap-1">
                              <button
                                onClick={executeConfirm}
                                className="px-2 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700"
                              >
                                ¿Eliminar?
                              </button>
                              <button
                                onClick={cancelConfirm}
                                className="px-2 py-1 text-xs text-gray-600 hover:text-gray-900"
                              >
                                Cancelar
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => confirmDeleteObjective(objective)}
                              aria-label={`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}
                              className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title={`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Expanded objective content - shows acciones */}
                    {objective.isExpanded && (
                      <div className="mt-4 ml-10">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-sm font-medium text-gray-700">
                            {ENTITY_LABELS.modules} ({objectiveModules.length})
                          </h4>
                          {canEdit && (
                            <button
                              onClick={() => openModuleModal(objective.id)}
                              data-testid="add-module-btn"
                              className="inline-flex items-center px-2 py-1 text-xs bg-brand_primary text-white rounded hover:bg-brand_primary/90"
                            >
                              <Plus className="w-3 h-3 mr-1" />
                              Agregar {ENTITY_LABELS.module}
                            </button>
                          )}
                        </div>

                        {objectiveModules.length === 0 ? (
                          <p className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded">
                            Sin {ENTITY_LABELS.modules.toLowerCase()}. {canEdit ? `Agrega ${ENTITY_LABELS.modules.toLowerCase()} usando el botón de arriba.` : ''}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {objectiveModules.map((module, modIndex) => (
                              <div key={module.id} data-testid="module-card" className="border border-gray-200 rounded-lg overflow-hidden">
                                <div className="flex items-center gap-3 p-3 bg-gray-50">
                                  <div className="flex-shrink-0 text-gray-400">
                                    <GripVertical className="w-4 h-4" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <button
                                      onClick={() => toggleModuleExpand(module.id)}
                                      className="flex items-center gap-2 text-left w-full"
                                    >
                                      {module.isExpanded ? (
                                        <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                                      )}
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-medium text-gray-400">#{modIndex + 1}</span>
                                          <span className="font-medium text-gray-900 text-sm">{module.name}</span>
                                        </div>
                                        {module.description && (
                                          <p className="text-xs text-gray-500 truncate">{module.description}</p>
                                        )}
                                      </div>
                                    </button>
                                  </div>
                                  <button
                                    onClick={() => openModulePreview(module)}
                                    aria-label={`Vista previa del evaluador: ${module.name}`}
                                    className="p-2.5 text-gray-500 hover:text-brand_primary hover:bg-gray-100 rounded transition-colors focus:outline-none focus:ring-2 focus:ring-brand_accent focus:ring-offset-1"
                                    title="Vista previa del evaluador"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  {canEdit && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        onClick={() => openModuleModal(objective.id, module)}
                                        aria-label={`Editar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}
                                        className="p-1.5 text-gray-500 hover:text-brand_primary hover:bg-gray-100 rounded transition-colors"
                                        title={`Editar ${ENTITY_LABELS.module.toLowerCase()}`}
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      {pendingConfirm?.key === `delete-module-${module.id}` ? (
                                        <span className="flex items-center gap-1">
                                          <button
                                            onClick={executeConfirm}
                                            className="px-2 py-0.5 text-xs bg-red-600 text-white rounded hover:bg-red-700"
                                          >
                                            ¿Eliminar?
                                          </button>
                                          <button
                                            onClick={cancelConfirm}
                                            className="px-2 py-0.5 text-xs text-gray-600 hover:text-gray-900"
                                          >
                                            Cancelar
                                          </button>
                                        </span>
                                      ) : (
                                        <button
                                          onClick={() => confirmDeleteModule(module)}
                                          aria-label={`Eliminar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}
                                          className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                          title={`Eliminar ${ENTITY_LABELS.module.toLowerCase()}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Expanded accion content - indicators */}
                                {module.isExpanded && (
                                  <div className="p-3 ml-8">
                                    {module.instructions && (
                                      <div className="mb-3">
                                        <span className="text-xs font-medium text-gray-500">Instrucciones:</span>
                                        <p className="text-sm text-gray-700">{module.instructions}</p>
                                      </div>
                                    )}

                                    <div className="mt-2">
                                      <div className="flex items-center justify-between mb-2">
                                        <h5 className="text-xs font-medium text-gray-700">
                                          {ENTITY_LABELS.indicators} ({(module.indicators || []).length})
                                        </h5>
                                        {canEdit && (
                                          <button
                                            onClick={() => openIndicatorModal(module.id)}
                                            data-testid="add-indicator-btn"
                                            className="inline-flex items-center px-2 py-1 text-xs bg-brand_primary text-white rounded hover:bg-brand_primary/90"
                                          >
                                            <Plus className="w-3 h-3 mr-1" />
                                            Agregar
                                          </button>
                                        )}
                                      </div>

                                      {!module.indicatorsLoaded ? (
                                        <p className="text-sm text-gray-500">Cargando indicadores...</p>
                                      ) : (module.indicators || []).length === 0 ? (
                                        <p className="text-xs text-gray-500 italic">
                                          Sin indicadores. {canEdit ? 'Agrega indicadores usando el botón de arriba.' : ''}
                                        </p>
                                      ) : (
                                        <div className="space-y-1">
                                          {(module.indicators || []).map((indicator, indIndex) => {
                                            const isLockedCobertura = indicator.displayOrder === 1 && indicator.category === 'cobertura';
                                            return (
                                            <div
                                              key={indicator.id}
                                              data-testid="indicator-row"
                                              className="flex items-start justify-between p-2 bg-white rounded border border-gray-100"
                                            >
                                              <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-0.5">
                                                  <span className="text-xs text-gray-400">#{indIndex + 1}</span>
                                                  {isLockedCobertura && (
                                                    <span title={`${ENTITY_LABELS.indicator} de cobertura bloqueado (primer ${ENTITY_LABELS.indicator.toLowerCase()})`}><Lock className="w-3 h-3 text-amber-500" /></span>
                                                  )}
                                                  {indicator.code && (
                                                    <span className="text-xs font-mono bg-gray-100 px-1 rounded">
                                                      {indicator.code}
                                                    </span>
                                                  )}
                                                  <span className="font-medium text-gray-900 text-xs">
                                                    {indicator.name}
                                                  </span>
                                                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                                                    indicator.category === 'cobertura'
                                                      ? 'bg-brand_accent text-brand_primary'
                                                      : indicator.category === 'frecuencia'
                                                      ? 'bg-brand_accent_light text-brand_gray_dark'
                                                      : indicator.category === 'profundidad'
                                                      ? 'bg-brand_primary text-white'
                                                      : indicator.category === 'traspaso'
                                                      ? 'bg-gray-200 text-brand_gray_dark'
                                                      : indicator.category === 'detalle'
                                                      ? 'bg-gray-100 text-brand_gray_medium border border-gray-300'
                                                      : 'bg-brand_accent text-brand_primary'
                                                  }`}>
                                                    {CATEGORY_LABELS[indicator.category]}
                                                  </span>
                                                </div>
                                              </div>
                                              {canEdit && (
                                                <div className="flex items-center gap-1 ml-2">
                                                  <button
                                                    onClick={() => openIndicatorModal(module.id, indicator)}
                                                    aria-label={`Editar indicador: ${indicator.name}`}
                                                    className="p-1 text-gray-400 hover:text-brand_primary hover:bg-gray-100 rounded"
                                                    title="Editar indicador"
                                                  >
                                                    <Edit2 className="w-3 h-3" />
                                                  </button>
                                                  {!isLockedCobertura && (
                                                    pendingConfirm?.key === `delete-indicator-${indicator.id}` ? (
                                                      <span className="flex items-center gap-1">
                                                        <button
                                                          onClick={executeConfirm}
                                                          className="px-1.5 py-0.5 text-xs bg-red-600 text-white rounded hover:bg-red-700"
                                                        >
                                                          ¿Eliminar?
                                                        </button>
                                                        <button
                                                          onClick={cancelConfirm}
                                                          className="px-1.5 py-0.5 text-xs text-gray-600 hover:text-gray-900"
                                                        >
                                                          Cancelar
                                                        </button>
                                                      </span>
                                                    ) : (
                                                      <button
                                                        onClick={() => confirmDeleteIndicator(module.id, indicator)}
                                                        aria-label={`Eliminar indicador: ${indicator.name}`}
                                                        className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                        title="Eliminar indicador"
                                                      >
                                                        <Trash2 className="w-3 h-3" />
                                                      </button>
                                                    )
                                                  )}
                                                </div>
                                              )}
                                            </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Note: All modules must belong to an objective. No "unassigned" section needed. */}

        {/* Demo Access Section — only for published templates */}
        {template.status === 'published' && !isArchived && isAdmin && (
          <div className="bg-white shadow-md rounded-lg overflow-hidden mb-4">
            <button
              onClick={handleDemoSectionToggle}
              className="w-full p-6 border-b border-gray-200 flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-3">
                <Eye className="w-5 h-5 text-brand_primary" />
                <div>
                  <h3 className="text-lg font-semibold text-brand_primary">Acceso Demo</h3>
                  <p className="text-sm text-gray-500">
                    {demoUsers.length} usuario{demoUsers.length !== 1 ? 's' : ''} con acceso
                  </p>
                </div>
              </div>
              {isDemoSectionOpen ? (
                <ChevronUp className="w-4 h-4 text-gray-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-gray-400" />
              )}
            </button>

            {isDemoSectionOpen && (
              <div className="p-6 space-y-6">
                {/* Copy demo link */}
                <div className="flex items-center gap-3">
                  <button
                    onClick={copyDemoLink}
                    className="inline-flex items-center px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm font-medium"
                  >
                    <Link2 className="w-4 h-4 mr-2" />
                    Copiar enlace demo
                  </button>
                  <span className="text-xs text-gray-400">
                    /demo/assessments/{template.id}
                  </span>
                </div>

                {/* Add users search */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Agregar usuarios
                  </label>
                  <div className="relative">
                    <div className="flex items-center border border-gray-300 rounded-md shadow-sm">
                      <Search className="w-4 h-4 text-gray-400 ml-3" />
                      <input
                        type="text"
                        value={demoSearchQuery}
                        onChange={(e) => setDemoSearchQuery(e.target.value)}
                        placeholder="Buscar por nombre o email..."
                        className="block w-full px-3 py-2 border-0 focus:outline-none focus:ring-0 text-sm"
                      />
                      {demoSearching && (
                        <span className="text-xs text-gray-400 mr-3">Buscando...</span>
                      )}
                    </div>

                    {/* Search results dropdown */}
                    {demoSearchResults.length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-48 overflow-y-auto">
                        {demoSearchResults.map((u) => (
                          <button
                            key={u.id}
                            onClick={() => {
                              if (selectedDemoUsers.includes(u.id)) {
                                setSelectedDemoUsers(prev => prev.filter(id => id !== u.id));
                              } else {
                                setSelectedDemoUsers(prev => [...prev, u.id]);
                              }
                            }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 flex items-center justify-between ${
                              selectedDemoUsers.includes(u.id) ? 'bg-blue-50' : ''
                            }`}
                          >
                            <div>
                              <span className="font-medium text-gray-900">
                                {u.full_name || u.email}
                              </span>
                              {u.full_name && (
                                <span className="text-gray-500 ml-2">{u.email}</span>
                              )}
                            </div>
                            {selectedDemoUsers.includes(u.id) && (
                              <span className="text-blue-600 text-xs font-medium">Seleccionado</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Selected users pills */}
                  {selectedDemoUsers.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 items-center">
                      {selectedDemoUsers.map((uid) => {
                        const u = demoSearchResults.find(r => r.id === uid);
                        return (
                          <span
                            key={uid}
                            className="inline-flex items-center px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full"
                          >
                            {u?.full_name || u?.email || uid}
                            <button
                              onClick={() => setSelectedDemoUsers(prev => prev.filter(id => id !== uid))}
                              className="ml-1 text-blue-600 hover:text-blue-800"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                      <button
                        onClick={handleGrantDemoAccess}
                        disabled={grantingAccess}
                        className="inline-flex items-center px-3 py-1.5 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90 disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5 mr-1" />
                        {grantingAccess ? 'Otorgando...' : 'Otorgar Acceso'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Current demo users table */}
                {loadingDemoUsers ? (
                  <p className="text-sm text-gray-500">Cargando usuarios...</p>
                ) : demoUsers.length === 0 ? (
                  <p className="text-sm text-gray-500 italic">
                    Ningún usuario tiene acceso demo a este template.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Nombre
                          </th>
                          <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Email
                          </th>
                          <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Acceso otorgado
                          </th>
                          <th scope="col" className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Acción
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {demoUsers.map((du) => (
                          <tr key={du.id}>
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                              {du.full_name || '—'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">
                              {du.email}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">
                              {new Date(du.granted_at).toLocaleDateString('es-CL')}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-right">
                              <button
                                onClick={() => handleRevokeDemoAccess(du.user_id)}
                                disabled={revokingUserId === du.user_id}
                                className="inline-flex items-center px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                {revokingUserId === du.user_id ? 'Revocando...' : 'Revocar'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Objective Modal */}
      {isObjectiveModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">
            <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={() => setIsObjectiveModalOpen(false)} />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="objective-modal-title"
              className="relative inline-block w-full max-w-lg p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-lg"
            >
              <h3 id="objective-modal-title" className="text-lg font-semibold text-brand_primary mb-4">
                {editingObjective ? `Editar ${ENTITY_LABELS.objective}` : `Nuevo ${ENTITY_LABELS.objective}`}
              </h3>

              <div className="space-y-4">
                <div>
                  <label htmlFor="objective-name" className="block text-sm font-medium text-gray-700 mb-1">
                    Nombre <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="objective-name"
                    type="text"
                    value={objectiveForm.name}
                    onChange={(e) => setObjectiveForm({ ...objectiveForm, name: e.target.value })}
                    placeholder={`Ej: ${ENTITY_LABELS.objective} 1`}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                </div>

                <div>
                  <label htmlFor="objective-description" className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea
                    id="objective-description"
                    value={objectiveForm.description}
                    onChange={(e) => setObjectiveForm({ ...objectiveForm, description: e.target.value })}
                    rows={2}
                    placeholder="Descripción del objetivo..."
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                </div>

              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={() => setIsObjectiveModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveObjective}
                  disabled={isSaving}
                  className="px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90 disabled:opacity-50"
                >
                  {isSaving ? 'Guardando...' : editingObjective ? 'Actualizar' : 'Crear'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Module Modal */}
      {isModuleModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">
            <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={() => setIsModuleModalOpen(false)} />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="module-modal-title"
              className="relative inline-block w-full max-w-lg p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-lg"
            >
              <h3 id="module-modal-title" className="text-lg font-semibold text-brand_primary mb-4">
                {editingModule ? `Editar ${ENTITY_LABELS.module}` : `Nueva ${ENTITY_LABELS.module}`}
              </h3>

              <div className="space-y-4">
                <div>
                  <label htmlFor="module-name" className="block text-sm font-medium text-gray-700 mb-1">
                    Nombre <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="module-name"
                    type="text"
                    value={moduleForm.name}
                    onChange={(e) => setModuleForm({ ...moduleForm, name: e.target.value })}
                    placeholder={`Ej: Conocimiento del Estudiante`}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                </div>

                <div>
                  <label htmlFor="module-description" className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea
                    id="module-description"
                    value={moduleForm.description}
                    onChange={(e) => setModuleForm({ ...moduleForm, description: e.target.value })}
                    rows={2}
                    placeholder="Ej: Práctica centrada en conocer el contexto de cada estudiante"
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Breve resumen de esta práctica. Aparece como subtítulo bajo el nombre — siempre visible para el evaluador. (1-2 oraciones)
                  </p>
                </div>

                <div>
                  <label htmlFor="module-instructions" className="block text-sm font-medium text-gray-700 mb-1">Instrucciones</label>
                  <textarea
                    id="module-instructions"
                    value={moduleForm.instructions}
                    onChange={(e) => setModuleForm({ ...moduleForm, instructions: e.target.value })}
                    rows={2}
                    placeholder="Ej: Para evaluar esta práctica, revise los registros de entrevistas individuales y compare con el plan de acompañamiento..."
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Guía detallada para el evaluador. Aparece en un recuadro azul al expandir la sección. Explica qué evidencia buscar y cómo evaluar los indicadores.
                  </p>
                </div>

              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={() => setIsModuleModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveModule}
                  disabled={isSaving}
                  className="px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90 disabled:opacity-50"
                >
                  {isSaving ? 'Guardando...' : editingModule ? 'Actualizar' : 'Crear'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Indicator Modal */}
      {isIndicatorModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">
            <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={() => setIsIndicatorModalOpen(false)} />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="indicator-modal-title"
              className="relative inline-block w-full max-w-2xl p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-lg max-h-[90vh] overflow-y-auto"
            >
              <h3 id="indicator-modal-title" className="text-lg font-semibold text-brand_primary mb-4">
                {editingIndicator ? `Editar ${ENTITY_LABELS.indicator}` : `Nuevo ${ENTITY_LABELS.indicator}`}
              </h3>

              <div className="space-y-4">
                {/* Basic info row */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="indicator-name" className="block text-sm font-medium text-gray-700 mb-1">
                      Nombre <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="indicator-name"
                      type="text"
                      value={indicatorForm.name}
                      onChange={(e) => setIndicatorForm({ ...indicatorForm, name: e.target.value })}
                      placeholder="Ej: Conocimiento de contextos"
                      className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="indicator-code" className="block text-sm font-medium text-gray-700 mb-1">Código</label>
                    <input
                      id="indicator-code"
                      type="text"
                      value={indicatorForm.code}
                      onChange={(e) => setIndicatorForm({ ...indicatorForm, code: e.target.value })}
                      placeholder="Ej: P1.1"
                      className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="indicator-description" className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea
                    id="indicator-description"
                    value={indicatorForm.description}
                    onChange={(e) => setIndicatorForm({ ...indicatorForm, description: e.target.value })}
                    rows={2}
                    placeholder="Descripción del indicador..."
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Aparece como texto de ayuda junto al indicador cuando el evaluador lo completa. Aclara qué se está midiendo.
                  </p>
                </div>

                <div>
                  <label htmlFor="indicator-evaluation-guidance" className="block text-sm font-medium text-gray-700 mb-1">
                    Orientaciones para interpretar el indicador
                  </label>
                  <textarea
                    id="indicator-evaluation-guidance"
                    value={indicatorForm.evaluationGuidance}
                    onChange={(e) => setIndicatorForm({ ...indicatorForm, evaluationGuidance: e.target.value })}
                    rows={3}
                    placeholder="Instrucciones para el LLM al interpretar este indicador en el informe..."
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Instrucciones para la IA al generar el informe a partir de las respuestas del registro. Ejemplo: &quot;Realizar esto más de una vez al año no es necesario — no señalar baja frecuencia como problema.&quot;
                  </p>
                </div>

                {/* Category */}
                <div>
                  <label htmlFor="indicator-category" className="block text-sm font-medium text-gray-700 mb-1">
                    Categoría <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="indicator-category"
                    value={indicatorForm.category}
                    onChange={(e) => setIndicatorForm({ ...indicatorForm, category: e.target.value as IndicatorCategory })}
                    disabled={isFirstIndicatorLocked}
                    className={`block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary ${isFirstIndicatorLocked ? 'bg-gray-100 cursor-not-allowed' : ''}`}
                  >
                    <option value="cobertura">Cobertura (Sí/No)</option>
                    <option value="frecuencia">Frecuencia (Número)</option>
                    <option value="profundidad">Profundidad (Niveles 0-4)</option>
                    <option value="traspaso">Traspaso (Evidencia + Sugerencias)</option>
                    {!isFirstIndicatorLocked && (
                      <option value="detalle">Detalle (Selección múltiple)</option>
                    )}
                  </select>
                  {isFirstIndicatorLocked && (
                    <p className="mt-1 text-xs text-amber-600">
                      El primer indicador de cada práctica siempre es de tipo Cobertura
                    </p>
                  )}
                </div>

                {/* Frequency config */}
                {indicatorForm.category === 'frecuencia' && (
                  <div className="border-t pt-4">
                    <p className="text-sm font-medium text-gray-700 mb-2">
                      Períodos permitidos <span className="text-red-500">*</span>
                      <span className="text-xs font-normal text-gray-500 ml-2">
                        (selecciona al menos uno)
                      </span>
                    </p>
                    <p className="text-xs text-gray-500 mb-3">
                      El docente podrá elegir entre estas opciones al responder
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {FREQUENCY_UNIT_OPTIONS.map((unit) => (
                        <label key={unit} className="flex items-center gap-2 p-2 border border-gray-200 rounded hover:bg-gray-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={indicatorForm.frequencyUnitOptions.includes(unit)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setIndicatorForm({
                                  ...indicatorForm,
                                  frequencyUnitOptions: [...indicatorForm.frequencyUnitOptions, unit],
                                });
                              } else {
                                const remaining = indicatorForm.frequencyUnitOptions.filter((u) => u !== unit);
                                setIndicatorForm({
                                  ...indicatorForm,
                                  frequencyUnitOptions: remaining,
                                  // The default period must stay among the allowed ones.
                                  frequencyUnit: indicatorForm.frequencyUnit === unit ? (remaining[0] ?? '') : indicatorForm.frequencyUnit,
                                });
                              }
                            }}
                            data-testid={`frequency-allowed-unit-${unit}`}
                            className="w-4 h-4 text-brand_primary border-gray-300 rounded focus:ring-brand_primary"
                          />
                          <span className="text-sm text-gray-700 capitalize">
                            Por {FREQUENCY_UNIT_LABELS[unit]}
                          </span>
                        </label>
                      ))}
                    </div>
                    {indicatorForm.frequencyUnitOptions.length === 0 && (
                      <p className="text-xs text-red-500 mt-2">
                        Debes seleccionar al menos un período
                      </p>
                    )}

                    <div className="mt-4">
                      <label htmlFor="frequency-default-unit" className="block text-sm font-medium text-gray-700 mb-1">
                        Período por defecto <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="frequency-default-unit"
                        data-testid="frequency-default-unit"
                        value={indicatorForm.frequencyUnit}
                        onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyUnit: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                      >
                        {indicatorForm.frequencyUnitOptions.map((unit) => (
                          <option key={unit} value={unit}>
                            Por {FREQUENCY_UNIT_LABELS[unit]}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-gray-500">
                        Se muestra seleccionado al docente hasta que elija otro período permitido
                      </p>
                    </div>

                    <p className="text-sm font-medium text-gray-700 mt-4 mb-1">
                      Rango de puntuación <span className="text-red-500">*</span>
                    </p>
                    <p className="text-xs text-gray-500 mb-2">
                      El puntaje del indicador se normaliza entre el mínimo y el máximo. Requerido para publicar.
                    </p>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="frequency-min" className="block text-xs font-medium text-gray-600 mb-1">Valor mínimo</label>
                        <input
                          id="frequency-min"
                          data-testid="frequency-min"
                          type="number"
                          value={indicatorForm.frequencyMin}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyMin: e.target.value })}
                          className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label htmlFor="frequency-max" className="block text-xs font-medium text-gray-600 mb-1">Valor máximo</label>
                        <input
                          id="frequency-max"
                          data-testid="frequency-max"
                          type="number"
                          value={indicatorForm.frequencyMax}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyMax: e.target.value })}
                          className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label htmlFor="frequency-step" className="block text-xs font-medium text-gray-600 mb-1">Paso</label>
                        <input
                          id="frequency-step"
                          data-testid="frequency-step"
                          type="number"
                          min={0}
                          value={indicatorForm.frequencyStep}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, frequencyStep: e.target.value })}
                          className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                    </div>
                    {(() => {
                      const check = validateFrequencyConfig(frequencyConfigFromForm());
                      return check.valid ? null : (
                        <p className="text-xs text-amber-600 mt-2" data-testid="frequency-config-hint">
                          Para publicar: {check.errors[0]}
                        </p>
                      );
                    })()}
                  </div>
                )}

                {/* Traspaso preview */}
                {indicatorForm.category === 'traspaso' && (
                  <div className="border-t pt-4">
                    <p className="text-sm font-medium text-gray-700 mb-2">Vista previa de campos Traspaso</p>
                    <p className="text-xs text-gray-500 mb-3">
                      Los docentes verán estos dos campos al responder este indicador
                    </p>
                    <div className="space-y-3 bg-gray-50 p-3 rounded-lg">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Enlace de Evidencia (URL)
                        </label>
                        <input
                          type="text"
                          disabled
                          placeholder="https://..."
                          className="block w-full px-3 py-2 text-sm border border-gray-200 rounded-md bg-white text-gray-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Sugerencias de Mejora
                        </label>
                        <textarea
                          disabled
                          rows={2}
                          placeholder="Describe las sugerencias de mejora..."
                          className="block w-full px-3 py-2 text-sm border border-gray-200 rounded-md bg-white text-gray-400"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Detalle options editor */}
                {indicatorForm.category === 'detalle' && (
                  <div className="border-t pt-4">
                    <p className="text-sm font-medium text-gray-700 mb-1">
                      Opciones de selección <span className="text-red-500">*</span>
                      <span className="text-xs font-normal text-gray-500 ml-2">
                        (mínimo 2, máximo 15)
                      </span>
                    </p>
                    <p className="text-xs text-gray-500 mb-3">
                      El evaluador podrá marcar todas las que aplican
                    </p>
                    <div className="space-y-2">
                      {indicatorForm.detalleOptions.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const newOptions = [...indicatorForm.detalleOptions];
                              newOptions[idx] = e.target.value;
                              setIndicatorForm({ ...indicatorForm, detalleOptions: newOptions });
                            }}
                            placeholder={`Opción ${idx + 1}`}
                            maxLength={200}
                            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-brand_primary"
                          />
                          {indicatorForm.detalleOptions.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newOptions = indicatorForm.detalleOptions.filter((_, i) => i !== idx);
                                setIndicatorForm({ ...indicatorForm, detalleOptions: newOptions });
                              }}
                              className="text-gray-400 hover:text-red-500 flex-shrink-0"
                              aria-label="Eliminar opción"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {indicatorForm.detalleOptions.length < 15 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIndicatorForm({
                            ...indicatorForm,
                            detalleOptions: [...indicatorForm.detalleOptions, ''],
                          });
                        }}
                        className="mt-2 text-sm text-brand_primary hover:underline flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar opción
                      </button>
                    )}
                    {indicatorForm.detalleOptions.map(o => o.trim()).filter(o => o.length > 0).length < 2 && (
                      <p className="text-xs text-red-500 mt-1">
                        Debes ingresar al menos 2 opciones
                      </p>
                    )}
                  </div>
                )}

                {/* Profundidad level descriptors */}
                {indicatorForm.category === 'profundidad' && (
                  <div className="border-t pt-4">
                    <p className="text-sm font-medium text-gray-700 mb-3">
                      Descriptores de nivel <span className="text-red-500">*</span>
                      <span className="text-xs font-normal text-gray-500 ml-2">
                        (al menos uno requerido)
                      </span>
                    </p>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Nivel 0 - No implementado
                        </label>
                        <input
                          type="text"
                          value={indicatorForm.level0Descriptor}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, level0Descriptor: e.target.value })}
                          placeholder="Descriptor para nivel 0..."
                          className="block w-full px-3 py-2 text-sm border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Nivel 1 - Inicial
                        </label>
                        <input
                          type="text"
                          value={indicatorForm.level1Descriptor}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, level1Descriptor: e.target.value })}
                          placeholder="Descriptor para nivel 1..."
                          className="block w-full px-3 py-2 text-sm border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Nivel 2 - En desarrollo
                        </label>
                        <input
                          type="text"
                          value={indicatorForm.level2Descriptor}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, level2Descriptor: e.target.value })}
                          placeholder="Descriptor para nivel 2..."
                          className="block w-full px-3 py-2 text-sm border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Nivel 3 - Consolidado
                        </label>
                        <input
                          type="text"
                          value={indicatorForm.level3Descriptor}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, level3Descriptor: e.target.value })}
                          placeholder="Descriptor para nivel 3..."
                          className="block w-full px-3 py-2 text-sm border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Nivel 4 - Ejemplar
                        </label>
                        <input
                          type="text"
                          value={indicatorForm.level4Descriptor}
                          onChange={(e) => setIndicatorForm({ ...indicatorForm, level4Descriptor: e.target.value })}
                          placeholder="Descriptor para nivel 4..."
                          className="block w-full px-3 py-2 text-sm border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-brand_primary"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={() => setIsIndicatorModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveIndicator}
                  disabled={isSaving}
                  data-testid="indicator-save-btn"
                  className="px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90 disabled:opacity-50"
                >
                  {isSaving ? 'Guardando...' : editingIndicator ? 'Actualizar' : 'Crear'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {isVersionHistoryOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">
            <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={() => setIsVersionHistoryOpen(false)} />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="version-history-modal-title"
              className="relative inline-block w-full max-w-lg p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-lg"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 id="version-history-modal-title" className="text-lg font-semibold text-brand_primary">
                  Historial de Versiones
                </h3>
                <button
                  onClick={() => setIsVersionHistoryOpen(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ×
                </button>
              </div>

              {loadingVersions ? (
                <div className="py-8 text-center text-gray-500">
                  Cargando versiones...
                </div>
              ) : versions.length === 0 ? (
                <div className="py-8 text-center">
                  <History className="mx-auto h-12 w-12 text-gray-300" />
                  <p className="mt-4 text-gray-500">
                    No hay versiones publicadas aún.
                  </p>
                  <p className="text-sm text-gray-400 mt-1">
                    Publica el template para crear la primera versión.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {versions.map((version: any) => (
                    <div
                      key={version.id}
                      className="p-4 border border-gray-200 rounded-lg hover:bg-gray-50"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium text-gray-900">
                          Versión {version.version}
                        </span>
                        <span className="text-xs text-gray-500">
                          {new Date(version.createdAt).toLocaleDateString('es-CL', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-gray-500">
                        {version.stats.objectives > 0 && <span>{version.stats.objectives} objetivos</span>}
                        <span>{version.stats.modules} {ENTITY_LABELS.modules.toLowerCase()}</span>
                        <span>{version.stats.indicators} indicadores</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-6 flex justify-end">
                <button
                  onClick={() => setIsVersionHistoryOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal — shows the module as the evaluator would see it */}
      {isPreviewOpen && previewModule && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:p-0">
            <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={() => setIsPreviewOpen(false)} />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="preview-modal-title"
              className="relative inline-block w-full max-w-2xl my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-lg max-h-[85vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gray-50 rounded-t-lg">
                <div>
                  <h3 id="preview-modal-title" className="text-lg font-semibold text-brand_primary">Vista Previa del Evaluador</h3>
                  <p className="text-xs text-gray-500">Así verá esta práctica quien complete el registro</p>
                </div>
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  aria-label="Cerrar vista previa"
                  autoFocus
                  className="text-gray-400 hover:text-gray-600 p-1 rounded focus:outline-none focus:ring-2 focus:ring-brand_accent focus:ring-offset-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Preview content */}
              <div className="p-6">
                {/* Module name + description */}
                <h4 className="text-lg font-semibold text-brand_primary">{previewModule.name}</h4>
                {previewModule.description && (
                  <p className="text-sm text-gray-500 mt-1">{previewModule.description}</p>
                )}

                {/* Instructions in blue box */}
                {previewModule.instructions && (
                  <div className="mt-3 bg-blue-50 p-3 rounded-lg text-sm text-blue-700">
                    {previewModule.instructions}
                  </div>
                )}

                {/* Indicators */}
                <div className="mt-4 space-y-4">
                  {!previewModule.indicatorsLoaded ? (
                    <p className="text-sm text-gray-500 italic">Cargando indicadores...</p>
                  ) : (previewModule.indicators || []).length === 0 ? (
                    <p className="text-sm text-gray-500 italic">Esta práctica aún no tiene indicadores.</p>
                  ) : (
                    (() => {
                      const sorted = [...(previewModule.indicators || [])].sort((a, b) => a.displayOrder - b.displayOrder);
                      return (
                        <>
                          {sorted.map((indicator, idx) => {
                            const isFirstIndicator = idx === 0;

                            // Gate logic: non-first indicators only show if cobertura = Sí
                            if (!isFirstIndicator) {
                              if (previewCoberturaAnswer === null) return null;
                              if (previewCoberturaAnswer === false) return null;
                            }

                            return (
                              <div key={indicator.id} className="border border-gray-200 rounded-lg p-4">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                                    indicator.category === 'cobertura' ? 'bg-brand_accent text-brand_primary' :
                                    indicator.category === 'frecuencia' ? 'bg-brand_accent_light text-brand_gray_dark' :
                                    indicator.category === 'traspaso' ? 'bg-gray-200 text-brand_gray_dark' :
                                    indicator.category === 'detalle' ? 'bg-gray-100 text-brand_gray_medium border border-gray-300' :
                                    'bg-brand_primary text-white'
                                  }`}>
                                    {CATEGORY_LABELS[indicator.category]}
                                  </span>
                                  {indicator.code && (
                                    <span className="text-xs font-mono bg-gray-100 px-1 rounded">{indicator.code}</span>
                                  )}
                                </div>
                                <h5 className="font-medium text-gray-900">{indicator.name}</h5>
                                {indicator.description && (
                                  <p className="text-sm text-gray-500 mt-1">{indicator.description}</p>
                                )}

                                {/* Simulated response UI per category */}
                                <div className="mt-3">
                                  {indicator.category === 'cobertura' && (
                                    <div className="flex gap-4">
                                      <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                                        <input
                                          type="radio"
                                          name={`preview-${indicator.id}`}
                                          checked={previewCoberturaAnswer === true}
                                          onChange={() => setPreviewCoberturaAnswer(true)}
                                        /> Sí
                                      </label>
                                      <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                                        <input
                                          type="radio"
                                          name={`preview-${indicator.id}`}
                                          checked={previewCoberturaAnswer === false}
                                          onChange={() => setPreviewCoberturaAnswer(false)}
                                        /> No
                                      </label>
                                    </div>
                                  )}
                                  {indicator.category === 'frecuencia' && (
                                    <input type="number" disabled placeholder="Valor" className="w-24 px-2 py-1 text-sm border border-gray-300 rounded bg-gray-50" />
                                  )}
                                  {indicator.category === 'profundidad' && (
                                    <div className="space-y-2">
                                      {([0, 1, 2, 3, 4] as const).map(level => {
                                        const descriptorKey = `level${level}Descriptor` as keyof IndicatorData;
                                        const desc = indicator[descriptorKey] as string | undefined;
                                        return desc ? (
                                          <label key={level} className="flex items-start gap-2 text-sm">
                                            <input type="radio" disabled name={`preview-prof-${indicator.id}`} className="mt-1" />
                                            <span><strong>{level}:</strong> {desc}</span>
                                          </label>
                                        ) : null;
                                      })}
                                    </div>
                                  )}
                                  {indicator.category === 'traspaso' && (
                                    <div className="space-y-3">
                                      <div>
                                        <label className="block text-sm font-medium text-gray-600 mb-1">
                                          Adjunte link a carpeta con evidencia de sus respuestas
                                        </label>
                                        <input type="url" disabled placeholder="https://..." className="w-full px-2 py-1 text-sm border border-gray-300 rounded bg-gray-50" />
                                        <p className="text-xs text-gray-400 mt-0.5">El archivo enlazado debe ser accesible para cualquier persona con el link</p>
                                      </div>
                                      <div>
                                        <label className="block text-sm font-medium text-gray-600 mb-1">
                                          Mejoras sugeridas
                                        </label>
                                        <textarea disabled placeholder="¿Con la experiencia adquirida, qué mejoras sugieres...?" className="w-full px-2 py-1 text-sm border border-gray-300 rounded bg-gray-50" rows={3} />
                                      </div>
                                    </div>
                                  )}
                                  {indicator.category === 'detalle' && (
                                    <div className="space-y-2">
                                      <p className="text-xs text-gray-500 mb-1">Selecciona todas las que aplican:</p>
                                      {(indicator.detalleOptions || []).map((opt, optIdx) => (
                                        <label key={optIdx} className="flex items-center gap-2 text-sm text-gray-600">
                                          <input type="checkbox" disabled className="w-4 h-4 border-gray-300 rounded" />
                                          {opt}
                                        </label>
                                      ))}
                                      {(!indicator.detalleOptions || indicator.detalleOptions.length === 0) && (
                                        <p className="text-xs text-gray-400 italic">Sin opciones definidas</p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {/* Gate messages after cobertura indicator */}
                          {previewCoberturaAnswer === null && sorted.length > 1 && (
                            <div className="text-sm text-gray-400 italic text-center py-3">
                              Seleccione Sí o No para ver cómo se comporta el registro
                            </div>
                          )}
                          {previewCoberturaAnswer === false && (
                            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-center">
                              <p className="text-sm text-gray-500">Esta práctica no se implementa en este establecimiento</p>
                              <p className="text-xs text-gray-400 mt-1">Los demás indicadores no se mostrarán al evaluador</p>
                            </div>
                          )}
                        </>
                      );
                    })()
                  )}
                </div>

                {/* Note about cobertura gate */}
                <div className="mt-4 bg-blue-50 p-3 rounded-lg text-xs text-blue-700">
                  <strong>Comportamiento real:</strong> El primer indicador (Cobertura) actúa como filtro.
                  Pruebe seleccionando Sí o No arriba para ver cómo cambia la vista del evaluador.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && deleteConfirmData && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              Confirmar Eliminación
            </h3>
            <p className="text-gray-600 mb-4">
              ¿Estás seguro de eliminar el template <strong>&quot;{template.name}&quot;</strong>?
            </p>
            {deleteConfirmData.counts && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
                <p className="text-sm text-red-800 font-medium mb-2">
                  ⚠️ Este template tiene datos asociados:
                </p>
                <ul className="text-sm text-red-700 space-y-1">
                  <li>• {deleteConfirmData.counts.instances} registros</li>
                  <li>• {deleteConfirmData.counts.responses} respuestas</li>
                  <li>• {deleteConfirmData.counts.snapshots} versiones guardadas</li>
                  <li>• {deleteConfirmData.counts.modules} {ENTITY_LABELS.modules.toLowerCase()}</li>
                </ul>
                <p className="text-sm text-red-800 font-medium mt-3">
                  Esta acción es permanente y no se puede deshacer.
                </p>
              </div>
            )}
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeleteConfirmData(null);
                }}
                className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => executeDelete(true)}
                disabled={isDeleting}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50"
              >
                {isDeleting ? 'Eliminando...' : 'Eliminar Permanentemente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
};

export default TemplateEditor;
