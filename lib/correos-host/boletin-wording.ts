/**
 * Every word of the public newsletter pages and the confirmation email, in ONE file, with the id of the text.
 * Source: handoffs/LEGAL-WORDING-r2-draft.md of the Correos work (a DRAFT until Brent approves it).
 *
 * The version id is stored with every consent the public side records (contact and membership
 * `consent_notice_version`): it names the text the person saw. Any change to the form's text (section 1) or to the
 * privacy paragraph (section 6) after approval gets a new id.
 *
 * The confirmation email's legal footer ("[razón social] · [dirección postal]") is the brand file's footer
 * (`brand.ts`), still a placeholder until Brent gives the values.
 *
 * Plain text everywhere. The email's `body` and `closing` go through the kit's small markup (no HTML).
 */
import type { PublicWording } from '../correos';

export const BOLETIN_WORDING_VERSION = 'boletin-2026-11-a';

/**
 * The four values of the privacy paragraph (section 6) that Brent has not given yet. ONE constant each; each stays
 * the draft's own placeholder, word for word, until he gives the value. Nothing here is invented, and the brand file
 * (`brand.ts`) has none of them: its `name` is the nombre de fantasía, not the razón social. The test
 * `__tests__/correos/boletin-privacy.test.ts` lists the values still missing, so the release cannot go out with a
 * bracket on a page by oversight.
 */
export const BOLETIN_PRIVACY_LEGAL_NAME = '[razón social]';
export const BOLETIN_PRIVACY_RUT = '[RUT]';
export const BOLETIN_PRIVACY_POSTAL_ADDRESS = '[dirección postal]';
export const BOLETIN_PRIVACY_REPLY_MAILBOX = '[casilla de respuesta]';

const PRIVACY_VALUES = [
  { name: 'razón social', value: BOLETIN_PRIVACY_LEGAL_NAME },
  { name: 'RUT', value: BOLETIN_PRIVACY_RUT },
  { name: 'dirección postal', value: BOLETIN_PRIVACY_POSTAL_ADDRESS },
  { name: 'casilla de respuesta', value: BOLETIN_PRIVACY_REPLY_MAILBOX },
] as const;

/** A value still missing is one that is still a [bracketed] placeholder. */
function stillMissing(value: string): boolean {
  return /^\[.*\]$/.test(value.trim()) || value.trim() === '';
}

/** The privacy paragraph's values still missing, by name, in the order of the text. Empty when all are given. */
export function boletinPrivacyValuesMissing(): string[] {
  return PRIVACY_VALUES.filter((entry) => stillMissing(entry.value)).map((entry) => entry.name);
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
   * 6. The paragraph for the privacy policy, shown in `components/PrivacyPolicyContent.tsx`. The four values Brent
   * has not given yet come from the constants above (still the draft's placeholders).
   */
  privacyParagraph: {
    title: 'Boletín por correo electrónico.',
    text: `Si te suscribes a nuestro boletín, ${BOLETIN_PRIVACY_LEGAL_NAME}, RUT ${BOLETIN_PRIVACY_RUT}, con domicilio en ${BOLETIN_PRIVACY_POSTAL_ADDRESS}, trata tu correo electrónico y, si lo entregas, tu nombre, con el único fin de enviarte novedades de la Fundación. Lo hacemos sobre la base de tu consentimiento, que puedes retirar en cualquier momento con el enlace de baja que trae cada correo o escribiendo a ${BOLETIN_PRIVACY_REPLY_MAILBOX}. Guardamos la fecha en que aceptaste y el texto que aceptaste. Registramos si cada correo fue entregado, si se abrió y si se hizo clic en sus enlaces, para saber qué contenidos son útiles. El envío se hace a través de un proveedor de correo (Resend), que trata estos datos por encargo nuestro y puede hacerlo fuera de Chile; no entregamos tu correo a nadie más. Conservamos tus datos mientras sigas suscrito. Si te das de baja, guardamos solo lo necesario para no volver a escribirte. Puedes pedir acceso a tus datos, su rectificación, su supresión, oponerte a su uso o pedir su portabilidad escribiendo a ${BOLETIN_PRIVACY_REPLY_MAILBOX}. El boletín es solo para personas mayores de 18 años.`,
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
