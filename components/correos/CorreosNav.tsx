import React from 'react';
import { TabLinks } from '../ui/kit';
import { CORREOS_IMPORT_SOURCES, type CorreosImportSource, type CorreosImportSourceKey } from '../../lib/correos-host/import-sources';

/**
 * The row of tabs between the Correos screens. The admin sidebar's one «Correos» entry leads to the campaigns
 * list; from there these tabs reach every other Correos screen.
 *
 * The host's own import sources (`lib/correos-host/import-sources.ts`) come right after «Importar archivo», one tab
 * each; a host without any draws none, so no tab leads to a page the app does not have.
 */
export type CorreosSection = 'campanas' | 'listas' | 'contactos' | 'importar' | CorreosImportSourceKey | 'limite';

interface NavItem {
  key: CorreosSection;
  href: string;
  label: string;
}

const BEFORE_SOURCES: NavItem[] = [
  { key: 'campanas', href: '/admin/correos/campanas', label: 'Campañas' },
  { key: 'contactos', href: '/admin/correos/contactos', label: 'Contactos' },
  { key: 'listas', href: '/admin/correos/listas', label: 'Listas' },
  { key: 'importar', href: '/admin/correos/importar', label: 'Importar archivo' },
];

const AFTER_SOURCES: NavItem[] = [{ key: 'limite', href: '/admin/correos/limite-diario', label: 'Límite diario' }];

/** Every tab in order, for the host's import sources (the test passes its own list). */
export function correosNavItems(sources: readonly CorreosImportSource[] = CORREOS_IMPORT_SOURCES): NavItem[] {
  return [...BEFORE_SOURCES, ...sources.map((source) => ({ key: source.key, href: source.href, label: source.label })), ...AFTER_SOURCES];
}

const ITEMS = correosNavItems();

export function CorreosNav({ current }: { current: CorreosSection }) {
  return (
    <TabLinks
      label="Secciones de Correos"
      className="mt-4 overflow-x-auto"
      items={ITEMS.map((item) => ({
        href: item.href,
        label: item.label,
        current: item.key === current,
        'data-testid': `correos-nav-${item.key}`,
      }))}
    />
  );
}
