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

  /** 6. The paragraph for the privacy policy. The [bracketed] values are Brent's to give. */
  privacyParagraph: {
    title: 'Boletín por correo electrónico.',
    text:
      'Si te suscribes a nuestro boletín, [razón social], RUT [RUT], con domicilio en [dirección postal], trata tu correo electrónico y, si lo entregas, tu nombre, con el único fin de enviarte novedades de la Fundación. Lo hacemos sobre la base de tu consentimiento, que puedes retirar en cualquier momento con el enlace de baja que trae cada correo o escribiendo a [casilla de respuesta]. Guardamos la fecha en que aceptaste y el texto que aceptaste. Registramos si cada correo fue entregado, si se abrió y si se hizo clic en sus enlaces, para saber qué contenidos son útiles. El envío se hace a través de un proveedor de correo (Resend), que trata estos datos por encargo nuestro y puede hacerlo fuera de Chile; no entregamos tu correo a nadie más. Conservamos tus datos mientras sigas suscrito. Si te das de baja, guardamos solo lo necesario para no volver a escribirte. Puedes pedir acceso a tus datos, su rectificación, su supresión, oponerte a su uso o pedir su portabilidad escribiendo a [casilla de respuesta]. El boletín es solo para personas mayores de 18 años.',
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
