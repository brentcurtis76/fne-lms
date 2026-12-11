import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../../components/layout/MainLayout';
import LegadosColegio, { legadosColegioCrumbs } from '../../../components/gestor-nuevo/legados/LegadosColegio';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../../lib/api-auth';
import {
  checkLegadosAccess,
  readLegadosSchool,
  readSchoolName,
  type LegadosSchoolAnswer,
} from '../../../lib/diseno/legados';
import { parseSchoolId } from '../../../lib/diseno/switch';

/**
 * «Legados» of one school (`/diseno/legados/<school id>`, Diseño 2027, release 2). `/diseno/legados` stays the
 * list of schools, exactly as in release 1; each school that is on leads here.
 *
 * Who reaches it: an FNE admin, or a consultor assigned to the school, while the school is switched on — the rule
 * of «Legados» (`checkLegadosAccess`) and then `diseno_legados_school` with the person's own session, which
 * decides again. Everybody else, a school that is off or unknown, a malformed id, anybody signed out or held for a
 * password change, and a failed read get the same "not found".
 */

interface LegadosColegioPageProps {
  schoolId: number;
  schoolName: string;
  canWithdraw: boolean;
  initial: LegadosSchoolAnswer;
}

export const getServerSideProps: GetServerSideProps<LegadosColegioPageProps> = async (context) => {
  try {
    const schoolId = parseSchoolId(context.params?.schoolId);
    if (schoolId === null) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const serviceClient = createServiceRoleClient();
    // The forced-password rule comes before anything is read for the person.
    const verdict = await getForcedPasswordChangeVerdict(serviceClient, viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const sessionClient = createPagesServerClient(context);
    const access = await checkLegadosAccess({ userId: viewer.id, sessionClient, serviceClient });
    if (access.kind === 'none') return { notFound: true };
    if (access.kind === 'consultor' && !access.schoolIds.includes(schoolId)) return { notFound: true };
    const result = await readLegadosSchool(sessionClient, schoolId);
    if (result.kind !== 'ok') return { notFound: true };
    const schoolName = await readSchoolName(serviceClient, schoolId);
    if (schoolName === null) return { notFound: true };
    return { props: { schoolId, schoolName, canWithdraw: access.kind === 'admin', initial: result.answer } };
  } catch {
    return { notFound: true };
  }
};

export default function LegadosColegioPage({ schoolId, schoolName, canWithdraw, initial }: LegadosColegioPageProps) {
  return (
    <MainLayout currentPage="diseno-legados" pageTitle="" breadcrumbs={legadosColegioCrumbs(schoolName)}>
      <LegadosColegio schoolId={schoolId} schoolName={schoolName} canWithdraw={canWithdraw} initial={initial} />
    </MainLayout>
  );
}
