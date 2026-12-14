import React from 'react';
import { Button, Input } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { levelMark } from '../../../../lib/diseno/shared';
import { CIERRE, ENLACES, MAX_LABEL, enlaceFilaNombre, enlaceTexto, enlacesValidos, iniciales } from './textos';
import type { CierreEnlace } from './tipos';

/**
 * Diseño 2027, release 4: small pieces shared by the closing screens: a level with its mark and its name (never by
 * colour alone), a list of links that opens each in a new tab, the round initials beside a name, and the editor of
 * a list of links (address plus a line saying what it is).
 */

export function NivelConMarca({ nivel, testId }: { nivel: unknown; testId?: string }) {
  const mark = levelMark(nivel);
  if (!mark) {
    return (
      <span data-testid={testId} className="text-sm text-gray-600">
        {CIERRE.sinNivel}
      </span>
    );
  }
  return (
    <span data-testid={testId} data-nivel={mark.level} title={mark.label}>
      <NivelMarca nivel={mark.level} nombre={mark.name} />
    </span>
  );
}

export function Iniciales({ name }: { name: string | null | undefined }) {
  const text = iniciales(name);
  if (!text) return null;
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand_primary text-xs font-semibold text-white"
    >
      {text}
    </span>
  );
}

export function EnlacesLista({ links, label, testId }: { links: CierreEnlace[] | null | undefined; label: string; testId?: string }) {
  const list = enlacesValidos(links);
  if (list.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1" data-testid={testId}>
      {list.map((link, i) => (
        <li key={`${link.url}-${i}`} className="min-w-0">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-words text-sm font-semibold underline underline-offset-2"
          >
            {enlaceTexto(link)}
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** One row of the editor. */
export interface EnlaceFila {
  url: string;
  label: string;
}

export interface EnlaceFilaError {
  url?: string;
  label?: string;
}

export function EnlacesEditor({
  nombre,
  filas,
  errores,
  max,
  disabled,
  onChange,
  testId,
}: {
  /** The list's name, read before each row («Evidencia, enlace 2»). */
  nombre: string;
  filas: EnlaceFila[];
  errores: EnlaceFilaError[];
  max: number;
  disabled?: boolean;
  onChange: (filas: EnlaceFila[]) => void;
  testId: string;
}) {
  const set = (i: number, patch: Partial<EnlaceFila>) => onChange(filas.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-3" data-testid={testId}>
      {filas.map((fila, i) => {
        const err = errores[i] ?? {};
        const rowName = enlaceFilaNombre(nombre, i + 1);
        const urlId = `${testId}-url-${i}`;
        const labelId = `${testId}-label-${i}`;
        return (
          <fieldset key={i} className="space-y-2 rounded-md border border-gray-200 p-3" data-testid={`${testId}-fila`}>
            <legend className="sr-only">{rowName}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor={urlId} className="mb-1 block text-xs font-semibold text-gray-700">
                  {ENLACES.direccion}
                </label>
                <Input
                  id={urlId}
                  type="url"
                  inputMode="url"
                  value={fila.url}
                  disabled={disabled}
                  aria-invalid={err.url ? true : undefined}
                  aria-describedby={err.url ? `${urlId}-error` : undefined}
                  onChange={(event) => set(i, { url: event.target.value })}
                  data-testid={`${testId}-url`}
                />
                {err.url ? (
                  <p id={`${urlId}-error`} className="mt-1 text-xs text-red-600">
                    {err.url}
                  </p>
                ) : null}
              </div>
              <div className="min-w-0">
                <label htmlFor={labelId} className="mb-1 block text-xs font-semibold text-gray-700">
                  {ENLACES.label}
                </label>
                <Input
                  id={labelId}
                  value={fila.label}
                  maxLength={MAX_LABEL}
                  disabled={disabled}
                  aria-invalid={err.label ? true : undefined}
                  aria-describedby={err.label ? `${labelId}-error` : undefined}
                  onChange={(event) => set(i, { label: event.target.value })}
                  data-testid={`${testId}-label`}
                />
                {err.label ? (
                  <p id={`${labelId}-error`} className="mt-1 text-xs text-red-600">
                    {err.label}
                  </p>
                ) : null}
              </div>
            </div>
            {filas.length > 1 ? (
              <Button
                variant="quiet"
                size="sm"
                disabled={disabled}
                aria-label={`${ENLACES.quitar}: ${rowName}`}
                onClick={() => onChange(filas.filter((_, j) => j !== i))}
                data-testid={`${testId}-quitar`}
              >
                {ENLACES.quitar}
              </Button>
            ) : null}
          </fieldset>
        );
      })}
      {filas.length < max ? (
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={`${ENLACES.agregar}: ${nombre}`}
          onClick={() => onChange([...filas, { url: '', label: '' }])}
          data-testid={`${testId}-agregar`}
        >
          {ENLACES.agregar}
        </Button>
      ) : null}
    </div>
  );
}
