import React from 'react';
import MainLayout from '@/components/layout/MainLayout';
import { useAssessmentResponseForm } from '@/hooks/useAssessmentResponseForm';
import AssessmentResponseFormClasico from '@/components/assessment-form/AssessmentResponseFormClasico';
import RegistroNuevo from '@/components/assessment-form/nuevo/RegistroNuevo';
import { RegistroCargandoNuevo, RegistroErrorNuevo } from '@/components/assessment-form/nuevo/RegistroEstadosNuevo';
import { modeloDesdeFormulario } from '@/components/assessment-form/nuevo/registroNuevoModelo';
import { useLook } from '@/contexts/LookContext';

// The new look's breadcrumbs in the top bar (redesign, release GC2), labels the menu already has; today's look passes none.
const breadcrumbsNuevo = (template: { name?: string } | null) => [
  { label: 'Gestor de Cambio' },
  { label: 'Mis Registros', href: '/docente/assessments' },
  { label: template?.name || 'Registro' },
];

const AssessmentResponseForm: React.FC = () => {
  // Release GC2: which view draws the registro, from the live look, as Sessions do. The look is not
  // waited for: while it is unknown it counts as today's, and a look that arrives later swaps the view
  // once; the registro's state stays in the hook above both views.
  const { look } = useLook();
  const isNuevo = look === 'nuevo';
  const assessmentForm = useAssessmentResponseForm(look);
  const {
    user,
    loading,
    loadError,
    loadedScope,
    avatarUrl,
    scope,
    draftSession,
    fetchAssessment,
    handleLogout,
  } = assessmentForm;

  if (loadError) {
    if (isNuevo) {
      return (
        <MainLayout
          user={user}
          currentPage="assessments"
          pageTitle=""
          breadcrumbs={breadcrumbsNuevo(assessmentForm.template)}
          isAdmin={false}
          onLogout={handleLogout}
          avatarUrl={avatarUrl}
        >
          <RegistroErrorNuevo loadError={loadError} onRetry={() => void fetchAssessment()} />
        </MainLayout>
      );
    }
    return (
      <div className="max-w-xl mx-auto p-8" role="alert">
        <h1 className="text-xl font-semibold">No pudimos cargar el registro</h1>
        <p className="mt-3">{loadError}</p>
        <p className="mt-2">Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.</p>
        <button data-testid="retry-assessment-load" className="mt-4 px-4 py-2 bg-brand_primary text-white rounded" onClick={() => void fetchAssessment()}>
          Reintentar carga
        </button>
      </div>
    );
  }

  // Loading state
  if (loading || !user || loadedScope !== scope || !draftSession) {
    if (isNuevo) {
      return (
        <MainLayout
          user={user}
          currentPage="assessments"
          pageTitle=""
          breadcrumbs={breadcrumbsNuevo(assessmentForm.template)}
          isAdmin={false}
          onLogout={handleLogout}
          avatarUrl={avatarUrl}
        >
          <RegistroCargandoNuevo />
        </MainLayout>
      );
    }
    return (
      <div className="min-h-screen bg-brand_light flex justify-center items-center">
        <p className="text-xl text-brand_primary">Cargando...</p>
      </div>
    );
  }

  const decisions = assessmentForm.decide();

  if (isNuevo) {
    return (
      <MainLayout
        user={user}
        currentPage="assessments"
        pageTitle=""
        breadcrumbs={breadcrumbsNuevo(assessmentForm.template)}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <RegistroNuevo modelo={modeloDesdeFormulario(assessmentForm, decisions)} />
      </MainLayout>
    );
  }

  return (
    <MainLayout
      user={user}
      currentPage="assessments"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={false}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      <AssessmentResponseFormClasico form={{ ...assessmentForm, ...decisions }} />
    </MainLayout>
  );
};

export default AssessmentResponseForm;
