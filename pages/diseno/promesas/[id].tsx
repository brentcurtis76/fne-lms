import React from 'react';
import VolverAlPanel from '@/components/gestor-nuevo/diseno/VolverAlPanel';
import { returnOrNotFound, type ReturnProps } from '@/lib/diseno/returnToPanel';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../../components/layout/MainLayout';
import PromesaPagina from '../../../components/gestor-nuevo/diseno/promesa/PromesaPagina';
import { promesaCrumbsPropias, type EnlacesPropios } from '../../../components/gestor-nuevo/diseno/promesa/textos';
import { useEnlacesPropios } from '../../../components/gestor-nuevo/diseno/promesa/enlacesPropios';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../../lib/api-auth';
import { parseDisenoId, readDisenoPage } from '../../../lib/diseno/reader';
import { readDisenoMenu } from '../../../lib/diseno/inicio/reader';
import { readPromesaView } from '../../../lib/diseno/promesas/readers';
import { readPromesaView as keepView, type PromesaView } from '../../../lib/diseno/promesas/client';

/**
 * One promesa (`/diseno/promesas/<promesa id>`, release 3; PRD 9 screens 7 to 10). The id is checked for its form
 * first; the view is read on the server through `diseno_promesa_view()` with the person's own session, the same
 * reader the view route uses. If the view is denied, a verified former owner may get a neutral return link
 * without any promesa data. Other denials, disabled schools, invalid ids and failed reads get "not found".
 * Release 4: the view's new keys pass through `keepView` only when the database sends them (no value undefined), so
 * the page draws release 4's pieces exactly when the view carries them.
 * Release 4 (R4-U7): two more reads with the person's own session, never deciding who gets the page: whether the
 * course's page (`diseno_page()`, as `/diseno/<id>` reads it) and the home (`diseno_menu()`'s «Diseño 2027», as the
 * sidebar reads it) are the person's. A step of the breadcrumbs whose address is not theirs is plain text; a failed
 * read, or one that has not answered within a short deadline, counts as "not theirs".
 */

/**
 * How long the page waits for each of the two reads of its links (the course, the home). They only decide whether a
 * step of the breadcrumbs is a link, so a read that stalls must not hold the page: past this deadline it counts as
 * "not theirs" (plain text), the safe side.
 */
const PLAZO_ENLACES_MS = 1500;

/** One read of the links, bounded by `PLAZO_ENLACES_MS`: its answer, or null on a timeout, a failure or a throw. */
function aTiempo<T>(leer: () => Promise<T>): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const plazo = setTimeout(() => resolve(null), PLAZO_ENLACES_MS);
    const fin = (valor: T | null) => {
      clearTimeout(plazo);
      resolve(valor);
    };
    try {
      leer().then(fin, () => fin(null));
    } catch {
      fin(null);
    }
  });
}

interface PromesaPageProps {
  view: PromesaView;
  propios: EnlacesPropios;
}

export const getServerSideProps: GetServerSideProps<PromesaPageProps | ReturnProps> = async (context) => {
  try {
    const promesaId = parseDisenoId(context.params?.id);
    if (!promesaId) return { notFound: true };
    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const sessionClient = createPagesServerClient(context);
    const result = await readPromesaView(sessionClient, promesaId);
    if (result.kind === 'not_found') return returnOrNotFound(sessionClient, promesaId);
    if (result.kind !== 'ok') return { notFound: true };
    // The browser's own reading of the answer: only known keys, nothing undefined.
    const view = keepView(result.answer);
    if (!view) return { notFound: true };
    const [curso, menu] = await Promise.all([
      aTiempo(() => readDisenoPage(sessionClient, view.diseno_id)),
      aTiempo(() => readDisenoMenu(sessionClient)),
    ]);
    const propios: EnlacesPropios = { inicio: menu?.diseno === true, curso: curso?.kind === 'ok' };
    return { props: { view, propios } };
  } catch {
    return { notFound: true };
  }
};

export default function PromesaPage(props: PromesaPageProps | ReturnProps) {
  if ('returnToPanel' in props) return <VolverAlPanel title="Ya no puedes ver esta promesa." />;
  return <PromesaDisponible {...props} />;
}

function PromesaDisponible({ view, propios }: PromesaPageProps) {
  const enlaces = useEnlacesPropios(propios, view.promesa_id);
  return (
    <MainLayout currentPage="diseno-curso" pageTitle="" breadcrumbs={promesaCrumbsPropias(view, enlaces)}>
      {/* Keyed by the promesa: moving to another promesa in the browser draws it anew, with its own state. */}
      <PromesaPagina key={view.promesa_id} view={view} inicioPropio={enlaces.inicio} />
    </MainLayout>
  );
}
