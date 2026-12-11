import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import DisenoInicio, { DISENO_INICIO_CRUMBS } from '../../components/gestor-nuevo/diseno/DisenoInicio';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { isHomeEmpty } from '../../lib/diseno/reader';
import { readDisenoHomeFull } from '../../lib/diseno/inicio/reader';
import type { DisenoHomeFull } from '../../lib/diseno/inicio/shapes';

/**
 * «Diseño 2027» (`/diseno`): the person's home. Release 2: «Mis cursos» and «Mi informe 2026»; release 3 adds
 * «Esperan tu respuesta», the cards' extras and «Donde colaboro». Read on the server with the person's own session
 * (`diseno_home()` and `diseno_home_more()`, through `readDisenoHomeFull`). A person with nothing on it (a school
 * that is off, a role lost, no course, no informe, nothing waiting, no diseño they collaborate in), anybody signed
 * out, and a failed read get "not found", like any unknown address of the component.
 */

interface DisenoInicioProps {
  home: DisenoHomeFull;
}

export const getServerSideProps: GetServerSideProps<DisenoInicioProps> = async (context) => {
  try {
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const result = await readDisenoHomeFull(createPagesServerClient(context));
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
