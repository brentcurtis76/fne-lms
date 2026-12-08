import React, { useCallback, useEffect, useState } from 'react';
import { Input, Notice } from '../ui/kit';
import type { ApiAnswer } from './api';

/**
 * Release 10 (P1, P2, P14, P16, P17, P18): the address a test email goes to, the same in every place a test is sent
 * from (the sample preview page, a campaign's preview page and the campaign editor).
 *
 *   - The field: a visible label, a help line (a test is ONE message to this ONE address), filled with the signed-in
 *     admin's own account address and editable. Its placeholder is not an address that could exist.
 *   - The request: when the field holds the admin's own address (trimmed, any capitals) the request carries no `to`
 *     (the server then uses the account's own address); otherwise `to` is the trimmed text. The screen's own check
 *     (empty, obviously not one address) only saves a round trip: the server decides.
 *   - The messages: what the server answered, in Spanish, success announced as a status and a refusal as an alert.
 *     The two routes shape their refusals differently (`{ status, reason }` and `{ error, code }`); both are read.
 *   - The browser's memory: after a test the server answered as sent, the address it went to is kept in the
 *     browser's local store under a key with the admin's id, and offered again on the next visit, to that admin
 *     only. Nothing else is stored. Every read and write may fail (private window, blocked store): the page works
 *     without it. The store is read after the page has mounted, never while the server draws the page.
 */

/** The signed-in admin, as the page guard gives it (`correosAdminPage(context, props, { viewer: true })`). */
export interface TestViewer {
  id: string;
  email: string;
}

export const TEST_ADDRESS_WORDS = {
  label: 'Enviar la prueba a',
  help: 'Una prueba es un solo mensaje, a esta única dirección, con «[PRUEBA]» en el asunto.',
  // Not an address that could exist (P17): the `.test` name is reserved and never delivered.
  placeholder: 'nombre@ejemplo.test',
  sentTitle: 'Prueba enviada.',
  notSentTitle: 'No se envió la prueba.',
  empty: 'Escribe la dirección a la que quieres enviar la prueba.',
  invalid: 'Escribe una sola dirección de correo válida, sin nombre ni otras direcciones.',
  blocked: 'Esa dirección está dada de baja o bloqueada en Correos: no se le envían correos, tampoco pruebas.',
  unsupported: 'En esta instalación la prueba solo puede ir a tu propia dirección. Escribe tu dirección o déjala como estaba.',
  notConfigured: 'El envío de correos no está configurado en este ambiente.',
  notSent: 'No se pudo enviar la prueba. Inténtalo de nuevo en un momento.',
  noAddress: 'Tu cuenta no tiene una dirección de correo registrada.',
  contentInvalid: 'El correo tiene algo que no es válido. Revísalo y vuelve a intentarlo.',
  signedOut: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  notAdmin: 'Solo un administrador puede enviar la prueba.',
  noConnection: 'No hay conexión. Revisa tu internet e inténtalo de nuevo.',
  savedFirst: 'Los cambios se guardaron.',
} as const;

/** The longest wait the screen names, in whole minutes, from the server's `retryAfterSeconds`. */
export function waitSentence(retryAfterSeconds: unknown): string {
  const seconds = typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : 3600;
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const words = minutes === 1 ? 'un minuto' : `unos ${minutes} minutos`;
  return `Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en ${words}.`;
}

/** The browser store's key for one admin's last test address. */
export function rememberedKey(adminId: string): string {
  return `correos:prueba:destino:${adminId}`;
}

/** The address remembered for this admin, or null (nothing kept, or the store cannot be read). Never throws. */
export function readRemembered(adminId: string): string | null {
  if (!adminId) return null;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const value = window.localStorage.getItem(rememberedKey(adminId));
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

/** Keeps the address a test went to, for this admin only. A store that refuses is ignored. Never throws. */
export function writeRemembered(adminId: string, address: string): void {
  if (!adminId || !address) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(rememberedKey(adminId), address);
  } catch {
    // The page works without the memory.
  }
}

/** Whether the typed text is the admin's own account address (trimmed, any capitals). */
export function isOwnAddress(typed: string, own: string): boolean {
  const mine = own.trim().toLowerCase();
  return mine.length > 0 && typed.trim().toLowerCase() === mine;
}

/**
 * The screen's convenience check: a message for an empty field or text that is obviously not one address (no `@`,
 * more than one, or a space, comma or semicolon inside), else null. The server checks again and decides.
 */
export function screenCheck(typed: string): string | null {
  const text = typed.trim();
  if (!text) return TEST_ADDRESS_WORDS.empty;
  const at = text.indexOf('@');
  if (at <= 0 || at !== text.lastIndexOf('@') || at === text.length - 1 || /[\s,;]/.test(text)) return TEST_ADDRESS_WORDS.invalid;
  return null;
}

/** What the request's body takes about the address: nothing for the admin's own address, else `{ to }`. */
export function addressPart(typed: string, own: string): { to?: string } {
  return isOwnAddress(typed, own) ? {} : { to: typed.trim() };
}

export interface TestOutcome {
  tone: 'success' | 'warning' | 'error';
  title: string;
  text: string;
  /** The address the server said the test went to (only when sent). */
  sentTo: string | null;
  n: number;
}

let outcomeCounter = 0;
const nextN = () => {
  outcomeCounter += 1;
  return outcomeCounter;
};

/** A refusal made by the screen itself, before any request. */
export function screenRefusal(text: string, version: 'A' | 'B' | null = null): TestOutcome {
  return { tone: 'error', title: notSentTitle(version), text, sentTo: null, n: nextN() };
}

function sentTitle(version: 'A' | 'B' | null): string {
  return version ? `Prueba de la versión ${version} enviada.` : TEST_ADDRESS_WORDS.sentTitle;
}

function notSentTitle(version: 'A' | 'B' | null): string {
  return version ? `No se envió la prueba de la versión ${version}.` : TEST_ADDRESS_WORDS.notSentTitle;
}

/** The refusal's code, from either route's shape: `{ status, reason }` (sample preview) or `{ error, code }`. */
export function refusalCode(answer: ApiAnswer): string | null {
  const body = answer.body && typeof answer.body === 'object' ? (answer.body as Record<string, unknown>) : {};
  if (typeof body.code === 'string' && body.code) return body.code;
  if (typeof body.reason === 'string' && body.reason) return body.reason;
  if (body.status === 'not_configured' || answer.status === 503) return 'not_configured';
  if (answer.status === 429) return 'over_ceiling';
  return null;
}

/**
 * What the screen says after the server answered. `version` names the version of an A/B email; `saved` (the
 * editor's «Guardar y enviar prueba») says first that the changes were saved. `typed` is what the request asked
 * for, used only when a success carries no address.
 */
export function describeTestAnswer(
  answer: ApiAnswer,
  options: { version?: 'A' | 'B' | null; saved?: boolean; typed?: string; hostReason?: (reason: string) => string | null } = {}
): TestOutcome {
  const version = options.version ?? null;
  const before = options.saved ? `${TEST_ADDRESS_WORDS.savedFirst} ` : '';
  const body = answer.body && typeof answer.body === 'object' ? (answer.body as Record<string, unknown>) : {};
  if (answer.status === 200 && body.status === 'sent') {
    const to = typeof body.to === 'string' && body.to ? body.to : options.typed?.trim() || '';
    const where = to ? ` a ${to}` : '';
    const text = version ? `Enviamos la versión ${version}${where}. Revisa esa bandeja de entrada.` : `La enviamos${where}. Revisa esa bandeja de entrada.`;
    return { tone: 'success', title: sentTitle(version), text: `${before}${text}`, sentTo: to || null, n: nextN() };
  }
  const code = refusalCode(answer);
  let tone: TestOutcome['tone'] = 'error';
  let text: string;
  if (answer.status === 0) text = TEST_ADDRESS_WORDS.noConnection;
  else if (answer.status === 401) text = TEST_ADDRESS_WORDS.signedOut;
  else if (answer.status === 403) text = TEST_ADDRESS_WORDS.notAdmin;
  else {
    const host = code && options.hostReason ? options.hostReason(code) : null;
    switch (code) {
      case 'address_invalid':
        text = TEST_ADDRESS_WORDS.invalid;
        break;
      case 'address_blocked':
        text = TEST_ADDRESS_WORDS.blocked;
        break;
      case 'typed_address_unsupported':
        text = TEST_ADDRESS_WORDS.unsupported;
        break;
      case 'over_ceiling':
        tone = 'warning';
        text = waitSentence(body.retryAfterSeconds);
        break;
      case 'not_configured':
        tone = 'warning';
        text = TEST_ADDRESS_WORDS.notConfigured;
        break;
      case 'missing_recipient':
        text = TEST_ADDRESS_WORDS.noAddress;
        break;
      case 'content_invalid':
      case 'invalid_content':
        text = TEST_ADDRESS_WORDS.contentInvalid;
        break;
      default:
        if (host) {
          tone = 'warning';
          text = host;
        } else {
          text = TEST_ADDRESS_WORDS.notSent;
        }
    }
  }
  return { tone, title: notSentTitle(version), text: `${before}${text}`, sentTo: null, n: nextN() };
}

/**
 * The field's state for one admin: the remembered address, else the own address, read after mount. `remember` keeps
 * the address of a test the server answered as sent.
 */
export function useTestAddress(viewer: TestViewer | null | undefined) {
  const adminId = viewer?.id ?? '';
  const own = viewer?.email ?? '';
  const [value, setValue] = useState(own);
  useEffect(() => {
    const kept = readRemembered(adminId);
    setValue(kept ?? own);
  }, [adminId, own]);
  const remember = useCallback(
    (outcome: TestOutcome) => {
      if (outcome.tone === 'success' && outcome.sentTo) writeRemembered(adminId, outcome.sentTo);
    },
    [adminId]
  );
  return { value, setValue, own, remember };
}

/**
 * The labelled field with its help line and the place's button(s) beside it (below it on a phone). `onEnter`: what
 * Enter in the field does (the preview pages: send the test). Without it, Enter does nothing at all here (the
 * editor: it neither saves nor sends).
 *
 * `wrap` (the editor, release 10 fix 2, G1): the field sits in a column narrower than the window (the editor's left
 * column, beside the live email), so the window's width does not say whether the field and the button fit side by
 * side. With `wrap` the row wraps: when they do not fit, the button goes under the field, whole, and nothing leaves
 * the column. Without it (the preview pages) the row is laid out as before.
 */
export function TestAddressField({
  id,
  value,
  onChange,
  disabled = false,
  onEnter,
  note,
  testId,
  wrap = false,
  children,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  onEnter?: () => void;
  /** One more sentence for the help line (for example what the test does not change). */
  note?: string;
  testId: string;
  /** Let the button go under the field when the two do not fit side by side in the place's own width. */
  wrap?: boolean;
  children?: React.ReactNode;
}) {
  const helpId = `${id}-ayuda`;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid={`${testId}-bloque`}>
      <label htmlFor={id} className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary">
        {TEST_ADDRESS_WORDS.label}
      </label>
      <div className={wrap ? 'flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center' : 'flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center'}>
        <Input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={TEST_ADDRESS_WORDS.placeholder}
          disabled={disabled}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            // Never the surrounding form's own submit: the place decides.
            event.preventDefault();
            onEnter?.();
          }}
          className="w-full min-w-0 sm:max-w-md"
          data-testid={testId}
        />
        {children ? <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div> : null}
      </div>
      <p id={helpId} className="text-sm text-gray-600" data-testid={`${testId}-ayuda`}>
        {TEST_ADDRESS_WORDS.help}
        {note ? ` ${note}` : ''}
      </p>
    </div>
  );
}

/** The message after a test: a success is announced as a status, a refusal as an alert. Give it `key={outcome.n}`. */
export function TestResult({ outcome, testId, className }: { outcome: TestOutcome; testId: string; className?: string }) {
  return (
    <Notice
      tone={outcome.tone}
      title={outcome.title}
      role={outcome.tone === 'success' ? 'status' : 'alert'}
      className={className}
      data-testid={testId}
    >
      {outcome.text}
    </Notice>
  );
}
