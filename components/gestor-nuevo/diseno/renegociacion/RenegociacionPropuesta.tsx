import Guia from '../guias/Guia';
import React, { useId, useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Field, Notice, Textarea } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { condicionAnswerInfo, levelMark } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import { cambioPropuesto, ofrece, COMENTARIO_MAX, type CondicionVigente, type HitoVigente, type Oferta, type RenegociacionVista } from './forma';
import * as T from './textos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the terms a renegotiation proposes, beside the agreed ones (PRD 8.4, A7a; R4 contract rows
 * 13-17 and the view's `renegociacion`). Everyone who reads the promesa sees what changed and why, and that the agreed
 * terms stand meanwhile. The contraparte accepts or keeps the agreed terms (a comment is needed then); a provider of a
 * new or changed condición answers «Cuenta conmigo» or «No puedo»; the realizador may withdraw. What is offered comes
 * from the view's `puede` only; the page sends each act. Changes are said in words and with a mark, never by colour.
 */

export interface RenegociacionPropuestaProps {
  renegociacion: RenegociacionVista;
  /** The agreed terms, to show what changed (the person of a condición is compared by name). */
  vigentes: {
    nivel_prometido: Level | null;
    fecha: string | null;
    evidencia: string | null;
    condiciones: Array<Pick<CondicionVigente, 'condicion_key' | 'texto' | 'provider_name'>>;
    hitos: Array<Pick<HitoVigente, 'hito_key' | 'nombre' | 'mes_inicio' | 'fecha_fin' | 'evidencia'>>;
  };
  realizadorName: string | null;
  contraparteName: string | null;
  /** The view's `puede`. */
  puede: Oferta[];
  /**
   * The act now running: 'aceptar_renegociacion', 'rechazar_renegociacion', 'retirar_renegociacion',
   * 'cuenta_conmigo:<condicion_id>' or 'no_puedo:<condicion_id>'; null when none.
   */
  busy: string | null;
  /** The route's refusal, shown under the answers. */
  error: string | null;
  onAceptar: (comment?: string) => void;
  onRechazar: (comment: string) => void;
  onCuentaConmigo: (condicionId: string, comment?: string) => void;
  onNoPuedo: (condicionId: string, comment: string) => void;
  onRetirar: () => void;
}

function Nivel({ level }: { level: Level | null }) {
  const mark = levelMark(level);
  if (!mark) return <span className="text-sm text-gray-600">{T.nivelTexto(level)}</span>;
  return <NivelMarca nivel={mark.level} nombre={mark.name} />;
}

function Fila({ label, ahora, propuesta, changed, testId }: { label: string; ahora: React.ReactNode; propuesta: React.ReactNode; changed: boolean; testId: string }) {
  return (
    <div className="grid gap-1 border-t border-gray-200 py-3 sm:grid-cols-[10rem_1fr_1fr] sm:gap-3" data-testid={testId} data-cambio={changed ? 'si' : 'no'}>
      <dt className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
        {label}
        {changed ? <Badge tone="info">{T.CAMBIO}</Badge> : null}
      </dt>
      <dd className="min-w-0 break-words text-sm text-gray-700">
        <span className="text-xs text-gray-600 sm:sr-only">{`${T.COLUMNA_AHORA}: `}</span>
        {changed ? <s>{ahora}</s> : ahora}
      </dd>
      <dd className="min-w-0 break-words text-sm text-gray-900">
        <span className="text-xs text-gray-600 sm:sr-only">{`${T.COLUMNA_PROPUESTA}: `}</span>
        {changed ? propuesta : <span className="text-gray-600">{T.SIN_CAMBIOS}</span>}
      </dd>
    </div>
  );
}

export default function RenegociacionPropuesta(props: RenegociacionPropuestaProps) {
  const { renegociacion: r, vigentes: v, puede, busy } = props;
  const titleId = useId();
  const [respuesta, setRespuesta] = useState('');
  const [respuestaError, setRespuestaError] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [comentarioError, setComentarioError] = useState<Record<string, string>>({});
  const rechazo = useRechazoEnVista<HTMLElement>(props.error);

  const puedeAceptar = ofrece(puede, 'aceptar_renegociacion');
  const puedeRechazar = ofrece(puede, 'rechazar_renegociacion');
  const puedeRetirar = ofrece(puede, 'retirar_renegociacion');
  const ocupado = busy !== null;

  const fechaCambia = (r.fecha ?? '') !== (v.fecha ?? '');
  const nivelCambia = r.nivel_prometido !== v.nivel_prometido;
  const evidenciaCambia = (r.evidencia ?? '').trim() !== (v.evidencia ?? '').trim();
  const quitadas = v.condiciones.filter((c) => !r.condiciones.some((x) => x.condicion_key === c.condicion_key));
  const hitosQuitados = v.hitos.filter((h) => !r.hitos.some((x) => x.hito_key === h.hito_key));
  const pendientes = r.condiciones.filter((c) => c.answer === 'pending').length;
  // One yellow button: the contraparte's acceptance, else the first «Cuenta conmigo» offered.
  const primeraCuenta = puedeAceptar ? null : r.condiciones.find((c) => ofrece(puede, 'cuenta_conmigo', c.condicion_id))?.condicion_id ?? null;

  const hitoCambio = (h: RenegociacionVista['hitos'][number]): 'nuevo' | 'cambiado' | null => {
    const old = v.hitos.find((x) => x.hito_key === h.hito_key);
    if (!old) return 'nuevo';
    const same =
      (old.nombre ?? '') === (h.nombre ?? '') &&
      (old.mes_inicio ?? '').slice(0, 7) === (h.mes_inicio ?? '').slice(0, 7) &&
      (old.fecha_fin ?? '') === (h.fecha_fin ?? '') &&
      (old.evidencia ?? '') === (h.evidencia ?? '');
    return same ? null : 'cambiado';
  };

  const aceptar = () => {
    const text = respuesta.trim();
    props.onAceptar(text === '' ? undefined : text);
  };
  const rechazar = () => {
    const text = respuesta.trim();
    if (text === '') {
      setRespuestaError(T.RECHAZO_REQUIERE);
      rechazo.avisar();
      return;
    }
    props.onRechazar(text);
  };
  const responder = (condicionId: string, act: 'cuenta_conmigo' | 'no_puedo') => {
    const text = (comentarios[condicionId] ?? '').trim();
    if (act === 'no_puedo') {
      if (text === '') {
        setComentarioError((prev) => ({ ...prev, [condicionId]: T.NO_PUEDO_REQUIERE }));
        rechazo.avisar();
        return;
      }
      props.onNoPuedo(condicionId, text);
      return;
    }
    props.onCuentaConmigo(condicionId, text === '' ? undefined : text);
  };

  return (
    <Card ref={rechazo.ref} data-testid="renegociacion-propuesta">
      <section aria-labelledby={titleId}>
        <CardHeader>
          <CardTitle as="h2" id={titleId}>
            {T.PROPUESTA_TITULO}
          </CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="space-y-1">
            <p className="text-gray-900" data-testid="renegociacion-linea">
              {T.propuestaLinea(props.realizadorName, r.created_at)}
            </p>
            <p className="text-sm text-gray-700">{T.PROPUESTA_VIGENTE}</p>
          </div>

          {r.reason ? (
            <div className="rounded-md border border-gray-200 p-3" data-testid="renegociacion-motivo">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{T.MOTIVO_TITULO}</p>
              <p className="mt-1 whitespace-pre-line break-words text-gray-900">{r.reason}</p>
            </div>
          ) : null}

          <dl>
            <div className="hidden gap-3 pb-2 text-xs font-semibold uppercase tracking-wide text-gray-600 sm:grid sm:grid-cols-[10rem_1fr_1fr]" aria-hidden="true">
              <span />
              <span>{T.COLUMNA_AHORA}</span>
              <span>{T.COLUMNA_PROPUESTA}</span>
            </div>
            <Fila
              label={T.FILA_FECHA}
              changed={fechaCambia}
              ahora={T.diaTexto(v.fecha) ?? '—'}
              propuesta={T.diaTexto(r.fecha) ?? '—'}
              testId="renegociacion-fecha"
            />
            <Fila
              label={T.FILA_NIVEL}
              changed={nivelCambia}
              ahora={<Nivel level={v.nivel_prometido} />}
              propuesta={<Nivel level={r.nivel_prometido} />}
              testId="renegociacion-nivel"
            />
            <Fila
              label={T.FILA_EVIDENCIA}
              changed={evidenciaCambia}
              ahora={v.evidencia ?? '—'}
              propuesta={r.evidencia ?? '—'}
              testId="renegociacion-evidencia"
            />
          </dl>

          <div className="space-y-2" data-testid="renegociacion-condiciones">
            <h3 className="text-sm font-semibold text-gray-900">{T.LABEL_CONDICIONES}</h3>
            <ul className="divide-y divide-gray-200">
              {r.condiciones.map((c) => {
                const change = cambioPropuesto(c, v.condiciones);
                const old = v.condiciones.find((x) => x.condicion_key === c.condicion_key);
                const answer = condicionAnswerInfo(c.answer);
                const canCuenta = ofrece(puede, 'cuenta_conmigo', c.condicion_id);
                const canNoPuedo = ofrece(puede, 'no_puedo', c.condicion_id);
                const cuentaKey = `cuenta_conmigo:${c.condicion_id}`;
                const noPuedoKey = `no_puedo:${c.condicion_id}`;
                return (
                  <li key={c.condicion_id} className="space-y-2 py-3" data-testid="renegociacion-condicion" data-condicion-id={c.condicion_id}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold text-gray-900">{c.texto}</p>
                      <span className="flex flex-wrap gap-2">
                        {change ? (
                          <Badge tone="info" data-testid="renegociacion-condicion-cambio">
                            {change === 'nueva' ? T.NUEVA : T.CAMBIO}
                          </Badge>
                        ) : null}
                        {answer ? (
                          <Badge tone={answer.tone} data-testid="renegociacion-condicion-respuesta">
                            {answer.text}
                          </Badge>
                        ) : null}
                      </span>
                    </div>
                    <p className="text-sm text-gray-700">
                      {c.provider_name ?? T.SIN_PERSONA}
                      {c.mine ? T.TU : ''}
                    </p>
                    {old && change === 'cambiada' ? (
                      <p className="text-sm text-gray-600">
                        {`${T.AHORA} `}
                        <s>{`${old.texto} · ${old.provider_name ?? T.SIN_PERSONA}`}</s>
                      </p>
                    ) : null}
                    {c.answer_comment ? <p className="break-words text-sm text-gray-700">{`«${c.answer_comment}»`}</p> : null}
                    {canCuenta || canNoPuedo ? (
                      <div className="space-y-2 rounded-md border border-gray-200 p-3" data-testid="renegociacion-tu-condicion">
                        <p className="text-sm text-gray-700">{T.proveedorIntro(props.realizadorName)}</p>
                        <Field
                          label={T.comentarioPara(props.realizadorName)}
                          help={T.COMENTARIO_AYUDA_PROVEEDOR}
                          error={comentarioError[c.condicion_id]}
                        >
                          <Textarea
                            rows={2}
                            maxLength={COMENTARIO_MAX}
                            value={comentarios[c.condicion_id] ?? ''}
                            onChange={(e) => {
                              const value = e.target.value;
                              setComentarios((prev) => ({ ...prev, [c.condicion_id]: value }));
                              if (value.trim() !== '') {
                                setComentarioError((prev) => {
                                  const next = { ...prev };
                                  delete next[c.condicion_id];
                                  return next;
                                });
                              }
                            }}
                            data-testid="renegociacion-condicion-comentario"
                          />
                        </Field>
                        <div className="flex flex-wrap gap-2">
                          {canCuenta ? (
                            <Button
                              variant={primeraCuenta === c.condicion_id ? 'primary' : 'outline'}
                              loading={busy === cuentaKey}
                              disabled={ocupado && busy !== cuentaKey}
                              onClick={() => responder(c.condicion_id, 'cuenta_conmigo')}
                              data-testid="renegociacion-cuenta-conmigo"
                            >
                              {T.CUENTA_CONMIGO}
                            </Button>
                          ) : null}
                          {canNoPuedo ? (
                            <Button
                              variant="outline"
                              loading={busy === noPuedoKey}
                              disabled={ocupado && busy !== noPuedoKey}
                              onClick={() => responder(c.condicion_id, 'no_puedo')}
                              data-testid="renegociacion-no-puedo"
                            >
                              {T.NO_PUEDO}
                            </Button>
                          ) : null}
                        </div>
                        <p className="text-sm text-gray-600">{T.NO_PUEDO_NOTA}</p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {quitadas.map((c) => (
              <p key={c.condicion_key} className="text-sm text-gray-600" data-testid="renegociacion-condicion-quitada">
                {`${T.SE_QUITA}: `}
                <s>{c.texto}</s>
              </p>
            ))}
          </div>

          <div className="space-y-2" data-testid="renegociacion-hitos">
            <h3 className="text-sm font-semibold text-gray-900">{T.LABEL_HITOS}</h3>
            <ol className="divide-y divide-gray-200">
              {r.hitos.map((h, i) => {
                const change = hitoCambio(h);
                return (
                  <li key={h.hito_key} className="flex flex-wrap items-start justify-between gap-2 py-2" data-testid="renegociacion-hito">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-gray-900">{`${T.HITO_N(i + 1)} · ${h.nombre ?? ''}`}</p>
                      <p className="text-sm text-gray-700">{T.hitoTramo(h.mes_inicio, h.fecha_fin)}</p>
                      {h.evidencia ? <p className="break-words text-sm text-gray-600">{h.evidencia}</p> : null}
                    </div>
                    {change ? (
                      <Badge tone="info" data-testid="renegociacion-hito-cambio">
                        {change === 'nuevo' ? T.NUEVO : T.CAMBIO}
                      </Badge>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {hitosQuitados.map((h) => (
              <p key={h.hito_key} className="text-sm text-gray-600" data-testid="renegociacion-hito-quitado">
                {`${T.SE_QUITA}: `}
                <s>{h.nombre ?? ''}</s>
              </p>
            ))}
          </div>

          <div className="space-y-1 border-t border-gray-200 pt-3 text-sm text-gray-700" data-testid="renegociacion-estado" aria-live="polite">
            <p>{r.contraparte_accepted ? T.CONTRAPARTE_ACEPTO(props.contraparteName) : T.ESPERA_CONTRAPARTE(props.contraparteName)}</p>
            {pendientes > 0 ? <p>{T.ESPERAN_CONDICIONES(pendientes)}</p> : null}
          </div>

          {puedeAceptar || puedeRechazar ? (
            <div className="space-y-3 rounded-md border border-gray-200 p-3" data-testid="renegociacion-tu-respuesta">
              <Guia id="g13" />
              <h3 className="font-semibold text-gray-900">{T.TU_RESPUESTA}</h3>
              <p className="text-sm text-gray-700">
                {r.contraparte_accepted ? T.CONTRAPARTE_YA_ACEPTASTE : T.contraparteIntro(props.realizadorName)}
              </p>
              <Field label={T.comentarioPara(props.realizadorName)} help={T.COMENTARIO_AYUDA_CONTRAPARTE} error={respuestaError ?? undefined}>
                <Textarea
                  rows={3}
                  maxLength={COMENTARIO_MAX}
                  value={respuesta}
                  onChange={(e) => {
                    setRespuesta(e.target.value);
                    if (e.target.value.trim() !== '') setRespuestaError(null);
                  }}
                  data-testid="renegociacion-respuesta-comentario"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                {puedeAceptar ? (
                  <Button
                    variant="primary"
                    loading={busy === 'aceptar_renegociacion'}
                    disabled={ocupado && busy !== 'aceptar_renegociacion'}
                    onClick={aceptar}
                    data-testid="renegociacion-aceptar"
                  >
                    {T.ACEPTAR_RENEGOCIACION}
                  </Button>
                ) : null}
                {puedeRechazar ? (
                  <Button
                    variant="outline"
                    loading={busy === 'rechazar_renegociacion'}
                    disabled={ocupado && busy !== 'rechazar_renegociacion'}
                    onClick={rechazar}
                    data-testid="renegociacion-rechazar"
                  >
                    {T.RECHAZAR_RENEGOCIACION}
                  </Button>
                ) : null}
              </div>
              <p className="text-sm text-gray-600">{T.RECHAZO_NOTA}</p>
            </div>
          ) : null}

          {puedeRetirar ? (
            <div className="flex flex-wrap items-center gap-3" data-testid="renegociacion-retirar-bloque">
              <Button
                variant="outline"
                loading={busy === 'retirar_renegociacion'}
                disabled={ocupado && busy !== 'retirar_renegociacion'}
                onClick={props.onRetirar}
                data-testid="renegociacion-retirar"
              >
                {T.RETIRAR_RENEGOCIACION}
              </Button>
              <span className="text-sm text-gray-600">{T.RETIRAR_NOTA}</span>
            </div>
          ) : null}

          {props.error ? (
            <Notice tone="error" data-testid="renegociacion-error">
              {props.error}
            </Notice>
          ) : null}
        </CardBody>
      </section>
    </Card>
  );
}
