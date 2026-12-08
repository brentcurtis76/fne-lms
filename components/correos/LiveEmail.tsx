/**
 * Release 8, part 8d2 (scenarios E1 to E7, E9): the real email beside the form. The editor posts what is on the
 * screen (`{subject, previewLine, blocks}` in the stored shape) to the live preview route of part 8d1 a moment
 * after the last change, and shows the HTML the server drew in a sandboxed frame (`srcDoc`, no scripts). Nothing
 * is stored: it works on a new email before the first save.
 *
 *   - About 0.7 s after the last change one request goes out. Every change of the content is a new revision and
 *     cancels everything of the previous one: its wait, its request in flight and its retry timer; an answer or a
 *     retry checks its revision first, so an older email NEVER replaces a newer one (E6, fix round 1). Leaving the
 *     page cancels everything.
 *   - 422: the frame KEEPS the last email that could be drawn and says quietly above it what is missing (the
 *     server's own messages, at most three). 429 or no connection: it keeps the email and tries again later
 *     (after the `Retry-After` the server gives), without an error page. Never blank once an email was drawn.
 *   - `tooLarge`: «Gmail mostrará este correo cortado» with one sentence of help (E7); below the limit nothing.
 *   - A switch shows the email at computer width (600) and phone width (375) (E4); a narrower column shows the
 *     600 px email scaled down to fit, so nothing overflows sideways (E1).
 *   - Release 9, part 9c (L4): the email is drawn before a subject is typed. With no subject the request carries a
 *     stand-in subject (`LIVE_SUBJECT_STAND_IN`), for this preview only (the subject is drawn nowhere but in the
 *     page's title); the missing subject is said quietly above the email. Saving, a test and a send without a
 *     subject are refused by their own routes exactly as before.
 */
import React, { useEffect, useRef, useState } from 'react';
import { GMAIL_CLIP_MESSAGES } from '../../lib/correos/limits';
import type { Block } from '../../lib/correos/types';
import { Notice } from '../ui/kit';

export const LIVE_PREVIEW_URL = '/api/admin/correos/campanas/vista-previa-viva';
/** How long after the last change the request goes out. */
export const LIVE_DELAY_MS = 700;
/** How long to wait before trying again after no connection or a server failure. */
export const LIVE_RETRY_MS = 5000;
/** The longest wait before trying again after a 429, whatever `Retry-After` says. */
export const LIVE_RETRY_MAX_MS = 60_000;
/** At most this many of the server's messages are shown above the email. */
export const LIVE_MAX_MESSAGES = 3;

export const LIVE_WORDS = Object.freeze({
  title: 'El correo',
  noSubject: 'Falta el asunto: escríbelo para poder guardar el correo.',
  /** Beside «Asunto:» over an email drawn before a subject was typed. */
  subjectNotYet: 'todavía sin asunto',
  drawing: 'Preparando el correo…',
  cannotDraw: 'El correo no se puede mostrar todavía:',
  stale: 'El correo de abajo no tiene tus últimos cambios:',
  retrying: 'No se pudo actualizar el correo; se intentará de nuevo en un momento.',
  frame: 'Vista del correo',
  widths: 'Ancho del correo',
  computer: 'Computador',
  phone: 'Teléfono',
  version: 'Versión que se muestra',
  subject: 'Asunto:',
  more: (n: number) => `y ${n} ${n === 1 ? 'cosa más' : 'cosas más'} por revisar.`,
});

export const LIVE_WIDTHS = Object.freeze({ computador: 600, telefono: 375 });
export type LiveWidth = keyof typeof LIVE_WIDTHS;

export interface LivePayload {
  subject: string;
  previewLine: string;
  blocks: Block[];
}

export interface LiveState {
  /** The last email the server could draw (null before the first). */
  html: string | null;
  subject: string;
  tooLarge: boolean;
  /** What the server said is missing or wrong in the latest content (empty when it drew it). */
  problems: string[];
  /** The latest request could not be answered (429, no connection): it will be tried again. */
  retrying: boolean;
}

/** The subject the live request carries while the admin has typed none (the preview only; never saved or sent). */
export const LIVE_SUBJECT_STAND_IN = 'Sin asunto';

const EMPTY: LiveState = { html: null, subject: '', tooLarge: false, problems: [], retrying: false };

function messagesOf(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  const value = body as { error?: unknown; errors?: unknown };
  const list = Array.isArray(value.errors) ? value.errors.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];
  if (list.length > 0) return list;
  return typeof value.error === 'string' && value.error ? [value.error] : [];
}

/**
 * The live email for `payload` (null: nothing to draw). `delayMs` and `retryMs` are for tests.
 */
export function useLiveEmail(payload: LivePayload | null, options: { delayMs?: number; retryMs?: number } = {}): LiveState {
  const delayMs = options.delayMs ?? LIVE_DELAY_MS;
  const retryMs = options.retryMs ?? LIVE_RETRY_MS;
  const [state, setState] = useState<LiveState>(EMPTY);
  const standIn = payload !== null && !payload.subject.trim();
  const key = payload ? JSON.stringify(standIn ? { ...payload, subject: LIVE_SUBJECT_STAND_IN } : payload) : null;
  // The revision of the content: every change of `key` starts a new one and ends the previous one. Everything of a
  // revision (its wait, its request, its retry) checks that it is still the current one before it does anything.
  const revision = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    revision.current += 1;
    const mine = revision.current;
    if (key === null) return undefined;
    const current = () => alive.current && revision.current === mine;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;

    const send = async () => {
      timer = null;
      if (!current()) return;
      const request = typeof AbortController === 'function' ? new AbortController() : null;
      controller = request;
      let status = 0;
      let body: unknown = null;
      let retryAfter: number | null = null;
      try {
        const response = await fetch(LIVE_PREVIEW_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: key,
          ...(request ? { signal: request.signal } : {}),
        });
        status = response.status;
        const header = Number(response.headers?.get?.('Retry-After'));
        body = await response.json().catch(() => null);
        const fromBody = body && typeof body === 'object' ? Number((body as { retryAfter?: unknown }).retryAfter) : NaN;
        retryAfter = Number.isFinite(header) && header > 0 ? header : Number.isFinite(fromBody) && fromBody > 0 ? fromBody : null;
      } catch {
        if (request?.signal.aborted) return; // a newer content or leaving the page: nothing to say
        status = 0;
      }
      // An answer of an older content (or after leaving the page) changes nothing and schedules nothing (E6).
      if (!current()) return;
      if (controller === request) controller = null;
      if (status === 200 && body && typeof body === 'object' && typeof (body as { html?: unknown }).html === 'string') {
        const answer = body as { html: string; subject?: unknown; tooLarge?: unknown };
        // An email drawn with the stand-in subject shows no subject: the admin has not typed one.
        const drawnSubject = standIn || typeof answer.subject !== 'string' ? '' : answer.subject;
        setState({ html: answer.html, subject: drawnSubject, tooLarge: answer.tooLarge === true, problems: [], retrying: false });
        return;
      }
      if (status === 422 || status === 401 || status === 403 || status === 413) {
        const said = messagesOf(body);
        setState((shown) => ({ ...shown, problems: said.length > 0 ? said : ['El correo tiene algo que no se puede mostrar.'], retrying: false }));
        return;
      }
      // 429, no connection, a server failure: keep what is shown and try THIS content again later.
      setState((shown) => ({ ...shown, retrying: true }));
      const wait = status === 429 && retryAfter ? Math.min(retryAfter * 1000, LIVE_RETRY_MAX_MS) : retryMs;
      timer = setTimeout(() => void send(), wait);
    };

    timer = setTimeout(() => void send(), delayMs);
    // A change of the content (or leaving the page) cancels everything of this one: its wait or retry, its request.
    return () => {
      revision.current += 1;
      if (timer) clearTimeout(timer);
      controller?.abort();
    };
  }, [key, standIn, delayMs, retryMs]);

  return state;
}

/** Fits a frame of `width` pixels into its column, scaled down when the column is narrower (release 9: also the picture). */
export function useFitScale(width: number): [React.RefObject<HTMLDivElement>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = box.current;
    if (!element) return undefined;
    const measure = () => {
      const available = element.clientWidth;
      setScale(available > 0 && available < width ? available / width : 1);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return [box, scale];
}

const FRAME_HEIGHT = 820;

export interface LiveEmailPanelProps {
  state: LiveState;
  /** The subject on the screen now (before the first email, an empty one says so). */
  subject: string;
  /** With the A/B test on: which version is shown, and how to change it. */
  version?: { shown: 'A' | 'B'; choose: (version: 'A' | 'B') => void } | null;
}

/** With the A/B test on: the choice of the version shown (the real email's, and release 9's picture's). */
export function VersionChooser({ version }: { version: NonNullable<LiveEmailPanelProps['version']> }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={LIVE_WORDS.version}>
      {(['A', 'B'] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={version.shown === name}
          onClick={() => version.choose(name)}
          className="rounded border border-gray-300 px-3 py-1 text-sm aria-pressed:border-brand_primary aria-pressed:bg-brand_primary aria-pressed:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
          data-testid={`correos-editor-ver-${name.toLowerCase()}`}
        >
          Versión {name}
        </button>
      ))}
    </div>
  );
}

/**
 * What the live request says about the latest content: what is missing (E5) and the 90 KB warning (E7). Release 9:
 * shown above the real email and above the editor's picture of it (I5), from the same request.
 */
export function LiveNotices({ state, subject }: { state: LiveState; subject: string }) {
  const shownProblems = state.problems.slice(0, LIVE_MAX_MESSAGES);
  const moreProblems = state.problems.length - shownProblems.length;

  let line: React.ReactNode = null;
  if (state.html === null) {
    if (state.problems.length > 0) line = LIVE_WORDS.cannotDraw;
    else if (state.retrying) line = LIVE_WORDS.retrying;
    else line = LIVE_WORDS.drawing;
  } else if (state.problems.length > 0) {
    line = LIVE_WORDS.stale;
  } else if (state.retrying) {
    line = LIVE_WORDS.retrying;
  }
  // Release 9 (L4): the email is drawn without a subject; that it is missing is said quietly, beside the rest.
  const noSubject = !subject.trim();
  const listProblems = state.problems.length > 0;

  return (
    <>
      <div role="status" aria-live="polite" className="min-w-0 text-sm text-gray-700" data-testid="correos-editor-vista-viva-aviso">
        {noSubject ? <p data-testid="correos-editor-vista-viva-sin-asunto">{LIVE_WORDS.noSubject}</p> : null}
        {line ? <p>{line}</p> : null}
        {listProblems ? (
          <ul className="mt-1 list-disc pl-5" data-testid="correos-editor-vista-viva-faltas">
            {shownProblems.map((message) => (
              <li key={message} className="break-words">
                {message}
              </li>
            ))}
            {moreProblems > 0 ? <li>{LIVE_WORDS.more(moreProblems)}</li> : null}
          </ul>
        ) : null}
      </div>

      {state.html !== null && state.tooLarge ? (
        <Notice tone="warning" title={GMAIL_CLIP_MESSAGES.title} data-testid="correos-editor-gmail-cortado">
          {GMAIL_CLIP_MESSAGES.help}
        </Notice>
      ) : null}
    </>
  );
}

/** The right side of the editor (below it on a phone). */
export function LiveEmailPanel({ state, subject, version }: LiveEmailPanelProps) {
  const [width, setWidth] = useState<LiveWidth>('computador');
  const frameWidth = LIVE_WIDTHS[width];
  const [box, scale] = useFitScale(frameWidth);
  return (
    <section aria-labelledby="correos-editor-vista-viva-titulo" className="flex min-w-0 flex-col gap-3" data-testid="correos-editor-vista-viva">
      <h2 id="correos-editor-vista-viva-titulo" className="text-lg font-semibold text-brand_primary">
        {LIVE_WORDS.title}
      </h2>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={LIVE_WORDS.widths}>
          {(Object.keys(LIVE_WIDTHS) as LiveWidth[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={width === key}
              onClick={() => setWidth(key)}
              className="rounded border border-gray-300 px-3 py-1 text-sm aria-pressed:border-brand_primary aria-pressed:bg-brand_primary aria-pressed:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
              data-testid={`correos-editor-ancho-${key}`}
            >
              {key === 'computador' ? LIVE_WORDS.computer : LIVE_WORDS.phone}
            </button>
          ))}
        </div>
        <span className="text-sm text-gray-600">{frameWidth} px</span>
        {version ? <VersionChooser version={version} /> : null}
      </div>

      <LiveNotices state={state} subject={subject} />

      {state.html !== null ? (
        <p className="min-w-0 break-words text-sm text-gray-700" data-testid="correos-editor-vista-viva-asunto">
          <span className="font-semibold">{LIVE_WORDS.subject}</span> {state.subject || <span className="text-gray-600">{LIVE_WORDS.subjectNotYet}</span>}
        </p>
      ) : null}
      <div ref={box} className="w-full min-w-0 overflow-hidden" style={state.html !== null ? { height: `${Math.ceil(FRAME_HEIGHT * scale)}px` } : undefined}>
        {state.html !== null ? (
          <iframe
            title={LIVE_WORDS.frame}
            srcDoc={state.html}
            sandbox=""
            data-testid="correos-editor-correo"
            data-width={frameWidth}
            className="border border-gray-200 bg-white"
            style={{
              // Release 9: the border goes outside the width, so the email is drawn exactly 600 (or 375) px wide, as a
              // mail program draws it; the page's border-box rule made it 2 px narrower and stacked two columns.
              boxSizing: 'content-box',
              width: `${frameWidth}px`,
              height: `${FRAME_HEIGHT}px`,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
