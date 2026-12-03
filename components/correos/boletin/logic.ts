/**
 * The public newsletter pages' logic (Correos release 2), kept apart from the screens so each rule has its test
 * (`__tests__/correos/boletin-pages.test.tsx`, named by scenario id). Browser-safe: no server module, no token in
 * any log. All words come from `lib/correos-host/boletin-wording.ts`.
 */
import { BOLETIN_WORDING } from '../../../lib/correos-host/boletin-wording';

const W = BOLETIN_WORDING;

// ---------------------------------------------------------------------------------------------------------
// /boletin: the form
// ---------------------------------------------------------------------------------------------------------

export interface SignupFields {
  email: string;
  name: string;
  /** The ONE consent box. Starts false; the page never sets it true (S2). */
  consent: boolean;
  /** The trap field (S5): people never see it; a bot that fills it gets the same answer. */
  website: string;
}

/** The form as it starts, every time: nothing typed, the box NOT ticked (S2). */
export function emptySignup(): SignupFields {
  return { email: '', name: '', consent: false, website: '' };
}

/** What the form sends: exactly what the person gave; `consent` true only when they ticked the box themselves. */
export function signupBody(fields: SignupFields): { email: string; name?: string; consent: boolean; website: string } {
  const name = fields.name.trim();
  return {
    email: fields.email.trim(),
    ...(name ? { name } : {}),
    consent: fields.consent === true,
    website: fields.website,
  };
}

export type SignupProblem = 'consent' | 'address' | 'tooMany' | 'failed';

/** Before sending: the box first (without it the form does not submit, S2), then an empty address. */
export function signupProblemBeforeSending(fields: SignupFields): SignupProblem | null {
  if (!fields.consent) return 'consent';
  if (!fields.email.trim()) return 'address';
  return null;
}

/**
 * What the page shows for the server's answer. 200 is "revisa tu correo" for everybody (S3, S5): the page never
 * tells whether an address is known. Any 429, whichever layer sent it, is "too many attempts" (S6).
 */
export function signupOutcome(status: number, body: unknown): 'received' | SignupProblem {
  if (status === 200 && isObject(body) && body.ok === true) return 'received';
  if (status === 429) return 'tooMany';
  if (status === 400 && isObject(body)) {
    if (body.error === 'consent_missing') return 'consent';
    if (body.error === 'invalid_address') return 'address';
  }
  return 'failed';
}

/** The words of a problem, all from the draft (and the one neutral failure label). */
export function signupProblemText(problem: SignupProblem): string {
  switch (problem) {
    case 'consent':
      return W.form.errors.consentMissing;
    case 'address':
      return W.form.errors.invalidAddress;
    case 'tooMany':
      return W.form.errors.tooManyAttempts;
    default:
      return W.pages.failed;
  }
}

// ---------------------------------------------------------------------------------------------------------
// The token pages
// ---------------------------------------------------------------------------------------------------------

/** The longest `t` the token pages pass on; a longer one is sent as empty (the neutral page, C4). */
export const MAX_TOKEN_LENGTH = 200;

/** The token from the address, as given (the route decides whether it works). Never logged. */
export function tokenFromQuery(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && raw.length <= MAX_TOKEN_LENGTH ? raw : '';
}

export type ConfirmView = 'loading' | 'ready' | 'confirming' | 'done' | 'invalid' | 'failed';

/**
 * The confirmation page's view for an answer of `/api/boletin/confirmar` (GET or POST). `ready` comes only from the
 * GET, which changes nothing (C2); `confirmed`, now or before, is the calm "confirmed" page (C1, C3); every link
 * that does not work is the one neutral page (C4).
 */
export function confirmViewFor(status: number, body: unknown): ConfirmView {
  if (status !== 200 || !isObject(body)) return 'failed';
  if (body.state === 'ready') return 'ready';
  if (body.state === 'confirmed') return 'done';
  if (body.state === 'invalid') return 'invalid';
  return 'failed';
}

export interface PreferenceListView {
  id: string;
  name: string;
  description: string | null;
  public: boolean;
  state: 'subscribed' | 'pending' | 'unsubscribed' | 'none';
  canJoin: boolean;
  canLeave: boolean;
}

export interface PreferencesAnswer {
  address: string;
  blocked: boolean;
  left: boolean;
  lists: PreferenceListView[];
}

/** A preferences answer, or 'invalid' for the neutral page (P5, P6), or null for a failure. */
export function readPreferencesAnswer(status: number, body: unknown): PreferencesAnswer | 'invalid' | null {
  if (status !== 200 || !isObject(body)) return null;
  if (body.state === 'invalid') return 'invalid';
  if (body.state !== 'ok' || !Array.isArray(body.lists)) return null;
  return {
    address: typeof body.address === 'string' ? body.address : '',
    blocked: body.blocked === true,
    left: body.left === true,
    lists: body.lists.filter(isObject).map((list) => ({
      id: String(list.id),
      name: String(list.name ?? ''),
      description: typeof list.description === 'string' ? list.description : null,
      public: list.public === true,
      state: (['subscribed', 'pending', 'unsubscribed', 'none'] as const).find((state) => state === list.state) ?? 'none',
      canJoin: list.canJoin === true,
      canLeave: list.canLeave === true,
    })),
  };
}

/**
 * The lists the page shows: those the person is on (to leave) and those they may join. A blocked person can join
 * nothing, so they see only the lists they are on: leaving only (P5). A non-public list they left is not offered
 * again (P2); the server never sends a non-public list they are not on (P1).
 */
export function shownLists(answer: PreferencesAnswer): PreferenceListView[] {
  return answer.lists.filter((list) => list.canLeave || (list.canJoin && !answer.blocked));
}

/** A box is ticked at first only when the person is on that list (subscribed, or pending their confirmation). */
export function initialTicks(answer: PreferencesAnswer): Record<string, boolean> {
  const ticks: Record<string, boolean> = {};
  for (const list of shownLists(answer)) ticks[list.id] = list.canLeave;
  return ticks;
}

/**
 * What «Guardar cambios» sends: ONLY the boxes the person changed. A box left as it was sends nothing, so saving
 * never joins or leaves a list the person did not touch (no default asserts a consent).
 */
export function changedChoices(answer: PreferencesAnswer, ticks: Record<string, boolean>): { listId: string; subscribed: boolean }[] {
  const start = initialTicks(answer);
  const choices: { listId: string; subscribed: boolean }[] = [];
  for (const list of shownLists(answer)) {
    const now = ticks[list.id] === true;
    if (now === start[list.id]) continue;
    // Joining is possible only where the server allows it; leaving wherever the person is on the list.
    if (now && !list.canJoin) continue;
    if (!now && !list.canLeave) continue;
    choices.push({ listId: list.id, subscribed: now });
  }
  return choices;
}

/** The consent line under a public list appears when the person ticks it to join (it was not ticked before). */
export function showsJoinNote(list: PreferenceListView, answer: PreferencesAnswer, ticks: Record<string, boolean>): boolean {
  return list.public && list.canJoin && ticks[list.id] === true && initialTicks(answer)[list.id] !== true;
}

// ---------------------------------------------------------------------------------------------------------
// The neutral page's sentence with its link
// ---------------------------------------------------------------------------------------------------------

/** The neutral page's text split around its link words, so the link is part of the sentence. */
export function invalidTextParts(): { before: string; link: string; after: string; href: string } {
  const { text, linkText, href } = W.confirmPage.invalid;
  const at = text.lastIndexOf(linkText);
  if (at < 0) return { before: `${text} `, link: linkText, after: '', href };
  return { before: text.slice(0, at), link: linkText, after: text.slice(at + linkText.length), href };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
