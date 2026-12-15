import Guia from '../guias/Guia';
import React, { useEffect, useState } from 'react';
import { Button, Dialog, Field, Notice, Select, Textarea } from '../../../ui/kit';
import { EnlacesEditor, FILA_VACIA, useEnvio } from './Enlaces';
import { T, avanceAviso, hitoNumero, validarEnlaces, type EnlaceFila } from './textos';
import type { AvanceDatos, SeguimientoHito, SeguimientoRespuesta } from './tipos';
import { VENTANA_TELEFONO, useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the pop-up «Dar cuenta de un avance» (PRD 8.3; contract section 3 row 26 `avance`). What
 * was done (required, up to 4000 characters), what it is about (the whole promesa or one hito) and links (optional).
 * Nothing is sent while the text is empty or a link is wrong; the field says why. The window hands the act's body
 * keys to the page; it closes when the page answers null.
 */

export interface AvanceFormularioProps {
  open: boolean;
  /** The hitos of the agreed terms, for «Sobre». */
  hitos: SeguimientoHito[];
  contraparteName: string | null;
  onClose: () => void;
  onConfirm: (datos: AvanceDatos) => SeguimientoRespuesta;
  /**
   * Set when the view the page read last no longer offers the act while this window is open: the window stays with
   * what was typed, «Dar cuenta» is disabled and this sentence shows inside it (an empty sentence disables only).
   */
  noDisponible?: string | null;
}

export default function AvanceFormulario({ open, hitos, contraparteName, onClose, onConfirm, noDisponible = null }: AvanceFormularioProps) {
  const cerrado = noDisponible !== null;
  const [texto, setTexto] = useState('');
  const [hitoKey, setHitoKey] = useState('');
  const [filas, setFilas] = useState<EnlaceFila[]>([FILA_VACIA]);
  const [missing, setMissing] = useState(false);
  const [linkError, setLinkError] = useState<{ error: string; fila: number | null } | null>(null);
  const envio = useEnvio();
  const rechazo = useRechazoEnVista();

  useEffect(() => {
    if (open) {
      setTexto('');
      setHitoKey('');
      setFilas([FILA_VACIA]);
      setMissing(false);
      setLinkError(null);
      envio.setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    if (!envio.busy) onClose();
  };

  const confirm = async () => {
    if (cerrado) return;
    const value = texto.trim();
    const checked = validarEnlaces(filas, false);
    setMissing(value === '');
    setLinkError(checked.error ? { error: checked.error, fila: checked.fila } : null);
    if (value === '' || checked.error) {
      rechazo.avisar();
      return;
    }
    const datos: AvanceDatos = { texto: value, links: checked.links, hitoKey: hitoKey === '' ? null : hitoKey };
    if (await envio.enviar(() => onConfirm(datos))) onClose();
    else rechazo.avisar();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={T.darCuenta}
      size="wide"
      className={VENTANA_TELEFONO}
      data-testid="avance-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={envio.busy} data-testid="avance-cancelar">
            {T.cancelar}
          </Button>
          <Button variant="confirm" onClick={confirm} loading={envio.busy} disabled={cerrado} data-testid="avance-confirmar">
            {T.darCuentaBoton}
          </Button>
        </>
      }
    >
      <div className="space-y-4" ref={rechazo.ref}>
        {!cerrado && <Guia id="g11" />}
        <Field label={T.queAvanzaste} required error={missing ? T.textoRequired : undefined}>
          <Textarea
            rows={5}
            value={texto}
            maxLength={4000}
            disabled={envio.busy}
            onChange={(e) => {
              setTexto(e.target.value);
              if (e.target.value.trim() !== '') setMissing(false);
            }}
            data-testid="avance-texto"
          />
        </Field>
        {hitos.length > 0 ? (
          <Field label={T.sobre}>
            <Select value={hitoKey} disabled={envio.busy} onChange={(e) => setHitoKey(e.target.value)} data-testid="avance-sobre">
              <option value="">{T.todaLaPromesa}</option>
              {hitos.map((h, i) => (
                <option key={h.hito_key} value={h.hito_key}>
                  {`${hitoNumero(i + 1)}: ${h.nombre ?? T.sinNombre}`}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-gray-900">{T.enlaces}</legend>
          <p className="text-sm text-gray-600">{T.enlacesAvanceAyuda}</p>
          <EnlacesEditor
            filas={filas}
            onChange={(next) => {
              setFilas(next);
              setLinkError(null);
            }}
            filaError={linkError?.fila ?? null}
            error={linkError?.error ?? null}
            disabled={envio.busy}
            testId="avance-enlaces"
          />
          {linkError && linkError.fila === null ? (
            <p className="text-sm text-red-600" role="alert">
              {linkError.error}
            </p>
          ) : null}
        </fieldset>
        <Notice tone="neutral">{avanceAviso(contraparteName)}</Notice>
        {envio.error ? (
          <Notice tone="error" data-testid="avance-error">
            {envio.error}
          </Notice>
        ) : null}
        {noDisponible ? (
          <Notice tone="error" data-testid="avance-no-disponible">
            {noDisponible}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}
