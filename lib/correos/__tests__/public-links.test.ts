// @vitest-environment node
// Release 2 on the kit's side: confirmation (C1-C5), one-click unsubscribe (U1-U6), preferences (P1-P6) and the
// kit's own rules (K1). The memory database and a fake sender; invented people only; no network.
import { describe, expect, it } from 'vitest';
import { whoWouldBeMailed } from '../audience';
import { leaveAllPreferences, readPreferences, savePreferences } from '../preferences';
import { isOneClickBody, listUnsubscribeHeaders, maskAddress, oneClickUnsubscribe, PUBLIC_ANSWERS } from '../public';
import { confirmSubscription, readConfirmation, signup } from '../signup';
import { memoryDb, seedBlock, seedContact, seedLists, seedMember, type MemoryDb } from './memory-db';
import { ADDRESS, advance, BASE, publicHost, tokenIn, VERSION } from './public-fixtures';

function setup() {
  const db = memoryDb();
  const lists = seedLists(db);
  const fake = publicHost(db);
  return { db, lists, ...fake };
}

async function mailed(db: MemoryDb, listIds: string[]) {
  const result = await whoWouldBeMailed(db.client, listIds);
  if (!result.ok) throw new Error('audience failed');
  return result.recipients.map((r) => r.address);
}

/** A person who signed up through the form and has the confirmation email. */
async function signedUp(env: ReturnType<typeof setup>, address = ADDRESS) {
  await signup(env.db.client, env.host, { email: address, consent: true, website: '' });
  const message = env.sent[env.sent.length - 1];
  return { token: tokenIn(message), contact: env.db.tables.email_contacts.find((c) => c.email === address)! };
}

/** A confirmed subscriber of Boletín general and Talleres, also on Directivos (added by an admin). */
function subscriber(env: ReturnType<typeof setup>, address = ADDRESS) {
  const contact = seedContact(env.db, address);
  const confirmed = { confirmed_at: '2026-11-02T00:00:00.000Z', joined_via: 'signup_form', legal_basis: 'consent_form', consent_notice_version: VERSION };
  seedMember(env.db, env.lists.general.id, contact.id, 'subscribed', confirmed);
  seedMember(env.db, env.lists.talleres.id, contact.id, 'subscribed', confirmed);
  seedMember(env.db, env.lists.directivos.id, contact.id, 'subscribed', { confirmed_at: '2026-11-02T00:00:00.000Z' });
  return contact;
}

const INVALID = { status: 200, body: { ok: false, state: 'invalid' } };

describe('C: confirmation', () => {
  it('C1: confirming makes the membership subscribed, stores when, and the person is then mailed', async () => {
    const env = setup();
    const { token } = await signedUp(env);
    advance(env.db, 5);
    const answer = await confirmSubscription(env.db.client, env.host, token);
    expect(answer).toEqual({ status: 200, body: { ok: true, state: 'confirmed' } });
    const member = env.db.tables.email_list_members[0];
    expect(member.state).toBe('subscribed');
    expect(member.confirmed_at).toBe(env.db.clock.now.toISOString());
    expect(member.subscribed_at).toBe(env.db.clock.now.toISOString());
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([ADDRESS]);
  });

  it('C2: reading the link (a GET, what a mail scanner does) changes nothing', async () => {
    const env = setup();
    const { token } = await signedUp(env);
    const before = env.db.snapshot();
    const writes = env.db.writes.length;
    expect(await readConfirmation(env.db.client, env.host, token)).toEqual({ status: 200, body: { ok: true, state: 'ready' } });
    expect(await readConfirmation(env.db.client, env.host, token)).toEqual({ status: 200, body: { ok: true, state: 'ready' } });
    expect(env.db.snapshot()).toBe(before);
    expect(env.db.writes.length).toBe(writes);
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([]);
  });

  it('C3: a second use changes no row and answers calmly', async () => {
    const env = setup();
    const { token } = await signedUp(env);
    await confirmSubscription(env.db.client, env.host, token);
    const after = env.db.snapshot();
    advance(env.db, 60);
    expect(await confirmSubscription(env.db.client, env.host, token)).toEqual({ status: 200, body: { ok: true, state: 'confirmed' } });
    expect(await readConfirmation(env.db.client, env.host, token)).toEqual({ status: 200, body: { ok: true, state: 'confirmed' } });
    expect(env.db.snapshot()).toBe(after);
  });

  it('C4: made-up, cut, expired, erased and blocked tokens: nothing changes, one identical answer', async () => {
    const env = setup();
    const { token } = await signedUp(env, 'expira@example.test');
    const blocked = await signedUp(env, 'bloqueada@example.test');
    seedBlock(env.db, 'bloqueada@example.test', 'complaint');
    const erased = await signedUp(env, 'borrada@example.test');
    // As email_erase_contact leaves it: the membership's token emptied, the contact anonymized, the address blocked.
    const erasedMember = env.db.tables.email_list_members.find((m) => m.confirmation_token === erased.token)!;
    erasedMember.confirmation_token = null;
    Object.assign(erased.contact, { email: null, email_normalized: null, first_name: null, unsubscribe_token: null, anonymized_at: env.db.clock.now.toISOString() });
    seedBlock(env.db, 'borrada@example.test', 'manual', env.db.clock.now.toISOString());

    advance(env.db, 30 * 24 * 60 + 1);
    const before = env.db.snapshot();
    const tokens = ['3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', token.slice(0, 20), `${token}x`, '', null, 42, ['x'], token, blocked.token, erased.token];
    const answers = new Set<string>();
    for (const candidate of tokens) {
      for (const answer of [await readConfirmation(env.db.client, env.host, candidate), await confirmSubscription(env.db.client, env.host, candidate)]) {
        answers.add(JSON.stringify(answer));
      }
    }
    expect([...answers]).toEqual([JSON.stringify(INVALID)]);
    expect(env.db.snapshot()).toBe(before);
    expect(env.logs).toEqual([]);
  });

  it('C4: blocked before the 30 days are over: still the neutral answer', async () => {
    const env = setup();
    const { token } = await signedUp(env);
    seedBlock(env.db, ADDRESS, 'bounce');
    const before = env.db.snapshot();
    expect(await confirmSubscription(env.db.client, env.host, token)).toEqual(INVALID);
    expect(env.db.snapshot()).toBe(before);
  });

  it('C4: only the latest link works after a resend', async () => {
    const env = setup();
    const first = await signedUp(env);
    advance(env.db, 9 * 60);
    const second = await signedUp(env);
    expect(await readConfirmation(env.db.client, env.host, first.token)).toEqual(INVALID);
    expect(await readConfirmation(env.db.client, env.host, second.token)).toEqual({ status: 200, body: { ok: true, state: 'ready' } });
  });

  it('C5: a pending person, also one whose link expired, is never in who would be mailed and is mailed nothing again', async () => {
    const env = setup();
    await signedUp(env);
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([]);
    advance(env.db, 31 * 24 * 60);
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([]);
    expect(env.sent).toHaveLength(1);
  });

  it('C5: a link of a person who left since then confirms nothing', async () => {
    const env = setup();
    const { token, contact } = await signedUp(env);
    await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token);
    expect(await confirmSubscription(env.db.client, env.host, token)).toEqual(INVALID);
    expect(env.db.tables.email_list_members[0].state).toBe('unsubscribed');
  });
});

describe('U: one-click unsubscribe', () => {
  it('U1: the two headers for one contact: an https address on the site with the token, and the one-click value', () => {
    const token = '0f8b6c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b';
    expect(listUnsubscribeHeaders({ baseUrl: BASE, paths: publicHost(memoryDb()).host.paths }, token)).toEqual({
      'List-Unsubscribe': `<${BASE}/api/boletin/baja?t=${token}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(BASE.startsWith('https://')).toBe(true);
    expect(() => listUnsubscribeHeaders({ baseUrl: BASE, paths: publicHost(memoryDb()).host.paths }, 'no-es-token')).toThrow();
  });

  it('U2: the POST takes the person off every list at once, own choice, with the date; mailed nothing next', async () => {
    const env = setup();
    const contact = subscriber(env);
    const pending = await signedUp(env, 'pendiente@example.test');
    expect(await mailed(env.db, [env.lists.general.id, env.lists.talleres.id, env.lists.directivos.id])).toEqual([ADDRESS]);
    advance(env.db, 10);
    expect(await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token)).toEqual({ status: 200, body: { ok: true } });
    const mine = env.db.tables.email_list_members.filter((m) => m.contact_id === contact.id);
    expect(mine).toHaveLength(3);
    for (const member of mine) {
      expect(member).toMatchObject({ state: 'unsubscribed', unsubscribed_at: env.db.clock.now.toISOString(), unsubscribed_by: 'person' });
    }
    expect(env.db.tables.email_contacts.find((c) => c.id === contact.id)!.unsubscribed_at).toBe(env.db.clock.now.toISOString());
    expect(await mailed(env.db, [env.lists.general.id, env.lists.talleres.id, env.lists.directivos.id])).toEqual([]);
    // Another person is untouched.
    expect(env.db.tables.email_list_members.find((m) => m.contact_id === pending.contact.id)!.state).toBe('pending');
  });

  it('U2: the one-click body check (RFC 8058)', () => {
    expect(isOneClickBody('application/x-www-form-urlencoded', { 'List-Unsubscribe': 'One-Click' })).toBe(true);
    expect(isOneClickBody('application/x-www-form-urlencoded', 'List-Unsubscribe=One-Click')).toBe(true);
    const multipart = '--b\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n\r\nOne-Click\r\n--b--\r\n';
    expect(isOneClickBody('multipart/form-data; boundary=b', multipart)).toBe(true);
    expect(isOneClickBody('application/json', { 'List-Unsubscribe': 'One-Click' })).toBe(false);
    expect(isOneClickBody('application/x-www-form-urlencoded', { 'List-Unsubscribe': 'One-Click', extra: '1' })).toBe(false);
    expect(isOneClickBody('application/x-www-form-urlencoded', {})).toBe(false);
  });

  it('U4: made-up and cut tokens: nothing changes, the same status and body as a valid one', async () => {
    const env = setup();
    const contact = subscriber(env);
    const before = env.db.snapshot();
    const answers = new Set<string>();
    for (const token of ['3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', String(contact.unsubscribe_token).slice(0, 30), '', undefined, ['x']]) {
      answers.add(JSON.stringify(await oneClickUnsubscribe(env.db.client, env.host, token)));
    }
    expect(env.db.snapshot()).toBe(before);
    answers.add(JSON.stringify(await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token)));
    expect([...answers]).toEqual([JSON.stringify(PUBLIC_ANSWERS.oneClickDone())]);
  });

  it('U5: the same POST twice: 200 both times, the dates of the first stay', async () => {
    const env = setup();
    const contact = subscriber(env);
    await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token);
    const after = env.db.snapshot();
    advance(env.db, 60 * 24);
    expect(await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token)).toEqual({ status: 200, body: { ok: true } });
    expect(env.db.snapshot()).toBe(after);
  });

  it('U6: not a block: the person who left can come back by their own act (preferences, or signing up again)', async () => {
    const env = setup();
    const contact = subscriber(env);
    await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token);
    expect(env.db.tables.email_suppression).toEqual([]);
    expect(env.db.tables.email_contacts[0].suppressed_at).toBeNull();
    // The stamp is what release 1's email_add_contacts reads as "left" (no admin, no import brings them back).
    expect(env.db.tables.email_contacts[0].unsubscribed_at).not.toBeNull();

    const result = await signup(env.db.client, env.host, { email: ADDRESS, consent: true });
    expect(result.outcome).toBe('rejoined');
    await confirmSubscription(env.db.client, env.host, tokenIn(env.sent[0]));
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([ADDRESS]);
  });
});

describe('P: the preferences page', () => {
  it('P1: the public lists with the state, the non-public list the person is on; no archived list, no other person; masked', async () => {
    const env = setup();
    const contact = seedContact(env.db, ADDRESS);
    seedMember(env.db, env.lists.general.id, contact.id, 'subscribed', { confirmed_at: '2026-11-02T00:00:00.000Z' });
    seedMember(env.db, env.lists.directivos.id, contact.id, 'subscribed');
    seedMember(env.db, env.lists.archivada.id, contact.id, 'subscribed');
    const other = seedContact(env.db, 'otra.persona@correos-prueba.invalid');
    seedMember(env.db, env.lists.talleres.id, other.id, 'subscribed');
    const lone = seedContact(env.db, 'sola@example.test');

    const before = env.db.snapshot();
    const answer = await readPreferences(env.db.client, env.host, contact.unsubscribe_token);
    expect(env.db.snapshot()).toBe(before);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ ok: true, state: 'ok', address: 'a***@example.test', blocked: false, left: false });
    const lists = answer.body.lists as any[];
    expect(lists.map((l) => [l.name, l.state, l.canJoin, l.canLeave])).toEqual([
      ['Boletín general', 'subscribed', false, true],
      ['Directivos', 'subscribed', false, true],
      ['Talleres', 'none', true, false],
    ]);
    const raw = JSON.stringify(answer.body);
    expect(raw).not.toContain(ADDRESS);
    expect(raw).not.toContain('otra.persona');
    expect(raw).not.toContain('Lista archivada');
    expect(raw).not.toContain(contact.id);

    // Someone on no non-public list never sees Directivos.
    const loneAnswer = await readPreferences(env.db.client, env.host, lone.unsubscribe_token);
    expect((loneAnswer.body.lists as any[]).map((l) => l.name)).toEqual(['Boletín general', 'Talleres']);
    expect(maskAddress('x@example.test')).toBe('x***@example.test');
  });

  it('P2: leave one list, stay on another, join a public list at once with the consent; a left non-public list stays left', async () => {
    const env = setup();
    const contact = subscriber(env);
    advance(env.db, 30);
    let answer = await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [
      { listId: env.lists.general.id, subscribed: false },
      { listId: env.lists.talleres.id, subscribed: true },
      { listId: env.lists.directivos.id, subscribed: false },
    ]);
    expect(answer.body).toMatchObject({ ok: true, saved: true });
    const byList = (id: string) => env.db.tables.email_list_members.find((m) => m.contact_id === contact.id && m.list_id === id)!;
    expect(byList(env.lists.general.id)).toMatchObject({ state: 'unsubscribed', unsubscribed_at: env.db.clock.now.toISOString(), unsubscribed_by: 'person' });
    expect(byList(env.lists.talleres.id)).toMatchObject({ state: 'subscribed', subscribed_at: '2026-11-01T00:00:00.000Z' });
    expect(byList(env.lists.directivos.id).state).toBe('unsubscribed');

    advance(env.db, 30);
    answer = await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [
      { listId: env.lists.general.id, subscribed: true },
      { listId: env.lists.directivos.id, subscribed: true },
    ]);
    expect(byList(env.lists.general.id)).toMatchObject({
      state: 'subscribed',
      subscribed_at: env.db.clock.now.toISOString(),
      confirmed_at: env.db.clock.now.toISOString(),
      legal_basis: 'consent_form',
      consent_notice_version: VERSION,
      basis_recorded_at: env.db.clock.now.toISOString(),
      unsubscribed_at: null,
    });
    expect(byList(env.lists.directivos.id).state).toBe('unsubscribed');
    // Directivos is no longer shown: the person left it, and it is not public.
    expect((answer.body.lists as any[]).map((l) => l.name)).toEqual(['Boletín general', 'Talleres']);
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([ADDRESS]);
  });

  it('P2: joining a public list the person was never on creates a subscribed, consented membership', async () => {
    const env = setup();
    const contact = seedContact(env.db, ADDRESS);
    await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [{ listId: env.lists.talleres.id, subscribed: true }]);
    expect(env.db.tables.email_list_members).toHaveLength(1);
    expect(env.db.tables.email_list_members[0]).toMatchObject({
      list_id: env.lists.talleres.id,
      state: 'subscribed',
      joined_via: 'signup_form',
      legal_basis: 'consent_form',
      consent_notice_version: VERSION,
    });
  });

  it('P2: archived, unknown and non-public lists are never joined; unreadable choices change nothing', async () => {
    const env = setup();
    const contact = seedContact(env.db, ADDRESS);
    const before = env.db.snapshot();
    await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [
      { listId: env.lists.archivada.id, subscribed: true },
      { listId: env.lists.directivos.id, subscribed: true },
      { listId: '44444444-4444-4444-8444-444444444444', subscribed: true },
    ]);
    expect(env.db.snapshot()).toBe(before);
    for (const choices of [undefined, [], 'x', [{ listId: 'x', subscribed: true }], [{ listId: env.lists.general.id, subscribed: 'yes' }]]) {
      expect(await savePreferences(env.db.client, env.host, contact.unsubscribe_token, choices)).toEqual(PUBLIC_ANSWERS.badRequest());
    }
    expect(env.db.snapshot()).toBe(before);
  });

  it('P3: leave everything: the same result as the one-click POST', async () => {
    const one = setup();
    const two = setup();
    const a = subscriber(one);
    const b = subscriber(two);
    await oneClickUnsubscribe(one.db.client, one.host, a.unsubscribe_token);
    const answer = await leaveAllPreferences(two.db.client, two.host, b.unsubscribe_token);
    expect(answer.body).toMatchObject({ ok: true, left: true, saved: true });
    const shape = (env: ReturnType<typeof setup>) =>
      env.db.tables.email_list_members.map((m) => [m.state, m.unsubscribed_at, m.unsubscribed_by]).concat(env.db.tables.email_contacts.map((c) => [c.unsubscribed_at]));
    expect(shape(two)).toEqual(shape(one));
    expect(await mailed(two.db, [two.lists.general.id, two.lists.talleres.id])).toEqual([]);
  });

  it('P4: the old link keeps working after leaving everything and after one-click, 31 days and a year later', async () => {
    const env = setup();
    const contact = subscriber(env);
    await leaveAllPreferences(env.db.client, env.host, contact.unsubscribe_token);
    await oneClickUnsubscribe(env.db.client, env.host, contact.unsubscribe_token);
    advance(env.db, 31 * 24 * 60);
    let answer = await readPreferences(env.db.client, env.host, contact.unsubscribe_token);
    expect(answer.body).toMatchObject({ ok: true, left: true });
    expect((answer.body.lists as any[]).find((l) => l.name === 'Boletín general')).toMatchObject({ state: 'unsubscribed', canJoin: true });

    advance(env.db, 365 * 24 * 60);
    answer = await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [{ listId: env.lists.general.id, subscribed: true }]);
    expect(answer.body).toMatchObject({ ok: true, left: false, saved: true });
    expect(env.db.tables.email_contacts[0].unsubscribed_at).toBeNull();
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([ADDRESS]);
  });

  it('P5: blocked for good: may leave lists, never join; the page says so', async () => {
    const env = setup();
    const contact = subscriber(env);
    seedBlock(env.db, ADDRESS, 'bounce');
    const read = await readPreferences(env.db.client, env.host, contact.unsubscribe_token);
    expect(read.body).toMatchObject({ ok: true, blocked: true });
    expect((read.body.lists as any[]).every((l) => l.canJoin === false)).toBe(true);
    await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [{ listId: env.lists.general.id, subscribed: false }]);
    expect(env.db.tables.email_list_members.find((m) => m.list_id === env.lists.general.id)!.state).toBe('unsubscribed');
    const before = env.db.snapshot();
    await savePreferences(env.db.client, env.host, contact.unsubscribe_token, [{ listId: env.lists.general.id, subscribed: true }]);
    expect(env.db.snapshot()).toBe(before);
  });

  it('P5: an erased person: the token is the same as a forged one', async () => {
    const env = setup();
    const contact = subscriber(env);
    const token = contact.unsubscribe_token;
    Object.assign(contact, { email: null, email_normalized: null, unsubscribe_token: null, anonymized_at: env.db.clock.now.toISOString() });
    seedBlock(env.db, ADDRESS, 'manual', env.db.clock.now.toISOString());
    expect(await readPreferences(env.db.client, env.host, token)).toEqual(INVALID);
    expect(await leaveAllPreferences(env.db.client, env.host, token)).toEqual(INVALID);
  });

  it('P6: a forged token: the neutral answer, nothing revealed, a write changes nothing', async () => {
    const env = setup();
    const contact = subscriber(env);
    const before = env.db.snapshot();
    const forged = ['3b0c8a52-1d2e-4f60-9a7b-5c4d3e2f1a00', String(contact.unsubscribe_token).slice(0, 10), undefined];
    const answers = new Set<string>();
    for (const token of forged) {
      answers.add(JSON.stringify(await readPreferences(env.db.client, env.host, token)));
      answers.add(JSON.stringify(await savePreferences(env.db.client, env.host, token, [{ listId: env.lists.general.id, subscribed: false }])));
      answers.add(JSON.stringify(await leaveAllPreferences(env.db.client, env.host, token)));
    }
    expect([...answers]).toEqual([JSON.stringify(INVALID)]);
    expect(env.db.snapshot()).toBe(before);
  });
});

describe('who would be mailed', () => {
  it('S1, C5: an admin-added subscribed person IS in the result (no confirmation for admin adds, answer 12)', async () => {
    const env = setup();
    const imported = seedContact(env.db, 'importada@example.test');
    seedMember(env.db, env.lists.general.id, imported.id, 'subscribed', { joined_via: 'csv_import' });
    expect(await mailed(env.db, [env.lists.general.id])).toEqual(['importada@example.test']);
  });

  it('C5: a signup_form row in state subscribed with no confirmed_at is NOT in the result', async () => {
    const env = setup();
    const unconfirmed = seedContact(env.db, 'sin-confirmar@example.test');
    seedMember(env.db, env.lists.general.id, unconfirmed.id, 'subscribed', { joined_via: 'signup_form', legal_basis: 'consent_form', consent_notice_version: VERSION });
    expect(await mailed(env.db, [env.lists.general.id])).toEqual([]);
  });

  it('each person once, minus blocked, erased and stamped people and archived lists; fails closed', async () => {
    const env = setup();
    const both = subscriber(env, 'dos.listas@example.test');
    const unconfirmed = seedContact(env.db, 'sin-confirmar@example.test');
    seedMember(env.db, env.lists.general.id, unconfirmed.id, 'subscribed', { joined_via: 'signup_form', legal_basis: 'consent_form', consent_notice_version: VERSION });
    const bounced = subscriber(env, 'rebota@example.test');
    seedBlock(env.db, 'rebota@example.test', 'bounce');
    const stamped = subscriber(env, 'marcada@example.test');
    stamped.unsubscribed_at = '2026-11-20T00:00:00.000Z';
    const archived = seedContact(env.db, 'archivo@example.test');
    seedMember(env.db, env.lists.archivada.id, archived.id, 'subscribed', { confirmed_at: '2026-11-02T00:00:00.000Z' });

    const result = await whoWouldBeMailed(env.db.client, [env.lists.general.id, env.lists.talleres.id, env.lists.archivada.id, 'no-es-id']);
    expect(result).toEqual({ ok: true, recipients: [{ contactId: both.id, address: 'dos.listas@example.test', unsubscribeToken: both.unsubscribe_token }] });
    expect(bounced.id).toBeTruthy();
    expect(await whoWouldBeMailed(env.db.client, [])).toEqual({ ok: true, recipients: [] });

    env.db.failOn.add('email_suppression');
    expect((await whoWouldBeMailed(env.db.client, [env.lists.general.id])).ok).toBe(false);
  });
});

describe('K1: the kit takes the site, the sender and the wording version from the host', () => {
  it('K1: links and the stored version come from the host, not from the kit', async () => {
    const env = setup();
    env.host.baseUrl = 'https://otro-sitio.example.test';
    env.host.wording.versionId = 'otra-version-b';
    await signup(env.db.client, env.host, { email: ADDRESS, consent: true });
    expect(env.sent[0].text).toContain('https://otro-sitio.example.test/boletin/confirmar?t=');
    expect(env.sent[0].headers!['List-Unsubscribe']).toContain('https://otro-sitio.example.test/api/boletin/baja?t=');
    expect(env.db.tables.email_list_members[0].consent_notice_version).toBe('otra-version-b');
  });
});
