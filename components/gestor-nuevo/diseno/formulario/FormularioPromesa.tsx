import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Notice, PageHeader } from '../../../ui/kit';
import { subjectShortLabel } from '../../../../lib/diseno/shared';
import { PROPOSAL_LEVELS_REQUIRED } from '../../../../lib/diseno/shared/levels';
import type { Level } from '../../../../lib/diseno/shared';
import type { RutaCurso } from '../../../../lib/diseno/ruta/shapes';
import type { DisenoLegado } from '../../../../lib/diseno/reader';
import {
  createPromesa,
  fetchPromesaView,
  fetchRuta,
  proponerPromesa,
  savePromesa,
  type FormLink,
  type FormView,
  type PromesaFormData,
} from '../../../../lib/diseno/promesas/formClient';
import { SaveQueue, type SaveStatus } from './autosave';
import {
  buildFields,
  draftFromView,
  draftIssues,
  emptyCondicion,
  emptyDraft,
  emptyHito,
  hasIssues,
  withKeys,
  type Draft,
  type DraftHito,
  type DraftPerson,
} from './draft';
import Resumen, { ConflictNotice, type Bloqueo } from './Resumen';
import {
  CondicionesCard,
  ContraparteCard,
  FechaCard,
  HitosCard,
  NivelesCard,
  PracticaCard,
  practicasDe,
  type CardNo,
} from './tarjetas';
import * as T from './textos';

/**
 * Diseño 2027, release 3: the page that writes a promesa (PRD 6, 8.1, 8.2, 8.6; PRD 9 screen 5; picture 04), for
 * the person a cargo of the diseño: a new one, a draft («Borrador») or a returned one («Devuelta») being adjusted.
 *
 * Six numbered cards in the order of the sentence, the sentence as it forms beside them, autosave as «Borrador»
 * (`./autosave.ts`: the first change that has a práctica creates the draft and the address becomes
 * `?promesa=<id>` without a reload; later changes are saved after a pause, one save at a time, each with the
 * revision the server last answered), and the screen's one yellow button «Proponer promesa», which saves what waits
 * and then proposes. With no contraparte, or a choice pending, the button is not offered and PRD 3.2's sentence says
 * why. Nothing of release 4 is here. Kit pieces only, so both looks hold.
 */

export interface FormularioPromesaProps {
  disenoId: string;
  year: number;
  subjectKind: 'course' | 'via';
  /** As stored («5 BASICO A»); shown short. */
  subjectLabel: string;
  form: PromesaFormData;
  /** The stored promesa being edited (a draft or a returned one); null for a new one. */
  view: FormView | null;
  /** `?practica=` of the address (the tab «Ruta» links here with it). */
  practicaInicial: string | null;
  /** The course's legado as `diseno_page` gives it (read beside the form); null when there is none. */
  legado: DisenoLegado | null;
  /** «Recargar»: the whole page again (a test gives its own). */
  reload?: () => void;
}

/** The card a refusal's code speaks about; null = above the button. */
export function cardForCode(code: string | undefined): CardNo | null {
  switch (code) {
    case 'practica_required':
    case 'unknown_practica':
    case 'practica_frozen':
    case 'practica_taken':
      return 1;
    case 'invalid_nivel':
    case 'invalid_niveles':
      return 2;
    case 'invalid_fecha':
    case 'invalid_evidencia':
    case 'evidencia_required':
      return 3;
    case 'invalid_condiciones':
    case 'provider_not_eligible':
    case 'unknown_condicion':
    case 'condicion_incomplete':
      return 4;
    case 'invalid_hitos':
    case 'unknown_hito':
    case 'hito_required':
    case 'hito_incomplete':
      return 5;
    case 'invalid_en_apoyo_de':
    case 'no_contraparte':
      return 6;
    default:
      return null;
  }
}

export function nuevaHref(disenoId: string, promesaId: string): string {
  return `/diseno/${encodeURIComponent(disenoId)}/promesas/nueva?promesa=${encodeURIComponent(promesaId)}`;
}

export function promesaPageHref(promesaId: string): string {
  return `/diseno/promesas/${encodeURIComponent(promesaId)}`;
}

export default function FormularioPromesa(props: FormularioPromesaProps) {
  const { disenoId, year, subjectKind, form, view } = props;
  const subject = subjectShortLabel(props.subjectLabel, subjectKind);
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  const initialDraft = useMemo(() => (view ? draftFromView(view) : emptyDraft(null)), [view]);
  const draftRef = useRef<Draft>(initialDraft);
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const [status, setStatus] = useState<SaveStatus>(view ? { kind: 'saved' } : { kind: 'idle' });
  const [promesaId, setPromesaId] = useState<string | null>(view?.promesa_id ?? null);
  const [ruta, setRuta] = useState<RutaCurso | null>(null);
  const [rutaFailed, setRutaFailed] = useState(false);
  const [selection, setSelection] = useState<{ area: string | null; procesoIndex: number | null }>({ area: null, procesoIndex: null });
  const [pedidaOcupada, setPedidaOcupada] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Partial<Record<CardNo, string>>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  // The request that creates the promesa is on its way: the práctica cannot be changed until it answers.
  const [creating, setCreating] = useState(false);
  const sentPracticaRef = useRef<string | null>(null);
  // The names of the práctica as the database stored them (read right after the creation).
  const [storedLabels, setStoredLabels] = useState<{ viaName: string | null; procesoName: string | null; practicaName: string } | null>(null);

  const showRefusal = useCallback((message: string, code: string | undefined) => {
    const card = cardForCode(code);
    if (card) {
      setCardErrors({ [card]: message });
      setTopError(null);
    } else {
      setCardErrors({});
      setTopError(message);
    }
  }, []);

  const queueRef = useRef<SaveQueue | null>(null);
  if (queueRef.current === null) {
    queueRef.current = new SaveQueue(
      {
        disenoId,
        year,
        getDraft: () => draftRef.current,
        create: createPromesa,
        save: savePromesa,
        view: fetchPromesaView,
        onKeys: (keys) => {
          draftRef.current = withKeys(draftRef.current, keys);
          setDraftState(draftRef.current);
        },
        onStatus: (next) => {
          setStatus(next);
          if (next.kind === 'refused') showRefusal(next.message, next.code);
          if (next.kind === 'saved') setCardErrors({});
        },
        onCreating: (pending) => {
          // Called as the request goes out, with the draft it was built from still on the screen.
          if (pending) sentPracticaRef.current = draftRef.current.practicaKey;
          setCreating(pending);
        },
        onCreated: (id) => {
          // The práctica is the one that was sent, whatever the selectors show now.
          const sent = sentPracticaRef.current;
          if (sent && draftRef.current.practicaKey !== sent) {
            draftRef.current = { ...draftRef.current, practicaKey: sent };
            setDraftState(draftRef.current);
          }
          setPromesaId(id);
          void routerRef.current.replace(nuevaHref(disenoId, id), undefined, { shallow: true });
        },
        onCreatedView: (stored) => {
          setStoredLabels({ viaName: stored.via_name, procesoName: stored.proceso_name, practicaName: stored.practica_name });
          if (draftRef.current.practicaKey !== stored.practica_key) {
            draftRef.current = { ...draftRef.current, practicaKey: stored.practica_key };
            setDraftState(draftRef.current);
          }
        },
      },
      view
        ? {
            promesaId: view.promesa_id,
            revision: view.revision,
            state: view.state,
            round: view.proposal_round,
            termsId: view.terms_id,
            draft: initialDraft,
          }
        : undefined
    );
  }
  const queue = queueRef.current;

  /** A change by the person: kept on the screen at once, saved after the pause. */
  const edit = useCallback(
    (change: (d: Draft) => Draft) => {
      draftRef.current = change(draftRef.current);
      setDraftState(draftRef.current);
      queue.changed();
    },
    [queue]
  );

  // The prácticas and their levels.
  const loadRuta = useCallback(async () => {
    setRutaFailed(false);
    const answer = await fetchRuta(disenoId);
    if (answer.kind !== 'ok') {
      setRutaFailed(true);
      return;
    }
    setRuta(answer.data);
  }, [disenoId]);

  useEffect(() => {
    void loadRuta();
  }, [loadRuta]);

  const ocupadas = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of form.ocupadas) if (o.promesa_id !== promesaId) map.set(o.practica_key, o.promesa_id);
    for (const p of practicasDe(ruta)) {
      const open = p.practica.promesas.find((x) => x.promesaId !== promesaId);
      if (p.practica.ocupada && open && !map.has(p.practica.practicaKey)) map.set(p.practica.practicaKey, open.promesaId);
    }
    return map;
  }, [form.ocupadas, ruta, promesaId]);

  // The práctica the address asks for, once the ruta is known (a new promesa only; never one that is taken).
  const preselected = useRef(false);
  useEffect(() => {
    if (!ruta || preselected.current || view || !props.practicaInicial) return;
    preselected.current = true;
    const found = practicasDe(ruta).find((p) => p.practica.practicaKey === props.practicaInicial);
    if (!found) return;
    const taken = ocupadas.get(found.practica.practicaKey);
    if (taken) {
      setPedidaOcupada(taken);
      return;
    }
    if (draftRef.current.practicaKey === null) {
      draftRef.current = { ...draftRef.current, practicaKey: found.practica.practicaKey };
      setDraftState(draftRef.current);
      setSelection({ area: found.via.area, procesoIndex: found.procesoIndex });
    }
  }, [ruta, view, props.practicaInicial, ocupadas]);

  // Leaving: save first where the browser allows; with something unsaved the browser asks before closing.
  // Leaving by a link inside the app with something unsaved: the navigation is held, what can be saved is saved,
  // and only if something is still not stored the person is asked once; accepting goes on to the same address.
  const leavingRef = useRef(false);
  const askingRef = useRef(false);
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!queue.hasUnsaved()) return;
      queue.leave();
      event.preventDefault();
      event.returnValue = '';
    };
    const saveThenLeave = async (url: string) => {
      try {
        await queue.flush();
        if (queue.unsavedOnLeave() && !window.confirm(T.SALIR_SIN_GUARDAR)) return;
        leavingRef.current = true;
        const went = await routerRef.current.push(url).catch(() => false);
        if (!went) leavingRef.current = false;
      } finally {
        askingRef.current = false;
      }
    };
    const onRouteChange = (url: string, options?: { shallow?: boolean }) => {
      if (options?.shallow || leavingRef.current) return;
      if (!queue.unsavedOnLeave()) return;
      routerRef.current?.events?.emit('routeChangeError', new Error('unsaved-promesa'), url, { shallow: false });
      if (!askingRef.current) {
        askingRef.current = true;
        void saveThenLeave(url);
      }
      throw new Error('Navegación cancelada: hay cambios sin guardar');
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const events = routerRef.current?.events;
    events?.on('routeChangeStart', onRouteChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      events?.off('routeChangeStart', onRouteChange);
      if (queue.hasUnsaved()) queue.leave();
    };
  }, [queue]);

  const found = useMemo(
    () => (draft.practicaKey ? practicasDe(ruta).find((p) => p.practica.practicaKey === draft.practicaKey) ?? null : null),
    [ruta, draft.practicaKey]
  );
  const frozen = view
    ? { viaName: view.via_name, procesoName: view.proceso_name, practicaName: view.practica_name }
    : storedLabels
      ? storedLabels
      : promesaId && found
      ? { viaName: found.via.viaName, procesoName: found.procesoName, practicaName: found.practica.practicaName }
      : null;

  const issues = useMemo(() => draftIssues(draft, year), [draft, year]);
  const leftover = useMemo(() => buildFields(draft, year, promesaId === null).leftover, [draft, year, promesaId]);
  const formBlock: Bloqueo =
    form.contraparte.status === 'resolved' ? null : form.contraparte.status === 'none' ? 'no_contraparte' : 'choice_pending';
  const bloqueo: Bloqueo = formBlock ?? view?.proponer_bloqueado ?? null;
  const stopped = status.kind === 'conflict';
  const reload = props.reload ?? (() => window.location.reload());

  const proponer = async () => {
    setTopError(null);
    setCardErrors({});
    if (bloqueo !== null) return;
    if (!draftRef.current.practicaKey) {
      setCardErrors({ 1: T.PRACTICA_REQUERIDA });
      return;
    }
    setProposing(true);
    try {
      const outcome = await queue.flush({ force: true });
      if (queue.isStopped || outcome === 'refused') return;
      if (outcome === 'failed') {
        setTopError(T.BORRADOR_NO_GUARDADO);
        return;
      }
      // An incomplete row can block the request before server validation. Show
      // the first missing levels both here and beside the submit button.
      const { nivelPartida, nivelPrometido } = draftRef.current;
      if (nivelPartida === null || nivelPrometido === null || nivelPrometido <= nivelPartida) {
        setCardErrors({ 2: PROPOSAL_LEVELS_REQUIRED });
        setTopError(PROPOSAL_LEVELS_REQUIRED);
        return;
      }
      if (hasIssues(draftIssues(draftRef.current, year)) || buildFields(draftRef.current, year, false).leftover) {
        setTopError(T.ANTES_DE_PROPONER);
        return;
      }
      const meta = await queue.proponerMeta();
      if (!meta) {
        if (!queue.isStopped) setTopError(T.BORRADOR_NO_GUARDADO);
        return;
      }
      const answer = await proponerPromesa(meta.promesaId, {
        expectedState: meta.state,
        expectedRound: meta.round,
        expectedTermsId: meta.termsId,
        expectedRevision: meta.revision,
      });
      if (answer.kind === 'ok') {
        queue.close();
        await routerRef.current.push(promesaPageHref(meta.promesaId));
        return;
      }
      if (answer.kind === 'not_found') {
        queue.stop(T.GONE_SENTENCE);
      } else if (answer.kind === 'refused') {
        if (answer.status === 409 && (answer.code === 'stale' || answer.code === 'invalid_transition')) queue.stop(answer.message);
        else showRefusal(answer.message, answer.code);
      } else {
        setTopError(answer.message ?? T.ACCION_FALLIDA);
      }
    } finally {
      setProposing(false);
    }
  };

  const guardar = async () => {
    if (!draftRef.current.practicaKey && promesaId === null) {
      setCardErrors({ 1: T.PRACTICA_REQUERIDA });
      return;
    }
    await queue.flush({ force: true });
  };

  const setHito = (localId: string, patch: Partial<Omit<DraftHito, 'localId' | 'key'>>) =>
    edit((d) => ({ ...d, hitos: d.hitos.map((h) => (h.localId === localId ? { ...h, ...patch } : h)) }));

  const sentence = {
    practicaName: frozen?.practicaName ?? found?.practica.practicaName ?? null,
    viaName: frozen?.viaName ?? found?.via.viaName ?? null,
    subjectKind,
    subject,
    nivelPartida: draft.nivelPartida,
    nivelPrometido: draft.nivelPrometido,
    fecha: draft.fecha,
    evidencia: draft.evidencia,
    condiciones: draft.condiciones.map((c) => c.texto),
  };

  const devuelta = view?.state === 'devuelta';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" data-testid="formulario-promesa">
      <PageHeader eyebrow={`Diseño ${year} · ${subject}`} title={devuelta ? T.TITULO_DEVUELTA : T.TITULO_NUEVA} description={T.DESCRIPCION} />
      {status.kind === 'conflict' ? (
        <div className="mt-4">
          <ConflictNotice message={status.message} onRecargar={reload} testId="conflicto" />
        </div>
      ) : null}
      {devuelta ? (
        <Notice tone="warning" title={T.DEVUELTA_TITULO} className="mt-4" data-testid="devuelta">
          {view?.devolucion ? (
            <>
              <span className="block">
                {view.devolucion.act === 'no_puedo' ? T.NO_PUEDO_POR(view.devolucion.actor_name) : T.DEVUELTA_POR(view.devolucion.actor_name)}
              </span>
              <span className="block break-words font-semibold" data-testid="devuelta-comentario">
                {view.devolucion.comment ? `«${view.devolucion.comment}»` : T.SIN_COMENTARIO}
              </span>
            </>
          ) : null}
          <span className="mt-1 block">{T.DEVUELTA_SIGUE}</span>
        </Notice>
      ) : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <fieldset disabled={stopped || proposing} className="min-w-0 space-y-6 border-0 p-0">
          <fieldset disabled={creating} className="min-w-0 border-0 p-0" data-testid="practica-bloque">
            <PracticaCard
              ruta={ruta}
              rutaFailed={rutaFailed}
              onRetryRuta={() => void loadRuta()}
              frozen={frozen}
              practicaKey={draft.practicaKey}
              ocupadas={ocupadas}
              pedidaOcupada={pedidaOcupada}
              selection={selection}
              onSelection={setSelection}
              onPractica={(key) => edit((d) => ({ ...d, practicaKey: key }))}
              subjectKind={subjectKind}
              subject={subject}
              year={year}
              error={cardErrors[1]}
            />
          </fieldset>
          <NivelesCard
            practica={
              found?.practica ??
              // A stored promesa whose práctica the ruta no longer lists: the levels without their descriptions.
              (draft.practicaKey && frozen && (ruta || rutaFailed)
                ? { practicaKey: draft.practicaKey, practicaName: frozen.practicaName, niveles: [], nivelRegistro: null, promesas: [], ocupada: false }
                : null)
            }
            rutaLoading={!ruta && !rutaFailed}
            partida={draft.nivelPartida}
            prometido={draft.nivelPrometido}
            onPartida={(level: Level) => edit((d) => ({ ...d, nivelPartida: level }))}
            onPrometido={(level: Level) => edit((d) => ({ ...d, nivelPrometido: level }))}
            subjectKind={subjectKind}
            subject={subject}
            disenoId={disenoId}
            hasLegado={props.legado !== null}
            error={cardErrors[2]}
          />
          <FechaCard
            year={year}
            fecha={draft.fecha}
            evidencia={draft.evidencia}
            onFecha={(value) => edit((d) => ({ ...d, fecha: value }))}
            onEvidencia={(value) => edit((d) => ({ ...d, evidencia: value }))}
            issues={issues}
            error={cardErrors[3]}
          />
          <CondicionesCard
            disenoId={disenoId}
            condiciones={draft.condiciones}
            onTexto={(localId, texto) =>
              edit((d) => ({ ...d, condiciones: d.condiciones.map((c) => (c.localId === localId ? { ...c, texto } : c)) }))
            }
            onPersona={(localId, person: DraftPerson) =>
              edit((d) => ({ ...d, condiciones: d.condiciones.map((c) => (c.localId === localId ? { ...c, provider: person } : c)) }))
            }
            onQuitar={(localId) => edit((d) => ({ ...d, condiciones: d.condiciones.filter((c) => c.localId !== localId) }))}
            onAgregar={() => edit((d) => ({ ...d, condiciones: [...d.condiciones, emptyCondicion()] }))}
            showAnswers={devuelta}
            issues={issues}
            error={cardErrors[4]}
          />
          <HitosCard
            year={year}
            hitos={draft.hitos}
            onHito={setHito}
            onQuitar={(localId) => edit((d) => ({ ...d, hitos: d.hitos.filter((h) => h.localId !== localId) }))}
            onAgregar={() => edit((d) => ({ ...d, hitos: [...d.hitos, emptyHito()] }))}
            issues={issues}
            error={cardErrors[5]}
          />
          <ContraparteCard
            form={form}
            disenoId={disenoId}
            enApoyoDe={draft.enApoyoDe}
            enApoyoDeLink={draft.enApoyoDeLink}
            onApoyo={(link: FormLink | null) => edit((d) => ({ ...d, enApoyoDe: link?.promesa_id ?? null, enApoyoDeLink: link }))}
            bloqueado={bloqueo}
            error={cardErrors[6]}
          />
        </fieldset>
        <aside className="min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
          <Resumen
            sentence={sentence}
            contraparteName={form.contraparte.name}
            conCondiciones={draft.condiciones.length > 0}
            bloqueo={bloqueo}
            disenoId={disenoId}
            status={status}
            leftover={leftover}
            hasDraft={promesaId !== null}
            proposing={proposing}
            stopped={stopped}
            topError={topError}
            onProponer={() => void proponer()}
            onGuardar={() => void guardar()}
            onRecargar={reload}
            legado={props.legado}
            subject={subject}
            subjectKind={subjectKind}
          />
        </aside>
      </div>
    </div>
  );
}
