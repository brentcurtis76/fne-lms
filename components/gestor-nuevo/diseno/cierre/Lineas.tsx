import React from 'react';
import Link from 'next/link';
import { Badge, Card, CardBody, CardHeader, CardTitle } from '../../../ui/kit';
import { isLevel, promesaStateInfo } from '../../../../lib/diseno/shared';
import { promesaPageHref } from '../../../../lib/diseno/promesas/client';
import { NivelConMarca } from './piezas';
import { NACE_DE, REGISTRO_POSTERIOR, mesTexto, naceDeTexto } from './textos';
import type { NaceDeView, RegistroPosteriorView } from './tipos';

/**
 * Diseño 2027, release 4: two lines of a promesa (PRD 8.5; R4-DECISIONS doubt 12). «Registro posterior: [level]
 * ([month and year])», drawn beside the promised level with the level's mark, only when the view carries it (legado
 * readers); and «Nace de la promesa …», an aside card like «En apoyo de», only when the earlier promesa is readable.
 */

export function RegistroPosterior({ registro }: { registro: RegistroPosteriorView | null | undefined }) {
  if (!registro || !isLevel(registro.nivel)) return null;
  const mes = mesTexto(registro.registered_month);
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700" data-testid="registro-posterior">
      <span>{`${REGISTRO_POSTERIOR}:`}</span>
      <NivelConMarca nivel={registro.nivel} />
      {mes ? <span>{`(${mes})`}</span> : null}
    </p>
  );
}

export function NaceDe({ naceDe }: { naceDe: NaceDeView | null | undefined }) {
  if (!naceDe || typeof naceDe.promesa_id !== 'string' || typeof naceDe.practica_name !== 'string') return null;
  const info = promesaStateInfo(naceDe.state);
  return (
    <Card data-testid="promesa-nace-de">
      <CardHeader>
        <CardTitle as="h2">{NACE_DE.titulo}</CardTitle>
      </CardHeader>
      <CardBody className="space-y-2">
        <p className="break-words text-sm text-gray-700">{naceDeTexto(naceDe.practica_name)}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {info ? <Badge tone={info.tone}>{info.text}</Badge> : <span />}
          <Link
            href={promesaPageHref(naceDe.promesa_id)}
            className="text-sm underline underline-offset-2"
            aria-label={`${NACE_DE.ver}: ${naceDe.practica_name}`}
          >
            {NACE_DE.ver}
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
