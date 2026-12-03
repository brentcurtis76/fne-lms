/**
 * One person's campaign message, and the preview of a campaign, drawn by the ONE template (`renderEmail`).
 *
 * A message is a pure function of the campaign's stored content and the person's row (send id, address, token):
 * nothing random and nothing read from the clock, so a retry of a group produces byte for byte the same payload.
 *
 * The person's own links (release 2's endpoints) carry the send id as one more query value beside the token:
 *   header   List-Unsubscribe: <one-click?t=<token>&s=<send id>>   and   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *   body     "unsubscribe" -> the one-click address (a GET there only opens the preferences page)
 *            "preferences" -> the preferences page
 */
import { isUuid } from './address';
import { CAMPAIGN_ID_TAG_NAME, CAMPAIGN_TAG } from './campaign-tag';
import { ONE_CLICK_VALUE, oneClickUrl, preferencesUrl } from './public';
import { renderEmail } from './template';
import type { CampaignHost, CampaignMessage, CampaignTag, EmailContent, ListLinks, PublicPaths, RenderedEmail, Block } from './types';

export { CAMPAIGN_TAG, CAMPAIGN_ID_TAG_NAME };

/** The query name of the send id in the person's links. */
export const SEND_ID_PARAM = 's';

/** The placeholders the preview draws in place of a person's token and send id. */
export const PREVIEW_TOKEN = '00000000-0000-4000-8000-000000000000';
export const PREVIEW_SEND_ID = '00000000-0000-4000-8000-000000000001';

type LinkHost = { baseUrl: string; paths: PublicPaths };

/** A campaign row's content as the kit reads it. */
export interface StoredCampaignContent {
  subject: string | null;
  preheader: string | null;
  content: unknown;
}

/** The blocks of a stored `content` value (`{ blocks: [...] }`); anything else is no blocks. */
export function storedBlocks(content: unknown): Block[] {
  const value = content as { blocks?: unknown } | null;
  return value && typeof value === 'object' && Array.isArray(value.blocks) ? (value.blocks as Block[]) : [];
}

/** The `EmailContent` of a stored campaign. */
export function campaignContent(row: StoredCampaignContent): EmailContent {
  return {
    subject: typeof row.subject === 'string' ? row.subject : '',
    previewLine: typeof row.preheader === 'string' ? row.preheader : '',
    blocks: storedBlocks(row.content),
  };
}

/** The two versions of an A/B campaign. A campaign without A/B has only A. */
export type CampaignVersion = 'A' | 'B';

/** A campaign row with version B's fields (release 4). `content_b` null means "same body as A". */
export interface StoredCampaignVersions extends StoredCampaignContent {
  subject_b?: string | null;
  preheader_b?: string | null;
  content_b?: unknown;
}

/** Reads a version value: 'A' or 'B' (any case), else null. */
export function readVersion(value: unknown): CampaignVersion | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  return v === 'A' || v === 'B' ? v : null;
}

/**
 * The `EmailContent` of one version of a stored campaign. A: `subject`, `preheader`, `content` (exactly
 * `campaignContent`). B: `subject_b`, `preheader_b` and `content_b`, or A's `content` when `content_b` is null
 * ("same body as A"). B without a subject of its own is null: such a version cannot be drawn, and is never
 * replaced by A.
 */
export function campaignVersionContent(row: StoredCampaignVersions, version: CampaignVersion): EmailContent | null {
  if (version === 'A') return campaignContent(row);
  if (typeof row.subject_b !== 'string' || row.subject_b.trim() === '') return null;
  return {
    subject: row.subject_b,
    previewLine: typeof row.preheader_b === 'string' ? row.preheader_b : '',
    blocks: storedBlocks(row.content_b === null || row.content_b === undefined ? row.content : row.content_b),
  };
}

function withSendId(url: string, sendId: string): string {
  if (!isUuid(sendId)) throw new Error('A send id must be a uuid.');
  return `${url}&${SEND_ID_PARAM}=${sendId.toLowerCase()}`;
}

/** The person's one-click address with the send id. */
export function campaignOneClickUrl(host: LinkHost, unsubscribeToken: string, sendId: string): string {
  return withSendId(oneClickUrl(host, unsubscribeToken), sendId);
}

/** The person's links in the body of a campaign email. */
export function campaignLinks(host: LinkHost, unsubscribeToken: string, sendId: string): Required<ListLinks> {
  return {
    unsubscribeUrl: campaignOneClickUrl(host, unsubscribeToken, sendId),
    preferencesUrl: withSendId(preferencesUrl(host, unsubscribeToken), sendId),
  };
}

/** Both RFC 8058 headers of a campaign email. */
export function campaignHeaders(host: LinkHost, unsubscribeToken: string, sendId: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${campaignOneClickUrl(host, unsubscribeToken, sendId)}>`,
    'List-Unsubscribe-Post': ONE_CLICK_VALUE,
  };
}

const TAG_VALUE = /^[A-Za-z0-9_-]{1,256}$/;

/** The tags of a campaign email: the campaign tag, and the campaign's id. */
export function campaignTags(campaignId: string): CampaignTag[] {
  const tags: CampaignTag[] = [{ ...CAMPAIGN_TAG }];
  if (TAG_VALUE.test(campaignId)) tags.push({ name: CAMPAIGN_ID_TAG_NAME, value: campaignId });
  return tags;
}

/** One person of a group, as the claim hands it out. */
export interface GroupRow {
  send_id: string;
  contact_id: string;
  address: string;
  unsubscribe_token: string;
}

/** One person's message. Throws when the brand cannot be drawn or a token or send id is not a uuid. */
export async function campaignMessage(
  host: Pick<CampaignHost, 'brand' | 'baseUrl' | 'paths'>,
  campaignId: string,
  content: EmailContent,
  row: GroupRow
): Promise<CampaignMessage> {
  const rendered = await renderEmail(host.brand, content, campaignLinks(host, row.unsubscribe_token, row.send_id));
  return {
    to: row.address,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: campaignHeaders(host, row.unsubscribe_token, row.send_id),
    tags: campaignTags(campaignId),
  };
}

/**
 * The preview of a campaign (W2): the same renderer with placeholder links in place of a person's own, so the
 * preview and a sent message differ only in the token and the send id inside those links.
 */
export async function campaignPreview(host: Pick<CampaignHost, 'brand' | 'baseUrl' | 'paths'>, content: EmailContent): Promise<RenderedEmail> {
  return renderEmail(host.brand, content, campaignLinks(host, PREVIEW_TOKEN, PREVIEW_SEND_ID));
}
