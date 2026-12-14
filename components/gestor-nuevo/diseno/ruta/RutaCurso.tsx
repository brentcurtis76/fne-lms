import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, EmptyState, LoadingBlock, Notice } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { levelName, nextLevel, promesaStateInfo, subjectShortLabel } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import type { RutaCurso as RutaAnswer, RutaPractica, RutaVia } from '../../../../lib/diseno/ruta/shapes';

/**
 * Diseño 2027, release 3: the tab «Ruta» of a diseño (PRD 7.1). The vías, inside each its procesos and prácticas;
 * on opening a práctica, its five levels. «Registro 2026» and «Siguiente paso sugerido» only where the server gave
 * a level (this piece works out no level and ranks nothing); the promesas on each práctica with their state; for
 * the person a cargo only, «Prometer en esta práctica» where no open promesa holds the práctica. Kit pieces only,
 * so both looks hold. The course page's shell places it; it reads its own answer.
 */

export interface RutaCursoProps {
  disenoId: string;
  /** The course or vía as stored or already short; shown short («5° A»). */
  subjectLabel: string;
  /** The caller is the person a cargo of this diseño. */
  isACargo: boolean;
}

export function rutaApi(disenoId: string): string {
  return `/api/diseno/cursos/${encodeURIComponent(disenoId)}/ruta`;
}

export function promesaHref(promesaId: string): string {
  return `/diseno/promesas/${encodeURIComponent(promesaId)}`;
}

export function prometerHref(disenoId: string, practicaKey: string): string {
  return `/diseno/${encodeURIComponent(disenoId)}/promesas/nueva?practica=${encodeURIComponent(practicaKey)}`;
}

/** Cancels a body nobody will read. A body that is missing or already used is left as it is; this never throws. */
async function endBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already read or locked: nothing is left open.
  }
}

/**
 * Reads the route once; null for any status but 200, a body of another form, or a failure. Every answer's body is
 * ended before it returns: read to its end on a 200, cancelled on any other status or when reading it fails. A body
 * left unread keeps its request open in the browser, so the page would never finish loading.
 */
async function readRuta(disenoId: string): Promise<RutaAnswer | null> {
  let response: Response | null = null;
  try {
    response = await fetch(rutaApi(disenoId), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (response.status !== 200) {
      await endBody(response);
      return null;
    }
    const body = (await response.json()) as RutaAnswer | null;
    return body && Array.isArray(body.vias) ? body : null;
  } catch {
    if (response) await endBody(response);
    return null;
  }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function practicasOf(via: RutaVia): RutaPractica[] {
  return via.procesos.flatMap((proceso) => proceso.practicas);
}

/** «Evaluación · 6 prácticas · 1 promesa». */
export function viaSummary(via: RutaVia): string {
  const practicas = practicasOf(via);
  const promesas = practicas.reduce((sum, p) => sum + p.promesas.length, 0);
  const parts = [plural(practicas.length, 'práctica', 'prácticas')];
  if (promesas > 0) parts.push(plural(promesas, 'promesa', 'promesas'));
  return parts.join(' · ');
}

/** «El mapa de las vías del 5° A. Tú eliges el tramo del camino.» (the second sentence for the person a cargo only). */
export function rutaLine(kind: RutaAnswer['subjectKind'], subject: string, isACargo: boolean): string {
  const map = kind === 'via' ? `El mapa de la vía ${subject}.` : `El mapa de las vías del ${subject}.`;
  return isACargo ? `${map} Tú eliges el tramo del camino.` : map;
}

function LevelWithMark({ level, testId }: { level: Level; testId: string }) {
  return (
    <span data-testid={testId} data-nivel={level}>
      <NivelMarca nivel={level} nombre={levelName(level) ?? undefined} />
    </span>
  );
}

function Niveles({ practica, subject, kind }: { practica: RutaPractica; subject: string; kind: RutaAnswer['subjectKind'] }) {
  const next = practica.nivelRegistro === null ? null : nextLevel(practica.nivelRegistro);
  return (
    <div className="mt-3 rounded-lg border border-gray-200 p-3 sm:p-4" data-testid="ruta-niveles">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-700">Los cinco niveles de esta práctica</h4>
      <ol className="mt-2 space-y-2">
        {practica.niveles.map((nivel) => {
          const isRegistro = practica.nivelRegistro === nivel.nivel;
          const isNext = next === nivel.nivel;
          return (
            <li
              key={nivel.nivel}
              data-testid="ruta-nivel"
              data-nivel={nivel.nivel}
              className={`rounded-md border p-3 ${isRegistro ? 'border-gray-900' : 'border-gray-200'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <NivelMarca nivel={nivel.nivel} nombre={levelName(nivel.nivel) ?? undefined} />
                {isRegistro ? (
                  <span className="text-xs font-semibold text-gray-900" data-testid="ruta-nivel-registro">
                    {kind === 'via' ? 'Registro 2026' : `Registro 2026 del ${subject}`}
                  </span>
                ) : isNext ? (
                  <span className="text-xs text-gray-700" data-testid="ruta-nivel-siguiente">
                    Siguiente paso sugerido
                  </span>
                ) : null}
              </div>
              {nivel.descriptores.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm text-gray-700">
                  {nivel.descriptores.map((d, i) => (
                    <li key={i}>
                      {d.indicador ? <span className="font-semibold">{`${d.indicador}: `}</span> : null}
                      {d.texto}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-gray-600">Esta rúbrica no describe este nivel.</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Practica({
  practica,
  disenoId,
  subject,
  kind,
  isACargo,
}: {
  practica: RutaPractica;
  disenoId: string;
  subject: string;
  kind: RutaAnswer['subjectKind'];
  isACargo: boolean;
}) {
  const [open, setOpen] = useState(false);
  const level = practica.nivelRegistro;
  const next = level === null ? null : nextLevel(level);
  const panelId = `ruta-practica-${practica.practicaKey.replace(/[^a-z0-9]+/gi, '-')}`;
  return (
    <li className="border-t border-gray-200 py-3" data-testid="ruta-practica" data-practica-key={practica.practicaKey}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h3 className="font-semibold text-gray-900" data-testid="ruta-practica-nombre">
            {practica.practicaName}
          </h3>
          {level !== null ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700" data-testid="ruta-registro">
              <span>Registro 2026:</span>
              <LevelWithMark level={level} testId="ruta-registro-nivel" />
            </p>
          ) : null}
          {next !== null ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700" data-testid="ruta-siguiente">
              <span>Siguiente paso sugerido:</span>
              <LevelWithMark level={next} testId="ruta-siguiente-nivel" />
            </p>
          ) : null}
          {practica.promesas.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Promesas en esta práctica">
              {practica.promesas.map((promesa) => {
                const info = promesaStateInfo(promesa.state);
                if (!info) return null;
                return (
                  <li key={promesa.promesaId}>
                    <Link
                      href={promesaHref(promesa.promesaId)}
                      className="inline-flex items-center gap-1 text-sm underline underline-offset-2"
                      data-testid="ruta-promesa"
                    >
                      <span className="sr-only">Promesa: </span>
                      <Badge tone={info.tone}>{info.text}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2">
          {isACargo && !practica.ocupada ? (
            <Button size="sm" variant="outline" href={prometerHref(disenoId, practica.practicaKey)} data-testid="ruta-prometer">
              Prometer en esta práctica
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="quiet"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            data-testid="ruta-practica-abrir"
          >
            {open ? 'Cerrar' : 'Ver los niveles'}
          </Button>
        </div>
      </div>
      {open ? (
        <div id={panelId}>
          <Niveles practica={practica} subject={subject} kind={kind} />
        </div>
      ) : null}
    </li>
  );
}

function Via({
  via,
  disenoId,
  subject,
  kind,
  isACargo,
  startOpen,
}: {
  via: RutaVia;
  disenoId: string;
  subject: string;
  kind: RutaAnswer['subjectKind'];
  isACargo: boolean;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const panelId = `ruta-via-${via.area.replace(/[^a-z0-9]+/gi, '-')}`;
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <Card data-testid="ruta-via" data-area={via.area}>
      <h2>
        <button
          type="button"
          className="flex w-full items-center gap-2 px-4 py-3 text-left"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          data-testid="ruta-via-abrir"
        >
          <Icon aria-hidden="true" className="h-4 w-4 flex-none" />
          <span className="font-semibold uppercase tracking-wide text-gray-900">{via.viaName}</span>
          <span className="text-sm text-gray-600">{`· ${viaSummary(via)}`}</span>
        </button>
      </h2>
      {open ? (
        <div id={panelId} className="px-4 pb-4" data-testid="ruta-via-contenido">
          {via.procesos.length === 0 ? (
            <p className="text-sm text-gray-700" data-testid="ruta-via-vacia">
              Esta vía aún no tiene una rúbrica publicada para mostrar sus prácticas.
            </p>
          ) : (
            via.procesos.map((proceso, i) => (
              <section key={`${proceso.procesoName ?? ''}-${i}`} className="mt-3" data-testid="ruta-proceso">
                {proceso.procesoName ? (
                  <div className="mb-1">
                    <p className="text-xs uppercase tracking-wide text-gray-600">Proceso</p>
                    <p className="font-semibold text-gray-900">{proceso.procesoName}</p>
                  </div>
                ) : null}
                <ul>
                  {proceso.practicas.map((practica) => (
                    <Practica
                      key={practica.practicaKey}
                      practica={practica}
                      disenoId={disenoId}
                      subject={subject}
                      kind={kind}
                      isACargo={isACargo}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      ) : null}
    </Card>
  );
}

export default function RutaCurso({ disenoId, subjectLabel, isACargo }: RutaCursoProps) {
  const [ruta, setRuta] = useState<RutaAnswer | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    setLoadFailed(false);
    const answer = await readRuta(disenoId);
    if (answer) setRuta(answer);
    else setLoadFailed(true);
  }, [disenoId]);

  useEffect(() => {
    setRuta(null);
    void load();
  }, [load]);

  const retry = () => {
    setRuta(null);
    void load();
  };

  if (loadFailed) {
    return (
      <Notice tone="error" title="No se pudo cargar la ruta." data-testid="ruta-error-carga">
        <Button size="sm" variant="outline" className="mt-2" onClick={retry} data-testid="ruta-reintentar">
          Reintentar
        </Button>
      </Notice>
    );
  }
  if (!ruta) return <LoadingBlock label="Cargando la ruta" />;

  const kind = ruta.subjectKind;
  const subject = subjectShortLabel(subjectLabel, kind);
  const hasPracticas = ruta.vias.some((via) => practicasOf(via).length > 0);

  return (
    <div className="space-y-4" data-testid="ruta">
      <div className="space-y-1">
        <p className="text-gray-900" data-testid="ruta-linea">
          {rutaLine(kind, subject, isACargo)}
        </p>
        {ruta.conNiveles ? (
          <p className="text-sm text-gray-600" data-testid="ruta-niveles-origen">
            {kind === 'via' ? 'Los niveles 2026 vienen del registro de la vía.' : 'Los niveles 2026 vienen del registro del curso.'}
          </p>
        ) : null}
        {ruta.sinRegistro && hasPracticas ? (
          <p className="text-sm text-gray-600" data-testid="ruta-sin-registro">
            {kind === 'via'
              ? 'Esta vía no tiene registro 2026. Lee la descripción de cada nivel para ver dónde está hoy.'
              : 'Este curso no tiene registro 2026. Lee la descripción de cada nivel para ver dónde está hoy.'}
          </p>
        ) : null}
      </div>
      {!hasPracticas ? (
        <EmptyState
          headingLevel={2}
          title="Esta ruta aún no tiene prácticas"
          description="Cuando haya una rúbrica publicada para este curso, sus prácticas aparecerán aquí."
          data-testid="ruta-vacia"
        />
      ) : (
        <div className="space-y-3">
          {ruta.vias.map((via) => (
            <Via
              key={via.area}
              via={via}
              disenoId={disenoId}
              subject={subject}
              kind={kind}
              isACargo={isACargo}
              startOpen={ruta.vias.length === 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}
