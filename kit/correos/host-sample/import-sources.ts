/**
 * The host's own import sources: extra «bring people in» screens an app has besides the kit's CSV import. The tabs
 * between the Correos screens (`components/correos/CorreosNav.tsx`) draw one tab per entry, after «Importar archivo»,
 * so no tab leads to a page the app does not have.
 *
 * The sample lists the kit's screen «add the users of your platform» (`pages/admin/correos/usuarios.tsx`), whose
 * people, filters, check, source name and words come from `people.ts` in this folder. Its key is `usuarios` (the
 * screen draws its own tab as current with that key); keep the label equal to `PEOPLE.screen.title`. An app that
 * does not want the screen takes its entry out of the list (no tab is drawn; keep `'usuarios'` in the key type for
 * as long as the page file stays), or deletes the page, its route and `people.ts` and sets the key type to `never`.
 * Another screen of your own: write its page and route, widen `CorreosImportSourceKey`, and list it here (its
 * database source name goes in `public.correos_host_sources()`, see the kit's database README).
 * Safe in the browser: imports nothing.
 */
export type CorreosImportSourceKey = 'usuarios';

export interface CorreosImportSource {
  key: CorreosImportSourceKey;
  href: string;
  label: string;
}

export const CORREOS_IMPORT_SOURCES: readonly CorreosImportSource[] = Object.freeze([
  { key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios de la aplicación' },
]);
