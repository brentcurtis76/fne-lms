import React, { useEffect, useState } from 'react';
import { Button, Dialog, Field, Notice, Textarea } from '../../../ui/kit';
import { EnlacesEditor, FILA_VACIA, useEnvio } from './Enlaces';
import {
  T,
  declararAviso,
  devolverAviso,
  hitoNumero,
  reconocimientoAyuda,
  validarEnlaces,
  type EnlaceFila,
} from './textos';
import type {
  DeclararHitoDatos,
  DevolverHitoDatos,
  SatisfaccionHitoDatos,
  SeguimientoHito,
  SeguimientoRespuesta,
} from './tipos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the three pop-ups of a hito's small cycle (PRD 8.3; contract section 3 rows 26 and 27).
 * - «Declarar cumplimiento del hito» (the person a cargo): what was done (required), at least one link to the
 *   evidence, and, optionally, the people who made it possible.
 * - «Declarar satisfacción» (the contraparte): the reconocimiento (required). The hito becomes «Cerrado».
 * - «Devolver con un comentario» (the contraparte): the comment (required). A return is not a refusal.
 * Nothing is sent while a required field is empty; the field says why. The window hands the act's body keys to
 * the page; it closes when the page answers null and shows the page's sentence otherwise. A phone gets the kit's
 * bottom sheet (new look) or a full-height window.
 */

interface BaseProps {
  open: boolean;
  /** The hito, and its number in the promesa's list (1-based). */
  hito: SeguimientoHito | null;
  numero: number;
  onClose: () => void;
  /**
   * Set when the view the page read last no longer offers this act for this hito (or no longer has the hito) while
   * the window is open: it stays with what was typed, the send button is disabled and this sentence shows inside it
   * (an empty sentence disables only).
   */
  noDisponible?: string | null;
}

function NoDisponible({ text, testId }: { text: string | null; testId: string }) {
  return text ? (
    <Notice tone="error" data-testid={`${testId}-no-disponible`}>
      {text}
    </Notice>
  ) : null;
}

function Pie({
  busy,
  cerrado = false,
  onClose,
  onConfirm,
  confirmLabel,
  testId,
}: {
  busy: boolean;
  cerrado?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  testId: string;
}) {
  return (
    <>
      <Button variant="outline" onClick={onClose} disabled={busy} data-testid={`${testId}-cancelar`}>
        {T.cancelar}
      </Button>
      <Button variant="confirm" onClick={onConfirm} loading={busy} disabled={cerrado} data-testid={`${testId}-confirmar`}>
        {confirmLabel}
      </Button>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------

export interface DeclararHitoDialogoProps extends BaseProps {
  /** The contraparte's name, for the sentence that says who is told. */
  contraparteName: string | null;
  onConfirm: (datos: DeclararHitoDatos) => SeguimientoRespuesta;
}

export function DeclararHitoDialogo({ open, hito, numero, contraparteName, onClose, onConfirm, noDisponible = null }: DeclararHitoDialogoProps) {
  const cerrado = noDisponible !== null;
  const [note, setNote] = useState('');
  const [people, setPeople] = useState('');
  const [filas, setFilas] = useState<EnlaceFila[]>([FILA_VACIA]);
  const [noteMissing, setNoteMissing] = useState(false);
  const [linkError, setLinkError] = useState<{ error: string; fila: number | null } | null>(null);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista();

  useEffect(() => {
    if (open) {
      setNote('');
      setPeople('');
      setFilas([FILA_VACIA]);
      setNoteMissing(false);
      setLinkError(null);
      envio.setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hito?.hito_key]);

  const close = () => {
    if (!envio.busy) onClose();
  };

  const confirm = async () => {
    if (!hito || cerrado) return;
    const text = note.trim();
    const checked = validarEnlaces(filas, true);
    setNoteMissing(text === '');
    setLinkError(checked.error ? { error: checked.error, fila: checked.fila } : null);
    if (text === '' || checked.error) {
      rechazo.avisar();
      return;
    }
    const datos: DeclararHitoDatos = { hitoKey: hito.hito_key, note: text, links: checked.links };
    const named = people.trim();
    if (named !== '') datos.peopleNamed = named;
    if (await envio.enviar(() => onConfirm(datos))) onClose();
    else rechazo.avisar();
  };

  return (
    <Dialog
      open={open && hito !== null}
      onClose={close}
      eyebrow={hitoNumero(numero)}
      title={T.declararHito}
      description={hito?.nombre ?? T.sinNombre}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="declarar-hito-dialogo"
      footer={<Pie busy={envio.busy} cerrado={cerrado} onClose={close} onConfirm={confirm} confirmLabel={T.declararHitoBoton} testId="declarar-hito" />}
    >
      <div className="space-y-4" ref={rechazo.ref}>
        <Field label={T.queSeHizo} required help={T.queSeHizoAyuda} error={noteMissing ? T.noteRequired : undefined}>
          <Textarea
            rows={4}
            value={note}
            maxLength={4000}
            disabled={envio.busy}
            onChange={(e) => {
              setNote(e.target.value);
              if (e.target.value.trim() !== '') setNoteMissing(false);
            }}
            data-testid="declarar-hito-nota"
          />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-gray-900">
            {T.evidencia}
            <span aria-hidden="true" className="text-red-600">
              {' *'}
            </span>
          </legend>
          <p className="text-sm text-gray-600">{T.evidenciaAyuda}</p>
          <EnlacesEditor
            filas={filas}
            onChange={(next) => {
              setFilas(next);
              setLinkError(null);
            }}
            filaError={linkError?.fila ?? null}
            error={linkError?.error ?? null}
            disabled={envio.busy}
            testId="declarar-hito-enlaces"
          />
          {linkError && linkError.fila === null ? (
            <p className="text-sm text-red-600" role="alert" data-testid="declarar-hito-enlaces-error">
              {linkError.error}
            </p>
          ) : null}
        </fieldset>
        <Field label={T.personas} help={T.personasAyuda}>
          <Textarea
            rows={2}
            value={people}
            maxLength={1000}
            disabled={envio.busy}
            onChange={(e) => setPeople(e.target.value)}
            data-testid="declarar-hito-personas"
          />
        </Field>
        <Notice tone="neutral">{declararAviso(contraparteName)}</Notice>
        {envio.error ? (
          <Notice tone="error" data-testid="declarar-hito-error">
            {envio.error}
          </Notice>
        ) : null}
        <NoDisponible text={noDisponible} testId="declarar-hito" />
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------------------------

export interface SatisfaccionHitoDialogoProps extends BaseProps {
  /** The name of the person a cargo, for the help under the field. */
  realizadorName: string | null;
  onConfirm: (datos: SatisfaccionHitoDatos) => SeguimientoRespuesta;
}

export function SatisfaccionHitoDialogo({ open, hito, numero, realizadorName, onClose, onConfirm, noDisponible = null }: SatisfaccionHitoDialogoProps) {
  const cerrado = noDisponible !== null;
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista();

  useEffect(() => {
    if (open) {
      setText('');
      setMissing(false);
      envio.setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hito?.hito_key]);

  const close = () => {
    if (!envio.busy) onClose();
  };

  const confirm = async () => {
    if (!hito || cerrado) return;
    const value = text.trim();
    if (value === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    if (await envio.enviar(() => onConfirm({ hitoKey: hito.hito_key, reconocimiento: value }))) onClose();
    else rechazo.avisar();
  };

  return (
    <Dialog
      open={open && hito !== null}
      onClose={close}
      eyebrow={hitoNumero(numero)}
      title={T.satisfaccion}
      description={hito?.nombre ?? T.sinNombre}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="satisfaccion-hito-dialogo"
      footer={<Pie busy={envio.busy} cerrado={cerrado} onClose={close} onConfirm={confirm} confirmLabel={T.satisfaccion} testId="satisfaccion-hito" />}
    >
      <div className="space-y-4" ref={rechazo.ref}>
        <Field
          label={T.reconocimiento}
          required
          help={reconocimientoAyuda(realizadorName)}
          error={missing ? T.reconocimientoRequired : undefined}
        >
          <Textarea
            rows={4}
            value={text}
            maxLength={2000}
            disabled={envio.busy}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="satisfaccion-hito-texto"
          />
        </Field>
        {envio.error ? (
          <Notice tone="error" data-testid="satisfaccion-hito-error">
            {envio.error}
          </Notice>
        ) : null}
        <NoDisponible text={noDisponible} testId="satisfaccion-hito" />
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------------------------

export interface DevolverHitoDialogoProps extends BaseProps {
  realizadorName: string | null;
  onConfirm: (datos: DevolverHitoDatos) => SeguimientoRespuesta;
}

export function DevolverHitoDialogo({ open, hito, numero, realizadorName, onClose, onConfirm, noDisponible = null }: DevolverHitoDialogoProps) {
  const cerrado = noDisponible !== null;
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista();

  useEffect(() => {
    if (open) {
      setText('');
      setMissing(false);
      envio.setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hito?.hito_key]);

  const close = () => {
    if (!envio.busy) onClose();
  };

  const confirm = async () => {
    if (!hito || cerrado) return;
    const value = text.trim();
    if (value === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    if (await envio.enviar(() => onConfirm({ hitoKey: hito.hito_key, comment: value }))) onClose();
    else rechazo.avisar();
  };

  return (
    <Dialog
      open={open && hito !== null}
      onClose={close}
      eyebrow={hitoNumero(numero)}
      title={T.devolver}
      description={hito?.nombre ?? T.sinNombre}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="devolver-hito-dialogo"
      footer={<Pie busy={envio.busy} cerrado={cerrado} onClose={close} onConfirm={confirm} confirmLabel={T.devolverBoton} testId="devolver-hito" />}
    >
      <div className="space-y-4" ref={rechazo.ref}>
        <Field label={T.comentario} required error={missing ? T.commentRequired : undefined}>
          <Textarea
            rows={4}
            value={text}
            maxLength={2000}
            disabled={envio.busy}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="devolver-hito-comentario"
          />
        </Field>
        <Notice tone="neutral">{devolverAviso(realizadorName)}</Notice>
        {envio.error ? (
          <Notice tone="error" data-testid="devolver-hito-error">
            {envio.error}
          </Notice>
        ) : null}
        <NoDisponible text={noDisponible} testId="devolver-hito" />
      </div>
    </Dialog>
  );
}
