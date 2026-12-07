import React from 'react';
import type { GetServerSideProps, NextApiRequest } from 'next';
import { AdminShell } from '../../../../lib/correos-host/shell';
import { PageHeader } from '../../../../components/ui/kit';
import { CorreosNav } from '../../../../components/correos/CorreosNav';
import { CampaignEditor } from '../../../../components/correos/CampaignEditor';
import { correosAdminPage } from '../../../../lib/correos-host/page-guard';
import { buildCampaignHost } from '../../../../lib/correos-host/host';
import { editorBrand, type EditorBrand } from '../../../../components/correos/editor-brand';

/** A new campaign (W1): the editor with nothing saved yet. The first save creates the draft. Admins only. */

type Props = { brand: EditorBrand | null };

// Release 8: the brand's colours reach the editor as plain values (palette and readable pairs), computed here on
// the server from the host's brand once the page guard let the admin in; nothing of the host goes to the browser.
// Without them (the base address cannot be resolved) no colour is offered; the server checks colours either way.
export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const guarded = await correosAdminPage(context);
  if (!('props' in guarded)) return guarded;
  let brand: EditorBrand | null = null;
  try {
    brand = editorBrand(buildCampaignHost(context.req as unknown as NextApiRequest).brand);
  } catch {
    brand = null;
  }
  return { props: { brand } };
};

export default function CorreosCampanaNueva({ brand = null }: Partial<Props>) {
  return (
    <AdminShell
      currentPage="admin"
      pageTitle="Nueva campaña"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos', href: '/admin/correos/campanas' }, { label: 'Nueva campaña' }]}
    >
      <div data-testid="correos-campana-nueva" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos · Campaña"
          title="Nueva campaña"
          description="Escribe el asunto y el contenido. Guardar no envía nada: las listas y el envío vienen después."
        />
        <CorreosNav current="campanas" />
        <div className="mt-6">
          <CampaignEditor campaign={null} brand={brand} />
        </div>
      </div>
    </AdminShell>
  );
}
