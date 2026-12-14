import React, { useId, useState } from 'react';
import { Button, Field, Notice, Textarea } from '../../../ui/kit';
import { Iniciales } from './piezas';
import { MAX_RECONOCIMIENTO_CORTO, RECONOCIMIENTOS, fechaTexto, quedanCaracteres } from './textos';
import type { ReconocimientoView } from './tipos';
import { useRechazoEnVista } from '../rechazo';

/**
 * Diseño 2027, release 4: the reconocimientos under a closed hito or a closed promesa (PRD 8.5; drawn like the
 * reconocimiento on H2 in 06 and 08b, R4-DECISIONS doubt 12), and the short form to add one (280 characters, with the
 * author's name, which the server writes). The form is drawn only when the page says the view's `puede_reconocer`
 * allows it for this hito or this promesa. Nothing is drawn when there is nothing to read and nothing to add.
 */

export interface ReconocimientosProps {
  /** The view's `reconocimientos[]` (all of them; this list keeps those of `hitoKey`). */
  reconocimientos: ReconocimientoView[];
  /** The hito's key, or null for the promesa. */
  hitoKey: string | null;
  /** From `puede_reconocer`: `promesa`, or `hito_keys` includes this hito. */
  puede: boolean;
  busy: boolean;
  /** The route's refusal. */
  error: string | null;
  /** Hands the text to the page; when it returns (or resolves to) true the field is emptied. */
  onAdd: (texto: string, hitoKey: string | null) => boolean | void | Promise<boolean | void>;
  /** The heading's level inside the page. Default h3. */
  headingAs?: 'h2' | 'h3' | 'h4';
}

export function Reconocimientos({ reconocimientos, hitoKey, puede, busy, error, onAdd, headingAs = 'h3' }: ReconocimientosProps) {
  const [texto, setTexto] = useState('');
  const [missing, setMissing] = useState(false);
  const rechazo = useRechazoEnVista(error);
  const tituloId = useId();
  const list = (Array.isArray(reconocimientos) ? reconocimientos : []).filter((r) => (r.hito_key ?? null) === hitoKey);
  if (list.length === 0 && !puede) return null;
  const Heading = headingAs;

  const add = async () => {
    const t = texto.trim();
    if (t === '') {
      setMissing(true);
      rechazo.avisar();
      return;
    }
    const done = await onAdd(t, hitoKey);
    if (done === true) setTexto('');
  };

  return (
    <section aria-labelledby={tituloId} className="space-y-2" data-testid="reconocimientos" data-hito-key={hitoKey ?? ''}>
      <Heading id={tituloId} className="text-xs font-semibold uppercase tracking-wide text-gray-700">
        {RECONOCIMIENTOS.titulo}
      </Heading>
      {list.length > 0 ? (
        <ul className="space-y-2">
          {list.map((r) => (
            <li
              key={r.reconocimiento_id}
              className="space-y-1 border-l-4 border-gray-900 bg-gray-50 p-3 text-sm"
              data-testid="reconocimiento"
            >
              <p className="flex flex-wrap items-center gap-2 text-gray-600">
                <Iniciales name={r.author_name} />
                <span className="font-semibold text-gray-900">{r.mine ? RECONOCIMIENTOS.tuyo : r.author_name}</span>
                {fechaTexto(r.created_at) ? <span>{`· ${fechaTexto(r.created_at)}`}</span> : null}
              </p>
              <p className="whitespace-pre-line break-words text-gray-800">{`«${r.texto}»`}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {puede ? (
        <div className="space-y-2" ref={rechazo.ref} data-testid="reconocimiento-form">
          <Field
            label={RECONOCIMIENTOS.campo}
            help={`${RECONOCIMIENTOS.ayuda} ${quedanCaracteres(texto.length, MAX_RECONOCIMIENTO_CORTO)}`}
            error={missing ? RECONOCIMIENTOS.requerido : undefined}
          >
            <Textarea
              rows={2}
              value={texto}
              maxLength={MAX_RECONOCIMIENTO_CORTO}
              disabled={busy}
              onChange={(event) => {
                setTexto(event.target.value);
                if (event.target.value.trim() !== '') setMissing(false);
              }}
              data-testid="reconocimiento-campo"
            />
          </Field>
          <Button variant="outline" size="sm" loading={busy} onClick={add} data-testid="reconocimiento-dejar">
            {RECONOCIMIENTOS.boton}
          </Button>
          {error ? (
            <Notice tone="error" data-testid="reconocimiento-error">
              {error}
            </Notice>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export default Reconocimientos;
