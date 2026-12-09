import React from 'react';
import Link from 'next/link';
import { Building2, ExternalLink, Settings } from 'lucide-react';
import {
  Card,
  LoadingBlock,
  PageHeader,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../ui/kit';
import type {
  ContextGeneralQuestion,
  ContextQuestionType,
  GradeLevel,
  SchoolTransversalContext,
} from '../../../types/assessment-builder';
import { PAGINA_RESUMEN } from './resumenNuevo';

/**
 * «Resumen Respuestas» (`/admin/context-questions/overview`) in the new look (redesign, release GC3, part B),
 * drawn only for an account that chose it. It draws the page's own state with the page's own helpers for the
 * grade levels and the answers (passed in, not rewritten) and fetches nothing: the same words, the same link to
 * each school's Contexto Transversal, in today's order. Differences of form only: a `PageHeader`, three kit cards
 * for the figures, the kit's table (a card per school on a phone).
 */

export interface ResumenOverviewData {
  schools: Array<{ id: number; name: string }>;
  structuralContextBySchool: Record<number, SchoolTransversalContext>;
  customResponsesBySchool: Record<
    number,
    Array<{
      question_id: string;
      response: unknown;
      question: { question_text: string; question_type: ContextQuestionType };
    }>
  >;
  questions: ContextGeneralQuestion[];
}

export interface ResumenRespuestasNuevoProps {
  /** Today's `loading`: the role check has not ended. */
  loading: boolean;
  data: ResumenOverviewData | null;
  dataLoading: boolean;
  totalSchools: number;
  schoolsWithStructural: number;
  schoolsWithCustom: number;
  renderGradeLevels: (levels: GradeLevel[] | undefined) => React.ReactNode;
  renderCustomCell: (value: unknown, questionType: ContextQuestionType) => React.ReactNode;
}

const ETIQUETA = 'font-mont text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-gray-600';
const CIFRA = 'text-[2rem] font-bold leading-[1.05] text-brand_primary';
const DE_TOTAL = 'ml-1 text-[0.8125rem] font-normal text-gray-600';
const VACIO = 'text-gray-600';
// A named cell in a phone card: the kit keeps the column's name at its full one-line width, so a long name
// gave a long answer no room and pushed it out of the card. Here the name gives way and breaks between words
// beside the answer; at the kit's phone width only (at desktop width the name is not drawn).
const CELDA = 'max-[760px]:[&>[data-kit=cell-label]]:shrink';
// A question's column head at desktop width: the kit keeps every head on one line, so a long question ran past
// its 200 px column and was drawn over the next head. Here the head breaks onto further lines inside a column
// held at today's 200 px (the important mark is needed to win over the kit's one-line rule). From 761 px up
// only: under it the head row is not drawn and the phone card stays as it was.
const CABECERA_PREGUNTA =
  'max-w-[200px] min-[761px]:min-w-[200px] min-[761px]:!whitespace-normal min-[761px]:break-words';

/** The short head of a question's column, as today: its first 30 characters. */
function cabecera(text: string): string {
  return text.length > 30 ? text.slice(0, 30) + '...' : text;
}

function Cifra({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <Card className="grid content-start gap-1.5 px-[18px] py-4">
      <p className={ETIQUETA}>{etiqueta}</p>
      <p className={CIFRA}>{children}</p>
    </Card>
  );
}

export function ResumenRespuestasNuevo({
  loading,
  data,
  dataLoading,
  totalSchools,
  schoolsWithStructural,
  schoolsWithCustom,
  renderGradeLevels,
  renderCustomCell,
}: ResumenRespuestasNuevoProps) {
  if (loading) {
    return (
      <div className={PAGINA_RESUMEN} data-testid="resumen-nuevo-loading">
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      </div>
    );
  }

  return (
    <div className={PAGINA_RESUMEN} data-testid="resumen-nuevo-body">
      <PageHeader
        icon={<Building2 className="h-6 w-6" />}
        title="Contexto Transversal — Vista Global"
        description="Respuestas de todas las escuelas"
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Cifra etiqueta="Total Escuelas">{totalSchools}</Cifra>
        <Cifra etiqueta="Con Contexto Estructural">
          {schoolsWithStructural}
          <span className={DE_TOTAL}>/ {totalSchools}</span>
        </Cifra>
        <Cifra etiqueta="Con Respuestas Personalizadas">
          {schoolsWithCustom}
          <span className={DE_TOTAL}>/ {totalSchools}</span>
        </Cifra>
      </div>

      <div className="flex justify-end">
        <Link
          href="/admin/context-questions"
          className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-brand_primary underline-offset-2 hover:underline"
        >
          <Settings className="h-4 w-4" />
          Administrar Preguntas
        </Link>
      </div>

      {dataLoading ? (
        <Card>
          <LoadingBlock label="Cargando datos..." />
        </Card>
      ) : !data || data.schools.length === 0 ? (
        <Card>
          <p className="py-20 text-center text-[0.8125rem] text-gray-600">No hay escuelas registradas.</p>
        </Card>
      ) : (
        <Table stackOnPhone>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Escuela</TableHeaderCell>
              <TableHeaderCell>Total Estudiantes</TableHeaderCell>
              <TableHeaderCell>Niveles</TableHeaderCell>
              <TableHeaderCell>Ano Impl.</TableHeaderCell>
              <TableHeaderCell>Sist. Periodos</TableHeaderCell>
              {data.questions.map((q) => (
                <TableHeaderCell key={q.id} className={CABECERA_PREGUNTA} title={q.question_text}>
                  {cabecera(q.question_text)}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {data.schools.map((school) => {
              const structural = data.structuralContextBySchool[school.id];
              const customResponses = data.customResponsesBySchool[school.id] ?? [];

              // As today: question_id -> answer row.
              const responseMap = new Map<string, any>();
              for (const r of customResponses) {
                responseMap.set(r.question_id, r);
              }

              return (
                <TableRow key={school.id}>
                  <TableCell primary>
                    <Link
                      href={`/school/transversal-context?school_id=${school.id}`}
                      className="inline-flex items-center gap-1 font-semibold text-brand_primary underline-offset-2 hover:underline"
                    >
                      {school.name}
                      <ExternalLink className="h-3.5 w-3.5 opacity-50" />
                    </Link>
                  </TableCell>
                  <TableCell label="Total Estudiantes" className={CELDA}>
                    {structural?.total_students != null ? (
                      structural.total_students.toLocaleString('es-CL')
                    ) : (
                      <span className={VACIO}>&mdash;</span>
                    )}
                  </TableCell>
                  <TableCell label="Niveles" className={CELDA}>
                    {renderGradeLevels(structural?.grade_levels as GradeLevel[] | undefined)}
                  </TableCell>
                  <TableCell label="Ano Impl." className={CELDA}>
                    {structural?.implementation_year_2026 != null ? (
                      `Ano ${structural.implementation_year_2026}`
                    ) : (
                      <span className={VACIO}>&mdash;</span>
                    )}
                  </TableCell>
                  <TableCell label="Sist. Periodos" className={CELDA}>
                    {structural?.period_system ? (
                      <span className="capitalize">{structural.period_system}</span>
                    ) : (
                      <span className={VACIO}>&mdash;</span>
                    )}
                  </TableCell>
                  {data.questions.map((q) => {
                    const responseRow = responseMap.get(q.id);
                    return (
                      <TableCell key={q.id} label={cabecera(q.question_text)} className={CELDA}>
                        {renderCustomCell(responseRow?.response, q.question_type as ContextQuestionType)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
