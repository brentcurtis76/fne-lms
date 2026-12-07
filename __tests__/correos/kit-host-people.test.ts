// @vitest-environment node
/**
 * The kit's SAMPLE people file (`kit/correos/host-sample/people.ts`), through the kit's one people route, with the
 * sign-in accounts given by a stand-in for the service-role client's admin API (no network, no database). Every
 * person is invented, under `example.com`.
 *
 *   - Two filters, «Ciudad» and «Plan», each narrowing, both together narrowing together, with the search.
 *   - Who is offered: a valid, confirmed address, not suspended, not deleted; the others are counted as not offered.
 *   - The check at the moment of adding, three outcomes: added; left out and counted; could not be checked (503,
 *     nothing written).
 *   - "Everyone who matches" in id order, across reads; the source name `host_users`; no reason filled in.
 *
 * The sample's people file is written for its place in a built kit (`lib/correos-host/`), so its value imports of
 * the core (`../correos/…`) do not resolve inside this repository; they are mapped to GENERA's own `lib/correos/`
 * modules here (the kit copies exactly those files), as `kit-host-outbox.test.ts` does for the sample's `host.ts`.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { peopleRoute } from '../../lib/correos/people-source';
import { PEOPLE, SAMPLE_CITIES, SAMPLE_PLANS } from '../../kit/correos/host-sample/people';

vi.mock('../correos/address', async () => await import('../../lib/correos/address'));
vi.mock('../correos/contacts', async () => await import('../../lib/correos/contacts'));
vi.mock('../correos/labels', async () => await import('../../lib/correos/labels'));
vi.mock('../correos/people-source', async () => await import('../../lib/correos/people-source'));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface FakeAccount {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  banned_until?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

function account(n: number, extra: Partial<FakeAccount> = {}): FakeAccount {
  return {
    id: id(n),
    email: `persona.${String(n).padStart(3, '0')}@example.com`,
    email_confirmed_at: '2026-11-01T12:00:00.000Z',
    app_metadata: { ciudad: SAMPLE_CITIES[n % 3].value, plan: SAMPLE_PLANS[n % 2].value },
    user_metadata: { full_name: `Persona Inventada ${n}` },
    ...extra,
  };
}

/** The admin API stand-in: pages of `perPage` accounts, in a mixed order; `fail` makes every call fail. */
function fakeDb(accounts: FakeAccount[], options: { fail?: boolean } = {}) {
  const writes: { source: string; rows: unknown[]; legal_basis: unknown; basis_note: unknown }[] = [];
  const shuffled = [...accounts].reverse();
  const db = {
    auth: {
      admin: {
        async listUsers({ page = 1, perPage = 50 }: { page?: number; perPage?: number } = {}) {
          if (options.fail) return { data: { users: [] }, error: { message: 'down' } };
          return { data: { users: shuffled.slice((page - 1) * perPage, page * perPage), aud: 'authenticated' }, error: null };
        },
      },
    },
    async rpc(name: string, args: Record<string, any>) {
      if (name !== 'email_add_contacts') throw new Error(`unexpected rpc ${name}`);
      writes.push({ source: args.p_source, rows: args.p_rows, legal_basis: args.p_legal_basis, basis_note: args.p_basis_note });
      const n = args.p_rows.length;
      return { data: { total: n, accepted: n, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: n, memberships_created: n }, error: null };
    },
  };
  return { db: db as unknown as SupabaseClient, writes };
}

const route = peopleRoute(PEOPLE.source);

async function call(method: 'GET' | 'POST', db: SupabaseClient, query: Record<string, string>, body?: unknown) {
  let status = 0;
  let answer: any = null;
  const res = { status: (code: number) => ({ json: (value: unknown) => ((status = code), (answer = value)) }) };
  await route[method]({ query, body }, res, { db, adminId: id(999) });
  return { status, body: answer };
}

const everyone = Array.from({ length: 60 }, (_, index) => account(index + 1));

describe("the sample's people file", () => {
  it('declares its source name, its two filters, and no reason of its own', async () => {
    expect(PEOPLE.source.source).toBe('host_users');
    expect(PEOPLE.source.idsField).toBe('user_ids');
    expect(PEOPLE.source.reason).toEqual({ fromRecord: false });
    expect(PEOPLE.source.limits.groupSize).toBe(250);
    const setup = await call('GET', fakeDb(everyone).db, { view: 'setup' });
    expect(setup.status).toBe(200);
    expect(setup.body.filters.map((filter: { key: string; label: string }) => [filter.key, filter.label])).toEqual([
      ['ciudad', 'Ciudad'],
      ['plan', 'Plan'],
    ]);
    // Its words travel as server-side props: plain data only.
    expect(JSON.parse(JSON.stringify(PEOPLE.screen))).toEqual(PEOPLE.screen);
  });

  it('each filter narrows, both narrow together, and the search narrows with them', async () => {
    const { db } = fakeDb(everyone);
    const all = await call('GET', db, { page: '1' });
    expect(all.body.total).toBe(60);
    const city = await call('GET', db, { page: '1', 'f.ciudad': 'temuco' });
    expect(city.body.total).toBe(20);
    const plan = await call('GET', db, { page: '1', 'f.plan': 'basico' });
    expect(plan.body.total).toBe(30);
    const both = await call('GET', db, { page: '1', 'f.ciudad': 'temuco', 'f.plan': 'basico' });
    expect(both.body.total).toBe(10);
    const searched = await call('GET', db, { page: '1', 'f.ciudad': 'temuco', 'f.plan': 'basico', q: 'Inventada 1' });
    // Persona Inventada 1x of Temuco (n % 3 = 1) and Básico (n % 2 = 0): 10, 16.
    expect(searched.body.items.map((item: { name: string }) => item.name).sort()).toEqual(['Persona Inventada 10', 'Persona Inventada 16']);
    expect((await call('GET', db, { page: '1', 'f.ciudad': 'lima' })).status).toBe(400);
  });

  it('offers only a valid, confirmed address that is not suspended; the others are counted as not offered', async () => {
    const people = [
      account(1),
      account(2, { email_confirmed_at: undefined }),
      account(3, { banned_until: '2999-01-01T00:00:00.000Z' }),
      account(4, { banned_until: '2001-01-01T00:00:00.000Z' }),
      account(5, { email: 'no-es-un-correo' }),
    ];
    const page = await call('GET', fakeDb(people).db, { page: '1' });
    expect(page.body.items.map((item: { id: string }) => item.id)).toEqual([id(1), id(4)]);
    expect(page.body.hidden).toBe(3);
    expect(page.body.total).toBe(5);
  });

  it('the check at the moment of adding: the others are added under host_users, the one who may not is left out', async () => {
    const people = [account(1), account(2), account(3, { banned_until: '2999-01-01T00:00:00.000Z' })];
    const { db, writes } = fakeDb(people);
    const added = await call('POST', db, {}, {
      user_ids: [id(1), id(2), id(3)],
      list_ids: ['11111111-1111-4111-8111-111111111111'],
      legal_basis: 'customer_relationship',
      basis_note: 'Nota inventada.',
    });
    expect(added.status).toBe(200);
    expect(added.body).toMatchObject({ left_out: 1, asked: 3, counts: { total: 2 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].source).toBe('host_users');
    expect(writes[0].rows).toEqual([
      { email: 'persona.001@example.com', first_name: 'Persona Inventada 1', last_name: null },
      { email: 'persona.002@example.com', first_name: 'Persona Inventada 2', last_name: null },
    ]);
  });

  it('no reason, no add; and when the check cannot be made nothing is written (503)', async () => {
    const { db, writes } = fakeDb(everyone);
    const noReason = await call('POST', db, {}, { user_ids: [id(1)], list_ids: ['11111111-1111-4111-8111-111111111111'] });
    expect(noReason.status).toBe(400);
    const down = fakeDb(everyone, { fail: true });
    const failed = await call('POST', down.db, {}, {
      user_ids: [id(1)],
      list_ids: ['11111111-1111-4111-8111-111111111111'],
      legal_basis: 'customer_relationship',
      basis_note: 'Nota inventada.',
    });
    expect(failed.status).toBe(503);
    expect(failed.body).toMatchObject({ code: 'check_failed', written: 'nothing' });
    expect([...writes, ...down.writes]).toEqual([]);
  });

  it('"everyone who matches" comes in id order, over several reads, only those who may be mailed', async () => {
    const people = Array.from({ length: 1_200 }, (_, index) => account(index + 1, index === 7 ? { email_confirmed_at: undefined } : {}));
    const { db } = fakeDb(people);
    const ids: string[] = [];
    let after: string | null = null;
    for (let step = 0; step < 10; step += 1) {
      const answer = await call('GET', db, { view: 'collect', ...(after ? { after, given: String(ids.length) } : {}) });
      expect(answer.status).toBe(200);
      if (step === 0) expect(answer.body.found).toBe(1_200);
      ids.push(...answer.body.ids);
      if (answer.body.done) break;
      after = answer.body.next;
    }
    expect(ids).toHaveLength(1_199);
    expect(ids).not.toContain(id(8));
    expect([...ids].sort()).toEqual(ids);
  });
});
