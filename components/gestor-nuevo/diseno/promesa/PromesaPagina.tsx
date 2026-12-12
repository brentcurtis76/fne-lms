import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Field,
  Notice,
  PageHeader,
  Textarea,
} from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import {
  PLAZO_VENCIDO,
  condicionAnswerInfo,
  levelMark,
  promesaStateInfo,
  subjectShortLabel,
} from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import {
  actOnPromesa,
  fetchPromesaView,
  promesaEditHref,
  promesaPageHref,
  type PromesaActName,
  type PromesaActRequest,
  type PromesaCondicionView,
  type PromesaOffer,
  type PromesaView,
} from '../../../../lib/diseno/promesas/client';
import { momentText } from '../archivo';
import Conversacion, { type ConversacionParte } from '../conversacion/Conversacion';
import RevocarPromesa from './RevocarPromesa';
import {
  ACT_DONE,
  ACT_FAILED,
  ACT_LABELS,
  COMMENT_REQUIRED,
  diaTexto,
  frase,
  hitoFechas,
  historiaLinea,
  historiaOrdenada,
  primerNombre,
  sujetoCorto,
} from './textos';

/**
 * Diseño 2027, release 3: the page of one promesa (PRD 9 screens 7, 8, 9 and the revoke half of 10; PRD 8.1, 8.2,
 * 8.4, 8.6, 3.3). The sentence, the state in words, the levels with their marks, the course, the person a cargo, the
 * contraparte, the condiciones with each answer in words, the hitos as a dated list, the promesas it supports or that
 * support it, the history and the comments: only what the view gives.
 *
 * The acts are EXACTLY those of the view's `puede`, each a button with the PRD's words; 'editar' is a quiet link to
 * the form, never a button. One yellow button at most. The page decides nobody's part: a collaborator, the audience
 * or a consultor get a view with nothing offered, so nothing is drawn. After an act the page reads the view again; a
 * refusal shows the route's sentence (a 409 also reads the view again). Nothing of release 4 is drawn.
 */

export interface PromesaPaginaProps {
  /** The view the server read for this person. */
  view: PromesaView;
}

type Aviso = { tone: 'success' | 'warning' | 'error'; text: string };

const LOAD_FAILED = 'No se pudo cargar la promesa. Inténtalo de nuevo.';

/** The act that gets the yellow button, if any (one per view). */
export function actoPrincipal(puede: PromesaOffer[]): string | null {
  if (puede.some((o) => o.act === 'proponer')) return 'proponer';
  if (puede.some((o) => o.act === 'aceptar')) return 'aceptar';
  const cuenta = puede.find((o) => o.act === 'cuenta_conmigo' && o.condicion_id);
  return cuenta ? `cuenta_conmigo:${cuenta.condicion_id}` : null;
}

/** The parts of the promesa a comment may point at (the select «Sobre» of the comments). */
export function partesDe(view: PromesaView): ConversacionParte[] {
  return [
    { part: 'niveles', partKey: null, label: 'Niveles' },
    { part: 'fecha_evidencia', partKey: null, label: 'Fecha y evidencia' },
    ...view.condiciones.map((c, i) => ({ part: 'condicion' as const, partKey: c.condicion_key, label: `Condición ${i + 1}` })),
    ...view.hitos.map((h, i) => ({ part: 'hito' as const, partKey: h.hito_key, label: `Hito ${i + 1}` })),
  ];
}

function Nivel({ level, testId }: { level: Level | null; testId: string }) {
  const mark = levelMark(level);
  if (!mark) {
    return (
      <span data-testid={testId} className="text-sm text-gray-600">
        Sin nivel aún
      </span>
    );
  }
  return (
    <span data-testid={testId} data-nivel={mark.level} title={mark.label}>
      <NivelMarca nivel={mark.level} nombre={mark.name} />
    </span>
  );
}

function Niveles({ partida, prometido, testId }: { partida: Level | null; prometido: Level | null; testId: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2" data-testid={testId}>
      <span className="sr-only">Nivel de partida: </span>
      <Nivel level={partida} testId={`${testId}-partida`} />
      <span aria-hidden="true" className="text-gray-600">
        →
      </span>
      <span className="sr-only">Nivel prometido: </span>
      <Nivel level={prometido} testId={`${testId}-prometido`} />
    </p>
  );
}

function Estado({ view }: { view: PromesaView }) {
  const info = promesaStateInfo(view.state);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge plain tone="neutral" data-testid="promesa-curso">{`${sujetoCorto(view)} · ${view.year}`}</Badge>
      {info ? (
        <Badge tone={info.tone} data-testid="promesa-estado">
          {info.text}
        </Badge>
      ) : null}
      {view.plazo_vencido ? (
        <Badge tone={PLAZO_VENCIDO.tone} data-testid="promesa-plazo-vencido">
          {PLAZO_VENCIDO.text}
        </Badge>
      ) : null}
    </span>
  );
}

function Dato({ label, value, testId }: { label: string; value: string | null; testId: string }) {
  if (!value) return null;
  return (
    <div data-testid={testId}>
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd className="font-semibold text-gray-900">{value}</dd>
    </div>
  );
}

function Frase({ view }: { view: PromesaView }) {
  return (
    <p className="text-lg leading-relaxed text-gray-900" data-testid="promesa-frase">
      {frase(view).map((trozo, i) => (trozo.fuerte ? <strong key={i}>{trozo.texto}</strong> : <React.Fragment key={i}>{trozo.texto}</React.Fragment>))}
    </p>
  );
}

function condicionBadge(view: PromesaView, condicion: PromesaCondicionView) {
  if (view.state === 'borrador' && condicion.answer === 'pending') return { text: 'Sin enviar', tone: 'neutral' as const };
  return condicionAnswerInfo(condicion.answer);
}

export default function PromesaPagina({ view: first }: PromesaPaginaProps) {
  const router = useRouter();
  const [view, setView] = useState<PromesaView>(first);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [revocarOpen, setRevocarOpen] = useState(false);
  const [revocarError, setRevocarError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<'eliminar' | 'retirar' | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [respuestaError, setRespuestaError] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [comentarioError, setComentarioError] = useState<Record<string, string>>({});

  const subject = sujetoCorto(view);
  const realizador = primerNombre(view.realizador_name);
  const offered = (act: PromesaActName) => view.puede.some((o) => o.act === act && !o.condicion_id);
  const providerOffers = (condicionId: string) =>
    view.puede.filter((o) => (o.act === 'cuenta_conmigo' || o.act === 'no_puedo') && o.condicion_id === condicionId);
  const principal = actoPrincipal(view.puede);
  const editar = view.puede.some((o) => o.act === 'editar');
  const respondeContraparte = offered('aceptar') || offered('devolver');
  /** She has accepted and only the return is still offered (the same signal as the «te propone» notice). */
  const yaAcepto = view.contraparte_accepted && !offered('aceptar');

  const reload = async (): Promise<void> => {
    const result = await fetchPromesaView(view.promesa_id);
    if (result.kind === 'ok') setView(result.data);
    else if (result.kind === 'not_found') setGone(true);
    else setAviso({ tone: 'error', text: result.kind === 'refused' ? result.message : result.message ?? LOAD_FAILED });
  };

  const run = async (request: PromesaActRequest, key: string) => {
    if (busy) return;
    setBusy(key);
    setAviso(null);
    setRevocarError(null);
    const result = await actOnPromesa(view, request);
    if (result.kind === 'ok') {
      if (result.data.deleted) {
        setBusy(null);
        void router.push(`/diseno/${encodeURIComponent(view.diseno_id)}`);
        return;
      }
      setRevocarOpen(false);
      setConfirmar(null);
      setRespuesta('');
      setComentarios({});
      setAviso({ tone: 'success', text: ACT_DONE[request.act] });
      await reload();
    } else if (result.kind === 'refused' && result.status === 409) {
      setRevocarOpen(false);
      setConfirmar(null);
      setAviso({ tone: 'warning', text: result.message });
      await reload();
    } else {
      const text = result.kind === 'refused' ? result.message : result.kind === 'failed' ? result.message ?? ACT_FAILED : ACT_FAILED;
      if (request.act === 'revocar') {
        setRevocarError(text);
      } else {
        setConfirmar(null);
        setAviso({ tone: 'error', text });
      }
      if (result.kind === 'not_found') await reload();
    }
    setBusy(null);
  };

  if (gone) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <Notice tone="neutral" title="Ya no puedes ver esta promesa." data-testid="promesa-no-disponible">
          <Link href="/diseno" className="underline underline-offset-2">
            Volver a Diseño {view.year}
          </Link>
        </Notice>
      </div>
    );
  }

  const devolver = () => {
    const text = respuesta.trim();
    if (text === '') {
      setRespuestaError(COMMENT_REQUIRED);
      return;
    }
    void run({ act: 'devolver', comment: text }, 'devolver');
  };

  const aceptar = () => {
    const text = respuesta.trim();
    void run(text ? { act: 'aceptar', comment: text } : { act: 'aceptar' }, 'aceptar');
  };

  const responder = (condicionId: string, act: 'cuenta_conmigo' | 'no_puedo') => {
    const text = (comentarios[condicionId] ?? '').trim();
    if (act === 'no_puedo') {
      if (text === '') {
        setComentarioError((prev) => ({ ...prev, [condicionId]: COMMENT_REQUIRED }));
        return;
      }
      void run({ act: 'no_puedo', condicionId, comment: text }, `no_puedo:${condicionId}`);
      return;
    }
    void run(text ? { act: 'cuenta_conmigo', condicionId, comment: text } : { act: 'cuenta_conmigo', condicionId }, `cuenta_conmigo:${condicionId}`);
  };

  const realizadorActs =
    offered('proponer') || editar || offered('retirar') || offered('revocar') || offered('eliminar');
  const historia = historiaOrdenada(view.historia);
  const apoyoInfo = view.en_apoyo_de ? promesaStateInfo(view.en_apoyo_de.state) : null;
  const descripcion = [view.via_name ? `Vía ${view.via_name}` : null, view.proceso_name, view.realizador_name ? `${subject}, a cargo de ${view.realizador_name}` : subject]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-6" data-testid="promesa">
      <PageHeader eyebrow={`Diseño ${view.year} · ${subject}`} title={view.practica_name} description={descripcion} />

      {aviso ? (
        <Notice tone={aviso.tone} data-testid="promesa-aviso">
          {aviso.text}
        </Notice>
      ) : null}
      {view.espera_realizador ? (
        <Notice tone="warning" data-testid="promesa-en-espera">
          Esta promesa está en espera: la persona a cargo no tiene hoy un rol activo en el colegio. Por ahora no se puede
          responder.
        </Notice>
      ) : null}
      {respondeContraparte && !view.contraparte_accepted ? (
        <Notice tone="warning" data-testid="promesa-te-propone">
          {`${realizador ?? 'La persona a cargo'} te propone esta promesa. Queda hecha cuando tú la aceptes y cada condición tenga un «Cuenta conmigo».`}
        </Notice>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Card leading data-testid="promesa-tarjeta">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wide text-gray-600">
                {[view.via_name ? `Vía ${view.via_name}` : null, view.proceso_name].filter(Boolean).join(' · ') || subject}
              </span>
              <Estado view={view} />
            </CardHeader>
            <CardBody className="space-y-4">
              <Frase view={view} />
              <Niveles partida={view.nivel_partida} prometido={view.nivel_prometido} testId="promesa-niveles" />
              <dl className="grid grid-cols-2 gap-3 border-t border-gray-200 pt-3 sm:grid-cols-4">
                <Dato label="Hecha" value={momentText(view.made_at)} testId="dato-hecha" />
                <Dato label="Propuesta" value={view.made_at ? null : momentText(view.proposed_at)} testId="dato-propuesta" />
                <Dato label="Dicha ante el claustro" value={diaTexto(view.dicha_ante_claustro)} testId="dato-claustro" />
                <Dato label="Para cuándo" value={diaTexto(view.fecha)} testId="dato-fecha" />
                <Dato label="Revocada" value={view.state === 'revocada' ? momentText(view.closed_at) : null} testId="dato-revocada" />
                <Dato label="Hitos" value={view.hitos.length > 0 ? String(view.hitos.length) : null} testId="dato-hitos" />
              </dl>
              {view.proponer_bloqueado === 'no_contraparte' ? (
                <Notice tone="neutral" data-testid="promesa-sin-contraparte">
                  Tu colegio aún no te ha asignado una contraparte. Tu borrador queda guardado; podrás proponer la promesa
                  cuando tengas contraparte.
                </Notice>
              ) : null}
              {view.proponer_bloqueado === 'choice_pending' ? (
                <Notice tone="neutral" data-testid="promesa-elige-contraparte">
                  {'Antes de proponer, elige a tu contraparte en la '}
                  <Link href={`/diseno/${encodeURIComponent(view.diseno_id)}`} className="underline underline-offset-2">
                    {view.subject_kind === 'via' ? 'página de la vía' : `página del ${subject}`}
                  </Link>
                  .
                </Notice>
              ) : null}
              {view.caller.is_realizador && view.state === 'devuelta' ? (
                <Notice tone="neutral" data-testid="promesa-devuelta">
                  Tu promesa volvió para ajustarla. Lee el comentario en la historia, edítala y vuelve a proponerla.
                </Notice>
              ) : null}
              {realizadorActs ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3" data-testid="promesa-actos">
                  {offered('proponer') ? (
                    <Button
                      variant={principal === 'proponer' ? 'primary' : 'outline'}
                      loading={busy === 'proponer'}
                      disabled={busy !== null && busy !== 'proponer'}
                      onClick={() => void run({ act: 'proponer' }, 'proponer')}
                      data-testid="acto-proponer"
                    >
                      {ACT_LABELS.proponer}
                    </Button>
                  ) : null}
                  {editar ? (
                    <Button variant="quiet" href={promesaEditHref(view.diseno_id, view.promesa_id)} data-testid="acto-editar">
                      Editar
                    </Button>
                  ) : null}
                  {offered('retirar') ? (
                    <Button variant="outline" disabled={busy !== null} onClick={() => setConfirmar('retirar')} data-testid="acto-retirar">
                      {ACT_LABELS.retirar}
                    </Button>
                  ) : null}
                  {offered('revocar') ? (
                    <Button
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => {
                        setRevocarError(null);
                        setRevocarOpen(true);
                      }}
                      data-testid="acto-revocar"
                    >
                      {ACT_LABELS.revocar}
                    </Button>
                  ) : null}
                  {offered('eliminar') ? (
                    <Button variant="quiet" disabled={busy !== null} onClick={() => setConfirmar('eliminar')} data-testid="acto-eliminar">
                      {ACT_LABELS.eliminar}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardBody>
          </Card>

          {respondeContraparte ? (
            <Card data-testid="promesa-tu-respuesta">
              <CardHeader>
                <CardTitle as="h2">Tu respuesta</CardTitle>
              </CardHeader>
              <CardBody className="space-y-3">
                <p className="text-sm text-gray-700">
                  {yaAcepto
                    ? `Eres la contraparte de ${realizador ?? 'esta promesa'}. Ya aceptaste su promesa: quedará «Prometida» cuando cada condición tenga un «Cuenta conmigo». Todavía puedes devolvérsela para conversarla.`
                    : `Eres la contraparte de ${realizador ?? 'esta promesa'}. Puedes aceptar su promesa tal como está o devolvérsela para conversarla.`}
                </p>
                <Field
                  label={realizador ? `Comentario para ${realizador}` : 'Comentario'}
                  help={yaAcepto ? 'Necesario para devolver.' : 'Opcional para aceptar; necesario para devolver.'}
                  error={respuestaError ?? undefined}
                >
                  <Textarea
                    rows={3}
                    value={respuesta}
                    maxLength={2000}
                    placeholder="Escribe aquí lo que quieras decirle. Si la devuelves, cuéntale qué ajustarías."
                    onChange={(event) => {
                      setRespuesta(event.target.value);
                      if (event.target.value.trim() !== '') setRespuestaError(null);
                    }}
                    data-testid="respuesta-comentario"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {offered('aceptar') ? (
                    <Button
                      variant={principal === 'aceptar' ? 'primary' : 'outline'}
                      loading={busy === 'aceptar'}
                      disabled={busy !== null && busy !== 'aceptar'}
                      onClick={aceptar}
                      data-testid="acto-aceptar"
                    >
                      {ACT_LABELS.aceptar}
                    </Button>
                  ) : null}
                  {offered('devolver') ? (
                    <Button
                      variant="outline"
                      loading={busy === 'devolver'}
                      disabled={busy !== null && busy !== 'devolver'}
                      onClick={devolver}
                      data-testid="acto-devolver"
                    >
                      {ACT_LABELS.devolver}
                    </Button>
                  ) : null}
                </div>
                <p className="text-sm text-gray-600">Devolver no es rechazar: es seguir conversando hasta que se pueda prometer.</p>
              </CardBody>
            </Card>
          ) : null}

          {view.condiciones.length > 0 ? (
            <Card data-testid="promesa-condiciones">
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle as="h2">Condiciones</CardTitle>
                <span className="text-sm text-gray-600">
                  {view.condiciones.length === 1 ? '1 condición' : `${view.condiciones.length} condiciones`}
                </span>
              </CardHeader>
              <CardBody>
                <ul className="divide-y divide-gray-200">
                  {view.condiciones.map((condicion) => {
                    const badge = condicionBadge(view, condicion);
                    const offers = providerOffers(condicion.condicion_id);
                    const canCuenta = offers.some((o) => o.act === 'cuenta_conmigo');
                    const canNoPuedo = offers.some((o) => o.act === 'no_puedo');
                    const cuentaKey = `cuenta_conmigo:${condicion.condicion_id}`;
                    const noPuedoKey = `no_puedo:${condicion.condicion_id}`;
                    return (
                      <li key={condicion.condicion_id} className="space-y-2 py-3" data-testid="condicion" data-condicion-id={condicion.condicion_id}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 break-words font-semibold text-gray-900">{condicion.texto}</p>
                          {badge ? (
                            <Badge tone={badge.tone} data-testid="condicion-respuesta">
                              {badge.text}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-sm text-gray-700">
                          {condicion.provider_name ?? 'Sin persona'}
                          {condicion.mine ? ' (tú)' : ''}
                        </p>
                        {condicion.answer_comment ? (
                          <p className="break-words text-sm text-gray-700" data-testid="condicion-comentario">
                            {`«${condicion.answer_comment}»`}
                          </p>
                        ) : null}
                        {offers.length > 0 ? (
                          <div className="space-y-2 rounded-md border border-gray-200 p-3" data-testid="condicion-tu-respuesta">
                            <p className="text-sm text-gray-700">
                              {`${realizador ?? 'La persona a cargo'} te pide esta condición para cumplir su promesa.`}
                            </p>
                            <Field
                              label="Tu comentario"
                              help="Opcional para «Cuenta conmigo»; necesario para «No puedo»."
                              error={comentarioError[condicion.condicion_id]}
                            >
                              <Textarea
                                rows={2}
                                maxLength={2000}
                                value={comentarios[condicion.condicion_id] ?? ''}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setComentarios((prev) => ({ ...prev, [condicion.condicion_id]: value }));
                                  if (value.trim() !== '')
                                    setComentarioError((prev) => {
                                      const next = { ...prev };
                                      delete next[condicion.condicion_id];
                                      return next;
                                    });
                                }}
                                data-testid="condicion-comentario-campo"
                              />
                            </Field>
                            <div className="flex flex-wrap gap-2">
                              {canCuenta ? (
                                <Button
                                  variant={principal === cuentaKey ? 'primary' : 'outline'}
                                  loading={busy === cuentaKey}
                                  disabled={busy !== null && busy !== cuentaKey}
                                  onClick={() => responder(condicion.condicion_id, 'cuenta_conmigo')}
                                  data-testid="acto-cuenta-conmigo"
                                >
                                  {ACT_LABELS.cuenta_conmigo}
                                </Button>
                              ) : null}
                              {canNoPuedo ? (
                                <Button
                                  variant="outline"
                                  loading={busy === noPuedoKey}
                                  disabled={busy !== null && busy !== noPuedoKey}
                                  onClick={() => responder(condicion.condicion_id, 'no_puedo')}
                                  data-testid="acto-no-puedo"
                                >
                                  {ACT_LABELS.no_puedo}
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {offered('aceptar') ? (
                  <p className="border-t border-gray-200 pt-3 text-sm text-gray-700">
                    Al aceptar, también te haces cargo de acompañar estas condiciones mientras la promesa avanza.
                  </p>
                ) : null}
              </CardBody>
            </Card>
          ) : null}

          {view.hitos.length > 0 ? (
            <Card data-testid="promesa-hitos">
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle as="h2">Hitos</CardTitle>
                <span className="text-sm text-gray-600">{view.hitos.length === 1 ? '1 hito' : `${view.hitos.length} hitos`}</span>
              </CardHeader>
              <CardBody>
                <ol className="divide-y divide-gray-200">
                  {view.hitos.map((hito, i) => {
                    const fechas = hitoFechas(hito.mes_inicio, hito.fecha_fin);
                    return (
                      <li key={hito.hito_id} className="flex gap-3 py-3" data-testid="hito">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border border-gray-300 text-sm font-semibold"
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <p className="break-words font-semibold text-gray-900">
                            <span className="sr-only">{`Hito ${i + 1}: `}</span>
                            {hito.nombre ?? 'Hito sin nombre'}
                          </p>
                          {fechas ? (
                            <p className="text-sm text-gray-600" data-testid="hito-fechas">
                              {fechas}
                            </p>
                          ) : null}
                          {hito.evidencia ? (
                            <p className="break-words text-sm text-gray-700">{`Lo mostrarán: ${hito.evidencia}`}</p>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </CardBody>
            </Card>
          ) : null}

          {view.sostienen.length > 0 ? (
            <Card data-testid="promesa-sostienen">
              <CardHeader>
                <CardTitle as="h2">Promesas que la sostienen</CardTitle>
              </CardHeader>
              <CardBody>
                <ul className="divide-y divide-gray-200">
                  {view.sostienen.map((s) => {
                    const info = promesaStateInfo(s.state);
                    return (
                      <li key={s.promesa_id} className="space-y-1 py-3" data-testid="sostiene">
                        <Link href={promesaPageHref(s.promesa_id)} className="break-words font-semibold underline underline-offset-2">
                          {s.practica_name}
                        </Link>
                        <p className="text-sm text-gray-700">
                          {[subjectShortLabel(s.subject_label, s.subject_kind), s.realizador_name].filter(Boolean).join(' · ')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Niveles partida={s.nivel_partida} prometido={s.nivel_prometido} testId="sostiene-niveles" />
                          {info ? <Badge tone={info.tone}>{info.text}</Badge> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardBody>
            </Card>
          ) : null}

          <Conversacion disenoId={view.diseno_id} promesaId={view.promesa_id} partes={partesDe(view)} />
        </div>

        <aside className="min-w-0 space-y-4" aria-label="Sobre esta promesa">
          <Card data-testid="promesa-personas">
            <CardBody className="space-y-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-700">A cargo</h2>
                <p className="text-gray-900" data-testid="promesa-a-cargo">
                  {view.realizador_name ?? 'Sin persona a cargo'}
                  {view.caller.is_realizador ? ' (tú)' : ''}
                </p>
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-700">Contraparte</h2>
                <p className="text-gray-900" data-testid="promesa-contraparte">
                  {view.contraparte_name ?? 'Aún sin contraparte'}
                  {view.caller.is_contraparte ? ' (tú)' : ''}
                </p>
              </div>
            </CardBody>
          </Card>

          {view.en_apoyo_de ? (
            <Card data-testid="promesa-en-apoyo-de">
              <CardHeader>
                <CardTitle as="h2">En apoyo de</CardTitle>
              </CardHeader>
              <CardBody className="space-y-2">
                <p className="break-words text-sm text-gray-700">
                  {`La promesa${view.en_apoyo_de.realizador_name ? ` de ${view.en_apoyo_de.realizador_name}` : ''}${
                    view.en_apoyo_de.via_name ? ` en ${view.en_apoyo_de.via_name}` : ''
                  }: «${view.en_apoyo_de.practica_name}».`}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {apoyoInfo ? <Badge tone={apoyoInfo.tone}>{apoyoInfo.text}</Badge> : null}
                  <Link href={promesaPageHref(view.en_apoyo_de.promesa_id)} className="text-sm underline underline-offset-2">
                    Ver promesa
                  </Link>
                </div>
              </CardBody>
            </Card>
          ) : null}

          {historia.length > 0 ? (
            <Card data-testid="promesa-historia">
              <CardHeader>
                <CardTitle as="h2">Historia de esta promesa</CardTitle>
              </CardHeader>
              <CardBody>
                <ol className="divide-y divide-gray-200">
                  {historia.map((row, i) => (
                    <li key={`${row.acted_at}-${i}`} className="space-y-1 py-2 text-sm" data-testid="historia-linea">
                      <p className="text-gray-600">{momentText(row.acted_at)}</p>
                      <p className="text-gray-900">{historiaLinea(row)}</p>
                      {row.comment ? <p className="break-words text-gray-700">{`«${row.comment}»`}</p> : null}
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          ) : null}
        </aside>
      </div>

      <RevocarPromesa
        open={revocarOpen}
        view={view}
        busy={busy === 'revocar'}
        error={revocarError}
        onClose={() => setRevocarOpen(false)}
        onConfirm={(reason) => void run({ act: 'revocar', reason }, 'revocar')}
      />
      <ConfirmDialog
        open={confirmar === 'eliminar'}
        title="¿Eliminar este borrador?"
        message="La promesa se borra y no se puede recuperar."
        confirmLabel="Eliminar"
        tone="danger"
        loading={busy === 'eliminar'}
        onConfirm={() => void run({ act: 'eliminar' }, 'eliminar')}
        onCancel={() => setConfirmar(null)}
        data-testid="confirmar-eliminar"
      />
      <ConfirmDialog
        open={confirmar === 'retirar'}
        title="¿Retirar la propuesta?"
        message="La promesa vuelve a «Borrador». Podrás ajustarla y proponerla de nuevo."
        confirmLabel="Retirar"
        loading={busy === 'retirar'}
        onConfirm={() => void run({ act: 'retirar' }, 'retirar')}
        onCancel={() => setConfirmar(null)}
        data-testid="confirmar-retirar"
      />
    </div>
  );
}
