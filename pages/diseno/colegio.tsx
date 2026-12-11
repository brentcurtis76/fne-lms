import React from 'react';
import type { GetServerSideProps } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import ColegioTablero, {
  COLEGIO_CURRENT_PAGE,
  ColegioElegir,
  colegioCrumbs,
  colegioTitle,
  type ColegioOpcion,
  type ColegioVista,
} from '../../components/gestor-nuevo/diseno/tableros/ColegioTablero';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { checkLegadosAccess, readLegadosList, readSchoolName } from '../../lib/diseno/legados';
import { isDisenoOnForCaller, parseSchoolId } from '../../lib/diseno/switch';
import { readColegioBoard, resolveYear } from '../../lib/diseno/tableros/readers';
import type { ColegioBoard } from '../../lib/diseno/tableros/shapes';
import { getUserRoles } from '../../utils/roleUtils';

/**
 * «Diseño 2027 del colegio» (`/diseno/colegio`, PRD 9 screen 13) with its tabs «Contrapartes»
 * (`?vista=contrapartes`) and «Informe del colegio» (`?vista=informe`).
 *
 * The school: `?colegio=<school id>` (read with `parseSchoolId`). Without it, the switched-on schools the person
 * oversees, found only with readers that already exist, on the server:
 *   - an FNE admin or an assigned consultor: what «Legados» reads for them (`checkLegadosAccess` and
 *     `readLegadosList`), keeping only the schools that are on;
 *   - an equipo directivo: ALL their own active `equipo_directivo` roles (`getUserRoles` with their own session;
 *     rows served from the roles cache are refused), each school kept only when `isDisenoOnForCaller` says it is on.
 * One school: straight to its board. Several: the list «Elige un colegio», each a link to `?colegio=<id>`. None:
 * not found. A school that is off never appears.
 *
 * The board is read on the server with the person's own session (`diseno_board_counts` for the design year,
 * through the boards' reader): the database decides who sees it (equipo directivo of the school, assigned
 * consultores, FNE admins, while the school is on). Everybody else, a school that is off or unknown, a malformed
 * school id, an unknown `vista`, anybody signed out or held for a password change, and a failed read get the same
 * "not found" as a wrong address.
 */

type ColegioPageProps =
  | { kind: 'tablero'; schoolId: number; schoolName: string; board: ColegioBoard; vista: ColegioVista }
  | { kind: 'elegir'; year: number; schools: ColegioOpcion[] };

function parseVista(raw: string | string[] | undefined): ColegioVista | null {
  if (raw === undefined) return 'cursos';
  if (raw === 'cursos' || raw === 'contrapartes' || raw === 'informe') return raw;
  return null;
}

function byName(a: ColegioOpcion, b: ColegioOpcion): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.id - b.id;
}

/** The switched-on schools the person oversees, by name; null when a read failed (the page then answers not found). */
async function schoolsOf(
  userId: string,
  sessionClient: SupabaseClient,
  serviceClient: SupabaseClient
): Promise<ColegioOpcion[] | null> {
  const found = new Map<number, string | null>();

  const access = await checkLegadosAccess({ userId, sessionClient, serviceClient });
  if (access.kind !== 'none') {
    const list = await readLegadosList({ access, sessionClient, serviceClient });
    if (list.kind !== 'ok') return null;
    for (const school of list.list.schools) if (school.enabled) found.set(school.id, school.name);
  }

  if (access.kind !== 'admin') {
    const roles = await getUserRoles(sessionClient, userId);
    for (const role of roles) {
      if (role.role_type !== 'equipo_directivo' || role.from_cache === true) continue;
      const schoolId = parseSchoolId(role.school_id);
      if (schoolId === null || found.has(schoolId)) continue;
      if (await isDisenoOnForCaller(sessionClient, schoolId)) found.set(schoolId, null);
    }
  }

  const schools: ColegioOpcion[] = [];
  for (const [id, known] of found) {
    const name = known ?? (await readSchoolName(serviceClient, id));
    if (name === null) return null;
    schools.push({ id, name });
  }
  return schools.sort(byName);
}

export const getServerSideProps: GetServerSideProps<ColegioPageProps> = async (context) => {
  try {
    const vista = parseVista(context.query?.vista);
    if (vista === null) return { notFound: true };
    const rawSchool = context.query?.colegio;
    let schoolId: number | null = null;
    if (rawSchool !== undefined) {
      schoolId = typeof rawSchool === 'string' ? parseSchoolId(rawSchool) : null;
      if (schoolId === null) return { notFound: true };
    }

    const viewer = await getServerSideUser(context);
    if (!viewer) return { notFound: true };
    const serviceClient = createServiceRoleClient();
    // The forced-password rule comes before anything is read for the person.
    const verdict = await getForcedPasswordChangeVerdict(serviceClient, viewer.id);
    if (verdict !== 'allowed') return { notFound: true };
    const sessionClient = createPagesServerClient(context);

    const year = await resolveYear(sessionClient, undefined);
    if (year === null) return { notFound: true };

    if (schoolId === null) {
      const schools = await schoolsOf(viewer.id, sessionClient, serviceClient);
      if (schools === null || schools.length === 0) return { notFound: true };
      if (schools.length > 1) return { props: { kind: 'elegir', year, schools } };
      schoolId = schools[0].id;
    }

    const result = await readColegioBoard(sessionClient, schoolId, year);
    if (result.kind !== 'ok') return { notFound: true };
    const schoolName = await readSchoolName(serviceClient, schoolId);
    if (schoolName === null) return { notFound: true };
    return { props: { kind: 'tablero', schoolId, schoolName, board: result.answer, vista } };
  } catch {
    return { notFound: true };
  }
};

export default function ColegioPage(props: ColegioPageProps) {
  if (props.kind === 'elegir') {
    return (
      <MainLayout
        currentPage={COLEGIO_CURRENT_PAGE}
        pageTitle=""
        breadcrumbs={[{ label: 'Gestor de Cambio' }, { label: colegioTitle(props.year) }]}
      >
        <ColegioElegir year={props.year} schools={props.schools} />
      </MainLayout>
    );
  }
  return (
    <MainLayout
      currentPage={COLEGIO_CURRENT_PAGE}
      pageTitle=""
      breadcrumbs={colegioCrumbs(props.schoolId, props.board.year, props.vista)}
    >
      <ColegioTablero schoolId={props.schoolId} schoolName={props.schoolName} board={props.board} vista={props.vista} />
    </MainLayout>
  );
}
