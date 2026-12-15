import React, { useEffect, useId, useRef, useState } from 'react';
import { CirclePlay, X } from 'lucide-react';
import { guides, type GuideId } from './catalogo';

const OPEN = 'diseno:open-guide';
type Line = { start: number; text: string };

function Player({ id, close }: { id: GuideId; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [failed, setFailed] = useState(false);
  const [missingText, setMissingText] = useState(false);
  const base = '/api/diseno/guias/' + id.slice(1);
  const guide = guides[id];

  // Mounted only on an explicit play click. Timed text is also available without audio.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    // Track load does not bubble. Listen on the element and handle an already loaded track.
    const captions = el.querySelector('track');
    const readLines = () => {
      const cues = Array.from(captions?.track.cues ?? []);
      setLines(cues.map((c) => ({ start: c.startTime, text: (c as VTTCue).text })));
      setMissingText(cues.length === 0);
    };
    const unavailable = () => setMissingText(true);
    if (captions) {
      captions.addEventListener('load', readLines);
      captions.addEventListener('error', unavailable);
      if (captions.track.mode === 'disabled') captions.track.mode = 'hidden';
      if (captions.readyState === captions.LOADED) readLines();
      if (captions.readyState === captions.ERROR) unavailable();
    }
    void el.play()?.catch(() => {
      /* Native controls remain available if playback requires another tap. */
    });
    el.scrollIntoView?.({ block: 'nearest' });
    return () => {
      captions?.removeEventListener('load', readLines);
      captions?.removeEventListener('error', unavailable);
    };
  }, []);

  return (
    <div className="mt-2 w-full max-w-2xl overflow-hidden rounded-lg border border-gray-200 bg-white text-left text-sm normal-case tracking-normal">
      <video
        ref={video}
        className="aspect-video w-full bg-black"
        controls
        playsInline
        aria-label={guide.label}
        onError={() => setFailed(true)}
      >
        <source src={base + '.mp4'} type='video/mp4; codecs="avc1.64001F, mp4a.40.2"' />
        <source src={base + '.webm'} type="video/webm" onError={() => setFailed(true)} />
        <track kind="captions" srcLang="es" label="Español" src={base + '.vtt'} />
      </video>
      {failed && (
        <p role="status" className="p-3">
          No se pudo reproducir la guía. Ciérrala y vuelve a intentarlo.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0 flex-1 font-medium text-gray-700">{guide.practice}</span>
        <button
          type="button"
          onClick={close}
          data-testid={'guia-cerrar-' + id}
          className="min-h-10 font-semibold underline underline-offset-2"
        >
          Cerrar guía
        </button>
      </div>
      <details className="border-t border-gray-200 px-3 py-2">
        <summary className="cursor-pointer py-1 font-semibold" data-testid={'guia-texto-' + id}>
          Leer la transcripción
        </summary>
        {missingText ? (
          <p role="status">No se pudo cargar la transcripción.</p>
        ) : !lines.length ? (
          <p>Cargando…</p>
        ) : (
          <ol className="max-h-56 divide-y divide-gray-200 overflow-auto">
            {lines.map(({ start, text }, i) => (
              <li key={start}>
                <button
                  type="button"
                  className="flex w-full items-baseline gap-3 py-2 text-left hover:underline"
                  data-testid={'guia-frase-' + id + '-' + i}
                  onClick={() => {
                    const el = video.current;
                    if (!el) return;
                    el.currentTime = start;
                    void el.play()?.catch(() => {});
                    el.scrollIntoView?.({ block: 'nearest' });
                  }}
                >
                  <span className="text-xs tabular-nums text-gray-600">
                    0:{String(Math.floor(start)).padStart(2, '0')}
                  </span>
                  {text}
                </button>
              </li>
            ))}
          </ol>
        )}
      </details>
    </div>
  );
}

/** Can live inside a draft, a response card or a dialog. Never submits or replaces its parent form. */
export default function Guia({ id }: { id: GuideId }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const guide = guides[id];
  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    document.addEventListener(OPEN, hide);
    return () => document.removeEventListener(OPEN, hide);
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div className="min-w-0 text-left">
      <button
        type="button"
        ref={trigger}
        data-testid={'guia-' + id}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md px-1 text-left text-sm font-semibold normal-case tracking-normal text-teal-800 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2"
        onClick={() => {
          if (open) return close();
          document.dispatchEvent(new Event(OPEN));
          setOpen(true);
        }}
      >
        {open ? (
          <X className="h-5 w-5 shrink-0" aria-hidden />
        ) : (
          <CirclePlay className="h-5 w-5 shrink-0" aria-hidden />
        )}
        <span>
          <span className="sr-only">{open ? 'Cerrar video. ' : 'Ver video. '}</span>
          {guide.label}
        </span>
        <span className="shrink-0 text-xs font-medium tabular-nums text-gray-600">{guide.duration}</span>
      </button>
      {open && (
        <div id={panel}>
          <Player key={id} id={id} close={close} />
        </div>
      )}
    </div>
  );
}
