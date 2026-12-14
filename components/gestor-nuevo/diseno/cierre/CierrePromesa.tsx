import React from 'react';
import { Badge, Card, CardBody, CardHeader, CardTitle } from '../../../ui/kit';
import { EnlacesLista, Iniciales, NivelConMarca } from './piezas';
import {
  CIERRE,
  REPARACION,
  decisionTexto,
  desdeTexto,
  fechaTexto,
  porYFecha,
  reclamoTitulo,
  reparacionTitulo,
  satisfaccionTitulo,
} from './textos';
import type { CierreView, ReclamoView, ReparacionView } from './tipos';

/**
 * Diseño 2027, release 4: «El cierre de esta promesa» (picture 10), a numbered line of steps: the declared
 * cumplimiento (level reached with its mark, evidence, material de legado, the three texts), then the contraparte's
 * satisfacción with its reconocimiento (like the hito's in 08b), or the reclamo and each reparación with its answer.
 * A revoked promesa shows its reason. The page may add a last step (a form) as `children`.
 *
 * R4-DECISIONS (f): the words of a reclamo and a reparación are drawn only when the view carries them. A promesa
 * «En reclamo» whose view carries no `reclamo` shows the state «En reclamo» and nothing else of it.
 */

export interface CierrePromesaProps {
  /** The view's `state`. */
  state: string;
  cierre: CierreView | null;
  reclamo: ReclamoView | null;
  realizadorName: string | null;
  contraparteName: string | null;
  /** A last step drawn after the others (the reparación form, the answer to it, the new promesa box). */
  children?: React.ReactNode;
}

function Paso({ n, last, children, testId }: { n: number; last?: boolean; children: React.ReactNode; testId: string }) {
  return (
    <li className="relative flex gap-3 sm:gap-4" data-testid={testId}>
      <span className="flex flex-none flex-col items-center">
        <span
          aria-hidden="true"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-gray-900 text-sm font-semibold text-gray-900"
        >
          {n}
        </span>
        {last ? null : <span aria-hidden="true" className="mt-1 w-px flex-1 bg-gray-300" />}
      </span>
      <div className="min-w-0 flex-1 pb-4">{children}</div>
    </li>
  );
}

function Recuadro({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={`space-y-3 rounded-md border border-gray-200 p-3 sm:p-4 ${className ?? ''}`}>{children}</div>;
}

function Encabezado({ titulo, sub, badge, nombre }: { titulo: string; sub?: string | null; badge?: React.ReactNode; nombre?: string | null }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-start gap-2">
        {nombre ? <Iniciales name={nombre} /> : null}
        <div className="min-w-0">
          <h3 className="break-words font-semibold text-gray-900">{titulo}</h3>
          {sub ? <p className="text-sm text-gray-600">{sub}</p> : null}
        </div>
      </div>
      {badge}
    </div>
  );
}

function Texto({ label, value, testId }: { label: string; value: string | null; testId: string }) {
  if (!value) return null;
  return (
    <div className="min-w-0" data-testid={testId}>
      <dt className="text-sm font-semibold text-gray-900">{label}</dt>
      <dd className="whitespace-pre-line break-words text-sm text-gray-700">{value}</dd>
    </div>
  );
}

export function CumplimientoDeclaradoVista({ cierre, realizadorName }: { cierre: CierreView; realizadorName: string | null }) {
  return (
    <Recuadro>
      <Encabezado
        titulo={CIERRE.cumplimientoDeclarado}
        sub={porYFecha(realizadorName, cierre.declared_at)}
        badge={<Badge tone="warning">{CIERRE.cumplimientoDeclarado}</Badge>}
      />
      <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700" data-testid="cierre-nivel-alcanzado">
        <span>{CIERRE.nivelAlcanzado}</span>
        <NivelConMarca nivel={cierre.nivel_alcanzado} />
      </p>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{CIERRE.evidencia}</p>
        <EnlacesLista links={cierre.evidence_links} label={CIERRE.evidencia} testId="cierre-evidencia" />
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{CIERRE.legado}</p>
        <EnlacesLista links={cierre.material_legado} label={CIERRE.legado} testId="cierre-legado" />
      </div>
      <dl className="grid gap-3 border-t border-gray-200 pt-3 md:grid-cols-3">
        <Texto label="Qué funcionó" value={cierre.que_funciono} testId="cierre-que-funciono" />
        <Texto label="Qué no funcionó" value={cierre.que_no_funciono} testId="cierre-que-no-funciono" />
        <Texto label="Qué recomiendo a quien continúe" value={cierre.que_recomiendo} testId="cierre-que-recomiendo" />
      </dl>
    </Recuadro>
  );
}

export function SatisfaccionVista({ cierre, contraparteName }: { cierre: CierreView; contraparteName: string | null }) {
  return (
    <Recuadro>
      <Encabezado
        titulo={satisfaccionTitulo(contraparteName)}
        sub={fechaTexto(cierre.satisfaccion_at)}
        nombre={contraparteName}
        badge={<Badge tone="success">Cumplida</Badge>}
      />
      {cierre.reconocimiento ? (
        <blockquote className="whitespace-pre-line break-words border-l-4 border-gray-900 bg-gray-50 p-3 text-sm text-gray-800" data-testid="cierre-reconocimiento">
          <span className="sr-only">{`${CIERRE.reconocimientoDe}: `}</span>
          {`«${cierre.reconocimiento}»`}
        </blockquote>
      ) : null}
    </Recuadro>
  );
}

export function ReclamoVista({ reclamo }: { reclamo: ReclamoView }) {
  return (
    <Recuadro>
      <Encabezado
        titulo={reclamoTitulo(reclamo.opened_by_name)}
        sub={fechaTexto(reclamo.opened_at)}
        nombre={reclamo.opened_by_name}
        badge={<Badge tone="error">{CIERRE.enReclamo}</Badge>}
      />
      <p className="whitespace-pre-line break-words text-gray-800" data-testid="reclamo-texto">{`«${reclamo.texto}»`}</p>
    </Recuadro>
  );
}

export function ReparacionVista({ reparacion, total, realizadorName }: { reparacion: ReparacionView; total: number; realizadorName: string | null }) {
  const decision = decisionTexto(reparacion.decision);
  const tone = reparacion.decision === 'accepted' ? 'success' : reparacion.decision === 'returned' ? 'warning' : 'info';
  return (
    <Recuadro>
      <Encabezado
        titulo={reparacionTitulo(reparacion.round_no, total)}
        sub={porYFecha(realizadorName, reparacion.proposed_at)}
        nombre={realizadorName}
        badge={decision ? <Badge tone={tone} data-testid="reparacion-decision">{decision}</Badge> : null}
      />
      <p className="whitespace-pre-line break-words text-gray-800" data-testid="reparacion-texto">{`«${reparacion.texto}»`}</p>
      <p className="text-sm text-gray-700">{reparacion.nueva_promesa_follows ? REPARACION.conNueva : REPARACION.sinNueva}</p>
      {reparacion.decision_comment ? (
        <p className="whitespace-pre-line break-words border-t border-gray-200 pt-2 text-sm text-gray-700" data-testid="reparacion-comentario">
          {`${decision ?? ''}${reparacion.decided_at ? ` el ${fechaTexto(reparacion.decided_at)}` : ''}: «${reparacion.decision_comment}»`}
        </p>
      ) : null}
    </Recuadro>
  );
}

/** Only the state, for a caller whose view carries no words of the reclamo (R4-DECISIONS (f)). */
export function SoloEnReclamo() {
  return (
    <p data-testid="cierre-solo-en-reclamo">
      <Badge tone="error">{CIERRE.enReclamo}</Badge>
    </p>
  );
}

export function CierrePromesa({ state, cierre, reclamo, realizadorName, contraparteName, children }: CierrePromesaProps) {
  const pasos: { key: string; node: React.ReactNode }[] = [];

  if (cierre?.revoke_reason) {
    pasos.push({
      key: 'revocada',
      node: (
        <Recuadro>
          <Encabezado titulo={CIERRE.revocada} badge={<Badge tone="neutral">Revocada</Badge>} />
          <p className="whitespace-pre-line break-words text-sm text-gray-700" data-testid="cierre-motivo">
            {`${CIERRE.motivo}: «${cierre.revoke_reason}»`}
          </p>
        </Recuadro>
      ),
    });
  }
  if (cierre?.declared_at) {
    pasos.push({ key: 'cumplimiento', node: <CumplimientoDeclaradoVista cierre={cierre} realizadorName={realizadorName} /> });
  }
  if (cierre?.satisfaccion_at) {
    pasos.push({ key: 'satisfaccion', node: <SatisfaccionVista cierre={cierre} contraparteName={contraparteName} /> });
  }
  if (reclamo) {
    pasos.push({ key: 'reclamo', node: <ReclamoVista reclamo={reclamo} /> });
    const reps = Array.isArray(reclamo.reparaciones) ? [...reclamo.reparaciones].sort((a, b) => a.round_no - b.round_no) : [];
    for (const r of reps) {
      pasos.push({
        key: `rep-${r.reparacion_id}`,
        node: <ReparacionVista reparacion={r} total={reps.length} realizadorName={realizadorName} />,
      });
    }
  }
  // Each conditional child may be null: the last step is added only when one of them has content.
  const accion = React.Children.toArray(children);
  if (accion.length > 0) pasos.push({ key: 'accion', node: accion });

  const soloEstado = !reclamo && state === 'en_reclamo';
  if (pasos.length === 0 && !soloEstado) return null;

  return (
    <Card data-testid="cierre-promesa">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2">{CIERRE.titulo}</CardTitle>
        {cierre?.declared_at ? <span className="text-sm text-gray-600">{desdeTexto(cierre.declared_at)}</span> : null}
      </CardHeader>
      <CardBody className="space-y-3">
        {soloEstado ? <SoloEnReclamo /> : null}
        {pasos.length > 0 ? (
          <ol className="space-y-0">
            {pasos.map((p, i) => (
              <Paso key={p.key} n={i + 1} last={i === pasos.length - 1} testId={`cierre-paso-${p.key.startsWith('rep-') ? 'reparacion' : p.key}`}>
                {p.node}
              </Paso>
            ))}
          </ol>
        ) : null}
      </CardBody>
    </Card>
  );
}

export default CierrePromesa;
