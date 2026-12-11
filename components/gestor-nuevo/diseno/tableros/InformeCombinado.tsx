import React, { useEffect, useRef, useState } from 'react';
import { Card, Field, LoadingBlock, Notice, Button, EmptyState, Select, buttonClasses } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { LEVELS, LEVEL_NAMES, type Level } from '../../../../lib/diseno/shared';
import { AREA_LABELS, type TransformationArea } from '../../../../types/assessment-builder';
import { COMBINED_PROTECTED_SENTENCE } from '../../../../lib/diseno/tableros/shapes';
import type {
  CombinedCommunity,
  CombinedInforme,
  CombinedPractica,
  CombinedPracticaShown,
} from '../../../../lib/diseno/tableros/shapes';
import {
  fetchInformeColegio,
  fetchInformeComunidad,
  fetchInformeComunidades,
  informePdfHref,
  type DisenoClientResult,
} from '../../../../lib/diseno/tableros/client';
import { registrosCount } from './textos';

/**
 * Diseño 2027, release 3: the combined informe («Informe de mi comunidad», «Informe del colegio»; PRD 7.2, picture
 * 11b). Per vía and proceso, each práctica with a split bar of the five levels AND its five counts in figures, each
 * beside its level mark (the bar is never alone: it is hidden from screen readers, the figures say it). A protected
 * row shows the PRD's sentence and no bar and no number. No name, no course. The registros counted are those of the
 * year BEFORE the diseño's (the 2027 diseño rests on the 2026 registros: lead's decision), and the title says it.
 * On the school's tab, a filter by community from `.../comunidades`. «Descargar PDF» is a plain link to the PDF
 * route (not fetched here). One request per informe shown; an informe already read is not asked again.
 */

/** A community the informe may be asked for, with its school (a person's communities may be in two schools). */
export interface InformeComunidad {
  community_id: string;
  community_name: string;
  school_id: number;
}

export type InformeCombinadoProps =
  | {
      ambito: 'colegio';
      schoolId: number;
      /** The diseño's year (the board's); the informe counts the registros of the year before. */
      boardYear: number;
    }
  | {
      ambito: 'comunidad';
      boardYear: number;
      /** The communities whose informe the caller may ask (at least one); the first is shown first. */
      comunidades: InformeComunidad[];
    };

/** The year of the registros an informe counts: the year before the diseño's. */
export function registrosYear(boardYear: number): number {
  return boardYear - 1;
}

/** The bar's segments, from level 0 (lightest) to 4 (darkest): named shared colours only. */
const SEGMENT: Readonly<Record<Level, string>> = {
  0: 'bg-gray-100',
  1: 'bg-gray-300',
  2: 'bg-gray-500',
  3: 'bg-gray-700',
  4: 'bg-gray-900',
};

function areaName(area: string): string {
  return AREA_LABELS[area as TransformationArea] ?? area;
}

interface ViaGroup {
  area: string;
  procesos: Array<{ name: string; practicas: CombinedPractica[] }>;
}

/** The rows in the server's order, grouped by vía and, inside, by proceso (first appearance keeps its place). */
export function groupByVia(practicas: CombinedPractica[]): ViaGroup[] {
  const vias = new Map<string, ViaGroup>();
  for (const practica of practicas) {
    let via = vias.get(practica.area);
    if (!via) {
      via = { area: practica.area, procesos: [] };
      vias.set(practica.area, via);
    }
    let proceso = via.procesos.find((p) => p.name === practica.proceso_name);
    if (!proceso) {
      proceso = { name: practica.proceso_name, practicas: [] };
      via.procesos.push(proceso);
    }
    proceso.practicas.push(practica);
  }
  return [...vias.values()];
}

function Barra({ practica }: { practica: CombinedPracticaShown }) {
  const total = practica.por_nivel.reduce((sum, n) => sum + n, 0);
  return (
    <div aria-hidden="true" className="flex h-4 w-full overflow-hidden rounded-sm bg-gray-50" data-testid="informe-barra">
      {total > 0
        ? LEVELS.map((level) => {
            const n = practica.por_nivel[level];
            if (n === 0) return null;
            return <span key={level} className={`block h-full ${SEGMENT[level]}`} style={{ width: `${(n / total) * 100}%` }} />;
          })
        : null}
    </div>
  );
}

function Cifras({ practica }: { practica: CombinedPracticaShown }) {
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Registros por nivel" data-testid="informe-cifras">
      {LEVELS.map((level) => (
        <li key={level} className="inline-flex items-center gap-1.5" data-testid="informe-cifra" data-nivel={level}>
          <NivelMarca nivel={level} />
          <span className="sr-only">{`${LEVEL_NAMES[level]}: `}</span>
          <span className="text-sm font-semibold text-gray-900">{practica.por_nivel[level]}</span>
        </li>
      ))}
    </ol>
  );
}

function Practica({ practica }: { practica: CombinedPractica }) {
  return (
    <li
      className="grid gap-2 border-t border-gray-200 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-4"
      data-testid="informe-practica"
      data-protegida={practica.protected ? 'true' : 'false'}
    >
      <p className="min-w-0 break-words font-semibold text-gray-900">{practica.practica_name}</p>
      {practica.protected !== false ? (
        <p className="rounded-md border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-700" data-testid="informe-protegida">
          {COMBINED_PROTECTED_SENTENCE}
        </p>
      ) : (
        <div className="grid min-w-0 gap-2">
          <Barra practica={practica} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Cifras practica={practica} />
            <span className="text-sm text-gray-600" data-testid="informe-total">
              {registrosCount(practica.por_nivel.reduce((sum, n) => sum + n, 0))}
            </span>
          </div>
        </div>
      )}
    </li>
  );
}

function ClaveNiveles() {
  return (
    <div className="grid gap-2" data-testid="informe-clave">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">Clave de niveles</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {LEVELS.map((level) => (
          <li key={level} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={`block h-3 w-3 rounded-sm border border-gray-300 ${SEGMENT[level]}`} />
            <NivelMarca nivel={level} nombre={LEVEL_NAMES[level]} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Vias({ informe }: { informe: CombinedInforme }) {
  if (informe.practicas.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title={`Aún no hay registros de ${informe.year} para mostrar`}
        description="Cuando haya registros completados, sus prácticas aparecerán aquí."
        data-testid="informe-vacio"
      />
    );
  }
  return (
    <div className="space-y-4">
      {groupByVia(informe.practicas).map((via) => (
        <Card key={via.area} data-testid="informe-via" data-area={via.area}>
          <div className="px-4 py-3 sm:px-5">
            <h3 className="font-semibold uppercase tracking-wide text-gray-900">{areaName(via.area)}</h3>
            {via.procesos.map((proceso, i) => (
              <section key={`${proceso.name}-${i}`} className="mt-3" data-testid="informe-proceso">
                <h4 className="text-sm text-gray-700">{proceso.name}</h4>
                <ul>
                  {proceso.practicas.map((practica) => (
                    <Practica key={practica.practica_key} practica={practica} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

type Scope = { schoolId: number; communityId: string | null };

function scopeKey(scope: Scope): string {
  return `${scope.schoolId}:${scope.communityId ?? ''}`;
}

export default function InformeCombinado(props: InformeCombinadoProps) {
  const year = registrosYear(props.boardYear);
  const firstScope: Scope =
    props.ambito === 'colegio'
      ? { schoolId: props.schoolId, communityId: null }
      : { schoolId: props.comunidades[0]?.school_id ?? 0, communityId: props.comunidades[0]?.community_id ?? null };
  const [scope, setScope] = useState<Scope>(firstScope);
  const [result, setResult] = useState<DisenoClientResult<CombinedInforme> | null>(null);
  const [filtro, setFiltro] = useState<CombinedCommunity[] | null>(null);
  const cache = useRef(new Map<string, DisenoClientResult<CombinedInforme>>());
  const [reintentos, setReintentos] = useState(0);

  const colegioId = props.ambito === 'colegio' ? props.schoolId : null;

  // The school's filter: asked once.
  useEffect(() => {
    if (colegioId === null) return undefined;
    let vivo = true;
    void fetchInformeComunidades(colegioId).then((answer) => {
      if (vivo && answer.kind === 'ok') setFiltro(answer.data.comunidades);
    });
    return () => {
      vivo = false;
    };
  }, [colegioId]);

  const { schoolId: scopeSchool, communityId: scopeCommunity } = scope;
  // `reintentos` asks again after a failure (a failure is never kept).
  useEffect(() => {
    const key = scopeKey({ schoolId: scopeSchool, communityId: scopeCommunity });
    const cached = cache.current.get(key);
    if (cached) {
      setResult(cached);
      return undefined;
    }
    let vivo = true;
    setResult(null);
    const ask =
      scopeCommunity === null
        ? fetchInformeColegio(scopeSchool, year)
        : fetchInformeComunidad(scopeSchool, scopeCommunity, year);
    void ask.then((answer) => {
      if (answer.kind === 'ok' || answer.kind === 'not_found') cache.current.set(key, answer);
      if (vivo) setResult(answer);
    });
    return () => {
      vivo = false;
    };
  }, [scopeSchool, scopeCommunity, year, reintentos]);

  const deMi = props.ambito === 'comunidad';
  const comunidadesPropias = props.ambito === 'comunidad' ? props.comunidades : [];

  return (
    <section className="space-y-4" aria-labelledby="informe-titulo" data-testid="informe-combinado">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="informe-titulo" className="text-xl font-semibold text-gray-900" data-testid="informe-titulo">
          {`Registros ${year}`}
        </h2>
        {result?.kind === 'ok' ? (
          <a
            href={informePdfHref({ schoolId: scope.schoolId, communityId: scope.communityId, year })}
            className={buttonClasses({ variant: 'quiet', size: 'sm' })}
            data-testid="informe-pdf"
          >
            Descargar PDF
          </a>
        ) : null}
      </div>

      <Notice tone="neutral" data-testid="informe-aviso">
        {deMi
          ? 'Este informe reúne los registros de tu comunidad sin nombres ni cursos. Una práctica aparece solo cuando la registraron al menos tres personas. No es parte del legado de ningún curso.'
          : 'Este informe reúne los registros del colegio sin nombres ni cursos. Una práctica aparece solo cuando la registraron al menos tres personas. No es parte del legado de ningún curso.'}
      </Notice>

      {props.ambito === 'colegio' && filtro && filtro.length > 0 ? (
        <div className="max-w-sm">
          <Field label="Comunidad">
            <Select
              value={scope.communityId ?? ''}
              onChange={(event) => setScope({ schoolId: props.schoolId, communityId: event.target.value || null })}
              data-testid="informe-filtro"
            >
              <option value="">Todo el colegio</option>
              {filtro.map((c) => (
                <option key={c.community_id} value={c.community_id}>
                  {c.community_name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}

      {comunidadesPropias.length > 1 ? (
        <div className="max-w-sm">
          <Field label="Comunidad">
            <Select
              value={scope.communityId ?? ''}
              onChange={(event) => {
                const elegida = comunidadesPropias.find((c) => c.community_id === event.target.value);
                if (elegida) setScope({ schoolId: elegida.school_id, communityId: elegida.community_id });
              }}
              data-testid="informe-comunidad"
            >
              {comunidadesPropias.map((c) => (
                <option key={c.community_id} value={c.community_id}>
                  {c.community_name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}

      <ClaveNiveles />

      {result === null ? (
        <LoadingBlock label="Cargando el informe" />
      ) : result.kind === 'ok' ? (
        <Vias informe={result.data} />
      ) : result.kind === 'not_found' ? (
        <Notice tone="neutral" data-testid="informe-no-disponible">
          Este informe no está disponible para ti.
        </Notice>
      ) : (
        <Notice tone="error" title="No se pudo cargar el informe." data-testid="informe-error">
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setReintentos((n) => n + 1)} data-testid="informe-reintentar">
            Reintentar
          </Button>
        </Notice>
      )}

      <p className="text-sm text-gray-600" data-testid="informe-pie">
        {`Los números se leen en orden: Por Comenzar · Incipiente · En Desarrollo · Avanzado · Consolidado. Cuentan registros completados en ${year}${
          deMi ? ' por personas de la comunidad' : ''
        }; nunca muestran a quién pertenece cada uno.`}
      </p>
    </section>
  );
}
