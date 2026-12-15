import Guia from '../guias/Guia';
import React, { useId } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { Badge, Button, Card, CardBody, Field, Input, LoadingBlock, Notice, Radio, Select, Textarea } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { condicionAnswerInfo, levelName, LEVELS, promesaStateInfo, subjectShortLabel } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import type { RutaCurso, RutaPractica, RutaVia } from '../../../../lib/diseno/ruta/shapes';
import type { FormLink, PromesaFormData } from '../../../../lib/diseno/promesas/formClient';
import PersonaCondicion from './PersonaCondicion';
import {
  CONDICIONES_MAX,
  CONDICION_MAX,
  EVIDENCIA_MAX,
  HITOS_MAX,
  HITO_EVIDENCIA_MAX,
  HITO_NOMBRE_MAX,
  isDayInYear,
  levelFrom,
  type Draft,
  type DraftCondicion,
  type DraftHito,
  type DraftIssues,
  type DraftPerson,
} from './draft';
import * as T from './textos';

/**
 * Diseño 2027, release 3: the six numbered cards of the form that writes a promesa, in the order of the sentence
 * (PRD 9 row 5; picture 04): 1 práctica, 2 niveles, 3 fecha y evidencia, 4 condiciones, 5 hitos, 6 contraparte y
 * quién la verá (with «En apoyo de», PRD 8.6). Kit pieces only, so both looks hold; one column on a phone.
 */

export type CardNo = 1 | 2 | 3 | 4 | 5 | 6;

interface ShellProps {
  no: CardNo;
  status?: React.ReactNode;
  /** The route's sentence about this card (a refused save or «Proponer»). */
  error?: string | null;
  children: React.ReactNode;
}

/** A numbered card: number, title, its state in words, the route's sentence when one concerns it. */
export function CardShell({ no, status, error, children }: ShellProps) {
  const titleId = useId();
  return (
    <Card data-testid={`tarjeta-${no}`}>
      <section aria-labelledby={titleId}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 sm:px-5">
          <h2 id={titleId} className="flex min-w-0 items-center gap-3 font-semibold uppercase tracking-wide text-gray-900">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand_primary text-sm text-white"
            >
              {no}
            </span>
            <span className="sr-only">{`${no}. `}</span>
            <span className="min-w-0 break-words">{T.CARD_TITLES[no - 1]}</span>
          </h2>
          {status ? <span data-testid={`tarjeta-${no}-estado`}>{status}</span> : null}
        </div>
        <CardBody className="space-y-4 px-4 py-4 sm:px-5">
          {error ? (
            <Notice tone="error" data-testid={`tarjeta-${no}-error`}>
              {error}
            </Notice>
          ) : null}
          {children}
        </CardBody>
      </section>
    </Card>
  );
}

const completa = <Badge tone="success">{T.COMPLETA}</Badge>;

/** The ruta's prácticas, flat, with their vía and proceso. */
export interface PracticaEnRuta {
  via: RutaVia;
  procesoIndex: number;
  procesoName: string | null;
  practica: RutaPractica;
}

export function practicasDe(ruta: RutaCurso | null): PracticaEnRuta[] {
  if (!ruta) return [];
  return ruta.vias.flatMap((via) =>
    via.procesos.flatMap((proceso, procesoIndex) =>
      proceso.practicas.map((practica) => ({ via, procesoIndex, procesoName: proceso.procesoName, practica }))
    )
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 1. La práctica

export interface PracticaCardProps {
  ruta: RutaCurso | null;
  rutaFailed: boolean;
  onRetryRuta: () => void;
  /** Frozen once the promesa exists: the names as the promesa stored them. */
  frozen: { viaName: string | null; procesoName: string | null; practicaName: string } | null;
  practicaKey: string | null;
  /** The prácticas that already have an open promesa (key → its promesa id). */
  ocupadas: Map<string, string>;
  /** A práctica asked for by the address that is taken. */
  pedidaOcupada: string | null;
  selection: { area: string | null; procesoIndex: number | null };
  onSelection: (selection: { area: string | null; procesoIndex: number | null }) => void;
  onPractica: (key: string | null) => void;
  subjectKind: 'course' | 'via';
  subject: string;
  year: number;
  error?: string | null;
}

export function PracticaCard(props: PracticaCardProps) {
  const { ruta, frozen, practicaKey, ocupadas, selection, subjectKind, subject, year } = props;
  const fixedLine = (
    <p className="flex flex-wrap items-baseline gap-x-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700" data-testid="practica-curso">
      <span className="font-semibold text-gray-900">
        {subjectKind === 'via' ? T.VIA_LINEA(subject, year) : T.CURSO_LINEA(subject, year)}
      </span>
      <span>{subjectKind === 'via' ? T.VIA_AYUDA : T.CURSO_AYUDA}</span>
    </p>
  );

  if (frozen) {
    return (
      <CardShell no={1} status={completa} error={props.error}>
        <dl className="grid gap-3 sm:grid-cols-3" data-testid="practica-fija">
          {[
            [T.LABEL_VIA, frozen.viaName ?? '-'],
            [T.LABEL_PROCESO, frozen.procesoName ?? T.SIN_PROCESO],
            [T.LABEL_PRACTICA, frozen.practicaName],
          ].map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-sm font-medium text-gray-700">{term}</dt>
              <dd className="break-words text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-gray-600">{T.PRACTICA_FIJA}</p>
        {fixedLine}
      </CardShell>
    );
  }

  let body: React.ReactNode;
  if (props.rutaFailed) {
    body = (
      <Notice tone="error" title={T.RUTA_ERROR} data-testid="ruta-error">
        <Button size="sm" variant="outline" className="mt-2" onClick={props.onRetryRuta}>
          {T.REINTENTAR}
        </Button>
      </Notice>
    );
  } else if (!ruta) {
    body = <LoadingBlock label={T.RUTA_CARGANDO} />;
  } else {
    const vias = ruta.vias.filter((via) => via.procesos.some((p) => p.practicas.length > 0));
    const via = vias.find((v) => v.area === selection.area) ?? null;
    const proceso = via && selection.procesoIndex !== null ? via.procesos[selection.procesoIndex] ?? null : null;
    body =
      vias.length === 0 ? (
        <p className="text-sm text-gray-700">{T.RUTA_VACIA}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={T.LABEL_VIA} required>
            <Select
              value={via?.area ?? ''}
              onChange={(e) => {
                const area = e.target.value || null;
                const next = vias.find((v) => v.area === area);
                const only = next && next.procesos.length === 1 ? 0 : null;
                props.onSelection({ area, procesoIndex: only });
                props.onPractica(null);
              }}
              data-testid="practica-via"
            >
              <option value="">{T.ELIGE}</option>
              {vias.map((v) => (
                <option key={v.area} value={v.area}>
                  {v.viaName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={T.LABEL_PROCESO} required>
            <Select
              value={selection.procesoIndex === null ? '' : String(selection.procesoIndex)}
              disabled={!via}
              onChange={(e) => {
                props.onSelection({ area: selection.area, procesoIndex: e.target.value === '' ? null : Number(e.target.value) });
                props.onPractica(null);
              }}
              data-testid="practica-proceso"
            >
              <option value="">{T.ELIGE}</option>
              {(via?.procesos ?? []).map((p, i) => (
                <option key={i} value={String(i)}>
                  {p.procesoName ?? T.SIN_PROCESO}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={T.LABEL_PRACTICA} required>
            <Select
              value={practicaKey ?? ''}
              disabled={!proceso}
              onChange={(e) => props.onPractica(e.target.value || null)}
              data-testid="practica-practica"
            >
              <option value="">{T.ELIGE}</option>
              {(proceso?.practicas ?? []).map((p) => {
                const taken = ocupadas.has(p.practicaKey);
                return (
                  <option key={p.practicaKey} value={p.practicaKey} disabled={taken}>
                    {taken ? `${p.practicaName}${T.OCUPADA_SUFIJO}` : p.practicaName}
                  </option>
                );
              })}
            </Select>
          </Field>
        </div>
      );
  }

  return (
    <CardShell no={1} status={practicaKey ? completa : undefined} error={props.error}>
      <Guia id="g02" />
      {props.pedidaOcupada ? (
        <Notice tone="warning" data-testid="practica-pedida-ocupada">
          {T.PRACTICA_OCUPADA_AVISO}{' '}
          <Link className="font-semibold underline" href={`/diseno/promesas/${encodeURIComponent(props.pedidaOcupada)}`}>
            {T.VER_ESA_PROMESA}
          </Link>
        </Notice>
      ) : null}
      {body}
      {fixedLine}
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Niveles

function Descripcion({ practica, level }: { practica: RutaPractica; level: Level }) {
  const nivel = practica.niveles.find((n) => n.nivel === level);
  if (!nivel || nivel.descriptores.length === 0) return <span className="block">{T.SIN_DESCRIPCION}</span>;
  return (
    <>
      {nivel.descriptores.map((d, i) => (
        <span key={i} className="block">
          {d.indicador ? <span className="font-semibold">{`${d.indicador}: `}</span> : null}
          {d.texto}
        </span>
      ))}
    </>
  );
}

function Marca({ level }: { level: Level }) {
  return <NivelMarca nivel={level} nombre={levelName(level) ?? undefined} />;
}

export interface NivelesCardProps {
  practica: RutaPractica | null;
  rutaLoading: boolean;
  partida: Level | null;
  prometido: Level | null;
  onPartida: (level: Level) => void;
  onPrometido: (level: Level) => void;
  subjectKind: 'course' | 'via';
  subject: string;
  disenoId: string;
  hasLegado: boolean;
  error?: string | null;
}

export function legadoHref(disenoId: string): string {
  return `/diseno/${encodeURIComponent(disenoId)}?vista=legado`;
}

export function NivelesCard(props: NivelesCardProps) {
  const { practica, partida, prometido, subjectKind, subject } = props;
  const name = useId();
  const complete = partida !== null && prometido !== null && prometido > partida;
  if (!practica) {
    return (
      <CardShell no={2} error={props.error}>
        {props.rutaLoading ? <LoadingBlock label={T.RUTA_CARGANDO} /> : <p className="text-sm text-gray-700">{T.PRIMERO_PRACTICA}</p>}
      </CardShell>
    );
  }
  const bajo = partida !== null && prometido !== null && prometido <= partida;
  return (
    <CardShell no={2} status={complete ? completa : undefined} error={props.error}>
      <Field label={T.LABEL_PARTIDA} help={subjectKind === 'via' ? T.AYUDA_PARTIDA_VIA : T.AYUDA_PARTIDA} group required>
        {LEVELS.map((level) => (
          <div
            key={level}
            className={`rounded-lg border p-3 ${partida === level ? 'border-gray-900' : 'border-gray-200'}`}
            data-testid="partida-opcion"
            data-nivel={level}
          >
            <Radio
              name={`${name}-partida`}
              value={String(level)}
              checked={partida === level}
              onChange={(e) => {
                const l = levelFrom(e.target.value);
                if (l !== null) props.onPartida(l);
              }}
              label={<Marca level={level} />}
              help={<Descripcion practica={practica} level={level} />}
            />
          </div>
        ))}
      </Field>
      {practica.nivelRegistro !== null ? (
        <Notice tone="neutral" data-testid="nivel-registro">
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{T.REGISTRO_LINEA(subject, subjectKind)}</span>
            <Marca level={practica.nivelRegistro} />
          </span>{' '}
          {T.TU_DECIDES}{' '}
          {props.hasLegado ? (
            <a className="font-semibold underline" href={legadoHref(props.disenoId)} target="_blank" rel="noopener noreferrer">
              {T.ABRIR_LEGADO}
            </a>
          ) : null}
        </Notice>
      ) : (
        <Notice tone="neutral" data-testid="nivel-sin-registro">
          {subjectKind === 'via' ? T.SIN_REGISTRO_VIA : T.SIN_REGISTRO}{' '}
          {props.hasLegado ? (
            <a className="font-semibold underline" href={legadoHref(props.disenoId)} target="_blank" rel="noopener noreferrer">
              {T.ABRIR_LEGADO}
            </a>
          ) : null}
        </Notice>
      )}
      {partida === 4 ? (
        <Notice tone="warning" data-testid="nivel-consolidado">
          {T.CONSOLIDADO_AVISO}
        </Notice>
      ) : null}
      <Field label={T.LABEL_PROMETIDO} help={T.AYUDA_PROMETIDO} error={bajo ? T.PROMETIDO_BAJO : undefined} group required>
        {LEVELS.map((level) => {
          const unavailable = level === 0 || (partida !== null && level <= partida);
          const tag =
            level === 0 || (partida !== null && level < partida)
              ? T.NO_DISPONIBLE
              : partida === level
                ? T.ES_PARTIDA
                : partida !== null
                  ? T.PASOS[level - partida]
                  : '';
          return (
            <div
              key={level}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 ${prometido === level ? 'border-gray-900' : 'border-gray-200'}`}
              data-testid="prometido-opcion"
              data-nivel={level}
            >
              <Radio
                name={`${name}-prometido`}
                value={String(level)}
                checked={prometido === level}
                disabled={unavailable && prometido !== level}
                onChange={(e) => {
                  const l = levelFrom(e.target.value);
                  if (l !== null) props.onPrometido(l);
                }}
                label={<Marca level={level} />}
              />
              {tag ? <span className="text-sm text-gray-600">{tag}</span> : null}
            </div>
          );
        })}
      </Field>
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Fecha y evidencia

export interface FechaCardProps {
  year: number;
  fecha: string;
  evidencia: string;
  onFecha: (value: string) => void;
  onEvidencia: (value: string) => void;
  issues: DraftIssues;
  error?: string | null;
}

export function FechaCard({ year, fecha, evidencia, onFecha, onEvidencia, issues, error }: FechaCardProps) {
  const complete = isDayInYear(fecha, year) && evidencia.trim() !== '' && !issues.evidencia;
  return (
    <CardShell no={3} status={complete ? completa : undefined} error={error}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T.LABEL_FECHA} help={T.AYUDA_FECHA(year)} error={issues.fecha ? `${issues.fecha} ${T.SIN_GUARDAR}.` : undefined} required>
          <Input
            type="date"
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            value={fecha}
            onChange={(e) => onFecha(e.target.value)}
            data-testid="campo-fecha"
          />
        </Field>
        <Field label={T.LABEL_ANIO} help={T.AYUDA_ANIO}>
          <Input value={String(year)} readOnly disabled data-testid="campo-anio" />
        </Field>
      </div>
      <Field
        label={T.LABEL_EVIDENCIA}
        help={T.AYUDA_EVIDENCIA}
        error={issues.evidencia ? `${issues.evidencia} ${T.SIN_GUARDAR}.` : undefined}
        required
      >
        <Textarea
          rows={3}
          maxLength={EVIDENCIA_MAX}
          value={evidencia}
          onChange={(e) => onEvidencia(e.target.value)}
          data-testid="campo-evidencia"
        />
      </Field>
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Condiciones

export interface CondicionesCardProps {
  disenoId: string;
  condiciones: DraftCondicion[];
  onTexto: (localId: string, texto: string) => void;
  onPersona: (localId: string, person: DraftPerson) => void;
  onQuitar: (localId: string) => void;
  onAgregar: () => void;
  /** Show each condición's answer from the earlier round (a returned promesa). */
  showAnswers: boolean;
  issues: DraftIssues;
  error?: string | null;
}

export function CondicionesCard(props: CondicionesCardProps) {
  const { condiciones, issues } = props;
  const complete = condiciones.length > 0 && condiciones.every((c) => c.texto.trim() !== '' && c.provider);
  const status = condiciones.length === 0 ? <Badge tone="neutral" plain>{T.OPCIONAL}</Badge> : complete ? completa : undefined;
  return (
    <CardShell no={4} status={status} error={props.error}>
      <p className="text-sm text-gray-700">{T.CONDICIONES_INTRO}</p>
      <Guia id="g05" />
      {condiciones.length > 0 ? (
        <ul className="space-y-3">
          {condiciones.map((c, i) => {
            const answer = props.showAnswers && c.answer ? condicionAnswerInfo(c.answer) : null;
            const issue = issues.condiciones[c.localId];
            return (
              <li key={c.localId} className="rounded-lg border border-gray-200 p-3" data-testid="condicion">
                <div className="flex items-start gap-2">
                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                    <Field label={<>{T.LABEL_NECESITO}<span className="sr-only">{` (condición ${i + 1})`}</span></>}>
                      <Input
                        value={c.texto}
                        maxLength={CONDICION_MAX}
                        onChange={(e) => props.onTexto(c.localId, e.target.value)}
                        data-testid="condicion-texto"
                      />
                    </Field>
                    <PersonaCondicion
                      disenoId={props.disenoId}
                      value={c.provider}
                      onChange={(person) => props.onPersona(c.localId, person)}
                      label={<>{T.LABEL_APORTA}<span className="sr-only">{` (condición ${i + 1})`}</span></>}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="quiet"
                    iconOnly
                    aria-label={`${T.QUITAR_CONDICION} ${i + 1}`}
                    onClick={() => props.onQuitar(c.localId)}
                    data-testid="condicion-quitar"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
                {answer ? (
                  <p className="mt-2" data-testid="condicion-respuesta">
                    <Badge tone={answer.tone}>{answer.text}</Badge>
                  </p>
                ) : null}
                {issue ? (
                  <p className="mt-2 text-sm text-red-600" data-testid="condicion-pendiente">
                    {`${issue} ${T.SIN_GUARDAR}.`}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {condiciones.length < CONDICIONES_MAX ? (
        <Button size="sm" variant="outline" onClick={props.onAgregar} data-testid="condicion-agregar">
          {`+ ${T.AGREGAR_CONDICION}`}
        </Button>
      ) : (
        <p className="text-sm text-gray-600">{T.CONDICIONES_TOPE}</p>
      )}
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 5. Hitos

export interface HitosCardProps {
  year: number;
  hitos: DraftHito[];
  onHito: (localId: string, patch: Partial<Omit<DraftHito, 'localId' | 'key'>>) => void;
  onQuitar: (localId: string) => void;
  onAgregar: () => void;
  issues: DraftIssues;
  error?: string | null;
}

export function HitosCard(props: HitosCardProps) {
  const { hitos, year, issues } = props;
  const complete =
    hitos.length > 0 &&
    hitos.every((h) => h.nombre.trim() && h.mesInicio && h.fechaFin && h.evidencia.trim() && !issues.hitos[h.localId]);
  const status =
    hitos.length === 0 ? undefined : <Badge tone={complete ? 'success' : 'neutral'}>{T.HITOS_CUENTA(hitos.length)}</Badge>;
  return (
    <CardShell no={5} status={status} error={props.error}>
      <Notice tone="neutral">{T.HITOS_AYUDA}</Notice>
      <Guia id="g06" />
      {hitos.length > 0 ? (
        <ol className="space-y-3">
          {hitos.map((h, i) => {
            const issue = issues.hitos[h.localId];
            return (
              <li key={h.localId} className="rounded-lg border border-gray-200 p-3" data-testid="hito">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-900">{T.HITO_N(i + 1)}</h3>
                  <Button
                    size="sm"
                    variant="quiet"
                    iconOnly
                    aria-label={`${T.QUITAR_HITO} ${i + 1}`}
                    onClick={() => props.onQuitar(h.localId)}
                    data-testid="hito-quitar"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid gap-3">
                  <Field label={<>{T.LABEL_HITO}<span className="sr-only">{` ${i + 1}`}</span></>}>
                    <Input
                      value={h.nombre}
                      maxLength={HITO_NOMBRE_MAX}
                      onChange={(e) => props.onHito(h.localId, { nombre: e.target.value })}
                      data-testid="hito-nombre"
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={<>{T.LABEL_MES}<span className="sr-only">{` (hito ${i + 1})`}</span></>}>
                      <Input
                        type="month"
                        min={`${year}-01`}
                        max={`${year}-12`}
                        value={h.mesInicio}
                        onChange={(e) => props.onHito(h.localId, { mesInicio: e.target.value })}
                        data-testid="hito-mes"
                      />
                    </Field>
                    <Field label={<>{T.LABEL_FIN}<span className="sr-only">{` (hito ${i + 1})`}</span></>}>
                      <Input
                        type="date"
                        min={`${year}-01-01`}
                        max={`${year}-12-31`}
                        value={h.fechaFin}
                        onChange={(e) => props.onHito(h.localId, { fechaFin: e.target.value })}
                        data-testid="hito-fin"
                      />
                    </Field>
                  </div>
                  <Field label={<>{T.LABEL_HITO_EVIDENCIA}<span className="sr-only">{` (hito ${i + 1})`}</span></>}>
                    <Input
                      value={h.evidencia}
                      maxLength={HITO_EVIDENCIA_MAX}
                      onChange={(e) => props.onHito(h.localId, { evidencia: e.target.value })}
                      data-testid="hito-evidencia"
                    />
                  </Field>
                </div>
                {issue ? (
                  <p className="mt-2 text-sm text-red-600" data-testid="hito-pendiente">
                    {`${issue} ${T.SIN_GUARDAR}.`}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-gray-600">{T.HITOS_NINGUNO}</p>
      )}
      {hitos.length < HITOS_MAX ? (
        <Button size="sm" variant="outline" onClick={props.onAgregar} data-testid="hito-agregar">
          {`+ ${T.AGREGAR_HITO}`}
        </Button>
      ) : (
        <p className="text-sm text-gray-600">{T.HITOS_TOPE}</p>
      )}
    </CardShell>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 6. Contraparte y quién la verá

/** «Ana Fuentes · Liderazgo · «Tiempo protegido…»». */
export function apoyoLabel(link: FormLink): string {
  const where = link.subject_kind === 'via' ? link.via_name ?? subjectShortLabel(link.subject_label, 'via') : subjectShortLabel(link.subject_label, 'course');
  return [link.realizador_name ?? 'Sin nombre', where, `«${link.practica_name}»`].join(' · ');
}

export interface ContraparteCardProps {
  form: PromesaFormData;
  disenoId: string;
  enApoyoDe: string | null;
  enApoyoDeLink: FormLink | null;
  onApoyo: (link: FormLink | null) => void;
  /** The view says why «Proponer» is not offered (a stored promesa). */
  bloqueado: 'no_contraparte' | 'choice_pending' | null;
  error?: string | null;
}

export function ContraparteCard(props: ContraparteCardProps) {
  const { form } = props;
  const status = props.bloqueado ?? (form.contraparte.status === 'resolved' ? null : form.contraparte.status === 'none' ? 'no_contraparte' : 'choice_pending');
  const options = [...form.apoyables];
  if (props.enApoyoDeLink && !options.some((o) => o.promesa_id === props.enApoyoDeLink!.promesa_id)) options.unshift(props.enApoyoDeLink);
  const chosen = options.find((o) => o.promesa_id === props.enApoyoDe) ?? null;
  const chosenState = chosen ? promesaStateInfo(chosen.state) : null;
  return (
    <CardShell no={6} status={status === null ? completa : undefined} error={props.error}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0" data-testid="contraparte">
          <h3 className="text-sm font-semibold text-gray-900">{T.LABEL_CONTRAPARTE}</h3>
          {status === null ? (
            <>
              <p className="mt-1 break-words font-semibold text-gray-900" data-testid="contraparte-nombre">
                {form.contraparte.name ?? '-'}
              </p>
              <p className="mt-1 text-sm text-gray-600">{T.CONTRAPARTE_AYUDA}</p>
            </>
          ) : status === 'no_contraparte' ? (
            <Notice tone="warning" title={T.SIN_CONTRAPARTE} className="mt-1" data-testid="contraparte-ninguna">
              {T.SIN_CONTRAPARTE_SIGUE}
            </Notice>
          ) : (
            <Notice tone="warning" title={T.ELIGE_CONTRAPARTE(form.subject_kind)} className="mt-1" data-testid="contraparte-elegir">
              {T.ELIGE_CONTRAPARTE_SIGUE(form.subject_kind)}{' '}
              <Link className="font-semibold underline" href={`/diseno/${encodeURIComponent(props.disenoId)}`}>
                {T.IR_AL_CURSO(form.subject_kind)}
              </Link>
            </Notice>
          )}
          {status !== null && <Guia id="g07" />}
        </div>
        <div className="min-w-0" data-testid="quien-la-vera">
          <h3 className="text-sm font-semibold text-gray-900">{T.LABEL_QUIEN_VE}</h3>
          <p className="mt-1 text-gray-900">{T.VEN_BORRADOR(form.subject_kind)}</p>
          <p className="mt-1 text-gray-900" data-testid="quien-la-vera-hecha">
            {T.verasLinea(form.audiencia.grupos, form.audiencia.count)}
          </p>
        </div>
      </div>
      <div className="border-t border-gray-200 pt-4">
        {options.length === 0 ? (
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{T.LABEL_APOYO}</h3>
            <p className="mt-1 text-sm text-gray-600" data-testid="apoyo-sin-opciones">
              {T.APOYO_SIN_OPCIONES}
            </p>
          </div>
        ) : (
          <Field label={T.LABEL_APOYO} help={T.APOYO_AYUDA}>
            <Select
              value={props.enApoyoDe ?? ''}
              onChange={(e) => props.onApoyo(options.find((o) => o.promesa_id === e.target.value) ?? null)}
              data-testid="apoyo-select"
            >
              <option value="">{T.APOYO_NINGUNA}</option>
              {options.map((o) => (
                <option key={o.promesa_id} value={o.promesa_id}>
                  {apoyoLabel(o)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {chosen ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 p-3" data-testid="apoyo-elegida">
            <span className="min-w-0 break-words text-gray-900">
              {apoyoLabel(chosen)}{' '}
              {chosenState ? <Badge tone={chosenState.tone}>{chosenState.text}</Badge> : null}
            </span>
            <Button size="sm" variant="quiet" onClick={() => props.onApoyo(null)} data-testid="apoyo-quitar">
              {T.QUITAR}
            </Button>
          </div>
        ) : null}
      </div>
    </CardShell>
  );
}
