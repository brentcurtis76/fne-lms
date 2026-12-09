import React from 'react';
import Link from 'next/link';
import MainLayout from '@/components/layout/MainLayout';
import { useDirectivoResults } from '@/hooks/useDirectivoResults';
import {
  DirectivoResultsChooserClasico,
  DirectivoResultsClasico,
} from '@/components/directivo-results/DirectivoResultsClasico';
import { DirectivoResultsNuevo } from '@/components/directivo-results/nuevo/DirectivoResultsNuevo';
import { DirectivoResultsChooserNuevo } from '@/components/directivo-results/nuevo/DirectivoResultsChooserNuevo';
import { ResultadosCargandoNuevo, ResultadosSinPermisoNuevo } from '@/components/directivo-results/nuevo/ResultadosEstadosNuevo';
import { useLook } from '@/contexts/LookContext';

// The new look's breadcrumbs in the top bar (redesign, release GC2): labels the menu already has. Today's look keeps `[]`.
const BREADCRUMBS_NUEVO = [{ label: 'Gestor de Cambio' }, { label: 'Panel de Resultados' }];

const DirectivoDashboard: React.FC = () => {
  const look = useLook().look;
  const directivoResults = useDirectivoResults(look);
  const { user, loading, avatarUrl, choosesSchool, selectedSchoolId, handleLogout, decide } = directivoResults;
  // Redesign, release GC2: which view draws the panel. Today's look draws exactly today's page. The look is not
  // waited for (unknown = today's); a look that arrives later swaps the view once, and the panel's state stays in
  // the hook above both views. The new look draws its loading inside the frame and, while «Actualizar» runs,
  // keeps the panel in place, dimmed.
  const isNuevo = look === 'nuevo';
  const { refreshing, deniedInPlace } = directivoResults;

  if (isNuevo) {
    const frame = (children: React.ReactNode) => (
      <MainLayout
        user={user}
        currentPage="assessments-dashboard"
        pageTitle=""
        breadcrumbs={BREADCRUMBS_NUEVO}
        isAdmin={false}
        onLogout={handleLogout}
        avatarUrl={avatarUrl}
      >
        {children}
      </MainLayout>
    );
    if (deniedInPlace) return frame(<ResultadosSinPermisoNuevo />);
    if ((loading || !user) && !(refreshing && user)) return frame(<ResultadosCargandoNuevo />);
    if (choosesSchool && !selectedSchoolId) return frame(<DirectivoResultsChooserNuevo directivoResults={directivoResults} />);
    return frame(<DirectivoResultsNuevo directivoResults={{ ...directivoResults, ...decide() }} />);
  }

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
