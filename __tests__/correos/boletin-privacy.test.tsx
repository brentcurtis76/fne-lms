// @vitest-environment jsdom
/**
 * W2 (the privacy policy's newsletter paragraph) and W1 (the footer link), Correos release 2.
 *
 * THE VALUES STILL MISSING. The paragraph names the controller, its RUT, its postal address and a reply mailbox.
 * Brent has not given them yet, so each is still the draft's [bracketed] placeholder (one constant each in
 * lib/correos-host/boletin-wording.ts). The test below lists them by name: when a value is given, its constant
 * changes and this list must be shortened in the same change. The release must not go out while it is not empty.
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

/** The draft's section 6, word for word (handoffs/LEGAL-WORDING-r2-draft.md of the Correos work). */
const DRAFT_SECTION_6 =
  'Si te suscribes a nuestro boletín, [razón social], RUT [RUT], con domicilio en [dirección postal], trata tu correo electrónico y, si lo entregas, tu nombre, con el único fin de enviarte novedades de la Fundación. Lo hacemos sobre la base de tu consentimiento, que puedes retirar en cualquier momento con el enlace de baja que trae cada correo o escribiendo a [casilla de respuesta]. Guardamos la fecha en que aceptaste y el texto que aceptaste. Registramos si cada correo fue entregado, si se abrió y si se hizo clic en sus enlaces, para saber qué contenidos son útiles. El envío se hace a través de un proveedor de correo (Resend), que trata estos datos por encargo nuestro y puede hacerlo fuera de Chile; no entregamos tu correo a nadie más. Conservamos tus datos mientras sigas suscrito. Si te das de baja, guardamos solo lo necesario para no volver a escribirte. Puedes pedir acceso a tus datos, su rectificación, su supresión, oponerte a su uso o pedir su portabilidad escribiendo a [casilla de respuesta]. El boletín es solo para personas mayores de 18 años.';

describe('W2: the privacy policy has the newsletter paragraph', () => {
  it('THE VALUES STILL MISSING (Brent gives them; the release waits): razón social, RUT, dirección postal, casilla de respuesta', () => {
    expect(boletinPrivacyValuesMissing()).toEqual(['razón social', 'RUT', 'dirección postal', 'casilla de respuesta']);
  });

  it('a value still missing is the draft’s own placeholder, never an invented value', () => {
    expect(BOLETIN_PRIVACY_LEGAL_NAME).toBe('[razón social]');
    expect(BOLETIN_PRIVACY_RUT).toBe('[RUT]');
    expect(BOLETIN_PRIVACY_POSTAL_ADDRESS).toBe('[dirección postal]');
    expect(BOLETIN_PRIVACY_REPLY_MAILBOX).toBe('[casilla de respuesta]');
    // With all four still missing, the paragraph is the draft's text exactly.
    expect(BOLETIN_WORDING.privacyParagraph.text).toBe(DRAFT_SECTION_6);
  });

  it('a bracket remains on the page exactly while a value is missing', () => {
    const hasBracket = /\[[^\]]+\]/.test(BOLETIN_WORDING.privacyParagraph.text);
    expect(hasBracket).toBe(boletinPrivacyValuesMissing().length > 0);
  });

  it('the policy shows the paragraph, with its title, inside the policy text', () => {
    render(<PrivacyPolicyContent />);
    const paragraph = screen.getByTestId('privacy-boletin');
    expect(paragraph).toHaveTextContent(BOLETIN_WORDING.privacyParagraph.title);
    expect(paragraph.textContent!.replace(/\s+/g, ' ')).toContain(BOLETIN_WORDING.privacyParagraph.text);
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
