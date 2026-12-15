import Guia from '../guias/Guia';
import React, { useEffect, useId, useState } from 'react';
import { Button, Dialog, Field, Notice, Select, Textarea } from '../../../ui/kit';
import { LEVELS, LEVEL_NAMES, isLevel } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import { EnlacesEditor, type EnlaceFila, type EnlaceFilaError } from './piezas';
import {
  CUMPLIMIENTO,
  ENLACES,
  MAX_ENLACES,
  MAX_ENLACES_BYTES,
  MAX_LABEL,
  MAX_TEXTO,
  nivelPrometidoAyuda,
} from './textos';
import type { CumplimientoPayload } from './tipos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: «Declarar cumplimiento» (PRD 8.5; contract row 18). The button, which the page may disable
 * with the reason in words (mock-up 06: «Disponible cuando cierres tus hitos»; whether that guard applies is
 * R4-DECISIONS doubt 12, the page's call), and the pop-up like 09a: level reached, evidence links, material de
 * legado (each link with its line), and the three texts. All are required: without them nothing is handed to the
 * page and each field says why. On a phone the window fills the screen.
 */

export interface BotonDeclararCumplimientoProps {
  onClick: () => void;
  /** When given, the button is disabled and this reason is shown under it and read with it. */
  disabledReason?: string | null;
  /** The page's one yellow button. Default false (06 gives the yellow to «Dar cuenta de un avance»). */
  principal?: boolean;
  busy?: boolean;
}

export function BotonDeclararCumplimiento({ onClick, disabledReason, principal = false, busy = false }: BotonDeclararCumplimientoProps) {
  const reasonId = useId();
  const disabled = Boolean(disabledReason);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant={principal && !disabled ? 'primary' : 'outline'}
        disabled={disabled}
        loading={busy}
        aria-describedby={disabled ? reasonId : undefined}
        onClick={onClick}
        data-testid="acto-declarar-cumplimiento"
      >
        {CUMPLIMIENTO.boton}
      </Button>
      {disabled ? (
        <span id={reasonId} className="text-xs text-gray-600" data-testid="declarar-cumplimiento-motivo">
          {disabledReason}
        </span>
      ) : null}
    </span>
  );
}

export interface DeclararCumplimientoProps {
  open: boolean;
  /** The promised level, shown as a reminder beside the choice. */
  nivelPrometido?: Level | null;
  busy: boolean;
  /** The route's refusal, shown inside the window. */
  error: string | null;
  onClose: () => void;
  onConfirm: (payload: CumplimientoPayload) => void;
  /**
   * Set when the view the page read last no longer offers the act while this window is open: the window stays with
   * what was typed, the send button is disabled and this sentence shows inside it (an empty sentence disables only).
   */
  noDisponible?: string | null;
}

interface Errores {
  nivel?: string;
  evidencia: EnlaceFilaError[];
  evidenciaLista?: string;
  legado: EnlaceFilaError[];
  legadoLista?: string;
  queFunciono?: string;
  queNoFunciono?: string;
  queRecomiendo?: string;
}

const VACIA: EnlaceFila[] = [{ url: '', label: '' }];
const SIN_ERRORES: Errores = { evidencia: [], legado: [] };

function bytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

const HTTPS_URL = /^https:\/\/[^\s/$.?#][^\s]*$/i;

/** Checks one list: rows left wholly empty are dropped; a row with anything in it needs an https address and a line. */
export function validarEnlaces(filas: EnlaceFila[], requeridoTexto: string) {
  const used = filas.filter((f) => f.url.trim() !== '' || f.label.trim() !== '');
  const errores: EnlaceFilaError[] = filas.map((f) => {
    if (f.url.trim() === '' && f.label.trim() === '') return {};
    const e: EnlaceFilaError = {};
    if (!HTTPS_URL.test(f.url.trim())) e.url = ENLACES.urlInvalida;
    if (f.label.trim() === '') e.label = ENLACES.labelRequerido;
    else if (f.label.trim().length > MAX_LABEL) e.label = ENLACES.labelLargo;
    return e;
  });
  const enlaces = used.map((f) => ({ url: f.url.trim(), label: f.label.trim() }));
  let lista: string | undefined;
  if (used.length === 0) lista = requeridoTexto;
  else if (bytes(enlaces) > MAX_ENLACES_BYTES) lista = ENLACES.demasiados;
  const ok = !lista && errores.every((e) => !e.url && !e.label);
  return { ok, enlaces, errores, lista };
}

export function DeclararCumplimiento({ open, nivelPrometido, busy, error, onClose, onConfirm, noDisponible = null }: DeclararCumplimientoProps) {
  const cerrado = noDisponible !== null;
  const [nivel, setNivel] = useState('');
  const [evidencia, setEvidencia] = useState<EnlaceFila[]>(VACIA);
  const [legado, setLegado] = useState<EnlaceFila[]>(VACIA);
  const [queFunciono, setQueFunciono] = useState('');
  const [queNoFunciono, setQueNoFunciono] = useState('');
  const [queRecomiendo, setQueRecomiendo] = useState('');
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const rechazo = useRechazoEnVista(error);

  useEffect(() => {
    if (open) {
      setNivel('');
      setEvidencia(VACIA);
      setLegado(VACIA);
      setQueFunciono('');
      setQueNoFunciono('');
      setQueRecomiendo('');
      setErrores(SIN_ERRORES);
    }
  }, [open]);

  const confirm = () => {
    if (cerrado) return;
    const n = nivel === '' ? null : Number(nivel);
    const ev = validarEnlaces(evidencia, CUMPLIMIENTO.evidenciaRequerida);
    const le = validarEnlaces(legado, CUMPLIMIENTO.legadoRequerido);
    const next: Errores = {
      nivel: isLevel(n) ? undefined : CUMPLIMIENTO.nivelRequerido,
      evidencia: ev.errores,
      evidenciaLista: ev.lista,
      legado: le.errores,
      legadoLista: le.lista,
      queFunciono: queFunciono.trim() ? undefined : CUMPLIMIENTO.textoRequerido,
      queNoFunciono: queNoFunciono.trim() ? undefined : CUMPLIMIENTO.textoRequerido,
      queRecomiendo: queRecomiendo.trim() ? undefined : CUMPLIMIENTO.textoRequerido,
    };
    setErrores(next);
    if (!isLevel(n) || !ev.ok || !le.ok || next.queFunciono || next.queNoFunciono || next.queRecomiendo) {
      rechazo.avisar();
      return;
    }
    onConfirm({
      nivelAlcanzado: n,
      evidenceLinks: ev.enlaces,
      materialLegado: le.enlaces,
      queFunciono: queFunciono.trim(),
      queNoFunciono: queNoFunciono.trim(),
      queRecomiendo: queRecomiendo.trim(),
    });
  };

  const prometido = nivelPrometidoAyuda(nivelPrometido);

  const texto = (
    label: string,
    value: string,
    set: (v: string) => void,
    err: string | undefined,
    key: 'queFunciono' | 'queNoFunciono' | 'queRecomiendo',
    testId: string
  ) => (
    <Field label={label} required error={err}>
      <Textarea
        rows={3}
        value={value}
        maxLength={MAX_TEXTO}
        disabled={busy}
        onChange={(event) => {
          set(event.target.value);
          if (event.target.value.trim() !== '') setErrores((e) => ({ ...e, [key]: undefined }));
        }}
        data-testid={testId}
      />
    </Field>
  );

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      eyebrow={CUMPLIMIENTO.eyebrow}
      title={CUMPLIMIENTO.titulo}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="cumplimiento-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="cumplimiento-cancelar">
            {CUMPLIMIENTO.cancelar}
          </Button>
          <Button variant="primary" onClick={confirm} loading={busy} disabled={cerrado} data-testid="cumplimiento-confirmar">
            {CUMPLIMIENTO.confirmar}
          </Button>
        </>
      }
    >
      <div className="space-y-5" ref={rechazo.ref}>
        <p className="text-gray-700">{CUMPLIMIENTO.intro}</p>
        <Field label={CUMPLIMIENTO.nivel} required help={prometido ?? undefined} error={errores.nivel}>
          <Select
            value={nivel}
            disabled={busy}
            onChange={(event) => {
              setNivel(event.target.value);
              if (event.target.value !== '') setErrores((e) => ({ ...e, nivel: undefined }));
            }}
            data-testid="cumplimiento-nivel"
          >
            <option value="">{CUMPLIMIENTO.nivelElige}</option>
            {LEVELS.map((l) => (
              <option key={l} value={String(l)}>
                {LEVEL_NAMES[l]}
              </option>
            ))}
          </Select>
        </Field>

        {!cerrado && <Guia id="g14" />}
        <Field label={CUMPLIMIENTO.evidencia} required group help={CUMPLIMIENTO.evidenciaAyuda} error={errores.evidenciaLista}>
          <EnlacesEditor
            nombre={CUMPLIMIENTO.evidencia}
            filas={evidencia}
            errores={errores.evidencia}
            max={MAX_ENLACES}
            disabled={busy}
            onChange={setEvidencia}
            testId="cumplimiento-evidencia"
          />
        </Field>

        <Field label={CUMPLIMIENTO.legado} required group help={CUMPLIMIENTO.legadoAyuda} error={errores.legadoLista}>
          <EnlacesEditor
            nombre={CUMPLIMIENTO.legado}
            filas={legado}
            errores={errores.legado}
            max={MAX_ENLACES}
            disabled={busy}
            onChange={setLegado}
            testId="cumplimiento-legado"
          />
        </Field>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-gray-900">{CUMPLIMIENTO.evaluacion}</legend>
          {texto(CUMPLIMIENTO.queFunciono, queFunciono, setQueFunciono, errores.queFunciono, 'queFunciono', 'cumplimiento-que-funciono')}
          {texto(
            CUMPLIMIENTO.queNoFunciono,
            queNoFunciono,
            setQueNoFunciono,
            errores.queNoFunciono,
            'queNoFunciono',
            'cumplimiento-que-no-funciono'
          )}
          {texto(
            CUMPLIMIENTO.queRecomiendo,
            queRecomiendo,
            setQueRecomiendo,
            errores.queRecomiendo,
            'queRecomiendo',
            'cumplimiento-que-recomiendo'
          )}
        </fieldset>

        <Notice tone="neutral">
          {CUMPLIMIENTO.aviso} {CUMPLIMIENTO.avisoLegado}
        </Notice>
        {error ? (
          <Notice tone="error" data-testid="cumplimiento-error">
            {error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="cumplimiento-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}

export default DeclararCumplimiento;
