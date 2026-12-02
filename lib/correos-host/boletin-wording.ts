/**
 * Every word of the public newsletter pages and the confirmation email, in ONE file, with the id of the text.
 * Source: handoffs/LEGAL-WORDING-r2-draft.md of the Correos work, approved by Brent on 26 Nov 2026 (sections 1 to 5
 * as written; section 6, the privacy paragraph, in "usted" under its own heading, as he worded it).
 *
 * The version id is stored with every consent the public side records (contact and membership
 * `consent_notice_version`): it names the text the person saw. Any change to the form's text (section 1) or to the
 * privacy paragraph (section 6) from now on gets a new id.
 *
 * The confirmation email's legal footer («razón social · dirección postal») is the brand file's footer
 * (`brand.ts`), built from the constants below.
 *
 * Plain text everywhere. The email's `body` and `closing` go through the kit's small markup (no HTML).
 */
import type { PublicWording } from '../correos';
import { LEGAL_IDENTITY } from '../legal/privacy-notice';

export const BOLETIN_WORDING_VERSION = 'boletin-2026-11-a';

/**
 * The four values of the privacy paragraph (section 6). The newsletter's controller is the same legal person as the
 * privacy policy's, so each value is taken from GENERA's `LEGAL_IDENTITY` (`lib/legal/privacy-notice.ts`): one
 * source, nothing typed twice. The test `__tests__/correos/boletin-privacy.test.tsx` checks that none is missing.
 */
export const BOLETIN_PRIVACY_LEGAL_NAME = LEGAL_IDENTITY.legalName;
/** The number only: the paragraph writes the word "RUT" before it, and `taxId` carries it too. */
export const BOLETIN_PRIVACY_RUT = LEGAL_IDENTITY.taxId.replace(/^\s*RUT\s+/i, '');
export const BOLETIN_PRIVACY_POSTAL_ADDRESS = `${LEGAL_IDENTITY.streetAddress}, ${LEGAL_IDENTITY.city}`;
export const BOLETIN_PRIVACY_REPLY_MAILBOX = LEGAL_IDENTITY.contactEmail;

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

/**
 * The privacy paragraph's values missing, by name, in the order of the text. Empty when all are given. The list to
 * check can be passed in (the test does, to prove an empty or bracketed value is still reported).
 */
export function boletinPrivacyValuesMissing(values: readonly BoletinPrivacyValue[] = PRIVACY_VALUES): string[] {
  return values.filter((entry) => stillMissing(entry.value)).map((entry) => entry.name);
}

export const BOLETIN_WORDING = {
  version: BOLETIN_WORDING_VERSION,

  /** 1. The form at /boletin. */
  form: {
    title: 'Boletín de Fundación Nueva Educación',
    lead: 'Recibe en tu correo novedades sobre nuestros programas, pasantías y publicaciones.',
    emailLabel: 'Correo electrónico',
    nameLabel: 'Nombre',
    nameHint: 'opcional',
    /** The one box (unticked, required): 18 or older AND accepts. The server stores nothing without it. */
    consentBox: 'Soy mayor de 18 años y acepto recibir el boletín de Fundación Nueva Educación en este correo.',
    /** Under the box; the last words ("Política de privacidad") link to the privacy policy. */
    consentNote: 'Usaremos tu correo solo para enviarte el boletín. Puedes darte de baja cuando quieras desde el enlace que trae cada correo. Más información en nuestra',
    privacyLinkText: 'Política de privacidad',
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
    subject: 'Confirma tu suscripción al boletín de Fundación Nueva Educación',
    /** The draft has no preview line: its first sentence is used, so no word outside the draft is added. */
    previewLine: 'Recibimos una solicitud para suscribir esta dirección al boletín de Fundación Nueva Educación.',
    body: 'Recibimos una solicitud para suscribir esta dirección al boletín de Fundación Nueva Educación.\nSi fuiste tú, confirma con este botón. El enlace vale 30 días.',
    button: 'Confirmar suscripción',
    closing: 'Si no fuiste tú, no hagas nada: no te volveremos a escribir.',
  },

  /** 4. The confirmation page. */
  confirmPage: {
    ready: {
      title: 'Confirma tu suscripción',
      text: 'Un paso más: confirma que quieres recibir el boletín de Fundación Nueva Educación.',
      button: 'Confirmar suscripción',
    },
    done: {
      title: 'Suscripción confirmada',
      text: 'Listo. Desde ahora recibirás nuestro boletín. Puedes darte de baja cuando quieras desde el enlace que trae cada correo.',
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
    text: 'Elige qué quieres recibir de Fundación Nueva Educación.',
    save: 'Guardar cambios',
    saved: 'Guardamos tus preferencias.',
    leaveAll: 'Darme de baja de todo',
    leftAll: 'Ya no recibirás correos nuestros. Si cambias de opinión, puedes volver a suscribirte desde esta misma página.',
    /** Under a public list the person ticks. */
    joinNote: 'Al marcarla aceptas recibir este boletín en tu correo.',
  },

  /**
   * 6. The paragraph for the privacy policy, shown in `components/PrivacyPolicyContent.tsx` under its own heading
   * (`title`, in the policy's heading style). In "usted", like the rest of the policy; the pages and emails above
   * keep "tú". The four values come from the constants above.
   */
  privacyParagraph: {
    title: 'Boletín por correo electrónico',
    text: `Si usted se suscribe a nuestro boletín, ${BOLETIN_PRIVACY_LEGAL_NAME}, RUT ${BOLETIN_PRIVACY_RUT}, con domicilio en ${BOLETIN_PRIVACY_POSTAL_ADDRESS}, trata su correo electrónico y, si lo entrega, su nombre, con el único fin de enviarle novedades de la Fundación. Lo hacemos sobre la base de su consentimiento, que puede retirar en cualquier momento con el enlace de baja que trae cada correo o escribiendo a ${BOLETIN_PRIVACY_REPLY_MAILBOX}. Guardamos la fecha en que aceptó y el texto que aceptó. Registramos si cada correo fue entregado, si se abrió y si se hizo clic en sus enlaces, para saber qué contenidos son útiles. El envío se hace a través de un proveedor de correo (Resend), que trata estos datos por encargo nuestro y puede hacerlo fuera de Chile; no entregamos su correo a nadie más. Conservamos sus datos mientras siga suscrito. Si se da de baja, guardamos solo lo necesario para no volver a escribirle. Puede pedir acceso a sus datos, su rectificación, su supresión, oponerse a su uso o pedir su portabilidad escribiendo a ${BOLETIN_PRIVACY_REPLY_MAILBOX}. El boletín es solo para personas mayores de 18 años.`,
  },

  /**
   * Short neutral labels the pages need that the draft does not word (no promise, no consent, no legal basis in
   * any of them). Everything else on the pages is the draft's text above.
   */
  pages: {
    /** The site's own way of naming a page in the browser tab («Equipo · Fundación Nueva Educación»). */
    titleSuffix: ' · Fundación Nueva Educación',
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
