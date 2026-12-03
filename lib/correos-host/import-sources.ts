/**
 * The host's own import sources: the extra «bring people in» screens this app has besides the kit's CSV import
 * (release 5, the kit's package). The tabs between the Correos screens (`components/correos/CorreosNav.tsx`) draw
 * one tab per entry, after «Importar archivo», so a copied screen never links to a page the app does not have.
 *
 * GENERA has two: its platform users and the people who ticked the newsletter box on the internship form. Both
 * screens, their routes and their adapters (`staff.ts`, `pasantias.ts`) are GENERA's alone and stay out of the kit;
 * the kit's sample host lists none. Safe in the browser: imports nothing.
 */
export type CorreosImportSourceKey = 'usuarios' | 'pasantias';

export interface CorreosImportSource {
  key: CorreosImportSourceKey;
  href: string;
  label: string;
}

export const CORREOS_IMPORT_SOURCES: readonly CorreosImportSource[] = Object.freeze([
  { key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios de la plataforma' },
  { key: 'pasantias', href: '/admin/correos/pasantias', label: 'Interesados en pasantías' },
]);
