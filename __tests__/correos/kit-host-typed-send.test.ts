// @vitest-environment node
/**
 * Release 10: the kit's SAMPLE host's single message (`sendSingle` in `kit/correos/host-sample/host.ts`) with a
 * recording fake `fetch`: the admin's own address and ONE typed address each make exactly one call to the mail
 * service, to exactly that address; a typed list and a destination of no known kind make none. The sample host's
 * two value imports of the core are mapped to GENERA's `lib/correos/` (as in `kit-host-outbox.test.ts`).
 * Invented addresses; nothing touches the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendSingle } from '../../kit/correos/host-sample/host';
import { sampleBrand } from '../../kit/correos/host-sample/brand';

vi.mock('../correos/limits', async () => await import('../../lib/correos/limits'));
vi.mock('../correos/engine', async () => await import('../../lib/correos/engine'));

const NAMES = ['E2E_MAIL_OUTBOX', 'NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'RESEND_API_KEY'] as const;
const env = process.env as Record<string, string | undefined>;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const name of NAMES) saved[name] = env[name];
  for (const name of NAMES) delete env[name];
  env.NODE_ENV = 'test';
  env.RESEND_API_KEY = 're_dummy_never_used';
});

afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete env[name];
    else env[name] = saved[name];
  }
  vi.restoreAllMocks();
});

const brand = sampleBrand('http://localhost:3000');
const TYPED = 'persona.prueba@example.test';
const base = { subject: '[PRUEBA] Asunto', html: '<p>Hola</p>', text: 'Hola' };

function recordingFetch() {
  return vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ id: 'r1' }), { status: 200, headers: { 'content-type': 'application/json' } }));
}

describe('the sample host\'s test email', () => {
  it('own address and one typed address: one call each, to exactly that address, no cc or bcc', async () => {
    const fetchImpl = recordingFetch();
    expect(await sendSingle(brand, { ...base, to: { kind: 'own_account', address: 'admin@example.test', userId: 'u-1' } }, { fetchImpl: fetchImpl as never })).toEqual({
      status: 'sent',
    });
    expect(await sendSingle(brand, { ...base, to: { kind: 'typed_test', address: TYPED, adminId: 'u-1' } }, { fetchImpl: fetchImpl as never })).toEqual({ status: 'sent' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const bodies = fetchImpl.mock.calls.map((call) => JSON.parse(String(call[1].body)));
    expect(bodies.map((body) => body.to)).toEqual(['admin@example.test', TYPED]);
    for (const body of bodies) {
      expect(body).not.toHaveProperty('cc');
      expect(body).not.toHaveProperty('bcc');
    }
  });

  it('a typed list, or a destination of no known kind: refused, the mail service never called', async () => {
    const fetchImpl = recordingFetch();
    expect(
      await sendSingle(brand, { ...base, to: { kind: 'typed_test', address: `${TYPED},otra@example.test`, adminId: 'u-1' } }, { fetchImpl: fetchImpl as never })
    ).toEqual({ status: 'refused', reason: 'invalid_recipient' });
    expect(await sendSingle(brand, { ...base, to: { address: TYPED, userId: 'u-1' } as never }, { fetchImpl: fetchImpl as never })).toEqual({
      status: 'refused',
      reason: 'destination_unknown',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
