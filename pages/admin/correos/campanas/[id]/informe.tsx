import React, { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { LoadingBlock, Notice, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../../../components/ui/kit';
import { callApi, failureText } from '../../../../../components/correos/api';
import { CampaignFrame, campaignApi, useCampaign, type CampaignDetail } from '../../../../../components/correos/CampaignFrame';
import {
  countPeople,
  formatChileDateTime,
  formatWhole,
  reportRows,
  skipRows,
  stateWord,
  type CampaignReport,
  type ReportRow,
} from '../../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';

/**
 * The report of one campaign (R6): every count is the route's (the database counts the rows); the page only
 * works out the percentages, and one with nothing to divide by is «—». Admins only.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

function Rows({ rows, label, testPrefix }: { rows: ReportRow[]; label: string; testPrefix: string }) {
  return (
    <Table stackOnPhone aria-label={label}>
      <TableHead>
        <TableRow>
          <TableHeaderCell>Qué</TableHeaderCell>
          <TableHeaderCell align="right">Cantidad</TableHeaderCell>
          <TableHeaderCell align="right">Porcentaje</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key} data-testid={`${testPrefix}-${row.key}`}>
            <TableCell primary label="Qué">
              <span className="font-semibold">{row.label}</span>
              {row.note ? <span className="block text-xs text-gray-600">{row.note}</span> : null}
            </TableCell>
            <TableCell label="Cantidad" align="right">
              <span data-testid="correos-informe-cantidad">{formatWhole(row.count)}</span>
            </TableCell>
            <TableCell label="Porcentaje" align="right">
              <span data-testid="correos-informe-porcentaje">{row.percent}</span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Report({ campaign }: { campaign: CampaignDetail }) {
  const [report, setReport] = useState<CampaignReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    callApi<{ report: CampaignReport }>(campaignApi(campaign.id, 'informe')).then((answer) => {
      if (!alive) return;
      if (answer.status === 200 && answer.body?.report) setReport(answer.body.report);
      else setError(failureText(answer));
    });
    return () => {
      alive = false;
    };
  }, [campaign.id]);

  if (error) {
    return (
      <Notice tone="error" title="No se pudo leer el informe.">
        {error}
      </Notice>
    );
  }
  if (!report) return <LoadingBlock label="Cargando el informe" />;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-gray-700" data-testid="correos-informe-resumen">
        {stateWord(report.state, report.cancel_reason)}
        {report.send_started_at ? ` · empezó el ${formatChileDateTime(report.send_started_at)}` : ''}
        {report.completed_at ? ` · terminó el ${formatChileDateTime(report.completed_at)}` : ''}
        {report.stopped_at ? ` · se detuvo el ${formatChileDateTime(report.stopped_at)}` : ''}
        {' · '}
        <span data-testid="correos-informe-personas">{countPeople(report.counts.people)}</span> en total.
      </p>
      {report.state === 'sending' ? (
        <Notice tone="neutral" title="La campaña todavía se está enviando.">
          Los números cambian mientras sale. Vuelve a cargar la página para verlos al día.
        </Notice>
      ) : null}
      <Rows rows={reportRows(report.counts)} label="Informe de la campaña" testPrefix="correos-informe" />
      <section aria-labelledby="correos-informe-omitidos" className="flex flex-col gap-3">
        <h2 id="correos-informe-omitidos" className="text-lg font-semibold text-brand_primary">
          Por qué se omitió a algunas personas
        </h2>
        <p className="text-sm text-gray-600">Porcentajes sobre el total de omitidos.</p>
        <Rows rows={skipRows(report.counts)} label="Personas omitidas, por motivo" testPrefix="correos-informe-omitido" />
      </section>
      <p className="text-xs text-gray-600">
        Enviados, omitidos, resultado desconocido, no enviados y fallidos se cuentan sobre el total de personas; entregados, aperturas, clics,
        rebotes, spam y bajas, sobre los enviados.
      </p>
    </div>
  );
}

export default function CorreosCampanaInforme() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="informe" title="Informe de la campaña" testId="correos-campana-informe">
      {(loaded) => <Report campaign={loaded} />}
    </CampaignFrame>
  );
}
