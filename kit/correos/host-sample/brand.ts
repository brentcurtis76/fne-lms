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
import type { Brand } from '../correos';
import { BOLETIN_PRIVACY_LEGAL_NAME, BOLETIN_PRIVACY_POSTAL_ADDRESS, BOLETIN_PRIVACY_REPLY_MAILBOX } from './boletin-wording';

/** REPLACE: a logo under `public/` (PNG or JPG: many mail programs do not show SVG). The sample's is a grey box. */
export const LOGO_PATH = '/correos/logo.png';

/** The picture the preview's sample email shows; it exists under `public/`. */
export const SAMPLE_PICTURE_PATH = '/correos/sample.png';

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
    // REPLACE: the accent (buttons, the top rule) and the text colour that reads on it.
    accentColor: '#38bdf8',
    onAccentColor: '#111827',
    textColor: '#1f2937',
    mutedTextColor: '#6b7280',
    pageBackgroundColor: '#f9fafb',
    sheetBackgroundColor: '#ffffff',
    ruleColor: '#e5e7eb',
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

