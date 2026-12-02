// @vitest-environment node
// Release 2, the public signup form (S1-S8) on the kit's side, with the memory database and a fake sender.
// Invented people only; no network.
import { describe, expect, it } from 'vitest';
import { whoWouldBeMailed } from '../audience';
import { cleanVisitorName, confirmSubscription, signup } from '../signup';
import { memoryDb, seedBlock, seedContact, seedErased, seedLists, seedMember, type MemoryDb } from './memory-db';
import { ADDRESS, advance, BASE, publicHost, tokenIn, VERSION } from './public-fixtures';

function setup() {
  const db = memoryDb();
  const lists = seedLists(db);
  const fake = publicHost(db);
  return { db, lists, ...fake };
}

const ok = (email: string, extra: Record<string, unknown> = {}) => ({ email, consent: true, website: '', ...extra });

async function mailed(db: MemoryDb, listIds: string[]) {
  const result = await whoWouldBeMailed(db.client, listIds);
  if (!result.ok) throw new Error('audience failed');
  return result.recipients.map((r) => r.address);
}

describe('S1: a new address', () => {
  it('S1: one contact, one pending membership with the consent, one confirmation email, in no send', async () => {
    const { db, lists, host, sent } = setup();
    const result = await signup(db.client, host, ok(ADDRESS, { name: 'Ana Prueba' }));

    expect(result.answer).toEqual({ status: 200, body: { ok: true, state: 'received' } });
    expect(result.outcome).toBe('created');

    expect(db.tables.email_contacts).toHaveLength(1);
    const contact = db.tables.email_contacts[0];
    expect(contact).toMatchObject({
      email: ADDRESS,
      email_normalized: ADDRESS,
      first_name: 'Ana Prueba',
      source: 'other',
      legal_basis: 'consent_form',
      consent_notice_version: VERSION,
      basis_recorded_at: db.clock.now.toISOString(),
      unsubscribed_at: null,
    });

    expect(db.tables.email_list_members).toHaveLength(1);
    const member = db.tables.email_list_members[0];
    expect(member).toMatchObject({
      list_id: lists.general.id,
      contact_id: contact.id,
      state: 'pending',
      joined_via: 'signup_form',
      legal_basis: 'consent_form',
      consent_notice_version: VERSION,
      basis_recorded_at: db.clock.now.toISOString(),
      confirmation_sent_at: db.clock.now.toISOString(),
      confirmed_at: null,
      subscribed_at: null,
    });
    expect(member.confirmation_token).toMatch(/^[0-9a-f-]{36}$/);

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(ADDRESS);
    expect(sent[0].subject).toBe(host.wording.confirmationEmail.subject);
    expect(tokenIn(sent[0])).toBe(member.confirmation_token);
    expect(sent[0].html).toContain(`${BASE}/boletin/confirmar?t=${member.confirmation_token}`);
    // The person's own way out rides along (RFC 8058 headers, the contact's never-expiring token).
    expect(sent[0].headers).toEqual({
      'List-Unsubscribe': `<${BASE}/api/boletin/baja?t=${contact.unsubscribe_token}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });

    expect(await mailed(db, [lists.general.id])).toEqual([]);
  });
});

describe('S2: the consent box is never ticked for them', () => {
  it.each([[undefined], [false], ['false'], ['true '], ['yes'], [1], [null], [{}]])('S2: consent %j stores nothing and sends nothing', async (consent) => {
    const { db, host, sent } = setup();
    const before = db.snapshot();
    const result = await signup(db.client, host, { email: ADDRESS, consent, website: '' });
    expect(result.answer).toEqual({ status: 400, body: { ok: false, error: 'consent_missing', message: host.wording.consentMissing } });
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });

  it("S2: only true, or a browser checkbox's own 'on', counts as ticked", async () => {
    const { db, host, sent } = setup();
    expect((await signup(db.client, host, { email: 'uno@example.test', consent: 'on' })).outcome).toBe('created');
    expect(sent).toHaveLength(1);
  });
});

describe('S3: same answer for everybody', () => {
  it('S3: new, pending, subscribed, left by own choice, bounced, complained and erased get byte-identical answers', async () => {
    const { db, lists, host } = setup();
    const pending = seedContact(db, 'pendiente@example.test');
    seedMember(db, lists.general.id, pending.id, 'pending', { confirmation_sent_at: '2026-11-20T00:00:00.000Z', confirmation_token: '11111111-1111-4111-8111-111111111111' });
    const subscribed = seedContact(db, 'suscrita@example.test');
    seedMember(db, lists.general.id, subscribed.id, 'subscribed', { confirmed_at: '2026-11-02T00:00:00.000Z' });
    const left = seedContact(db, 'se-fue@example.test', { unsubscribed_at: '2026-11-03T00:00:00.000Z' });
    seedMember(db, lists.general.id, left.id, 'unsubscribed');
    seedContact(db, 'rebote@correos-prueba.invalid');
    seedBlock(db, 'rebote@correos-prueba.invalid', 'bounce');
    seedBlock(db, 'queja@correos-prueba.invalid', 'complaint');
    seedErased(db, 'borrada@correos-prueba.invalid');

    const bodies = new Set<string>();
    for (const email of ['nueva@example.test', 'pendiente@example.test', 'suscrita@example.test', 'se-fue@example.test', 'rebote@correos-prueba.invalid', 'queja@correos-prueba.invalid', 'borrada@correos-prueba.invalid']) {
      const { answer } = await signup(db.client, host, ok(email));
      bodies.add(`${answer.status} ${JSON.stringify(answer.body)}`);
    }
    expect([...bodies]).toEqual(['200 {"ok":true,"state":"received"}']);
  });

  it('S3: already subscribed: nothing changes, no email', async () => {
    const { db, lists, host, sent } = setup();
    const contact = seedContact(db, ADDRESS);
    seedMember(db, lists.general.id, contact.id, 'subscribed', { confirmed_at: '2026-11-02T00:00:00.000Z' });
    const before = db.snapshot();
    expect((await signup(db.client, host, ok(ADDRESS))).outcome).toBe('already_subscribed');
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });

  it('S3: pending: a fresh confirmation email outside the per-address window, still pending', async () => {
    const { db, host, sent } = setup();
    await signup(db.client, host, ok(ADDRESS));
    const first = tokenIn(sent[0]);
    advance(db, 8 * 60 + 1);
    const again = await signup(db.client, host, ok(ADDRESS));
    expect(again.outcome).toBe('resent');
    expect(sent).toHaveLength(2);
    const member = db.tables.email_list_members[0];
    expect(member.state).toBe('pending');
    expect(member.confirmation_token).toBe(tokenIn(sent[1]));
    expect(member.confirmation_token).not.toBe(first);
    expect(db.tables.email_list_members).toHaveLength(1);
  });

  it('S3: left by own choice: pending again with the new consent version and time, an email, mailed nothing until confirmed', async () => {
    const { db, lists, host, sent } = setup();
    const contact = seedContact(db, ADDRESS, { unsubscribed_at: '2026-11-03T00:00:00.000Z' });
    seedMember(db, lists.general.id, contact.id, 'unsubscribed', { consent_notice_version: null });
    const result = await signup(db.client, host, ok(ADDRESS));
    expect(result.outcome).toBe('rejoined');
    const member = db.tables.email_list_members[0];
    expect(member).toMatchObject({
      state: 'pending',
      legal_basis: 'consent_form',
      consent_notice_version: VERSION,
      basis_recorded_at: db.clock.now.toISOString(),
      joined_via: 'signup_form',
    });
    expect(sent).toHaveLength(1);
    // The contact's own "left" stamp stays until the person confirms.
    expect(db.tables.email_contacts[0].unsubscribed_at).toBe('2026-11-03T00:00:00.000Z');
    expect(await mailed(db, [lists.general.id])).toEqual([]);

    await confirmSubscription(db.client, host, tokenIn(sent[0]));
    expect(db.tables.email_contacts[0].unsubscribed_at).toBeNull();
    expect(await mailed(db, [lists.general.id])).toEqual([ADDRESS]);
  });

  it.each([
    ['a bounce', (db: MemoryDb) => { seedContact(db, ADDRESS); seedBlock(db, ADDRESS, 'bounce'); }],
    ['a complaint, no contact row', (db: MemoryDb) => { seedBlock(db, ADDRESS, 'complaint'); }],
    ['an erased person', (db: MemoryDb) => { seedErased(db, ADDRESS); }],
    ['a contact suppressed on its own row', (db: MemoryDb) => { seedContact(db, ADDRESS, { suppressed_at: '2026-11-01T00:00:00.000Z', suppression_reason: 'bounce' }); }],
  ])('S3: blocked for good (%s): nothing stored, nothing sent', async (_label, prepare) => {
    const { db, host, sent } = setup();
    prepare(db);
    const before = db.snapshot();
    const result = await signup(db.client, host, ok(`  ${ADDRESS.toUpperCase()}​`));
    expect(result.outcome).toBe('blocked');
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });
});

describe('S4: only public lists', () => {
  it('S4: a request naming Directivos, an archived list, an unknown id or a non-id adds nobody', async () => {
    const { db, lists, host, sent } = setup();
    const before = db.snapshot();
    for (const listId of [lists.directivos.id, lists.archivada.id, '22222222-2222-4222-8222-222222222222', 'Directivos', 7]) {
      const result = await signup(db.client, host, ok(ADDRESS, { listId }));
      expect(result.answer).toEqual({ status: 200, body: { ok: true, state: 'received' } });
      expect(result.outcome).toBe('no_list');
    }
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });

  it('S4: another public list may be named; without a list the form joins Boletín general', async () => {
    const { db, lists, host } = setup();
    await signup(db.client, host, ok(ADDRESS, { listId: lists.talleres.id }));
    await signup(db.client, host, ok('otra@example.test'));
    expect(db.tables.email_list_members.map((m) => m.list_id)).toEqual([lists.talleres.id, lists.general.id]);
  });
});

describe('S5: the trap field', () => {
  it.each([['https://spam.example.test'], [' x '], [['a']], [{ a: 1 }], [5]])('S5: website %j: the same answer, nothing read, stored or sent', async (website) => {
    const { db, host, sent } = setup();
    const before = db.snapshot();
    const result = await signup(db.client, host, { email: ADDRESS, consent: true, website });
    expect(result.answer).toEqual({ status: 200, body: { ok: true, state: 'received' } });
    expect(result.outcome).toBe('trap');
    expect(db.snapshot()).toBe(before);
    expect(db.writes).toEqual([]);
    expect(sent).toHaveLength(0);
  });
});

describe('S6: the rate limit (durable layers)', () => {
  it('S6: one address gets at most 3 confirmation emails in 24 hours, whoever asks, and the answer stays the same', async () => {
    const { db, host, sent } = setup();
    for (let minute = 0; minute < 24 * 60; minute += 30) {
      const result = await signup(db.client, host, ok(ADDRESS));
      expect(result.answer).toEqual({ status: 200, body: { ok: true, state: 'received' } });
      advance(db, 30);
    }
    expect(sent).toHaveLength(3);
  });

  it('S6: the window holds across lists of the same person', async () => {
    const { db, lists, host, sent } = setup();
    await signup(db.client, host, ok(ADDRESS));
    const second = await signup(db.client, host, ok(ADDRESS, { listId: lists.talleres.id }));
    expect(second.outcome).toBe('limited');
    expect(sent).toHaveLength(1);
    expect(db.tables.email_list_members).toHaveLength(1);
  });

  it('S6: from 60 public-form signups in the last hour on, nothing is stored or sent, with a plain message', async () => {
    const { db, lists, host, sent } = setup();
    for (let index = 0; index < 60; index += 1) {
      const contact = seedContact(db, `relleno${index}@example.test`);
      const at = new Date(db.clock.now.getTime() - 50 * 60 * 1000).toISOString();
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: at, confirmation_sent_at: at });
    }
    const before = db.snapshot();
    const result = await signup(db.client, host, ok(ADDRESS));
    expect(result.answer).toEqual({ status: 429, body: { ok: false, error: 'too_many', message: host.wording.tooManyAttempts } });
    expect(JSON.stringify(result.answer)).not.toContain('example.test');
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);

    advance(db, 11); // the 60 are now older than an hour
    expect((await signup(db.client, host, ok(ADDRESS))).outcome).toBe('created');
  });

  it('S6: from 300 in the last 24 hours on, the same refusal', async () => {
    const { db, lists, host, sent } = setup();
    for (let index = 0; index < 300; index += 1) {
      const contact = seedContact(db, `dia${index}@example.test`);
      const at = new Date(db.clock.now.getTime() - (2 + (index % 20)) * 60 * 60 * 1000).toISOString();
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: at, confirmation_sent_at: at });
    }
    const result = await signup(db.client, host, ok(ADDRESS));
    expect(result.outcome).toBe('too_many');
    expect(sent).toHaveLength(0);
  });

  it('S6: memberships added by admins do not count toward the ceiling', async () => {
    const { db, lists, host } = setup();
    for (let index = 0; index < 80; index += 1) {
      const contact = seedContact(db, `admin${index}@example.test`);
      seedMember(db, lists.general.id, contact.id, 'subscribed', { created_at: db.clock.now.toISOString() });
    }
    expect((await signup(db.client, host, ok(ADDRESS))).outcome).toBe('created');
  });
});

describe('S6: one claim per email (overlapping requests and the ceiling)', () => {
  const RECEIVED = '200 {"ok":true,"state":"received"}';
  const hoursAgo = (db: MemoryDb, hours: number) => new Date(db.clock.now.getTime() - hours * 60 * 60 * 1000).toISOString();
  const answersOf = (results: { answer: { status: number; body: unknown } }[]) =>
    [...new Set(results.map(({ answer }) => `${answer.status} ${JSON.stringify(answer.body)}`))];

  it('S6: five overlapping requests for one pending address send one email, with the same answer for each', async () => {
    const { db, lists, host, sent } = setup();
    const contact = seedContact(db, ADDRESS);
    seedMember(db, lists.general.id, contact.id, 'pending', {
      joined_via: 'signup_form',
      created_at: hoursAgo(db, 72),
      confirmation_sent_at: hoursAgo(db, 9),
      confirmation_token: '22222222-2222-4222-8222-222222222222',
    });
    const results = await Promise.all(Array.from({ length: 5 }, () => signup(db.client, host, ok(ADDRESS))));
    expect(answersOf(results)).toEqual([RECEIVED]);
    expect(sent).toHaveLength(1);
    expect(results.filter((r) => r.outcome === 'resent')).toHaveLength(1);
    const member = db.tables.email_list_members[0];
    expect(member.state).toBe('pending');
    expect(member.confirmation_token).toBe(tokenIn(sent[0]));
  });

  it('S6: five overlapping requests for one address that left send one email, with the same answer for each', async () => {
    const { db, lists, host, sent } = setup();
    const contact = seedContact(db, ADDRESS, { unsubscribed_at: '2026-11-03T00:00:00.000Z' });
    seedMember(db, lists.general.id, contact.id, 'unsubscribed', { confirmation_sent_at: hoursAgo(db, 48) });
    const results = await Promise.all(Array.from({ length: 5 }, () => signup(db.client, host, ok(ADDRESS))));
    expect(answersOf(results)).toEqual([RECEIVED]);
    expect(sent).toHaveLength(1);
    expect(db.tables.email_list_members[0].state).toBe('pending');
  });

  it('S6: overlapping first signups for one new address send one email, with the same answer for each', async () => {
    const { db, host, sent } = setup();
    const results = await Promise.all(Array.from({ length: 5 }, () => signup(db.client, host, ok(ADDRESS))));
    expect(answersOf(results)).toEqual([RECEIVED]);
    expect(sent).toHaveLength(1);
    expect(db.tables.email_contacts).toHaveLength(1);
    expect(db.tables.email_list_members).toHaveLength(1);
  });

  it('S6: overlapping first signups for one new address on two public lists send at most one email', async () => {
    const { db, lists, host, sent } = setup();
    const results = await Promise.all([
      signup(db.client, host, ok(ADDRESS)),
      signup(db.client, host, ok(ADDRESS, { listId: lists.talleres.id })),
    ]);
    expect(answersOf(results)).toEqual([RECEIVED]);
    expect(sent.length).toBeLessThanOrEqual(1);
    // No further email to the address within the window, on either list.
    await signup(db.client, host, ok(ADDRESS));
    await signup(db.client, host, ok(ADDRESS, { listId: lists.talleres.id }));
    expect(sent.length).toBeLessThanOrEqual(1);
  });

  it('S6: a resend uses the ceiling: from 60 resends in the last hour on, the form refuses', async () => {
    const { db, lists, host, sent } = setup();
    for (let index = 0; index < 60; index += 1) {
      const contact = seedContact(db, `reenvio${index}@example.test`);
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: hoursAgo(db, 72), confirmation_sent_at: hoursAgo(db, 0.5) });
    }
    const result = await signup(db.client, host, ok(ADDRESS));
    expect(result.outcome).toBe('too_many');
    expect(sent).toHaveLength(0);
  });

  it('S6: re-requests for 61 old pending addresses send 60 emails; the 61st is refused', async () => {
    const { db, lists, host, sent } = setup();
    for (let index = 0; index < 61; index += 1) {
      const contact = seedContact(db, `antigua${index}@example.test`);
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: hoursAgo(db, 72), confirmation_sent_at: hoursAgo(db, 9) });
    }
    const outcomes: string[] = [];
    for (let index = 0; index < 61; index += 1) outcomes.push((await signup(db.client, host, ok(`antigua${index}@example.test`))).outcome);
    expect(outcomes.slice(0, 60).every((outcome) => outcome === 'resent')).toBe(true);
    expect(outcomes[60]).toBe('too_many');
    expect(sent).toHaveLength(60);
  });

  it('S6: the day counts the earlier resends a later one overwrote (an upper bound, never fewer)', async () => {
    // 100 old memberships resent two hours ago: each may have had two earlier resends in the last 24 hours.
    const { db, lists, host, sent } = setup();
    for (let index = 0; index < 100; index += 1) {
      const contact = seedContact(db, `vieja${index}@example.test`);
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: hoursAgo(db, 72), confirmation_sent_at: hoursAgo(db, 2) });
    }
    expect((await signup(db.client, host, ok(ADDRESS))).outcome).toBe('too_many');
    expect(sent).toHaveLength(0);
  });

  it('S6: 100 new signups two hours ago count as 100, not more', async () => {
    const { db, lists, host } = setup();
    for (let index = 0; index < 100; index += 1) {
      const contact = seedContact(db, `nueva${index}@example.test`);
      const at = hoursAgo(db, 2);
      seedMember(db, lists.general.id, contact.id, 'pending', { joined_via: 'signup_form', created_at: at, confirmation_sent_at: at });
    }
    expect((await signup(db.client, host, ok(ADDRESS))).outcome).toBe('created');
  });
});

describe('S7: bad input', () => {
  it.each([
    ['not an address', 'no-es-un-correo'],
    ['longer than 254 characters', `${'a'.repeat(250)}@example.test`],
    ['a hidden character inside', 'ana​.prueba@example.test'],
    ['a line break inside', 'ana\n@example.test'],
    ['markup', '<b>ana</b>@example.test'],
    ['not text', 42],
  ])('S7: %s is refused, nothing stored, nothing echoed', async (_label, email) => {
    const { db, host, sent } = setup();
    const before = db.snapshot();
    const result = await signup(db.client, host, { email, consent: true });
    expect(result.answer).toEqual({ status: 400, body: { ok: false, error: 'invalid_address', message: host.wording.invalidAddress } });
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });

  it('S7: hidden characters at the ends are cleaned as release 1 does; the stored address is clean', async () => {
    const { db, host, sent } = setup();
    await signup(db.client, host, ok(` ﻿ ${ADDRESS.toUpperCase()} ​`));
    expect(db.tables.email_contacts[0].email).toBe(ADDRESS.toUpperCase());
    expect(db.tables.email_contacts[0].email_normalized).toBe(ADDRESS);
    expect(sent[0].to).toBe(ADDRESS.toUpperCase());
  });

  it('S7: a name with markup is cleaned before it is stored, and never reaches the email', async () => {
    const { db, host, sent } = setup();
    await signup(db.client, host, ok(ADDRESS, { name: '<b>Ana</b> <img src=x onerror=alert(1)>Prueba​<' }));
    const stored = db.tables.email_contacts[0].first_name;
    expect(stored).toBe('Ana Prueba');
    expect(sent[0].html).not.toMatch(/Ana|onerror|<b>/);
    expect(sent[0].text).not.toContain('Ana');
  });

  it('S7: the name cleaner', () => {
    expect(cleanVisitorName('  Ana  ')).toBe('Ana');
    expect(cleanVisitorName('<script>x</script>')).toBe('x');
    expect(cleanVisitorName('\u0000\u0007')).toBeNull();
    expect(cleanVisitorName(5)).toBeNull();
    expect(cleanVisitorName('ñ'.repeat(150))).toBe('ñ'.repeat(100));
  });
});

describe('S8: adults only', () => {
  it('S8: the one box (18 or older AND accepts) missing: the server stores nothing', async () => {
    const { db, host, sent } = setup();
    const before = db.snapshot();
    const result = await signup(db.client, host, { email: ADDRESS, name: 'Ana', website: '' });
    expect(result.outcome).toBe('consent_missing');
    expect(db.snapshot()).toBe(before);
    expect(sent).toHaveLength(0);
  });
});

describe('S3: the send never changes the answer', () => {
  it.each([
    [{ status: 'refused', reason: 'policy' } as const],
    [{ status: 'not_configured' } as const],
    [{ status: 'refused', reason: 'throw' } as const],
  ])('S3: send result %j: same answer, logged without the address or the token', async (sendResult) => {
    const { db, host, logs, setSendResult, sent } = setup();
    setSendResult(sendResult);
    const result = await signup(db.client, host, ok(ADDRESS));
    expect(result.answer).toEqual({ status: 200, body: { ok: true, state: 'received' } });
    expect(sent).toHaveLength(1);
    expect(logs).toHaveLength(1);
    const token = db.tables.email_list_members[0].confirmation_token;
    for (const line of logs) {
      expect(line).not.toContain(ADDRESS);
      expect(line).not.toContain(token);
    }
  });
});
