// @vitest-environment node
/**
 * Release 10: the sample host's rule for the admin's test email (`typed-test.ts`). The admin's own address is
 * allowed; ONE typed address only by the sample's own rule (one plain address, not refused by the host's outbound
 * rule; a failure refuses); any other destination kind is refused and never treated as the admin's address.
 * Invented addresses only.
 */
import { describe, expect, it } from 'vitest';
import { sampleTypedTestRule, singleDestination } from '../typed-test';

const TYPED = 'persona.prueba@example.test';
const none = async () => [] as string[];
const message = (to: unknown) => ({ to, subject: '[PRUEBA] Asunto', html: '<p>Hola</p>', text: 'Hola' }) as never;

describe('sampleTypedTestRule', () => {
  it('allows exactly one plain address the outbound rule does not refuse', async () => {
    await expect(sampleTypedTestRule(TYPED, none)).resolves.toBe(true);
    await expect(sampleTypedTestRule(`${'a'.repeat(254 - '@example.test'.length)}@example.test`, none)).resolves.toBe(true);
  });

  it('refuses a list, an array, a display-name form, a line break, a control character or anything too long', async () => {
    for (const value of [
      [TYPED],
      { address: TYPED },
      null,
      42,
      '',
      ` ${TYPED}`,
      `${TYPED},otra@example.test`,
      `${TYPED};otra@example.test`,
      `${TYPED} otra@example.test`,
      `Persona <${TYPED}>`,
      `"Persona"@example.test`,
      `${TYPED}\n`,
      `${TYPED}\r\nBcc: otra@example.test`,
      'persona\u0000@example.test',
      'persona@@example.test',
      'persona@example',
      `${'a'.repeat(255 - '@example.test'.length)}@example.test`,
    ]) {
      await expect(sampleTypedTestRule(value, none), JSON.stringify(value)).resolves.toBe(false);
    }
  });

  it('refuses what the outbound rule refuses, and refuses when the rule fails', async () => {
    await expect(sampleTypedTestRule(TYPED, async (addresses) => addresses)).resolves.toBe(false);
    await expect(
      sampleTypedTestRule(TYPED, async () => {
        throw new Error('lookup failed');
      })
    ).resolves.toBe(false);
    await expect(sampleTypedTestRule(TYPED, async () => null as never)).resolves.toBe(false);
  });

  it('asks the outbound rule about that one address only', async () => {
    const asked: string[][] = [];
    await sampleTypedTestRule(TYPED, async (addresses) => {
      asked.push(addresses);
      return [];
    });
    expect(asked).toEqual([[TYPED]]);
  });
});

describe('singleDestination', () => {
  it('the own account address: allowed as it is', async () => {
    await expect(singleDestination(message({ kind: 'own_account', address: 'admin@example.test', userId: 'u-1' }), none)).resolves.toEqual({
      ok: true,
      address: 'admin@example.test',
    });
  });

  it('a typed test address: allowed only by the rule', async () => {
    await expect(singleDestination(message({ kind: 'typed_test', address: TYPED, adminId: 'u-1' }), none)).resolves.toEqual({ ok: true, address: TYPED });
    await expect(singleDestination(message({ kind: 'typed_test', address: `${TYPED},otra@example.test`, adminId: 'u-1' }), none)).resolves.toEqual({
      ok: false,
      reason: 'invalid_recipient',
    });
    await expect(singleDestination(message({ kind: 'typed_test', address: TYPED, adminId: 'u-1' }), async (a) => a)).resolves.toEqual({
      ok: false,
      reason: 'invalid_recipient',
    });
  });

  it('a destination of no known kind (or none) is refused, never sent to the admin instead', async () => {
    for (const to of [{ address: TYPED, userId: 'u-1' }, { kind: 'list', address: TYPED }, undefined, null, TYPED]) {
      await expect(singleDestination(message(to), none)).resolves.toEqual({ ok: false, reason: 'destination_unknown' });
    }
    await expect(singleDestination(message({ kind: 'own_account', address: '' }), none)).resolves.toEqual({ ok: false, reason: 'invalid_recipient' });
  });
});
