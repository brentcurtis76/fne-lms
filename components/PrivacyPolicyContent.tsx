import React from 'react';
import {
  LEGAL_IDENTITY,
  PRIVACY_NOTICE_UPDATED_LABEL,
  PRIVACY_NOTICE_VERSION,
} from '../lib/legal/privacy-notice';
import { BOLETIN_WORDING } from '../lib/correos-host/boletin-wording';

/**
 * Privacy policy body (Ley 21.719), shared by the footer modal
 * (PrivacyPolicyModal) and the standalone public page (/privacidad) that the
 * signup consent checkboxes link to.
 *
 * The update date and version come from constants, not the clock: consent
 * records cite the notice version they were given, so what this page shows must
 * be the same on every request.
 *
 * The controller is named from {@link LEGAL_IDENTITY}, never hard-coded: the
 * name the audience knows is a nombre de fantasía, so every block that speaks
 * of the responsable shows it together with the razón social, RUT and postal
 * address (Appendix A-10). Later references use the short form «FNE», defined
 * in the identification block below.
 */
export default function PrivacyPolicyContent() {
  return (
    <div className="prose prose-gray max-w-none">
      <p className="text-sm text-gray-600 mb-4" data-testid="privacy-notice-version">
        Última actualización: {PRIVACY_NOTICE_UPDATED_LABEL} · Versión {PRIVACY_NOTICE_VERSION}
      </p>

      <p className="mb-4" data-testid="privacy-controller-identity">
        El responsable del tratamiento de sus datos personales es{' '}
        {LEGAL_IDENTITY.brandName} (razón social: {LEGAL_IDENTITY.legalName}, {LEGAL_IDENTITY.taxId}),
        con domicilio en {LEGAL_IDENTITY.streetAddress}, {LEGAL_IDENTITY.city}, {LEGAL_IDENTITY.country}
        {' '}(en adelante, «FNE»).
      </p>

      <h3 className="text-lg font-semibold mb-3">1. Información que Recopilamos</h3>
      <p className="mb-4">
        En FNE recopilamos información que usted nos proporciona directamente, tales como:
      </p>
      <ul className="list-disc pl-6 mb-4">
        <li>Nombre y apellidos</li>
        <li>Dirección de correo electrónico</li>
        <li>Institución educativa a la que pertenece</li>
        <li>Cargo o rol dentro de la institución</li>
        <li>Información de contacto profesional</li>
        <li>Contenido de mensajes y consultas enviadas a través de nuestros formularios</li>
      </ul>

      <h3 className="text-lg font-semibold mb-3">2. Uso de la Información</h3>
      <p className="mb-4">
        Utilizamos la información recopilada para los siguientes propósitos:
      </p>
      <ul className="list-disc pl-6 mb-4">
        <li>Responder a sus consultas y solicitudes de información</li>
        <li>Proporcionar acceso a nuestra plataforma educativa</li>
        <li>Enviar comunicaciones sobre nuestros programas y servicios educativos</li>
        <li>Mejorar nuestros servicios y desarrollar nuevos programas</li>
        <li>Cumplir con obligaciones legales y regulatorias</li>
        <li>Generar estadísticas agregadas sobre el uso de nuestros servicios</li>
      </ul>

      <h3 className="text-lg font-semibold mb-3">3. Protección de Datos</h3>
      <p className="mb-4">
        Implementamos medidas de seguridad técnicas y organizativas apropiadas para proteger su información personal contra acceso no autorizado, alteración, divulgación o destrucción. Estas medidas incluyen:
      </p>
      <ul className="list-disc pl-6 mb-4">
        <li>Encriptación de datos en tránsito y en reposo</li>
        <li>Acceso restringido a información personal</li>
        <li>Monitoreo regular de nuestros sistemas</li>
        <li>Capacitación del personal en protección de datos</li>
      </ul>

      <h3 className="text-lg font-semibold mb-3">4. Compartir Información</h3>
      <p className="mb-4">
        No vendemos, alquilamos ni compartimos su información personal con terceros, excepto en los siguientes casos:
      </p>
      <ul className="list-disc pl-6 mb-4">
        <li>Con su consentimiento explícito</li>
        <li>Para cumplir con requerimientos legales</li>
        <li>Con proveedores de servicios que nos ayudan a operar nuestra plataforma (bajo acuerdos de confidencialidad)</li>
        <li>Para proteger los derechos y seguridad de FNE, nuestros usuarios o el público</li>
      </ul>

      <h3 className="text-lg font-semibold mb-3">5. Retención de Datos</h3>
      <p className="mb-4">
        Conservamos su información personal durante el tiempo necesario para cumplir con los propósitos descritos en esta política, a menos que la ley requiera o permita un período de retención más largo.
      </p>

      <h3 className="text-lg font-semibold mb-3">6. Sus Derechos</h3>
      <p className="mb-4">
        Usted tiene derecho a:
      </p>
      <ul className="list-disc pl-6 mb-4">
        <li>Acceder a su información personal</li>
        <li>Corregir datos inexactos o incompletos</li>
        <li>Solicitar la eliminación de sus datos</li>
        <li>Oponerse al procesamiento de sus datos</li>
        <li>Solicitar la portabilidad de sus datos</li>
        <li>Retirar su consentimiento en cualquier momento</li>
      </ul>

      {/* The newsletter (Correos release 2, W2): the wording file's heading and paragraph, word for word. The
          heading has no number, as Brent worded it, so the sections after it keep theirs. */}
      <h3 className="text-lg font-semibold mb-3" data-testid="privacy-boletin-heading">
        {BOLETIN_WORDING.privacyParagraph.title}
      </h3>
      <p className="mb-4" data-testid="privacy-boletin">
        {BOLETIN_WORDING.privacyParagraph.text}
      </p>

      <h3 className="text-lg font-semibold mb-3">7. Cookies y Tecnologías Similares</h3>
      <p className="mb-4">
        Utilizamos cookies y tecnologías similares para mejorar su experiencia en nuestro sitio web, analizar el tráfico y personalizar el contenido. Puede configurar su navegador para rechazar cookies, aunque esto podría afectar algunas funcionalidades del sitio.
      </p>

      <h3 className="text-lg font-semibold mb-3">8. Menores de Edad</h3>
      <p className="mb-4">
        Nuestros servicios están dirigidos a profesionales de la educación. No recopilamos intencionalmente información personal de menores de 18 años sin el consentimiento de sus padres o tutores.
      </p>

      <h3 className="text-lg font-semibold mb-3">9. Cambios a esta Política</h3>
      <p className="mb-4">
        Podemos actualizar esta política de privacidad periódicamente. Le notificaremos sobre cambios significativos publicando la nueva política en nuestro sitio web y actualizando la fecha de &quot;última actualización&quot;.
      </p>

      <h3 className="text-lg font-semibold mb-3">10. Contacto</h3>
      <p className="mb-4">
        Si tiene preguntas sobre esta política de privacidad o sobre el tratamiento de sus datos personales, puede contactarnos en:
      </p>
      <div className="bg-gray-50 p-4 rounded-lg" data-testid="privacy-contact-block">
        <p className="font-semibold">{LEGAL_IDENTITY.brandName}</p>
        <p>Razón social: {LEGAL_IDENTITY.legalName} · {LEGAL_IDENTITY.taxId}</p>
        <p>
          Email:{' '}
          <a
            href={`mailto:${LEGAL_IDENTITY.contactEmail}`}
            className="text-blue-600 hover:underline"
          >
            {LEGAL_IDENTITY.contactEmail}
          </a>
        </p>
        <p>
          Dirección: {LEGAL_IDENTITY.streetAddress}, {LEGAL_IDENTITY.city}, {LEGAL_IDENTITY.country}
        </p>
      </div>
    </div>
  );
}
