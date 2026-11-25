import React from 'react';
import type { GetServerSideProps } from 'next';
import MainLayout from '../../../../components/layout/MainLayout';
import { PageHeader } from '../../../../components/ui/kit';
import { CorreosNav } from '../../../../components/correos/CorreosNav';
import { CampaignEditor } from '../../../../components/correos/CampaignEditor';
import { correosAdminPage } from '../../../../lib/correos-host/page-guard';

/** A new campaign (W1): the editor with nothing saved yet. The first save creates the draft. Admins only. */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

export default function CorreosCampanaNueva() {
  return (
    <MainLayout
      currentPage="admin"
      pageTitle="Nueva campaña"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos', href: '/admin/correos/campanas' }, { label: 'Nueva campaña' }]}
    >
      <div data-testid="correos-campana-nueva" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos · Campaña"
          title="Nueva campaña"
          description="Escribe el asunto y el contenido. Guardar no envía nada: las listas y el envío vienen después."
        />
        <CorreosNav current="campanas" />
        <div className="mt-6">
          <CampaignEditor campaign={null} />
        </div>
      </div>
    </MainLayout>
  );
}
