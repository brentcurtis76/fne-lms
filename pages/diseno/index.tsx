import React from 'react';
import VolverAlPanel from '@/components/gestor-nuevo/diseno/VolverAlPanel';
import { returnOrNotFound, type ReturnProps } from '@/lib/diseno/returnToPanel';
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
 * (`diseno_home()` and `diseno_home_more()`, through `readDisenoHomeFull`). An empty home can offer a way back to
 * Mi Panel after a task or assignment ends. This requires a current tie to an active school and a prior
 * participation check. Otherwise the empty home, signed-out visitors and failed reads get "not found".
 */

interface DisenoInicioProps {
  home: DisenoHomeFull;
}

export const getServerSideProps: GetServerSideProps<DisenoInicioProps | ReturnProps> = async (context) => {
  try {
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const client = createPagesServerClient(context);
    const result = await readDisenoHomeFull(client);
    if (result.kind !== 'ok') return { notFound: true };
    if (isHomeEmpty(result.home)) return returnOrNotFound(client, null);
    return { props: { home: result.home } };
  } catch {
    return { notFound: true };
  }
};

export default function DisenoInicioPage(props: DisenoInicioProps | ReturnProps) {
  if ('returnToPanel' in props) return <VolverAlPanel title="No tienes tareas pendientes en Diseño." />;
  const { home } = props;
  return (
    <MainLayout currentPage="diseno-inicio" pageTitle="" breadcrumbs={DISENO_INICIO_CRUMBS}>
      <DisenoInicio home={home} />
    </MainLayout>
  );
}
