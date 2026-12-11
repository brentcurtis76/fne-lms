import React, { useCallback, useState } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  buttonClasses,
} from '../../ui/kit';
import type { LegadoSubject, LegadosSchoolAnswer } from '../../../lib/diseno/legados';
import CargarInforme from './CargarInforme';
import RetirarInforme from './RetirarInforme';
import { descargaInforme, diaTexto, momentoTexto, unirNombres, viaNombre } from './formato';

/**
 * «Legados» of one school (`/diseno/legados/<school id>`, Diseño 2027, release 2; PRD 5.2, screen 15): every
 * 2026 course and school vía with its state («Sin legado», «Legado cargado», «Entregado a …»), the informe's
 * current version, «Cargar informe» / «Cargar nueva versión», and for an FNE admin only the earlier and withdrawn
 * versions and «Retirar». One informe per course or vía and year (amendment A2). The list reads again from
 * GET /api/diseno/legados/colegio/<id> after each act, without reloading the page. Kit pieces only, so both
 * looks and a phone hold.
 */

export interface LegadosColegioProps {
  schoolId: number;
  schoolName: string;
  /** An FNE admin: earlier versions and «Retirar». */
  canWithdraw: boolean;
  initial: LegadosSchoolAnswer;
}

export const LEGADOS_COLEGIO_API = '/api/diseno/legados/colegio';

export function legadosColegioCrumbs(schoolName: string) {
  return [{ label: 'Gestor de Cambio' }, { label: 'Legados', href: '/diseno/legados' }, { label: schoolName }];
}

function subjectKey(s: LegadoSubject): string {
  return `${s.subject_kind}:${s.legacy_course_key ?? s.area ?? s.course_year_id ?? s.subject_label}`;
}

async function readSchool(schoolId: number): Promise<LegadosSchoolAnswer | null> {
  try {
    const response = await fetch(`${LEGADOS_COLEGIO_API}/${schoolId}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) return null;
    const body = (await response.json()) as LegadosSchoolAnswer | null;
    return body && Array.isArray(body.subjects) ? body : null;
  } catch {
    return null;
  }
}

function Estado({ subject }: { subject: LegadoSubject }) {
  if (subject.state === 'entregado') {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1" data-testid="legado-estado">
        <Badge tone="success">Entregado</Badge>{' '}
        <span className="whitespace-normal break-words text-sm">{subject.delivered_to.length > 0 ? `a ${unirNombres(subject.delivered_to)}` : ''}</span>
      </span>
    );
  }
  if (subject.state === 'cargado') {
    return (
      <span data-testid="legado-estado">
        <Badge tone="neutral">Legado cargado</Badge>
      </span>
    );
  }
  return (
    <span className="grid gap-1" data-testid="legado-estado">
      <span>
        <Badge tone="warning">Sin legado</Badge>
      </span>
      {!subject.loadable && <span className="whitespace-normal text-sm text-gray-600">Abre en 2027: no tiene informe de 2026.</span>}
    </span>
  );
}

function Versiones({ subject }: { subject: LegadoSubject }) {
  const [abierta, setAbierta] = useState(false);
  const earlier = subject.earlier ?? [];
  if (earlier.length === 0) return null;
  const listId = `versiones-${subjectKey(subject).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <div className="grid min-w-0 gap-2">
      <div>
        <Button variant="quiet" size="sm" aria-expanded={abierta} aria-controls={listId} onClick={() => setAbierta((v) => !v)}>
          {`Versiones anteriores (${earlier.length})`}
        </Button>
      </div>
      {abierta && (
        <ul id={listId} className="grid min-w-0 gap-3" data-testid="legado-versiones">
          {earlier.map((v) => (
            <li key={v.version_id} className="grid min-w-0 gap-0.5 text-sm" data-testid="legado-version">
              <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{`Versión ${v.version_no ?? '—'} · ${v.title}`}</span>
              <span className="text-gray-600">{`Cargada el ${momentoTexto(v.loaded_at)}${v.loaded_by_name ? ` por ${v.loaded_by_name}` : ''}`}</span>
              <span className="min-w-0 text-gray-600 [overflow-wrap:anywhere]" data-testid="legado-version-estado">
                {v.withdrawn_at
                  ? `Retirada el ${momentoTexto(v.withdrawn_at)}${v.withdrawn_by_name ? ` por ${v.withdrawn_by_name}` : ''}. Motivo: ${v.withdraw_reason ?? '—'}`
                  : 'Reemplazada por una versión posterior.'}
              </span>
              <span>
                <a href={descargaInforme(v.version_id)} className={buttonClasses({ variant: 'quiet', size: 'sm' })}>
                  Descargar
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Informe({ subject, isCourse }: { subject: LegadoSubject; isCourse: boolean }) {
  const current = subject.current;
  return (
    <div className="grid min-w-0 gap-2 whitespace-normal" data-testid="legado-informe">
      {current ? (
        <div className="grid min-w-0 gap-0.5 text-sm" data-testid="legado-vigente">
          <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" data-testid="legado-vigente-titulo">{current.title}</span>
          <span>{`Versión ${current.version_no ?? '—'} · escrito el ${diaTexto(current.written_on)}`}</span>
          {current.authors.length > 0 && <span className="min-w-0 [overflow-wrap:anywhere]">{`Autores: ${unirNombres(current.authors)}`}</span>}
          {isCourse && (
            <span>{`Cubre: ${current.covers_whole_course ? 'Todo el curso' : current.vias.map(viaNombre).join(', ') || '—'}`}</span>
          )}
          <span className="text-gray-600">
            {`Cargado el ${momentoTexto(current.loaded_at)}${current.loaded_by_name ? ` por ${current.loaded_by_name}` : ''}`}
          </span>
          <span>
            <a href={descargaInforme(current.version_id)} className={buttonClasses({ variant: 'quiet', size: 'sm' })}>
              Descargar
            </a>
          </span>
        </div>
      ) : (
        <span className="text-sm text-gray-600">—</span>
      )}
      <Versiones subject={subject} />
    </div>
  );
}

export default function LegadosColegio({ schoolId, schoolName, canWithdraw, initial }: LegadosColegioProps) {
  const [data, setData] = useState<LegadosSchoolAnswer>(initial);
  const [readFailed, setReadFailed] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [loading, setLoading] = useState<LegadoSubject | null>(null);
  const [withdrawing, setWithdrawing] = useState<LegadoSubject | null>(null);

  const reload = useCallback(async () => {
    const next = await readSchool(schoolId);
    if (next) {
      setData(next);
      setReadFailed(false);
    } else {
      setReadFailed(true);
    }
  }, [schoolId]);

  const courses = data.subjects.filter((s) => s.subject_kind === 'course');
  const vias = data.subjects.filter((s) => s.subject_kind === 'via');

  const tabla = (rows: LegadoSubject[], heading: string, isCourse: boolean) => (
    <Table stackOnPhone aria-label={heading}>
      <TableHead>
        <TableRow>
          <TableHeaderCell>{isCourse ? 'Curso' : 'Vía'}</TableHeaderCell>
          <TableHeaderCell>Estado</TableHeaderCell>
          <TableHeaderCell>Informe vigente</TableHeaderCell>
          <TableHeaderCell>
            <span className="sr-only">Acciones</span>
          </TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((s) => (
          <TableRow key={subjectKey(s)} data-testid="legado-fila" data-subject={subjectKey(s)}>
            <TableCell primary label={isCourse ? 'Curso' : 'Vía'}>
              <span className="whitespace-normal break-words font-semibold">{s.subject_label}</span>
            </TableCell>
            <TableCell label="Estado">
              <Estado subject={s} />
            </TableCell>
            <TableCell label="Informe vigente">
              <Informe subject={s} isCourse={isCourse} />
            </TableCell>
            <TableCell label="Acciones">
              <div className="flex flex-wrap gap-2">
                {s.loadable && (
                  <Button variant="outline" size="sm" onClick={() => setLoading(s)}>
                    {s.current ? 'Cargar nueva versión' : 'Cargar informe'}
                  </Button>
                )}
                {canWithdraw && s.current && s.informe_id && (
                  <Button variant="danger-outline" size="sm" onClick={() => setWithdrawing(s)}>
                    Retirar
                  </Button>
                )}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <div data-testid="legados-colegio" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        eyebrow={schoolName}
        title="Legados"
        description="Los informes que cada curso deja a quien lo recibe el año siguiente."
        actions={
          <Button variant="quiet" size="sm" href="/diseno/legados">
            Volver a los colegios
          </Button>
        }
      />

      <div className="mt-6 grid gap-6">
        {done && (
          <Notice tone="success" data-testid="legados-colegio-hecho">
            {done}
          </Notice>
        )}
        {readFailed && (
          <Notice tone="error" title="No se pudo actualizar la lista de legados." data-testid="legados-colegio-error">
            <Button size="sm" variant="outline" className="mt-2" onClick={() => void reload()}>
              Reintentar
            </Button>
          </Notice>
        )}

        {data.subjects.length === 0 ? (
          <EmptyState title="No hay cursos ni vías para mostrar" description={`Cuando el colegio tenga cursos de ${data.year}, aparecerán aquí.`} />
        ) : (
          <>
            {courses.length > 0 && (
              <section className="grid gap-3" aria-labelledby="legados-cursos">
                <h2 id="legados-cursos" className="font-mont text-base font-extrabold uppercase tracking-[0.04em] text-brand_primary">
                  {`Cursos ${data.year}`}
                </h2>
                {tabla(courses, `Cursos ${data.year}`, true)}
              </section>
            )}
            {vias.length > 0 && (
              <section className="grid gap-3" aria-labelledby="legados-vias">
                <h2 id="legados-vias" className="font-mont text-base font-extrabold uppercase tracking-[0.04em] text-brand_primary">
                  Vías del colegio
                </h2>
                {tabla(vias, 'Vías del colegio', false)}
              </section>
            )}
          </>
        )}
      </div>

      {loading && (
        <CargarInforme
          schoolId={schoolId}
          year={data.year}
          subject={loading}
          onClose={() => setLoading(null)}
          onLoaded={({ versionNo }) => {
            const label = loading.subject_label;
            setLoading(null);
            setDone(versionNo !== null ? `Se cargó la versión ${versionNo} del informe de ${label}.` : `Se cargó el informe de ${label}.`);
            void reload();
          }}
          onUncertain={() => void reload()}
        />
      )}
      {withdrawing && withdrawing.informe_id && (
        <RetirarInforme
          informeId={withdrawing.informe_id}
          subjectLabel={withdrawing.subject_label}
          versionNo={withdrawing.current?.version_no ?? null}
          onClose={() => setWithdrawing(null)}
          onWithdrawn={({ versionNo }) => {
            const label = withdrawing.subject_label;
            setWithdrawing(null);
            setDone(`Se retiró la versión ${versionNo ?? '—'} del informe de ${label}.`);
            void reload();
          }}
        />
      )}
    </div>
  );
}
