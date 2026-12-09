import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AREA_LABELS } from '@/types/assessment-builder';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../ui/kit';
import { NivelMarca } from '../../gestor-nuevo/NivelMarca';
import type { CourseResult } from '../directivoResultsTypes';
import type { DirectivoResultsDecision } from '@/hooks/useDirectivoResults';
import { sinRegistros } from './resultadosNuevoCuentas';

interface Columna {
  area: string;
  label: string;
}

/**
 * The area columns: every area any course has, in the order of `AREA_LABELS` (areas it does not know follow, in the
 * order they first appear), each named with the server's label (gc2.md Part 7.8).
 */
export function columnasDeAreas(courses: CourseResult[]): Columna[] {
  const vistas = new Map<string, string>();
  for (const c of courses) {
    for (const r of Object.values(c.byArea)) if (!vistas.has(r.area)) vistas.set(r.area, r.label);
  }
  const orden = Object.keys(AREA_LABELS);
  const conocidas = orden.filter((a) => vistas.has(a));
  const otras = Array.from(vistas.keys()).filter((a) => !orden.includes(a));
  return [...conocidas, ...otras].map((area) => ({ area, label: vistas.get(area) as string }));
}

/** Today's line for a course whose completed registros all lack a result. */
const sinResultadoTexto = (n: number) =>
  `${n} registro${n === 1 ? '' : 's'} completado${n === 1 ? '' : 's'} sin resultado disponible`;

/**
 * «Detalle por Curso» of the new look (redesign, release GC2, gc2.md B14): the kit's table, stacked as cards on a
 * phone, one row per course of `k.courses`. A scored course shows its areas, its average, the server's level and
 * the server's verdict; a course whose registros all lack a result says so with today's words and testid; a course
 * without any completed registro (C13) says only «Sin registros completados».
 */
export function CursosTablaNuevo({ k }: { k: DirectivoResultsDecision }) {
  const columnas = columnasDeAreas(k.courses);
  const ancho = columnas.length + 3;
  return (
    <Table stackOnPhone data-testid="results-courses-table">
      <TableHead>
        <TableRow>
          <TableHeaderCell>Curso</TableHeaderCell>
          <TableHeaderCell>Generación</TableHeaderCell>
          {columnas.map((col) => (
            <TableHeaderCell key={col.area} align="right">
              {col.label}
            </TableHeaderCell>
          ))}
          <TableHeaderCell align="right">Promedio</TableHeaderCell>
          <TableHeaderCell>Nivel</TableHeaderCell>
          <TableHeaderCell>Expectativa</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {k.courses.map((course) => {
          const unavailable = course.summary.unavailableResults ?? 0;
          return (
            <TableRow key={course.courseId} data-testid={`results-course-row-${course.courseId}`}>
              <TableCell primary>
                <span className="font-semibold">{course.courseName}</span>
                <br />
                <span className="text-gray-600">{course.gradeLevelLabel}</span>
                {!k.isUnavailableOnly(course) && !sinRegistros(k, course) && k.hasNoAreaBreakdown(course) && (
                  <>
                    <br />
                    <span className="italic text-gray-600">{sinResultadoTexto(unavailable)}</span>
                  </>
                )}
              </TableCell>
              <TableCell label="Generación">
                <Badge plain tone="neutral" title={course.generationType === 'GT' ? 'Generación Tractor' : 'Generación Innova'}>
                  {course.generationType}
                </Badge>
              </TableCell>
              {k.isUnavailableOnly(course) ? (
                <TableCell colSpan={ancho}>
                  <span className="grid gap-0.5">
                    <b className="text-amber-700" data-testid={`course-unavailable-${course.courseId}`}>
                      Resultado no disponible
                    </b>
                    <span className="italic text-gray-600">{sinResultadoTexto(unavailable)}</span>
                  </span>
                </TableCell>
              ) : sinRegistros(k, course) ? (
                <TableCell colSpan={ancho}>
                  <span className="italic text-gray-600">Sin registros completados</span>
                </TableCell>
              ) : (
                <>
                  {columnas.map((col) => {
                    const r = course.byArea[col.area];
                    return (
                      <TableCell key={col.area} label={col.label} align="right" className="tabular-nums">
                        {r ? `${Math.round(r.totalScore)}%` : <span className="text-gray-600">—</span>}
                      </TableCell>
                    );
                  })}
                  <TableCell label="Promedio" align="right" className="font-bold tabular-nums">
                    {`${Math.round(course.summary.avgScore)}%`}
                  </TableCell>
                  <TableCell label="Nivel" className="nuevo:min-[761px]:whitespace-nowrap nuevo:min-[761px]:[&_[data-testid=nivel-marca]]:flex-nowrap">
                    <NivelMarca nivel={Math.round(course.summary.avgLevel)} nombre={course.summary.avgLevelLabel} />
                  </TableCell>
                  <TableCell label="Expectativa">
                    {course.summary.meetsExpectations ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 aria-hidden="true" className="h-[15px] w-[15px] flex-none text-green-600" />
                        Cumple
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle aria-hidden="true" className="h-[15px] w-[15px] flex-none text-amber-700" />
                        En desarrollo
                      </span>
                    )}
                  </TableCell>
                </>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
