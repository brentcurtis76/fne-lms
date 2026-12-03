import React, { useCallback, useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import MainLayout from '../../../../components/layout/MainLayout';
import {
  Badge,
  EmptyState,
  LoadingBlock,
  Notice,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../components/ui/kit';
import { CorreosNav } from '../../../../components/correos/CorreosNav';
import { Pager } from '../../../../components/correos/Pager';
import { callApi, failureText } from '../../../../components/correos/api';
import { useLatestRequest } from '../../../../components/correos/latest';
import {
  campaignHref,
  campaignWhen,
  formatWhole,
  stateTone,
  stateWord,
  type CampaignState,
  type CancelReason,
} from '../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../lib/correos-host/page-guard';

/**
 * Correos campaigns (release 3): every campaign, newest first, with its state, when, and how many people. The
 * admin sidebar's «Correos» entry leads here. No campaign is ever deleted. Admins only.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

interface CampaignRow {
  id: string;
  subject: string;
  state: CampaignState;
  target_list_ids: string[];
  scheduled_at: string | null;
  send_started_at: string | null;
  completed_at: string | null;
  stopped_at: string | null;
  cancelled_at: string | null;
  cancel_reason: CancelReason;
  created_at: string;
  updated_at: string;
  /** Release 4: the campaign has an A/B test (a small mark beside its subject). */
  abtest_on?: boolean;
}

interface CampaignPage {
  campaigns: CampaignRow[];
  page: number;
  pageSize: number;
  total: number;
}

const API = '/api/admin/correos/campanas';
const NOUN = { one: 'campaña', many: 'campañas' };
const PEOPLE_FIXED: readonly string[] = ['sending', 'sent', 'sent_with_errors', 'stopped', 'cancelled'];

/**
 * How many people: fixed only once a campaign has started, so it is asked of each started campaign's report
 * (a few at a time). A draft or a scheduled campaign has no number yet: the send step counts it. A report that
 * could not be read is marked 'failed', so the row says the number could not be loaded (never the draft's «—»).
 */
type PeopleCount = number | 'failed';

async function peopleOf(rows: CampaignRow[]): Promise<Record<string, PeopleCount>> {
  const out: Record<string, PeopleCount> = {};
  const started = rows.filter((row) => PEOPLE_FIXED.includes(row.state));
  for (let start = 0; start < started.length; start += 5) {
    const answers = await Promise.all(
      started.slice(start, start + 5).map((row) =>
        callApi<{ report: { counts?: { people?: unknown } } }>(`${API}/${row.id}/informe`).then((answer) => ({ id: row.id, answer }))
      )
    );
    for (const { id, answer } of answers) {
      const people = answer.body?.report?.counts?.people;
      out[id] = answer.status === 200 && typeof people === 'number' ? people : 'failed';
    }
  }
  return out;
}

export default function CorreosCampanas() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CampaignPage | null>(null);
  const [people, setPeople] = useState<Record<string, PeopleCount>>({});
  const [error, setError] = useState<string | null>(null);
  const begin = useLatestRequest();

  const load = useCallback(
    async (wanted: number) => {
      const isCurrent = begin();
      const answer = await callApi<CampaignPage>(`${API}?page=${wanted}`);
      if (!isCurrent()) return;
      if (answer.status === 200 && answer.body) {
        setData(answer.body);
        setError(null);
        const counts = await peopleOf(answer.body.campaigns);
        if (isCurrent()) setPeople(counts);
      } else setError(failureText(answer));
    },
    [begin]
  );

  useEffect(() => {
    load(page);
  }, [load, page]);

  return (
    <MainLayout
      currentPage="admin"
      pageTitle="Campañas de correo"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos' }, { label: 'Campañas' }]}
    >
      <div data-testid="correos-campanas" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos"
          title="Campañas"
          description="Los correos a las listas: escríbelos, revísalos y envíalos. Las campañas no se borran."
          primaryAction={{
            label: 'Nueva campaña',
            onClick: () => router.push('/admin/correos/campanas/nueva'),
            'data-testid': 'correos-campanas-nueva',
          }}
        />
        <CorreosNav current="campanas" />

        <div className="mt-6">
          {error ? (
            <Notice tone="error" title="No se pudieron cargar las campañas.">
              {error}
            </Notice>
          ) : !data ? (
            <LoadingBlock label="Cargando las campañas" />
          ) : data.total === 0 ? (
            <EmptyState
              title="Todavía no hay campañas"
              description="Escribe la primera con «Nueva campaña». Nada se envía hasta que lo confirmes."
              data-testid="correos-campanas-vacio"
            />
          ) : (
            <>
              <Table stackOnPhone aria-label="Campañas de correo">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Asunto</TableHeaderCell>
                    <TableHeaderCell>Estado</TableHeaderCell>
                    <TableHeaderCell>Cuándo</TableHeaderCell>
                    <TableHeaderCell align="right">Personas</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.campaigns.map((row) => (
                    <TableRow key={row.id} data-testid="correos-campana-fila" data-subject={row.subject}>
                      <TableCell primary label="Asunto">
                        <Link href={campaignHref(row.id, row.state)} className="font-semibold underline-offset-2 hover:underline">
                          {row.subject || 'Campaña sin asunto'}
                        </Link>
                        {row.abtest_on ? (
                          <Badge tone="info" className="ml-2 align-middle" data-testid="correos-campana-fila-ab">
                            <span aria-hidden="true">A/B</span>
                            <span className="sr-only">Prueba A/B</span>
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell label="Estado">
                        <Badge tone={stateTone(row.state)} data-testid="correos-campana-fila-estado">
                          {stateWord(row.state, row.cancel_reason)}
                        </Badge>
                      </TableCell>
                      <TableCell label="Cuándo">{campaignWhen(row)}</TableCell>
                      <TableCell label="Personas" align="right">
                        {/* `relative`: the hidden texts below are positioned against this cell, so they stay inside the table's own
                            scroll box and never widen the page when the table is wider than its box. */}
                        <span className="relative" data-testid="correos-campana-fila-personas">
                          {typeof people[row.id] === 'number' ? (
                            formatWhole(people[row.id] as number)
                          ) : people[row.id] === 'failed' ? (
                            <span className="text-sm text-red-600" data-testid="correos-campana-fila-personas-error">
                              No se pudo cargar<span className="sr-only"> el número de personas</span>
                            </span>
                          ) : (
                            <>
                              <span aria-hidden="true">—</span>
                              <span className="sr-only">Todavía no se fija: se cuenta al enviar</span>
                            </>
                          )}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} noun={NOUN} />
            </>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
