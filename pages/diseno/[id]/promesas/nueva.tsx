import React from 'react';
import VolverAlPanel from '@/components/gestor-nuevo/diseno/VolverAlPanel';
import { returnOrNotFound, type ReturnProps } from '@/lib/diseno/returnToPanel';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../../../components/layout/MainLayout';
import FormularioPromesa from '../../../../components/gestor-nuevo/diseno/formulario/FormularioPromesa';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../../../lib/api-auth';
import { parseDisenoId, readDisenoPage, type DisenoLegado } from '../../../../lib/diseno/reader';
import { readPromesaForm, readPromesaView } from '../../../../lib/diseno/promesas/readers';
import { readFormData, readFormView, type FormView, type PromesaFormData } from '../../../../lib/diseno/promesas/formClient';
import { subjectShortLabel } from '../../../../lib/diseno/shared';

/**
 * «Diseño 2027», release 3: writing a promesa (`/diseno/<diseño id>/promesas/nueva`, PRD 9 screen 5). With
 * `?promesa=<id>` it edits that promesa while it is a draft («Borrador») or returned («Devuelta»); with
 * `?practica=<key>` the práctica comes chosen (the tab «Ruta» links here so).
 *
 * Read on the server with the person's own session: `diseno_promesa_form` first, which answers the person a cargo
 * of the diseño only (anybody else, a wrong id, a school switched off: nothing), then `diseno_page` (the year, the
 * course and its legado, which the form shows beside it) and, when editing, `diseno_promesa_view`. A verified former
 * owner may get a neutral return link when the form is denied. Other denials, disabled schools, invalid ids,
 * signed-out visits and failed reads get "not found". A promesa of
 * this diseño in any other state, or one the person may read but not edit, sends the person to its own page.
 */

interface NuevaPromesaProps {
  disenoId: string;
  year: number;
  subjectKind: 'course' | 'via';
  subjectLabel: string;
  form: PromesaFormData;
  view: FormView | null;
  practicaInicial: string | null;
  legado: DisenoLegado | null;
}

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
const EDITABLE: readonly string[] = ['borrador', 'devuelta'];

export const getServerSideProps: GetServerSideProps<NuevaPromesaProps | ReturnProps> = async (context) => {
  try {
    const disenoId = parseDisenoId(context.params?.id);
    if (!disenoId) return { notFound: true };
    const promesaParam = first(context.query?.promesa);
    const promesaId = promesaParam === undefined ? null : parseDisenoId(promesaParam);
    if (promesaParam !== undefined && !promesaId) return { notFound: true };

    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const verdict = await getForcedPasswordChangeVerdict(createServiceRoleClient(), viewer.id);
    if (verdict !== 'allowed') return { notFound: true };

    const session = createPagesServerClient(context);
    const formRead = await readPromesaForm(session, disenoId);
    if (formRead.kind === 'not_found') return returnOrNotFound(session, disenoId);
    if (formRead.kind !== 'ok') return { notFound: true };
    const form = readFormData(formRead.answer);
    if (!form || form.diseno_id !== disenoId) return { notFound: true };

    const pageRead = await readDisenoPage(session, disenoId);
    if (pageRead.kind !== 'ok') return { notFound: true };
    const page = pageRead.page;

    let view: FormView | null = null;
    if (promesaId) {
      const viewRead = await readPromesaView(session, promesaId);
      if (viewRead.kind !== 'ok') return { notFound: true };
      view = readFormView(viewRead.answer);
      if (!view || view.diseno_id !== disenoId) return { notFound: true };
      if (!view.is_realizador || !view.puede_editar || !EDITABLE.includes(view.state)) {
        return { redirect: { destination: `/diseno/promesas/${encodeURIComponent(view.promesa_id)}`, permanent: false } };
      }
    }

    const practica = first(context.query?.practica);
    return {
      props: {
        disenoId,
        year: page.year,
        subjectKind: page.subjectKind,
        subjectLabel: page.subjectLabel,
        form,
        view,
        practicaInicial: !view && practica && practica.length <= 200 ? practica : null,
        legado: page.legado ?? null,
      },
    };
  } catch {
    return { notFound: true };
  }
};

function nuevaCrumbs(props: Pick<NuevaPromesaProps, 'disenoId' | 'year' | 'subjectKind' | 'subjectLabel'>) {
  return [
    { label: `Diseño ${props.year}`, href: '/diseno' },
    { label: subjectShortLabel(props.subjectLabel, props.subjectKind), href: `/diseno/${encodeURIComponent(props.disenoId)}` },
    { label: 'Nueva promesa' },
  ];
}

export default function NuevaPromesaPage(props: NuevaPromesaProps | ReturnProps) {
  if ('returnToPanel' in props) return <VolverAlPanel title="Ya no puedes editar este diseño." />;
  return (
    <MainLayout currentPage="diseno-curso" pageTitle="" breadcrumbs={nuevaCrumbs(props)}>
      <FormularioPromesa key={`${props.disenoId}:${props.view?.promesa_id ?? 'nueva'}:${props.practicaInicial ?? ''}`} {...props} />
    </MainLayout>
  );
}
