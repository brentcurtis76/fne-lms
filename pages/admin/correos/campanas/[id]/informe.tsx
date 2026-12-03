import React, { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { Badge, LoadingBlock, Notice, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../../../components/ui/kit';
import { callApi, failureText } from '../../../../../components/correos/api';
import { CampaignFrame, campaignApi, useCampaign, type CampaignDetail } from '../../../../../components/correos/CampaignFrame';
import {
  abtestReportHint,
  countPeople,
  formatChileDateTime,
  formatWhole,
  groupRows,
  noDecisionSentence,
  reportRows,
  skipRows,
  stateWord,
  winnerSentence,
  type AbtestVersion,
  type CampaignReport,
  type ReportRow,
} from '../../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';

/**
 * The report of one campaign (R6): every count is the route's (the database counts the rows); the page only
 * works out the percentages, and one with nothing to divide by is «—». Admins only.
 *
 * Release 4 (E1 to E5): an A/B campaign also shows the two test groups side by side from 1280 px (one under the
 * other below that, where two boxes are too narrow for three columns), with the same rows and percentage rules;
 * which version won and why (or, without a decision, what is awaited and when, or that none was chosen); the hint below 1,000 people per version; and the people who got the
 * winner afterwards, apart. The whole-campaign rows stay and equal the three groups together. A campaign without
 * A/B (no `abtest` key) shows the release 3 report unchanged.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

/**
 * `wrap`: the words of «Qué» may break into lines (the kit's cells keep one line in today's look), so a table in a
 * narrow box (each A/B version's) keeps all three columns in view. Without it, the release 3 report as it was.
 */
function Rows({ rows, label, testPrefix, wrap = false }: { rows: ReportRow[]; label: string; testPrefix: string; wrap?: boolean }) {
  const wrapping = wrap ? ' whitespace-normal' : '';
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
              <span className={`font-semibold${wrapping}`}>{row.label}</span>
              {row.note ? <span className={`block text-xs text-gray-600${wrapping}`}>{row.note}</span> : null}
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

const VERSION_SLICE = { A: 'test_a', B: 'test_b' } as const;

/** The A/B part of the report: the result in words, the two test groups side by side, and the rest apart. */
function AbtestPart({ report, pickerName }: { report: CampaignReport; pickerName: string | null }) {
  const abtest = report.abtest!;
  const verdict = winnerSentence(abtest, pickerName) ?? noDecisionSentence(report.state, abtest);
  const hint = abtestReportHint(abtest);
  return (
    <section aria-labelledby="correos-informe-ab" className="flex min-w-0 flex-col gap-4" data-testid="correos-informe-ab">
      <h2 id="correos-informe-ab" className="text-lg font-semibold text-brand_primary">
        Prueba A/B
      </h2>
      {verdict ? (
        <p className="text-sm font-semibold text-gray-800" data-testid="correos-informe-ab-resultado">
          {verdict}
        </p>
      ) : null}
      {hint ? (
        <Notice tone="warning" data-testid="correos-informe-ab-orientacion">
          {hint}
        </Notice>
      ) : null}
      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
        {(['A', 'B'] as AbtestVersion[]).map((version) => (
          <section key={version} aria-labelledby={`correos-informe-ab-${version}`} className="flex min-w-0 flex-col gap-2" data-testid={`correos-informe-version-${version.toLowerCase()}`}>
            <h3 id={`correos-informe-ab-${version}`} className="flex flex-wrap items-center gap-2 font-semibold text-brand_primary">
              Versión {version}
              <span className="text-sm font-normal text-gray-600">(grupo de prueba, {countPeople(abtest.slices[VERSION_SLICE[version]].people)})</span>
              {abtest.winner === version ? <Badge tone="success">Ganadora</Badge> : null}
            </h3>
            <Rows rows={groupRows(abtest.slices[VERSION_SLICE[version]])} label={`Versión ${version}, grupo de prueba`} testPrefix={`correos-informe-${version.toLowerCase()}`} wrap />
          </section>
        ))}
      </div>
      <section aria-labelledby="correos-informe-ab-resto" className="flex min-w-0 flex-col gap-2" data-testid="correos-informe-resto">
        <h3 id="correos-informe-ab-resto" className="font-semibold text-brand_primary">
          {abtest.winner ? `Resto de las personas, versión ${abtest.winner}` : 'Resto de las personas (esperan la versión ganadora)'}
          <span className="ml-2 text-sm font-normal text-gray-600">({countPeople(abtest.slices.rest.people)})</span>
        </h3>
        <Rows rows={groupRows(abtest.slices.rest)} label="Resto de las personas" testPrefix="correos-informe-resto" wrap />
      </section>
    </section>
  );
}

function Report({ campaign }: { campaign: CampaignDetail }) {
  const [report, setReport] = useState<CampaignReport | null>(null);
  const [pickerName, setPickerName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    callApi<{ report: CampaignReport; decided_by_name?: string | null }>(campaignApi(campaign.id, 'informe')).then((answer) => {
      if (!alive) return;
      if (answer.status === 200 && answer.body?.report) {
        setReport(answer.body.report);
        setPickerName(typeof answer.body.decided_by_name === 'string' ? answer.body.decided_by_name : null);
      } else setError(failureText(answer));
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
      {report.abtest ? (
        <>
          <AbtestPart report={report} pickerName={pickerName} />
          <h2 className="text-lg font-semibold text-brand_primary" data-testid="correos-informe-total">
            Toda la campaña
          </h2>
        </>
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
