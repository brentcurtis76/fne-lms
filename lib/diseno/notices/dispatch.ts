/**
 * Diseño 2027: the dispatcher of its notice ledger (release 1; releases 2, 3 and 4 add the event types it words).
 *
 * The ledger (`public.diseno_notice`, migration 20261211100100_diseno_notice_ledger.sql) is written by the
 * database, inside the act that causes an event. This code only delivers what `diseno_notice_claim` hands it,
 * through pieces the platform already has: the bell with `createInAppNotification`, the email with
 * `deliverOutboundEmail`. Nothing of the platform's notification machinery is replaced or bypassed in its rules.
 *
 * For each claimed row, in order (`processNotice`):
 *   1. Words and key: rendered from the payload (`render.ts`); `diseno_notice_freeze` keeps the first rendering,
 *      and every later step uses what it returns.
 *   2. Bell, if still pending: the in-app preference, read just before, is the gate; `diseno_notice_bell_begin`
 *      rechecks switch, tie and entitlement; only on `send` is the bell created, then `diseno_notice_bell_done`.
 *   3. Email, if the row has one and it is not final:
 *      - from 'pending': the gate (preference and kill switch, sender and delivery readiness, address,
 *        authorization) is read just
 *        before `diseno_notice_email_begin`, which rechecks and, on `send`, seals the complete message and returns
 *        it as stored; that snapshot is sent ONCE (`deliverOutboundEmail`) and the answer goes to
 *        `diseno_notice_email_done`. Every answer is final there: a 409, a transport error or a throw ends as
 *        'unknown', never as a second call.
 *      - from 'sealed' (an earlier run stopped after sealing): `diseno_notice_email_begin` alone, which records
 *        'unknown' without any call. This code never sends an email that was not 'pending' when claimed.
 *   4. `diseno_notice_release`, always, also after `stop`, `defer` or an error.
 * `defer`, `final` and `stop` do nothing outward; `stop` skips straight to the release.
 *
 * Only the event types this code can word are claimed (`DISENO_KNOWN_EVENT_TYPES`), so rows written for a later
 * release wait for the code that words them. Log lines carry step names and codes only, never ids, addresses or
 * text.
 */
import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import notificationService from '../../notificationService';
import { authorizeUserEmail, type OutboundEmailAuthorization } from '../../email/outbound-policy';
import { buildNotificationEmail, platformPath } from '../../email/notifications';
import { captureOutboundEmail, outboxPath } from '../../email/outbox';
import { deliverOutboundEmail, isDeliveryConfigured, resolveSender, type ProviderDelivery } from '../../email/provider';
import { getAppBaseUrl } from '../../utils/app-url';
import { renderDisenoNotice } from './render';

export const DISENO_KNOWN_EVENT_TYPES = [
  'diseno_activado',
  'diseno_legado_entregado',
  'diseno_sin_legado',
  'diseno_informe_version',
  'diseno_informe_disponible',
  // Release 3: events 4, 5, 6, 7, 8, 9, 10, 11 (the reminder digest), 17 and 21.
  'diseno_colaborador',
  'diseno_comentario',
  'diseno_promesa_propuesta',
  'diseno_condicion_pedida',
  'diseno_condicion_respondida',
  'diseno_promesa_devuelta',
  'diseno_promesa_hecha',
  'diseno_recordatorios',
  'diseno_promesa_revocada',
  'diseno_contraparte',
  // Release 4: events 13, 14, 15, 16, 19, 20 and 22 (reminders 12 and 18 ride on event 11's digest).
  'diseno_hito',
  'diseno_avance',
  'diseno_condicion_alerta',
  'diseno_renegociacion',
  'diseno_cumplimiento',
  'diseno_reclamo',
  'diseno_cambio_a_cargo',
] as const;

/** The category the bell is filed under (catalog: `assignments`). */
const BELL_CATEGORY = 'assignments';

export interface DisenoDispatchOptions {
  /** Unique to this run (`newDispatchOwner`); every ledger call checks it against the row's lease. */
  owner: string;
  /** The most rows this run takes in all. */
  limit: number;
  /** The time this run may spend; no row is started after it. */
  budgetMs: number;
}

export interface DisenoDispatchSummary {
  claimed: number;
  processed: number;
  bellsCreated: number;
  emailsSent: number;
  errors: number;
}

interface ClaimedRow {
  id: string;
  event_type: string;
  occurrence: string;
  recipient_id: string;
  channel: string;
  payload: unknown;
  bell_status: string;
  email_status: string;
}

type EmailOutcome =
  | 'provider_accepted'
  | 'provider_rejected'
  | 'provider_conflict'
  | 'transport_error'
  | 'not_configured'
  | 'refused'
  | 'suppressed_qa';

const CODE = /^[a-z0-9_]{1,40}$/;

/** An owner string for one run: where it runs and a random id (at most 200 characters). */
export function newDispatchOwner(origin: string): string {
  const where = (process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_ENV || 'local').slice(0, 80);
  return `${where}:${origin.slice(0, 40)}:${randomUUID()}`;
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : 'error';
}

function logFailure(step: string, error?: unknown): void {
  console.error('[diseno-notices] step failed', { step, code: errorCode(error) });
}

/** The data of one database call, or its error thrown. Every call names its database function where it is made. */
async function rpc<T>(call: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw error;
  return data as T;
}

function asRows(data: unknown): ClaimedRow[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (row): row is ClaimedRow =>
      row !== null &&
      typeof row === 'object' &&
      typeof (row as ClaimedRow).id === 'string' &&
      (DISENO_KNOWN_EVENT_TYPES as readonly string[]).includes((row as ClaimedRow).event_type)
  );
}

/** ProviderDelivery to the outcome words `diseno_notice_email_done` accepts, with a code that names no person. */
function outcomeOf(delivery: ProviderDelivery): { outcome: EmailOutcome; code: string | null; messageId: string | null } {
  switch (delivery.status) {
    case 'provider_accepted':
      return { outcome: 'provider_accepted', code: null, messageId: delivery.providerMessageId ?? null };
    case 'provider_rejected':
      return delivery.conflict
        ? { outcome: 'provider_conflict', code: 'conflict', messageId: null }
        : { outcome: 'provider_rejected', code: null, messageId: null };
    case 'transport_error':
      return { outcome: 'transport_error', code: null, messageId: null };
    case 'not_configured':
      return { outcome: 'not_configured', code: delivery.detail && CODE.test(delivery.detail) ? delivery.detail : null, messageId: null };
    case 'suppressed_qa':
      return { outcome: 'suppressed_qa', code: null, messageId: null };
    case 'refused':
      return { outcome: 'refused', code: delivery.detail && CODE.test(delivery.detail) ? delivery.detail : null, messageId: null };
    default:
      return { outcome: 'transport_error', code: 'unexpected', messageId: null };
  }
}

interface EmailGate {
  gate: string;
  message: { from: string; to: string; subject: string; html: string } | null;
  authorization: OutboundEmailAuthorization | null;
}

/** Read immediately before `_email_begin` on a pending email: preference and kill switch, sender, address, tenant. */
async function readEmailGate(
  client: SupabaseClient,
  row: ClaimedRow,
  text: { title: string; description: string | null; relatedUrl: string | null }
): Promise<EmailGate> {
  const refused = (code: string): EmailGate => ({ gate: `refused:${code}`, message: null, authorization: null });

  const preference = await notificationService.getNotificationPreference(client, row.recipient_id, row.event_type);
  const wanted = await notificationService.resolveEmailChannel(
    client,
    { event_type: row.event_type, user_id: row.recipient_id },
    preference
  );
  if (!wanted) return { gate: 'skipped_pref:email_off', message: null, authorization: null };

  const from = resolveSender();
  if (!from) return refused('not_configured');
  // Delivery must be ready before the email is sealed: `deliverOutboundEmail` answers `not_configured` without any
  // call when it is not, and a sealed email is final. `refused:not_configured` leaves no attempt, so switching the
  // school on again gives the email back. The test stack's outbox capture (`E2E_MAIL_OUTBOX`, never on a Vercel
  // deployment) keeps its path: sealed, captured, then answered `not_configured` by `deliverOutboundEmail`.
  if (!isDeliveryConfigured() && outboxPath() === null) return refused('not_configured');

  const { data: profile, error } = await client.from('profiles').select('email').eq('id', row.recipient_id).maybeSingle();
  if (error) return refused('recipient_lookup_failed');
  const to = typeof (profile as { email?: unknown } | null)?.email === 'string' ? (profile as { email: string }).email.trim() : '';
  if (!to) return refused('missing_recipient');

  const authorization = await authorizeUserEmail(client, row.recipient_id);
  if (authorization.kind === 'suppressed_qa') return refused('suppressed_qa');
  if (authorization.kind === 'refuse') return refused(CODE.test(authorization.reason) ? authorization.reason : 'refused');

  const url = `${getAppBaseUrl()}${platformPath(text.relatedUrl)}`;
  const { subject, html } = buildNotificationEmail({ title: text.title, description: text.description, url });
  return { gate: 'ok', message: { from, to, subject, html }, authorization };
}

function isSnapshot(value: unknown): value is { from: string; to: string; subject: string; html: string } {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return ['from', 'to', 'subject', 'html'].every((key) => typeof v[key] === 'string');
}

/** One row, steps 1 to 3 (the caller releases). Returns what went out. */
async function processNotice(
  client: SupabaseClient,
  owner: string,
  row: ClaimedRow
): Promise<{ bell: boolean; email: boolean; errors: number }> {
  const done = { bell: false, email: false, errors: 0 };

  // 1. Words and key; the first rendering stays.
  const rendered = renderDisenoNotice(row.event_type, row.payload);
  if (!rendered) return done;
  const key = notificationService.generateIdempotencyKey(row.event_type, `diseno:${row.occurrence}`, row.recipient_id);
  const frozen = await rpc<Array<{ title: string; description: string | null; related_url: string | null; idempotency_key: string }>>(
    client.rpc('diseno_notice_freeze', {
      p_id: row.id,
      p_owner: owner,
      p_title: rendered.title,
      p_description: rendered.description,
      p_related_url: rendered.relatedUrl,
      p_idempotency_key: key,
    })
  );
  const text = Array.isArray(frozen) ? frozen[0] : null;
  if (!text || typeof text.title !== 'string' || typeof text.idempotency_key !== 'string') return done;

  // 2. The bell.
  if (row.bell_status === 'pending') {
    try {
      const preference = await notificationService.getNotificationPreference(client, row.recipient_id, row.event_type);
      const gate = preference?.in_app_enabled === false ? 'skipped_pref' : 'ok';
      const verdict = await rpc<string>(client.rpc('diseno_notice_bell_begin', { p_id: row.id, p_owner: owner, p_gate: gate }));
      if (verdict === 'stop') return done;
      if (verdict === 'send') {
        let result: 'created' | 'duplicate' | 'error';
        let notificationId: string | null = null;
        let code: string | null = null;
        try {
          const created = await notificationService.createInAppNotification(client, {
            user_id: row.recipient_id,
            title: text.title,
            description: text.description,
            category: BELL_CATEGORY,
            related_url: text.related_url,
            importance: 'normal',
            idempotency_key: text.idempotency_key,
          });
          if (created && typeof created === 'object') {
            result = 'created';
            notificationId = typeof (created as { id?: unknown }).id === 'string' ? (created as { id: string }).id : null;
          } else {
            result = 'duplicate';
          }
        } catch (error) {
          result = 'error';
          code = errorCode(error);
          done.errors += 1;
          logFailure('bell_create', error);
        }
        await rpc<boolean>(client.rpc('diseno_notice_bell_done', {
          p_id: row.id,
          p_owner: owner,
          p_result: result,
          p_code: code,
          p_notification_id: notificationId,
        }));
        if (result === 'created') done.bell = true;
      }
    } catch (error) {
      // A bell error does not stop the email.
      done.errors += 1;
      logFailure('bell', error);
    }
  }

  // 3. The email.
  if (row.channel !== 'notice_email') return done;
  if (row.email_status === 'sealed') {
    // An earlier run sealed it and its answer was never recorded: the database records 'unknown'. No call.
    await rpc<unknown>(client.rpc('diseno_notice_email_begin', { p_id: row.id, p_owner: owner, p_gate: 'ok', p_message: null }));
    return done;
  }
  if (row.email_status !== 'pending') return done;

  const gate = await readEmailGate(client, row, {
    title: text.title,
    description: text.description,
    relatedUrl: text.related_url,
  });
  const begun = await rpc<{ verdict?: unknown; message?: unknown } | null>(client.rpc('diseno_notice_email_begin', {
    p_id: row.id,
    p_owner: owner,
    p_gate: gate.gate,
    p_message: gate.gate === 'ok' ? gate.message : null,
  }));
  if (begun?.verdict !== 'send' || gate.gate !== 'ok' || !gate.authorization || !isSnapshot(begun.message)) return done;

  // Sealed and committed: the ONE provider call, with exactly the stored message.
  const snapshot = begun.message;
  let delivery: ProviderDelivery;
  try {
    if (gate.authorization.kind === 'allow') {
      captureOutboundEmail({ to: snapshot.to, subject: snapshot.subject, html: snapshot.html });
    }
    delivery = await deliverOutboundEmail({
      authorization: gate.authorization,
      message: snapshot,
      idempotencyKey: text.idempotency_key,
    });
  } catch {
    delivery = { status: 'transport_error' };
  }
  const { outcome, code, messageId } = outcomeOf(delivery);
  if (outcome === 'provider_accepted') done.email = true;
  await rpc<boolean>(client.rpc('diseno_notice_email_done', {
    p_id: row.id,
    p_owner: owner,
    p_outcome: outcome,
    p_code: code,
    p_provider_message_id: messageId,
  }));
  return done;
}

async function release(client: SupabaseClient, owner: string, id: string): Promise<boolean> {
  try {
    await rpc<string>(client.rpc('diseno_notice_release', { p_id: id, p_owner: owner }));
    return true;
  } catch (error) {
    logFailure('release', error);
    return false;
  }
}

/**
 * Claims due rows of the known event types and delivers them, batch after batch, until nothing is due, `limit`
 * rows were taken or the budget is spent. Every claimed row is released, processed or not. Never throws.
 */
export async function dispatchDisenoNotices(
  serviceClient: SupabaseClient,
  options: DisenoDispatchOptions
): Promise<DisenoDispatchSummary> {
  const summary: DisenoDispatchSummary = { claimed: 0, processed: 0, bellsCreated: 0, emailsSent: 0, errors: 0 };
  const limit = Math.max(0, Math.floor(Number(options.limit) || 0));
  const deadline = Date.now() + Math.max(0, Number(options.budgetMs) || 0);

  while (summary.claimed < limit && Date.now() < deadline) {
    let rows: ClaimedRow[];
    try {
      const data = await rpc<unknown>(serviceClient.rpc('diseno_notice_claim', {
        p_owner: options.owner,
        p_limit: Math.min(100, limit - summary.claimed),
        p_event_types: [...DISENO_KNOWN_EVENT_TYPES],
      }));
      rows = asRows(data);
    } catch (error) {
      summary.errors += 1;
      logFailure('claim', error);
      break;
    }
    if (rows.length === 0) break;
    summary.claimed += rows.length;

    for (const row of rows) {
      if (Date.now() < deadline) {
        try {
          const result = await processNotice(serviceClient, options.owner, row);
          summary.processed += 1;
          if (result.bell) summary.bellsCreated += 1;
          if (result.email) summary.emailsSent += 1;
          summary.errors += result.errors;
        } catch (error) {
          summary.errors += 1;
          logFailure('process', error);
        }
      }
      if (!(await release(serviceClient, options.owner, row.id))) summary.errors += 1;
    }
  }

  return summary;
}
