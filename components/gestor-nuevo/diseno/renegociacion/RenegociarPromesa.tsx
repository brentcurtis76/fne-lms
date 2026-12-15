import Guia from '../guias/Guia';
import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Badge, Button, Dialog, Field, Input, Notice, Select, Textarea } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { LEVELS, levelName } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import PersonaCondicion from '../formulario/PersonaCondicion';
import {
  borradorDesde,
  cambioCondicion,
  cambioHito,
  cambios,
  condicionNueva,
  hayProblemas,
  hitoNuevo,
  payloadDe,
  problemas,
  CONDICIONES_MAX,
  CONDICION_MAX,
  EVIDENCIA_MAX,
  HITOS_MAX,
  HITO_EVIDENCIA_MAX,
  HITO_NOMBRE_MAX,
  MOTIVO_MAX,
  type RenegDraft,
  type RenegHito,
  type RenegociarPayload,
  type TerminosVigentes,
} from './forma';
import * as T from './textos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the pop-up «Renegociar la promesa» (PRD 8.4, A7a; picture 09a; R4 contract row 12). The
 * realizador proposes new terms (level, date, evidence, condiciones, hitos) and must say what changed. Each field says
 * «Ahora: …» when it differs from the agreed terms. Nothing is sent from here: «Proponer renegociación» hands the
 * act's payload to the page, which sends it with the view it last read. The only request below is the person search
 * of the committed «Quién lo aporta» field. On a phone the window fills the screen.
 */

export interface RenegociarPromesaProps {
  open: boolean;
  /** The diseño, for the person search of «Quién lo aporta». */
  disenoId: string;
  /** The promesa's year: dates and months must fall in it. */
  year: number;
  contraparteName: string | null;
  /** The agreed terms the proposal starts from. */
  vigentes: TerminosVigentes;
  busy: boolean;
  /** The route's refusal, shown inside the window. */
  error: string | null;
  onClose: () => void;
  onProponer: (payload: RenegociarPayload) => void;
  /**
   * Set when the view the page read last no longer offers «Renegociar» while this window is open: the window stays
   * with what was typed, «Proponer» is disabled and this sentence shows inside it (an empty sentence disables only).
   */
  noDisponible?: string | null;
}

function Antes({ changed, children, testId }: { changed: boolean; children: React.ReactNode; testId: string }) {
  if (!changed) return <span data-testid={testId}>{T.SIN_CAMBIOS}</span>;
  return (
    <span data-testid={testId}>
      {`${T.AHORA} `}
      <s>{children}</s>
    </span>
  );
}

export default function RenegociarPromesa(props: RenegociarPromesaProps) {
  const { open, vigentes, year, busy } = props;
  const noDisponible = props.noDisponible ?? null;
  const cerrado = noDisponible !== null;
  const [draft, setDraft] = useState<RenegDraft>(() => borradorDesde(vigentes));
  const [tried, setTried] = useState(false);
  const rechazo = useRechazoEnVista(props.error);

  useEffect(() => {
    if (open) {
      setDraft(borradorDesde(vigentes));
      setTried(false);
    }
    // The draft starts again each time the window opens, from the terms read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const issues = useMemo(() => problemas(draft, vigentes, year), [draft, vigentes, year]);
  const diff = useMemo(() => cambios(draft, vigentes), [draft, vigentes]);
  const show = (message: string | undefined) => (tried ? message : undefined);
  const set = (patch: Partial<RenegDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setHito = (id: string, patch: Partial<RenegHito>) =>
    setDraft((d) => ({ ...d, hitos: d.hitos.map((h) => (h.localId === id ? { ...h, ...patch } : h)) }));

  const proponer = () => {
    if (cerrado) return;
    setTried(true);
    if (hayProblemas(issues)) {
      rechazo.avisar();
      return;
    }
    props.onProponer(payloadDe(draft, vigentes));
  };

  const niveles = LEVELS.filter((l) => l >= 1 && (vigentes.nivel_partida === null || l > vigentes.nivel_partida));
  const vigenteHito = (key: string | null) => (key ? vigentes.hitos.find((h) => h.hito_key === key) : undefined);
  const vigenteCondicion = (key: string | null) => (key ? vigentes.condiciones.find((c) => c.condicion_key === key) : undefined);

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) props.onClose();
      }}
      eyebrow={T.RENEGOCIAR_EYEBROW}
      title={T.RENEGOCIAR_TITULO}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="renegociar-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={props.onClose} disabled={busy} data-testid="renegociar-cancelar">
            {T.CANCELAR}
          </Button>
          <Button variant="primary" onClick={proponer} loading={busy} disabled={cerrado} data-testid="renegociar-proponer">
            {T.PROPONER_RENEGOCIACION}
          </Button>
        </>
      }
    >
      <div className="space-y-5" ref={rechazo.ref}>
        <div className="space-y-1 text-gray-700">
          <p data-testid="renegociar-intro">{T.renegociarIntro(props.contraparteName)}</p>
          <p className="text-sm text-gray-600">{T.RENEGOCIAR_INTRO_CONDICIONES}</p>
        </div>

        {!cerrado && <Guia id="g13" />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={T.LABEL_FECHA_NUEVA}
            required
            error={show(issues.fecha)}
            help={
              <Antes changed={diff.fecha} testId="renegociar-fecha-antes">
                {T.diaTexto(vigentes.fecha) ?? '—'}
              </Antes>
            }
          >
            <Input
              type="date"
              min={`${year}-01-01`}
              max={`${year}-12-31`}
              value={draft.fecha}
              onChange={(e) => set({ fecha: e.target.value })}
              data-testid="renegociar-fecha"
            />
          </Field>
          <Field
            label={T.LABEL_NIVEL}
            required
            error={show(issues.nivel)}
            help={
              <Antes changed={diff.nivel} testId="renegociar-nivel-antes">
                {T.nivelTexto(vigentes.nivel_prometido)}
              </Antes>
            }
          >
            <Select
              value={draft.nivelPrometido === null ? '' : String(draft.nivelPrometido)}
              onChange={(e) => set({ nivelPrometido: e.target.value === '' ? null : (Number(e.target.value) as Level) })}
              data-testid="renegociar-nivel"
            >
              <option value="">{T.NIVEL_ELIGE}</option>
              {niveles.map((l) => (
                <option key={l} value={String(l)}>
                  {levelName(l)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {draft.nivelPrometido !== null ? (
          <p className="-mt-2" data-testid="renegociar-nivel-marca">
            <NivelMarca nivel={draft.nivelPrometido} nombre={levelName(draft.nivelPrometido) ?? undefined} />
          </p>
        ) : null}

        <Field
          label={T.LABEL_EVIDENCIA}
          required
          error={show(issues.evidencia)}
          help={
            <Antes changed={diff.evidencia} testId="renegociar-evidencia-antes">
              {vigentes.evidencia ?? '—'}
            </Antes>
          }
        >
          <Textarea
            rows={3}
            maxLength={EVIDENCIA_MAX}
            value={draft.evidencia}
            onChange={(e) => set({ evidencia: e.target.value })}
            data-testid="renegociar-evidencia"
          />
        </Field>

        <section aria-labelledby="renegociar-condiciones-titulo" className="space-y-3" data-testid="renegociar-condiciones">
          <h3 id="renegociar-condiciones-titulo" className="text-sm font-semibold text-gray-900">
            {T.LABEL_CONDICIONES}
          </h3>
          {draft.condiciones.length > 0 ? (
            <ul className="space-y-3">
              {draft.condiciones.map((c, i) => {
                const change = cambioCondicion(c, vigentes);
                const old = vigenteCondicion(c.key);
                const issue = show(issues.condiciones[c.localId]);
                const n = ` (${T.CONDICION_N(i + 1).toLowerCase()})`;
                return (
                  <li key={c.localId} className="rounded-lg border border-gray-200 p-3" data-testid="renegociar-condicion">
                    <div className="flex items-start gap-2">
                      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                        <Field label={<>{T.LABEL_NECESITO}<span className="sr-only">{n}</span></>}>
                          <Input
                            value={c.texto}
                            maxLength={CONDICION_MAX}
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                condiciones: d.condiciones.map((x) => (x.localId === c.localId ? { ...x, texto: e.target.value } : x)),
                              }))
                            }
                            data-testid="renegociar-condicion-texto"
                          />
                        </Field>
                        <PersonaCondicion
                          disenoId={props.disenoId}
                          value={c.provider}
                          onChange={(person) =>
                            setDraft((d) => ({
                              ...d,
                              condiciones: d.condiciones.map((x) => (x.localId === c.localId ? { ...x, provider: person } : x)),
                            }))
                          }
                          label={<>{T.LABEL_APORTA}<span className="sr-only">{n}</span></>}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="quiet"
                        iconOnly
                        aria-label={`${T.QUITAR_CONDICION} ${i + 1}`}
                        onClick={() => setDraft((d) => ({ ...d, condiciones: d.condiciones.filter((x) => x.localId !== c.localId) }))}
                        data-testid="renegociar-condicion-quitar"
                      >
                        <X aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>
                    {change ? (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-700" data-testid="renegociar-condicion-cambio">
                        <Badge tone="info">{change === 'nueva' ? T.NUEVA : T.CAMBIO}</Badge>
                        {old && change === 'cambiada' ? (
                          <span>
                            {`${T.AHORA} `}
                            <s>{`${old.texto} · ${old.provider_name ?? T.SIN_PERSONA}`}</s>
                          </span>
                        ) : null}
                        <span>{c.provider ? T.SE_PREGUNTARA(c.provider.name) : T.SE_PREGUNTARA_SIN_NOMBRE}</span>
                      </p>
                    ) : null}
                    {issue ? (
                      <p className="mt-2 text-sm text-red-600" data-rechazo data-testid="renegociar-condicion-problema">
                        {issue}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {diff.condicionesQuitadas.map((c) => (
            <p key={c.condicion_key} className="text-sm text-gray-600" data-testid="renegociar-condicion-quitada">
              {`${T.SE_QUITA}: `}
              <s>{c.texto}</s>
            </p>
          ))}
          {draft.condiciones.length < CONDICIONES_MAX ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDraft((d) => ({ ...d, condiciones: [...d.condiciones, condicionNueva()] }))}
              data-testid="renegociar-condicion-agregar"
            >
              {`+ ${T.AGREGAR_CONDICION}`}
            </Button>
          ) : null}
        </section>

        <section aria-labelledby="renegociar-hitos-titulo" className="space-y-3" data-testid="renegociar-hitos">
          <h3 id="renegociar-hitos-titulo" className="text-sm font-semibold text-gray-900">
            {T.LABEL_HITOS}
          </h3>
          <ol className="space-y-3">
            {draft.hitos.map((h, i) => {
              const old = vigenteHito(h.key);
              const change = cambioHito(h, vigentes);
              const issue = show(issues.hitos[h.localId]);
              const n = ` (${T.HITO_N(i + 1).toLowerCase()})`;
              return (
                <li key={h.localId} className="rounded-lg border border-gray-200 p-3" data-testid="renegociar-hito">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-gray-900">
                      {T.HITO_N(i + 1)}
                      {h.fijo ? ` · ${h.nombre}` : ''}
                    </h4>
                    <span className="flex items-center gap-2">
                      {change ? <Badge tone="info">{change === 'nuevo' ? T.NUEVO : T.CAMBIO}</Badge> : null}
                      {!h.fijo ? (
                        <Button
                          size="sm"
                          variant="quiet"
                          iconOnly
                          aria-label={`${T.QUITAR_HITO} ${i + 1}`}
                          onClick={() => setDraft((d) => ({ ...d, hitos: d.hitos.filter((x) => x.localId !== h.localId) }))}
                          data-testid="renegociar-hito-quitar"
                        >
                          <X aria-hidden="true" className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </span>
                  </div>
                  {h.fijo ? (
                    <p className="text-sm text-gray-600" data-testid="renegociar-hito-fijo">
                      {`${T.hitoTramo(h.mesInicio, h.fechaFin)}. ${T.HITO_CERRADO_FIJO}`}
                    </p>
                  ) : (
                    <div className="grid gap-3">
                      <Field label={<>{T.LABEL_HITO_NOMBRE}<span className="sr-only">{` ${i + 1}`}</span></>}>
                        <Input
                          value={h.nombre}
                          maxLength={HITO_NOMBRE_MAX}
                          onChange={(e) => setHito(h.localId, { nombre: e.target.value })}
                          data-testid="renegociar-hito-nombre"
                        />
                      </Field>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field
                          label={<>{T.LABEL_DESDE}<span className="sr-only">{n}</span></>}
                          help={
                            old ? (
                              <Antes changed={(old.mes_inicio ?? '').slice(0, 7) !== h.mesInicio} testId="renegociar-hito-desde-antes">
                                {T.mesTexto(old.mes_inicio) ?? '—'}
                              </Antes>
                            ) : undefined
                          }
                        >
                          <Input
                            type="month"
                            min={`${year}-01`}
                            max={`${year}-12`}
                            value={h.mesInicio}
                            onChange={(e) => setHito(h.localId, { mesInicio: e.target.value })}
                            data-testid="renegociar-hito-desde"
                          />
                        </Field>
                        <Field
                          label={<>{T.LABEL_HASTA}<span className="sr-only">{n}</span></>}
                          help={
                            old ? (
                              <Antes changed={(old.fecha_fin ?? '') !== h.fechaFin} testId="renegociar-hito-hasta-antes">
                                {T.diaTexto(old.fecha_fin) ?? '—'}
                              </Antes>
                            ) : undefined
                          }
                        >
                          <Input
                            type="date"
                            min={`${year}-01-01`}
                            max={`${year}-12-31`}
                            value={h.fechaFin}
                            onChange={(e) => setHito(h.localId, { fechaFin: e.target.value })}
                            data-testid="renegociar-hito-hasta"
                          />
                        </Field>
                      </div>
                      <Field label={<>{T.LABEL_HITO_EVIDENCIA}<span className="sr-only">{n}</span></>}>
                        <Input
                          value={h.evidencia}
                          maxLength={HITO_EVIDENCIA_MAX}
                          onChange={(e) => setHito(h.localId, { evidencia: e.target.value })}
                          data-testid="renegociar-hito-evidencia"
                        />
                      </Field>
                    </div>
                  )}
                  {issue ? (
                    <p className="mt-2 text-sm text-red-600" data-rechazo data-testid="renegociar-hito-problema">
                      {issue}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {diff.hitosQuitados.map((h) => (
            <p key={h.hito_key} className="text-sm text-gray-600" data-testid="renegociar-hito-quitado">
              {`${T.SE_QUITA}: `}
              <s>{h.nombre ?? ''}</s>
            </p>
          ))}
          {tried && issues.hitosNinguno ? (
            <p className="text-sm text-red-600" data-rechazo data-testid="renegociar-hitos-ninguno">
              {issues.hitosNinguno}
            </p>
          ) : null}
          {draft.hitos.length < HITOS_MAX ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDraft((d) => ({ ...d, hitos: [...d.hitos, hitoNuevo()] }))}
              data-testid="renegociar-hito-agregar"
            >
              {`+ ${T.AGREGAR_HITO}`}
            </Button>
          ) : null}
        </section>

        <Field label={T.LABEL_MOTIVO} required help={T.motivoAyuda(props.contraparteName)} error={show(issues.motivo)}>
          <Textarea
            rows={4}
            value={draft.motivo}
            maxLength={MOTIVO_MAX}
            onChange={(e) => set({ motivo: e.target.value })}
            data-testid="renegociar-motivo"
          />
        </Field>

        {tried && issues.sinCambios ? (
          <Notice tone="warning" data-rechazo data-testid="renegociar-sin-cambios">
            {issues.sinCambios}
          </Notice>
        ) : null}
        {tried && hayProblemas(issues) && !issues.sinCambios ? (
          <Notice tone="warning" data-testid="renegociar-revisa">
            {T.REVISA_MARCADO}
          </Notice>
        ) : null}
        {props.error ? (
          <Notice tone="error" data-testid="renegociar-error">
            {props.error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="renegociar-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}
