// @vitest-environment node
/**
 * Release 5, the kit's package: the tabs between the Correos screens draw the host's import sources
 * (`lib/correos-host/import-sources.ts`) instead of naming GENERA's two by hand. For GENERA nothing changes: the same
 * seven tabs, in the same order, with the same addresses, words and test ids as before. For the kit's sample host
 * the pasantías tab is gone, so a copied screen links to no page the app does not have; since release 7 the sample
 * lists the kit's own screen «add the users of your platform» (`usuarios`), which the kit holds.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/router', () => ({ useRouter: () => ({ pathname: '/admin/correos/campanas', query: {}, asPath: '/admin/correos/campanas' }) }));

import { CorreosNav, correosNavItems } from '../../components/correos/CorreosNav';
import { CORREOS_IMPORT_SOURCES } from '../../lib/correos-host/import-sources';
import { CORREOS_IMPORT_SOURCES as SAMPLE_SOURCES } from '../../kit/correos/host-sample/import-sources';

/** The tabs exactly as GENERA drew them before the change (CorreosNav.tsx, release 4). */
const BEFORE = [
  { key: 'campanas', href: '/admin/correos/campanas', label: 'Campañas' },
  { key: 'contactos', href: '/admin/correos/contactos', label: 'Contactos' },
  { key: 'listas', href: '/admin/correos/listas', label: 'Listas' },
  { key: 'importar', href: '/admin/correos/importar', label: 'Importar archivo' },
  { key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios de la plataforma' },
  { key: 'pasantias', href: '/admin/correos/pasantias', label: 'Interesados en pasantías' },
  { key: 'limite', href: '/admin/correos/limite-diario', label: 'Límite diario' },
];

describe('the Correos tabs and the host import sources', () => {
  it("GENERA's host lists its two sources, so its tabs are exactly the seven of before", () => {
    expect(CORREOS_IMPORT_SOURCES.map((source) => source.key)).toEqual(['usuarios', 'pasantias']);
    expect(correosNavItems()).toEqual(BEFORE);
  });

  it("GENERA's rendered tabs keep every address, word and test id, in order", () => {
    const html = renderToStaticMarkup(<CorreosNav current="usuarios" />);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(hrefs).toEqual(BEFORE.map((item) => item.href));
    for (const item of BEFORE) {
      expect(html).toContain(`data-testid="correos-nav-${item.key}"`);
      expect(html).toContain(item.label);
    }
    expect(html).toMatch(/href="\/admin\/correos\/usuarios"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/admin\/correos\/usuarios"/);
  });

  it("the kit's sample host lists only the kit's people screen, so no tab leads to the pasantías page", () => {
    expect(SAMPLE_SOURCES).toEqual([{ key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios de la aplicación' }]);
    const items = correosNavItems(SAMPLE_SOURCES);
    expect(items.map((item) => item.key)).toEqual(['campanas', 'contactos', 'listas', 'importar', 'usuarios', 'limite']);
    expect(items.some((item) => /pasantias/.test(item.href))).toBe(false);
  });

  it('a host source is drawn right after «Importar archivo», before «Límite diario»', () => {
    const items = correosNavItems([{ key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios' }]);
    expect(items.map((item) => item.key)).toEqual(['campanas', 'contactos', 'listas', 'importar', 'usuarios', 'limite']);
  });
});
