import React from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { Button, Card, CardBody, Notice } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { levelName } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import type { SaveStatus } from './autosave';
import { sentenceParts, type SentenceInput } from './sentence';
import { legadoHref } from './tarjetas';
import * as T from './textos';

/**
 * Diseño 2027, release 3: the summary beside the form (picture 04, «Tu promesa»): the sentence as it forms, the
 * two levels with their marks, when it will be made, the screen's ONE yellow button «Proponer promesa» (or, with no
 * contraparte, the sentence of PRD 3.2 in its place), «Guardar borrador», the save's state; under it the legado as a
 * link that opens in another tab. It stays in view on a desktop and ends the page on a phone.
 */

export type Bloqueo = 'no_contraparte' | 'choice_pending' | null;

export interface ResumenProps {
  sentence: SentenceInput;
  contraparteName: string | null;
  conCondiciones: boolean;
  bloqueo: Bloqueo;
  disenoId: string;
  status: SaveStatus;
  /** Something on screen is not stored (held back, or waiting for a person). */
  leftover: boolean;
  hasDraft: boolean;
  proposing: boolean;
  stopped: boolean;
  topError: string | null;
  onProponer: () => void;
  onGuardar: () => void;
  onRecargar: () => void;
  legado: { title: string } | null;
  subject: string;
  subjectKind: 'course' | 'via';
}

function Marca({ level }: { level: Level }) {
  return <NivelMarca nivel={level} nombre={levelName(level) ?? undefined} />;
}

export function statusText(status: SaveStatus, leftover: boolean, hasDraft: boolean): string {
  if (status.kind === 'saving') return T.GUARDANDO;
  if (status.kind === 'failed') return T.NO_GUARDADO;
  if (status.kind === 'refused') return T.NO_GUARDADO;
  if (status.kind === 'conflict') return T.SIN_GUARDAR;
  if (leftover) return T.PARTES_SIN_GUARDAR;
  if (status.kind === 'saved' || hasDraft) return T.GUARDADO;
  return T.AUN_SIN_GUARDAR;
}

/** The notice of a stopped autosave: the route's sentence and one action, «Recargar». */
export function ConflictNotice({ message, onRecargar, testId }: { message: string; onRecargar: () => void; testId: string }) {
  return (
    <Notice tone="error" data-testid={testId}>
      <span className="block">{message}</span>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRecargar} data-testid={`${testId}-recargar`}>
        {T.RECARGAR}
      </Button>
    </Notice>
  );
}

export default function Resumen(props: ResumenProps) {
  const { sentence, status } = props;
  const parts = sentenceParts(sentence);
  return (
    <div className="space-y-4">
      <Card leading data-testid="resumen">
        <CardBody className="space-y-4 px-4 py-4 sm:px-5">
          <h2 className="font-semibold uppercase tracking-wide text-gray-900">{T.TU_PROMESA}</h2>
          <p className="break-words text-gray-900" data-testid="frase">
            {parts.map((part, i) => (part.strong ? <strong key={i}>{part.text}</strong> : <React.Fragment key={i}>{part.text}</React.Fragment>))}
          </p>
          {sentence.nivelPartida !== null || sentence.nivelPrometido !== null ? (
            <p className="flex flex-wrap items-center gap-2" data-testid="resumen-niveles">
              {sentence.nivelPartida !== null ? <Marca level={sentence.nivelPartida} /> : <span>{'…'}</span>}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
              <span className="sr-only">a</span>
              {sentence.nivelPrometido !== null ? <Marca level={sentence.nivelPrometido} /> : <span>{'…'}</span>}
            </p>
          ) : null}
          {props.bloqueo === null ? (
            <Notice tone="neutral" data-testid="resumen-hecha">
              {props.contraparteName ? T.QUEDARA_HECHA(props.contraparteName, props.conCondiciones) : T.QUEDARA_HECHA_SIN_NOMBRE(props.conCondiciones)}
            </Notice>
          ) : null}
          {props.stopped && status.kind === 'conflict' ? (
            <ConflictNotice message={status.message} onRecargar={props.onRecargar} testId="resumen-conflicto" />
          ) : null}
          {props.topError ? (
            <Notice tone="error" data-testid="proponer-error">
              {props.topError}
            </Notice>
          ) : null}
          {props.bloqueo === 'no_contraparte' ? (
            <Notice tone="warning" title={T.SIN_CONTRAPARTE} data-testid="proponer-sin-contraparte">
              {T.SIN_CONTRAPARTE_SIGUE}
            </Notice>
          ) : props.bloqueo === 'choice_pending' ? (
            <Notice tone="warning" title={T.ELIGE_CONTRAPARTE} data-testid="proponer-elegir-contraparte">
              {T.ELIGE_CONTRAPARTE_SIGUE}{' '}
              <Link className="font-semibold underline" href={`/diseno/${encodeURIComponent(props.disenoId)}`}>
                {T.IR_AL_CURSO}
              </Link>
            </Notice>
          ) : (
            <Button
              variant="primary"
              className="w-full"
              loading={props.proposing}
              disabled={props.stopped}
              onClick={props.onProponer}
              data-testid="proponer"
            >
              {T.PROPONER}
            </Button>
          )}
          <Button
            variant="quiet"
            className="w-full"
            disabled={props.stopped || props.proposing || status.kind === 'saving'}
            onClick={props.onGuardar}
            data-testid="guardar-borrador"
          >
            {T.GUARDAR_BORRADOR}
          </Button>
          <p className="flex items-center justify-center gap-1 text-center text-sm text-gray-600" role="status" data-testid="estado-guardado">
            {status.kind === 'saved' && !props.leftover ? <Check aria-hidden="true" className="h-4 w-4 flex-none" /> : null}
            <span>{statusText(status, props.leftover, props.hasDraft)}</span>
          </p>
        </CardBody>
      </Card>
      <Card data-testid="resumen-legado">
        <CardBody className="space-y-2 px-4 py-4 sm:px-5">
          <h2 className="font-semibold uppercase tracking-wide text-gray-900">{T.LEGADO_DEL(props.subject, props.subjectKind)}</h2>
          {props.legado ? (
            <>
              <p className="break-words text-sm text-gray-700">{props.legado.title}</p>
              <a
                className="text-sm font-semibold underline"
                href={legadoHref(props.disenoId)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="legado-enlace"
              >
                {T.ABRIR_LEGADO_PESTANA}
              </a>
            </>
          ) : (
            <p className="text-sm text-gray-700" data-testid="sin-legado">
              {props.subjectKind === 'via' ? T.SIN_LEGADO_VIA : T.SIN_LEGADO}
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
