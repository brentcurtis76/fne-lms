/**
 * Release 9, part 9c (L7): `renderEmail` refuses content outside the allow-list, so the tests that prove the
 * drawing itself stays harmless when a check was skipped draw through the template's own parts instead (the
 * document and the plain text), exactly as `renderEmail` does after its checks. For tests only.
 */
import * as React from 'react';
import { render } from '@react-email/render';
import { EmailDocument, renderText } from '../template';
import type { Brand, EmailContent, ListLinks } from '../types';

export async function drawUnchecked(brand: Brand, content: EmailContent, links: ListLinks = {}): Promise<{ html: string; text: string }> {
  const html = await render(React.createElement(EmailDocument, { brand, content, links }));
  return { html, text: renderText(brand, content, links) };
}
