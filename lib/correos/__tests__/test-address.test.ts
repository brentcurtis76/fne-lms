// @vitest-environment node
// Release 10: reading the one typed address of a test, and "is it blocked or unsubscribed?" (invented addresses).
import { describe, expect, it } from 'vitest';
import { addressFingerprint } from '../contacts';
import { MAX_TEST_ADDRESS_LENGTH, readTestAddress, sameAddress, testAddressBlocked } from '../test-address';

describe('readTestAddress', () => {
  it('takes one plain address, trimmed of the spaces around it, its letter case kept', () => {
    expect(readTestAddress('persona.prueba@example.test')).toBe('persona.prueba@example.test');
    expect(readTestAddress('  Persona.Prueba@Example.test  ')).toBe('Persona.Prueba@Example.test');
    expect(readTestAddress("o'prueba+etiqueta@correos-prueba.invalid")).toBe("o'prueba+etiqueta@correos-prueba.invalid");
  });

  it('takes an address of exactly the limit and refuses one character more', () => {
    const domain = '@example.test';
    expect(MAX_TEST_ADDRESS_LENGTH).toBe(254);
    expect(readTestAddress(`${'a'.repeat(254 - domain.length)}${domain}`)).not.toBeNull();
    expect(readTestAddress(`${'a'.repeat(255 - domain.length)}${domain}`)).toBeNull();
  });

  it('refuses anything that is not exactly one plain address', () => {
    for (const value of [
      undefined,
      null,
      42,
      ['persona@example.test'],
      { to: 'persona@example.test' },
      '',
      '   ',
      'persona@example.test,otra@example.test',
      'persona@example.test; otra@example.test',
      'persona@example.test otra@example.test',
      'persona@example.test\n',
      '\tpersona@example.test',
      'persona@example.test\r\nCc: otra@example.test',
      'persona@example.test\u2028',
      'persona\u0000@example.test',
      'Persona <persona@example.test>',
      '<persona@example.test>',
      '"Persona" persona@example.test',
      'persona(comentario)@example.test',
      'persona@[127.0.0.1]',
      'persona\\@example.test',
      'persona@@example.test',
      'persona@otra@example.test',
      'persona@example',
      'persona.example.test',
      `${'x'.repeat(400)}@example.test`,
    ]) {
      expect(readTestAddress(value), JSON.stringify(value)).toBeNull();
    }
  });
});

describe('sameAddress', () => {
  it('compares as the database does: trimmed, lower case', () => {
    expect(sameAddress(' Admin@Example.TEST', 'admin@example.test ')).toBe(true);
    expect(sameAddress('admin@example.test', 'admin2@example.test')).toBe(false);
  });
});

/** A database stand-in for the two reads; each answer is given per table. */
function db(answers: Record<string, () => { data?: unknown; error?: unknown }>) {
  const calls: { table: string; eq: unknown[] }[] = [];
  return {
    calls,
    client: {
      from(table: string) {
        const call = { table, eq: [] as unknown[] };
        calls.push(call);
        const chain: any = {
          select: () => chain,
          eq: (...args: unknown[]) => {
            call.eq = args;
            return chain;
          },
          limit: async () => answers[table](),
        };
        return chain;
      },
    } as any,
  };
}

describe('testAddressBlocked', () => {
  const none = () => ({ data: [], error: null });

  it('none when neither table holds the address', async () => {
    const fake = db({ email_contacts: none, email_suppression: none });
    await expect(testAddressBlocked(fake.client, ' Persona@Example.test ')).resolves.toBe('none');
    expect(fake.calls).toEqual([
      { table: 'email_contacts', eq: ['email_normalized', 'persona@example.test'] },
      { table: 'email_suppression', eq: ['email_hash', addressFingerprint('persona@example.test')] },
    ]);
  });

  it('blocked for every mark, one answer', async () => {
    for (const row of [{ suppressed_at: 'x' }, { unsubscribed_at: 'x' }, { anonymized_at: 'x' }]) {
      await expect(testAddressBlocked(db({ email_contacts: () => ({ data: [row] }), email_suppression: none }).client, 'p@example.test')).resolves.toBe('blocked');
    }
    await expect(
      testAddressBlocked(db({ email_contacts: none, email_suppression: () => ({ data: [{ email_hash: 'h' }] }) }).client, 'p@example.test')
    ).resolves.toBe('blocked');
  });

  it('error when either read fails, answers no list, or throws', async () => {
    const failing = () => ({ data: null, error: { message: 'x' } });
    const throwing = () => {
      throw new Error('boom');
    };
    for (const answers of [
      { email_contacts: failing, email_suppression: none },
      { email_contacts: none, email_suppression: failing },
      { email_contacts: () => ({ data: null }), email_suppression: none },
      { email_contacts: none, email_suppression: () => ({ data: {} }) },
      { email_contacts: () => ({ data: [null] }), email_suppression: none },
      { email_contacts: throwing, email_suppression: none },
    ]) {
      await expect(testAddressBlocked(db(answers).client, 'p@example.test')).resolves.toBe('error');
    }
  });
});
