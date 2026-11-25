import React from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { CampaignFrame, useCampaign } from '../../../../../components/correos/CampaignFrame';
import { CampaignEditor } from '../../../../../components/correos/CampaignEditor';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';

/** The content of one campaign (W1): editable while it is a draft or scheduled, read-only after. Admins only. */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

export default function CorreosCampanaContenido() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error, reload } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="contenido" title="Contenido de la campaña" testId="correos-campana-contenido">
      {(loaded) => <CampaignEditor key={loaded.id} campaign={loaded} onSaved={reload} />}
    </CampaignFrame>
  );
}
