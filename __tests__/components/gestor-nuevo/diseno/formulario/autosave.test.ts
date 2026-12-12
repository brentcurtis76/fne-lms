/**
 * Diseño 2027, release 3: the autosave of a promesa (`formulario/autosave.ts`) with its fetchers faked and its
 * clock in the test's hands. The revision rule of R3-S1: the first save that has a práctica creates the draft,
 * later saves carry the revision the server last answered, in order, never two at once; a 409 stops the queue and
 * nothing more is sent; a failure is tried again with the next change; the keys of new rows come from the view.
 * Invented ids.
 */
import { describe, expect, it, vi } from 'vitest';
import { SaveQueue, SAVE_PAUSE_MS, type SaveQueueDeps, type SaveStatus } from '../../../../../components/gestor-nuevo/diseno/formulario/autosave';
import { emptyCondicion, emptyDraft, emptyHito, type Draft } from '../../../../../components/gestor-nuevo/diseno/formulario/draft';
import { CONFLICT_SENTENCE, GONE_SENTENCE } from '../../../../../components/gestor-nuevo/diseno/formulario/textos';
import type { FormClientResult, FormSaveAnswer, FormView } from '../../../../../lib/diseno/promesas/formClient';
import { readFormView } from '../../../../../lib/diseno/promesas/formClient';
import { COND_1, COND_2, DISENO, HITO_1, HITO_2, PROMESA, RAUL, TERMS, viewAnswer } from './fixtures';

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const view = (over: Record<string, unknown> = {}) => readFormView(viewAnswer(over)) as FormView;

function setup(start?: { draft: Draft; revision?: number }) {
  let draft: Draft = start?.draft ?? emptyDraft(null);
  const timers: Array<() => void> = [];
  const statuses: SaveStatus[] = [];
  const createCalls: Array<Deferred<FormClientResult<FormSaveAnswer>>> = [];
  const saveCalls: Array<Deferred<FormClientResult<FormSaveAnswer>>> = [];
  const viewCalls: Array<Deferred<FormClientResult<FormView>>> = [];
  const deps: SaveQueueDeps = {
    disenoId: DISENO,
    year: 2027,
    getDraft: () => draft,
    create: vi.fn(() => {
      const d = deferred<FormClientResult<FormSaveAnswer>>();
      createCalls.push(d);
      return d.promise;
    }),
    save: vi.fn(() => {
      const d = deferred<FormClientResult<FormSaveAnswer>>();
      saveCalls.push(d);
      return d.promise;
    }),
    view: vi.fn(() => {
      const d = deferred<FormClientResult<FormView>>();
      viewCalls.push(d);
      return d.promise;
    }),
    onKeys: vi.fn((keys) => {
      draft = {
        ...draft,
        condiciones: draft.condiciones.map((c) => (keys.condicion && c.localId === keys.condicion.localId ? { ...c, key: keys.condicion.key } : c)),
        hitos: draft.hitos.map((h) => (keys.hito && h.localId === keys.hito.localId ? { ...h, key: keys.hito.key } : h)),
      };
    }),
    onStatus: (s) => statuses.push(s),
    onCreated: vi.fn(),
    setTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: (handle) => {
      timers[(handle as number) - 1] = () => undefined;
    },
  };
  const queue = new SaveQueue(
    deps,
    start
      ? { promesaId: PROMESA, revision: start.revision ?? 4, state: 'borrador', round: 0, termsId: TERMS, draft: start.draft }
      : undefined
  );
  return {
    queue,
    deps,
    statuses,
    createCalls,
    saveCalls,
    viewCalls,
    setDraft: (next: Draft) => {
      draft = next;
    },
    getDraft: () => draft,
    /** The pause ends: the last timer set runs. */
    pause: () => timers[timers.length - 1]?.(),
  };
}

const flushMicro = () => new Promise((r) => setTimeout(r, 0));

describe('creating the draft', () => {
  it('nothing is created before a práctica is chosen', async () => {
    const t = setup();
    t.setDraft({ ...emptyDraft(null), evidencia: 'algo' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.create).not.toHaveBeenCalled();
  });

  it('the first change with a práctica POSTs it, without any revision; then reads the view once', async () => {
    const t = setup();
    t.setDraft({ ...emptyDraft('k-rubricas'), nivelPartida: 1 });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.create).toHaveBeenCalledTimes(1);
    const [disenoId, fields] = (t.deps.create as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(disenoId).toBe(DISENO);
    expect(fields).toMatchObject({ practica_key: 'k-rubricas', nivel_partida: 1 });
    expect(fields).not.toHaveProperty('expected_revision');
    t.createCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 1 } });
    await flushMicro();
    expect(t.deps.onCreated).toHaveBeenCalledWith(PROMESA);
    expect(t.deps.view).toHaveBeenCalledWith(PROMESA);
    t.viewCalls[0].resolve({ kind: 'ok', data: view({ revision: 1, condiciones: [], hitos: [] }) });
    await flushMicro();
    expect(t.statuses.at(-1)).toEqual({ kind: 'saved' });
    expect(t.queue.currentRevision).toBe(1);
  });
});

describe('the creating request and the stored view', () => {
  it('says when the creating request is on its way and hands over the view read right after it', async () => {
    const t = setup();
    const creating: boolean[] = [];
    const stored: FormView[] = [];
    t.deps.onCreating = (pending) => creating.push(pending);
    t.deps.onCreatedView = (v) => stored.push(v);
    t.setDraft(emptyDraft('k-rubricas'));
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(creating).toEqual([true]);
    t.createCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 1 } });
    await flushMicro();
    expect(creating).toEqual([true, false]);
    t.viewCalls[0].resolve({ kind: 'ok', data: view({ revision: 1, condiciones: [], hitos: [], practica_key: 'k-rubricas' }) });
    await flushMicro();
    expect(stored).toHaveLength(1);
    expect(stored[0].practica_key).toBe('k-rubricas');
  });

  it('a failed creating request also ends the pending mark, and hands over no view', async () => {
    const t = setup();
    const creating: boolean[] = [];
    t.deps.onCreating = (pending) => creating.push(pending);
    t.deps.onCreatedView = vi.fn();
    t.setDraft(emptyDraft('k-rubricas'));
    const done = t.queue.flush({ force: true });
    t.createCalls[0].resolve({ kind: 'failed' });
    expect(await done).toBe('failed');
    expect(creating).toEqual([true, false]);
    expect(t.deps.onCreatedView).not.toHaveBeenCalled();
  });
});

describe('unsavedOnLeave', () => {
  it('nothing touched, or everything stored: nothing to keep', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    expect(t.queue.unsavedOnLeave()).toBe(false);
    t.setDraft({ ...base, evidencia: 'guardada' });
    const done = t.queue.flush({ force: true });
    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    expect(await done).toBe('saved');
    expect(t.queue.unsavedOnLeave()).toBe(false);
  });

  it('a new promesa without a práctica that holds typed text has something to keep', async () => {
    const t = setup();
    t.setDraft({ ...emptyDraft(null), evidencia: 'algo escrito' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.create).not.toHaveBeenCalled();
    expect(t.queue.hasUnsaved()).toBe(false);
    expect(t.queue.unsavedOnLeave()).toBe(true);
    t.queue.close();
    expect(t.queue.unsavedOnLeave()).toBe(false);
  });

  it('a condición without its person has something to keep', () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, condiciones: [{ ...emptyCondicion(), texto: 'Una hora' }] });
    t.queue.changed();
    expect(t.queue.unsavedOnLeave()).toBe(true);
  });
});

describe('the revision rule', () => {
  it('later saves carry the revision the server last answered, in order, and never two at once', async () => {
    const base = { ...emptyDraft('k-rubricas'), nivelPartida: 1 as const };
    const t = setup({ draft: base, revision: 4 });
    t.setDraft({ ...base, evidencia: 'uno' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.save).toHaveBeenCalledTimes(1);
    expect((t.deps.save as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({ expectedState: 'borrador', expectedRevision: 4 });

    // Two more changes while the first save is on its way: nothing else goes out yet.
    t.setDraft({ ...base, evidencia: 'dos' });
    t.queue.changed();
    t.pause();
    t.setDraft({ ...base, evidencia: 'tres' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.save).toHaveBeenCalledTimes(1);

    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    await flushMicro();
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    const second = (t.deps.save as ReturnType<typeof vi.fn>).mock.calls[1][1];
    expect(second.expectedRevision).toBe(5);
    expect(second.fields.evidencia).toBe('tres');

    t.saveCalls[1].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 6 } });
    await flushMicro();
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    expect(t.queue.currentRevision).toBe(6);
    expect(t.statuses.at(-1)).toEqual({ kind: 'saved' });
    expect(t.queue.hasUnsaved()).toBe(false);
  });

  it('a change that leaves the fields as stored sends nothing', async () => {
    const base = { ...emptyDraft('k-rubricas'), nivelPartida: 1 as const };
    const t = setup({ draft: base });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.save).not.toHaveBeenCalled();
  });

  it('a 409 stops the queue: the sentence is shown, the draft stays, nothing more is sent', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'escrito por Marta' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    t.saveCalls[0].resolve({ kind: 'refused', status: 409, message: 'Alguien cambió esta promesa…', code: 'stale' });
    await flushMicro();
    expect(t.statuses.at(-1)).toEqual({ kind: 'conflict', message: 'Alguien cambió esta promesa…' });
    expect(t.queue.isStopped).toBe(true);
    expect(t.getDraft().evidencia).toBe('escrito por Marta');
    t.setDraft({ ...base, evidencia: 'más' });
    t.queue.changed();
    t.pause();
    await t.queue.flush();
    expect(t.deps.save).toHaveBeenCalledTimes(1);
  });

  it('a 404 stops it with its own sentence', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'x' });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    t.saveCalls[0].resolve({ kind: 'not_found' });
    expect(await done).toBe('conflict');
    expect(t.statuses.at(-1)).toEqual({ kind: 'conflict', message: GONE_SENTENCE });
  });

  it('a failure says so and is tried again with the next change, with the same revision', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base, revision: 4 });
    t.setDraft({ ...base, evidencia: 'x' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    t.saveCalls[0].resolve({ kind: 'failed' });
    await flushMicro();
    expect(t.statuses.at(-1)).toEqual({ kind: 'failed' });
    expect(t.queue.hasUnsaved()).toBe(true);
    t.setDraft({ ...base, evidencia: 'xy' });
    t.queue.changed();
    t.pause();
    await flushMicro();
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    expect((t.deps.save as ReturnType<typeof vi.fn>).mock.calls[1][1].expectedRevision).toBe(4);
  });

  it('a 400 shows the route sentence and its code, and does not stop', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'x' });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    t.saveCalls[0].resolve({ kind: 'refused', status: 400, message: 'Quien aporta…', code: 'provider_not_eligible' });
    expect(await done).toBe('refused');
    expect(t.statuses.at(-1)).toEqual({ kind: 'refused', message: 'Quien aporta…', code: 'provider_not_eligible' });
    expect(t.queue.isStopped).toBe(false);
  });

  it('waits SAVE_PAUSE_MS after the last change', () => {
    expect(SAVE_PAUSE_MS).toBeGreaterThanOrEqual(500);
  });
});

describe('new condiciones and hitos', () => {
  it('one new row per list per save; the key comes from the view and is sent back afterwards', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base, revision: 4 });
    const c1 = { ...emptyCondicion(), texto: 'Una hora', provider: { id: RAUL, name: 'Raúl Pinto' } };
    const c2 = { ...emptyCondicion(), texto: 'Una sesión', provider: { id: RAUL, name: 'Raúl Pinto' } };
    const h1 = { ...emptyHito(), nombre: 'Primero' };
    t.setDraft({ ...base, condiciones: [c1, c2], hitos: [h1] });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    const first = (t.deps.save as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(first.fields.condiciones).toEqual([{ texto: 'Una hora', provider_id: RAUL }]);
    expect(first.fields.hitos).toEqual([{ nombre: 'Primero', mes_inicio: null, fecha_fin: null, evidencia: null }]);
    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    await flushMicro();
    expect(t.deps.view).toHaveBeenCalledTimes(1);
    t.viewCalls[0].resolve({
      kind: 'ok',
      data: view({
        revision: 5,
        condiciones: [{ condicion_id: COND_1, condicion_key: COND_1, texto: 'Una hora', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending' }],
        hitos: [{ hito_id: HITO_1, hito_key: HITO_1, nombre: 'Primero', mes_inicio: null, fecha_fin: null, evidencia: null, state: 'pendiente' }],
      }),
    });
    await flushMicro();
    expect(t.getDraft().condiciones[0].key).toBe(COND_1);
    expect(t.getDraft().hitos[0].key).toBe(HITO_1);
    // The second condición goes out in the next save, with the first one's key.
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    const second = (t.deps.save as ReturnType<typeof vi.fn>).mock.calls[1][1];
    expect(second.expectedRevision).toBe(5);
    expect(second.fields.condiciones).toEqual([
      { condicion_key: COND_1, texto: 'Una hora', provider_id: RAUL },
      { texto: 'Una sesión', provider_id: RAUL },
    ]);
    expect(second.fields.hitos).toEqual([{ hito_key: HITO_1, nombre: 'Primero', mes_inicio: null, fecha_fin: null, evidencia: null }]);
    t.saveCalls[1].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 6 } });
    await flushMicro();
    t.viewCalls[1].resolve({
      kind: 'ok',
      data: view({
        revision: 6,
        condiciones: [
          { condicion_id: COND_1, condicion_key: COND_1, texto: 'Una hora', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending' },
          { condicion_id: COND_2, condicion_key: COND_2, texto: 'Una sesión', provider_id: RAUL, provider_name: 'Raúl Pinto', answer: 'pending' },
        ],
        hitos: [{ hito_id: HITO_1, hito_key: HITO_1, nombre: 'Primero', mes_inicio: null, fecha_fin: null, evidencia: null, state: 'pendiente' }],
      }),
    });
    expect(await done).toBe('saved');
    expect(t.getDraft().condiciones.map((c) => c.key)).toEqual([COND_1, COND_2]);
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    expect(t.queue.hasUnsaved()).toBe(false);
  });

  it('a condición without its person is not sent and stays unsaved', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'x', condiciones: [{ ...emptyCondicion(), texto: 'Algo' }] });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    expect((t.deps.save as ReturnType<typeof vi.fn>).mock.calls[0][1].fields.condiciones).toEqual([]);
    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    await done;
    expect(t.queue.hasUnsaved()).toBe(true);
  });

  it('a stored hito with a date outside the year holds the whole list back', async () => {
    const base = { ...emptyDraft('k-rubricas'), hitos: [{ ...emptyHito(), key: HITO_2, nombre: 'Uno', fechaFin: '2027-05-01' }] };
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'x', hitos: [{ ...base.hitos[0], fechaFin: '2028-01-10' }] });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    const fields = (t.deps.save as ReturnType<typeof vi.fn>).mock.calls[0][1].fields;
    expect(fields).not.toHaveProperty('hitos');
    expect(fields.evidencia).toBe('x');
    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    await done;
    expect(t.queue.hasUnsaved()).toBe(true);
  });

  it('a view whose revision is not the saved one means someone else changed it: stop', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base, revision: 4 });
    t.setDraft({ ...base, hitos: [emptyHito()] });
    const done = t.queue.flush({ force: true });
    await flushMicro();
    t.saveCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 5 } });
    await flushMicro();
    t.viewCalls[0].resolve({ kind: 'ok', data: view({ revision: 7 }) });
    expect(await done).toBe('conflict');
    expect(t.statuses.at(-1)).toEqual({ kind: 'conflict', message: CONFLICT_SENTENCE });
  });
});

describe('proponerMeta and leaving', () => {
  it('gives the state, round, terms and last revision; reads the view when they are not known', async () => {
    const t = setup();
    t.setDraft(emptyDraft('k-rubricas'));
    const done = t.queue.flush({ force: true });
    await flushMicro();
    t.createCalls[0].resolve({ kind: 'ok', data: { promesa_id: PROMESA, revision: 1 } });
    await flushMicro();
    t.viewCalls[0].resolve({ kind: 'ok', data: view({ revision: 1, proposal_round: 0, condiciones: [], hitos: [] }) });
    await done;
    expect(await t.queue.proponerMeta()).toEqual({ promesaId: PROMESA, state: 'borrador', round: 0, termsId: TERMS, revision: 1 });
  });

  it('leave() sends what waits with keepalive', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.setDraft({ ...base, evidencia: 'antes de cerrar' });
    t.queue.changed();
    expect(t.queue.hasUnsaved()).toBe(true);
    t.queue.leave();
    await flushMicro();
    expect((t.deps.save as ReturnType<typeof vi.fn>).mock.calls[0][2]).toEqual({ keepalive: true });
  });

  it('after close() nothing is unsaved and nothing is sent', async () => {
    const base = emptyDraft('k-rubricas');
    const t = setup({ draft: base });
    t.queue.close();
    t.setDraft({ ...base, evidencia: 'x' });
    t.queue.changed();
    expect(t.queue.hasUnsaved()).toBe(false);
    await t.queue.flush({ force: true });
    expect(t.deps.save).not.toHaveBeenCalled();
  });
});
