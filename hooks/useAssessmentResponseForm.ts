import { useSupabaseClient } from '@supabase/auth-helpers-react';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import { ResponseDraftSession, DraftState } from '@/lib/services/assessment-builder/responseDraft';
import {
  GENERATION_TYPE_LABELS,
  GRADE_LEVEL_LABELS,
  GenerationType,
  GradeLevel,
  InstanceStatus,
} from '@/types/assessment-builder';
import type { IndicatorData, ModuleData, ObjectiveData, ResponseData } from '@/components/assessment';
import { resolveCoberturaGate } from '@/lib/services/assessment-builder/coberturaGatePolicy';
import type { Look } from '@/lib/look';

const INSTANCE_STATUS_LABELS: Record<InstanceStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En progreso',
  completed: 'Completado',
  archived: 'Archivado',
};

const SAVE_FAILED_MESSAGE = 'No se pudieron guardar tus respuestas. Revisa tu conexión e intenta nuevamente.';
const LEAVE_WITH_UNSAVED_MESSAGE =
  'Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?';
const BACK_SAVE_FAILED_MESSAGE =
  'No se pudieron guardar tus respuestas antes de salir. Revisa tu conexión e intenta nuevamente.';
const ASSESSMENTS_LIST_PATH = '/docente/assessments';

/**
 * The server's reasons when it answered a save and refused some or all of it (validation 4xx, or a
 * partial save listing errors). Null for success, network failures and retryable statuses.
 */
function saveRefusalReasons(status: number, data: any): string[] | null {
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return data?.details?.length ? data.details : [data?.error || 'El servidor rechazó el guardado.'];
  }
  return status < 300 && data?.errors?.length ? data.errors : null;
}

/**
 * Everything the docente registro knows and decides: its state, its data calls, its draft
 * session, its leave guards and its handlers, moved word for word and in the same order from
 * `pages/docente/assessments/[instanceId]/index.tsx`. What today's page worked out only after its
 * early returns is worked out by `decide()`, which the page calls at that same place.
 */
export function useAssessmentResponseForm(look: Look = 'clasico') {
  const router = useRouter();
  const { instanceId } = router.query;
  const supabase = useSupabaseClient();

  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string>('');

  // Assessment data
  const [instance, setInstance] = useState<any>(null);
  const [template, setTemplate] = useState<any>(null);
  const [modules, setModules] = useState<ModuleData[]>([]);
  const [objectives, setObjectives] = useState<ObjectiveData[]>([]);
  const [responses, setResponses] = useState<Record<string, ResponseData>>({});
  const [progress, setProgress] = useState({ total: 0, answered: 0, percentage: 0 });
  const [assignee, setAssignee] = useState<any>(null);

  // UI state
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set());
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const navigationAllowedRef = useRef(false);
  const [draftState, setDraftState] = useState<DraftState>({ ready: false, saving: false,
    pendingCount: 0, recovery: [], storageError: false, saveError: null, lastSavedAt: null });
  const [draftOwner, setDraftOwner] = useState<{ scope: string; session: ResponseDraftSession } | null>(null);
  const [saveRefusal, setSaveRefusal] = useState<string[] | null>(null);
  const saveRefusalRef = useRef<string[] | null>(null);
  const scope = user?.id && typeof instanceId === 'string' ? `${user.id}:${instanceId}` : null;
  const draftSession = draftOwner?.scope === scope ? draftOwner.session : null;
  const saving = draftState.saving;
  const hasUnsavedChanges = draftState.pendingCount > 0;

  useEffect(() => {
    if (!scope || typeof instanceId !== 'string') return;
    // A save that finishes after this session is disposed (e.g. navigation to
    // another instance) must not write its refusal into the next session's UI.
    let disposed = false;
    const showRefusal = (reasons: string[] | null) => {
      if (disposed) return;
      saveRefusalRef.current = reasons;
      setSaveRefusal(reasons);
    };
    showRefusal(null);
    // The draft session reduces every failed save to `false`; read the server's answer on the way
    // through so a validation refusal is not reported as a connection problem.
    const request: typeof fetch = async (input, init) => {
      const response = await fetch(input, init).catch((error) => { showRefusal(null); throw error; });
      const body = response.json();
      body.then((data) => showRefusal(saveRefusalReasons(response.status, data)), () => showRefusal(null));
      return Object.assign(response, { json: () => body });
    };
    const session = new ResponseDraftSession(user.id, instanceId, () => window.localStorage, request);
    const unsubscribe = session.subscribe(setDraftState);
    setDraftOwner({ scope, session });
    return () => { disposed = true; unsubscribe(); session.dispose(); };
  }, [scope, user?.id, instanceId]);

  useEffect(() => {
    if (!draftSession) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (draftSession.state.pendingCount > 0) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const reconnect = () => { if (draftSession.state.pendingCount > 0) void draftSession.save(); };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('online', reconnect);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('online', reconnect);
    };
  }, [draftSession]);

  const loadSequence = useRef(0);
  const submittingRef = useRef(false);
  // Release GC2 (C5): the look of this render, for the leave guard below; and the address a router
  // navigation was stopped at while the new look asks its question. Today's look never sets it.
  const lookRef = useRef(look);
  lookRef.current = look;
  const [leaveUrl, setLeaveUrl] = useState<string | null>(null);

  // Preserve the reviewed internal-navigation guard, using main's durable
  // draft session as the single source of pending answers. Dispose on actual
  // unmount; cancelling navigation must leave autosave and recovery usable.
  useEffect(() => {
    const events = router.events;
    if (!events || !draftSession) return;
    const onRouteChangeStart = (url: string) => {
      if (navigationAllowedRef.current || draftSession.state.pendingCount === 0) return;
      if (lookRef.current === 'nuevo') {
        setLeaveUrl(url);
        events.emit('routeChangeError', new Error('unsaved-responses'), url, { shallow: false });
        throw new Error('Navegación cancelada: hay respuestas sin guardar');
      }
      if (window.confirm(LEAVE_WITH_UNSAVED_MESSAGE)) return;
      events.emit('routeChangeError', new Error('unsaved-responses'), url, { shallow: false });
      throw new Error('Navegación cancelada: hay respuestas sin guardar');
    };
    events.on('routeChangeStart', onRouteChangeStart);
    return () => events.off('routeChangeStart', onRouteChangeStart);
  }, [router.events, draftSession]);

  // Release GC2 (C5): a question left open is dropped when the look leaves the new one.
  useEffect(() => {
    if (look !== 'nuevo') setLeaveUrl(null);
  }, [look]);

  // Check auth
  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        router.push('/login');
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
    };

    checkAuth();
  }, [supabase, router]);

  // Fetch assessment data
  const fetchAssessment = useCallback(async () => {
    if (!user || typeof instanceId !== 'string' || !draftSession) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(`/api/docente/assessments/${instanceId}`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al cargar el registro');
      }

      const data = await response.json();
      if (sequence !== loadSequence.current) return;
      const all = data.objectives?.length
        ? data.objectives.flatMap((objective: ObjectiveData) => objective.modules) : (data.modules || []);
      draftSession.initialize(all.flatMap((module: ModuleData) => module.indicators.map(indicator => indicator.id)),
        data.assignee?.canEdit && !['completed', 'archived'].includes(data.instance.status));
      setLoadedScope(`${user.id}:${instanceId}`);
      setInstance(data.instance);
      setTemplate(data.template);
      setModules(data.modules || []);
      setObjectives(data.objectives || []);
      setResponses(data.responses || {});
      setProgress(data.progress || { total: 0, answered: 0, percentage: 0 });
      setAssignee(data.assignee);

      // Expand first module or first objective by default
      if (data.objectives?.length > 0 && data.objectives[0].modules?.length > 0) {
        setExpandedModules(new Set([data.objectives[0].modules[0].id]));
      } else if (data.modules?.length > 0) {
        setExpandedModules(new Set([data.modules[0].id]));
      }
    } catch (error: any) {
      console.error('Error fetching assessment:', error);
      if (sequence === loadSequence.current) setLoadError(error.message || 'No se pudieron recuperar las respuestas guardadas.');
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [user, instanceId, draftSession]);

  useEffect(() => {
    if (user && instanceId) {
      void fetchAssessment();
    }
    return () => { loadSequence.current++; };
  }, [user, instanceId, fetchAssessment]);

  // Check if an indicator response is "answered"
  const isIndicatorAnswered = (indicator: IndicatorData, resp: ResponseData | undefined): boolean => {
    if (!resp) return false;
    if (indicator.category === 'cobertura') return resp.coverageValue !== undefined && resp.coverageValue !== null;
    if (indicator.category === 'frecuencia') return resp.frequencyValue !== undefined && resp.frequencyValue !== null;
    if (indicator.category === 'profundidad') return resp.profundityLevel !== undefined && resp.profundityLevel !== null;
    if (indicator.category === 'traspaso') {
      const sub = resp.subResponses as Record<string, unknown> | undefined;
      return !!(sub?.evidence_link || sub?.improvement_suggestions);
    }
    if (indicator.category === 'detalle') {
      const sub = resp.subResponses as Record<string, unknown> | undefined;
      const selected = sub?.selected_options;
      return Array.isArray(selected) && selected.length > 0;
    }
    return false;
  };

  // Compute a module's applicable indicators (cobertura-gate-aware) and how many are answered.
  const computeModuleProgress = (
    module: ModuleData,
    currentResponses: Record<string, ResponseData>
  ): { total: number; answered: number } => {
    const activeIndicators = module.indicators.filter((ind) => ind.isActiveThisYear !== false);
    const gate = resolveCoberturaGate({
      indicators: activeIndicators,
      getId: (ind: IndicatorData) => ind.id,
      getCategory: (ind: IndicatorData) => ind.category,
      getDisplayOrder: (ind: IndicatorData) => ind.displayOrder,
      getCoverageValue: (id: string) => currentResponses[id]?.coverageValue,
    });

    let answered = 0;
    gate.applicable.forEach((indicator) => {
      if (isIndicatorAnswered(indicator, currentResponses[indicator.id])) answered++;
    });

    return { total: gate.applicable.length, answered };
  };

  // Update progress whenever responses change
  useEffect(() => {
    const modulesToCheck = objectives.length > 0
      ? objectives.flatMap((o) => o.modules)
      : modules;

    if (modulesToCheck.length > 0) {
      let total = 0;
      let answered = 0;

      modulesToCheck.forEach((module) => {
        const contribution = computeModuleProgress(module, responses);
        total += contribution.total;
        answered += contribution.answered;
      });

      setProgress({
        total,
        answered,
        percentage: total > 0 ? Math.round((answered / total) * 100) : 0,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [responses, modules, objectives]);

  // Toggle module expansion
  const toggleModule = (moduleId: string) => {
    setExpandedModules(prev => {
      const next = new Set(prev);
      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }
      return next;
    });
  };

  const responsesRef = useRef(responses);
  responsesRef.current = responses;

  const handleResponseChange = (indicatorId: string, field: keyof ResponseData, value: ResponseData[keyof ResponseData]) => {
    if (submittingRef.current || leaving || !assignee?.canEdit || ['completed', 'archived'].includes(instance?.status) || !draftSession?.state.ready || draftSession.state.recovery.length) return;
    const answer = { ...responsesRef.current[indicatorId], [field]: value };
    const next = { ...responsesRef.current, [indicatorId]: answer };
    // Persist synchronously in the input event, before a render or debounce can be interrupted.
    draftSession.record(indicatorId, answer);
    responsesRef.current = next;
    setResponses(next);
  };

  const saveResponses = () => draftSession?.save() ?? Promise.resolve(false);

  // Server reasons name indicators by id ("Indicador <id>: …"); show the indicator's name instead.
  const describeRefusal = (reasons: string[]) => {
    const names = new Map([...modules, ...objectives.flatMap((objective) => objective.modules)]
      .flatMap((module) => module.indicators.map((indicator) => [indicator.id, indicator.name] as const)));
    return reasons.map((reason) => reason.replace(/^Indicador ([^:]+): /, (prefix, id: string) =>
      names.has(id) ? `«${names.get(id)}»: ` : prefix));
  };
  const saveFailureMessage = (connectionMessage: string) => saveRefusalRef.current
    ? `No se guardaron tus respuestas. ${describeRefusal(saveRefusalRef.current).join('; ')}`
    : connectionMessage;

  const handleManualSave = async () => {
    if (!(await saveResponses())) toast.error(saveFailureMessage(SAVE_FAILED_MESSAGE));
  };

  const handleBack = async () => {
    if (leaving || submittingRef.current) return;
    setLeaving(true);
    try {
      if (draftSession?.state.pendingCount && !(await saveResponses())) {
        toast.error(saveFailureMessage(BACK_SAVE_FAILED_MESSAGE));
        return;
      }
      navigationAllowedRef.current = true;
      await router.push(ASSESSMENTS_LIST_PATH);
    } finally {
      navigationAllowedRef.current = false;
      setLeaving(false);
    }
  };

  // Release GC2 (C5): the new look's answers to the leave question. «Cancelar» keeps everything as it
  // is; «Aceptar» goes to the stopped address once, with the guard allowed, as handleBack does.
  const stayAfterLeaveQuestion = () => setLeaveUrl(null);
  const leaveAfterLeaveQuestion = async () => {
    const url = leaveUrl;
    setLeaveUrl(null);
    if (!url) return;
    navigationAllowedRef.current = true;
    try {
      await router.push(url);
    } finally {
      navigationAllowedRef.current = false;
    }
  };

  const recoverDraft = (key: string) => {
    const recovered = draftSession?.recover(key);
    if (recovered) {
      const next = { ...responsesRef.current, ...recovered };
      responsesRef.current = next;
      setResponses(next);
    }
  };

  // Enviar opens an explicit confirmation (submission is irreversible); the
  // real submit runs from the modal. Only an assignee with can_submit sees
  // the control at all (R11).
  const handleSubmit = () => {
    if (!instanceId || submittingRef.current || leaving || !assignee?.canSubmit || ['completed', 'archived'].includes(instance?.status) || !draftSession?.state.ready || draftSession.state.recovery.length) return;
    setConfirmSubmitOpen(true);
  };

  // Submit assessment: flush everything dirty first and abort — no POST — if
  // any of it did not persist, so the server never scores stale responses.
  const confirmSubmit = async () => {
    if (!instanceId || submittingRef.current || leaving || !assignee?.canSubmit || ['completed', 'archived'].includes(instance?.status) || !draftSession?.state.ready || draftSession.state.recovery.length) return;
    setConfirmSubmitOpen(false);

    submittingRef.current = true;
    setSubmitting(true);

    try {
      // Never finalize against older stored answers after a failed or partial save.
      const saved = await saveResponses();
      if (!saved) {
        toast.error('Hay respuestas pendientes de guardar. Intenta nuevamente antes de enviar.');
        return;
      }
      const response = await fetch(`/api/docente/assessments/${instanceId}/submit`, {
        method: 'POST',
      });

      const data = await response.json();

      if (!response.ok) {
        if (data.missingCount) {
          toast.error(`Faltan ${data.missingCount} respuestas por completar`);
        } else {
          throw new Error(data.error || 'Error al enviar');
        }
        return;
      }

      setInstance((previous: any) => ({ ...previous, status: 'completed', completed_at: data.completedAt }));
      toast.success('Registro completado');
    } catch (error: any) {
      console.error('Error submitting:', error);
      toast.error(error.message || 'Error al enviar el registro');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  // The markup's inline handlers, named, with today's bodies.
  const discardRecoveryDrafts = () => draftSession.discardRecovery();
  const cancelSubmitConfirm = () => setConfirmSubmitOpen(false);

  // Called by the page after its load-error and loading returns, where today's code computed these.
  const decide = () => {
    const isCompleted = instance?.status === 'completed';
    const canSubmit = Boolean(assignee?.canSubmit) && !isCompleted && instance?.status !== 'archived';

    const gradeLevel = instance?.courseInfo?.gradeLevel as GradeLevel | undefined;
    const gradeLabel = gradeLevel ? (GRADE_LEVEL_LABELS[gradeLevel] ?? gradeLevel) : '';
    const generationType = instance?.generationType as GenerationType | undefined;
    const generationLabel = generationType && GENERATION_TYPE_LABELS[generationType]
      ? `${GENERATION_TYPE_LABELS[generationType]} (${generationType})`
      : 'Sin generación';
    const statusLabel = INSTANCE_STATUS_LABELS[instance?.status as InstanceStatus] ?? 'Sin estado';
    const canEdit = assignee?.canEdit && !isCompleted && instance?.status !== 'archived' && !submitting && !leaving && draftState.ready && !draftState.recovery.length;
    // The markup's decisions, named, from today's expressions word for word.
    const showSaveButton = !isCompleted && canEdit;
    const saveDisabled = saving || submitting || leaving || !hasUnsavedChanges;
    const showSubmitButton = !isCompleted && canSubmit;
    const submitDisabled = submitting || leaving || !draftState.ready || draftState.recovery.length > 0 || progress.percentage < 100;
    const showSubmitUnavailable = !isCompleted && !canSubmit;
    const showRecovery = draftState.recovery.length > 0;
    const showSaveStatus = !isCompleted && draftState.ready && !draftState.recovery.length;
    return {
      isCompleted,
      canSubmit,
      gradeLabel,
      generationLabel,
      statusLabel,
      canEdit,
      showSaveButton,
      saveDisabled,
      showSubmitButton,
      submitDisabled,
      showSubmitUnavailable,
      showRecovery,
      showSaveStatus,
    };
  };

  return {
    user,
    loading,
    loadError,
    loadedScope,
    submitting,
    avatarUrl,
    instance,
    template,
    modules,
    objectives,
    responses,
    progress,
    expandedModules,
    confirmSubmitOpen,
    leaving,
    draftState,
    saveRefusal,
    scope,
    draftSession,
    saving,
    hasUnsavedChanges,
    fetchAssessment,
    toggleModule,
    handleResponseChange,
    describeRefusal,
    handleManualSave,
    handleBack,
    recoverDraft,
    handleSubmit,
    confirmSubmit,
    handleLogout,
    discardRecoveryDrafts,
    cancelSubmitConfirm,
    decide,
    // Release GC2: the new view's read-only line (C3) reads the assignee; the leave question (C5).
    assignee,
    leaveUrl,
    stayAfterLeaveQuestion,
    leaveAfterLeaveQuestion,
  };
}

export type AssessmentResponseFormState = ReturnType<typeof useAssessmentResponseForm>;
export type AssessmentResponseFormDecisions = ReturnType<AssessmentResponseFormState['decide']>;
