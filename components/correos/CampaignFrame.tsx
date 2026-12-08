import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '../../lib/correos-host/shell';
import { Badge, LoadingBlock, Notice, PageHeader, TabLinks } from '../ui/kit';
import type { Block } from '../../lib/correos/types';
import { callApi, failureText } from './api';
import { CorreosNav } from './CorreosNav';
import { campaignTabs, stateTone, stateWord, TAB_LABELS, tabHref, type CampaignState, type CampaignTab, type CancelReason } from './campaign-screens';

/** One campaign as `GET /api/admin/correos/campanas/:id` gives it. */
export interface CampaignDetail {
  id: string;
  subject: string;
  previewLine: string;
  blocks: Block[];
  target_list_ids: string[];
  state: CampaignState;
  editable: boolean;
  scheduled_at: string | null;
  send_started_at: string | null;
  completed_at: string | null;
  stopped_at: string | null;
  cancelled_at: string | null;
  cancel_reason: CancelReason;
  created_at: string;
  updated_at: string;
  /** Release 4, the A/B test as the route gives it (absent: off). `blocksB` null: the same content as version A. */
  abtestOn?: boolean;
  subjectB?: string | null;
  previewLineB?: string | null;
  blocksB?: Block[] | null;
  abtestShare?: number;
  abtestWaitHours?: number;
  abtest_winner?: 'A' | 'B' | null;
  abtest_decided_how?: string | null;
  abtest_decided_by?: string | null;
  abtest_decided_at?: string | null;
}

export function campaignApi(id: string, part = ''): string {
  return `/api/admin/correos/campanas/${encodeURIComponent(id)}${part ? `/${part}` : ''}`;
}

/** The campaign of the page, read from its route; `reload` asks again. */
export function useCampaign(id: string | null) {
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const reload = useCallback(async () => {
    if (!id) return null;
    const answer = await callApi<{ campaign: CampaignDetail }>(campaignApi(id));
    if (!alive.current) return null;
    if (answer.status === 200 && answer.body?.campaign) {
      setCampaign(answer.body.campaign);
      setError(null);
      return answer.body.campaign;
    }
    setError(failureText(answer));
    return null;
  }, [id]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { campaign, error, reload, setCampaign };
}

/**
 * The frame of every screen of one campaign: the page header with its subject and state, the Correos tabs, and
 * the campaign's own tabs (which ones depends on its state).
 */
export function CampaignFrame({
  campaign,
  loadError,
  current,
  title,
  testId,
  children,
  wide = false,
}: {
  campaign: CampaignDetail | null;
  loadError: string | null;
  current: CampaignTab;
  title: string;
  testId: string;
  children: (campaign: CampaignDetail) => React.ReactNode;
  /** Release 8: the content screen is wider, for the form and the live email side by side. Other screens are unchanged. */
  wide?: boolean;
}) {
  return (
    <AdminShell
      currentPage="admin"
      pageTitle={title}
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos', href: '/admin/correos/campanas' }, { label: title }]}
    >
      <div data-testid={testId} className={`mx-auto w-full ${wide ? 'max-w-7xl' : 'max-w-5xl'} px-4 py-6 sm:px-6`}>
        <PageHeader
          eyebrow="Correos · Campaña"
          title={campaign ? campaign.subject || 'Campaña sin asunto' : title}
          description={
            campaign ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <span>Estado:</span>
                <Badge tone={stateTone(campaign.state)} data-testid="correos-campana-estado">
                  {stateWord(campaign.state, campaign.cancel_reason)}
                </Badge>
              </span>
            ) : undefined
          }
        />
        <CorreosNav current="campanas" />
        {campaign ? (
          <TabLinks
            label="Partes de la campaña"
            className="mt-4 overflow-x-auto"
            items={campaignTabs(campaign.state).map((tab) => ({
              href: tabHref(campaign.id, tab),
              label: TAB_LABELS[tab],
              current: tab === current,
              'data-testid': `correos-campana-tab-${tab}`,
            }))}
          />
        ) : null}
        <div className="mt-6">
          {loadError ? (
            <Notice tone="error" title="No se pudo cargar la campaña.">
              {loadError}
            </Notice>
          ) : campaign ? (
            children(campaign)
          ) : (
            <LoadingBlock label="Cargando la campaña" />
          )}
        </div>
      </div>
    </AdminShell>
  );
}

/**
 * A result or an error that appears after an action: scrolled into view below the fixed top bar (its margin,
 * 7rem, is larger than the bar) and focused, so a screen reader reads it out. It does so when it is drawn: give
 * it a new `key` for each new result.
 */
export function ResultNotice({
  tone,
  title,
  children,
  testId,
}: {
  tone: 'neutral' | 'success' | 'warning' | 'error';
  title?: string;
  children?: React.ReactNode;
  testId: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'nearest' });
    element.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={box} tabIndex={-1} role="status" aria-live="polite" className="scroll-mt-28 focus:outline-none" data-testid={testId}>
      <Notice tone={tone} title={title}>
        {children}
      </Notice>
    </div>
  );
}
