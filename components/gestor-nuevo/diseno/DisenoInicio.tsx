import Guia from './guias/Guia';
import Biblioteca from './guias/Biblioteca';
import React from 'react';
import { Badge, Button, Card, CardBody, PageHeader } from '../../ui/kit';
import type { DisenoCurso, DisenoHome } from '../../../lib/diseno/reader';
import type { DisenoCursoMas, DisenoHomeFull } from '../../../lib/diseno/inicio/shapes';
import MiInforme from './MiInforme';
import CursoDetalle from './inicio/CursoDetalle';
import DondeColaboro from './inicio/DondeColaboro';
import EsperanTuRespuesta from './inicio/EsperanTuRespuesta';
import { delSubject, subjectName } from './inicio/textos';

/**
 * Diseño 2027: the home «Diseño 2027». Release 2: «Mis cursos» (the courses and vías the person is a cargo of) and
 * «Mi informe 2026» (the informes of their 2026). Release 3 adds «Esperan tu respuesta» (first), on each card of
 * «Mis cursos» its collaborators, promesas by state and contraparte, and «Donde colaboro». A section with nothing
 * is not drawn, and a home whose release 3 parts are all empty is drawn exactly as release 2 drew it. Nothing of
 * release 4 is offered. Kit pieces only, so both looks hold.
 */

export const DISENO_INICIO_CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Diseño 2027' }];

function cursosLine(count: number): string {
  return count === 1 ? '1 curso a tu cargo' : `${count} cursos a tu cargo`;
}

/** Release 2's home has none of release 3's keys; release 3's may have them all empty. */
type Home = DisenoHome & Partial<DisenoHomeFull>;

function hasNewThings(home: Home): boolean {
  return (
    (home.misCursosMas?.length ?? 0) > 0 ||
    (home.dondeColaboro?.length ?? 0) > 0 ||
    (home.esperan?.promesas.length ?? 0) > 0 ||
    (home.esperan?.comentarios.length ?? 0) > 0
  );
}

/** A card exactly as release 2 drew it, unless the server gives it its release 3 extras (`mas`). */
function Curso({ curso, mas, principal }: { curso: DisenoCurso; mas?: DisenoCursoMas; principal: boolean }) {
  if (mas) return <CursoMas curso={curso} mas={mas} principal={principal} />;
  return (
    <li data-testid="mis-cursos-item">
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-gray-900">{`${curso.subjectLabel} · ${curso.year}`}</h3>
            <p className="mt-1 text-sm text-gray-700">{curso.schoolName}</p>
            <div className="mt-2">
              {curso.legadoEntregado ? (
                <Badge tone="success">Legado recibido</Badge>
              ) : (
                <Badge tone="neutral">Aún sin legado</Badge>
              )}
            </div>
          </div>
          <Button
            href={`/diseno/${curso.disenoId}`}
            variant="outline"
            size="sm"
            aria-label={`Abrir el diseño del ${curso.subjectLabel}`}
            data-testid="mis-cursos-abrir"
          >
            Abrir
          </Button>
        </CardBody>
      </Card>
    </li>
  );
}

/** A card with release 3's extras (picture 01-diseno-2027). Its «Abrir el diseño» is the screen's one yellow button on the first card only. */
function CursoMas({ curso, mas, principal }: { curso: DisenoCurso; mas: DisenoCursoMas; principal: boolean }) {
  const name = subjectName(curso.subjectLabel, curso.subjectKind);
  return (
    <li data-testid="mis-cursos-item">
      <Card leading={principal}>
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-gray-900">{`${name} · ${curso.year}`}</h3>
              <p className="mt-1 text-sm text-gray-700">{curso.schoolName}</p>
            </div>
            {curso.legadoEntregado ? (
              <Badge tone="success">Legado recibido</Badge>
            ) : (
              <Badge tone="neutral">Aún sin legado</Badge>
            )}
          </div>
          <CursoDetalle mas={mas} />
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gray-200 pt-4">
            <Button
              href={`/diseno/${curso.disenoId}`}
              variant={principal ? 'primary' : 'outline'}
              size="sm"
              aria-label={`Abrir el diseño ${delSubject(curso.subjectLabel, curso.subjectKind)}`}
              data-testid="mis-cursos-abrir"
            >
              Abrir el diseño
            </Button>
          </div>
        </CardBody>
      </Card>
    </li>
  );
}

export default function DisenoInicio({ home }: { home: Home }) {
  const nuevo = hasNewThings(home);
  const masById = new Map((home.misCursosMas ?? []).map((mas) => [mas.disenoId, mas] as const));
  const principalId = home.misCursos.find((curso) => masById.has(curso.disenoId))?.disenoId ?? null;
  return (
    <div data-testid="diseno-inicio" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        eyebrow="Gestor de Cambio"
        title="Diseño 2027"
        actions={<Biblioteca />}
        description={
          nuevo
            ? home.misCursos.length > 0
              ? 'Recibes el legado de tu curso y diseñas el año con quienes participan en él.'
              : 'Aquí está lo que espera tu respuesta y los diseños en los que participas.'
            : 'El legado de los cursos que tienes a cargo en 2027 y tu informe 2026.'
        }
      />

      {home.esperan ? <EsperanTuRespuesta esperan={home.esperan} /> : null}

      {home.misCursos.length > 0 ? (
        <section className="mt-8" aria-labelledby="mis-cursos-titulo" data-testid="mis-cursos">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="mis-cursos-titulo" className="text-xl font-semibold text-gray-900">
              Mis cursos
            </h2>
            <span className="text-sm text-gray-700">{cursosLine(home.misCursos.length)}</span>
          </div>
          {home.misCursos.some(course => course.subjectKind === 'course') && <Guia id="g01" />}
          <ul className="space-y-4">
            {home.misCursos.map((curso) => (
              <Curso
                key={curso.disenoId}
                curso={curso}
                mas={masById.get(curso.disenoId)}
                principal={curso.disenoId === principalId}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {home.miInforme.length > 0 ? (
        <section className="mt-8" aria-labelledby="mi-informe-titulo" data-testid="mi-informe-seccion">
          <h2 id="mi-informe-titulo" className="mb-3 text-xl font-semibold text-gray-900">
            Mi informe 2026
          </h2>
          <MiInforme informes={home.miInforme} />
        </section>
      ) : null}

      <DondeColaboro items={home.dondeColaboro ?? []} />
    </div>
  );
}
