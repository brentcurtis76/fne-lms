// @vitest-environment node
/**
 * Diseño 2027, release 2: the hourly job's discard step (lib/diseno/informes/cleaner.ts). It removes a whole file
 * only for an upload the database claimed, and pieces older than 24 hours under `partes/` only; both bounded.
 * Fakes only: an in-memory bucket, invented ids.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeClient, fakeStorage, PEOPLE } from '../../api/diseno/informesFakes';
import { DISCARD_CLAIM_LIMIT, PIECES_MAX_AGE_MS, PIECES_REMOVE_LIMIT, runDiscardStep } from '../../../lib/diseno/informes/cleaner';
import { UPLOAD_PIECES_LIFE_MS, UPLOAD_START_CLOCK_TOLERANCE_MS } from '../../../lib/diseno/informes/limits';

const NOW = Date.parse('2026-12-11T15:00:00.000Z');
const OLD = '2026-12-10T14:00:00.000Z'; // 25 hours before
const FRESH = '2026-12-11T13:00:00.000Z'; // 2 hours before

const U1 = '0b000000-0000-4000-8000-000000000001';
const U2 = '0b000000-0000-4000-8000-000000000002';
const U3 = '0b000000-0000-4000-8000-000000000003';

let log: string[];
let store: ReturnType<typeof fakeStorage>;
let claimed: Array<{ id: string; object_name: string }>;
let discardedAnswer: (id: string) => { data: unknown; error: unknown };

function put(name: string, createdAt: string) {
  store.objects.set(name, { bytes: Buffer.from('x'), contentType: 'application/pdf', createdAt });
}

function client() {
  return fakeClient('service', (name, args) => {
    if (name === 'diseno_uploads_to_discard') {
      return { data: claimed.slice(0, args.p_limit as number), error: null };
    }
    if (name === 'diseno_upload_discarded') return discardedAnswer(args.p_upload_id as string);
    return { data: null, error: { code: 'PGRST202' } };
  }, log, store) as any;
}

beforeEach(() => {
  log = [];
  store = fakeStorage(log);
  claimed = [];
  discardedAnswer = () => ({ data: true, error: null });
});

describe('the discard step', () => {
  it('removes exactly the files of claimed uploads, then tells the database for each', async () => {
    put(`501/${U1}.pdf`, OLD);
    put(`501/${U2}.pdf`, OLD); // not claimed (loaded, or another school's turn): stays
    put(`501/${U3}.pdf`, OLD); // no upload row at all: never removed by listing
    claimed = [{ id: U1, object_name: `501/${U1}.pdf` }];
    const db = client();
    const counts = await runDiscardStep(db, { deadline: NOW + 50_000, now: () => NOW });
    expect(counts).toMatchObject({ discardClaimed: 1, discarded: 1, errors: 0, complete: true });
    expect([...store.objects.keys()].sort()).toEqual([`501/${U2}.pdf`, `501/${U3}.pdf`]);
    expect(db.rpc).toHaveBeenCalledWith('diseno_uploads_to_discard', { p_limit: DISCARD_CLAIM_LIMIT });
    expect(db.rpc).toHaveBeenCalledWith('diseno_upload_discarded', { p_upload_id: U1 });
    expect(log.indexOf(`storage.remove:501/${U1}.pdf`)).toBeLessThan(log.indexOf('service.rpc:diseno_upload_discarded'));
    // It never lists the bucket for whole files: only partes/ is listed.
    for (const line of log.filter((entry) => entry.startsWith('storage.list:'))) {
      expect(line.startsWith('storage.list:partes')).toBe(true);
    }
    expect(store.buckets.every((bucket) => bucket === 'diseno-informes')).toBe(true);
  });

  it('a failed removal does not tell the database (the claim is taken again later)', async () => {
    put(`501/${U1}.pdf`, OLD);
    claimed = [{ id: U1, object_name: `501/${U1}.pdf` }];
    store.failing.remove.add(`501/${U1}.pdf`);
    const db = client();
    const counts = await runDiscardStep(db, { deadline: NOW + 50_000, now: () => NOW });
    expect(counts).toMatchObject({ discardClaimed: 1, discarded: 0, errors: 1 });
    expect(db.rpc).not.toHaveBeenCalledWith('diseno_upload_discarded', expect.anything());
  });

  it('a false answer changes nothing more', async () => {
    put(`501/${U1}.pdf`, OLD);
    claimed = [{ id: U1, object_name: `501/${U1}.pdf` }];
    discardedAnswer = () => ({ data: false, error: null });
    const counts = await runDiscardStep(client(), { deadline: NOW + 50_000, now: () => NOW });
    expect(counts).toMatchObject({ discarded: 0, errors: 0 });
  });

  it('a claimed row whose name is not an upload\'s file name is not removed', async () => {
    put('partes/otro', OLD);
    put(`501/${U2}.pdf`, OLD);
    claimed = [
      { id: U1, object_name: 'partes/otro' },
      { id: U1, object_name: `501/${U2}.pdf` },
      { id: 'no-uuid', object_name: `501/${U1}.pdf` },
    ];
    const counts = await runDiscardStep(client(), { deadline: NOW + 50_000, now: () => NOW });
    expect(counts.errors).toBe(3);
    expect(store.objects.has('partes/otro')).toBe(true);
    expect(store.objects.has(`501/${U2}.pdf`)).toBe(true);
  });

  it('keeps its 24-hour rule, far beyond the life of an upload in pieces (plus tolerance and one request)', () => {
    expect(PIECES_MAX_AGE_MS).toBe(24 * 60 * 60 * 1000);
    expect(UPLOAD_PIECES_LIFE_MS).toBe(2 * 60 * 60 * 1000);
    expect(PIECES_MAX_AGE_MS).toBeGreaterThan(UPLOAD_PIECES_LIFE_MS + UPLOAD_START_CLOCK_TOLERANCE_MS + 60_000);
  });

  it('removes pieces older than 24 hours only, under partes/ only', async () => {
    const oldFolder = `partes/${PEOPLE.sofia}/501/${U1}`;
    const freshFolder = `partes/${PEOPLE.nora}/501/${U2}`;
    put(`${oldFolder}/inicio`, OLD);
    put(`${oldFolder}/0`, OLD);
    put(`${oldFolder}/1`, OLD);
    put(`${freshFolder}/inicio`, FRESH);
    put(`${freshFolder}/0`, FRESH);
    put(`501/${U3}.pdf`, OLD);
    put(`${oldFolder}/extraño`, OLD);
    const counts = await runDiscardStep(client(), { deadline: NOW + 50_000, now: () => NOW });
    expect(counts).toMatchObject({ piecesRemoved: 3, errors: 0, complete: true });
    expect([...store.objects.keys()].sort()).toEqual(
      [`${freshFolder}/0`, `${freshFolder}/inicio`, `${oldFolder}/extraño`, `501/${U3}.pdf`].sort()
    );
  });

  it('is bounded: at most PIECES_REMOVE_LIMIT pieces per run', async () => {
    for (let u = 0; u < 40; u += 1) {
      const upload = `0b000000-0000-4000-8000-${String(u).padStart(12, '0')}`;
      for (const name of ['inicio', '0', '1', '2', '3', '4', '5']) put(`partes/${PEOPLE.nora}/501/${upload}/${name}`, OLD);
    }
    const counts = await runDiscardStep(client(), { deadline: NOW + 50_000, now: () => NOW });
    expect(counts.piecesRemoved).toBe(PIECES_REMOVE_LIMIT);
    expect(counts.complete).toBe(false);
    expect(store.objects.size).toBe(280 - PIECES_REMOVE_LIMIT);
  });

  it('is bounded by time: past the deadline nothing is claimed or removed', async () => {
    put(`partes/${PEOPLE.nora}/501/${U1}/0`, OLD);
    claimed = [{ id: U1, object_name: `501/${U1}.pdf` }];
    const db = client();
    const counts = await runDiscardStep(db, { deadline: NOW, now: () => NOW });
    expect(counts).toMatchObject({ discardClaimed: 0, piecesRemoved: 0, complete: false });
    expect(db.rpc).not.toHaveBeenCalled();
    expect(store.api.remove).not.toHaveBeenCalled();
  });

  it('stops removing claimed files when the time runs out', async () => {
    claimed = [
      { id: U1, object_name: `501/${U1}.pdf` },
      { id: U2, object_name: `501/${U2}.pdf` },
    ];
    let t = NOW;
    const now = vi.fn(() => t);
    store.api.remove.mockImplementation(async (names: string[]) => {
      t = NOW + 60_000;
      for (const name of names) store.objects.delete(name);
      return { data: [], error: null };
    });
    const counts = await runDiscardStep(client(), { deadline: NOW + 50_000, now });
    expect(counts).toMatchObject({ discardClaimed: 2, discarded: 1, complete: false });
  });

  it('a failed claim is counted and nothing is removed', async () => {
    put(`501/${U1}.pdf`, OLD);
    const db = fakeClient('service', () => ({ data: null, error: { code: '57014' } }), log, store) as any;
    const counts = await runDiscardStep(db, { deadline: NOW + 50_000, now: () => NOW });
    expect(counts.errors).toBe(1);
    expect(store.objects.has(`501/${U1}.pdf`)).toBe(true);
  });
});
