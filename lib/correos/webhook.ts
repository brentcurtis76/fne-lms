/**
 * Webhook events of campaign mail (R1-R4): how a verified Resend event is told to be campaign mail, and what of it
 * reaches the database (`email_campaign_webhook_event`). The host's webhook route verifies the signature first.
 *
 * What is kept of an event: the bare type, the Resend id, the event's time, and for a bounce only its type and
 * subtype codes and whether it is permanent. Never a recipient, an IP, a user agent, a link or a message text.
 *
 * Release 4 (the A/B test): for a click, the KIND of link only, never the link. Resend's `email.clicked` event
 * carries the clicked destination in `data.click.link` (the original address, not the tracking redirect). When it
 * is the campaign's own unsubscribe address (the one-click endpoint the body's "unsubscribe" link and the
 * `List-Unsubscribe` header point at) or its preferences page, the detail is `{ link: 'unsubscribe' }` or
 * `{ link: 'preferences' }` and the database does not count the click. Compared by origin and path only (a
 * trailing slash, the query, its order and any tracking parameter do not matter). Anything that cannot be
 * classified is an ordinary click (`{}`).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { CAMPAIGN_TAG } from './campaign-tag';
import type { PublicPaths } from './types';

export const CAMPAIGN_EVENT_TYPES = ['delivered', 'opened', 'clicked', 'bounced', 'complained'] as const;
export type CampaignEventType = (typeof CAMPAIGN_EVENT_TYPES)[number];

/** A Resend event as it arrives (only the fields read here). */
export interface ResendWebhookEvent {
  type?: unknown;
  created_at?: unknown;
  data?: {
    email_id?: unknown;
    tags?: unknown;
    bounce?: { type?: unknown; subType?: unknown } | null;
    click?: { link?: unknown } | null;
  } | null;
}

/** Where the campaign's own links live: the host's base address and public paths (as `public.ts` builds them). */
export interface CampaignLinkHost {
  baseUrl: string;
  paths: Pick<PublicPaths, 'oneClick' | 'preferencesPage'>;
}

export type CampaignLinkKind = 'unsubscribe' | 'preferences';

const trimSlashes = (path: string) => path.replace(/\/+$/, '');

/**
 * The kind of a clicked link: the campaign's unsubscribe address, its preferences page, or null (any other link,
 * or one that cannot be read). Same origin as the host's base address, and the same path (the base address's own
 * path, if any, then the public path), trailing slashes ignored; the query is not looked at.
 */
export function clickedLinkKind(link: unknown, host: CampaignLinkHost | null | undefined): CampaignLinkKind | null {
  if (!host || typeof link !== 'string' || link.length === 0 || link.length > 4096) return null;
  let clicked: URL;
  let base: URL;
  try {
    clicked = new URL(link.trim());
    base = new URL(host.baseUrl);
  } catch {
    return null;
  }
  if (clicked.origin === 'null' || clicked.origin !== base.origin) return null;
  const path = trimSlashes(clicked.pathname);
  const prefix = trimSlashes(base.pathname);
  if (path === trimSlashes(`${prefix}${host.paths.oneClick}`)) return 'unsubscribe';
  if (path === trimSlashes(`${prefix}${host.paths.preferencesPage}`)) return 'preferences';
  return null;
}

/** Whether the event's tags (an object of name to value, or a list of `{ name, value }`) hold the campaign tag. */
export function hasCampaignTag(tags: unknown): boolean {
  if (Array.isArray(tags)) {
    return tags.some((tag) => tag && typeof tag === 'object' && (tag as { name?: unknown }).name === CAMPAIGN_TAG.name && (tag as { value?: unknown }).value === CAMPAIGN_TAG.value);
  }
  if (tags && typeof tags === 'object') return (tags as Record<string, unknown>)[CAMPAIGN_TAG.name] === CAMPAIGN_TAG.value;
  return false;
}

/** The bare type (`email.delivered` -> `delivered`) when it is one the campaign side records, else null. */
export function campaignEventType(type: unknown): CampaignEventType | null {
  if (typeof type !== 'string' || !type.startsWith('email.')) return null;
  const bare = type.slice('email.'.length);
  return (CAMPAIGN_EVENT_TYPES as readonly string[]).includes(bare) ? (bare as CampaignEventType) : null;
}

/** The Resend id of the event's email, or null. */
export function resendEmailId(event: ResendWebhookEvent): string | null {
  const id = event?.data?.email_id;
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 200 ? id.trim() : null;
}

const CODE = /^[A-Za-z0-9 _.-]{1,60}$/;
const code = (value: unknown): string | null => (typeof value === 'string' && CODE.test(value) && !value.includes('@') ? value : null);

/** Permanent: true; transient: false; anything else, stated or not: null (the database treats null as permanent). */
export function bouncePermanent(event: ResendWebhookEvent): boolean | null {
  const type = event?.data?.bounce?.type;
  if (type === 'Permanent') return true;
  if (type === 'Transient') return false;
  return null;
}

/**
 * The detail kept: for a bounce its type and subtype codes only; for a click on the campaign's unsubscribe or
 * preferences link only that kind (`{ link }`, never the address: it holds the person's token); nothing else.
 */
export function eventDetail(type: CampaignEventType, event: ResendWebhookEvent, links?: CampaignLinkHost | null): Record<string, string> {
  if (type === 'clicked') {
    const kind = clickedLinkKind(event?.data?.click?.link, links);
    return kind ? { link: kind } : {};
  }
  if (type !== 'bounced') return {};
  const detail: Record<string, string> = {};
  const bounceType = code(event?.data?.bounce?.type);
  const subType = code(event?.data?.bounce?.subType);
  if (bounceType) detail.bounce_type = bounceType;
  if (subType) detail.bounce_subtype = subType;
  return detail;
}

/** The event's own time (the top-level `created_at`; `data.created_at` is the email's, not the event's), or null. */
function eventTime(event: ResendWebhookEvent): string | null {
  const value = event?.created_at;
  if (typeof value !== 'string' || value.length > 40) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/** The arguments of `email_campaign_webhook_event` for one verified event of campaign mail. */
export function campaignEventArgs(
  svixId: string,
  type: CampaignEventType,
  event: ResendWebhookEvent,
  emailId: string,
  now: Date,
  links?: CampaignLinkHost | null
) {
  return {
    p_svix_id: svixId,
    p_type: type,
    p_resend_email_id: emailId,
    p_occurred_at: eventTime(event),
    p_detail: eventDetail(type, event, links),
    p_permanent: type === 'bounced' ? bouncePermanent(event) : null,
    p_now: now.toISOString(),
  };
}

export type CampaignEventVerdict = 'applied' | 'kept' | 'repeat' | 'ignored' | 'failed';

/**
 * Record one verified event of campaign mail. `applied`, `kept` and `repeat` (and `ignored`, an event type the
 * campaign side does not record) are answered 200; `failed` is answered 500 so that Resend tries again.
 */
export async function recordCampaignEvent(
  db: Pick<SupabaseClient, 'rpc'>,
  svixId: string,
  event: ResendWebhookEvent,
  now: Date,
  links?: CampaignLinkHost | null
): Promise<CampaignEventVerdict> {
  const type = campaignEventType(event?.type);
  const emailId = resendEmailId(event);
  if (!type || !emailId) return 'ignored';
  if (!svixId || svixId.length > 200) return 'failed';
  try {
    const { data, error } = await db.rpc('email_campaign_webhook_event', campaignEventArgs(svixId, type, event, emailId, now, links));
    if (error || !data || data.ok !== true) return 'failed';
    if (data.outcome === 'applied' || data.outcome === 'kept' || data.outcome === 'repeat') return data.outcome;
    return 'failed';
  } catch {
    return 'failed';
  }
}
