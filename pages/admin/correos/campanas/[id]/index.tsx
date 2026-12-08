import React from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { CampaignFrame, useCampaign } from '../../../../../components/correos/CampaignFrame';
import { CampaignEditor } from '../../../../../components/correos/CampaignEditor';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';
import { pageBrand } from '../../../../../lib/correos-host/page-brand';
import { editorBrand, type EditorBrand } from '../../../../../components/correos/editor-brand';
import type { TestViewer } from '../../../../../components/correos/TestAddress';

/** The content of one campaign (W1): editable while it is a draft or scheduled, read-only after. Admins only. */

type Props = { brand: EditorBrand | null; viewer: TestViewer };

// Release 8: the brand's colours reach the editor as plain values (palette and readable pairs), computed here on
// the server from the host's brand once the page guard let the admin in; nothing of the host goes to the browser.
// The brand comes from `page-brand.ts`, never from `host.ts` (which holds the mailer: `npm run guard:browser`).
// Without them (the base address cannot be resolved) no colour is offered; the server checks colours either way.
// Release 10: the signed-in admin's own id and address, for «Guardar y enviar prueba» and its address field.
export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const guarded = await correosAdminPage(context, {}, { viewer: true });
  if (!('props' in guarded)) return guarded;
  const { viewer } = await guarded.props;
  let brand: EditorBrand | null = null;
  try {
    brand = editorBrand(pageBrand(context.req).brand);
  } catch {
    brand = null;
  }
  return { props: { brand, viewer } };
};

export default function CorreosCampanaContenido({ brand = null, viewer }: Partial<Props>) {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error, reload } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="contenido" title="Contenido de la campaña" testId="correos-campana-contenido" wide>
      {(loaded) => <CampaignEditor key={loaded.id} campaign={loaded} onSaved={reload} brand={brand} viewer={viewer ?? null} />}
    </CampaignFrame>
  );
}
