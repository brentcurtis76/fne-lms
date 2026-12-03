/**
 * Every word of the public newsletter pages and the confirmation email, in ONE file. THE SAMPLE'S VERSION:
 * replace it before any real person sees the pages.
 *
 * ============================================================================================================
 * THE CONSENT AND PRIVACY TEXTS BELOW ARE PLACEHOLDERS. They must be written by your legal adviser, for your
 * organisation and your country's law. The kit ships no wording that asserts consent or a legal basis: no default
 * may assert consent or a legal basis. Every placeholder is a [bracketed] text that says so.
 * ============================================================================================================
 *
 * The rest (labels, buttons, the messages after an action) is plain neutral Spanish you may keep or change.
 *
 * The version id is stored with every consent the public side records (contact and membership
 * `consent_notice_version`): it names the text the person saw. Give the text your adviser approves its own id,
 * and a new id for every later change to the form's text (`form`) or to the privacy paragraph (`privacyParagraph`).
 *
 * The confirmation email's footer is the brand file's (`brand.ts`), built from the constants below.
 * Plain text everywhere. The email's `body` and `closing` go through the kit's small markup (no HTML).
 */
import type { PublicWording } from '../correos';

/** The placeholder version id. Replace it together with the texts. */
export const BOLETIN_WORDING_VERSION = 'kit-placeholder-not-approved';

/**
 * The four values of the privacy paragraph: your organisation's legal name, tax number, postal address and the
 * mailbox that answers privacy requests. While any is still a [bracketed] placeholder, `boletinPrivacyValuesMissing()`
 * names it.
 */
export const BOLETIN_PRIVACY_LEGAL_NAME = '[Razón social de su organización]';
export const BOLETIN_PRIVACY_RUT = '[Número de identificación tributaria]';
export const BOLETIN_PRIVACY_POSTAL_ADDRESS = '[Dirección postal, ciudad]';
export const BOLETIN_PRIVACY_REPLY_MAILBOX = '[casilla-de-privacidad@example.com]';

export interface BoletinPrivacyValue {
  name: string;
  value: string;
}

const PRIVACY_VALUES: readonly BoletinPrivacyValue[] = [
  { name: 'razón social', value: BOLETIN_PRIVACY_LEGAL_NAME },
  { name: 'RUT', value: BOLETIN_PRIVACY_RUT },
  { name: 'dirección postal', value: BOLETIN_PRIVACY_POSTAL_ADDRESS },
  { name: 'casilla de respuesta', value: BOLETIN_PRIVACY_REPLY_MAILBOX },
];

/** A value missing is one that is empty or still a [bracketed] placeholder. */
function stillMissing(value: string): boolean {
  return /^\[.*\]$/.test(value.trim()) || value.trim() === '';
}

/** The privacy paragraph's values missing, by name, in the order of the text. Empty when all are given. */
export function boletinPrivacyValuesMissing(values: readonly BoletinPrivacyValue[] = PRIVACY_VALUES): string[] {
  return values.filter((entry) => stillMissing(entry.value)).map((entry) => entry.name);
}

/** The words that a legal adviser must write: each placeholder says so. */
const LEGAL_PLACEHOLDER = '[Texto pendiente: debe redactarlo el asesor legal de su organización.';

export const BOLETIN_WORDING = {
  version: BOLETIN_WORDING_VERSION,

  /** 1. The form at /boletin. */
  form: {
    title: 'Boletín',
    lead: 'Recibe nuestro boletín en tu correo.',
    emailLabel: 'Correo electrónico',
    nameLabel: 'Nombre',
    nameHint: 'opcional',
    /** The one box (unticked, required). The server stores nothing without it. PLACEHOLDER: legal text. */
    consentBox: `${LEGAL_PLACEHOLDER} Lo que la persona declara y acepta al marcar esta casilla.]`,
    /** Under the box; the last words (`privacyLinkText`) link to the privacy policy. PLACEHOLDER: legal text. */
    consentNote: `${LEGAL_PLACEHOLDER} Para qué se usará el correo y cómo darse de baja.] Más información en nuestra`,
    privacyLinkText: 'Política de privacidad',
    /** Your privacy policy page. */
    privacyHref: '/privacidad',
    button: 'Suscribirme',
    errors: {
      consentMissing: 'Para suscribirte necesitamos que marques la casilla.',
      invalidAddress: 'Revisa el correo electrónico: parece incompleto.',
      tooManyAttempts: 'Hemos recibido muchos intentos. Vuelve a probar en unos minutos.',
    },
  },

  /** 2. After sending: the same for everybody. */
  received: {
    title: 'Revisa tu correo',
    text: 'Si la dirección puede suscribirse, te enviamos un mensaje para confirmar. El enlace vale 30 días. Si no lo ves, mira en la carpeta de correo no deseado.',
  },

  /** 3. The confirmation email. */
  confirmationEmail: {
    subject: 'Confirma tu suscripción al boletín',
    previewLine: 'Recibimos una solicitud para suscribir esta dirección al boletín.',
    body: 'Recibimos una solicitud para suscribir esta dirección al boletín.\nSi fuiste tú, confirma con este botón. El enlace vale 30 días.',
    button: 'Confirmar suscripción',
    closing: 'Si no fuiste tú, no hagas nada: no te volveremos a escribir.',
  },

  /** 4. The confirmation page. */
  confirmPage: {
    ready: {
      title: 'Confirma tu suscripción',
      text: 'Un paso más: confirma que quieres recibir el boletín.',
      button: 'Confirmar suscripción',
    },
    done: {
      title: 'Suscripción confirmada',
      text: 'Listo. Puedes darte de baja cuando quieras desde el enlace que trae cada correo.',
    },
    invalid: {
      title: 'Este enlace ya no sirve',
      text: 'El enlace no es válido o ya venció. Puedes suscribirte de nuevo en la página del boletín.',
      linkText: 'página del boletín',
      href: '/boletin',
    },
  },

  /** 5. The preferences page. */
  preferencesPage: {
    title: 'Tus preferencias de correo',
    text: 'Elige qué quieres recibir.',
    save: 'Guardar cambios',
    saved: 'Guardamos tus preferencias.',
    leaveAll: 'Darme de baja de todo',
    leftAll: 'Ya no recibirás correos nuestros. Si cambias de opinión, puedes volver a suscribirte desde esta misma página.',
    /** Under a public list the person ticks. PLACEHOLDER: legal text. */
    joinNote: `${LEGAL_PLACEHOLDER} Lo que la persona acepta al marcar una lista.]`,
  },

  /**
   * 6. The paragraph for your privacy policy, under its own heading. PLACEHOLDER: legal text. It names who
   * processes the address, for what, on what basis, with which provider, for how long, and the person's rights;
   * all of that is your adviser's to write.
   */
  privacyParagraph: {
    title: 'Boletín por correo electrónico',
    text: `${LEGAL_PLACEHOLDER} Responsable (${BOLETIN_PRIVACY_LEGAL_NAME}, ${BOLETIN_PRIVACY_RUT}, ${BOLETIN_PRIVACY_POSTAL_ADDRESS}), finalidad, base legal, proveedor de envío, conservación y derechos de la persona, con la casilla ${BOLETIN_PRIVACY_REPLY_MAILBOX}.]`,
  },

  /** Short neutral labels the pages need (no promise, no consent, no legal basis in any of them). */
  pages: {
    /** How the site names a page in the browser tab («Boletín · Su organización»). */
    titleSuffix: ' · [Su organización]',
    /** While a link's state is read. */
    loading: 'Cargando',
    /** A failure of the request itself (the same words as the public routes' failure answer). */
    failed: 'Algo falló. Inténtalo de nuevo en un momento.',
    /** The (masked) address on the preferences page: the form's own label. */
    addressLabel: 'Correo electrónico',
  },
} as const;

/** What the kit needs of this file. */
export function boletinPublicWording(): PublicWording {
  return {
    versionId: BOLETIN_WORDING_VERSION,
    confirmationEmail: { ...BOLETIN_WORDING.confirmationEmail },
    consentMissing: BOLETIN_WORDING.form.errors.consentMissing,
    invalidAddress: BOLETIN_WORDING.form.errors.invalidAddress,
    tooManyAttempts: BOLETIN_WORDING.form.errors.tooManyAttempts,
  };
}
