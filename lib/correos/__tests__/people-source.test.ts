// @vitest-environment node
/**
 * `peopleRoute` with a tiny invented source (no host, no database): the ceiling of a collecting counts the people
 * who may be added, never everyone found, and every failure says whether anything may have been written.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { peopleRoute, type PeopleSource } from '../people-source';
import { PEOPLE_WRITTEN, type PeopleErrorCode } from '../people-wire';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** People 1..count; `notMailable` may not be mailed. Each read gives at most `perRead` people (as a row cap). */
function sourceOf({ count, notMailable = [], ceiling, perRead = 2 }: { count: number; notMailable?: number[]; ceiling: number | null; perRead?: number }) {
  const everyone = Array.from({ length: count }, (_, index) => id(index + 1));
  const blocked = new Set(notMailable.map(id));
  let reads = 0;
  const source: PeopleSource<{ id: string }> = {
    source: 'manual',
    idsField: 'person_ids',
    filters: [],
    reason: { fromRecord: false },
    limits: { groupSize: 10, ceiling, confirmAbove: 5 },
    messages: { readFailed: 'No se pudo leer (inventado).' },
    async listPage() {
      return { ok: true, items: [], hidden: 0, total: 0, pageSize: 25 };
    },
    async readMatching(_db, { after, limit, count: withCount }) {
      reads += 1;
      const rest = everyone.filter((person) => after === null || person > after);
      return { ok: true, ids: rest.slice(0, Math.min(limit, perRead)), found: withCount ? everyone.length : null };
    },
    async checkGroup(_db, ids) {
      return { ok: true, may: new Map(ids.filter((person) => !blocked.has(person)).map((person) => [person, { email: `${person}@example.test` }])) };
    },
  };
  return { route: peopleRoute(source), reads: () => reads };
}

async function get(route: ReturnType<typeof peopleRoute>, query: Record<string, string>) {
  let status = 0;
  let body: any = null;
  const res = { status: (code: number) => ({ json: (value: unknown) => ((status = code), (body = value)) }) };
  await route.GET({ query }, res, { db: {} as SupabaseClient, adminId: id(999) });
  return { status, body };
}

/** Every step, as the screen does it; stops at the first failure. */
async function collectAll(route: ReturnType<typeof peopleRoute>) {
  const ids: string[] = [];
  let after: string | null = null;
  for (let steps = 0; steps < 100; steps += 1) {
    const step = await get(route, { view: 'collect', ...(after ? { after, given: String(ids.length) } : {}) });
    if (step.status !== 200) return { ids, failed: step };
    ids.push(...step.body.ids);
    if (step.body.done) return { ids, failed: null };
    after = step.body.next;
  }
  throw new Error('collecting did not end');
}

describe('the ceiling counts the people who may be added', () => {
  it('exactly the ceiling of mailable people plus some who may not be mailed: everyone is collected', async () => {
    const { route } = sourceOf({ count: 5, notMailable: [2, 4], ceiling: 3 });
    const first = await get(route, { view: 'collect' });
    expect(first.body.found).toBe(5);
    const { ids, failed } = await collectAll(route);
    expect(failed).toBeNull();
    expect(ids).toEqual([id(1), id(3), id(5)]);
  });

  it('the ceiling plus one mailable person: refused (422 over_ceiling) on the step that passes it', async () => {
    const { route } = sourceOf({ count: 5, notMailable: [2], ceiling: 3 });
    const { ids, failed } = await collectAll(route);
    expect(failed?.status).toBe(422);
    expect(failed?.body).toMatchObject({ code: 'over_ceiling', found: 4, ceiling: 3, written: 'nothing' });
    // Steps [1, 2], [3, 4] gave three people (exactly the ceiling); step [5] would give a fourth and is refused.
    // The screen ticks nobody of a collecting that failed.
    expect(ids).toEqual([id(1), id(3), id(4)]);
  });

  it('a first step that alone passes the ceiling is refused too', async () => {
    const { route } = sourceOf({ count: 5, ceiling: 1, perRead: 500 });
    const step = await get(route, { view: 'collect' });
    expect(step.status).toBe(422);
    expect(step.body).toMatchObject({ code: 'over_ceiling', found: 5, ceiling: 1 });
  });

  it('a screen that says more were given than the ceiling is refused before anything is read', async () => {
    const { route, reads } = sourceOf({ count: 5, ceiling: 3 });
    const step = await get(route, { view: 'collect', after: id(1), given: '4' });
    expect(step.status).toBe(422);
    expect(reads()).toBe(0);
  });

  it('no ceiling: everyone may be collected', async () => {
    const { route } = sourceOf({ count: 7, ceiling: null });
    const { ids, failed } = await collectAll(route);
    expect(failed).toBeNull();
    expect(ids).toHaveLength(7);
  });
});

describe('every failure says whether anything may have been written', () => {
  it('only a failure of the add itself not known to write nothing is "unknown"', () => {
    const codes: PeopleErrorCode[] = ['bad_request', 'bad_filter', 'over_ceiling', 'check_failed', 'read_failed', 'add_refused', 'add_failed'];
    expect(codes.map((code) => [code, PEOPLE_WRITTEN[code]])).toEqual([
      ['bad_request', 'nothing'],
      ['bad_filter', 'nothing'],
      ['over_ceiling', 'nothing'],
      ['check_failed', 'nothing'],
      ['read_failed', 'nothing'],
      ['add_refused', 'nothing'],
      ['add_failed', 'unknown'],
    ]);
  });

  it('a refused request carries written: nothing', async () => {
    const { route } = sourceOf({ count: 1, ceiling: 3 });
    const step = await get(route, { view: 'collect', after: id(1) });
    expect(step.status).toBe(400);
    expect(step.body).toMatchObject({ code: 'bad_request', written: 'nothing' });
  });
});
