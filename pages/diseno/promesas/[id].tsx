import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../../components/layout/MainLayout';
import PromesaPagina from '../../../components/gestor-nuevo/diseno/promesa/PromesaPagina';
import { promesaCrumbs } from '../../../components/gestor-nuevo/diseno/promesa/textos';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../../lib/api-auth';
import { parseDisenoId } from '../../../lib/diseno/reader';
import { readPromesaView } from '../../../lib/diseno/promesas/readers';
import { readPromesaView as keepView, type PromesaView } from '../../../lib/diseno/promesas/client';

/**
 * One promesa (`/diseno/promesas/<promesa id>`, release 3; PRD 9 screens 7 to 10). The id is checked for its form
 * first; the view is read on the server through `diseno_promesa_view()` with the person's own session, the same
 * reader the view route uses, so the page answers exactly whom the route answers. Everybody the database answers
 * nothing to (a draft for anyone but the person a cargo and the collaborators, a person of another school, a school
 * that is off, an unknown id), a malformed id, anybody signed out and a failed read get the same "not found".
 * Release 4: the view's new keys pass through `keepView` only when the database sends them (no value undefined), so
 * the page draws release 4's pieces exactly when the view carries them.
 */

interface PromesaPageProps {
  view: PromesaView;
}

export const getServerSideProps: GetServerSideProps<PromesaPageProps> = async (context) => {
  try {
    const promesaId = parseDisenoId(context.params?.id);
    if (!promesaId) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const result = await readPromesaView(createPagesServerClient(context), promesaId);
    if (result.kind !== 'ok') return { notFound: true };
    // The browser's own reading of the answer: only known keys, nothing undefined.
    const view = keepView(result.answer);
    if (!view) return { notFound: true };
    return { props: { view } };
  } catch {
    return { notFound: true };
  }
};

export default function PromesaPage({ view }: PromesaPageProps) {
  return (
    <MainLayout currentPage="diseno-curso" pageTitle="" breadcrumbs={promesaCrumbs(view)}>
      {/* Keyed by the promesa: moving to another promesa in the browser draws it anew, with its own state. */}
      <PromesaPagina key={view.promesa_id} view={view} />
    </MainLayout>
  );
}
