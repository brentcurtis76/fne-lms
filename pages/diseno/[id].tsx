import React from 'react';
import VolverAlPanel from '@/components/gestor-nuevo/diseno/VolverAlPanel';
import { returnOrNotFound, type ReturnProps } from '@/lib/diseno/returnToPanel';
import type { GetServerSideProps } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import CursoLegado, { disenoCrumbs } from '../../components/gestor-nuevo/diseno/CursoLegado';
import {
  cursoPromesas,
  parseVista,
  type CursoPromesa,
  type CursoVista,
} from '../../components/gestor-nuevo/diseno/curso/textos';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { parseDisenoId, readDisenoPage, type DisenoPage } from '../../lib/diseno/reader';
import { readDisenoPeople } from '../../lib/diseno/colaboracion/readers';
import { readPromesasOf } from '../../lib/diseno/promesas/readers';

/**
 * One course's diseño (`/diseno/<diseño id>`, PRD 9 screen 2) with its tabs as addresses: «Promesas» (no `vista`, or
 * `?vista=promesas`), «Legado» (`?vista=legado`) and «Ruta» (`?vista=ruta`). The id and the tab are checked for
 * their form first; the page is read on the server through `diseno_page()` with the person's own session, exactly
 * as in release 2. A verified former owner may get a neutral return link on a denied read. Other denials,
 * disabled schools, invalid ids or tabs and failed reads get "not found".
 *
 * Once the page is allowed, two more reads, both with the person's own session and never deciding who gets the page:
 *   - whether the person is the person a cargo: `can_manage` of `diseno_people()` (the database's own
 *     `diseno_is_a_cargo_for`), through the people's reader; a failed or refused read means "not a cargo";
 *   - on the tab «Promesas» only, the promesas the person may read: `diseno_promesas_of()` through the promesas'
 *     reader; a failed or refused read is an empty list.
 */

interface DisenoCursoProps {
  page: DisenoPage;
  vista: CursoVista;
  isACargo: boolean;
  callerPersonId: string;
  promesas: CursoPromesa[] | null;
}

async function learnIsACargo(sessionClient: SupabaseClient, disenoId: string): Promise<boolean> {
  const people = await readDisenoPeople(sessionClient, disenoId);
  return people.kind === 'ok' && people.answer.diseno_id === disenoId && people.answer.can_manage === true;
}

async function readPromesas(sessionClient: SupabaseClient, disenoId: string): Promise<CursoPromesa[]> {
  const list = await readPromesasOf(sessionClient, disenoId);
  if (list.kind !== 'ok' || list.answer.diseno_id !== disenoId) return [];
  return cursoPromesas(list.answer.promesas);
}

export const getServerSideProps: GetServerSideProps<DisenoCursoProps | ReturnProps> = async (context) => {
  try {
    const disenoId = parseDisenoId(context.params?.id);
    if (!disenoId) return { notFound: true };
    const vista = parseVista(context.query?.vista);
    if (vista === null) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const sessionClient = createPagesServerClient(context);
    const result = await readDisenoPage(sessionClient, disenoId);
    if (result.kind === 'none') return returnOrNotFound(sessionClient, disenoId);
    if (result.kind !== 'ok') return { notFound: true };
    const [isACargo, promesas] = await Promise.all([
      learnIsACargo(sessionClient, disenoId).catch(() => false),
      vista === 'promesas' ? readPromesas(sessionClient, disenoId).catch((): CursoPromesa[] => []) : Promise.resolve(null),
    ]);
    return { props: { page: result.page, vista, isACargo, callerPersonId: viewer.id, promesas } };
  } catch {
    return { notFound: true };
  }
};

export default function DisenoCursoPage(props: DisenoCursoProps | ReturnProps) {
  if ('returnToPanel' in props) return <VolverAlPanel title="Ya no puedes ver este diseño." />;
  const { page, vista, isACargo, callerPersonId, promesas } = props;
  return (
    <MainLayout currentPage="diseno-curso" pageTitle="" breadcrumbs={disenoCrumbs(page)}>
      <CursoLegado page={page} vista={vista} isACargo={isACargo} callerPersonId={callerPersonId} promesas={promesas} />
    </MainLayout>
  );
}
