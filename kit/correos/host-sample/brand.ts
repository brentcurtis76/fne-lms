/**
 * The brand file of the sample host: ONE brand per app. EVERY VALUE MARKED «REPLACE» IS A PLACEHOLDER.
 *
 *   - The colours are literal values (an email cannot read CSS variables). Keep them equal to the ones in the
 *     kit's Tailwind stylesheet (`kit/correos/tailwind/correos-tokens.css`), which colours the screens.
 *   - The sender is on the reserved domain `example.com`: no mail can be delivered from it. Use an address of a
 *     domain (or subdomain) you have verified with Resend.
 *   - The footer's second line is the legal line «legal name · postal address», built from the constants of the
 *     wording file, which are placeholders too.
 *   - `replyTo`: where replies to the newsletter go; the sending address is usually not read.
 */
import type { Brand, DesignPictures } from '../correos';
import { BOLETIN_PRIVACY_LEGAL_NAME, BOLETIN_PRIVACY_POSTAL_ADDRESS, BOLETIN_PRIVACY_REPLY_MAILBOX } from './boletin-wording';

/** REPLACE: a logo under `public/` (PNG or JPG: many mail programs do not show SVG). The sample's is a grey box. */
export const LOGO_PATH = '/correos/logo.png';

/** The picture the preview's sample email shows; it exists under `public/`. */
export const SAMPLE_PICTURE_PATH = '/correos/sample.png';

/** The placeholder pictures of the starting designs (grey shapes, no words); they exist under `public/`. Keep or replace. */
export const DESIGN_PICTURE_PATHS = {
  header: '/correos/disenos/cabecera.png',
  items: ['/correos/disenos/noticia-1.png', '/correos/disenos/noticia-2.png', '/correos/disenos/noticia-3.png'],
} as const;

/** «legal name · postal address». */
export const FOOTER_LEGAL_LINE = `${BOLETIN_PRIVACY_LEGAL_NAME} · ${BOLETIN_PRIVACY_POSTAL_ADDRESS}`;

/** The preview page's answer when your outbound policy holds back the admin's test send (`suppressed_qa`). */
export const TEST_ACCOUNT_NOT_SENT_TEXT = 'Tu cuenta es una cuenta de prueba, y a esas cuentas no les enviamos correos reales.';

function absolute(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

export function sampleBrand(baseUrl: string): Brand {
  return {
    name: '[Su organización]', // REPLACE
    logo: {
      url: absolute(baseUrl, LOGO_PATH),
      description: '[Su organización]', // REPLACE: what the logo shows
      // The sample logo is 360 x 128 px, drawn at 180 px wide. REPLACE with your logo's proportions.
      width: 180,
      height: 64,
    },
    // REPLACE: the accent (buttons) and the text colour that reads on it.
    accentColor: '#38bdf8',
    onAccentColor: '#111827',
    // REPLACE: the frame. Each text colour must read on its background at 4.5 to 1 or better (validateBrand
    // refuses the brand otherwise): text, headings and links on the sheet, the footer's text and links on it.
    headerBackgroundColor: '#374151', // the band behind the logo (the sample's grey logo shows on it)
    textColor: '#1f2937',
    headingColor: '#111827',
    linkColor: '#0369a1',
    mutedTextColor: '#6b7280',
    pageBackgroundColor: '#f9fafb',
    sheetBackgroundColor: '#ffffff',
    ruleColor: '#e5e7eb',
    footerBackgroundColor: '#f3f4f6',
    footerTextColor: '#374151',
    footerLinkColor: '#1f2937',
    // REPLACE: the named colours an admin may use for text and block backgrounds (2 to 8; keys of lowercase
    // letters, digits and hyphens; labels in the brand's language). Every one used as a background must carry a
    // readable text colour of the list.
    palette: [
      { key: 'tinta', label: 'Tinta', value: '#111827' },
      { key: 'gris', label: 'Gris', value: '#4b5563' },
      { key: 'celeste', label: 'Celeste', value: '#38bdf8' },
      { key: 'claro', label: 'Gris claro', value: '#f3f4f6' },
      { key: 'blanco', label: 'Blanco', value: '#ffffff' },
    ],
    fontStack:
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
    footerLines: ['[Su organización]', FOOTER_LEGAL_LINE], // REPLACE
    sender: { name: '[Su organización]', address: 'boletin@example.com' }, // REPLACE: a verified sending address
    replyTo: BOLETIN_PRIVACY_REPLY_MAILBOX, // REPLACE (through the wording file's constant)
    language: 'es',
  };
}

/** The sample picture's absolute address. */
export function samplePictureUrl(baseUrl: string): string {
  return absolute(baseUrl, SAMPLE_PICTURE_PATH);
}


/** The starting designs' placeholder pictures as absolute addresses. */
export function designPictureUrls(baseUrl: string): DesignPictures {
  return {
    header: absolute(baseUrl, DESIGN_PICTURE_PATHS.header),
    items: DESIGN_PICTURE_PATHS.items.map((path) => absolute(baseUrl, path)),
  };
}
