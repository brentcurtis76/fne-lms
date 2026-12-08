/**
 * The brand and the site address for the Correos editor pages' `getServerSideProps` (release 8, fix round 1).
 *
 * The editor pages send the brand's palette to the browser as plain values. They must not import `host.ts` for that:
 * `host.ts` holds the mailer and the service-role client, and a page that imports it makes those reachable from the
 * browser (`npm run guard:browser`). This file imports only the brand file and the address helper, nothing
 * server-only. Throws when the site address cannot be resolved (as `buildCampaignHost` does).
 */
import type { Brand } from '../correos';
import { getAppBaseUrl } from '../utils/app-url';
import { generaBrand } from './brand';

export type PageRequest = { headers?: { host?: string | string[] } } | null | undefined;

export function pageBrand(req: PageRequest): { brand: Brand; baseUrl: string } {
  const baseUrl = getAppBaseUrl(req);
  return { brand: generaBrand(baseUrl), baseUrl };
}
