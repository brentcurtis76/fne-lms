import { useSupabaseClient } from '@supabase/auth-helpers-react';
import React, { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import MainLayout from '@/components/layout/MainLayout';
import { ResponsiveFunctionalPageHeader } from '@/components/layout/FunctionalPageHeader';
import {
  ArrowLeft,
  Lock,
  Save,
  AlertTriangle,
  CheckCircle,
  Loader2,
  TrendingUp,
  Building2,
} from 'lucide-react';
import ChangeHistorySection from '@/components/school/ChangeHistorySection';
import CompletionStatusBadge from '@/components/school/CompletionStatusBadge';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import type { Grade, MigrationPlanEntry, GenerationType } from '@/types/assessment-builder';
import { effectiveGenerationType } from '@/lib/services/assessment-builder/migrationPlanRule';
import { useLook } from '@/contexts/LookContext';
import { useKeptNode, useSlotRef } from '@/components/sessions/admin-nuevo/keptNode';
import { PlanMigracionNuevo } from '@/components/gestor-nuevo/plan/PlanMigracionNuevo';
import { CRUMBS_PLAN, type EstadoPlan } from '@/components/gestor-nuevo/plan/planNuevo';

// Default GI transformation percentages at the end of each year
const DEFAULT_GI_PERCENTAGES: Record<number, number> = {
  1: 10,
  2: 25,
  3: 50,
  4: 75,
  5: 100,
};

/**
 * The grid the page starts from: every grade and year shows what registros
 * are created with today (effectiveGenerationType: GT unless the saved plan
 * says otherwise for a grade that is not always GT), then the saved entries.
 */
export function buildInitialPlanGrid(
  gradeList: Pick<Grade, 'id' | 'is_always_gt'>[],
  entryList: Pick<MigrationPlanEntry, 'year_number' | 'grade_id' | 'generation_type'>[]
): Record<number, Record<number, GenerationType>> {
  const grid: Record<number, Record<number, GenerationType>> = {};
  for (let year = 1; year <= 5; year++) {
    grid[year] = {};
    for (const grade of gradeList) {
      grid[year][grade.id] = effectiveGenerationType(grade.is_always_gt, null);
    }
  }
  for (const entry of entryList) {
    if (grid[entry.year_number]) {
      grid[entry.year_number][entry.grade_id] = entry.generation_type;
    }
  }
  return grid;
}

/** «Guardar Plan» is enabled when there are changes, or when no plan has been saved yet (so the plan shown can be saved). */
export function isMigrationPlanSaveEnabled(state: { saving: boolean; hasChanges: boolean; savedEntryCount: number }): boolean {
  return !state.saving && (state.hasChanges || state.savedEntryCount === 0);
}

const MigrationPlanPage: React.FC = () => {
  const router = useRouter();
  const supabase = useSupabaseClient();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [schoolName, setSchoolName] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState(false);
  // N8: a consultor reads the plan and never saves it (the route refuses it).
  const [canWritePlan, setCanWritePlan] = useState(false);
  const [planLoadFailed, setPlanLoadFailed] = useState(false);

  // Data state
  const [grades, setGrades] = useState<Grade[]>([]);
  const [entries, setEntries] = useState<MigrationPlanEntry[]>([]);
  const [transformationYear, setTransformationYear] = useState<number | null>(null);

  // Local plan state (grid: year -> grade -> generation_type)
  const [planGrid, setPlanGrid] = useState<Record<number, Record<number, GenerationType>>>({});
  const [hasChanges, setHasChanges] = useState(false);

  // School selector for admins
  const [schools, setSchools] = useState<any[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(false);

  // Editable GI percentages per year
  const [giPercentages, setGiPercentages] = useState<Record<number, number>>(DEFAULT_GI_PERCENTAGES);

  // Completion status
  const [completionStatus, setCompletionStatus] = useState<{
    is_completed: boolean;
    completed_at: string | null;
    completed_by_name: string | null;
    last_updated_at: string | null;
    last_updated_by_name: string | null;
  } | null>(null);

  // Check auth and permissions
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

      // Check permissions and get school_id
      const { data: roles } = await supabase
        .from('user_roles')
        .select('role_type, school_id')
        .eq('user_id', session.user.id)
        .eq('is_active', true);

      if (!roles || roles.length === 0) {
        setHasPermission(false);
        setLoading(false);
        return;
      }

      const adminRole = roles.some(r => ['admin', 'consultor'].includes(r.role_type));
      const directivoRole = roles.find(r => r.role_type === 'equipo_directivo');

      if (!adminRole && !directivoRole) {
        setHasPermission(false);
        setLoading(false);
        return;
      }

      setHasPermission(true);
      setIsAdmin(adminRole);
      setCanWritePlan(roles.some(r => r.role_type === 'admin') || Boolean(directivoRole));

      // Get school_id
      let effectiveSchoolId: number | null = null;
      if (directivoRole?.school_id) {
        effectiveSchoolId = directivoRole.school_id;
      } else if (adminRole) {
        // For admin, check query parameter or show school selector
        const querySchoolId = router.query.school_id;
        if (querySchoolId && typeof querySchoolId === 'string') {
          effectiveSchoolId = parseInt(querySchoolId);
        }
      }

      if (effectiveSchoolId) {
        setSchoolId(effectiveSchoolId);

        // Get school name
        const { data: school } = await supabase
          .from('schools')
          .select('name')
          .eq('id', effectiveSchoolId)
          .single();

        if (school) {
          setSchoolName(school.name);
        }
      } else if (adminRole) {
        // No school selected (admin case without query parameter)
        // Fetch schools via API
        setLoadingSchools(true);
        try {
          const response = await fetch('/api/school/transversal-context/schools?scope=assigned');
          const data = await response.json();
          if (response.ok && data.schools) {
            setSchools(data.schools);
          }
        } catch (err) {
          console.error('Error fetching schools:', err);
        } finally {
          setLoadingSchools(false);
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };

    checkAuth();
  }, [supabase, router]);

  // Fetch migration plan data
  const fetchMigrationPlan = useCallback(async () => {
    if (!schoolId) return;

    setLoading(true);
    setPlanLoadFailed(false);
    try {
      const response = await fetch(`/api/school/migration-plan?school_id=${schoolId}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al cargar el plan de migración');
      }

      setGrades(data.grades || []);
      setEntries(data.entries || []);
      setTransformationYear(data.transformation_year);

      // Initialize plan grid from entries or defaults
      initializePlanGrid(data.grades || [], data.entries || []);
    } catch (error: any) {
      console.error('Error fetching migration plan:', error);
      setPlanLoadFailed(true);
      toast.error(error.message || 'Error al cargar el plan de migración');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (schoolId) {
      fetchMigrationPlan();
      // Fetch completion status
      fetch(`/api/school/completion-status?school_id=${schoolId}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data?.status?.migration_plan) {
            setCompletionStatus(data.status.migration_plan);
          }
        })
        .catch(err => console.error('Error fetching completion status:', err));
    }
  }, [schoolId, fetchMigrationPlan]);

  // Redesign, release GC3: the new look (an account that chose it) draws its own view of this page's state;
  // while the look is unknown it counts as today's. The change history reads when it is opened, so it is
  // rendered ONCE, into an element the page keeps (`useKeptNode`), and each view only lends it a place: a
  // change of look moves it, it is not mounted again (as the session detail's hours panel).
  const isNuevo = useLook().look === 'nuevo';
  const historyHost = useKeptNode();
  const clasicoHistoryPlace = useSlotRef(historyHost);
  const nuevoHistoryPlace = useSlotRef(historyHost);

  // Initialize plan grid from existing entries or defaults
  const initializePlanGrid = (gradeList: Grade[], entryList: MigrationPlanEntry[]) => {
    setPlanGrid(buildInitialPlanGrid(gradeList, entryList));
    setHasChanges(false);
  };

  // Handle cell toggle
  const toggleCell = (yearNumber: number, gradeId: number, isLocked: boolean) => {
    if (isLocked) return; // Cannot toggle locked grades
    if (!canWritePlan) return; // F8 send-back 1: a consultor reads the plan, cells are read-only

    setPlanGrid(prev => {
      const newGrid = { ...prev };
      const currentValue = newGrid[yearNumber]?.[gradeId] || 'GI';
      newGrid[yearNumber] = {
        ...newGrid[yearNumber],
        [gradeId]: currentValue === 'GT' ? 'GI' : 'GT',
      };
      return newGrid;
    });
    setHasChanges(true);
  };

  // Save migration plan
  const handleSave = async () => {
    if (!schoolId) return;

    setSaving(true);
    try {
      // Convert grid to entries array
      const entriesToSave: Array<{ year_number: number; grade_id: number; generation_type: GenerationType }> = [];

      for (let year = 1; year <= 5; year++) {
        for (const grade of grades) {
          const genType = planGrid[year]?.[grade.id] || effectiveGenerationType(grade.is_always_gt, null);
          entriesToSave.push({
            year_number: year as 1 | 2 | 3 | 4 | 5,
            grade_id: grade.id,
            generation_type: genType,
          });
        }
      }

      const response = await fetch('/api/school/migration-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_id: schoolId,
          entries: entriesToSave,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al guardar el plan de migración');
      }

      setEntries(data.entries || []);
      setHasChanges(false);

      if (data.warning) {
        toast(data.warning, { icon: '⚠️', duration: 5000 });
      } else {
        toast.success('Plan de migración guardado exitosamente');
      }
    } catch (error: any) {
      console.error('Error saving migration plan:', error);
      toast.error(error.message || 'Error al guardar el plan de migración');
    } finally {
      setSaving(false);
    }
  };

  const saveEnabled = isMigrationPlanSaveEnabled({ saving, hasChanges, savedEntryCount: entries.length });

  // Check if Year 5 has any GI grades
  const hasYear5GI = () => {
    for (const grade of grades) {
      if (!grade.is_always_gt && planGrid[5]?.[grade.id] === 'GI') {
        return true;
      }
    }
    return false;
  };

  // Calculate transformation percentage for a given year
  const calculateTransformationPercentage = (year: number): number => {
    if (grades.length === 0) return 0;

    let totalPercentage = 0;

    for (const grade of grades) {
      const genType = planGrid[year]?.[grade.id] || effectiveGenerationType(grade.is_always_gt, null);

      if (genType === 'GT') {
        totalPercentage += 100;
      } else {
        totalPercentage += giPercentages[year];
      }
    }

    return Math.round(totalPercentage / grades.length);
  };

  // Handle GI percentage change
  const handleGiPercentageChange = (year: number, value: string) => {
    const numValue = parseInt(value, 10);
    if (isNaN(numValue) || numValue < 0 || numValue > 100) return;

    setGiPercentages(prev => ({
      ...prev,
      [year]: numValue,
    }));
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem('rememberMe');
    sessionStorage.removeItem('sessionOnly');
    router.push('/login');
  };

  // Handle school selection for admins
  const handleSchoolSelect = (selectedSchoolId: number) => {
    router.push(`/school/migration-plan?school_id=${selectedSchoolId}`);
  };

  // «Volver a Selección de Escuelas» (admin, consultor): moved here unchanged from the button, used by both views.
  const handleBackToSchoolSelection = async () => {
    setSchoolId(null);
    setSchoolName('');
    setGrades([]);
    setEntries([]);
    setPlanGrid({});
    setHasChanges(false);
    setLoadingSchools(true);
    try {
      const response = await fetch('/api/school/transversal-context/schools?scope=assigned');
      const data = await response.json();
      if (response.ok && data.schools) {
        setSchools(data.schools);
      }
    } catch (err) {
      console.error('Error fetching schools:', err);
    } finally {
      setLoadingSchools(false);
    }
    router.push('/school/migration-plan', undefined, { shallow: true });
  };

  // The change history, one instance for both views (today's props and condition), shown only on the plan.
  const historyPanel =
    historyHost && schoolId && grades.length > 0
      ? createPortal(
          <ChangeHistorySection
            schoolId={schoolId}
            feature="migration_plan"
            fieldLabels={Object.fromEntries(
              grades.flatMap(grade =>
                [1, 2, 3, 4, 5].map(year => [
                  `${year}-${grade.id}`,
                  `Año ${year}, ${grade.name}`,
                ])
              )
            )}
          />,
          historyHost
        )
      : null;

  // The new look: today's states, on today's conditions and in today's order, inside the frame.
  if (isNuevo) {
    const estado: EstadoPlan =
      loading && hasPermission !== false
        ? 'cargando'
        : hasPermission === false || planLoadFailed
          ? 'denegado'
          : isAdmin && !schoolId && schools.length > 0
            ? 'escuelas'
            : !schoolId
              ? 'sin-escuela'
              : 'plan';
    return (
      <MainLayout
        user={user}
        currentPage="migration-plan"
        pageTitle=""
        breadcrumbs={CRUMBS_PLAN}
        isAdmin={estado === 'denegado' ? false : isAdmin}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        {estado === 'plan' ? historyPanel : null}
        <PlanMigracionNuevo
          estado={estado}
          isAdmin={isAdmin}
          canWritePlan={canWritePlan}
          schoolId={schoolId}
          schoolName={schoolName}
          schools={schools}
          handleSchoolSelect={handleSchoolSelect}
          handleBackToSchoolSelection={handleBackToSchoolSelection}
          completionStatus={completionStatus}
          grades={grades}
          entries={entries}
          transformationYear={transformationYear}
          planGrid={planGrid}
          giPercentages={giPercentages}
          hasChanges={hasChanges}
          saving={saving}
          saveEnabled={saveEnabled}
          toggleCell={toggleCell}
          handleSave={handleSave}
          handleGiPercentageChange={handleGiPercentageChange}
          calculateTransformationPercentage={calculateTransformationPercentage}
          hasYear5GI={hasYear5GI}
          historyPlace={nuevoHistoryPlace}
        />
      </MainLayout>
    );
  }

  // Loading state
  if (loading && hasPermission !== false) {
    return (
      <div className="min-h-screen bg-brand_beige flex justify-center items-center">
        <div className="flex items-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-brand_blue" />
          <p className="text-xl text-brand_blue">Cargando...</p>
        </div>
      </div>
    );
  }

  // Access denied, or the plan could not be loaded (403 or any other failure)
  if (hasPermission === false || planLoadFailed) {
    return (
      <MainLayout
        user={user}
        currentPage="migration-plan"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <div className="flex flex-col justify-center items-center min-h-[50vh]">
          <div className="text-center p-8">
            <h1 className="text-2xl font-semibold text-brand_primary mb-4">Acceso Denegado</h1>
            <p className="text-brand_primary/70 mb-6">No tienes permiso para acceder al Plan de Migración.</p>
            <Link href="/dashboard" legacyBehavior>
              <a className="px-6 py-2 bg-brand_accent text-brand_primary rounded-lg shadow hover:bg-brand_accent_hover transition-colors font-medium">
                Ir al Panel
              </a>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  // School selector for admins without school_id
  if (isAdmin && !schoolId && schools.length > 0) {
    return (
      <MainLayout
        user={user}
        currentPage="migration-plan"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={true}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <ResponsiveFunctionalPageHeader
          icon={<CheckCircle />}
          title="Plan de Migración"
          subtitle="Selecciona una escuela"
        />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="bg-white shadow-md rounded-lg p-6 border border-gray-200">
            <h2 className="text-lg font-semibold text-brand_primary mb-4">Selecciona una Escuela</h2>
            <div className="grid gap-3">
              {schools.map((school) => (
                <button
                  key={school.id}
                  onClick={() => handleSchoolSelect(school.id)}
                  className="w-full text-left px-4 py-3 border border-gray-200 rounded-lg hover:bg-brand_accent/10 hover:border-brand_accent transition-colors"
                >
                  <span className="font-medium text-brand_primary">{school.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </MainLayout>
    );
  }

  // No school and no selector
  if (!schoolId) {
    return (
      <MainLayout
        user={user}
        currentPage="migration-plan"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={isAdmin}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <div className="flex flex-col justify-center items-center min-h-[50vh]">
          <div className="text-center p-8">
            <h1 className="text-2xl font-semibold text-brand_primary mb-4">Sin Escuela Asignada</h1>
            <p className="text-brand_primary/70 mb-6">No se encontró una escuela asociada a tu cuenta.</p>
            <Link href="/dashboard" legacyBehavior>
              <a className="px-6 py-2 bg-brand_accent text-brand_primary rounded-lg shadow hover:bg-brand_accent_hover transition-colors font-medium">
                Ir al Panel
              </a>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      user={user}
      currentPage="migration-plan"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={isAdmin}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      {historyPanel}
      <ResponsiveFunctionalPageHeader
        icon={<CheckCircle />}
        title="Plan de Migración"
        subtitle={schoolName || 'Definir generaciones por año'}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Completion status */}
        {completionStatus && (
          <div className="mb-4">
            <CompletionStatusBadge
              isCompleted={completionStatus.is_completed}
              completedByName={completionStatus.completed_by_name ?? undefined}
              completedAt={completionStatus.completed_at ?? undefined}
              lastUpdatedByName={completionStatus.last_updated_by_name ?? undefined}
              lastUpdatedAt={completionStatus.last_updated_at ?? undefined}
            />
          </div>
        )}

        {/* Back button - different behavior for admin/consultor vs directivo */}
        {isAdmin ? (
          <button
            onClick={handleBackToSchoolSelection}
            className="inline-flex items-center text-sm text-brand_primary/70 hover:text-brand_accent mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            Volver a Selección de Escuelas
          </button>
        ) : (
          <Link href="/school/transversal-context" legacyBehavior>
            <a className="inline-flex items-center text-sm text-brand_primary/70 hover:text-brand_accent mb-6 transition-colors">
              <ArrowLeft className="w-4 h-4 mr-1" />
              Volver al Contexto Transversal
            </a>
          </Link>
        )}

        {/* Transformation Progress Charts */}
        {grades.length > 0 && (
          <div className="bg-white shadow-md rounded-lg border border-gray-200 p-6 mb-6">
            <h3 className="text-lg font-semibold text-brand_primary mb-2 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-brand_accent" />
              Proyección de Transformación
            </h3>
            <p className="text-sm text-brand_primary/60 mb-6">
              Porcentaje estimado de transformación al final de cada año
            </p>

            <div className="flex justify-around items-center gap-8 overflow-x-auto py-6 px-8">
              {[1, 2, 3, 4, 5].map((year) => {
                const percentage = calculateTransformationPercentage(year);
                const isCurrentYear = year === transformationYear;

                return (
                  <div
                    key={year}
                    className="flex flex-col items-center min-w-[120px]"
                  >
                    <div className={`relative p-2 ${isCurrentYear ? 'ring-2 ring-brand_accent ring-offset-4 rounded-full' : ''}`}>
                      <ResponsiveContainer width={80} height={80}>
                        <PieChart>
                          <Pie
                            data={[
                              { value: percentage },
                              { value: 100 - percentage }
                            ]}
                            cx="50%"
                            cy="50%"
                            innerRadius="60%"
                            outerRadius="100%"
                            startAngle={90}
                            endAngle={-270}
                            dataKey="value"
                            stroke="none"
                          >
                            <Cell fill="#fbbf24" />
                            <Cell fill="rgb(var(--color-gray-200))" />
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>

                      {/* Percentage in center */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className={`font-bold text-base text-brand_primary`}>
                          {percentage}%
                        </span>
                      </div>
                    </div>

                    <span className={`mt-3 text-sm font-medium ${
                      isCurrentYear ? 'text-brand_accent' : 'text-brand_primary/70'
                    }`}>
                      Año {year}
                    </span>

                    {isCurrentYear && (
                      <span className="text-xs text-brand_accent font-medium">
                        (Actual)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Legend explaining GI transformation percentages - Editable */}
            <div className="mt-6 pt-4 border-t border-gray-200">
              <p className="text-xs text-brand_primary/60 text-center mb-3">
                <strong>GT</strong> = 100% transformado desde el inicio
              </p>
              <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-2">
                <span className="text-xs text-brand_primary/60 font-medium">
                  <strong>GI</strong> por año:
                </span>
                {[1, 2, 3, 4, 5].map((year) => (
                  <div key={year} className="flex items-center gap-1">
                    <span className="text-xs text-brand_primary/60">Año {year}:</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={giPercentages[year]}
                      onChange={(e) => handleGiPercentageChange(year, e.target.value)}
                      className="w-12 px-1 py-0.5 text-xs text-center border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-brand_accent"
                    />
                    <span className="text-xs text-brand_primary/60">%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Link to Transversal Context */}
        <div className="mb-6">
          <Link
            href={`/school/transversal-context${schoolId ? `?school_id=${schoolId}` : ''}`}
            legacyBehavior
          >
            <a className="inline-flex items-center px-4 py-2 bg-brand_primary text-white rounded-lg text-sm font-medium hover:bg-brand_primary/90 transition-colors">
              <Building2 className="w-4 h-4 mr-2" />
              Ver Contexto Transversal
            </a>
          </Link>
        </div>

        {/* Info Card */}
        <div className="bg-brand_accent/10 border border-brand_accent rounded-lg p-4 mb-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-brand_primary flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium text-brand_primary">Planificación de Generaciones</h3>
              <p className="text-sm text-brand_primary/80 mt-1">
                Define qué niveles serán <strong>Generación Tractor (GT)</strong> y cuáles <strong>Generación Innova (GI)</strong> para cada año de transformación.
                Los niveles de Medio Menor a Segundo Básico son siempre GT y no pueden modificarse.
              </p>
              {transformationYear && (
                <p className="text-sm text-brand_primary/80 mt-2">
                  <strong>Año actual de transformación:</strong> Año {transformationYear}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Year 5 Warning */}
        {hasYear5GI() && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-yellow-600 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-medium text-yellow-800">Advertencia</h3>
                <p className="text-sm text-yellow-700 mt-1">
                  El Año 5 tiene niveles marcados como GI. Se recomienda que todos los niveles sean GT en el Año 5.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Migration Plan Grid */}
        <div className="bg-white shadow-md rounded-lg overflow-hidden border border-gray-200">
          <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-brand_primary">
            <h2 className="text-lg font-semibold text-white">Matriz de Migración</h2>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-sm">
                <span className="inline-flex items-center px-2 py-1 rounded bg-brand_accent text-brand_primary font-medium">GT</span>
                <span className="text-white/80">Generación Tractor</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="inline-flex items-center px-2 py-1 rounded bg-white/20 text-white font-medium border border-white/40">GI</span>
                <span className="text-white/80">Generación Innova</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-brand_beige">
                  <th className="px-4 py-3 text-left text-sm font-semibold text-brand_primary border-b border-gray-200 sticky left-0 bg-brand_beige z-10">
                    Nivel
                  </th>
                  {[1, 2, 3, 4, 5].map((year) => (
                    <th
                      key={year}
                      className={`px-4 py-3 text-center text-sm font-semibold border-b border-gray-200 min-w-[100px] ${
                        year === transformationYear
                          ? 'bg-brand_accent text-brand_primary'
                          : 'text-brand_primary'
                      }`}
                    >
                      Año {year}
                      {year === transformationYear && (
                        <span className="block text-xs font-normal mt-0.5">(Actual)</span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grades.map((grade, index) => (
                  <tr
                    key={grade.id}
                    className={index % 2 === 0 ? 'bg-white' : 'bg-brand_beige/30'}
                  >
                    <td className="px-4 py-3 text-sm font-medium text-brand_primary border-b border-gray-200 sticky left-0 bg-inherit z-10">
                      <div className="flex items-center gap-2">
                        {grade.name}
                        {grade.is_always_gt && (
                          <span title="Siempre GT">
                            <Lock className="h-3.5 w-3.5 text-brand_primary/40" />
                          </span>
                        )}
                      </div>
                    </td>
                    {[1, 2, 3, 4, 5].map((year) => {
                      const isLocked = grade.is_always_gt;
                      const genType = planGrid[year]?.[grade.id] || effectiveGenerationType(isLocked, null);
                      const isGT = genType === 'GT';
                      const isCurrentYear = year === transformationYear;

                      return (
                        <td
                          key={`${grade.id}-${year}`}
                          className={`px-4 py-3 text-center border-b border-gray-200 ${
                            isCurrentYear ? 'bg-brand_accent/10' : ''
                          }`}
                        >
                          <button
                            onClick={() => toggleCell(year, grade.id, isLocked)}
                            disabled={isLocked || !canWritePlan}
                            className={`
                              inline-flex items-center justify-center w-12 h-8 rounded font-medium text-sm transition-all
                              ${isLocked ? 'cursor-not-allowed opacity-60' : canWritePlan ? 'cursor-pointer hover:scale-105' : 'cursor-default'}
                              ${isGT
                                ? 'bg-brand_accent text-brand_primary border border-brand_accent'
                                : 'bg-brand_primary/10 text-brand_primary border-2 border-dashed border-brand_primary/30'
                              }
                            `}
                            title={isLocked ? 'Este nivel es siempre GT' : !canWritePlan ? 'Solo lectura' : `Clic para cambiar a ${isGT ? 'GI' : 'GT'}`}
                          >
                            {genType}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Actions */}
          <div className="p-4 border-t border-gray-200 flex items-center justify-between bg-brand_beige/50">
            <div className="text-sm">
              {hasChanges ? (
                <span className="text-amber-600 font-medium">Tienes cambios sin guardar</span>
              ) : entries.length === 0 ? (
                <span className="text-brand_primary/60">Plan sin guardar: se muestra lo que el sistema aplica hoy</span>
              ) : (
                <span className="text-brand_primary/60">Todos los cambios guardados</span>
              )}
            </div>
            {canWritePlan && (
            <button
              data-testid="migration-plan-save"
              onClick={handleSave}
              disabled={!saveEnabled}
              className={`
                inline-flex items-center px-4 py-2 rounded-lg font-medium text-sm transition-colors
                ${saveEnabled
                  ? 'bg-brand_accent text-brand_primary hover:bg-brand_accent_hover'
                  : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                }
              `}
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Guardar Plan
                </>
              )}
            </button>
            )}
          </div>
        </div>
        {/* Change History */}
        {grades.length > 0 && <div ref={clasicoHistoryPlace} style={{ display: 'contents' }} />}
      </div>
    </MainLayout>
  );
};

export default MigrationPlanPage;
