/**
 * Diseño 2027, release 3: the autosave of a promesa being written («Borrador», or «Devuelta» being adjusted).
 *
 * THE REVISION RULE (R3-S1): the queue keeps the revision the server last answered and sends it with every save;
 * after a save the next revision is the one the route answered. Saves go strictly one after another: a change
 * made while a save is on its way waits until that save's answer has arrived, then goes out with the new revision
 * (two saves in flight would make the second stale by our own doing). A 409 that says someone else changed the
 * promesa (or that its state takes no edit now), or a 404, stops the queue for good: what the person typed stays
 * on the screen, and the screen offers only «Recargar».
 *
 * The first save that has a práctica creates the draft (POST, revision 1); later saves are PUTs. After a creation,
 * and after a save that carried a new condición or hito, the view is read once: it gives the state, the round
 * and the terms the act «Proponer» must send back, and the key the database gave the new row (the only key of
 * that list that was not sent). If the view's revision is not the one the save answered, someone else changed the
 * promesa: the queue stops as for a 409.
 *
 * No React here: the component gives the queue its fetchers, a way to read the draft now and the callbacks.
 */
import type { PromesaState } from '../../../../lib/diseno/shared';
import type {
  FormClientResult,
  FormFields,
  FormSaveAnswer,
  FormSaveBody,
  FormView,
} from '../../../../lib/diseno/promesas/formClient';
import { buildFields, emptyDraft, fieldsSignature, type BuiltFields, type Draft } from './draft';
import { CONFLICT_SENTENCE, GONE_SENTENCE } from './textos';

/** The pause after the last change before a save goes out. */
export const SAVE_PAUSE_MS = 1200;
/** At most this many saves follow each other in one run (one new row per list per save). */
const MAX_STEPS = 60;

export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'failed' }
  | { kind: 'refused'; message: string; code?: string }
  | { kind: 'conflict'; message: string };

export type SaveOutcome = 'saved' | 'nothing' | 'not_ready' | 'failed' | 'refused' | 'conflict';

export interface SaveQueueDeps {
  disenoId: string;
  year: number;
  /** The draft as it is on the screen now. */
  getDraft: () => Draft;
  create: (disenoId: string, fields: FormFields, options: { keepalive?: boolean }) => Promise<FormClientResult<FormSaveAnswer>>;
  save: (promesaId: string, body: FormSaveBody, options: { keepalive?: boolean }) => Promise<FormClientResult<FormSaveAnswer>>;
  view: (promesaId: string) => Promise<FormClientResult<FormView>>;
  /** The database's keys for rows that were new. */
  onKeys: (keys: { condicion?: { localId: string; key: string }; hito?: { localId: string; key: string } }) => void;
  onStatus: (status: SaveStatus) => void;
  onCreated: (promesaId: string) => void;
  /** The request that creates the promesa goes out (true) and has its answer (false). */
  onCreating?: (pending: boolean) => void;
  /** The view read right after the creation: what the database stored (the práctica and its names). */
  onCreatedView?: (view: FormView) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Where a stored promesa starts: its view as the page read it. */
export interface SaveStart {
  promesaId: string;
  revision: number;
  state: PromesaState;
  round: number;
  termsId: string | null;
  draft: Draft;
}

export interface ProponerMeta {
  promesaId: string;
  state: PromesaState;
  round: number;
  termsId: string | null;
  revision: number;
}

interface PendingSync {
  built: BuiltFields;
  fields: FormFields;
}

export class SaveQueue {
  private readonly deps: SaveQueueDeps;
  private promesaId: string | null = null;
  private revision: number | null = null;
  private state: PromesaState | null = null;
  private round: number | null = null;
  private termsId: string | null | undefined = undefined;
  private lastSig: string | null = null;
  private touched = false;
  private stopped = false;
  private closed = false;
  private keepalive = false;
  private pendingSync: PendingSync | null = null;
  private inFlight: Promise<SaveOutcome> | null = null;
  private again = false;
  private timer: unknown = null;
  private creationView = false;

  constructor(deps: SaveQueueDeps, start?: SaveStart) {
    this.deps = deps;
    if (start) {
      this.promesaId = start.promesaId;
      this.revision = start.revision;
      this.state = start.state;
      this.round = start.round;
      this.termsId = start.termsId;
      this.lastSig = fieldsSignature(buildFields(start.draft, deps.year, false).fields);
    }
  }

  /** The promesa's id once it exists. */
  get id(): string | null {
    return this.promesaId;
  }

  /** The revision the server last answered (null before the first save of a new promesa). */
  get currentRevision(): number | null {
    return this.revision;
  }

  get isStopped(): boolean {
    return this.stopped;
  }

  /** A change was made: save after the pause. */
  changed(): void {
    if (this.stopped || this.closed) return;
    this.touched = true;
    this.cancelTimer();
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    this.timer = set(() => {
      this.timer = null;
      void this.run();
    }, SAVE_PAUSE_MS);
  }

  /** Save now whatever waits (also a draft nobody changed yet, when asked for by «Proponer»). */
  async flush(options: { force?: boolean } = {}): Promise<SaveOutcome> {
    if (options.force) this.touched = true;
    this.cancelTimer();
    const outcome = await this.run();
    // A change made while this run was going was saved by it: its pause has nothing left to send. The pause is
    // kept whenever anything is left to do (a run that did not end well, a view still to read, a change not sent).
    if ((outcome === 'saved' || outcome === 'nothing') && this.pendingSync === null && !this.unsavedChange()) this.cancelTimer();
    return outcome;
  }

  /** The page is being left: send what waits, and let the browser finish it after the page is gone. */
  leave(): void {
    this.keepalive = true;
    if (this.timer !== null || this.unsavedChange()) {
      this.cancelTimer();
      void this.run();
    }
  }

  /** Something on the screen is not stored yet (a pause running, a save on its way, a change not sent). */
  hasUnsaved(): boolean {
    if (this.closed) return false;
    if (this.timer !== null || this.inFlight !== null || this.pendingSync !== null) return true;
    if (!this.touched) return false;
    const draft = this.deps.getDraft();
    if (this.promesaId === null && !draft.practicaKey) return false;
    const built = buildFields(draft, this.deps.year, this.promesaId === null);
    return built.leftover || fieldsSignature(built.fields) !== this.lastSig;
  }

  /**
   * Leaving by a link inside the app: something on the screen is not stored (a save waiting, on its way, failed or
   * refused, a conflict, a field a save leaves out), or a new promesa without a práctica holds typed text.
   */
  unsavedOnLeave(): boolean {
    if (this.closed) return false;
    if (this.hasUnsaved()) return true;
    if (!this.touched || this.promesaId !== null) return false;
    const built = buildFields(this.deps.getDraft(), this.deps.year, true);
    const empty = buildFields(emptyDraft(null), this.deps.year, true);
    return built.leftover || fieldsSignature(built.fields) !== fieldsSignature(empty.fields);
  }

  /** No more saves (after «Proponer» succeeded). */
  close(): void {
    this.closed = true;
    this.cancelTimer();
  }

  /** What «Proponer» sends back; reads the view once when the round or the terms are not known yet. */
  async proponerMeta(): Promise<ProponerMeta | null> {
    if (this.promesaId === null || this.revision === null || this.stopped) return null;
    if (this.state === null || this.round === null || this.termsId === undefined) {
      const ok = await this.sync(null);
      if (!ok) return null;
    }
    return {
      promesaId: this.promesaId,
      state: this.state as PromesaState,
      round: this.round as number,
      termsId: this.termsId ?? null,
      revision: this.revision,
    };
  }

  /** A 409 or 404 met elsewhere (by «Proponer»): stop as the saves do. */
  stop(message: string): void {
    this.stopped = true;
    this.cancelTimer();
    this.deps.onStatus({ kind: 'conflict', message });
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      const clear = this.deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
      clear(this.timer);
      this.timer = null;
    }
  }

  private unsavedChange(): boolean {
    if (!this.touched) return false;
    const draft = this.deps.getDraft();
    if (this.promesaId === null && !draft.practicaKey) return false;
    return fieldsSignature(buildFields(draft, this.deps.year, this.promesaId === null).fields) !== this.lastSig;
  }

  private run(): Promise<SaveOutcome> {
    if (this.inFlight) {
      // One save at a time: this change goes out once the save on its way has its answer.
      this.again = true;
      return this.inFlight;
    }
    const loop = async (): Promise<SaveOutcome> => {
      let outcome: SaveOutcome = 'nothing';
      let steps = 0;
      let saved = false;
      do {
        this.again = false;
        outcome = await this.step();
        if (outcome === 'saved') saved = true;
        steps += 1;
      } while ((this.again || outcome === 'saved') && steps < MAX_STEPS && (outcome === 'saved' || outcome === 'nothing'));
      return saved && outcome === 'nothing' ? 'saved' : outcome;
    };
    this.inFlight = loop().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async step(): Promise<SaveOutcome> {
    if (this.stopped) return 'conflict';
    if (this.closed) return 'nothing';
    if (this.pendingSync && !(await this.sync(this.pendingSync))) return this.stopped ? 'conflict' : 'failed';
    if (!this.touched) return 'nothing';
    const draft = this.deps.getDraft();
    const creating = this.promesaId === null;
    if (creating && !draft.practicaKey) return 'not_ready';
    const built = buildFields(draft, this.deps.year, creating);
    const sig = fieldsSignature(built.fields);
    if (!creating && sig === this.lastSig) {
      this.deps.onStatus({ kind: 'saved' });
      return 'nothing';
    }
    this.deps.onStatus({ kind: 'saving' });
    const options = this.keepalive ? { keepalive: true } : {};
    let answer: FormClientResult<FormSaveAnswer>;
    if (creating) {
      this.deps.onCreating?.(true);
      try {
        answer = await this.deps.create(this.deps.disenoId, built.fields, options);
      } finally {
        this.deps.onCreating?.(false);
      }
    } else {
      answer = await this.deps.save(
        this.promesaId as string,
        { expectedState: this.state as PromesaState, expectedRevision: this.revision as number, fields: built.fields },
        options
      );
    }
    if (answer.kind === 'not_found') {
      this.stop(GONE_SENTENCE);
      return 'conflict';
    }
    if (answer.kind === 'refused') {
      if (answer.status === 409 && (answer.code === 'stale' || answer.code === 'invalid_transition')) {
        this.stop(answer.message);
        return 'conflict';
      }
      this.deps.onStatus(answer.code ? { kind: 'refused', message: answer.message, code: answer.code } : { kind: 'refused', message: answer.message });
      return 'refused';
    }
    if (answer.kind === 'failed') {
      this.deps.onStatus({ kind: 'failed' });
      return 'failed';
    }
    this.revision = answer.data.revision;
    this.lastSig = sig;
    if (creating) {
      this.promesaId = answer.data.promesa_id;
      this.state = 'borrador';
      this.round = null;
      this.termsId = undefined;
      this.creationView = true;
      this.deps.onCreated(answer.data.promesa_id);
    }
    if (creating || built.newCondicion || built.newHito) {
      this.pendingSync = { built, fields: built.fields };
      if (!(await this.sync(this.pendingSync))) return this.stopped ? 'conflict' : 'failed';
    }
    this.deps.onStatus({ kind: 'saved' });
    return 'saved';
  }

  /** Read the view once: state, round, terms, and the keys of the new rows of the last save. */
  private async sync(pending: PendingSync | null): Promise<boolean> {
    const answer = await this.deps.view(this.promesaId as string);
    if (answer.kind === 'not_found') {
      this.stop(GONE_SENTENCE);
      return false;
    }
    if (answer.kind !== 'ok') {
      this.deps.onStatus({ kind: 'failed' });
      return false;
    }
    const view = answer.data;
    if (view.revision !== this.revision) {
      this.stop(CONFLICT_SENTENCE);
      return false;
    }
    this.state = view.state;
    this.round = view.proposal_round;
    this.termsId = view.terms_id;
    if (this.creationView) {
      this.creationView = false;
      this.deps.onCreatedView?.(view);
    }
    if (pending) {
      const keys: Parameters<SaveQueueDeps['onKeys']>[0] = {};
      const fields: FormFields = { ...pending.fields };
      if (pending.built.newCondicion) {
        const fresh = view.condiciones.map((c) => c.condicion_key).filter((k) => !pending.built.sentCondicionKeys.includes(k));
        if (fresh.length !== 1) {
          this.stop(CONFLICT_SENTENCE);
          return false;
        }
        keys.condicion = { localId: pending.built.newCondicion.localId, key: fresh[0] };
        const list = [...(fields.condiciones ?? [])];
        list[pending.built.newCondicion.index] = { condicion_key: fresh[0], ...list[pending.built.newCondicion.index] };
        fields.condiciones = list;
      }
      if (pending.built.newHito) {
        const fresh = view.hitos.map((h) => h.hito_key).filter((k) => !pending.built.sentHitoKeys.includes(k));
        if (fresh.length !== 1) {
          this.stop(CONFLICT_SENTENCE);
          return false;
        }
        keys.hito = { localId: pending.built.newHito.localId, key: fresh[0] };
        const list = [...(fields.hitos ?? [])];
        list[pending.built.newHito.index] = { hito_key: fresh[0], ...list[pending.built.newHito.index] };
        fields.hitos = list;
      }
      // What is stored now, written as the next save will write it once the keys are on the screen.
      this.lastSig = fieldsSignature(fields);
      if (keys.condicion || keys.hito) this.deps.onKeys(keys);
    }
    this.pendingSync = null;
    return true;
  }
}
