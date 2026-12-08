// @vitest-environment node
// Release 10: reading the one typed address of a test, and "is it blocked or unsubscribed?" (invented addresses).
import { describe, expect, it } from 'vitest';
import { addressFingerprint } from '../contacts';
import { LEGACY_CONTACT_READ, MAX_TEST_ADDRESS_LENGTH, readTestAddress, sameAddress, testAddressBlocked } from '../test-address';

/** The hidden characters of fix 1 (F1): zero-width space, no-break space, word joiner, byte-order mark, right-to-left override. */
const HIDDEN_CHARACTERS = ['\u200b', '\u00a0', '\u2060', '\ufeff', '\u202e'];

/** The same address with one hidden character at the start, in the middle and at the end. */
function withHiddenCharacters(address: string): string[] {
  const at = address.indexOf('@');
  return HIDDEN_CHARACTERS.flatMap((hidden) => [`${hidden}${address}`, `${address.slice(0, at)}${hidden}${address.slice(at)}`, `${address}${hidden}`]);
}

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

  it('F1: refuses a hidden character anywhere (start, middle, end), also around ordinary spaces', () => {
    for (const value of withHiddenCharacters('persona@example.test')) {
      expect(readTestAddress(value), JSON.stringify(value)).toBeNull();
      expect(readTestAddress(`  ${value}  `), JSON.stringify(value)).toBeNull();
    }
    for (const value of ['persona@exam\u200bple.test', ' \u00a0persona@example.test', 'persona@example.test\u3000', '\u2009persona@example.test']) {
      expect(readTestAddress(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('F1: refuses a domain that ends in a dot or holds an empty label', () => {
    for (const value of ['persona@example.test.', 'persona@example..test', 'persona@.example.test', ' persona@example.test. ']) {
      expect(readTestAddress(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('F1: what it answers is exactly what every later step compares: nothing left to normalise but letter case', () => {
    for (const value of ['persona@example.test', '  Persona@Example.Test ', "o'p+e@a.b.example.test"]) {
      const address = readTestAddress(value);
      expect(address).not.toBeNull();
      expect(address).toBe(value.replace(/^ +| +$/g, ''));
    }
  });
});

describe('sameAddress', () => {
  it('compares as the database does: trimmed, lower case', () => {
    expect(sameAddress(' Admin@Example.TEST', 'admin@example.test ')).toBe(true);
    expect(sameAddress('admin@example.test', 'admin2@example.test')).toBe(false);
  });
});

/**
 * A database stand-in for the three reads (contacts by exact address, contacts by pattern, the block list); each
 * answer is given per table, the pattern read as `email_contacts:pattern` (no rows when absent). The pattern read
 * answers with the rows as given, at most its limit.
 */
function db(answers: Record<string, () => { data?: unknown; error?: unknown }>) {
  const calls: { table: string; eq?: unknown[]; ilike?: unknown[]; limit?: number }[] = [];
  return {
    calls,
    client: {
      from(table: string) {
        const call: { table: string; eq?: unknown[]; ilike?: unknown[]; limit?: number } = { table };
        calls.push(call);
        const chain: any = {
          select: () => chain,
          eq: (...args: unknown[]) => {
            call.eq = args;
            return chain;
          },
          ilike: (...args: unknown[]) => {
            call.ilike = args;
            return chain;
          },
          limit: async (count: number) => {
            call.limit = count;
            if (call.ilike) {
              const answer = answers[`${table}:pattern`] ? answers[`${table}:pattern`]() : { data: [], error: null };
              return Array.isArray(answer.data) ? { ...answer, data: answer.data.slice(0, count) } : answer;
            }
            return answers[table]();
          },
        };
        return chain;
      },
    } as any,
  };
}

/**
 * A database stand-in that behaves as PostgreSQL would for these reads: `eq` exact, `ilike` with `%`, `_` and `\`
 * escapes in any letter case, `limit` honoured. Rows of `email_contacts` and `email_suppression` as given.
 */
function likeDb(contacts: Record<string, unknown>[], suppression: Record<string, unknown>[] = []) {
  const patterns: string[] = [];
  const likeToRegExp = (pattern: string) => {
    let source = '';
    for (let index = 0; index < pattern.length; index += 1) {
      const char = pattern[index];
      if (char === '\\') {
        index += 1;
        source += (pattern[index] ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      } else if (char === '%') source += '[\\s\\S]*';
      else if (char === '_') source += '[\\s\\S]';
      else source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${source}$`, 'iu');
  };
  return {
    patterns,
    client: {
      from(table: string) {
        const filters: ((row: Record<string, unknown>) => boolean)[] = [];
        const chain: any = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters.push((row) => row[column] === value);
            return chain;
          },
          ilike: (column: string, pattern: string) => {
            patterns.push(pattern);
            const expression = likeToRegExp(pattern);
            filters.push((row) => typeof row[column] === 'string' && expression.test(row[column] as string));
            return chain;
          },
          limit: async (count: number) => {
            const rows = table === 'email_contacts' ? contacts : suppression;
            return { data: rows.filter((row) => filters.every((filter) => filter(row))).slice(0, count), error: null };
          },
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
      { table: 'email_contacts', eq: ['email_normalized', 'persona@example.test'], limit: 2 },
      { table: 'email_contacts', ilike: ['email_normalized', '%persona@example.test%'], limit: LEGACY_CONTACT_READ },
      { table: 'email_suppression', eq: ['email_hash', addressFingerprint('persona@example.test')], limit: 1 },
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
      { email_contacts: () => ({ data: [{}, {}] }), email_suppression: none },
      { email_contacts: none, 'email_contacts:pattern': failing, email_suppression: none },
      { email_contacts: none, 'email_contacts:pattern': () => ({ data: null }), email_suppression: none },
      { email_contacts: none, 'email_contacts:pattern': () => ({ data: [null] }), email_suppression: none },
      { email_contacts: none, 'email_contacts:pattern': () => ({ data: [{ email_normalized: null }] }), email_suppression: none },
      { email_contacts: none, 'email_contacts:pattern': throwing, email_suppression: none },
    ]) {
      await expect(testAddressBlocked(db(answers).client, 'p@example.test')).resolves.toBe('error');
    }
  });

  describe('F2: contacts stored before the hidden-character rule, with hidden characters around the address', () => {
    const MARKS = { suppressed_at: null, unsubscribed_at: null, anonymized_at: null };
    const legacy = (stored: string, marks: Record<string, unknown>) => ({ email_normalized: stored, ...MARKS, ...marks });

    it('a legacy unsubscribed row and a legacy suppressed row block, with spaces around and other capitals', async () => {
      for (const marks of [{ unsubscribed_at: '2026-11-01T10:00:00Z' }, { suppressed_at: '2026-11-01T10:00:00Z' }]) {
        for (const stored of ['\u00a0baja@example.org\u00a0', '\u00a0Baja@Example.ORG\u00a0', '\u200b\u3000BAJA@example.org\ufeff']) {
          const fake = likeDb([legacy(stored, marks)]);
          for (const typed of ['baja@example.org', 'Baja@EXAMPLE.org']) {
            await expect(testAddressBlocked(fake.client, typed), `${JSON.stringify(stored)} ${typed}`).resolves.toBe('blocked');
          }
        }
      }
    });

    it('a legacy row with no mark does not block; another person\'s row that only contains the address does not block', async () => {
      await expect(testAddressBlocked(likeDb([legacy('\u00a0baja@example.org\u00a0', {})]).client, 'baja@example.org')).resolves.toBe('none');
      const others = [legacy('\u00a0xbaja@example.org\u00a0', { unsubscribed_at: 'x' }), legacy('baja@example.org.cl', { suppressed_at: 'x' })];
      await expect(testAddressBlocked(likeDb(others).client, 'baja@example.org')).resolves.toBe('none');
    });

    it('a read by pattern that comes back full refuses (a match may have been cut off)', async () => {
      const rows = Array.from({ length: LEGACY_CONTACT_READ }, (_, index) => legacy(`\u00a0p${index}.baja@example.org\u00a0`, {}));
      await expect(testAddressBlocked(likeDb(rows).client, 'baja@example.org')).resolves.toBe('error');
      await expect(testAddressBlocked(likeDb(rows.slice(1)).client, 'baja@example.org')).resolves.toBe('none');
    });

    it('an address with % or _ in it is escaped and does not match another person\'s row', async () => {
      const other = legacy('\u00a0per-sona.xx@example.org\u00a0', { unsubscribed_at: 'x' });
      for (const typed of ['per_sona.xx@example.org', 'per%.xx@example.org', 'per*sona.xx@example.org']) {
        const fake = likeDb([other]);
        await expect(testAddressBlocked(fake.client, typed), typed).resolves.toBe('none');
      }
      const fake = likeDb([]);
      await testAddressBlocked(fake.client, 'a_b%c*d@example.org');
      expect(fake.patterns).toEqual(['%a\\_b\\%c_d@example.org%']);
      // The same person with % in the address is still found.
      const own = likeDb([legacy('\u00a0a%b@example.org\u00a0', { suppressed_at: 'x' })]);
      await expect(testAddressBlocked(own.client, 'a%b@example.org')).resolves.toBe('blocked');
    });
  });
});
