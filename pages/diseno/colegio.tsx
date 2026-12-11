import React from 'react';
import type { GetServerSideProps } from 'next';
import { createPagesServerClient } from '@supabase/auth-helpers-nextjs';
import MainLayout from '../../components/layout/MainLayout';
import ColegioTablero, {
  ColegioElegir,
  colegioCrumbs,
  colegioTitle,
  type ColegioVista,
} from '../../components/gestor-nuevo/diseno/tableros/ColegioTablero';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../../lib/api-auth';
import { checkLegadosAccess, readSchoolName } from '../../lib/diseno/legados';
import { hasDirectivoPermission } from '../../lib/permissions/directivo';
import { parseSchoolId } from '../../lib/diseno/switch';
import { readColegioBoard, resolveYear } from '../../lib/diseno/tableros/readers';
import type { ColegioBoard } from '../../lib/diseno/tableros/shapes';

/**
 * «Diseño 2027 del colegio» (`/diseno/colegio`, PRD 9 screen 13) with its tabs «Contrapartes»
 * (`?vista=contrapartes`) and «Informe del colegio» (`?vista=informe`).
 *
 * The school: `?colegio=<school id>` (read with `parseSchoolId`). Without it, the caller's own school when they have
 * exactly one, found with the rules that already exist: «Legados»' rule (`checkLegadosAccess`: an FNE admin has
 * many schools; an assigned consultor has the switched-on schools assigned to them) and then the directivo rule
 * (`hasDirectivoPermission`: the school of the equipo directivo's role). A person with several schools is asked, in
 * a calm sentence, to open the board from the school's row on «Legados». No new database call is made for this.
 *
 * The board is read on the server with the person's own session (`diseno_board_counts` for the design year,
 * through the boards' reader): the database decides who sees it (equipo directivo of the school, assigned
 * consultores, FNE admins, while the school is on). Everybody else, a school that is off or unknown, a malformed
 * school id, an unknown `vista`, anybody signed out or held for a password change, and a failed read get the same
 * "not found" as a wrong address.
 */

type ColegioPageProps =
  | { kind: 'tablero'; schoolId: number; schoolName: string; board: ColegioBoard; vista: ColegioVista }
  | { kind: 'elegir'; year: number };

function parseVista(raw: string | string[] | undefined): ColegioVista | null {
  if (raw === undefined) return 'cursos';
  if (raw === 'cursos' || raw === 'contrapartes' || raw === 'informe') return raw;
  return null;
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

    if (schoolId === null) {
      let many = false;
      const access = await checkLegadosAccess({ userId: viewer.id, sessionClient, serviceClient });
      if (access.kind === 'admin') many = true;
      else if (access.kind === 'consultor') {
        if (access.schoolIds.length === 1) schoolId = access.schoolIds[0];
        else many = true;
      } else {
        const permission = await hasDirectivoPermission(serviceClient, viewer.id);
        if (permission.hasPermission && permission.via === 'equipo_directivo' && typeof permission.schoolId === 'number') {
          schoolId = permission.schoolId;
        }
      }
      if (many) {
        const year = await resolveYear(sessionClient, undefined);
        if (year === null) return { notFound: true };
        return { props: { kind: 'elegir', year } };
      }
      if (schoolId === null) return { notFound: true };
    }

    const year = await resolveYear(sessionClient, undefined);
    if (year === null) return { notFound: true };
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
      <MainLayout currentPage="diseno-colegio" pageTitle="" breadcrumbs={[{ label: 'Gestor de Cambio' }, { label: colegioTitle(props.year) }]}>
        <ColegioElegir year={props.year} />
      </MainLayout>
    );
  }
  return (
    <MainLayout
      currentPage="diseno-colegio"
      pageTitle=""
      breadcrumbs={colegioCrumbs(props.schoolId, props.board.year, props.vista)}
    >
      <ColegioTablero schoolId={props.schoolId} schoolName={props.schoolName} board={props.board} vista={props.vista} />
    </MainLayout>
  );
}
