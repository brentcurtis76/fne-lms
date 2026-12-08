/**
 * The sample host's rule for the admin's test email (release 10). Server only. It imports nothing of the core at run
 * time, so its unit test runs both in the source repository and in a built kit.
 *
 * A single message says what kind of destination it is:
 *   own_account  the signed-in admin's own account address: allowed (the kit chose it from the admin's identity);
 *   typed_test   ONE address an admin typed: allowed only by `sampleTypedTestRule`, the sample's own neutral rule
 *                for exactly that case (one message, one address, never a list);
 *   anything else: refused. A typed address is never treated as the admin's own.
 * The kit itself has already checked the address, left out blocked and unsubscribed addresses, applied the host's
 * `refusedAddresses` and claimed the test under the ceiling of 20 per admin per hour; this rule is the host's own
 * last word on the destination.
 */
import type { SingleMessage } from '../correos';

/** The longest address the sample's typed-test rule takes. */
export const TYPED_TEST_MAX_ADDRESS = 254;

const BARE_ADDRESS = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
// Control characters and line breaks anywhere, spaces, quotes, brackets, a backslash, a colon, list separators, <>.
// eslint-disable-next-line no-control-regex
const NOT_IN_A_TYPED_ADDRESS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\s"()[\]\\:;,<>]/;

/**
 * The sample's own rule for a test to an address an admin typed. True only for exactly one plain address (a string
 * with one `@`, no space, control, quote, bracket, comma, semicolon or `<`/`>`, at most 254 characters) that the
 * host's outbound rule (`refusedAddresses`) does not refuse. Any failure refuses. Put your app's own rule here if it
 * has one (for example: judge an address of one of your accounts as that account would be judged).
 */
export async function sampleTypedTestRule(
  address: unknown,
  refusedAddresses: (addresses: string[]) => Promise<string[]>
): Promise<boolean> {
  if (typeof address !== 'string') return false;
  if (address.length === 0 || address.length > TYPED_TEST_MAX_ADDRESS || NOT_IN_A_TYPED_ADDRESS.test(address)) return false;
  if (!BARE_ADDRESS.test(address) || address.indexOf('@') !== address.lastIndexOf('@')) return false;
  try {
    const refused = await refusedAddresses([address]);
    return Array.isArray(refused) && refused.length === 0;
  } catch {
    return false;
  }
}

/**
 * The one address a single message may go to, or the refusal. Never throws.
 */
export async function singleDestination(
  message: SingleMessage,
  refusedAddresses: (addresses: string[]) => Promise<string[]>
): Promise<{ ok: true; address: string } | { ok: false; reason: 'invalid_recipient' | 'destination_unknown' }> {
  const destination = message?.to as SingleMessage['to'] | undefined;
  if (destination?.kind === 'own_account') {
    return typeof destination.address === 'string' && destination.address.length > 0
      ? { ok: true, address: destination.address }
      : { ok: false, reason: 'invalid_recipient' };
  }
  if (destination?.kind === 'typed_test') {
    return (await sampleTypedTestRule(destination.address, refusedAddresses))
      ? { ok: true, address: destination.address }
      : { ok: false, reason: 'invalid_recipient' };
  }
  return { ok: false, reason: 'destination_unknown' };
}
