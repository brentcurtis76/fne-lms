import React from 'react';
import { AlertTriangle, ArrowLeft, Award, BarChart3, Calendar, CheckCircle, Eye, RotateCcw, Target } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  LoadingBlock,
  Notice,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type BadgeTone,
} from '@/components/ui/kit';
import HelpButton from '@/components/tutorials/HelpButton';
import { NivelMarca } from '@/components/gestor-nuevo/NivelMarca';
import { BarrasNuevo, ClaveNuevo } from '@/components/gestor-nuevo/BarrasNuevo';
import { RadarNuevo } from '@/components/gestor-nuevo/RadarNuevo';
import { TarjetaPlegable } from '@/components/gestor-nuevo/TarjetaPlegable';
import { CATEGORY_LABELS, ENTITY_LABELS, type GenerationType } from '@/types/assessment-builder';
import { formatRawValue } from '../ModuleResultCard';
import { GAP_STYLES, type GapAnalysisSummary, type GapClassification, type ModuleResult } from '../types';
import { nivelDePuntaje, nivelDeRespuesta } from './nivelesNuevo';

/**
 * The results of a registro in the new look (redesign, Gestor de Cambio, release GC3, part C), shared by the docente
 * results and the demo results. The pages keep the session, the data (the server's results, or the demo's scores
 * worked out in the browser), the open cards and every redirect; this view draws what they give it, with today's
 * texts, and fetches nothing. Levels, scores and verdicts come only from today's expressions (`nivelesNuevo.ts`,
 * gc3.md D4): no level from the server's `ModuleResult.level`, no level in colour, no line for the expected level.
 */

/** The docente results' crumbs: «Mis Registros» linked to the list (a plain link, gc3.md 7.8), then «Resultados». */
export const CRUMBS_RESULTADOS_DOCENTE = [
  { label: 'Gestor de Cambio' },
  { label: 'Mis Registros', href: '/docente/assessments' },
  { label: 'Resultados' },
];

/** The page's loading (today's «Cargando...») and its «No se encontraron resultados», inside the frame. */
export function ResultadosEstadoNuevo({ cargando }: { cargando: boolean }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      {cargando ? (
        <LoadingBlock label="Cargando..." />
      ) : (
        <Card>
          <p className="px-6 py-12 text-center text-lg text-gray-600">No se encontraron resultados</p>
        </Card>
      )}
    </div>
  );
}

export interface ObjetivoResultado {
  objectiveId: string;
  objectiveName: string;
  objectiveScore: number;
  objectiveWeight: number;
  modules: ModuleResult[];
}

export interface ResultadosNuevoProps {
  subtitulo: string;
  /** The docente's page: the help button in the header and «Volver a registros». */
  docente?: { volverHref: string };
  /** The demo's page: the banner and its three buttons (none asks anything, D5). */
  demo?: { onBack: () => void; onChangeYear: () => void; onReset: () => void };
  totalScore: number;
  overallLevel: number;
  overallLevelLabel: string;
  expectedLevelLabel: string;
  meetsExpectations: boolean;
  transformationYear: number;
  generationType: GenerationType;
  indicatorsAboveExpectation: number;
  totalIndicators: number;
  strongestModule: string | null;
  weakestModule: string | null;
  gapAnalysis: GapAnalysisSummary | null;
  objectiveScores?: ObjetivoResultado[] | null;
  moduleScores: ModuleResult[];
  expandedModules: Set<string>;
  onToggleModule: (moduleId: string) => void;
  /** The line under the results: the docente's completion and version, or the demo's simulated line. */
  pie: { tipo: 'docente'; completedAt: string; snapshotVersion: string } | { tipo: 'demo'; year: number; genLabel: string };
}

/** GT accent, GI neutral (gc3.md 7.5: the generation is not an area). */
const tonoGeneracion = (g: GenerationType): BadgeTone => (g === 'GT' ? 'accent' : 'neutral');
/** Today's title of the generation mark. */
const tituloGeneracion = (g: GenerationType) => (g === 'GT' ? 'Generación Tractor' : 'Generación Innova');

/** The tone of an indicator's score, by today's bands (gc3.md 7.4). */
export function tonoPuntaje(score: number): BadgeTone {
  return score >= 75 ? 'success' : score >= 50 ? 'info' : score >= 25 ? 'warning' : 'error';
}

/** The tone of a gap classification (gc3.md DR-6). */
export const TONO_BRECHA: Record<GapClassification, BadgeTone> = {
  ahead: 'success',
  on_track: 'info',
  behind: 'warning',
  critical: 'error',
};

const TITULO = 'text-base font-semibold text-brand_primary nuevo:font-mont nuevo:text-[0.8125rem] nuevo:font-bold nuevo:uppercase nuevo:tracking-[0.1em]';
const ETIQUETA = 'text-sm text-gray-600 nuevo:text-[0.8125rem]';
const CIFRA = 'text-3xl font-bold tabular-nums text-brand_primary nuevo:font-extrabold';

/** A Profundidad answer as its level mark (gc3.md 7.7); any other answer as today's text. */
function Respuesta({ value, category }: { value: boolean | number | undefined; category: ModuleResult['indicators'][number]['category'] }) {
  if (category === 'profundidad' && value !== undefined && value !== null) {
    const level = nivelDeRespuesta(value);
    if (level) return <NivelMarca nivel={level.value} nombre={level.label} />;
    return <>{String(value)}</>;
  }
  return <>{formatRawValue(value, category)}</>;
}

function TarjetaModulo({ module, abierta, onToggle }: { module: ModuleResult; abierta: boolean; onToggle: (id: string) => void }) {
  const info = nivelDePuntaje(module.moduleScore);
  return (
    <TarjetaPlegable
      abierta={abierta}
      onAlternar={() => onToggle(module.moduleId)}
      cabecera={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="grid justify-items-start gap-1">
            <span className="text-2xl font-bold tabular-nums text-brand_primary nuevo:font-extrabold">{Math.round(module.moduleScore)}%</span>
            <NivelMarca nivel={info.value} nombre={info.label} />
          </div>
          <div className="grid min-w-0 gap-1">
            <h4 className="text-base font-semibold text-brand_primary nuevo:font-bold">{module.moduleName}</h4>
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
              <span>
                {module.indicators.length} indicador{module.indicators.length !== 1 ? 'es' : ''}
              </span>
              {module.gapStats && (
                <span className="flex flex-wrap items-center gap-1.5">
                  {module.gapStats.ahead > 0 && <Badge tone="success" plain>↑{module.gapStats.ahead}</Badge>}
                  {module.gapStats.onTrack > 0 && <Badge tone="info" plain>→{module.gapStats.onTrack}</Badge>}
                  {module.gapStats.behind > 0 && <Badge tone="warning" plain>↓{module.gapStats.behind}</Badge>}
                  {module.gapStats.critical > 0 && <Badge tone="error" plain>⚠{module.gapStats.critical}</Badge>}
                </span>
              )}
            </div>
          </div>
        </div>
      }
    >
      <Table stackOnPhone boxClassName="nuevo:rounded-none nuevo:border-0">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Indicador</TableHeaderCell>
            <TableHeaderCell>Categoría</TableHeaderCell>
            <TableHeaderCell>Respuesta</TableHeaderCell>
            <TableHeaderCell>Puntuación</TableHeaderCell>
            <TableHeaderCell>Estado</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {module.indicators.map((indicator) => {
            const gapStyle = indicator.gap?.classification ? GAP_STYLES[indicator.gap.classification] : null;
            return (
              <TableRow key={indicator.indicatorId}>
                <TableCell primary>{indicator.indicatorName}</TableCell>
                <TableCell label="Categoría">
                  <Badge tone="neutral" plain>
                    {CATEGORY_LABELS[indicator.category]}
                  </Badge>
                </TableCell>
                <TableCell label="Respuesta">
                  <Respuesta value={indicator.rawValue} category={indicator.category} />
                </TableCell>
                <TableCell label="Puntuación">
                  <Badge tone={tonoPuntaje(indicator.normalizedScore)} plain>
                    {Math.round(indicator.normalizedScore)}%
                  </Badge>
                </TableCell>
                <TableCell label="Estado">
                  {gapStyle && indicator.gap?.expectedLevel !== null ? (
                    <Badge
                      tone={TONO_BRECHA[indicator.gap!.classification]}
                      title={`Actual: ${indicator.gap?.actualLevel}, Esperado: ${indicator.gap?.expectedLevel}`}
                    >
                      {gapStyle.icon} {gapStyle.label}
                    </Badge>
                  ) : (
                    <span className="text-xs text-gray-600">-</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TarjetaPlegable>
  );
}

export default function ResultadosNuevo(p: ResultadosNuevoProps) {
  const { gapAnalysis, moduleScores, objectiveScores } = p;
  const barras = moduleScores.map((m) => ({
    id: m.moduleId,
    nombre: m.moduleName.length > 15 ? m.moduleName.substring(0, 15) + '...' : m.moduleName,
    valor: Math.round(m.moduleScore),
    pista: m.moduleName,
  }));
  const radar = moduleScores.map((m) => ({
    nombre: m.moduleName.length > 12 ? m.moduleName.substring(0, 12) + '...' : m.moduleName,
    valor: m.moduleScore,
  }));

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        icon={<BarChart3 />}
        title="Resultados"
        description={p.subtitulo}
        actions={p.docente ? <HelpButton sectionId="proceso-de-cambio" /> : undefined}
      />

      {p.docente && (
        <div>
          <Button href={p.docente.volverHref} variant="quiet" size="sm">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Volver a registros
          </Button>
        </div>
      )}

      {p.demo && (
        <>
          <Notice tone="warning" icon={<Eye />}>
            MODO DEMO — Estos resultados son simulados basados en sus respuestas de práctica.
          </Notice>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="quiet" onClick={p.demo.onBack}>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Volver al instrumento
            </Button>
            <div className="flex-1" />
            <Button variant="outline" size="sm" onClick={p.demo.onChangeYear}>
              <Calendar aria-hidden="true" className="h-4 w-4" />
              Cambiar Año/Generación
            </Button>
            <Button variant="danger-outline" size="sm" onClick={p.demo.onReset}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              Reiniciar Demo
            </Button>
          </div>
        </>
      )}

      {/* The three summary tiles. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card leading className="grid content-start gap-2 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className={ETIQUETA}>Puntuación Total</span>
            <Award aria-hidden="true" className="h-5 w-5 text-gray-600" />
          </div>
          <div className={CIFRA}>{Math.round(p.totalScore)}%</div>
          <NivelMarca nivel={p.overallLevel} nombre={p.overallLevelLabel} />
        </Card>

        <Card className="grid content-start gap-2 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={ETIQUETA}>Expectativa Año {p.transformationYear}</span>
              <Badge tone={tonoGeneracion(p.generationType)} plain title={tituloGeneracion(p.generationType)}>
                {p.generationType}
              </Badge>
            </div>
            <Target aria-hidden="true" className="h-5 w-5 text-gray-600" />
          </div>
          <div className="flex items-center gap-3">
            {p.meetsExpectations ? (
              <CheckCircle aria-hidden="true" className="h-7 w-7 text-brand_primary" />
            ) : (
              <AlertTriangle aria-hidden="true" className="h-7 w-7 text-brand_primary" />
            )}
            <span className="text-xl font-semibold text-brand_primary nuevo:font-bold">{p.meetsExpectations ? 'Cumple' : 'En desarrollo'}</span>
          </div>
          <p className={ETIQUETA}>Nivel esperado: {p.expectedLevelLabel}</p>
        </Card>

        <Card className="grid content-start gap-2 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className={ETIQUETA}>Indicadores</span>
            <BarChart3 aria-hidden="true" className="h-5 w-5 text-gray-600" />
          </div>
          <div className={CIFRA}>
            {p.indicatorsAboveExpectation}/{p.totalIndicators}
          </div>
          <p className={ETIQUETA}>sobre la expectativa</p>
        </Card>
      </div>

      {/* Strength and area to improve: today's conditions. */}
      {(p.strongestModule || p.weakestModule) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {p.strongestModule && (
            <Notice tone="success" title="Fortaleza">
              {p.strongestModule}
            </Notice>
          )}
          {p.weakestModule && p.weakestModule !== p.strongestModule && (
            <Notice tone="warning" title="Área de mejora">
              {p.weakestModule}
            </Notice>
          )}
        </div>
      )}

      {gapAnalysis && (
        <Card className="grid gap-4 p-5">
          <h3 className={`${TITULO} flex flex-wrap items-center gap-2`}>
            <Target aria-hidden="true" className="h-5 w-5" />
            Análisis de Brechas - Año {p.transformationYear}
            <Badge tone={tonoGeneracion(p.generationType)} plain title={tituloGeneracion(p.generationType)}>
              Expectativas {p.generationType}
            </Badge>
          </h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(
              [
                ['ahead', gapAnalysis.overallStats.ahead, 'Adelante'],
                ['on_track', gapAnalysis.overallStats.onTrack, 'En camino'],
                ['behind', gapAnalysis.overallStats.behind, 'Atrasado'],
                ['critical', gapAnalysis.overallStats.critical, 'Crítico'],
              ] as const
            ).map(([key, value, label]) => (
              <div key={key} className="grid justify-items-center gap-1 rounded border border-brand_primary/[0.12] p-3 text-center">
                <span className="text-2xl font-bold tabular-nums text-brand_primary">{value}</span>
                <Badge tone={TONO_BRECHA[key]} plain>
                  {label}
                </Badge>
              </div>
            ))}
          </div>

          {gapAnalysis.criticalIndicators.length > 0 && (
            <Notice tone="error" icon={<AlertTriangle />} title={`Indicadores Críticos (${gapAnalysis.criticalIndicators.length})`}>
              <ul className="mt-2 grid gap-1">
                {gapAnalysis.criticalIndicators.slice(0, 5).map((ci, idx) => (
                  <li key={idx} className="flex flex-wrap items-center gap-2">
                    {ci.indicatorCode && <span className="font-mono text-xs">{ci.indicatorCode}:</span>}
                    {ci.indicatorName}
                    <span className="text-xs">
                      (nivel {ci.actualLevel} de {ci.expectedLevel} esperado)
                    </span>
                  </li>
                ))}
                {gapAnalysis.criticalIndicators.length > 5 && (
                  <li className="text-xs italic">...y {gapAnalysis.criticalIndicators.length - 5} más</li>
                )}
              </ul>
            </Notice>
          )}

          {gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0 && (
            <Notice tone="warning" title={`Indicadores que Requieren Atención (${gapAnalysis.behindIndicators.length})`}>
              <ul className="mt-2 grid gap-1">
                {gapAnalysis.behindIndicators.slice(0, 5).map((bi, idx) => (
                  <li key={idx} className="flex flex-wrap items-center gap-2">
                    {bi.indicatorCode && <span className="font-mono text-xs">{bi.indicatorCode}:</span>}
                    {bi.indicatorName}
                  </li>
                ))}
                {gapAnalysis.behindIndicators.length > 5 && (
                  <li className="text-xs italic">...y {gapAnalysis.behindIndicators.length - 5} más</li>
                )}
              </ul>
            </Notice>
          )}
        </Card>
      )}

      {/* The charts: one series of bars; the profile only with three modules or more, as today. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="grid content-start gap-4 p-5">
          <h3 className={TITULO}>Puntuación por {ENTITY_LABELS.module}</h3>
          <BarrasNuevo filas={barras} />
        </Card>
        {moduleScores.length >= 3 && (
          <Card className="grid content-start gap-4 p-5">
            <h3 className={TITULO}>Perfil de Competencias</h3>
            <RadarNuevo puntos={radar} />
            <div className="flex justify-center">
              <ClaveNuevo muestra="area">Puntuación</ClaveNuevo>
            </div>
          </Card>
        )}
      </div>

      {objectiveScores && objectiveScores.length > 0 ? (
        <section className="grid gap-6">
          <h3 className={TITULO}>Detalle por {ENTITY_LABELS.objective}</h3>
          {objectiveScores.map((objective) => {
            const info = nivelDePuntaje(objective.objectiveScore);
            return (
              <div key={objective.objectiveId} className="grid gap-3">
                <Card className="flex flex-wrap items-center justify-between gap-4 p-4 nuevo:bg-brand_primary/[0.03]">
                  <div className="grid min-w-0 gap-1">
                    <h4 className="text-base font-semibold text-brand_primary nuevo:font-bold">{objective.objectiveName}</h4>
                    <p className="text-sm text-gray-600">
                      {objective.modules.length}{' '}
                      {objective.modules.length === 1 ? ENTITY_LABELS.module.toLowerCase() : ENTITY_LABELS.modules.toLowerCase()}
                      {' · Peso: '}
                      {objective.objectiveWeight}%
                    </p>
                  </div>
                  <div className="grid justify-items-end gap-1">
                    <span className="text-xl font-bold tabular-nums text-brand_primary">{Math.round(objective.objectiveScore)}%</span>
                    <NivelMarca nivel={info.value} nombre={info.label} />
                  </div>
                </Card>
                <div className="grid gap-3 sm:ml-4">
                  {objective.modules.map((module) => (
                    <TarjetaModulo
                      key={module.moduleId}
                      module={module}
                      abierta={p.expandedModules.has(module.moduleId)}
                      onToggle={p.onToggleModule}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="grid gap-4">
          <h3 className={TITULO}>Detalle por {ENTITY_LABELS.module}</h3>
          <div className="grid gap-3">
            {moduleScores.map((module) => (
              <TarjetaModulo
                key={module.moduleId}
                module={module}
                abierta={p.expandedModules.has(module.moduleId)}
                onToggle={p.onToggleModule}
              />
            ))}
          </div>
        </section>
      )}

      <div className="mt-2 text-center text-sm text-gray-600">
        {p.pie.tipo === 'docente' ? (
          <>
            <p>
              Registro completado el{' '}
              {new Date(p.pie.completedAt).toLocaleDateString('es-CL', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <p className="mt-1 text-xs">Versión del instrumento: {p.pie.snapshotVersion}</p>
          </>
        ) : (
          <p>
            Resultados simulados — {new Date().toLocaleDateString('es-CL', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })} — Año {p.pie.year} — {p.pie.genLabel}
          </p>
        )}
      </div>
    </div>
  );
}
