import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import CursoLegado, { disenoCrumbs } from '../../components/gestor-nuevo/diseno/CursoLegado';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { parseDisenoId, readDisenoPage, type DisenoPage } from '../../lib/diseno/reader';

/**
 * One course's diseño (`/diseno/<diseño id>`, release 2), with its one tab «Legado». The id is checked for its
 * form first; the page is read on the server through `diseno_page()` with the person's own session. Everybody
 * the database answers nothing to (not a reader of this legado, a school that is off, a role lost, an unknown
 * id), a malformed id, anybody signed out and a failed read get the same "not found".
 */

interface DisenoCursoProps {
  page: DisenoPage;
}

export const getServerSideProps: GetServerSideProps<DisenoCursoProps> = async (context) => {
  try {
    const disenoId = parseDisenoId(context.params?.id);
    if (!disenoId) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const result = await readDisenoPage(createPagesServerClient(context), disenoId);
    if (result.kind !== 'ok') return { notFound: true };
    return { props: { page: result.page } };
  } catch {
    return { notFound: true };
  }
};

export default function DisenoCursoPage({ page }: DisenoCursoProps) {
  return (
    <MainLayout currentPage="diseno-curso" pageTitle="" breadcrumbs={disenoCrumbs(page)}>
      <CursoLegado page={page} />
    </MainLayout>
  );
}
