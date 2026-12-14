import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import ComunidadTablero, {
  COMUNIDAD_CURRENT_PAGE,
  comunidadCrumbs,
  type ComunidadVista,
} from '../../components/gestor-nuevo/diseno/tableros/ComunidadTablero';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { readComunidadBoard } from '../../lib/diseno/tableros/readers';
import type { ComunidadBoard } from '../../lib/diseno/tableros/shapes';

/**
 * «Diseño 2027 de mi comunidad» (`/diseno/comunidad`, PRD 9 screen 12) and its tab «Informe de mi comunidad»
 * (`/diseno/comunidad?vista=informe`). The board is read on the server with the person's own session
 * (`diseno_community_board`, through the boards' reader): the database decides which communities (switched-on
 * schools only), which courses and which promesas. A person with no community board, anybody signed out or held
 * for a password change, a failed read, an unknown `vista`, and the informe's tab for a person the answer does not
 * let ask it all get the same "not found" as a wrong address.
 */

interface ComunidadPageProps {
  board: ComunidadBoard;
  vista: ComunidadVista;
}

/** `?vista=`: absent is the first tab; anything but the known names is null (not found). */
function parseVista(raw: string | string[] | undefined): ComunidadVista | null {
  if (raw === undefined) return 'cursos';
  if (raw === 'cursos' || raw === 'informe') return raw;
  return null;
}

export const getServerSideProps: GetServerSideProps<ComunidadPageProps> = async (context) => {
  try {
    const vista = parseVista(context.query?.vista);
    if (vista === null) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const result = await readComunidadBoard(createPagesServerClient(context), undefined);
    if (result.kind !== 'ok') return { notFound: true };
    if (vista === 'informe' && !result.answer.comunidades.some((c) => c.puede_pedir_informe)) return { notFound: true };
    return { props: { board: result.answer, vista } };
  } catch {
    return { notFound: true };
  }
};

export default function ComunidadPage({ board, vista }: ComunidadPageProps) {
  return (
    <MainLayout currentPage={COMUNIDAD_CURRENT_PAGE} pageTitle="" breadcrumbs={comunidadCrumbs(board.year, vista)}>
      <ComunidadTablero board={board} vista={vista} />
    </MainLayout>
  );
}
