import React, { useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle } from '../../../ui/kit';
import { hitoStateInfo } from '../../../../lib/diseno/shared';
import { DeclararHitoDialogo, DevolverHitoDialogo, SatisfaccionHitoDialogo } from './DialogosHito';
import { EnlacesLista } from './Enlaces';
import { T, diaTexto, hitoLinea, hitoNumero, hitosCuenta, momentoCorto, ofreceHito } from './textos';
import type {
  DeclararHitoDatos,
  DevolverHitoDatos,
  SatisfaccionHitoDatos,
  SeguimientoHito,
  SeguimientoOferta,
  SeguimientoRespuesta,
} from './tipos';

/**
 * Diseño 2027, release 4: the list of hitos of a promesa with each one's state (PRD 8.3; pictures 06 and 08b). Each
 * hito: its number, name, state in words (never by colour alone), months, what happened to it (declared, closed,
 * returned), the declaration with its links and the people named, the contraparte's reconocimiento or the comment it
 * was returned with. Then the standing last row «Declaración de cumplimiento, material de legado y evaluación
 * cualitativa» at the promesa's date.
 *
 * The buttons are EXACTLY the view's `puede` entries that name the hito (`declarar_hito`, `hito_satisfaccion`,
 * `hito_devolver`); each opens its pop-up. None is the yellow button: the page holds the one yellow button. A
 * reader with nothing offered sees the list only.
 */

export interface HitosListaProps {
  hitos: SeguimientoHito[];
  /** The promesa's date («YYYY-MM-DD»), for the closing row. */
  fecha: string | null;
  /** The view's `puede`. */
  puede: SeguimientoOferta[];
  realizadorName: string | null;
  contraparteName: string | null;
  /** True when the reader is the contraparte (the reconocimiento reads «Tu reconocimiento»). */
  soyContraparte?: boolean;
  onDeclarar: (datos: DeclararHitoDatos) => SeguimientoRespuesta;
  onSatisfaccion: (datos: SatisfaccionHitoDatos) => SeguimientoRespuesta;
  onDevolver: (datos: DevolverHitoDatos) => SeguimientoRespuesta;
  /**
   * The sentence an open pop-up shows when the view no longer offers its act for its hito (or no longer has the
   * hito): the pop-up stays with what was typed and its send button is disabled. Default: disabled, no sentence.
   */
  textoNoDisponible?: string;
}

/** An open pop-up keeps ITS hito (by key, with the hito as it was when opened), never the one now at that place. */
type Abierto = { kind: 'declarar' | 'satisfaccion' | 'devolver'; hito: SeguimientoHito; numero: number } | null;

const ACTO: Readonly<Record<NonNullable<Abierto>['kind'], string>> = {
  declarar: 'declarar_hito',
  satisfaccion: 'hito_satisfaccion',
  devolver: 'hito_devolver',
};

function Numero({ hito, n }: { hito: SeguimientoHito; n: number }) {
  const cls =
    hito.state === 'cerrado'
      ? 'border-brand_primary bg-brand_primary text-white'
      : hito.state === 'cumplimiento_declarado'
        ? 'border-brand_accent bg-brand_accent_light text-gray-900'
        : hito.state === 'devuelto'
          ? 'border-dashed border-gray-900 bg-white text-gray-900'
          : 'border-gray-300 bg-white text-gray-700';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 text-sm font-semibold ${cls}`}
    >
      {n}
    </span>
  );
}

function Cita({ titulo, children, testId }: { titulo: string; children: React.ReactNode; testId: string }) {
  return (
    <div className="space-y-2 rounded-lg border-l-4 border-gray-900 bg-gray-50 px-4 py-3" data-testid={testId}>
      <p className="text-sm text-gray-600">{titulo}</p>
      {children}
    </div>
  );
}

export default function HitosLista({
  hitos,
  fecha,
  puede,
  realizadorName,
  contraparteName,
  soyContraparte = false,
  onDeclarar,
  onSatisfaccion,
  onDevolver,
  textoNoDisponible = '',
}: HitosListaProps) {
  const [abierto, setAbierto] = useState<Abierto>(null);
  const esperan = hitos.filter((h) => ofreceHito(puede, 'hito_satisfaccion', h.hito_key)).length;
  const indice = abierto ? hitos.findIndex((h) => h.hito_key === abierto.hito.hito_key) : -1;
  const actual = abierto ? (indice >= 0 ? hitos[indice] : abierto.hito) : null;
  const numero = abierto ? (indice >= 0 ? indice + 1 : abierto.numero) : 0;
  const noDisponible = abierto && (indice < 0 || !ofreceHito(puede, ACTO[abierto.kind], abierto.hito.hito_key)) ? textoNoDisponible : null;
  const cierre = diaTexto(fecha);

  return (
    <Card data-testid="seguimiento-hitos">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2">{T.hitos}</CardTitle>
        {hitos.length > 0 ? (
          <span className="text-sm text-gray-600" data-testid="seguimiento-hitos-cuenta">
            {hitosCuenta(hitos, esperan)}
          </span>
        ) : null}
      </CardHeader>
      <CardBody>
        {hitos.length === 0 ? <p className="text-sm text-gray-600">{T.sinHitos}</p> : null}
        <ol className="divide-y divide-gray-200">
          {hitos.map((hito, i) => {
            const info = hitoStateInfo(hito.state);
            const declarar = ofreceHito(puede, 'declarar_hito', hito.hito_key);
            const satisfaccion = ofreceHito(puede, 'hito_satisfaccion', hito.hito_key);
            const devolver = ofreceHito(puede, 'hito_devolver', hito.hito_key);
            const linea = hitoLinea(hito, realizadorName);
            const nombre = hito.nombre ?? T.sinNombre;
            const declarado = hito.state !== 'pendiente' && (hito.declared_note || (hito.declared_links?.length ?? 0) > 0);
            return (
              <li
                key={hito.hito_id}
                className={`flex gap-3 py-4 ${satisfaccion ? 'rounded-lg border-l-4 border-brand_accent bg-brand_accent_light/40 px-3' : ''}`}
                data-testid="seguimiento-hito"
                data-state={hito.state}
              >
                <Numero hito={hito} n={i + 1} />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words font-semibold text-gray-900">
                      <span className="sr-only">{`${hitoNumero(i + 1)}: `}</span>
                      {nombre}
                    </h3>
                    {info ? (
                      <Badge tone={info.tone} data-testid="seguimiento-hito-estado">
                        {info.text}
                      </Badge>
                    ) : null}
                  </div>
                  {linea ? (
                    <p className="text-sm text-gray-600" data-testid="seguimiento-hito-linea">
                      {linea}
                    </p>
                  ) : null}
                  {hito.state === 'pendiente' && hito.evidencia ? (
                    <p className="break-words text-sm text-gray-700">{`${T.loMostraran} ${hito.evidencia}`}</p>
                  ) : null}
                  {hito.state === 'cerrado' ? (
                    <>
                      <EnlacesLista links={hito.declared_links} testId="seguimiento-hito-enlaces" />
                      {hito.people_named ? (
                        <p className="break-words text-sm text-gray-700">
                          {`${T.personasPosible} `}
                          <strong>{hito.people_named}</strong>
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {declarado && hito.state !== 'cerrado' ? (
                    <Cita
                      titulo={[realizadorName, T.declaracion, momentoCorto(hito.declared_at)].filter(Boolean).join(' · ')}
                      testId="seguimiento-hito-declaracion"
                    >
                      {hito.declared_note ? (
                        <p className="whitespace-pre-line break-words text-sm text-gray-900">{hito.declared_note}</p>
                      ) : null}
                      <EnlacesLista links={hito.declared_links} testId="seguimiento-hito-enlaces" />
                      {hito.people_named ? (
                        <p className="break-words text-sm text-gray-700">
                          {`${T.personasPosible} `}
                          <strong>{hito.people_named}</strong>
                        </p>
                      ) : null}
                    </Cita>
                  ) : null}
                  {hito.state === 'cerrado' && hito.reconocimiento ? (
                    <Cita
                      titulo={[
                        soyContraparte ? `Tu ${T.reconocimiento.toLowerCase()}` : contraparteName ? `${contraparteName} · ${T.reconocimiento}` : T.reconocimiento,
                        momentoCorto(hito.closed_at),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      testId="seguimiento-hito-reconocimiento"
                    >
                      <p className="whitespace-pre-line break-words text-sm text-gray-900">{`«${hito.reconocimiento}»`}</p>
                    </Cita>
                  ) : null}
                  {hito.state === 'devuelto' && hito.returned_comment ? (
                    <Cita
                      titulo={[contraparteName, T.comentarioDevuelto].filter(Boolean).join(' · ')}
                      testId="seguimiento-hito-devuelto"
                    >
                      <p className="whitespace-pre-line break-words text-sm text-gray-900">{hito.returned_comment}</p>
                    </Cita>
                  ) : null}
                  {declarar || satisfaccion || devolver ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {declarar ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setAbierto({ kind: 'declarar', hito, numero: i + 1 })}
                          aria-label={`${T.declararHito} ${i + 1}`}
                          data-testid="seguimiento-hito-declarar"
                        >
                          {T.declararHitoBoton}
                        </Button>
                      ) : null}
                      {satisfaccion ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setAbierto({ kind: 'satisfaccion', hito, numero: i + 1 })}
                          aria-label={`${T.satisfaccion}: ${hitoNumero(i + 1)}`}
                          data-testid="seguimiento-hito-satisfaccion"
                        >
                          {T.satisfaccion}
                        </Button>
                      ) : null}
                      {devolver ? (
                        <Button
                          variant="quiet"
                          size="sm"
                          onClick={() => setAbierto({ kind: 'devolver', hito, numero: i + 1 })}
                          aria-label={`${T.devolver}: ${hitoNumero(i + 1)}`}
                          data-testid="seguimiento-hito-devolver"
                        >
                          {T.devolver}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
          <li className="flex gap-3 py-4" data-testid="seguimiento-hito-cierre">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 border-dashed border-gray-300 text-sm text-gray-600"
            >
              ⚑
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="break-words font-semibold text-gray-900">{T.cierreNombre}</h3>
              <p className="text-sm text-gray-600">{cierre ? `${cierre} · ${T.cierreLinea}` : T.cierreLinea}</p>
            </div>
          </li>
        </ol>
      </CardBody>

      <DeclararHitoDialogo
        open={abierto?.kind === 'declarar'}
        hito={abierto?.kind === 'declarar' ? actual : null}
        numero={numero}
        noDisponible={abierto?.kind === 'declarar' ? noDisponible : null}
        contraparteName={contraparteName}
        onClose={() => setAbierto(null)}
        onConfirm={onDeclarar}
      />
      <SatisfaccionHitoDialogo
        open={abierto?.kind === 'satisfaccion'}
        hito={abierto?.kind === 'satisfaccion' ? actual : null}
        numero={numero}
        noDisponible={abierto?.kind === 'satisfaccion' ? noDisponible : null}
        realizadorName={realizadorName}
        onClose={() => setAbierto(null)}
        onConfirm={onSatisfaccion}
      />
      <DevolverHitoDialogo
        open={abierto?.kind === 'devolver'}
        hito={abierto?.kind === 'devolver' ? actual : null}
        numero={numero}
        noDisponible={abierto?.kind === 'devolver' ? noDisponible : null}
        realizadorName={realizadorName}
        onClose={() => setAbierto(null)}
        onConfirm={onDevolver}
      />
    </Card>
  );
}
