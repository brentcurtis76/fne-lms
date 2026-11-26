// @vitest-environment jsdom
/**
 * W2 (the privacy policy's newsletter paragraph) and W1 (the footer link), Correos release 2.
 *
 * The paragraph names the controller, its RUT, its postal address and a reply mailbox. Brent approved them on
 * 26 Nov 2026: they are the privacy policy's own controller values (`LEGAL_IDENTITY`), taken from there by the
 * constants in lib/correos-host/boletin-wording.ts. The paragraph is in "usted" under its own heading.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import '@testing-library/jest-dom';
import PrivacyPolicyContent from '../../components/PrivacyPolicyContent';
import SiteLayout from '../../components/site/SiteLayout';
import {
  BOLETIN_PRIVACY_LEGAL_NAME,
  BOLETIN_PRIVACY_POSTAL_ADDRESS,
  BOLETIN_PRIVACY_REPLY_MAILBOX,
  BOLETIN_PRIVACY_RUT,
  BOLETIN_WORDING,
  boletinPrivacyValuesMissing,
} from '../../lib/correos-host/boletin-wording';
import { LEGAL_IDENTITY } from '../../lib/legal/privacy-notice';

/** Brent's approved text of 26 Nov 2026, word for word, with the values interpolated. */
const APPROVED_SECTION_6 =
  'Si usted se suscribe a nuestro boletín, Fundación Instituto Relacional, RUT 65.166.503-5, con domicilio en Carlos Silva Vildósola 10448, La Reina, Santiago, trata su correo electrónico y, si lo entrega, su nombre, con el único fin de enviarle novedades de la Fundación. Lo hacemos sobre la base de su consentimiento, que puede retirar en cualquier momento con el enlace de baja que trae cada correo o escribiendo a info@nuevaeducacion.org. Guardamos la fecha en que aceptó y el texto que aceptó. Registramos si cada correo fue entregado, si se abrió y si se hizo clic en sus enlaces, para saber qué contenidos son útiles. El envío se hace a través de un proveedor de correo (Resend), que trata estos datos por encargo nuestro y puede hacerlo fuera de Chile; no entregamos su correo a nadie más. Conservamos sus datos mientras siga suscrito. Si se da de baja, guardamos solo lo necesario para no volver a escribirle. Puede pedir acceso a sus datos, su rectificación, su supresión, oponerse a su uso o pedir su portabilidad escribiendo a info@nuevaeducacion.org. El boletín es solo para personas mayores de 18 años.';

describe('W2: the privacy policy has the newsletter paragraph', () => {
  it('no value is missing: razón social, RUT, dirección postal and casilla de respuesta are all given', () => {
    expect(boletinPrivacyValuesMissing()).toEqual([]);
  });

  it('a value that is empty or still a [bracketed] placeholder is still reported, by name, in order', () => {
    expect(
      boletinPrivacyValuesMissing([
        { name: 'razón social', value: '[razón social]' },
        { name: 'RUT', value: '65.166.503-5' },
        { name: 'dirección postal', value: '   ' },
        { name: 'casilla de respuesta', value: ' [casilla de respuesta] ' },
      ])
    ).toEqual(['razón social', 'dirección postal', 'casilla de respuesta']);
  });

  it('each value is the privacy policy’s own controller value (one source: LEGAL_IDENTITY)', () => {
    expect(BOLETIN_PRIVACY_LEGAL_NAME).toBe(LEGAL_IDENTITY.legalName);
    expect(`RUT ${BOLETIN_PRIVACY_RUT}`).toBe(LEGAL_IDENTITY.taxId);
    expect(BOLETIN_PRIVACY_POSTAL_ADDRESS).toBe(`${LEGAL_IDENTITY.streetAddress}, ${LEGAL_IDENTITY.city}`);
    expect(BOLETIN_PRIVACY_REPLY_MAILBOX).toBe(LEGAL_IDENTITY.contactEmail);
  });

  it('the paragraph is Brent’s approved text exactly, in "usted", with no "RUT RUT" and no bracket', () => {
    expect(BOLETIN_WORDING.privacyParagraph.title).toBe('Boletín por correo electrónico');
    expect(BOLETIN_WORDING.privacyParagraph.text).toBe(APPROVED_SECTION_6);
    expect(BOLETIN_WORDING.privacyParagraph.text).not.toMatch(/RUT\s+RUT/);
    expect(BOLETIN_WORDING.privacyParagraph.text).not.toMatch(/\[[^\]]+\]/);
    expect(BOLETIN_WORDING.privacyParagraph.text).not.toMatch(/\b(te|tu|tus|puedes|aceptaste|sigas)\b/);
  });

  it('the version id of the text stays boletin-2026-11-a (nothing of it was live before this approved text)', () => {
    expect(BOLETIN_WORDING.version).toBe('boletin-2026-11-a');
  });

  it('the policy shows the paragraph under its own heading, in the policy’s heading style', () => {
    render(<PrivacyPolicyContent />);
    const heading = screen.getByTestId('privacy-boletin-heading');
    expect(heading.tagName).toBe('H3');
    expect(heading).toHaveTextContent(/^Boletín por correo electrónico$/);
    const sectionHeading = screen.getByRole('heading', { name: '6. Sus Derechos' });
    expect(heading.className).toBe(sectionHeading.className);
    const paragraph = screen.getByTestId('privacy-boletin');
    expect(heading.nextElementSibling).toBe(paragraph);
    expect(paragraph.textContent!.replace(/\s+/g, ' ').trim()).toBe(BOLETIN_WORDING.privacyParagraph.text);
  });

  it('the form links to the policy', () => {
    expect(BOLETIN_WORDING.form.privacyHref).toBe('/privacidad');
  });
});

describe('W1: the website footer has one text link «Boletín» to /boletin', () => {
  it('exactly one, a plain link in the «Navegación» list like its neighbours', () => {
    const html = renderToStaticMarkup(
      <SiteLayout active="inicio" title="Prueba" description="Prueba">
        <p>contenido</p>
      </SiteLayout>
    );
    const page = new DOMParser().parseFromString(html, 'text/html');
    const footer = page.querySelector('footer.pie-s')!;
    const links = Array.from(footer.querySelectorAll('a')).filter((a) => a.getAttribute('href') === '/boletin');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Boletín');
    const item = links[0].closest('li')!;
    expect(item.parentElement!.previousElementSibling!.textContent).toBe('Navegación');
    // No form, banner or pop-up in the footer.
    expect(footer.querySelector('form, input, dialog')).toBeNull();
    // Nothing else links to /boletin from the layout (not the nav).
    expect(page.querySelectorAll('a[href="/boletin"]')).toHaveLength(1);
  });
});
