// The public side's test host: an invented brand, invented words, a fake sender that records what it was asked
// to send, and the memory database's clock. No network, no real address.
import { SIGNUP_LIMITS } from '../limits';
import type { PublicCorreosHost, SingleSendResult, VisitorMessage } from '../types';
import { AURORA } from './fixtures';
import type { MemoryDb } from './memory-db';

export const BASE = 'https://aurora.example.test';
export const VERSION = 'texto-prueba-2026-a';

export function publicHost(db: MemoryDb, result: SingleSendResult = { status: 'sent' }) {
  const sent: VisitorMessage[] = [];
  const logs: string[] = [];
  let answer = result;
  const host: PublicCorreosHost = {
    brand: AURORA,
    baseUrl: BASE,
    paths: { confirmPage: '/boletin/confirmar', preferencesPage: '/boletin/preferencias', oneClick: '/api/boletin/baja' },
    wording: {
      versionId: VERSION,
      confirmationEmail: {
        subject: 'Confirma tu suscripción de prueba',
        previewLine: 'Una línea de vista previa inventada.',
        body: 'Recibimos una solicitud inventada.\nSi fuiste tú, confirma con este botón.',
        button: 'Confirmar suscripción',
        closing: 'Si no fuiste tú, no hagas nada.',
      },
      consentMissing: 'Falta la casilla (prueba).',
      invalidAddress: 'Correo no válido (prueba).',
      tooManyAttempts: 'Demasiados intentos (prueba).',
    },
    limits: SIGNUP_LIMITS,
    signupListName: 'Boletín general',
    sendToVisitor: async (message) => {
      sent.push(message);
      if (answer.status === 'refused' && answer.reason === 'throw') throw new Error('boom');
      return answer;
    },
    log: (event) => logs.push(event),
    now: () => db.clock.now,
  };
  return {
    host,
    sent,
    logs,
    setSendResult(next: SingleSendResult) {
      answer = next;
    },
  };
}

/** The confirmation token in a message's button link. */
export function tokenIn(message: VisitorMessage): string {
  const match = /\/boletin\/confirmar\?t=([0-9a-f-]{36})/.exec(message.text);
  if (!match) throw new Error('no confirmation link in the message');
  return match[1];
}

export function advance(db: MemoryDb, minutes: number) {
  db.clock.now = new Date(db.clock.now.getTime() + minutes * 60 * 1000);
}

export const ADDRESS = 'ana.prueba@example.test';
