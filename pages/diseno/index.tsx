import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import DisenoInicio, { DISENO_INICIO_CRUMBS } from '../../components/gestor-nuevo/diseno/DisenoInicio';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { isHomeEmpty, readDisenoHome, type DisenoHome } from '../../lib/diseno/reader';

/**
 * «Diseño 2027» (`/diseno`, release 2): the person's home, «Mis cursos» and «Mi informe 2026». Read on the server
 * through `diseno_home()` with the person's own session. A person with nothing on it (a school that is off, a role
 * lost, no course and no informe), anybody signed out, and a failed read get "not found", like any unknown address
 * of the component.
 */

interface DisenoInicioProps {
  home: DisenoHome;
}

export const getServerSideProps: GetServerSideProps<DisenoInicioProps> = async (context) => {
  try {
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const result = await readDisenoHome(createPagesServerClient(context));
    if (result.kind !== 'ok' || isHomeEmpty(result.home)) return { notFound: true };
    return { props: { home: result.home } };
  } catch {
    return { notFound: true };
  }
};

export default function DisenoInicioPage({ home }: DisenoInicioProps) {
  return (
    <MainLayout currentPage="diseno-inicio" pageTitle="" breadcrumbs={DISENO_INICIO_CRUMBS}>
      <DisenoInicio home={home} />
    </MainLayout>
  );
}
