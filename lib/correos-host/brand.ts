/**
 * GENERA's brand file for the Correos kit (`lib/correos/`). One brand file per client; this is the
 * Fundación's. Colours and font stack come from `styles/fne-tokens.css` (lines 160-167 and 414).
 *
 * The sender below is what campaigns will use from release 3. The test send of release 1 does NOT use it:
 * it goes out as today's sender (`resolveSender()` in `lib/email/provider.ts`).
 *
 * The second footer line is the legal line of the approved wording (section 3 of the Correos wording draft,
 * «razón social · dirección postal»), built from the same constants as the privacy paragraph, which take them from
 * GENERA's `LEGAL_IDENTITY`.
 *
 * The reply address is the approved mailbox for replies to the newsletter (approved 26 Nov 2026), the same
 * `BOLETIN_PRIVACY_REPLY_MAILBOX` the privacy paragraph names (one source: `LEGAL_IDENTITY`). Mail of the Correos
 * module goes out from the newsletter subdomain, where nobody reads replies, so every email the host sends through
 * this brand (the confirmation email and the admin's test send) carries it as Reply-To. It changes no From address.
 */
import type { Brand } from '../correos';
import { BOLETIN_PRIVACY_LEGAL_NAME, BOLETIN_PRIVACY_POSTAL_ADDRESS, BOLETIN_PRIVACY_REPLY_MAILBOX } from './boletin-wording';

/** A logo that exists under `public/`; the host turns it into an absolute address. */
export const GENERA_LOGO_PATH = '/logos/fne-logo-bw.png';

/** The picture the preview's sample email shows; it exists under `public/`. */
export const GENERA_SAMPLE_PICTURE_PATH = '/images/collaborative-photo.png';

/** «razón social · dirección postal». */
export const GENERA_FOOTER_LEGAL_LINE = `${BOLETIN_PRIVACY_LEGAL_NAME} · ${BOLETIN_PRIVACY_POSTAL_ADDRESS}`;

/** The preview page's answer when the outbound policy holds back the admin's test send (`suppressed_qa`). */
export const TEST_ACCOUNT_NOT_SENT_TEXT = 'Tu cuenta está vinculada a un colegio de prueba, y a esas cuentas no les enviamos correos reales.';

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
    replyTo: BOLETIN_PRIVACY_REPLY_MAILBOX,
    language: 'es',
  };
}

export function generaSamplePictureUrl(baseUrl: string): string {
  return absolute(baseUrl, GENERA_SAMPLE_PICTURE_PATH);
}

/** The same function under the neutral name the preview route imports (release 5: the kit's routes name no brand). */
export const samplePictureUrl = generaSamplePictureUrl;
