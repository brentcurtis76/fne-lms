import React from 'react';
import Link from 'next/link';
import MainLayout from '@/components/layout/MainLayout';
import { useDirectivoResults } from '@/hooks/useDirectivoResults';
import {
  DirectivoResultsChooserClasico,
  DirectivoResultsClasico,
} from '@/components/directivo-results/DirectivoResultsClasico';

const DirectivoDashboard: React.FC = () => {
  const directivoResults = useDirectivoResults();
  const { user, loading, avatarUrl, choosesSchool, selectedSchoolId, handleLogout, decide } = directivoResults;

  // Loading state
  if (loading || !user) {
    return (
      <div className="min-h-screen bg-brand_beige flex justify-center items-center">
        <p className="text-xl text-brand_blue">Cargando...</p>
      </div>
    );
  }

  // School picker for admins and consultores (as on the Plan de Migración page)
  if (choosesSchool && !selectedSchoolId) {
    return (
      <MainLayout
        user={user}
        currentPage="assessments-dashboard"
        pageTitle=""
        breadcrumbs={[]}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        <DirectivoResultsChooserClasico directivoResults={directivoResults} />
      </MainLayout>
    );
  }

  const decided = decide();

  return (
    <MainLayout
      user={user}
      currentPage="assessments-dashboard"
      pageTitle=""
      breadcrumbs={[]}
      isAdmin={false}
      onLogout={handleLogout}
      avatarUrl={avatarUrl}
    >
      <DirectivoResultsClasico directivoResults={{ ...directivoResults, ...decided }} />
    </MainLayout>
  );
};

export default DirectivoDashboard;
