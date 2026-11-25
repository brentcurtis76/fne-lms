import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { Button, Card, CardBody, LoadingBlock, Notice, useConfirm } from '../../../../../components/ui/kit';
import { callApi, failureText } from '../../../../../components/correos/api';
import { CampaignFrame, campaignApi, ResultNotice, useCampaign, type CampaignDetail } from '../../../../../components/correos/CampaignFrame';
import {
  countPeople,
  formatChileDateTime,
  formatWhole,
  PROGRESS_REFRESH_MS,
  progressRows,
  shouldRefresh,
  stateWord,
  UNKNOWN_EXPLANATION,
  type CampaignReport,
} from '../../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';

/**
 * Progress of one campaign (S12): sent, waiting, skipped, failed, how many went today and the daily limit, every
 * number straight from the report route, refreshed on the page's own timer (every 12 seconds, stopped while the
 * page is hidden or once the campaign is finished). «Detener el resto» (S8) asks first and says it is final. A
 * scheduled campaign shows its time and «Cancelar programación» (S9). Admins only.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

type Outcome = { tone: 'success' | 'error' | 'neutral'; title: string; text: string; n: number };

function Progress({ campaign, reload }: { campaign: CampaignDetail; reload: () => Promise<CampaignDetail | null> }) {
  const [report, setReport] = useState<CampaignReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const counter = useRef(0);
  const { confirm, confirmDialog } = useConfirm('correos-progreso-confirmar');

  const show = (next: Omit<Outcome, 'n'>) => {
    counter.current += 1;
    setOutcome({ ...next, n: counter.current });
  };

  const load = useCallback(async () => {
    const answer = await callApi<{ report: CampaignReport }>(campaignApi(campaign.id, 'informe'));
    if (answer.status === 200 && answer.body?.report) {
      setReport(answer.body.report);
      setError(null);
      return answer.body.report;
    }
    setError(failureText(answer));
    return null;
  }, [campaign.id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === 'hidden');
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const state = report?.state ?? campaign.state;
  useEffect(() => {
    if (!shouldRefresh(state, hidden)) return;
    const timer = window.setInterval(async () => {
      const next = await load();
      if (next && next.state !== campaign.state) reload();
    }, PROGRESS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [state, hidden, load, reload, campaign.state]);

  const stop = async () => {
    const waiting = report?.counts.waiting ?? 0;
    const yes = await confirm({
      title: '¿Detener el resto de esta campaña?',
      message: `Es definitivo y no se puede deshacer: ${countPeople(waiting)} que todavía esperan no recibirán este correo, y la campaña no se puede volver a enviar. Lo que ya salió no se recupera.`,
      confirmLabel: 'Detener el resto',
      tone: 'danger',
    });
    if (!yes) return;
    setBusy(true);
    const answer = await callApi<{ ok?: boolean; cancelled?: number; in_flight?: number }>(campaignApi(campaign.id, 'detener'), { method: 'POST' });
    setBusy(false);
    if (answer.status === 200 && answer.body?.ok) {
      const cancelled = typeof answer.body.cancelled === 'number' ? answer.body.cancelled : 0;
      show({ tone: 'success', title: 'Envío detenido.', text: `${countPeople(cancelled)} no recibirán este correo.` });
    } else show({ tone: 'error', title: 'No se detuvo.', text: failureText(answer) });
    await load();
    reload();
  };

  const cancel = async () => {
    const yes = await confirm({
      title: '¿Cancelar la programación?',
      message: 'Es definitivo: esta campaña no se enviará nunca. Si quieres enviarla más adelante, tendrás que escribir una campaña nueva.',
      confirmLabel: 'Cancelar programación',
      cancelLabel: 'Volver',
      tone: 'danger',
    });
    if (!yes) return;
    setBusy(true);
    const answer = await callApi<{ ok?: boolean }>(campaignApi(campaign.id, 'cancelar'), { method: 'POST' });
    setBusy(false);
    if (answer.status === 200 && answer.body?.ok) show({ tone: 'success', title: 'Programación cancelada.', text: 'Esta campaña no se enviará.' });
    else show({ tone: 'error', title: 'No se canceló.', text: failureText(answer) });
    await load();
    reload();
  };

  return (
    <div className="flex flex-col gap-6">
      {outcome ? (
        <ResultNotice key={outcome.n} tone={outcome.tone} title={outcome.title} testId="correos-progreso-resultado">
          {outcome.text}
        </ResultNotice>
      ) : null}
      {error ? (
        <Notice tone="error" title="No se pudo leer el progreso.">
          {error}
        </Notice>
      ) : null}
      {!report ? (
        error ? null : <LoadingBlock label="Cargando el progreso" />
      ) : state === 'scheduled' ? (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <p className="text-lg font-semibold text-brand_primary" data-testid="correos-progreso-programada">
              Programada para el {formatChileDateTime(report.scheduled_at)} (hora de Chile).
            </p>
            <p className="text-sm text-gray-600">Empieza sola a esa hora, en no más de dos minutos. Quién la recibe se fija en ese momento.</p>
            <div>
              <Button variant="danger" loading={busy} onClick={cancel} data-testid="correos-progreso-cancelar">
                Cancelar programación
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardBody className="flex flex-col gap-4">
              <p className="text-sm text-gray-700">
                Estado: <span className="font-semibold" data-testid="correos-progreso-estado">{stateWord(report.state, report.cancel_reason)}</span>
                {report.send_started_at ? <> · empezó el {formatChileDateTime(report.send_started_at)}</> : null}
                {' · '}
                {countPeople(report.counts.people)} en total
              </p>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="correos-progreso-numeros">
                {progressRows(report.counts).map((row) => (
                  <div key={row.key} className="flex flex-col border border-gray-200 p-3 nuevo:border-brand_primary/[0.12]">
                    <dt className="text-sm text-gray-600">{row.label}</dt>
                    <dd className="text-2xl font-semibold text-brand_primary" data-testid={`correos-progreso-${row.key}`}>
                      {formatWhole(row.count)}
                    </dd>
                  </div>
                ))}
              </dl>
              {report.counts.unknown > 0 ? <p className="text-sm text-gray-600">Resultado desconocido: {UNKNOWN_EXPLANATION}</p> : null}
              <p className="text-sm text-gray-700" data-testid="correos-progreso-hoy">
                Hoy (día de Chile) salieron {formatWhole(report.went_today)} correos de campañas, de un límite diario de {formatWhole(report.daily_limit)}.
                De esta campaña, hoy: {formatWhole(report.counts.went_today_campaign)}.
              </p>
              {state === 'sending' && report.counts.waiting > 0 && report.went_today >= report.daily_limit ? (
                <p className="text-sm text-gray-700">Se alcanzó el límite de hoy: lo que espera sale mañana.</p>
              ) : null}
              {shouldRefresh(state, false) ? (
                <p className="text-xs text-gray-600">{hidden ? 'La página está oculta: los números se actualizan al volver.' : 'Los números se actualizan solos cada pocos segundos.'}</p>
              ) : null}
            </CardBody>
          </Card>
          {state === 'sending' ? (
            <div className="flex flex-col gap-2">
              <div>
                <Button variant="danger" loading={busy} onClick={stop} data-testid="correos-progreso-detener">
                  Detener el resto
                </Button>
              </div>
              <p className="text-sm text-gray-600">Detener es definitivo: quienes todavía esperan no recibirán este correo.</p>
            </div>
          ) : null}
        </>
      )}
      {confirmDialog}
    </div>
  );
}

export default function CorreosCampanaProgreso() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error, reload } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="progreso" title="Progreso de la campaña" testId="correos-campana-progreso">
      {(loaded) => <Progress key={loaded.id} campaign={loaded} reload={reload} />}
    </CampaignFrame>
  );
}
