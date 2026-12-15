import Guia from '../guias/Guia';
import React, { useRef, useState } from 'react';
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
  Dialog,
  Field,
  Input,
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
  PROMESA_DEADLINE_MS,
  PROMESA_R4_ACT_NAMES,
  promesaApi,
  promesaEditHref,
  promesaPageHref,
  type PromesaActRequest,
  type PromesaCondicionView,
  type PromesaLinkInput,
  type PromesaOffer,
  type PromesaOfferName,
  type PromesaView,
} from '../../../../lib/diseno/promesas/client';
import { isRow, requestDiseno, type DisenoClientResult } from '../../../../lib/diseno/contrapartes/client';
import {
  AvanceFormulario,
  AvancesLista,
  CartaGantt,
  HitosLista,
  RespuestaHito,
  type SeguimientoEnlace,
  type SeguimientoRespuesta,
} from '../seguimiento';
import {
  AbrirReclamo,
  AvisoReclamo,
  BotonDeclararCumplimiento,
  CierrePromesa,
  DeclararCumplimiento,
  NaceDe,
  NuevaPromesaCaja,
  Reconocimientos,
  RegistroPosterior,
  ReparacionForm,
  RespuestaReparacion,
  SatisfaccionCierre,
} from '../cierre';
import {
  AlertaCondicion,
  RenegociacionPropuesta,
  RenegociarPromesa,
  type TerminosVigentes,
} from '../renegociacion';
import { momentText } from '../archivo';
import { fechaTexto } from '../cierre/textos';
import Conversacion, { type ConversacionParte } from '../conversacion/Conversacion';
import { useRechazoEnVista } from '../rechazo';
import RevocarPromesa from './RevocarPromesa';
import {
  ACT_FAILED,
  ACT_LABELS,
  BUSY_TEXT,
  CLAUSTRO,
  COMMENT_REQUIRED,
  CUMPLIMIENTO_ESPERA_HITOS,
  IR_A_MI_PANEL,
  MI_PANEL_HREF,
  NO_DISPONIBLE,
  R4_LABELS,
  RECONOCIMIENTO_DONE,
  RETIRAR_RENEGOCIACION,
  REVISA_ANTES,
  TERMINOS_ANTERIORES,
  TIEMPO_AGOTADO,
  actoHecho,
  claustroFueraDelAno,
  diaTexto,
  frase,
  hitoFechas,
  historiaLinea,
  historiaOrdenada,
  primerNombre,
  reclamoPlazoTexto,
  sujetoCorto,
  terminoFecha,
  terminoFin,
  terminoTitulo,
  terminosOrdenados,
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
 * refusal shows the route's sentence (a 409 also reads the view again).
 *
 * Release 4 (R4 contract sections 3 and 4; pictures 06, 08b, 09a, 10): every piece is drawn ONLY when the view
 * carries its key, and its buttons only where `puede` offers the act: the Carta Gantt, the hitos with their pop-ups
 * and the avances (key `avances`, from «Prometida» on; a draft keeps the plain list); the renegotiation (key
 * `renegociacion`) and each condición's alert (its `alert_state`); the closing, reclamo and reparación (key `cierre`
 * or `reclamo`), the reconocimientos (`reconocimientos`, `puede_reconocer`), «Registro posterior», «Nace de», and
 * the date «Dicha ante el claustro» (offered with `avances`). A release-3 answer carries none of these keys and
 * draws the page exactly as before, even when its `puede` lists an act of release 4. The words of a reclamo or a
 * reparación are drawn only when the view carries them. One yellow button at a time (`principalDe`).
 */

export interface PromesaPaginaProps {
  /** The view the server read for this person. */
  view: PromesaView;
  /**
   * Release 4 (R4-U7): whether the home `/diseno` is the person's. `false`: the link «Volver a Diseño …» would land on
   * "not found", so the page offers the platform's start page instead. Default `true` (as before).
   */
  inicioPropio?: boolean;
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

/** `run`'s mark: the piece's own window shows the refusal. */
const PROPIA = '__propia';

const EN_MARCHA_NO: readonly string[] = ['borrador', 'propuesta', 'devuelta'];

/** The view carries release 4's realising keys (part D1 of the database). */
export function tieneSeguimiento(view: PromesaView): boolean {
  return view.avances !== undefined;
}

/** The view carries release 4's closing keys (part D2 of the database). */
export function tieneCierre(view: PromesaView): boolean {
  return view.cierre !== undefined || view.reclamo !== undefined;
}

/** The Gantt, the hitos with their states and the avances: from «Prometida» on, when the view carries them. */
export function enMarcha(view: PromesaView): boolean {
  return tieneSeguimiento(view) && !EN_MARCHA_NO.includes(view.state);
}

/** «Declarar cumplimiento» waits while a hito is not closed (the narrower option; R4-DECISIONS doubt 12). */
export function hitosAbiertos(view: Pick<PromesaView, 'hitos'>): boolean {
  return view.hitos.some((h) => h.state !== 'cerrado');
}

const ofrece = (puede: PromesaOffer[], act: PromesaOfferName) => puede.some((o) => o.act === act && !o.condicion_id && !o.hito_key && !o.avance_id);

const ACTOS_HITO: readonly string[] = ['declarar_hito', 'hito_satisfaccion', 'hito_devolver'];

/** An act of release 4 (release 3's acts keep their old path exactly). */
const esR4 = (request: PromesaActRequest) => (PROMESA_R4_ACT_NAMES as readonly string[]).includes(request.act);

/**
 * Whether the view offers this very act: a hito's act for that hito, an answer for that avance, a condición's act
 * for that condición, any other act by its name.
 */
export function ofreceActo(puede: PromesaOffer[], request: PromesaActRequest): boolean {
  return puede.some((o) => {
    if (o.act !== request.act) return false;
    if (ACTOS_HITO.includes(request.act) && 'hitoKey' in request) return o.hito_key === request.hitoKey;
    if (request.act === 'responder_avance') return o.avance_id === request.avanceId;
    if ('condicionId' in request) return o.condicion_id === request.condicionId;
    return true;
  });
}

/**
 * A release-4 piece drawn in the page (not a pop-up) that sent an act and keeps what was typed: it stays drawn,
 * whatever the view read again offers, until an act goes through or its «Cancelar» lets it go. The hito card keeps
 * ITS hito (by key, with the hito as it was), never the next one waiting.
 */
type Fija =
  | { pieza: 'reparacion' }
  | { pieza: 'satisfaccion' }
  | { pieza: 'respuesta_hito'; hito: PromesaView['hitos'][number]; numero: number };

/**
 * The one yellow button of the page: release 3's choice first (`actoPrincipal`), then, among the pieces of release 4
 * the view draws: the renegotiation's answer (that piece paints its own), the promesa's satisfacción, the answer to
 * a reparación, the reparación, the new promesa, the first hito waiting for the contraparte, the first alert waiting
 * for its provider, «Declarar cumplimiento» when every hito is closed, «Dar cuenta de un avance».
 */
export function principalDe(view: PromesaView): string | null {
  const r3 = actoPrincipal(view.puede);
  const puede = view.puede;
  if (view.renegociacion) {
    const reneg = view.renegociacion;
    if (ofrece(puede, 'aceptar_renegociacion')) return 'renegociacion';
    if (reneg.condiciones.some((c) => puede.some((o) => o.act === 'cuenta_conmigo' && o.condicion_id === c.condicion_id))) return 'renegociacion';
  }
  if (r3) return r3;
  if (tieneCierre(view)) {
    if (view.state === 'cumplimiento_declarado' && ofrece(puede, 'declarar_satisfaccion')) return 'satisfaccion';
    if (ofrece(puede, 'aceptar_reparacion')) return 'respuesta_reparacion';
    if (ofrece(puede, 'proponer_reparacion')) return 'reparacion';
    if (ofrece(puede, 'nueva_promesa')) return 'nueva_promesa';
  }
  if (enMarcha(view)) {
    const hito = view.hitos.find((h) => puede.some((o) => o.act === 'hito_satisfaccion' && o.hito_key === h.hito_key));
    if (hito) return `hito:${hito.hito_key}`;
  }
  if (tieneSeguimiento(view)) {
    const alerta = view.condiciones.find(
      (c) => c.alert_state !== undefined && puede.some((o) => o.act === 'responder_alerta' && o.condicion_id === c.condicion_id)
    );
    if (alerta) return `alerta:${alerta.condicion_id}`;
  }
  if (tieneCierre(view) && ofrece(puede, 'declarar_cumplimiento') && !hitosAbiertos(view)) return 'cumplimiento';
  if (tieneSeguimiento(view) && ofrece(puede, 'avance')) return 'avance';
  return null;
}

/** A link list as an act sends it: an empty name is left out. */
function enlaces(links: SeguimientoEnlace[] | null | undefined): PromesaLinkInput[] {
  return (links ?? []).map((l) => (l.label ? { url: l.url, label: l.label } : { url: l.url }));
}

/** POST /api/diseno/promesas/<id>/reconocimientos (R4 contract section 5): `{texto, hitoKey}` → `{reconocimiento_id}`. */
function dejarReconocimiento(promesaId: string, texto: string, hitoKey: string | null): Promise<DisenoClientResult<{ reconocimiento_id: string }>> {
  return requestDiseno(`${promesaApi(promesaId)}/reconocimientos`, { method: 'POST', body: { texto, hitoKey }, deadlineMs: PROMESA_DEADLINE_MS }, (body) =>
    isRow(body) && typeof body.reconocimiento_id === 'string' ? { reconocimiento_id: body.reconocimiento_id } : null
  );
}

/**
 * A row of the realizador's act buttons. On a phone (390 px) the longest label («Anotar cuándo la dijiste ante el
 * claustro») wraps inside the card: the buttons of the row may break their words onto lines and never grow wider than
 * the card.
 */
export const ACTOS_FILA = 'flex flex-wrap items-center gap-2 [&>button]:max-w-full [&>button]:whitespace-normal [&>button]:text-center';

/** The pop-up of «Dicha ante el claustro»: one date of the promesa's year. */
function ClaustroDialogo({
  open,
  year,
  inicial,
  busy,
  error,
  noDisponible,
  onClose,
  onConfirm,
}: {
  open: boolean;
  year: number;
  inicial: string | null;
  busy: boolean;
  error: string | null;
  /** The act is no longer offered: «Guardar» is disabled and this shows inside the window. */
  noDisponible: string | null;
  onClose: () => void;
  onConfirm: (fecha: string) => void;
}) {
  const [fecha, setFecha] = useState(inicial ?? '');
  const [propio, setPropio] = useState<string | null>(null);
  const rechazo = useRechazoEnVista(error);
  const guardar = () => {
    if (noDisponible !== null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.slice(0, 4) !== String(year)) {
      setPropio(claustroFueraDelAno(year));
      rechazo.avisar();
      return;
    }
    setPropio(null);
    onConfirm(fecha);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={CLAUSTRO.titulo}
      description={CLAUSTRO.descripcion}
      data-testid="claustro-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="claustro-cancelar">
            {CLAUSTRO.cancelar}
          </Button>
          <Button variant="primary" onClick={guardar} loading={busy} disabled={noDisponible !== null} data-testid="claustro-guardar">
            {CLAUSTRO.guardar}
          </Button>
        </>
      }
    >
      <div className="contents" ref={rechazo.ref}>
        <Field label={CLAUSTRO.campo} error={propio ?? error ?? undefined}>
          <Input
            type="date"
            value={fecha}
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => setFecha(event.target.value)}
            data-testid="claustro-fecha"
          />
        </Field>
        {noDisponible ? (
          <Notice tone="error" className="mt-4" data-testid="claustro-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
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

export default function PromesaPagina({ view: first, inicioPropio = true }: PromesaPaginaProps) {
  const router = useRouter();
  const [view, setView] = useState<PromesaView>(first);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [revocarOpen, setRevocarOpen] = useState(false);
  const [revocarError, setRevocarError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<'eliminar' | 'retirar' | 'retirar_renegociacion' | null>(null);
  /** The page's own pop-ups of release 4 (the seguimiento pop-ups and the alert's own their state). */
  const [ventana, setVentana] = useState<'renegociar' | 'cumplimiento' | 'reclamo' | 'avance' | 'claustro' | null>(null);
  /** A refusal shown inside the piece that sent the act (release 4). */
  const [piezaError, setPiezaError] = useState<{ pieza: string; text: string } | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [respuestaError, setRespuestaError] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [comentarioError, setComentarioError] = useState<Record<string, string>>({});
  /** A write whose answer never arrived and whose view could not be read again: the next send reads it first. */
  const [dudosa, setDudosa] = useState(false);
  /** A release-4 piece of the page kept with what was typed (see `Fija`). */
  const [fija, setFija] = useState<Fija | null>(null);
  /** An act on its way: a second press in the same moment sends nothing (the state `busy` lags a render). */
  const enVuelo = useRef(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);

  const subject = sujetoCorto(view);
  const realizador = primerNombre(view.realizador_name);
  const offered = (act: PromesaOfferName) => view.puede.some((o) => o.act === act && !o.condicion_id);
  const providerOffers = (condicionId: string) =>
    view.puede.filter((o) => (o.act === 'cuenta_conmigo' || o.act === 'no_puedo') && o.condicion_id === condicionId);
  const principal = principalDe(view);
  const editar = view.puede.some((o) => o.act === 'editar');
  const respondeContraparte = offered('aceptar') || offered('devolver');
  /** She has accepted and only the return is still offered (the same signal as the «te propone» notice). */
  const yaAcepto = view.contraparte_accepted && !offered('aceptar');

  /** Reads the view again; answers the new view, or null. `quiet`: a failed read says nothing (the caller does). */
  const reload = async (quiet = false, minimumRevision = view.revision): Promise<PromesaView | null> => {
    const result = await fetchPromesaView(view.promesa_id);
    if (result.kind === 'ok') {
      if (result.data.promesa_id !== view.promesa_id || result.data.revision < minimumRevision) return null;
      setView(result.data);
      return result.data;
    }
    if (result.kind === 'not_found') setGone(true);
    else if (!quiet) setAviso({ tone: 'error', text: result.kind === 'refused' ? result.message : result.message ?? LOAD_FAILED });
    return null;
  };

  /** Where a failed act's sentence goes: the revoke pop-up, the piece's own window, the piece, or the page. */
  const mostrar = (text: string, request: PromesaActRequest, pieza?: string) => {
    if (request.act === 'revocar') {
      setRevocarError(text);
    } else if (pieza === PROPIA) {
      // The piece's own window shows the returned sentence.
    } else if (pieza) {
      setConfirmar(null);
      setPiezaError({ pieza, text });
    } else {
      setConfirmar(null);
      setAviso({ tone: 'error', text });
    }
  };

  /**
   * One act, then the view read again. `pieza` names the release-4 piece that shows a refusal itself (its window
   * stays open); `PROPIA` = the piece's own window shows the returned sentence. Returns null when done, else the
   * sentence. A 409 (the promesa changed meanwhile): a release-3 act closes its pop-up and the page says so; a
   * release-4 piece keeps its window and what was typed, shows the refusal inside it and returns it (the view is read
   * again either way). An answer that did not arrive in time keeps the window too, and the view is read again
   * before another send is allowed.
   */
  const run = async (request: PromesaActRequest, key: string, pieza?: string): Promise<string | null> => {
    if (busy || enVuelo.current) return BUSY_TEXT;
    enVuelo.current = true;
    try {
      return await correr(request, key, pieza);
    } finally {
      enVuelo.current = false;
    }
  };

  /**
   * `run`'s body. A release-4 act the view does not offer (a window kept after the offer went away) is not sent: the
   * window says so.
   */
  const correr = async (request: PromesaActRequest, key: string, pieza?: string): Promise<string | null> => {
    if (busy) return BUSY_TEXT;
    setBusy(key);
    setAviso(null);
    setRevocarError(null);
    setPiezaError(null);
    if (dudosa) {
      // An earlier write's answer never arrived and the view could not be read since: read it first, send nothing.
      const fresh = await reload(true);
      if (fresh) setDudosa(false);
      const text = fresh ? REVISA_ANTES : TIEMPO_AGOTADO;
      mostrar(text, request, pieza);
      setBusy(null);
      return text;
    }
    if (esR4(request) && pieza && !ofreceActo(view.puede, request)) {
      mostrar(NO_DISPONIBLE, request, pieza);
      setBusy(null);
      return NO_DISPONIBLE;
    }
    const result = await actOnPromesa(view, request);
    if (result.kind === 'ok') {
      if (result.data.deleted) {
        setBusy(null);
        void router.push(`/diseno/${encodeURIComponent(view.diseno_id)}`);
        return null;
      }
      if (request.act === 'nueva_promesa' && result.data.nueva_promesa_id) {
        setBusy(null);
        void router.push(promesaPageHref(result.data.nueva_promesa_id));
        return null;
      }
      setRevocarOpen(false);
      setConfirmar(null);
      setVentana(null);
      setFija(null);
      setRespuesta('');
      setComentarios({});
      // Wait for the committed revision. A failed read must never re-enable the old actions.
      const fresh = await reload(true, result.data.revision);
      if (fresh) setAviso({ tone: 'success', text: actoHecho(request.act) });
      else setNeedsRefresh(true);
    } else if (result.kind === 'refused' && result.status === 409 && pieza) {
      mostrar(result.message, request, pieza);
      const fresh = await reload();
      // The act is no longer offered: the window stays with what was typed, its send disabled; the page says it too.
      if (fresh && !fresh.puede.some((o) => o.act === request.act)) setAviso({ tone: 'warning', text: result.message });
      setBusy(null);
      return result.message;
    } else if (result.kind === 'refused' && result.status === 409) {
      setRevocarOpen(false);
      setConfirmar(null);
      setVentana(null);
      setAviso({ tone: 'warning', text: result.message });
      await reload();
    } else if (result.kind === 'failed' && result.timedOut) {
      mostrar(TIEMPO_AGOTADO, request, pieza);
      const fresh = await reload(true);
      setDudosa(fresh === null);
      setBusy(null);
      return TIEMPO_AGOTADO;
    } else {
      const text = result.kind === 'refused' ? result.message : result.kind === 'failed' ? result.message ?? ACT_FAILED : ACT_FAILED;
      mostrar(text, request, pieza);
      if (result.kind === 'not_found') await reload();
      setBusy(null);
      return text;
    }
    setBusy(null);
    return null;
  };

  /** The seguimiento pieces' callbacks: their windows show the sentence and close on null. */
  const seg = (request: PromesaActRequest, key: string): SeguimientoRespuesta => run(request, key, PROPIA);

  const errorDe = (pieza: string): string | null => (piezaError?.pieza === pieza ? piezaError.text : null);

  const reconocer = async (texto: string, hitoKey: string | null): Promise<boolean> => {
    if (busy) return false;
    const pieza = `reconocimiento:${hitoKey ?? 'promesa'}`;
    setBusy(pieza);
    setAviso(null);
    setPiezaError(null);
    if (dudosa) {
      const fresh = await reload(true);
      if (fresh) setDudosa(false);
      setPiezaError({ pieza, text: fresh ? REVISA_ANTES : TIEMPO_AGOTADO });
      setBusy(null);
      return false;
    }
    const result = await dejarReconocimiento(view.promesa_id, texto, hitoKey);
    let done = false;
    if (result.kind === 'failed' && result.timedOut) {
      setPiezaError({ pieza, text: TIEMPO_AGOTADO });
      setDudosa((await reload(true)) === null);
    } else if (result.kind === 'ok') {
      setAviso({ tone: 'success', text: RECONOCIMIENTO_DONE });
      done = true;
      await reload();
    } else if (result.kind === 'refused' && result.status === 409) {
      setAviso({ tone: 'warning', text: result.message });
      setPiezaError({ pieza, text: result.message });
      await reload();
    } else {
      setPiezaError({ pieza, text: result.kind === 'refused' ? result.message : result.kind === 'failed' ? result.message ?? ACT_FAILED : ACT_FAILED });
      if (result.kind === 'not_found') await reload();
    }
    setBusy(null);
    return done;
  };

  if (gone) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <Notice tone="neutral" title="Ya no puedes ver esta promesa." data-testid="promesa-no-disponible">
          {inicioPropio ? (
            <Link href="/diseno" className="underline underline-offset-2">
              Volver a Diseño {view.year}
            </Link>
          ) : (
            <Link href={MI_PANEL_HREF} className="underline underline-offset-2" data-testid="promesa-ir-mi-panel">
              {IR_A_MI_PANEL}
            </Link>
          )}
        </Notice>
      </div>
    );
  }

  if (needsRefresh) {
    return (
      <Notice tone="warning" className="m-6" data-testid="promesa-actualizar">
        El cambio se guardó, pero no pudimos mostrar la versión actualizada.{' '}
        <button type="button" className="underline" onClick={() => router.reload()} data-testid="promesa-recargar">
          Volver a cargar
        </button>
      </Notice>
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

  // Release 4: each piece only when the view carries its key (a release-3 answer draws nothing of it).
  const seguimiento = tieneSeguimiento(view);
  const cierreOn = tieneCierre(view);
  const marcha = enMarcha(view);
  const puedeAvance = seguimiento && offered('avance');
  const puedeRenegociar = seguimiento && view.renegociacion !== undefined && offered('renegociar');
  const puedeClaustro = seguimiento && offered('dicha_ante_claustro');
  const puedeCumplimiento = cierreOn && offered('declarar_cumplimiento');
  /**
   * The server leaves «Declarar cumplimiento» out of `puede` while a hito of the terms in force is not closed (R4
   * contract row 18, R4-DECISIONS doubt 12). The disabled button with its reason is drawn from what the view does
   * carry: the person a cargo (`caller.is_realizador`), «Prometida», and a hito not «Cerrado».
   */
  const cumplimientoEspera = cierreOn && !puedeCumplimiento && view.caller.is_realizador && view.state === 'prometida' && hitosAbiertos(view);
  const botonCumplimiento = puedeCumplimiento || cumplimientoEspera;
  const reclamoPorPlazo = cierreOn && (view.state === 'prometida' || view.state === 'en_renegociacion') && offered('abrir_reclamo');
  const satisfaccionOn = cierreOn && view.state === 'cumplimiento_declarado' && (offered('declarar_satisfaccion') || offered('abrir_reclamo'));
  const hitoEspera = marcha ? view.hitos.find((h) => view.puede.some((o) => o.act === 'hito_satisfaccion' && o.hito_key === h.hito_key)) ?? null : null;
  /**
   * R4-U6 send-back 1: a window or card of release 4 that is open with what was typed stays drawn whatever the view
   * read again offers. Its send is disabled and `NO_DISPONIBLE` shows in it while the act is not offered; it works
   * again when a later read offers the act; «Cancelar» closes it.
   */
  const sinOferta = (ofrecido: boolean) => (ofrecido ? null : NO_DISPONIBLE);
  const reclamoOfrecido = cierreOn && offered('abrir_reclamo');
  const reparacionOn = offered('proponer_reparacion') || fija?.pieza === 'reparacion';
  const satisfaccionFija = fija?.pieza === 'satisfaccion';
  const hitoFijo = fija?.pieza === 'respuesta_hito' ? fija : null;
  const indiceFijo = hitoFijo ? view.hitos.findIndex((h) => h.hito_key === hitoFijo.hito.hito_key) : -1;
  const hitoRespuesta = hitoFijo ? (indiceFijo >= 0 ? view.hitos[indiceFijo] : hitoFijo.hito) : hitoEspera;
  const numeroRespuesta = hitoFijo ? (indiceFijo >= 0 ? indiceFijo + 1 : hitoFijo.numero) : hitoEspera ? view.hitos.indexOf(hitoEspera) + 1 : 0;
  const ofreceHitoActo = (act: PromesaOfferName, hitoKey: string) => view.puede.some((o) => o.act === act && o.hito_key === hitoKey);
  /** The hito card sends for its hito and stays on it (and with what was typed) until an act goes through. */
  const respuestaHito = (request: PromesaActRequest, key: string): SeguimientoRespuesta => {
    if (hitoRespuesta) setFija({ pieza: 'respuesta_hito', hito: hitoRespuesta, numero: numeroRespuesta });
    return seg(request, key);
  };
  const reparaciones = [...(view.reclamo?.reparaciones ?? [])].sort((a, b) => (a.round_no ?? 0) - (b.round_no ?? 0));
  const ultimaReparacion = reparaciones.length > 0 ? reparaciones[reparaciones.length - 1] : null;
  const vigentes: TerminosVigentes = {
    nivel_partida: view.nivel_partida,
    nivel_prometido: view.nivel_prometido,
    fecha: view.fecha,
    evidencia: view.evidencia,
    condiciones: view.condiciones.map((c) => ({
      condicion_key: c.condicion_key,
      texto: c.texto,
      provider_id: c.provider_id ?? null,
      provider_name: c.provider_name,
    })),
    hitos: view.hitos.map((h) => ({
      hito_key: h.hito_key,
      nombre: h.nombre,
      mes_inicio: h.mes_inicio,
      fecha_fin: h.fecha_fin,
      evidencia: h.evidencia,
      state: h.state,
    })),
  };
  const hitosCerrados = view.hitos.filter((h) => h.state === 'cerrado').length;
  const hitosDato =
    view.hitos.length === 0 ? null : marcha ? `${hitosCerrados} de ${view.hitos.length} ${view.hitos.length === 1 ? 'cerrado' : 'cerrados'}` : String(view.hitos.length);
  const reconocimientosOn = view.reconocimientos !== undefined;
  const hitosReconocibles = reconocimientosOn
    ? view.hitos
        .map((h, i) => ({ hito: h, numero: i + 1 }))
        .filter(
          ({ hito }) =>
            (view.reconocimientos ?? []).some((r) => r.hito_key === hito.hito_key) ||
            (view.puede_reconocer?.hito_keys ?? []).includes(hito.hito_key)
        )
    : [];
  const reconocimientosPromesa =
    reconocimientosOn && ((view.reconocimientos ?? []).some((r) => r.hito_key === null) || view.puede_reconocer?.promesa === true);

  const realizadorActs =
    offered('proponer') ||
    editar ||
    offered('retirar') ||
    offered('revocar') ||
    offered('eliminar') ||
    puedeAvance ||
    puedeRenegociar ||
    puedeClaustro ||
    botonCumplimiento;
  const historia = historiaOrdenada(view.historia);
  const anteriores = terminosOrdenados(view.terminos_anteriores ?? []);
  const apoyoInfo = view.en_apoyo_de ? promesaStateInfo(view.en_apoyo_de.state) : null;
  const descripcion = [view.via_name ? `Vía ${view.via_name}` : null, view.proceso_name, view.realizador_name ? `${subject}, a cargo de ${view.realizador_name}` : subject]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-6" data-testid="promesa">
      <PageHeader eyebrow={`Diseño ${view.year} · ${subject}`} title={view.practica_name} description={descripcion} />

      {aviso ? (
        <Notice tone={aviso.tone} className="scroll-mt-24" data-testid="promesa-aviso">
          {aviso.text}
        </Notice>
      ) : null}
      {view.espera_realizador ? (
        <Notice tone="warning" data-testid="promesa-en-espera">
          Esta promesa está en espera: la persona a cargo no tiene hoy un rol activo en el colegio. Por ahora no se puede
          responder.
        </Notice>
      ) : null}
      {cierreOn && view.state === 'en_reclamo' ? <AvisoReclamo /> : null}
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
              {view.registro_posterior !== undefined ? <RegistroPosterior registro={view.registro_posterior} /> : null}
              <dl className="grid grid-cols-2 gap-3 border-t border-gray-200 pt-3 sm:grid-cols-4">
                <Dato label="Hecha" value={momentText(view.made_at)} testId="dato-hecha" />
                <Dato label="Propuesta" value={view.made_at ? null : momentText(view.proposed_at)} testId="dato-propuesta" />
                <Dato label="Dicha ante el claustro" value={diaTexto(view.dicha_ante_claustro)} testId="dato-claustro" />
                <Dato label="Para cuándo" value={diaTexto(view.fecha)} testId="dato-fecha" />
                <Dato label="Revocada" value={view.state === 'revocada' ? momentText(view.closed_at) : null} testId="dato-revocada" />
                <Dato label="Hitos" value={hitosDato} testId="dato-hitos" />
                {cierreOn ? (
                  <Dato label="Cumplimiento declarado" value={fechaTexto(view.cierre?.declared_at ?? null)} testId="dato-cumplimiento" />
                ) : null}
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
              {view.caller.is_realizador && (
                view.proponer_bloqueado ? <Guia id="g07" /> :
                view.state === 'propuesta' || offered('proponer') ? <Guia id="g03" /> : null
              )}
              {view.caller.is_realizador && view.state === 'devuelta' ? (
                <Notice tone="neutral" data-testid="promesa-devuelta">
                  Tu promesa volvió para ajustarla. Lee el comentario en la historia, edítala y vuelve a proponerla.
                </Notice>
              ) : null}
              {realizadorActs ? (
                <div className="space-y-3 border-t border-gray-200 pt-3" data-testid="promesa-actos">
                <div className={ACTOS_FILA}>
                  {puedeAvance ? (
                    <Button
                      variant={principal === 'avance' ? 'primary' : 'outline'}
                      disabled={busy !== null}
                      onClick={() => setVentana('avance')}
                      data-testid="acto-avance"
                    >
                      {R4_LABELS.avance}
                    </Button>
                  ) : null}
                  {puedeRenegociar ? (
                    <Button
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => {
                        setPiezaError(null);
                        setVentana('renegociar');
                      }}
                      data-testid="acto-renegociar"
                    >
                      {R4_LABELS.renegociar}
                    </Button>
                  ) : null}
                  {offered('proponer') ? (
                    <Button
                      variant={principal === 'proponer' ? 'primary' : 'outline'}
                      loading={busy === 'proponer'}
                      disabled={busy !== null}
                      onClick={() => void run({ act: 'proponer' }, 'proponer')}
                      data-testid="acto-proponer"
                    >
                      {ACT_LABELS.proponer}
                    </Button>
                  ) : null}
                  {editar && !busy ? (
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
                {botonCumplimiento || puedeClaustro ? (
                  <div className={ACTOS_FILA} data-testid="promesa-actos-cierre">
                    {botonCumplimiento ? (
                      <BotonDeclararCumplimiento
                        principal={principal === 'cumplimiento'}
                        disabledReason={hitosAbiertos(view) ? CUMPLIMIENTO_ESPERA_HITOS : null}
                        busy={busy === 'declarar_cumplimiento'}
                        onClick={() => {
                          setPiezaError(null);
                          setVentana('cumplimiento');
                        }}
                      />
                    ) : null}
                    {puedeClaustro ? (
                      <Button variant="quiet" disabled={busy !== null} onClick={() => setVentana('claustro')} data-testid="acto-claustro">
                        {view.dicha_ante_claustro ? R4_LABELS.claustroCambiar : R4_LABELS.claustroAnotar}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                </div>
              ) : null}
            </CardBody>
          </Card>

          {cierreOn ? (
            <CierrePromesa
              state={view.state}
              cierre={view.cierre ?? null}
              reclamo={view.reclamo ?? null}
              realizadorName={view.realizador_name}
              contraparteName={view.contraparte_name}
            >
              {reparacionOn ? (
                <ReparacionForm
                  contraparteName={primerNombre(view.contraparte_name)}
                  practicaName={view.practica_name}
                  devueltaComentario={ultimaReparacion?.decision === 'returned' ? ultimaReparacion.decision_comment : null}
                  busy={busy === 'proponer_reparacion'}
                  error={errorDe('reparacion')}
                  principal={principal === 'reparacion'}
                  noDisponible={fija?.pieza === 'reparacion' ? sinOferta(offered('proponer_reparacion')) : null}
                  onCerrar={() => {
                    setFija(null);
                    setPiezaError(null);
                  }}
                  onConfirm={(p) => {
                    setFija({ pieza: 'reparacion' });
                    void run({ act: 'proponer_reparacion', texto: p.texto, nuevaPromesaFollows: p.nuevaPromesaFollows }, 'proponer_reparacion', 'reparacion');
                  }}
                />
              ) : null}
              {offered('aceptar_reparacion') || offered('devolver_reparacion') ? (
                <RespuestaReparacion
                  realizadorName={realizador}
                  puedeAceptar={offered('aceptar_reparacion')}
                  puedeDevolver={offered('devolver_reparacion')}
                  busy={busy === 'aceptar_reparacion' ? 'aceptar' : busy === 'devolver_reparacion' ? 'devolver' : null}
                  error={errorDe('respuesta_reparacion')}
                  principal={principal === 'respuesta_reparacion'}
                  onAceptar={() => void run({ act: 'aceptar_reparacion' }, 'aceptar_reparacion', 'respuesta_reparacion')}
                  onDevolver={(comment) => void run({ act: 'devolver_reparacion', comment }, 'devolver_reparacion', 'respuesta_reparacion')}
                />
              ) : null}
              {offered('nueva_promesa') ? (
                <NuevaPromesaCaja
                  comprometida={reparaciones.some((r) => r.decision === 'accepted' && r.nueva_promesa_follows)}
                  practicaName={view.practica_name}
                  busy={busy === 'nueva_promesa'}
                  error={errorDe('nueva_promesa')}
                  principal={principal === 'nueva_promesa'}
                  onStart={() => void run({ act: 'nueva_promesa' }, 'nueva_promesa', 'nueva_promesa')}
                />
              ) : null}
            </CierrePromesa>
          ) : null}

          {view.renegociacion ? (
            <RenegociacionPropuesta
              renegociacion={{ ...view.renegociacion, terms_no: view.renegociacion.terms_no ?? 0 }}
              vigentes={vigentes}
              realizadorName={view.realizador_name}
              contraparteName={view.contraparte_name}
              puede={view.puede}
              busy={busy}
              error={errorDe('renegociacion')}
              onAceptar={(comment) =>
                void run(comment ? { act: 'aceptar_renegociacion', comment } : { act: 'aceptar_renegociacion' }, 'aceptar_renegociacion', 'renegociacion')
              }
              onRechazar={(comment) => void run({ act: 'rechazar_renegociacion', comment }, 'rechazar_renegociacion', 'renegociacion')}
              onCuentaConmigo={(condicionId, comment) =>
                void run(
                  comment ? { act: 'cuenta_conmigo', condicionId, comment } : { act: 'cuenta_conmigo', condicionId },
                  `cuenta_conmigo:${condicionId}`,
                  'renegociacion'
                )
              }
              onNoPuedo={(condicionId, comment) => void run({ act: 'no_puedo', condicionId, comment }, `no_puedo:${condicionId}`, 'renegociacion')}
              onRetirar={() => {
                setPiezaError(null);
                setConfirmar('retirar_renegociacion');
              }}
            />
          ) : null}

          {reclamoPorPlazo ? (
            <Card data-testid="promesa-reclamo-plazo">
              <CardBody className="space-y-3">
                <p className="text-sm text-gray-700">{reclamoPlazoTexto(realizador)}</p>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => {
                    setPiezaError(null);
                    setVentana('reclamo');
                  }}
                  data-testid="acto-abrir-reclamo"
                >
                  {R4_LABELS.abrirReclamo}
                </Button>
              </CardBody>
            </Card>
          ) : null}

          {respondeContraparte ? (
            <Card data-testid="promesa-tu-respuesta">
              <CardHeader>
                <CardTitle as="h2">Tu respuesta</CardTitle>
              </CardHeader>
              <CardBody className="space-y-3">
                {!yaAcepto && <Guia id="g09" />}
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
                {view.state === 'propuesta' && view.condiciones.some(c => providerOffers(c.condicion_id).length > 0) && (
                  <Guia id="g10" />
                )}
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
                        {seguimiento && condicion.alert_state !== undefined ? (
                          <AlertaCondicion
                            condicion={{
                              condicion_id: condicion.condicion_id,
                              texto: condicion.texto,
                              provider_name: condicion.provider_name,
                              mine: condicion.mine,
                              alert_state: condicion.alert_state,
                              alert_comment: condicion.alert_comment ?? null,
                              alert_at: condicion.alert_at ?? null,
                              alert_answer_comment: condicion.alert_answer_comment ?? null,
                            }}
                            realizadorName={view.realizador_name}
                            contraparteName={view.contraparte_name}
                            puede={view.puede}
                            busy={busy}
                            error={errorDe(`alerta:${condicion.condicion_id}`)}
                            principal={principal === `alerta:${condicion.condicion_id}`}
                            onAvisar={(condicionId, comment) =>
                              void run({ act: 'alerta_condicion', condicionId, comment }, `alerta_condicion:${condicionId}`, `alerta:${condicionId}`)
                            }
                            onResponder={(condicionId, resuelta, comment) =>
                              void run(
                                comment ? { act: 'responder_alerta', condicionId, resuelta, comment } : { act: 'responder_alerta', condicionId, resuelta },
                                `responder_alerta:${condicionId}:${resuelta}`,
                                `alerta:${condicionId}`
                              )
                            }
                          />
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

          {marcha ? (
            <>
              {view.hitos.length > 0 ? <CartaGantt year={view.year} hitos={view.hitos} fecha={view.fecha} /> : null}
              <HitosLista
                hitos={view.hitos}
                fecha={view.fecha}
                puede={view.puede}
                realizadorName={view.realizador_name}
                contraparteName={view.contraparte_name}
                soyContraparte={view.caller.is_contraparte}
                textoNoDisponible={NO_DISPONIBLE}
                onDeclarar={(d) =>
                  seg(
                    d.peopleNamed
                      ? { act: 'declarar_hito', hitoKey: d.hitoKey, note: d.note, links: enlaces(d.links), peopleNamed: d.peopleNamed }
                      : { act: 'declarar_hito', hitoKey: d.hitoKey, note: d.note, links: enlaces(d.links) },
                    `declarar_hito:${d.hitoKey}`
                  )
                }
                onSatisfaccion={(d) => seg({ act: 'hito_satisfaccion', hitoKey: d.hitoKey, reconocimiento: d.reconocimiento }, `hito_satisfaccion:${d.hitoKey}`)}
                onDevolver={(d) => seg({ act: 'hito_devolver', hitoKey: d.hitoKey, comment: d.comment }, `hito_devolver:${d.hitoKey}`)}
              />
              <AvancesLista
                avances={view.avances ?? []}
                hitos={view.hitos}
                puede={view.puede}
                soyContraparte={view.caller.is_contraparte}
                onResponder={(d) => seg({ act: 'responder_avance', avanceId: d.avanceId, comment: d.comment }, `responder_avance:${d.avanceId}`)}
              />
            </>
          ) : view.hitos.length > 0 ? (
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

          {reconocimientosPromesa || hitosReconocibles.length > 0 ? (
            <Card data-testid="promesa-reconocimientos">
              <CardBody className="space-y-4">
                {reconocimientosPromesa ? (
                  <Reconocimientos
                    reconocimientos={view.reconocimientos ?? []}
                    hitoKey={null}
                    puede={view.puede_reconocer?.promesa === true}
                    busy={busy === 'reconocimiento:promesa'}
                    error={errorDe('reconocimiento:promesa')}
                    onAdd={reconocer}
                    headingAs="h2"
                  />
                ) : null}
                {hitosReconocibles.map(({ hito, numero }) => (
                  <div key={hito.hito_key} className="space-y-2 border-t border-gray-200 pt-3 first:border-t-0 first:pt-0">
                    <p className="break-words text-sm font-semibold text-gray-900">{`Hito ${numero} · ${hito.nombre ?? 'Hito sin nombre'}`}</p>
                    <Reconocimientos
                      reconocimientos={view.reconocimientos ?? []}
                      hitoKey={hito.hito_key}
                      puede={(view.puede_reconocer?.hito_keys ?? []).includes(hito.hito_key)}
                      busy={busy === `reconocimiento:${hito.hito_key}`}
                      error={errorDe(`reconocimiento:${hito.hito_key}`)}
                      onAdd={reconocer}
                      headingAs="h3"
                    />
                  </div>
                ))}
              </CardBody>
            </Card>
          ) : null}

          <Conversacion disenoId={view.diseno_id} promesaId={view.promesa_id} partes={partesDe(view)} />
        </div>

        <aside className="min-w-0 space-y-4" aria-label="Sobre esta promesa">
          {hitoRespuesta ? (
            <RespuestaHito
              hito={hitoRespuesta}
              numero={numeroRespuesta}
              realizadorName={realizador}
              puedeDevolver={ofreceHitoActo('hito_devolver', hitoRespuesta.hito_key)}
              principal={principal === `hito:${hitoRespuesta.hito_key}`}
              noDisponible={hitoFijo ? sinOferta(ofreceHitoActo('hito_satisfaccion', hitoRespuesta.hito_key)) : null}
              onCerrar={() => setFija(null)}
              onSatisfaccion={(d) =>
                respuestaHito({ act: 'hito_satisfaccion', hitoKey: d.hitoKey, reconocimiento: d.reconocimiento }, `hito_satisfaccion:${d.hitoKey}`)
              }
              onDevolver={(d) => respuestaHito({ act: 'hito_devolver', hitoKey: d.hitoKey, comment: d.comment }, `hito_devolver:${d.hitoKey}`)}
            />
          ) : null}
          {satisfaccionOn || satisfaccionFija ? (
            <SatisfaccionCierre
              realizadorName={realizador}
              declaredAt={view.cierre?.declared_at ?? null}
              puedeSatisfaccion={offered('declarar_satisfaccion')}
              puedeReclamo={offered('abrir_reclamo')}
              busy={busy === 'declarar_satisfaccion' ? 'satisfaccion' : busy === 'abrir_reclamo' ? 'reclamo' : null}
              error={errorDe('satisfaccion')}
              principal={principal === 'satisfaccion'}
              noDisponible={satisfaccionFija ? sinOferta(offered('declarar_satisfaccion')) : null}
              onCerrar={() => {
                setFija(null);
                setPiezaError(null);
              }}
              onSatisfaccion={(reconocimiento) => {
                setFija({ pieza: 'satisfaccion' });
                void run({ act: 'declarar_satisfaccion', reconocimiento }, 'declarar_satisfaccion', 'satisfaccion');
              }}
              onAbrirReclamo={() => {
                setPiezaError(null);
                setVentana('reclamo');
              }}
            />
          ) : null}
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

          {view.nace_de !== undefined ? <NaceDe naceDe={view.nace_de} /> : null}

          {historia.length > 0 || anteriores.length > 0 ? (
            <Card data-testid="promesa-historia">
              <CardHeader>
                <CardTitle as="h2">Historia de esta promesa</CardTitle>
              </CardHeader>
              <CardBody className="space-y-3">
                {historia.length > 0 ? (
                  <ol className="divide-y divide-gray-200">
                    {historia.map((row, i) => (
                      <li key={`${row.acted_at}-${i}`} className="space-y-1 py-2 text-sm" data-testid="historia-linea">
                        <p className="text-gray-600">{momentText(row.acted_at)}</p>
                        <p className="text-gray-900">{historiaLinea(row)}</p>
                        {row.comment ? <p className="break-words text-gray-700">{`«${row.comment}»`}</p> : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {view.motivo_vigente ? (
                  <section className="space-y-1 border-t border-gray-200 pt-3 text-sm" data-testid="motivo-vigente">
                    <h3 className="font-semibold text-gray-900">Motivo de los términos vigentes</h3>
                    <p className="break-words text-gray-700">{view.motivo_vigente}</p>
                  </section>
                ) : null}
                {anteriores.length > 0 ? (
                  <section className="space-y-1 border-t border-gray-200 pt-3" data-testid="terminos-anteriores">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-700">{TERMINOS_ANTERIORES}</h3>
                    <ul className="divide-y divide-gray-200">
                      {anteriores.map((t) => {
                        const fecha = terminoFecha(t);
                        const fin = terminoFin(t);
                        const nivel = levelMark(t.nivel_prometido);
                        return (
                          <li key={t.terms_id} className="space-y-1 py-2 text-sm" data-testid="termino-anterior">
                            <p className="font-semibold text-gray-900">{terminoTitulo(t)}</p>
                            {fecha ? (
                              <p className="text-gray-900" data-testid="termino-anterior-fecha">
                                {fecha}
                              </p>
                            ) : null}
                            {nivel ? <p className="text-gray-700">{`Nivel prometido: ${nivel.name}`}</p> : null}
                            {fin ? (
                              <p className="text-gray-600" data-testid="termino-anterior-fin">
                                {fin}
                              </p>
                            ) : null}
                            {t.kind === 'renegotiation' && t.reason ? <p className="break-words text-gray-700">{`«${t.reason}»`}</p> : null}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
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
      <ConfirmDialog
        open={confirmar === 'retirar_renegociacion'}
        title={RETIRAR_RENEGOCIACION.titulo}
        message={RETIRAR_RENEGOCIACION.mensaje}
        confirmLabel={RETIRAR_RENEGOCIACION.confirmar}
        loading={busy === 'retirar_renegociacion'}
        onConfirm={() => void run({ act: 'retirar_renegociacion' }, 'retirar_renegociacion', 'renegociacion')}
        onCancel={() => setConfirmar(null)}
        data-testid="confirmar-retirar-renegociacion"
      />
      {puedeAvance || ventana === 'avance' ? (
        <AvanceFormulario
          open={ventana === 'avance'}
          hitos={view.hitos}
          contraparteName={primerNombre(view.contraparte_name)}
          noDisponible={sinOferta(puedeAvance)}
          onClose={() => setVentana(null)}
          onConfirm={(d) => seg({ act: 'avance', texto: d.texto, links: enlaces(d.links), hitoKey: d.hitoKey }, 'avance')}
        />
      ) : null}
      {puedeRenegociar || ventana === 'renegociar' ? (
        <RenegociarPromesa
          open={ventana === 'renegociar'}
          noDisponible={sinOferta(puedeRenegociar)}
          disenoId={view.diseno_id}
          year={view.year}
          contraparteName={view.contraparte_name}
          vigentes={vigentes}
          busy={busy === 'renegociar'}
          error={errorDe('renegociar')}
          onClose={() => setVentana(null)}
          onProponer={(p) =>
            void run(
              {
                act: 'renegociar',
                reason: p.reason,
                nivel_prometido: p.nivel_prometido,
                fecha: p.fecha,
                evidencia: p.evidencia,
                condiciones: p.condiciones,
                hitos: p.hitos,
              },
              'renegociar',
              'renegociar'
            )
          }
        />
      ) : null}
      {puedeCumplimiento || ventana === 'cumplimiento' ? (
        <DeclararCumplimiento
          open={ventana === 'cumplimiento'}
          noDisponible={sinOferta(puedeCumplimiento)}
          nivelPrometido={view.nivel_prometido}
          busy={busy === 'declarar_cumplimiento'}
          error={errorDe('cumplimiento')}
          onClose={() => setVentana(null)}
          onConfirm={(p) => void run({ act: 'declarar_cumplimiento', ...p }, 'declarar_cumplimiento', 'cumplimiento')}
        />
      ) : null}
      {reclamoOfrecido || ventana === 'reclamo' ? (
        <AbrirReclamo
          open={ventana === 'reclamo'}
          noDisponible={sinOferta(reclamoOfrecido)}
          realizadorName={realizador}
          busy={busy === 'abrir_reclamo'}
          error={errorDe('reclamo')}
          onClose={() => setVentana(null)}
          onConfirm={(texto) => void run({ act: 'abrir_reclamo', texto }, 'abrir_reclamo', 'reclamo')}
        />
      ) : null}
      {ventana === 'claustro' ? (
        <ClaustroDialogo
          open
          year={view.year}
          inicial={view.dicha_ante_claustro}
          busy={busy === 'dicha_ante_claustro'}
          error={errorDe('claustro')}
          noDisponible={sinOferta(puedeClaustro)}
          onClose={() => setVentana(null)}
          onConfirm={(fecha) => void run({ act: 'dicha_ante_claustro', fecha }, 'dicha_ante_claustro', 'claustro')}
        />
      ) : null}
    </div>
  );
}
