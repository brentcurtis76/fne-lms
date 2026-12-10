import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import LegadosLista, { LEGADOS_CRUMBS } from '../../components/gestor-nuevo/legados/LegadosLista';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { checkLegadosAccess } from '../../lib/diseno/legados';

/**
 * «Legados» (`/diseno/legados`, Diseño 2027, release 1). The page checks the person itself on the server
 * (`lib/diseno/legados.ts`, the same rule as GET /api/diseno/legados): an FNE admin sees every school with its
 * switch; a consultor sees the assigned schools that are on, without the switch; everybody else, signed out
 * included, gets "not found".
 */

interface LegadosPageProps {
  canSwitch: boolean;
}

export const getServerSideProps: GetServerSideProps<LegadosPageProps> = async (context) => {
  try {
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const serviceClient = createServiceRoleClient();
    // The forced-password rule comes before anything is read for the person: an account held for a password
    // change, or whose state cannot be read, gets "not found" like everybody else who may not open the page.
    const verdict = await getForcedPasswordChangeVerdict(serviceClient, viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const access = await checkLegadosAccess({
      userId: viewer.id,
      sessionClient: createPagesServerClient(context),
      serviceClient,
    });
    if (access.kind === 'none') return { notFound: true };
    return { props: { canSwitch: access.kind === 'admin' } };
  } catch {
    return { notFound: true };
  }
};

export default function LegadosPage({ canSwitch }: LegadosPageProps) {
  return (
    <MainLayout currentPage="diseno-legados" pageTitle="" breadcrumbs={LEGADOS_CRUMBS}>
      <LegadosLista canSwitch={canSwitch} />
    </MainLayout>
  );
}
