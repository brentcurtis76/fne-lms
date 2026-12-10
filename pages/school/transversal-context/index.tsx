import { useSupabaseClient } from '@supabase/auth-helpers-react';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import MainLayout from '@/components/layout/MainLayout';
import { ResponsiveFunctionalPageHeader } from '@/components/layout/FunctionalPageHeader';
import {
  Building2,
  Edit2,
  CheckCircle,
  AlertCircle,
  Users,
  GraduationCap,
  Calendar,
  UserPlus,
  UserCog,
  RefreshCw,
  X,
  Loader2,
  ArrowLeft,
  MapIcon,
  BookOpen,
  Clock,
  HelpCircle,
} from 'lucide-react';
import ChangeHistorySection from '@/components/school/ChangeHistorySection';
import CompletionStatusBadge from '@/components/school/CompletionStatusBadge';
import { TRANSVERSAL_CONTEXT_FIELD_LABELS } from '@/lib/constants/transversal-context';
import type { SchoolTransversalContext, GradeLevel, ContextGeneralQuestion, ContextGeneralResponse } from '@/types/assessment-builder';
import { GRADE_LEVEL_LABELS } from '@/types/assessment-builder';
import type { UserRoleType } from '@/types/roles';
import { getTransversalContextDashboardCapabilities } from '@/lib/permissions/transversal-context-dashboard';
import ViaResponsiblesSection from '@/components/school/ViaResponsiblesSection';
import { createPortal } from 'react-dom';
import { useLook } from '@/contexts/LookContext';
import { useKeptNode, useSlotRef } from '@/components/sessions/admin-nuevo/keptNode';
import ContextoTransversalNuevo from '@/components/gestor-nuevo/contexto/ContextoTransversalNuevo';
import { CRUMBS_CONTEXTO, type DerivadosContexto, type EstadoContexto } from '@/components/gestor-nuevo/contexto/contextoNuevo';
import { fetchDisenoStatus } from '@/lib/diseno/statusClient';
import Contexto2027 from '@/components/gestor-nuevo/contexto/Contexto2027';
import Contexto2027Pestanas, { type AnoContexto, type IdsAnos } from '@/components/gestor-nuevo/contexto/Contexto2027Pestanas';

type DocenteOption = {
  id: string;
  name: string | null;
  email: string | null;
  roles?: UserRoleType[];
};

const DOCENTE_ROLE_BADGE_LABELS: Partial<Record<UserRoleType, string>> = {
  docente: 'Docente',
  admin: 'Admin',
  consultor: 'Consultor',
  equipo_directivo: 'Directivo',
  lider_generacion: 'Líder generación',
  lider_comunidad: 'Líder comunidad',
};

const docenteRoleLabel = (role: UserRoleType): string =>
  DOCENTE_ROLE_BADGE_LABELS[role] ?? role;

const WIDGET_ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  total_students: Users,
  grade_levels: GraduationCap,
  courses_per_level: BookOpen,
  implementation_year: Calendar,
  period_system: Clock,
  programa_inicia: CheckCircle,
  generic: HelpCircle,
};

/**
 * GC-8: whether a context answer may still be shown. The sign-in effect also
 * re-runs (and raises the selection counter) when Next hands out a new router
 * object for the SAME school; its answer is then still the selected school's
 * and is kept. An answer for a school the user has left is dropped (D5).
 */
export function isCurrentContextAnswer(answer: {
  answerGeneration: number;
  currentGeneration: number;
  requestedSchoolId: number;
  currentSchoolId: number | null;
}): boolean {
  return answer.answerGeneration === answer.currentGeneration || answer.requestedSchoolId === answer.currentSchoolId;
}

const TransversalContextDashboard: React.FC = () => {
  const router = useRouter();
  const supabase = useSupabaseClient();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [schoolName, setSchoolName] = useState<string>('');

  const [context, setContext] = useState<SchoolTransversalContext | null>(null);
  const [courseStructure, setCourseStructure] = useState<any[]>([]);

  // Track if user is admin/consultor (read-only mode)
  // R11 — admin and consultor are separated: an admin (without a directivo
  // role at the school) picks a school and then holds the full initial-assign /
  // edit / assign / replace capability.
  // PROC-CONSULTOR-C1 — a consultor now reads this surface instead of being
  // denied: the same all-school picker as an admin, and a read-only view of
  // any school. Every write control, and every request for a restricted
  // surface (custom responses, completion metadata, change history), is
  // withheld from that viewer.
  // R0-F1 — read-only is a property of the SELECTED SCHOOL, not of the user:
  // a consultor who is also the directivo of one school still writes THAT
  // school and reads the others. The decision is `lib/permissions/
  // transversal-context-dashboard`, the single capability policy for it.
  const [isAdminViewer, setIsAdminViewer] = useState(false);
  const [isReadOnlyViewer, setIsReadOnlyViewer] = useState(false);
  const [canSelectSchool, setCanSelectSchool] = useState(false);

  // School selector for admins and consultores
  const [schools, setSchools] = useState<any[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(false);

  // Docente assignment modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [availableDocentes, setAvailableDocentes] = useState<DocenteOption[]>([]);
  const [selectedDocente, setSelectedDocente] = useState<string>('');
  const [loadingDocentes, setLoadingDocentes] = useState(false);
  const [assigning, setAssigning] = useState(false);
  // Blocking failure of the last attempt, shown inside the modal (which stays open)
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignErrorWarnings, setAssignErrorWarnings] = useState<string[]>([]);
  // Non-blocking warnings from the last successful assignment, visible until dismissed
  const [assignmentNotice, setAssignmentNotice] = useState<{
    courseName: string;
    message: string;
    warnings: string[];
  } | null>(null);

  // PR 2 item 2 — safe docente replacement (admin / equipo_directivo only).
  // The modal posts to /replace-docente; the RPC behind it keeps sent
  // registros, closes started ones as history (only with a reason, which the
  // modal asks for on reason_required) and hands pending ones over.
  const [canReplaceDocente, setCanReplaceDocente] = useState(false);
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceCourse, setReplaceCourse] = useState<any>(null);
  const [replaceCandidates, setReplaceCandidates] = useState<DocenteOption[]>([]);
  const [selectedReplacement, setSelectedReplacement] = useState<string>('');
  const [loadingReplaceCandidates, setLoadingReplaceCandidates] = useState(false);
  const [replacing, setReplacing] = useState(false);
  // Refusal of the last attempt, shown inside the modal (which stays open)
  const [replaceError, setReplaceError] = useState<{ code: string | null; message: string } | null>(null);
  // GC-20: the reason asked when a started registro will be closed.
  const [replaceReason, setReplaceReason] = useState('');
  const [replaceReasonAsked, setReplaceReasonAsked] = useState(false);
  // Last successful replacement, visible until dismissed
  const [replacementNotice, setReplacementNotice] = useState<{ courseName: string; message: string } | null>(null);
  // GC-3d: «Reenviar registros» requests in flight, per course id.
  const [resendingCourses, setResendingCourses] = useState<Record<string, boolean>>({});

  // All context questions (structural + generic, driven from DB)
  const [allQuestions, setAllQuestions] = useState<ContextGeneralQuestion[]>([]);
  const [customResponses, setCustomResponses] = useState<ContextGeneralResponse[]>([]);

  // Completion status
  const [completionStatus, setCompletionStatus] = useState<Record<string, {
    is_completed: boolean;
    completed_at: string | null;
    completed_by_name: string | null;
    last_updated_at: string | null;
    last_updated_by_name: string | null;
  }>>({});

  // D5 — school selection generation.
  //
  // Next re-creates the public router instance on every navigation, so the auth
  // effect below re-runs whenever the school in the query changes, while the
  // requests of the PREVIOUS school are still in flight. Every async read that
  // ends in a setState captures the generation it started in and drops its
  // result once the selection has moved on, so a delayed prior-school response
  // can never overwrite the current selection's data, capability or school name.
  const selectionGenerationRef = useRef(0);
  /** The school the last committed render is scoped to; null while on the picker. */
  const previousSchoolIdRef = useRef<number | null>(null);

  // Check auth and permissions
  useEffect(() => {
    const generation = (selectionGenerationRef.current += 1);
    const isStale = () => selectionGenerationRef.current !== generation;

    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (isStale()) return;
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

      if (isStale()) return;
      if (profileData?.avatar_url) {
        setAvatarUrl(profileData.avatar_url);
      }

      // Check permissions and get school_id
      const { data: roles } = await supabase
        .from('user_roles')
        .select('role_type, school_id')
        .eq('user_id', session.user.id)
        .eq('is_active', true);

      if (isStale()) return;
      if (!roles || roles.length === 0) {
        setHasPermission(false);
        setLoading(false);
        return;
      }

      const isAdmin = roles.some(r => r.role_type === 'admin');
      const isConsultor = roles.some(r => r.role_type === 'consultor');
      const directivoRole = roles.find(r => r.role_type === 'equipo_directivo');

      if (!isAdmin && !directivoRole && !isConsultor) {
        setHasPermission(false);
        setLoading(false);
        return;
      }

      // Get school_id — an admin or a consultor names the school, a plain
      // directivo is pinned to their own.
      let effectiveSchoolId: number | null = null;
      const querySchoolId = router.query.school_id;
      const parsedQuerySchoolId =
        typeof querySchoolId === 'string' && /^\d+$/.test(querySchoolId) ? parseInt(querySchoolId, 10) : null;

      if (isAdmin || isConsultor) {
        // An explicit school_id is honoured on any school (admin authority, and
        // the consultor's all-school read); without one, both land on the
        // global selector — including a consultor who also directs a school.
        effectiveSchoolId = parsedQuerySchoolId;
      } else if (directivoRole?.school_id) {
        effectiveSchoolId = directivoRole.school_id;

        // Block cross-school access: if query has a different school_id, ignore it
        if (parsedQuerySchoolId !== null && parsedQuerySchoolId !== effectiveSchoolId) {
          router.push('/dashboard');
          return;
        }
      }

      // The rows are already filtered by user and is_active in the query above;
      // the policy is told so explicitly because it re-checks both.
      const capabilities = getTransversalContextDashboardCapabilities({
        callerId: session.user.id,
        roles: roles.map(r => ({
          user_id: session.user.id,
          role_type: r.role_type,
          school_id: r.school_id,
          is_active: true,
        })),
        selectedSchoolId: effectiveSchoolId,
      });

      setHasPermission(true);
      // Read-only is decided for the selected school: an admin, and the
      // directivo of THAT school, write; anyone else who may read does not.
      setIsReadOnlyViewer(!capabilities.canWriteSchool);
      // Codex round 1 (finding 6): ADMIN takes precedence over equipo_directivo.
      // A mixed-role admin keeps the global selector, the "back to schools"
      // control and the edit / assign / replace capability on ANY school.
      setIsAdminViewer(capabilities.isAdmin);
      setCanSelectSchool(capabilities.canSelectSchool);
      // Replacement is a write on the selected school.
      setCanReplaceDocente(capabilities.canWriteSchool);

      if (effectiveSchoolId) {
        setSchoolId(effectiveSchoolId);

        // Get school name
        const { data: school } = await supabase
          .from('schools')
          .select('name')
          .eq('id', effectiveSchoolId)
          .single();

        if (isStale()) return;
        if (school) {
          setSchoolName(school.name);
        }
      } else if (isAdmin || isConsultor) {
        // D5: this selection names no school, so the previous one must leave the
        // screen with its write controls. Only the "Volver a Selección de
        // Escuelas" button used to do this, which left the browser Back button
        // rendering the previous school under the picker's URL.
        setSchoolId(null);
        setSchoolName('');

        // No school selected (admin / consultor case without query parameter)
        // Fetch schools via API (bypasses RLS)
        setLoadingSchools(true);
        try {
          const response = await fetch('/api/school/transversal-context/schools');
          const data = await response.json();
          if (isStale()) return;
          if (response.ok && data.schools) {
            setSchools(data.schools);
          } else {
            console.error('Error fetching schools:', data.error);
          }
        } catch (err) {
          console.error('Error fetching schools:', err);
        } finally {
          // Loading flags are not school-scoped data: a superseded run may clear
          // them. Gating them on staleness can strand the page on the spinner
          // when the auth effect re-runs before the previous one finished.
          setLoadingSchools(false);
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };

    checkAuth();
  }, [supabase, router]);

  // Fetch context data
  const fetchContext = useCallback(async () => {
    if (!schoolId) {
      setLoading(false);
      return;
    }

    const generation = selectionGenerationRef.current;
    const requestedSchoolId = schoolId;
    const isCurrent = () =>
      isCurrentContextAnswer({
        answerGeneration: generation,
        currentGeneration: selectionGenerationRef.current,
        requestedSchoolId,
        currentSchoolId: previousSchoolIdRef.current,
      });

    try {
      const response = await fetch(`/api/school/transversal-context?school_id=${requestedSchoolId}`);
      if (!response.ok) {
        throw new Error('Error al cargar el contexto');
      }

      const data = await response.json();
      // D5: a response for a school the user has already navigated away from is
      // dropped rather than rendered under the current school's name.
      if (!isCurrent()) return;
      setContext(data.context);
      setCourseStructure(data.courseStructure || []);
    } catch (error: any) {
      if (!isCurrent()) return;
      console.error('[TransversalContext] Error fetching context:', error);
      toast.error(error.message || 'Error al cargar el contexto');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (schoolId && hasPermission) {
      fetchContext();
    }
  }, [schoolId, hasPermission, fetchContext]);

  // Fetch custom context questions, responses, and completion status
  // A read-only viewer requests the question catalogue only: the custom
  // responses and the completion metadata are restricted surfaces and are
  // never asked for on their behalf.
  useEffect(() => {
    if (!schoolId || !hasPermission) return;
    const generation = selectionGenerationRef.current;
    const isStale = () => selectionGenerationRef.current !== generation;
    const fetchCustom = async () => {
      try {
        const qRes = await fetch('/api/school/transversal-context/questions');
        if (isStale()) return;
        if (qRes.ok) {
          const qData = await qRes.json();
          if (isStale()) return;
          setAllQuestions((qData.questions || []).filter((q: ContextGeneralQuestion) => q.is_active));
        }
        if (isReadOnlyViewer) return;

        const [rRes, csRes] = await Promise.all([
          fetch(`/api/school/transversal-context/custom-responses?school_id=${schoolId}`),
          fetch(`/api/school/completion-status?school_id=${schoolId}`),
        ]);
        // D5: the restricted surfaces of a school that is no longer selected are
        // never rendered next to another school's context.
        if (isStale()) return;
        if (rRes.ok) {
          const rData = await rRes.json();
          if (isStale()) return;
          setCustomResponses(rData.responses || []);
        }
        if (csRes.ok) {
          const csData = await csRes.json();
          if (isStale()) return;
          setCompletionStatus(csData.status || {});
        }
      } catch (err) {
        console.error('Error fetching custom context:', err);
      }
    };
    fetchCustom();
  }, [schoolId, hasPermission, isReadOnlyViewer]);

  // «Diseño 2027» (release 1): one quiet question per chosen school, apart from fetchContext. Off (or not the
  // caller's) leaves the page exactly as it is; on adds the year row «2026» | «2027» to the main view. A late
  // answer for a school the user has left is dropped, as isCurrentContextAnswer drops a late context.
  const [disenoOn, setDisenoOn] = useState(false);
  const [anoContexto, setAnoContexto] = useState<AnoContexto>('2026');
  const [confirmado2027, setConfirmado2027] = useState(false);
  // The kit's ids of the two tabs and of the panels they control, read from the year row once it is drawn.
  const [idsAnos, setIdsAnos] = useState<IdsAnos | null>(null);
  useEffect(() => {
    setDisenoOn(false);
    setAnoContexto('2026');
    setConfirmado2027(false);
    if (!schoolId || !hasPermission) return;
    const generation = selectionGenerationRef.current;
    const requestedSchoolId = schoolId;
    let dropped = false;
    fetchDisenoStatus(requestedSchoolId).then(
      (on) => {
        if (dropped) return;
        if (
          !isCurrentContextAnswer({
            answerGeneration: generation,
            currentGeneration: selectionGenerationRef.current,
            requestedSchoolId,
            currentSchoolId: previousSchoolIdRef.current,
          })
        ) {
          return;
        }
        setDisenoOn(on === true);
      },
      () => {}
    );
    return () => {
      dropped = true;
    };
  }, [schoolId, hasPermission]);

  // D5: when the selection moves to another school, nothing scoped to the
  // previous one survives the switch — not the context it rendered, not its
  // restricted surfaces, and not a modal opened on one of its courses.
  useEffect(() => {
    const previousSchoolId = previousSchoolIdRef.current;
    previousSchoolIdRef.current = schoolId;
    if (previousSchoolId === null || previousSchoolId === schoolId) return;

    setContext(null);
    setCourseStructure([]);
    setCustomResponses([]);
    setCompletionStatus({});
    setAssignModalOpen(false);
    setAssignError(null);
    setAssignErrorWarnings([]);
    setAssignmentNotice(null);
    setReplaceModalOpen(false);
    setReplaceError(null);
    setReplacementNotice(null);
    if (schoolId !== null) setLoading(true);
  }, [schoolId]);

  // Redesign, Gestor de Cambio, release GC3: the new look (an account that chose it) draws its own view of
  // this page's state; while the look is unknown it counts as today's, and a late look swaps the view once.
  // The vías and the two histories read their own data, so a change of view must not mount them again:
  // each is rendered once, at the same first places of both views' frame, into one element this page keeps,
  // and each view only lends the place where that element sits (components/sessions/admin-nuevo/keptNode).
  const isNuevo = useLook().look === 'nuevo';
  const viaHost = useKeptNode();
  const contextHistoryHost = useKeptNode();
  const responsesHistoryHost = useKeptNode();
  const clasicoViaPlace = useSlotRef(viaHost);
  const nuevoViaPlace = useSlotRef(viaHost);
  const clasicoContextHistoryPlace = useSlotRef(contextHistoryHost);
  const nuevoContextHistoryPlace = useSlotRef(contextHistoryHost);
  const clasicoResponsesHistoryPlace = useSlotRef(responsesHistoryHost);
  const nuevoResponsesHistoryPlace = useSlotRef(responsesHistoryHost);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  // Open assignment modal and fetch available docentes
  const openAssignModal = async (course: any) => {
    setSelectedCourse(course);
    setSelectedDocente('');
    setAssignError(null);
    setAssignErrorWarnings([]);
    setAssignModalOpen(true);
    setLoadingDocentes(true);

    const generation = selectionGenerationRef.current;
    const isStale = () => selectionGenerationRef.current !== generation;

    try {
      const response = await fetch(`/api/school/transversal-context/docentes?school_id=${schoolId}`);
      const data = await response.json();
      // D5: the modal was closed by the school switch; its roster is not loaded
      // into the modal the new school may since have opened.
      if (isStale()) return;

      if (!response.ok) {
        throw new Error(data.error || 'Error al cargar docentes');
      }

      // Get already assigned docentes to this course
      const assignedIds = new Set(
        course.school_course_docente_assignments
          ?.filter((a: any) => a.is_active)
          .map((a: any) => a.docente_id) || []
      );

      // Filter out already assigned docentes
      const available: DocenteOption[] = (data.docentes || [])
        .filter((d: DocenteOption) => !assignedIds.has(d.id));

      setAvailableDocentes(available);
    } catch (error: any) {
      if (isStale()) return;
      console.error('Error fetching docentes:', error);
      toast.error('Error al cargar docentes');
      setAvailableDocentes([]);
    } finally {
      setLoadingDocentes(false);
    }
  };

  const closeAssignModal = () => {
    setAssignModalOpen(false);
    setAssignError(null);
    setAssignErrorWarnings([]);
  };

  // Handle docente assignment.
  // PROC-CONTAIN-01 (A-02): the API preflights the eligible templates and answers
  // 422 (nothing written) or 207 (assignment written, no evaluation confirmed)
  // with a structured, actionable message. A blocking failure keeps the modal
  // open and shows that message so the directivo can act or retry (a retry
  // reconciles missing evaluations). Warnings on success stay visible in a
  // banner and are never relabeled as complete success.
  // C-01: a 409 (course already has an active docente, or has more than one)
  // also keeps the modal open with the message, and ALWAYS refreshes the course
  // list even though nothing was written — the list this page rendered was
  // stale, and the refreshed state removes the "Asignar" control it offered.
  // No replacement flow is opened or suggested.
  const handleAssignDocente = async () => {
    if (!selectedCourse || !selectedDocente) return;

    setAssigning(true);
    setAssignError(null);
    setAssignErrorWarnings([]);
    try {
      const response = await fetch('/api/school/transversal-context/assign-docente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_structure_id: selectedCourse.id,
          docente_id: selectedDocente,
        }),
      });

      let data: any = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      const warnings: string[] = Array.isArray(data.warnings)
        ? data.warnings
        : Array.isArray(data.assessments?.warnings)
          ? data.assessments.warnings
          : [];

      if (!response.ok || data.success !== true) {
        const message = data.error || data.message || 'No se pudo completar la asignación del docente';
        setAssignError(message);
        setAssignErrorWarnings(warnings);
        toast.error(message, { duration: 8000 });
        if (data.assignment?.mutated || response.status === 409) {
          // Either the course assignment was written even though no evaluation
          // was confirmed, or the course state this page offered was stale
          // (409): refresh so the course list stays truthful.
          fetchContext();
        }
        return; // modal stays open
      }

      const message = data.message || 'Docente asignado correctamente';
      if (warnings.length > 0) {
        setAssignmentNotice({ courseName: selectedCourse.course_name, message, warnings });
        toast(`${message} Hay advertencias que revisar.`, { icon: '⚠️', duration: 10000 });
      } else {
        setAssignmentNotice(null);
        toast.success(message);
      }

      closeAssignModal();
      fetchContext(); // Refresh data
    } catch (error: any) {
      console.error('Error assigning docente:', error);
      const message = error.message || 'Error al asignar docente';
      setAssignError(message);
      toast.error(message);
    } finally {
      setAssigning(false);
    }
  };

  // C-01: the page-level "Desasignar" control is deliberately gone. Exposing it
  // next to "Asignar" created an unassign-then-reassign replacement path that
  // could attach a new docente to a preserved assessment instance. Replacement
  // is the controlled process below (PR 2 item 2): one atomic RPC that only
  // proceeds while the evaluation has not started and never transfers answers.
  // The DELETE endpoint itself is unchanged.

  const currentDocenteOf = (course: any) =>
    course?.school_course_docente_assignments?.find((a: any) => a.is_active) ?? null;

  // GC-3d: «Reenviar registros» re-posts the course's CURRENT teacher to
  // /assign-docente, which then writes no assignment and only brings the
  // course's registros up to date (and refuses whoever may not assign).
  const resendRegistros = async (courseId: string, docenteId: string) => {
    setResendingCourses(prev => ({ ...prev, [courseId]: true }));
    try {
      const response = await fetch('/api/school/transversal-context/assign-docente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_structure_id: courseId, docente_id: docenteId }),
      });
      let data: any = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (response.ok && data.success === true) {
        toast.success(data.message);
      } else {
        toast.error(data.error || data.message || 'No se pudieron reenviar los registros', { duration: 8000 });
      }
    } catch (error) {
      console.error('Error resending registros:', error);
      toast.error('No se pudieron reenviar los registros');
    } finally {
      setResendingCourses(prev => ({ ...prev, [courseId]: false }));
      fetchContext();
    }
  };

  const openReplaceModal = async (course: any) => {
    setReplaceCourse(course);
    setSelectedReplacement('');
    setReplaceError(null);
    setReplaceReason('');
    setReplaceReasonAsked(false);
    setReplaceModalOpen(true);
    setLoadingReplaceCandidates(true);

    const generation = selectionGenerationRef.current;
    const isStale = () => selectionGenerationRef.current !== generation;

    try {
      const response = await fetch(`/api/school/transversal-context/docentes?school_id=${schoolId}`);
      const data = await response.json();
      // D5: same guard as the assignment modal — a roster fetched for the
      // previous school never reaches the current one's modal.
      if (isStale()) return;
      if (!response.ok) {
        throw new Error(data.error || 'Error al cargar docentes');
      }
      const currentId = currentDocenteOf(course)?.docente_id;
      setReplaceCandidates(
        (data.docentes || []).filter((d: DocenteOption) => d.id !== currentId)
      );
    } catch (error: any) {
      if (isStale()) return;
      console.error('Error fetching docentes:', error);
      toast.error('Error al cargar docentes');
      setReplaceCandidates([]);
    } finally {
      setLoadingReplaceCandidates(false);
    }
  };

  const closeReplaceModal = () => {
    setReplaceModalOpen(false);
    setReplaceError(null);
    setReplaceReason('');
    setReplaceReasonAsked(false);
  };

  // A refusal keeps the modal open with the API's explanation. A 409
  // reason_required means a started registro will be closed: the modal asks
  // for the reason and the next submit posts it. The other 409s (no active
  // docente, invariant violation) mean the list this page rendered was stale,
  // so the course list is refreshed. Success closes the modal, refreshes the
  // list and leaves a notice.
  const handleReplaceDocente = async () => {
    if (!replaceCourse || !selectedReplacement) return;
    if (replaceReasonAsked && replaceReason.trim() === '') return;

    setReplacing(true);
    setReplaceError(null);
    try {
      const response = await fetch('/api/school/transversal-context/replace-docente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_structure_id: replaceCourse.id,
          docente_id: selectedReplacement,
          ...(replaceReasonAsked ? { reason: replaceReason } : {}),
        }),
      });

      let data: any = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok || data.success !== true) {
        const message = data.error || data.message || 'No se pudo completar el cambio de docente';
        setReplaceError({ code: data.code ?? null, message });
        toast.error(message, { duration: 8000 });
        if (data.code === 'reason_required') {
          setReplaceReasonAsked(true);
        }
        if (response.status === 409 && data.code !== 'reason_required') {
          fetchContext();
        }
        return; // modal stays open
      }

      const message = data.message || 'Docente cambiado correctamente';
      setReplacementNotice({ courseName: replaceCourse.course_name, message });
      toast.success(message);
      closeReplaceModal();
      fetchContext();
    } catch (error: any) {
      console.error('Error replacing docente:', error);
      const message = error.message || 'Error al cambiar docente';
      setReplaceError({ code: null, message });
      toast.error(message);
    } finally {
      setReplacing(false);
    }
  };

  // «Volver a Selección de Escuelas» (moved unchanged out of today's button, so both views call it).
  const handleBackToSchoolSelection = async () => {
    setSchoolId(null);
    setSchoolName('');
    setContext(null);
    setCourseStructure([]);
    setLoadingSchools(true);
    try {
      const response = await fetch('/api/school/transversal-context/schools');
      const data = await response.json();
      if (response.ok && data.schools) {
        setSchools(data.schools);
      }
    } catch (err) {
      console.error('Error fetching schools:', err);
    } finally {
      setLoadingSchools(false);
    }
    router.push('/school/transversal-context', undefined, { shallow: true });
  };

  // D5: a client-side school switch changes the URL one paint before the auth
  // effect has resolved the new selection, so without this the previous
  // school's view — and its write controls — are painted under the new
  // school's URL. While the two disagree the page is still resolving.
  const querySchoolIdParam = router.query.school_id;
  // A denied caller never resolves a school, so the denial must not be held
  // behind this gate.
  const pendingSchoolSwitch =
    hasPermission !== false &&
    typeof querySchoolIdParam === 'string' &&
    /^\d+$/.test(querySchoolIdParam) &&
    parseInt(querySchoolIdParam, 10) !== schoolId;

  // The three kept pieces, each rendered once (today's keys and conditions), first in both views' frame.
  const keptVia =
    viaHost && context && schoolId
      ? createPortal(<ViaResponsiblesSection key={`via-${schoolId}`} schoolId={schoolId} />, viaHost)
      : null;
  const keptContextHistory =
    contextHistoryHost && context && schoolId && !isReadOnlyViewer
      ? createPortal(
          <ChangeHistorySection
            key={`transversal_context-${schoolId}`}
            schoolId={schoolId}
            feature="transversal_context"
            fieldLabels={TRANSVERSAL_CONTEXT_FIELD_LABELS}
          />,
          contextHistoryHost
        )
      : null;
  const keptResponsesHistory =
    responsesHistoryHost && context && schoolId && !isReadOnlyViewer
      ? createPortal(
          <ChangeHistorySection
            key={`context_responses-${schoolId}`}
            schoolId={schoolId}
            feature="context_responses"
            fieldLabels={Object.fromEntries(
              allQuestions
                .filter(q => q.widget_type === 'generic')
                .map(q => [q.id, q.question_text])
            )}
          />,
          responsesHistoryHost
        )
      : null;

  if (isNuevo) {
    // Which of today's returns below the page is at: the same conditions, in the same order.
    const estado: EstadoContexto =
      loading || hasPermission === null || pendingSchoolSwitch
        ? 'cargando'
        : hasPermission === false
          ? 'denegado'
          : !schoolId
            ? 'selector'
            : 'principal';
    // Today's picker handler (below, inside the picker's return), copied unchanged.
    const handleSchoolSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
      const selectedId = e.target.value;
      if (selectedId) {
        router.push(`/school/transversal-context?school_id=${selectedId}`);
      }
    };
    let derivados: DerivadosContexto | null = null;
    if (estado === 'principal') {
      // Today's derived values (below, before the main return), copied unchanged and worked out only where
      // today's page works them out.
      // Group courses by grade level
      const coursesByGrade: Record<string, any[]> = {};
      courseStructure.forEach(course => {
        if (!coursesByGrade[course.grade_level]) {
          coursesByGrade[course.grade_level] = [];
        }
        coursesByGrade[course.grade_level].push(course);
      });

      const hasCompleteContext = context &&
        context.total_students &&
        context.grade_levels?.length > 0 &&
        context.implementation_year_2026 &&
        context.period_system;

      // Sort grade levels in order
      const sortedGradeLevels = context?.grade_levels?.sort((a, b) => {
        const order = [
          'medio_menor', 'medio_mayor', 'pre_kinder', 'kinder',
          '1_basico', '2_basico', '3_basico', '4_basico', '5_basico', '6_basico', '7_basico', '8_basico',
          '1_medio', '2_medio', '3_medio', '4_medio'
        ];
        return order.indexOf(a) - order.indexOf(b);
      }) || [];
      derivados = { coursesByGrade, hasCompleteContext, sortedGradeLevels };
    }
    // The frame's «isAdmin» as each of today's returns gives it (the loading return has no frame: none).
    const frameIsAdmin =
      estado === 'principal' ? hasPermission && !isReadOnlyViewer : estado === 'selector' ? isAdminViewer : false;

    return (
      <MainLayout
        user={user}
        currentPage="transversal-context"
        pageTitle=""
        breadcrumbs={CRUMBS_CONTEXTO}
        isAdmin={frameIsAdmin}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        {estado === 'principal' && keptVia}
        {estado === 'principal' && keptContextHistory}
        {estado === 'principal' && keptResponsesHistory}
        <ContextoTransversalNuevo
          estado={estado}
          isAdminViewer={isAdminViewer}
          isReadOnlyViewer={isReadOnlyViewer}
          canSelectSchool={canSelectSchool}
          canReplaceDocente={canReplaceDocente}
          loadingSchools={loadingSchools}
          schools={schools}
          onSelectSchool={handleSchoolSelect}
          schoolId={schoolId}
          schoolName={schoolName}
          context={context}
          courseStructure={courseStructure}
          allQuestions={allQuestions}
          customResponses={customResponses}
          completionStatus={completionStatus}
          derivados={derivados}
          widgetIcons={WIDGET_ICON_MAP}
          assignmentNotice={assignmentNotice}
          dismissAssignmentNotice={() => setAssignmentNotice(null)}
          replacementNotice={replacementNotice}
          dismissReplacementNotice={() => setReplacementNotice(null)}
          resendingCourses={resendingCourses}
          openAssignModal={openAssignModal}
          openReplaceModal={openReplaceModal}
          resendRegistros={resendRegistros}
          onBackToSchoolSelection={handleBackToSchoolSelection}
          viaPlace={nuevoViaPlace}
          contextHistoryPlace={nuevoContextHistoryPlace}
          responsesHistoryPlace={nuevoResponsesHistoryPlace}
          assignModalOpen={assignModalOpen}
          selectedCourse={selectedCourse}
          loadingDocentes={loadingDocentes}
          availableDocentes={availableDocentes}
          selectedDocente={selectedDocente}
          setSelectedDocente={setSelectedDocente}
          assignError={assignError}
          assignErrorWarnings={assignErrorWarnings}
          assigning={assigning}
          closeAssignModal={closeAssignModal}
          handleAssignDocente={handleAssignDocente}
          replaceModalOpen={replaceModalOpen}
          replaceCourse={replaceCourse}
          currentDocenteOf={currentDocenteOf}
          loadingReplaceCandidates={loadingReplaceCandidates}
          replaceCandidates={replaceCandidates}
          selectedReplacement={selectedReplacement}
          setSelectedReplacement={setSelectedReplacement}
          setReplaceReason={setReplaceReason}
          replaceError={replaceError}
          replaceReasonAsked={replaceReasonAsked}
          replaceReason={replaceReason}
          replacing={replacing}
          closeReplaceModal={closeReplaceModal}
          handleReplaceDocente={handleReplaceDocente}
          docenteRoleLabel={docenteRoleLabel}
          {...(estado === 'principal' && disenoOn && schoolId
            ? {
                ano2027: {
                  pestanas: (
                    <Contexto2027Pestanas
                      value={anoContexto}
                      onChange={setAnoContexto}
                      confirmado={confirmado2027}
                      onIds={setIdsAnos}
                    />
                  ),
                  ocultar2026: anoContexto !== '2026',
                  ids2026: idsAnos?.['2026'],
                  panel: (
                    <Contexto2027
                      key={`d27-${schoolId}`}
                      schoolId={schoolId}
                      hidden={anoContexto !== '2027'}
                      ids={idsAnos?.['2027']}
                      onConfirmadoChange={setConfirmado2027}
                    />
                  ),
                },
              }
            : {})}
        />
      </MainLayout>
    );
  }

  // Loading state
  if (loading || hasPermission === null || pendingSchoolSwitch) {
    return (
      <div className="min-h-screen bg-brand_beige flex justify-center items-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand_primary" />
      </div>
    );
  }

  // Access denied
  if (hasPermission === false) {
    return (
      <MainLayout
        user={user}
        currentPage="transversal-context"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <div className="flex flex-col justify-center items-center min-h-[50vh]">
          <div className="text-center p-8" data-testid="access-denied">
            <h1 className="text-2xl font-semibold text-brand_primary mb-4">
              Acceso Denegado
            </h1>
            <p className="text-brand_primary/70 mb-6">
              Solo directivos, consultores y administradores pueden acceder al contexto transversal.
            </p>
            <Link href="/dashboard" legacyBehavior>
              <a className="px-6 py-2 bg-brand_primary text-white rounded-lg shadow hover:bg-brand_primary/90 transition-colors">
                Ir al Panel
              </a>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  // No school selected (admin case)
  if (!schoolId) {
    const handleSchoolSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
      const selectedId = e.target.value;
      if (selectedId) {
        router.push(`/school/transversal-context?school_id=${selectedId}`);
      }
    };

    return (
      <MainLayout
        user={user}
        currentPage="transversal-context"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={isAdminViewer}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <ResponsiveFunctionalPageHeader
          icon={<Building2 />}
          title="Contexto Transversal"
          subtitle="Selecciona una escuela"
        />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="bg-white shadow-md rounded-lg p-8 text-center">
            <Building2 className="mx-auto h-12 w-12 text-brand_primary/30 mb-4" />
            <h3 className="text-lg font-medium text-brand_primary mb-2">
              Selecciona una escuela
            </h3>
            <p className="text-sm text-brand_primary/60 mb-6" data-testid="school-picker-hint">
              {isAdminViewer
                ? 'Como administrador, selecciona una escuela para ver su contexto transversal.'
                : 'Como consultor, selecciona una escuela para consultar su contexto transversal en modo solo lectura.'}
            </p>

            {loadingSchools ? (
              <div className="flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-brand_primary" />
              </div>
            ) : schools.length > 0 ? (
              <div className="max-w-xs mx-auto">
                <select
                  onChange={handleSchoolSelect}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand_accent text-brand_primary"
                  defaultValue=""
                >
                  <option value="" disabled>-- Seleccionar escuela --</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-sm text-brand_primary/60">No hay escuelas disponibles</p>
            )}
          </div>
        </div>
      </MainLayout>
    );
  }

  // Group courses by grade level
  const coursesByGrade: Record<string, any[]> = {};
  courseStructure.forEach(course => {
    if (!coursesByGrade[course.grade_level]) {
      coursesByGrade[course.grade_level] = [];
    }
    coursesByGrade[course.grade_level].push(course);
  });

  const hasCompleteContext = context &&
    context.total_students &&
    context.grade_levels?.length > 0 &&
    context.implementation_year_2026 &&
    context.period_system;

  // Sort grade levels in order
  const sortedGradeLevels = context?.grade_levels?.sort((a, b) => {
    const order = [
      'medio_menor', 'medio_mayor', 'pre_kinder', 'kinder',
      '1_basico', '2_basico', '3_basico', '4_basico', '5_basico', '6_basico', '7_basico', '8_basico',
      '1_medio', '2_medio', '3_medio', '4_medio'
    ];
    return order.indexOf(a) - order.indexOf(b);
  }) || [];

  return (
    <MainLayout
      user={user}
      currentPage="transversal-context"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={hasPermission && !isReadOnlyViewer}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      {keptVia}
      {keptContextHistory}
      {keptResponsesHistory}
      <ResponsiveFunctionalPageHeader
        icon={<Building2 />}
        title="Contexto Transversal"
        subtitle={schoolName || 'Mi Escuela'}
      />
      {disenoOn && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <Contexto2027Pestanas
            value={anoContexto}
            onChange={setAnoContexto}
            confirmado={confirmado2027}
            onIds={setIdsAnos}
          />
        </div>
      )}

      <div
        className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6"
        data-testid={disenoOn ? 'contexto-2026' : undefined}
        role={disenoOn ? 'tabpanel' : undefined}
        id={disenoOn ? idsAnos?.['2026'].panel : undefined}
        aria-labelledby={disenoOn ? idsAnos?.['2026'].tab : undefined}
        aria-label={disenoOn && !idsAnos ? '2026' : undefined}
        hidden={disenoOn && anoContexto !== '2026' ? true : undefined}
        style={disenoOn && anoContexto !== '2026' ? { display: 'none' } : undefined}
      >
        {/* Back button for admins and consultores (school picker) */}
        {canSelectSchool && (
          <button
            onClick={handleBackToSchoolSelection}
            className="inline-flex items-center text-sm text-brand_primary/70 hover:text-brand_accent mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            Volver a Selección de Escuelas
          </button>
        )}

        {/* Read-only notice for a pure consultor */}
        {isReadOnlyViewer && (
          <div
            data-testid="consultor-read-only-notice"
            role="status"
            className="mb-6 p-4 rounded-lg bg-brand_beige border border-brand_primary/20 text-sm text-brand_primary"
          >
            <p className="font-medium">Vista de solo lectura</p>
            <p className="mt-1 text-brand_primary/70">
              Como consultor puede consultar el contexto transversal de cualquier escuela registrada,
              pero no puede editarlo ni asignar o cambiar docentes.
            </p>
          </div>
        )}

        {/* Status Banner */}
        <div className={`mb-6 p-4 rounded-lg flex items-center gap-3 ${
          hasCompleteContext
            ? 'bg-brand_accent/20 border border-brand_accent'
            : 'bg-brand_beige border border-brand_primary/20'
        }`}>
          {hasCompleteContext ? (
            <>
              <CheckCircle className="w-6 h-6 text-brand_primary" />
              <div>
                <p className="font-medium text-brand_primary">Contexto Estructural</p>
                <p className="text-sm text-brand_primary/70">
                  Última actualización: {new Date(context.updated_at).toLocaleDateString('es-CL')}
                </p>
              </div>
            </>
          ) : (
            <>
              <AlertCircle className="w-6 h-6 text-brand_primary/70" />
              <div>
                <p className="font-medium text-brand_primary">Cuestionario pendiente</p>
                <p className="text-sm text-brand_primary/70">
                  {isReadOnlyViewer
                    ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal'
                    : isAdminViewer
                      ? 'El equipo directivo debe completar el cuestionario transversal; como administrador también puede completarlo'
                      : 'Complete el cuestionario transversal para configurar su escuela'}
                </p>
              </div>
            </>
          )}
          {/* Edit button - directivos and admins (R11: admin keeps the initial-assign / edit capability) */}
          {!isReadOnlyViewer && (
            <Link
              href={`/school/transversal-context/edit${schoolId ? `?school_id=${schoolId}` : ''}`}
              legacyBehavior
            >
              <a className="ml-auto inline-flex items-center px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90">
                <Edit2 className="w-4 h-4 mr-2" />
                {hasCompleteContext ? 'Editar' : 'Completar'}
              </a>
            </Link>
          )}
        </div>

        {/* Completion status badges — always visible */}
        {schoolId && Object.keys(completionStatus).length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <p className="text-sm text-brand_primary/70">Contexto Estructural</p>
              <CompletionStatusBadge
                isCompleted={completionStatus.transversal_context?.is_completed ?? false}
                completedByName={completionStatus.transversal_context?.completed_by_name ?? undefined}
                completedAt={completionStatus.transversal_context?.completed_at ?? undefined}
                lastUpdatedByName={completionStatus.transversal_context?.last_updated_by_name ?? undefined}
                lastUpdatedAt={completionStatus.transversal_context?.last_updated_at ?? undefined}
              />
            </div>
            <div className="flex items-center gap-2">
              <p className="text-sm text-brand_primary/70">Preguntas de Contexto</p>
              <CompletionStatusBadge
                isCompleted={completionStatus.context_responses?.is_completed ?? false}
                completedByName={completionStatus.context_responses?.completed_by_name ?? undefined}
                completedAt={completionStatus.context_responses?.completed_at ?? undefined}
                lastUpdatedByName={completionStatus.context_responses?.last_updated_by_name ?? undefined}
                lastUpdatedAt={completionStatus.context_responses?.last_updated_at ?? undefined}
              />
            </div>
          </div>
        )}

        {/* Link to Migration Plan */}
        {context && (
          <div className="mb-6">
            <Link
              href={`/school/migration-plan${schoolId ? `?school_id=${schoolId}` : ''}`}
              legacyBehavior
            >
              <a className="inline-flex items-center px-4 py-2 bg-brand_accent text-brand_primary rounded-lg text-sm font-medium hover:bg-brand_accent/80 transition-colors">
                <MapIcon className="w-4 h-4 mr-2" />
                Ver Plan de Migración
              </a>
            </Link>
          </div>
        )}

        {/* Questions and Answers Section — data-driven from DB */}
        {context && (
          <div className="space-y-6">
            {allQuestions.map(q => {
              const widgetType = q.widget_type || 'generic';
              const IconComponent = WIDGET_ICON_MAP[widgetType] || HelpCircle;

              // --- total_students ---
              if (widgetType === 'total_students') {
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-1">
                          {q.question_text}
                        </h3>
                        <p className="text-2xl font-bold text-brand_primary">
                          {context.total_students?.toLocaleString('es-CL') || 'No especificado'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // --- grade_levels ---
              if (widgetType === 'grade_levels') {
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-3">
                          {q.question_text} ({sortedGradeLevels.length} seleccionados)
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {sortedGradeLevels.map(level => (
                            <span
                              key={level}
                              className="px-3 py-1.5 bg-brand_accent/20 text-brand_primary text-sm font-medium rounded-lg"
                            >
                              {GRADE_LEVEL_LABELS[level as GradeLevel] || level}
                            </span>
                          ))}
                          {sortedGradeLevels.length === 0 && (
                            <span className="text-brand_primary/60">No hay niveles seleccionados</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              // --- courses_per_level ---
              if (widgetType === 'courses_per_level') {
                if (!context.courses_per_level || Object.keys(context.courses_per_level).length === 0) {
                  return null;
                }
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-3">
                          {q.question_text}
                        </h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                          {sortedGradeLevels.map(level => {
                            const count = context.courses_per_level?.[level as GradeLevel] || 1;
                            return (
                              <div key={level} className="flex items-center gap-2 p-2 bg-brand_beige rounded-lg">
                                <span className="text-sm text-brand_primary">
                                  {GRADE_LEVEL_LABELS[level as GradeLevel] || level}
                                </span>
                                <span className="text-sm font-bold text-brand_primary bg-brand_accent/30 px-2 py-0.5 rounded">
                                  {count}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              // --- implementation_year ---
              if (widgetType === 'implementation_year') {
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-1">
                          {q.question_text}
                        </h3>
                        <p className="text-2xl font-bold text-brand_primary">
                          Año {context.implementation_year_2026 || 'No especificado'}
                        </p>
                        <p className="text-sm text-brand_primary/60 mt-1">
                          {context.implementation_year_2026 === 1 && 'Incipiente - Primer año de transformación'}
                          {context.implementation_year_2026 === 2 && 'En Desarrollo - Segundo año de transformación'}
                          {context.implementation_year_2026 === 3 && 'Avanzado - Tercer año de transformación'}
                          {context.implementation_year_2026 === 4 && 'Consolidando - Cuarto año de transformación'}
                          {context.implementation_year_2026 === 5 && 'Consolidado - Quinto año de transformación'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // --- period_system ---
              if (widgetType === 'period_system') {
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-1">
                          {q.question_text}
                        </h3>
                        <p className="text-2xl font-bold text-brand_primary capitalize">
                          {context.period_system || 'No especificado'}
                        </p>
                        <p className="text-sm text-brand_primary/60 mt-1">
                          {context.period_system === 'semestral' && '2 períodos por año académico'}
                          {context.period_system === 'trimestral' && '3 períodos por año académico'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // --- programa_inicia ---
              if (widgetType === 'programa_inicia') {
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-1">
                          {q.question_text}
                        </h3>
                        <p className="text-2xl font-bold text-brand_primary">
                          {context.programa_inicia_completed ? 'Sí' : 'No'}
                        </p>
                        {context.programa_inicia_completed && context.programa_inicia_hours && (
                          <p className="text-sm text-brand_primary/60 mt-1">
                            {context.programa_inicia_hours} horas/año
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              // --- generic ---
              if (widgetType === 'generic') {
                // Custom responses are restricted: never rendered read-only.
                if (isReadOnlyViewer) return null;
                const resp = customResponses.find(r => r.question_id === q.id);
                const value = resp?.response;
                return (
                  <div key={q.id} className="bg-white shadow-md rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <div className="p-3 bg-brand_accent/20 rounded-lg">
                        <IconComponent className="w-6 h-6 text-brand_primary" />
                      </div>
                      <div className="flex-1">
                        <h3 className="text-sm font-medium text-brand_primary/60 mb-1">
                          {q.question_text}
                        </h3>
                        <p className="text-base font-medium text-brand_primary">
                          {value === undefined || value === null || value === ''
                            ? <span className="text-brand_primary/40">Sin respuesta</span>
                            : q.question_type === 'boolean'
                              ? (value === true ? 'Sí' : 'No')
                              : q.question_type === 'multiselect' && Array.isArray(value)
                                ? (value as string[]).join(', ')
                                : String(value)
                          }
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              // Unknown widget type — skip
              return null;
            })}
          </div>
        )}

        {/* Non-blocking warnings from the last docente assignment (visible until dismissed) */}
        {assignmentNotice && (
          <div
            data-testid="assign-docente-warnings"
            role="status"
            className="mt-6 p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">
                  Docente asignado con advertencias: {assignmentNotice.courseName}
                </p>
                <p className="mt-1">{assignmentNotice.message}</p>
                <ul className="list-disc ml-5 mt-2">
                  {assignmentNotice.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
              <button
                data-testid="assign-docente-warnings-dismiss"
                onClick={() => setAssignmentNotice(null)}
                className="p-1 hover:bg-amber-100 rounded"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Last successful docente replacement (visible until dismissed) */}
        {replacementNotice && (
          <div
            data-testid="replace-docente-success"
            role="status"
            className="mt-6 p-4 rounded-lg bg-green-50 border border-green-300 text-sm text-green-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">Docente cambiado: {replacementNotice.courseName}</p>
                <p className="mt-1">{replacementNotice.message}</p>
              </div>
              <button
                data-testid="replace-docente-success-dismiss"
                onClick={() => setReplacementNotice(null)}
                className="p-1 hover:bg-green-100 rounded"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Course Structure */}
        {courseStructure.length > 0 && (
          <div className="bg-white shadow-md rounded-lg overflow-hidden mt-6">
            <div className="p-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-brand_primary">Estructura de Cursos</h3>
              <p className="text-sm text-brand_primary/60">
                {courseStructure.length} cursos configurados
              </p>
            </div>

            <div className="divide-y divide-gray-200">
              {Object.entries(coursesByGrade).map(([gradeLevel, courses]) => (
                <div key={gradeLevel} className="p-4">
                  <h4 className="font-medium text-brand_primary mb-3">
                    {GRADE_LEVEL_LABELS[gradeLevel as GradeLevel] || gradeLevel}
                  </h4>
                  <div className="space-y-2">
                    {courses.map(course => {
                      const activeAssignments = course.school_course_docente_assignments?.filter(
                        (a: any) => a.is_active
                      ) || [];
                      // C-01 — classify by the number of ACTIVE assignments the API returned:
                      //   0  → the ordinary "Asignar" control (directivos and admins)
                      //   1  → locked: no "Asignar", no "Desasignar"; changing the docente is a
                      //        controlled administrative resolution (C-02), not a page action
                      //   >1 → integrity conflict: nothing is offered and no row is presumed
                      //        correct; every active assignment stays visible as returned
                      const activeCount = activeAssignments.length;
                      const isLocked = activeCount === 1;
                      const hasIntegrityConflict = activeCount > 1;
                      // R11: admin and directivo may assign; a read-only consultor never does.
                      const canOfferAssign = activeCount === 0 && !isReadOnlyViewer;

                      return (
                        <div
                          key={course.id}
                          data-testid={`course-card-${course.id}`}
                          className={`p-3 rounded-lg border ${
                            hasIntegrityConflict
                              ? 'bg-red-50 border-red-300'
                              : isLocked
                                ? 'bg-brand_accent/10 border-brand_accent'
                                : 'bg-brand_beige border-brand_primary/10'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-brand_primary">{course.course_name}</span>
                              {isLocked && <CheckCircle className="w-4 h-4 text-brand_primary" />}
                              {hasIntegrityConflict && <AlertCircle className="w-4 h-4 text-red-700" />}
                            </div>
                            {/* Assign control — directivos only, and only while the course has no active docente */}
                            {canOfferAssign && (
                              <button
                                data-testid={`open-assign-docente-${course.id}`}
                                onClick={() => openAssignModal(course)}
                                className="inline-flex items-center px-2 py-1 text-xs font-medium text-brand_primary hover:bg-brand_accent/20 rounded transition-colors"
                              >
                                <UserPlus className="w-3.5 h-3.5 mr-1" />
                                Asignar
                              </button>
                            )}
                          </div>

                          {/* Every active assignment, exactly as returned — no unassign control, no chosen row */}
                          {activeCount > 0 && (
                            <div className="mt-2 space-y-1">
                              {activeAssignments.map((assignment: any) => (
                                <div
                                  key={assignment.id}
                                  data-testid={`course-active-assignment-${assignment.id}`}
                                  className="flex items-center justify-between text-sm bg-white px-2 py-1 rounded"
                                >
                                  <span className="text-brand_primary/80">
                                    {assignment.profiles?.name || assignment.docente_id}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {isLocked && (
                            <div className="mt-2 flex items-start justify-between gap-3">
                              <p
                                data-testid={`course-assignment-locked-${course.id}`}
                                className="text-xs text-brand_primary/70"
                              >
                                Este curso ya tiene un docente asignado. El equipo directivo puede cambiarlo con «Cambiar docente»:
                                los registros enviados se mantienen como resultado del curso y uno que ya comenzó se cierra como
                                historial. No es posible desasignar desde esta página.
                              </p>
                              {canReplaceDocente && (
                                <button
                                  data-testid={`open-replace-docente-${course.id}`}
                                  onClick={() => openReplaceModal(course)}
                                  className="shrink-0 inline-flex items-center px-2 py-1 text-xs font-medium text-brand_primary hover:bg-brand_accent/20 rounded transition-colors"
                                >
                                  <UserCog className="w-3.5 h-3.5 mr-1" />
                                  Cambiar docente
                                </button>
                              )}
                              {canReplaceDocente && (
                                <button
                                  data-testid={`resend-registros-${course.id}`}
                                  onClick={() => resendRegistros(course.id, activeAssignments[0].docente_id)}
                                  disabled={resendingCourses[course.id] === true}
                                  className="shrink-0 inline-flex items-center px-2 py-1 text-xs font-medium text-brand_primary hover:bg-brand_accent/20 rounded transition-colors"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                                  Reenviar registros
                                </button>
                              )}
                            </div>
                          )}

                          {hasIntegrityConflict && (
                            <div
                              data-testid={`course-assignment-integrity-warning-${course.id}`}
                              role="alert"
                              className="mt-2 p-2 rounded bg-white border border-red-200 text-xs text-red-800"
                            >
                              <p className="font-medium">Estado de asignación inválido</p>
                              <p className="mt-1">
                                Este curso registra {activeCount} docentes activos y solo debe tener uno. No es posible
                                asignar ni desasignar desde esta página: solicite una resolución administrativa controlada
                                para corregir la asignación de este curso.
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Registros del equipo directivo: one picked responsible per school-level vía (20261008120000) */}
        {context && schoolId && <div ref={clasicoViaPlace} style={{ display: 'contents' }} />}

        {/* Change History — a restricted surface: never requested read-only */}
        {context && schoolId && !isReadOnlyViewer && (
          <>
            {/* D5: keyed by school so a switch remounts the history instead of
                leaving the previous school's rows on screen while it refetches. */}
            <div ref={clasicoContextHistoryPlace} style={{ display: 'contents' }} />
            <div ref={clasicoResponsesHistoryPlace} style={{ display: 'contents' }} />
          </>
        )}

        {/* Empty State */}
        {!context && (
          <div className="bg-white shadow-md rounded-lg p-12 text-center">
            <Building2 className="mx-auto h-16 w-16 text-brand_primary/30 mb-4" />
            <h3 className="text-xl font-semibold text-brand_primary mb-2">
              {isAdminViewer || isReadOnlyViewer ? 'Escuela sin configurar' : 'Configure su escuela'}
            </h3>
            <p className="text-brand_primary/60 mb-6 max-w-md mx-auto">
              {isReadOnlyViewer
                ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. No hay contexto que consultar por ahora.'
                : isAdminViewer
                  ? 'El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. Como administrador puede completarlo ahora.'
                  : 'Complete el cuestionario transversal para configurar los datos de su escuela y habilitar los registros de transformación.'}
            </p>
            {!isReadOnlyViewer && (
              <Link
                href={`/school/transversal-context/edit${schoolId ? `?school_id=${schoolId}` : ''}`}
                legacyBehavior
              >
                <a className="inline-flex items-center px-6 py-3 bg-brand_primary text-white rounded-lg font-medium hover:bg-brand_primary/90">
                  <Edit2 className="w-5 h-5 mr-2" />
                  Completar Cuestionario
                </a>
              </Link>
            )}
          </div>
        )}
      </div>
      {disenoOn && (
        <div
          className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6"
          hidden={anoContexto !== '2027'}
          style={anoContexto !== '2027' ? { display: 'none' } : undefined}
        >
          <Contexto2027
            key={`d27-${schoolId}`}
            schoolId={schoolId}
            hidden={anoContexto !== '2027'}
            ids={idsAnos?.['2027']}
            onConfirmadoChange={setConfirmado2027}
          />
        </div>
      )}

      {/* Docente Assignment Modal */}
      {assignModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-brand_primary">
                Asignar Docente
              </h3>
              <button
                data-testid="assign-docente-close"
                onClick={closeAssignModal}
                className="p-1 hover:bg-brand_beige rounded"
              >
                <X className="w-5 h-5 text-brand_primary/60" />
              </button>
            </div>

            <div className="p-4">
              <p className="text-sm text-brand_primary/70 mb-4">
                Asignar docente al curso <strong className="text-brand_primary">{selectedCourse?.course_name}</strong>
              </p>

              {loadingDocentes ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-brand_primary" />
                </div>
              ) : availableDocentes.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="mx-auto h-10 w-10 text-brand_primary/30 mb-2" />
                  <p className="text-sm text-brand_primary/60">
                    No hay docentes disponibles para asignar
                  </p>
                  <p className="text-xs text-brand_primary/40 mt-1">
                    Todos los docentes ya están asignados o no hay docentes en esta escuela
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-brand_primary mb-2">
                    Seleccionar Docente
                  </label>
                  <select
                    data-testid="assign-docente-select"
                    value={selectedDocente}
                    onChange={(e) => setSelectedDocente(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand_accent text-brand_primary"
                  >
                    <option value="">-- Seleccionar --</option>
                    {availableDocentes.map(docente => {
                      const displayName = docente.name || docente.email;
                      const roleLabels = (docente.roles ?? [])
                        .map(docenteRoleLabel)
                        .join(', ');
                      return (
                        <option key={docente.id} value={docente.id}>
                          {roleLabels ? `${displayName} — ${roleLabels}` : displayName}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {assignError && (
                <div
                  data-testid="assign-docente-error"
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  <p className="font-medium">No se pudo completar la asignación</p>
                  <p className="mt-1">{assignError}</p>
                  {assignErrorWarnings.length > 0 && (
                    <ul className="list-disc ml-5 mt-2 text-red-700">
                      {assignErrorWarnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                data-testid="assign-docente-cancel"
                onClick={closeAssignModal}
                className="px-4 py-2 text-sm font-medium text-brand_primary/70 hover:text-brand_primary"
              >
                Cancelar
              </button>
              <button
                data-testid="assign-docente-submit"
                onClick={handleAssignDocente}
                disabled={!selectedDocente || assigning}
                className="px-4 py-2 bg-brand_primary text-white text-sm font-medium rounded-lg hover:bg-brand_primary/90 disabled:opacity-50 inline-flex items-center"
              >
                {assigning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Asignando...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Asignar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Docente Replacement Modal (PR 2 item 2) */}
      {replaceModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-brand_primary">
                Cambiar Docente
              </h3>
              <button
                data-testid="replace-docente-close"
                onClick={closeReplaceModal}
                className="p-1 hover:bg-brand_beige rounded"
              >
                <X className="w-5 h-5 text-brand_primary/60" />
              </button>
            </div>

            <div className="p-4">
              <p className="text-sm text-brand_primary/70">
                Curso <strong className="text-brand_primary">{replaceCourse?.course_name}</strong>
              </p>
              <p data-testid="replace-docente-current" className="text-sm text-brand_primary/70 mt-1">
                Docente actual:{' '}
                <strong className="text-brand_primary">
                  {currentDocenteOf(replaceCourse)?.profiles?.name || currentDocenteOf(replaceCourse)?.docente_id || '—'}
                </strong>
              </p>
              <p className="mt-3 text-xs text-brand_primary/70 bg-brand_beige rounded p-2">
                Los registros pendientes pasan al nuevo docente en blanco. Un registro ya enviado se mantiene como
                resultado del curso. Un registro que ya comenzó se cierra y queda como historial, y el nuevo docente
                empieza uno en blanco; en ese caso se pide el motivo. Las respuestas nunca se transfieren.
              </p>

              {loadingReplaceCandidates ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-brand_primary" />
                </div>
              ) : replaceCandidates.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="mx-auto h-10 w-10 text-brand_primary/30 mb-2" />
                  <p className="text-sm text-brand_primary/60">
                    No hay otros docentes disponibles en esta escuela
                  </p>
                </div>
              ) : (
                <div className="mt-4">
                  <label className="block text-sm font-medium text-brand_primary mb-2">
                    Nuevo docente
                  </label>
                  <select
                    data-testid="replace-docente-select"
                    value={selectedReplacement}
                    onChange={(e) => {
                      setSelectedReplacement(e.target.value);
                      setReplaceReason('');
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand_accent text-brand_primary"
                  >
                    <option value="">-- Seleccionar --</option>
                    {replaceCandidates.map(docente => {
                      const displayName = docente.name || docente.email;
                      const roleLabels = (docente.roles ?? [])
                        .map(docenteRoleLabel)
                        .join(', ');
                      return (
                        <option key={docente.id} value={docente.id}>
                          {roleLabels ? `${displayName} — ${roleLabels}` : displayName}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {replaceError && (
                <div
                  data-testid="replace-docente-error"
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  <p className="font-medium">
                    {replaceError.code === 'reason_required'
                      ? 'El registro ya comenzó'
                      : 'No se pudo cambiar el docente'}
                  </p>
                  <p className="mt-1">{replaceError.message}</p>
                </div>
              )}

              {replaceReasonAsked && (
                <div className="mt-4">
                  <label className="block text-sm font-medium text-brand_primary mb-2">
                    Motivo del cambio
                  </label>
                  <textarea
                    aria-label="Motivo del cambio"
                    data-testid="replace-docente-reason"
                    value={replaceReason}
                    onChange={(e) => setReplaceReason(e.target.value)}
                    maxLength={500}
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand_accent text-brand_primary text-sm"
                  />
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                data-testid="replace-docente-cancel"
                onClick={closeReplaceModal}
                className="px-4 py-2 text-sm font-medium text-brand_primary/70 hover:text-brand_primary"
              >
                Cancelar
              </button>
              <button
                data-testid="replace-docente-submit"
                onClick={handleReplaceDocente}
                disabled={!selectedReplacement || replacing || (replaceReasonAsked && replaceReason.trim() === '')}
                className="px-4 py-2 bg-brand_primary text-white text-sm font-medium rounded-lg hover:bg-brand_primary/90 disabled:opacity-50 inline-flex items-center"
              >
                {replacing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Cambiando...
                  </>
                ) : (
                  <>
                    <UserCog className="w-4 h-4 mr-2" />
                    {replaceReasonAsked ? 'Cerrar registro y cambiar docente' : 'Cambiar docente'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
};

export default TransversalContextDashboard;
