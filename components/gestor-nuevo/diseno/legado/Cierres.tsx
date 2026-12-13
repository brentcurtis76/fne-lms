import React, { useEffect, useState } from 'react';
import { Badge, Card, CardBody, CardHeader } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { isPromesaState, levelMark, promesaStateInfo, type Level, type PromesaState } from '../../../../lib/diseno/shared';
import { isUuid } from '../../../../lib/diseno/ground/shapes';
import { momentText } from '../archivo';

/**
 * Diseño 2027, release 4: in the tab «Legado» of a course, how last year's promesas of that course closed (PRD 8.5,
 * last point: what a closing leaves is added to the legado of the course for the following year, whatever the final
 * state; a revoked promesa leaves its reason). For each promesa: what was promised (práctica, vía, levels, who made
 * it), how it closed (state in words, level reached, evidence), the material de legado, the three texts, and a
 * revoked promesa's reason.
 *
 * The data is the answer of `GET /api/diseno/cursos/<diseño id>/cierres` (R4 contract section 5: the answer of
 * `diseno_legado_cierres`, 404 when the database answers null, that is for anybody who may not read the legado, a
 * school that is off, or a diseño with no earlier year). It comes as a prop when the page already has it, else this
 * piece reads it once. It draws nothing at all unless the answer holds at least one closing: while reading, on a
 * 404, on any failure, or with an empty list, the tab stays exactly as before. Kit pieces only, so both looks hold;
 * on a phone everything stacks.
 */

/** A link as a closing keeps it: an https address and, for the material de legado, a line saying what it is. */
export interface CierreLink {
  url: string;
  label: string | null;
}

/** One closing of last year's promesas, copied field by field from the answer. */
export interface LegadoCierre {
  state: PromesaState;
  viaName: string | null;
  procesoName: string | null;
  practicaName: string;
  realizadorName: string | null;
  nivelPartida: Level | null;
  nivelPrometido: Level | null;
  nivelAlcanzado: Level | null;
  evidenceLinks: CierreLink[];
  materialLegado: CierreLink[];
  queFunciono: string | null;
  queNoFunciono: string | null;
  queRecomiendo: string | null;
  revokeReason: string | null;
  closedAt: string | null;
}

/** The answer of the route, shaped: the earlier diseño, its year and its closings. */
export interface LegadoCierres {
  disenoId: string;
  year: number;
  cierres: LegadoCierre[];
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;
const levelOrNull = (value: unknown): Level | null => {
  const mark = levelMark(value);
  return mark ? mark.level : null;
};

function links(value: unknown, labelRequired: boolean): CierreLink[] {
  if (!Array.isArray(value)) return [];
  const out: CierreLink[] = [];
  for (const item of value) {
    if (!isRow(item) || typeof item.url !== 'string' || !/^https:\/\/\S+$/i.test(item.url)) continue;
    const label = textOrNull(item.label);
    if (labelRequired && label === null) continue;
    out.push({ url: item.url, label });
  }
  return out;
}

function toCierre(row: unknown): LegadoCierre | null {
  if (!isRow(row) || !isPromesaState(row.state)) return null;
  const practicaName = textOrNull(row.practica_name);
  if (practicaName === null) return null;
  return {
    state: row.state,
    viaName: textOrNull(row.via_name),
    procesoName: textOrNull(row.proceso_name),
    practicaName,
    realizadorName: textOrNull(row.realizador_name),
    nivelPartida: levelOrNull(row.nivel_partida),
    nivelPrometido: levelOrNull(row.nivel_prometido),
    nivelAlcanzado: levelOrNull(row.nivel_alcanzado),
    evidenceLinks: links(row.evidence_links, false),
    materialLegado: links(row.material_legado, true),
    queFunciono: textOrNull(row.que_funciono),
    queNoFunciono: textOrNull(row.que_no_funciono),
    queRecomiendo: textOrNull(row.que_recomiendo),
    revokeReason: row.state === 'revocada' ? textOrNull(row.revoke_reason) : null,
    closedAt: textOrNull(row.closed_at),
  };
}

/** Copies the route's answer field by field (known keys only); null when it is not that answer. */
export function shapeCierres(data: unknown): LegadoCierres | null {
  if (!isRow(data) || !isUuid(data.diseno_id) || !Array.isArray(data.cierres)) return null;
  const year = typeof data.year === 'number' && Number.isSafeInteger(data.year) && data.year > 0 ? data.year : null;
  if (year === null) return null;
  const cierres = data.cierres.map(toCierre).filter((c): c is LegadoCierre => c !== null);
  return { disenoId: data.diseno_id.toLowerCase(), year, cierres };
}

export function cierresApi(disenoId: string): string {
  return `/api/diseno/cursos/${encodeURIComponent(disenoId)}/cierres`;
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
 * Reads the route once; null for a 404, any other status, a body of another form, or a failure. Every answer's body
 * is ended before it returns: read to its end on a 200, cancelled on any other status or when reading it fails. A
 * body left unread keeps its request open in the browser, so the page would never finish loading.
 */
export async function readCierres(disenoId: string): Promise<LegadoCierres | null> {
  let response: Response | null = null;
  try {
    response = await fetch(cierresApi(disenoId), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (response.status !== 200) {
      await endBody(response);
      return null;
    }
    return shapeCierres(await response.json());
  } catch {
    if (response) await endBody(response);
    return null;
  }
}

/** The words of this section (every visible text of it). */
export const CIERRES = {
  titulo: (year: number) => `Cómo cerraron las promesas de ${year}`,
  intro:
    'Lo que se prometió el año pasado en este curso, cómo cerró y lo que dejó quien lo prometió para quien continúe.',
  prometio: (name: string) => `La hizo ${name}`,
  partida: 'Nivel de partida',
  prometido: 'Nivel prometido',
  alcanzado: 'Nivel alcanzado',
  cerro: (day: string) => `Se cerró el ${day}`,
  motivo: 'Por qué se revocó',
  evidencia: 'Evidencia',
  material: 'Material de legado',
  queFunciono: 'Qué funcionó',
  queNoFunciono: 'Qué no funcionó',
  queRecomiendo: 'Qué recomiendo a quien continúe',
  otraPestana: ' (se abre en otra pestaña)',
} as const;

function Nivel({ level, label, testId }: { level: Level; label: string; testId: string }) {
  const mark = levelMark(level);
  if (!mark) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid={testId} data-nivel={mark.level} title={mark.label}>
      <span className="text-sm text-gray-600">{`${label}:`}</span>
      <NivelMarca nivel={mark.level} nombre={mark.name} />
    </span>
  );
}

function Enlaces({ title, list, testId }: { title: string; list: CierreLink[]; testId: string }) {
  if (list.length === 0) return null;
  return (
    <div data-testid={testId}>
      <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
      <ul className="mt-1 space-y-1">
        {list.map((link, i) => (
          <li key={`${link.url}-${i}`} className="min-w-0">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-sm font-semibold underline underline-offset-2"
            >
              {link.label ?? link.url}
              <span className="sr-only">{CIERRES.otraPestana}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Texto({ title, text, testId }: { title: string; text: string | null; testId: string }) {
  if (text === null) return null;
  return (
    <div data-testid={testId}>
      <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
      <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{text}</p>
    </div>
  );
}

function CierreFila({ cierre }: { cierre: LegadoCierre }) {
  const info = promesaStateInfo(cierre.state);
  const where = [cierre.viaName, cierre.procesoName].filter((part): part is string => part !== null).join(' · ');
  const closed = momentText(cierre.closedAt);
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0" data-testid="legado-cierre" data-state={cierre.state}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold text-gray-900">{cierre.practicaName}</h3>
          {where ? <p className="mt-1 text-sm text-gray-700">{where}</p> : null}
          {cierre.realizadorName ? <p className="mt-1 text-sm text-gray-700">{CIERRES.prometio(cierre.realizadorName)}</p> : null}
        </div>
        {info ? (
          <div className="flex-none">
            <Badge tone={info.tone} data-testid="legado-cierre-estado">
              {info.text}
            </Badge>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
        {cierre.nivelPartida !== null ? <Nivel level={cierre.nivelPartida} label={CIERRES.partida} testId="legado-cierre-partida" /> : null}
        {cierre.nivelPrometido !== null ? (
          <Nivel level={cierre.nivelPrometido} label={CIERRES.prometido} testId="legado-cierre-prometido" />
        ) : null}
        {cierre.nivelAlcanzado !== null ? (
          <Nivel level={cierre.nivelAlcanzado} label={CIERRES.alcanzado} testId="legado-cierre-alcanzado" />
        ) : null}
      </div>
      {closed ? <p className="text-sm text-gray-700">{CIERRES.cerro(closed)}</p> : null}
      <Texto title={CIERRES.motivo} text={cierre.revokeReason} testId="legado-cierre-motivo" />
      <Enlaces title={CIERRES.evidencia} list={cierre.evidenceLinks} testId="legado-cierre-evidencia" />
      <Enlaces title={CIERRES.material} list={cierre.materialLegado} testId="legado-cierre-material" />
      <Texto title={CIERRES.queFunciono} text={cierre.queFunciono} testId="legado-cierre-funciono" />
      <Texto title={CIERRES.queNoFunciono} text={cierre.queNoFunciono} testId="legado-cierre-no-funciono" />
      <Texto title={CIERRES.queRecomiendo} text={cierre.queRecomiendo} testId="legado-cierre-recomiendo" />
    </li>
  );
}

/** The section itself, from an answer already shaped; nothing when the answer holds no closing. */
export function CierresLista({ answer }: { answer: LegadoCierres | null }) {
  if (!answer || answer.cierres.length === 0) return null;
  return (
    <section className="mt-4" aria-labelledby="legado-cierres-titulo" data-testid="legado-cierres">
      <Card>
        <CardHeader>
          <h2 id="legado-cierres-titulo" className="text-lg font-semibold text-gray-900">
            {CIERRES.titulo(answer.year)}
          </h2>
          <p className="mt-1 text-sm text-gray-700">{CIERRES.intro}</p>
        </CardHeader>
        <CardBody>
          <ul className="divide-y divide-gray-200">
            {answer.cierres.map((cierre, i) => (
              <CierreFila key={`${cierre.practicaName}-${cierre.closedAt ?? ''}-${i}`} cierre={cierre} />
            ))}
          </ul>
        </CardBody>
      </Card>
    </section>
  );
}

export interface CierresProps {
  disenoId: string;
  /** The answer, when the page already read it; leave it out and this piece reads the route once. */
  answer?: LegadoCierres | null;
}

export default function Cierres({ disenoId, answer }: CierresProps) {
  const given = answer !== undefined;
  const [read, setRead] = useState<LegadoCierres | null>(null);

  useEffect(() => {
    if (given) return undefined;
    let live = true;
    setRead(null);
    void readCierres(disenoId).then((result) => {
      if (live && result && result.cierres.length > 0) setRead(result);
    });
    return () => {
      live = false;
    };
  }, [disenoId, given]);

  return <CierresLista answer={given ? answer ?? null : read} />;
}
