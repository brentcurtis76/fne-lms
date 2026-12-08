import React, { useState } from 'react';
import type { GetServerSideProps } from 'next';
import { AdminShell } from '../../../../lib/correos-host/shell';
import { PageHeader } from '../../../../components/ui/kit';
import { CorreosNav } from '../../../../components/correos/CorreosNav';
import { CampaignEditor } from '../../../../components/correos/CampaignEditor';
import { correosAdminPage } from '../../../../lib/correos-host/page-guard';
import { pageBrand } from '../../../../lib/correos-host/page-brand';
import { editorBrand, type EditorBrand } from '../../../../components/correos/editor-brand';
import { StartingDesignPicker } from '../../../../components/correos/StartingDesignPicker';
import { designPictureUrls } from '../../../../lib/correos-host/brand';
import type { StartingDesignOptions } from '../../../../lib/correos/designs';
import type { EmailContent } from '../../../../lib/correos/types';

/**
 * A new campaign (W1): the editor with nothing saved yet. The first save creates the draft. Admins only.
 * Release 8, part 8e (D1, D4): the admin first chooses a starting design; the editor then opens with its content
 * («En blanco»: as before). The choice is made once, here; nothing is stored until the first save.
 */

type Props = { brand: EditorBrand | null; designs: StartingDesignOptions | null };

// Release 8: the brand's colours reach the editor as plain values (palette and readable pairs), computed here on
// the server from the host's brand once the page guard let the admin in; nothing of the host goes to the browser.
// The brand comes from `page-brand.ts`, never from `host.ts` (which holds the mailer: `npm run guard:browser`).
// Without them (the base address cannot be resolved) no colour is offered; the server checks colours either way.
export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const guarded = await correosAdminPage(context);
  if (!('props' in guarded)) return guarded;
  let brand: EditorBrand | null = null;
  let designs: StartingDesignOptions | null = null;
  try {
    const site = pageBrand(context.req);
    // Release 8 (8e): the site address and the design pictures' absolute addresses (the brand file names them).
    designs = { baseUrl: site.baseUrl, pictures: designPictureUrls(site.baseUrl) };
    brand = editorBrand(site.brand);
  } catch {
    brand = null;
  }
  return { props: { brand, designs } };
};

export default function CorreosCampanaNueva({ brand = null, designs = null }: Partial<Props>) {
  // null until a design is chosen; then the first content of the editor (`content` null: «En blanco»).
  const [start, setStart] = useState<{ content: EmailContent | null } | null>(null);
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
          {start === null ? (
            <StartingDesignPicker options={designs} onChoose={(content) => setStart({ content })} />
          ) : (
            <CampaignEditor campaign={null} brand={brand} start={start.content} focusFirst />
          )}
        </div>
      </div>
    </AdminShell>
  );
}
