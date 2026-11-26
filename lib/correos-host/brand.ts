/**
 * GENERA's brand file for the Correos kit (`lib/correos/`). One brand file per client; this is the
 * Fundación's. Colours and font stack come from `styles/fne-tokens.css` (lines 160-167 and 414).
 *
 * The sender below is what campaigns will use from release 3. The test send of release 1 does NOT use it:
 * it goes out as today's sender (`resolveSender()` in `lib/email/provider.ts`).
 *
 * The second footer line is the legal line of the approved wording (section 3 of the Correos wording draft,
 * «razón social · dirección postal»), built from the same constants as the privacy paragraph, which take them from
 * GENERA's `LEGAL_IDENTITY`. No reply address is set here: the brief that gave the values asked for what the pages
 * and emails SHOW, not for a change to how mail is sent, so a `replyTo` waits for its own decision.
 */
import type { Brand } from '../correos';
import { BOLETIN_PRIVACY_LEGAL_NAME, BOLETIN_PRIVACY_POSTAL_ADDRESS } from './boletin-wording';

/** A logo that exists under `public/`; the host turns it into an absolute address. */
export const GENERA_LOGO_PATH = '/logos/fne-logo-bw.png';

/** The picture the preview's sample email shows; it exists under `public/`. */
export const GENERA_SAMPLE_PICTURE_PATH = '/images/collaborative-photo.png';

/** «razón social · dirección postal». */
export const GENERA_FOOTER_LEGAL_LINE = `${BOLETIN_PRIVACY_LEGAL_NAME} · ${BOLETIN_PRIVACY_POSTAL_ADDRESS}`;

function absolute(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

export function generaBrand(baseUrl: string): Brand {
  return {
    name: 'Fundación Nueva Educación',
    logo: {
      url: absolute(baseUrl, GENERA_LOGO_PATH),
      description: 'Fundación Nueva Educación',
      // public/logos/fne-logo-bw.png is 2063 x 733 px; drawn at 180 px wide.
      width: 180,
      height: 64,
    },
    accentColor: '#fbbf24',
    onAccentColor: '#0a0a0a',
    // The neutrals: an email cannot read CSS variables, so these are the literal values of the named
    // colours. Text is --fne-gray-dark, muted text --fne-gray-medium, the sheet --fne-white (all brand kit);
    // the page is --surface-sunken (gray-50) and the rule --border-default (gray-200), the redesign's own
    // neutrals, which the stray-colours test lists as exceptions for this file.
    textColor: '#1f1f1f',
    mutedTextColor: '#6b7280',
    pageBackgroundColor: '#f9fafb',
    sheetBackgroundColor: '#ffffff',
    ruleColor: '#e5e7eb',
    fontStack:
      'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
    footerLines: ['Fundación Nueva Educación', GENERA_FOOTER_LEGAL_LINE],
    sender: { name: 'Fundación Nueva Educación', address: 'novedades@boletin.nuevaeducacion.org' },
    language: 'es',
  };
}

export function generaSamplePictureUrl(baseUrl: string): string {
  return absolute(baseUrl, GENERA_SAMPLE_PICTURE_PATH);
}
