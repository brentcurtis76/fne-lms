/**
 * The brand and the site address for the Correos editor pages' `getServerSideProps` (release 8, fix round 1).
 *
 * The editor pages send the brand's palette to the browser as plain values. They must not import `host.ts` for that:
 * `host.ts` holds the mail service and the database client, and a page that imports it makes those reachable from
 * the browser bundle's import graph. This file imports only the brand file, nothing server-only. `host.ts` takes
 * `siteBaseUrl` from here. Throws when `CORREOS_SITE_URL` is unset or invalid (as `buildCampaignHost` does).
 */
import type { Brand } from '../correos';
import { sampleBrand } from './brand';

/** The site's base address from `CORREOS_SITE_URL`, without a trailing slash. Throws when unset or invalid. */
export function siteBaseUrl(): string {
  const configured = process.env.CORREOS_SITE_URL;
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin;
    } catch {
      // falls through to the refusal below
    }
  }
  throw new Error('Correos: CORREOS_SITE_URL must be set to the site address (http or https)');
}

export type PageRequest = { headers?: { host?: string | string[] } } | null | undefined;

/** The request is not read: the sample takes the address from `CORREOS_SITE_URL` only, never from `Host`. */
export function pageBrand(_req: PageRequest): { brand: Brand; baseUrl: string } {
  const baseUrl = siteBaseUrl();
  return { brand: sampleBrand(baseUrl), baseUrl };
}
