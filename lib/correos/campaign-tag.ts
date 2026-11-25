/**
 * The Resend tags of campaign mail: the ONE place their names and value live. The webhook tells campaign mail by
 * `CAMPAIGN_TAG`; the second tag carries the campaign's id. Never an address in a tag.
 */
import type { CampaignTag } from './types';

/** The tag every campaign email carries. */
export const CAMPAIGN_TAG: Readonly<CampaignTag> = Object.freeze({ name: 'correos', value: 'campana' });

/** The name of the second tag, whose value is the campaign's id. */
export const CAMPAIGN_ID_TAG_NAME = 'correos_campana';
