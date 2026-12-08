import React from 'react';
import MainLayout from '@/components/layout/MainLayout';
import { useAssessmentResponseForm } from '@/hooks/useAssessmentResponseForm';
import AssessmentResponseFormClasico from '@/components/assessment-form/AssessmentResponseFormClasico';

const AssessmentResponseForm: React.FC = () => {
  const assessmentForm = useAssessmentResponseForm();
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
    return (
      <div className="min-h-screen bg-brand_light flex justify-center items-center">
        <p className="text-xl text-brand_primary">Cargando...</p>
      </div>
    );
  }

  const decisions = assessmentForm.decide();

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
