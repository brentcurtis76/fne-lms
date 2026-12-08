import React, { useEffect, useRef, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { Button, LoadingBlock, Notice } from '../../../../../components/ui/kit';
import { callApi, failureText } from '../../../../../components/correos/api';
import { CampaignFrame, campaignApi, ResultNotice, useCampaign, type CampaignDetail } from '../../../../../components/correos/CampaignFrame';
import { refusalMessages } from '../../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';

/**
 * The preview of one campaign (W2), drawn by the route with the same renderer the sending uses, inside a frame
 * that cannot run scripts, at desktop and phone width; and «Enviarme una prueba» (W3), which goes only to the
 * signed-in admin's own address. Admins only.
 *
 * Release 4 (A6): for an A/B campaign a choice «Versión A» / «Versión B»; the preview (`?version=B`) and the test
 * (`{ version: 'B' }`) follow it, and the confirmation says which version went. Without A/B: as in release 3.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

const WIDTHS = {
  escritorio: { label: 'Computador', px: 600 },
  telefono: { label: 'Teléfono', px: 375 },
} as const;
type WidthKey = keyof typeof WIDTHS;

type Outcome = { tone: 'success' | 'error' | 'warning'; title: string; text: string; n: number };
type Version = 'A' | 'B';

function Preview({ campaign }: { campaign: CampaignDetail }) {
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [loadError, setLoadError] = useState<string[] | null>(null);
  const [width, setWidth] = useState<WidthKey>('escritorio');
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const counter = useRef(0);
  const abOn = campaign.abtestOn === true;
  const [version, setVersion] = useState<Version>('A');

  useEffect(() => {
    let alive = true;
    setPreview(null);
    setLoadError(null);
    const url = abOn && version === 'B' ? `${campaignApi(campaign.id, 'vista-previa')}?version=B` : campaignApi(campaign.id, 'vista-previa');
    callApi<{ subject: string; html: string }>(url).then((answer) => {
      if (!alive) return;
      if (answer.status === 200 && answer.body && typeof answer.body.html === 'string') setPreview({ subject: answer.body.subject, html: answer.body.html });
      else setLoadError(answer.status === 422 ? refusalMessages(answer.body) : [failureText(answer)]);
    });
    return () => {
      alive = false;
    };
  }, [campaign.id, abOn, version]);

  const sendTest = async () => {
    const sent: Version = abOn ? version : 'A';
    setSending(true);
    setOutcome(null);
    const answer = await callApi<{ status?: string; to?: string }>(
      campaignApi(campaign.id, 'prueba'),
      abOn ? { method: 'POST', body: { version: sent } } : { method: 'POST' }
    );
    setSending(false);
    counter.current += 1;
    if (answer.status === 200 && answer.body?.status === 'sent') {
      const where = `solo a tu dirección${answer.body.to ? `, ${answer.body.to}` : ''}`;
      setOutcome({
        tone: 'success',
        title: abOn ? `Prueba de la versión ${sent} enviada.` : 'Prueba enviada.',
        text: abOn ? `Enviamos la versión ${sent} ${where}. Revisa tu bandeja de entrada.` : `La enviamos ${where}. Revisa tu bandeja de entrada.`,
        n: counter.current,
      });
    } else {
      setOutcome({
        tone: answer.status === 503 ? 'warning' : 'error',
        title: abOn ? `No se envió la prueba de la versión ${sent}.` : 'No se envió la prueba.',
        text: failureText(answer),
        n: counter.current,
      });
    }
  };

  const frameWidth = WIDTHS[width].px;
  return (
    <div className="flex flex-col gap-4">
      {abOn ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Versión que se muestra y se prueba" data-testid="correos-campana-version">
          {(['A', 'B'] as Version[]).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={version === key ? 'default' : 'quiet'}
              aria-pressed={version === key}
              disabled={sending}
              onClick={() => {
                setVersion(key);
                setOutcome(null);
              }}
              data-testid={`correos-campana-version-${key.toLowerCase()}`}
            >
              Versión {key}
            </Button>
          ))}
          <span className="text-sm text-gray-600">La vista previa y la prueba son de la versión {version}.</span>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <div>
          <Button variant="primary" loading={sending} onClick={sendTest} disabled={!preview} data-testid="correos-campana-prueba">
            {abOn ? `Enviarme una prueba de la versión ${version}` : 'Enviarme una prueba'}
          </Button>
        </div>
        <p className="text-sm text-gray-600">
          La prueba llega solo a tu propia dirección, con «[PRUEBA]» en el asunto. No cuenta para el límite diario ni cambia la campaña.
        </p>
      </div>
      {outcome ? (
        <ResultNotice key={outcome.n} tone={outcome.tone} title={outcome.title} testId="correos-campana-prueba-resultado">
          {outcome.text}
        </ResultNotice>
      ) : null}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ancho de la vista previa">
        {(Object.keys(WIDTHS) as WidthKey[]).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={width === key ? 'default' : 'quiet'}
            aria-pressed={width === key}
            onClick={() => setWidth(key)}
            data-testid={`correos-campana-ancho-${key}`}
          >
            {WIDTHS[key].label}
          </Button>
        ))}
        <span className="text-sm text-gray-600">{frameWidth} px</span>
      </div>

      {preview ? (
        <p className="text-sm text-gray-700">
          <span className="font-semibold">Asunto:</span> <span data-testid="correos-campana-preview-asunto">{preview.subject}</span>
        </p>
      ) : null}

      <div className="overflow-x-auto">
        {loadError ? (
          <Notice tone="error" title="No se pudo mostrar el correo.">
            {loadError.length > 1 ? (
              <ul className="list-disc pl-5">
                {loadError.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : (
              loadError[0] ?? 'Vuelve a cargar la página en un momento.'
            )}
          </Notice>
        ) : preview ? (
          <iframe
            title={`Vista previa del correo «${preview.subject}»`}
            srcDoc={preview.html}
            sandbox=""
            data-testid="correos-campana-marco"
            className="border border-gray-200 bg-white nuevo:border-brand_primary/[0.24]"
            style={{ width: `${frameWidth}px`, maxWidth: '100%', height: '900px' }}
          />
        ) : (
          <LoadingBlock label="Dibujando la vista previa" />
        )}
      </div>
    </div>
  );
}

export default function CorreosCampanaVistaPrevia() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="vista-previa" title="Vista previa de la campaña" testId="correos-campana-vista-previa">
      {(loaded) => <Preview campaign={loaded} />}
    </CampaignFrame>
  );
}
