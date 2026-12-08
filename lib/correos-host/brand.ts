/**
 * GENERA's brand file for the Correos kit (`lib/correos/`). One brand file per client; this is the
 * Fundación's. Since release 8 the email wears the public website's colours (`styles/sitio.css`, lines 8-18):
 * the deep blue band with the gold logo, blue headings and links, gold buttons with deep-blue text, a deep-blue
 * footer, and the website's ink, paper and grey as neutrals. Gold is the only accent. The font stack comes from
 * `styles/fne-tokens.css` (line 414); the website's own title font does not work in mail programs.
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
import type { Brand, DesignPictures } from '../correos';
import { BOLETIN_PRIVACY_LEGAL_NAME, BOLETIN_PRIVACY_POSTAL_ADDRESS, BOLETIN_PRIVACY_REPLY_MAILBOX } from './boletin-wording';

/** A logo that exists under `public/`; the host turns it into an absolute address. */
export const GENERA_LOGO_PATH = '/logos/correos-logo-gold.png';

/** The picture the preview's sample email shows; it exists under `public/`. */
export const GENERA_SAMPLE_PICTURE_PATH = '/images/collaborative-photo.png';

/** The placeholder pictures of the starting designs (release 8); they exist under `public/`, the same files as the kit's. */
export const GENERA_DESIGN_PICTURE_PATHS = {
  header: '/correos/disenos/cabecera.png',
  items: ['/correos/disenos/noticia-1.png', '/correos/disenos/noticia-2.png', '/correos/disenos/noticia-3.png'],
} as const;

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
      // public/logos/correos-logo-gold.png is the gold horizontal logo (contract-horizontal-gold.png) with its
      // empty margin trimmed, 540 x 246 px, transparent; drawn at 180 px wide on the blue band.
      width: 180,
      height: 82,
    },
    // An email cannot read CSS variables, so these are the literal values of the website's named colours
    // (styles/sitio.css), which the stray-colours test lists as exceptions for this file.
    headerBackgroundColor: '#00365b', // --azul
    accentColor: '#fdb933', // --sol, gold: the only accent
    onAccentColor: '#00243e', // --azul-prof, 9.2 to 1 on gold
    textColor: '#0d2a40', // --tinta
    headingColor: '#00365b', // --azul
    linkColor: '#00365b', // --azul, 12.5 to 1 on the white sheet
    mutedTextColor: '#6b7280', // --fne-gray-medium (brand kit), not drawn by the frame
    pageBackgroundColor: '#f4f2ef', // --papel
    sheetBackgroundColor: '#ffffff',
    ruleColor: '#e8e5e2', // --gris
    footerBackgroundColor: '#00243e', // --azul-prof
    footerTextColor: '#f4f2ef', // --papel, 14.2 to 1
    footerLinkColor: '#fdb933', // --sol, 9.2 to 1
    palette: [
      { key: 'azul', label: 'Azul', value: '#00365b' },
      { key: 'azul-profundo', label: 'Azul profundo', value: '#00243e' },
      { key: 'dorado', label: 'Dorado', value: '#fdb933' },
      { key: 'ocre', label: 'Ocre', value: '#8a5200' },
      { key: 'tinta', label: 'Tinta', value: '#0d2a40' },
      { key: 'papel', label: 'Papel', value: '#f4f2ef' },
      { key: 'blanco', label: 'Blanco', value: '#ffffff' },
    ],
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

/** The starting designs' placeholder pictures as absolute addresses (release 8). */
export function generaDesignPictureUrls(baseUrl: string): DesignPictures {
  return {
    header: absolute(baseUrl, GENERA_DESIGN_PICTURE_PATHS.header),
    items: GENERA_DESIGN_PICTURE_PATHS.items.map((path) => absolute(baseUrl, path)),
  };
}

/** The same function under the neutral name the new-email page imports (the kit's pages name no brand). */
export const designPictureUrls = generaDesignPictureUrls;
