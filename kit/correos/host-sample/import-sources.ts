/**
 * The host's own import sources: extra «bring people in» screens an app may have besides the kit's CSV import
 * (for example its own user table). The tabs between the Correos screens (`components/correos/CorreosNav.tsx`)
 * draw one tab per entry, after «Importar archivo». The sample host has none, so no tab leads to a page the app
 * does not have. To add one, write its page and route, widen `CorreosImportSourceKey`, and list it here (its
 * database source name goes in `public.correos_host_sources()`, see the kit's database README).
 * Safe in the browser: imports nothing.
 */
export type CorreosImportSourceKey = never;

export interface CorreosImportSource {
  key: CorreosImportSourceKey;
  href: string;
  label: string;
}

export const CORREOS_IMPORT_SOURCES: readonly CorreosImportSource[] = Object.freeze([]);
