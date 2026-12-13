import React, { useState } from 'react';
import { Button, Field, Input } from '../../../ui/kit';
import { T, enlaceTexto, type EnlaceFila } from './textos';
import type { SeguimientoEnlace, SeguimientoRespuesta } from './tipos';

/**
 * Diseño 2027, release 4: the links of a declaration or an avance. `EnlacesLista` shows them (each opens in a new
 * tab, its name or else its address); `EnlacesEditor` lets the person type them, one row per link, with «Agregar
 * enlace» and a named «Quitar» per row. `useEnvio` is the small state every window of these screens shares: busy
 * while the page sends the act, the page's refusal, and the general failure when the callback throws.
 */

export function EnlacesLista({ links, testId }: { links: SeguimientoEnlace[] | null | undefined; testId?: string }) {
  if (!links || links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" data-testid={testId}>
      {links.map((link, i) => (
        <li key={`${link.url}-${i}`} className="min-w-0">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-words text-sm font-semibold text-gray-900 underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
          >
            <span aria-hidden="true">↗ </span>
            {enlaceTexto(link)}
          </a>
        </li>
      ))}
    </ul>
  );
}

export interface EnlacesEditorProps {
  filas: EnlaceFila[];
  onChange: (filas: EnlaceFila[]) => void;
  /** The row a validation error points at, and the error itself. */
  filaError: number | null;
  error: string | null;
  disabled?: boolean;
  testId: string;
}

export const FILA_VACIA: EnlaceFila = { url: '', label: '' };

export function EnlacesEditor({ filas, onChange, filaError, error, disabled, testId }: EnlacesEditorProps) {
  const set = (i: number, patch: Partial<EnlaceFila>) => onChange(filas.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-3" data-testid={testId}>
      {filas.map((fila, i) => (
        <div key={i} className="grid gap-2 rounded-lg border border-gray-200 p-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto] sm:items-start">
          <Field
            label={`${T.direccion} ${i + 1}`}
            help={T.direccionAyuda}
            error={filaError === i ? error ?? undefined : undefined}
          >
            <Input
              type="url"
              inputMode="url"
              value={fila.url}
              maxLength={2000}
              placeholder="https://"
              disabled={disabled}
              onChange={(e) => set(i, { url: e.target.value })}
              data-testid={`${testId}-url-${i}`}
            />
          </Field>
          <Field label={`${T.nombreEnlace} ${i + 1}`} help={T.nombreEnlaceAyuda}>
            <Input
              value={fila.label}
              maxLength={200}
              disabled={disabled}
              onChange={(e) => set(i, { label: e.target.value })}
              data-testid={`${testId}-label-${i}`}
            />
          </Field>
          <div className="sm:pt-6">
            <Button
              variant="quiet"
              size="sm"
              disabled={disabled}
              onClick={() => onChange(filas.length > 1 ? filas.filter((_, j) => j !== i) : [FILA_VACIA])}
              aria-label={`Quitar el enlace ${i + 1}`}
              data-testid={`${testId}-quitar-${i}`}
            >
              Quitar
            </Button>
          </div>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || filas.length >= 20}
        onClick={() => onChange([...filas, FILA_VACIA])}
        data-testid={`${testId}-agregar`}
      >
        {T.agregarEnlace}
      </Button>
    </div>
  );
}

/** Busy while the page acts; the page's sentence or the general failure. `enviar` answers whether it was done. */
export function useEnvio() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviar = async (accion: () => SeguimientoRespuesta): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const refusal = await accion();
      if (refusal) {
        setError(refusal);
        return false;
      }
      return true;
    } catch {
      setError(T.failed);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, enviar };
}
