/**
 * GENERA's people file for the kit's screen «Usuarios de la plataforma» (`pages/admin/correos/usuarios.tsx`) and its
 * route (`pages/api/admin/correos/usuarios.ts`), release 7. Thin on purpose: the people source is GENERA's own
 * `STAFF_SOURCE` (`staff.ts`: staff with an active role, filters «Colegio» and «Rol», source `profiles`, ceiling
 * 50,000, the same check per person at the moment of adding), and the words are exactly the ones the screen showed
 * on release 6. GENERA's alone: the kit holds the sample host's people file instead. Server only (the page reads
 * it in `getServerSideProps` and passes the words on as props).
 */
import { NOUNS } from '../correos/labels';
import type { PeopleHost } from '../correos/people-screen';
import { STAFF_SOURCE, type StaffCandidate } from './staff';

export const PEOPLE: PeopleHost<StaffCandidate> = {
  source: STAFF_SOURCE,
  screen: {
    pageTitle: 'Agregar usuarios de la plataforma',
    title: 'Usuarios de la plataforma',
    description:
      'Agrega a personas del equipo y de los colegios que tienen un rol activo. Se copian su nombre y su correo tal como están hoy.',
    searchLabel: 'Buscar usuarios por correo o nombre',
    emptyDescription: 'Solo aparecen usuarios con un rol activo y un correo válido.',
    hiddenReason: 'no tienen un correo válido o están vinculadas a un colegio de prueba',
    noun: NOUNS.usuario,
    columns: [
      { header: 'Nombre', fields: ['first_name', 'last_name'], fallback: 'email', primary: true },
      { header: 'Correo', fields: ['email'], address: true },
    ],
  },
};
