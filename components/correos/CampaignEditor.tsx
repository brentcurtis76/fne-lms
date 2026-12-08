import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Input, Notice, Radio, Switch, useConfirm } from '../ui/kit';
import { BLOCK_KINDS, BLOCK_KIND_NAMES, takesBackground } from '../../lib/correos/blocks';
import { callApi, failureText } from './api';
import { campaignApi, ResultNotice, type CampaignDetail } from './CampaignFrame';
import {
  AB_MESSAGES,
  AB_SHARE,
  AB_WAIT_HOURS,
  abtestPlanSentence,
  BLOCK_KIND_WORDS,
  changeByKey,
  formatChileDateTime,
  moveBlock,
  newBlock,
  NO_ERRORS,
  readWholeIn,
  refusalMessages,
  removeBlock,
  replaceBlock,
  sortRefusals,
  STARTED,
  stateWord,
  toEditorBlocks,
  toStoredBlocks,
  type EditorBlock,
  type FieldErrors,
  type FieldName,
} from './campaign-screens';
import { BackgroundField, ColumnsFields, PictureFields, placeOfBlock, SETTINGS_WORDS, SpacerField, uploadPlace, withBackground, type UploadTo } from './BlockSettings';
import type { EditorBrand } from './editor-brand';
import type { EmailContent } from '../../lib/correos/types';
import { LIVE_WORDS, LiveEmailPanel, LiveNotices, useLiveEmail, VersionChooser, type LivePayload } from './LiveEmail';
import { EmailPicture, PICTURE_WORDS, useWideScreen } from './EmailPicture';
import { RichTextEditor } from './RichTextEditor';
import { BlockSortList, DRAG_WORDS, DragHandle, SortableBlock, type BlockDragParts } from './BlockDrag';
import { addressPart, describeTestAnswer, screenCheck, screenRefusal, TestAddressField, TestResult, useTestAddress, type TestOutcome, type TestViewer } from './TestAddress';
import { ABORT_AFTER_MS, EditingLock, LOCK_WORDS, OPEN_DEADLINE_MS, pageLoad, SAVE_DEADLINE_MS, UPLOAD_DEADLINE_MS } from './editing-lock';

const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** The kinds that need an uploaded picture, so a saved campaign (the upload goes to the campaign). */
const PICTURE_KINDS: readonly EditorBlock['kind'][] = ['picture', 'header-picture'];

/** The test id of each kind's «add» button: release 3's three, then release 8's five. */
const ADD_IDS: Record<EditorBlock['kind'], string> = {
  text: 'correos-agregar-texto',
  picture: 'correos-agregar-imagen',
  button: 'correos-agregar-boton',
  columns: 'correos-agregar-columnas',
  divider: 'correos-agregar-linea',
  spacer: 'correos-agregar-espacio',
  'header-picture': 'correos-agregar-cabecera',
  highlight: 'correos-agregar-recuadro',
};

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

type Result = { tone: 'success' | 'error' | 'warning'; title: string; text?: string; n: number };

/**
 * What `waitAtMost` gives when its time ran out first: one plain object, told apart by identity. It is a plain object
 * and not a `Symbol` on purpose; keep it so.
 */
const LATE = Object.freeze({ late: true as const });
type Late = typeof LATE;
const isLate = (value: unknown): value is Late => value === LATE;
/** No picture uploading (a read-only editor). */
const NOTHING_UPLOADING: ReadonlySet<string> = new Set<string>();
type Version = 'A' | 'B';
type BlockErrors = Record<number, Partial<Record<FieldName, string>>>;

/**
 * The editor of a campaign (W1): subject, preview line and the blocks (text, picture, button), each moved with
 * «Subir» and «Bajar» and removable. Saving sends the whole draft; the server checks it and its refusals appear
 * beside the field they are about. A campaign that has started (or was cancelled) is shown read-only.
 *
 * `campaign` null is a new campaign: the first save creates it and the page moves to its address. A picture is
 * uploaded to the campaign it belongs to, so pictures can be added once the campaign has been saved once: before
 * that, «Agregar imagen» is off and says why beside it.
 *
 * Release 4 (A1, A2): the switch «Prueba A/B», off by default. Off, no field of version B is shown, and a campaign
 * that never had it on is saved exactly as in release 3 (the request carries nothing about it); one that had it
 * on and is switched off is saved with `abtestOn: false` (the server then clears version B). On: version B's
 * subject (required), its preview line, and either the same content as version A or its own, which starts as a
 * copy of A's blocks at that moment and is edited with the same block editor; the share per version and the hours
 * of the wait, with one sentence that says what will happen. A scheduled campaign whose stored A/B test is off
 * cannot have it turned on (the switch is off and says why; `save` refuses it too); one whose test is on can still
 * edit version B or turn the test off.
 *
 * Release 8, part 8d2: every text body is written with the toolbar editor (`RichTextEditor`), with the brand's
 * colours that read on the block's background (`brand`, from the page; without it no colour is offered); the
 * block menu offers the eight kinds, each with its settings (`BlockSettings`); and the real email, drawn by the
 * server, stands beside the form (below it on a phone) and follows every change (`LiveEmail`), for version A or,
 * with the A/B test on, version B.
 *
 * Release 8, part 8e: `start` is the first content of a NEW campaign, from the starting design the admin chose
 * (`lib/correos/designs.ts`); it is read once, when the editor opens, and only when `campaign` is null. Without it,
 * or with no block in it («En blanco»), a new campaign opens as before: one empty text block.
 *
 * Release 9, part 9a: at computer width (`xl`) the right side shows by default the editable picture of the email
 * (`EmailPicture`), which reads and writes the same blocks as the form; a switch shows instead the real email of
 * release 8 («Correo real»). A block selected in the picture marks its card in the form (the side panel with its
 * settings). Below `xl`, on a read-only campaign, or without the brand's look, the right side is release 8's.
 *
 * Release 9, part 9c (L4): `focusFirst` (the new-email page passes it once a starting design is chosen) moves the
 * keyboard focus to the subject, the form's first field, when the editor opens.
 *
 * Release 10 (P1, P11 to P13): with `viewer` (the signed-in admin, from the page guard) and a saved, editable
 * campaign, the button row also offers «Guardar y enviar prueba» with the test's address field (`TestAddress`). It
 * saves through the same path as «Guardar cambios» and only when that save succeeded posts the test (the version
 * shown, for an A/B email). A refused save shows the save's own message and sends nothing. A new campaign (no id
 * yet) offers no test: the line beside the button says the test comes once the campaign is saved (its first save
 * moves to the campaign's own page). Enter in the address field neither saves nor sends. A scheduled campaign says
 * beside the button when it goes out and that saving changes what goes out then; a campaign that has started says
 * that it is already going out, and offers no test here (it is read-only).
 */
export function CampaignEditor({
  campaign,
  onSaved,
  brand = null,
  start = null,
  focusFirst = false,
  viewer = null,
}: {
  campaign: CampaignDetail | null;
  onSaved?: () => void;
  brand?: EditorBrand | null;
  start?: EmailContent | null;
  focusFirst?: boolean;
  viewer?: TestViewer | null;
}) {
  const router = useRouter();
  const readOnly = campaign !== null && !campaign.editable;
  const first = campaign ? null : start;
  const [subject, setSubject] = useState(campaign?.subject ?? first?.subject ?? '');
  const [previewLine, setPreviewLine] = useState(campaign?.previewLine ?? first?.previewLine ?? '');
  const subjectField = useRef<HTMLInputElement>(null);
  // Once, when the editor opens after a starting design was chosen (the picker that had the focus is gone).
  const focusOnOpen = useRef(focusFirst && !readOnly);
  useEffect(() => {
    if (!focusOnOpen.current) return;
    focusOnOpen.current = false;
    subjectField.current?.focus();
  }, []);
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => {
    if (campaign) return toEditorBlocks(campaign.blocks, { openText: true });
    if (first && first.blocks.length > 0) return toEditorBlocks(first.blocks, { openText: true });
    return [newBlock('text')];
  });
  // Release 4: version B.
  const [abOn, setAbOn] = useState(campaign?.abtestOn === true);
  const [subjectB, setSubjectB] = useState(campaign?.subjectB ?? '');
  const [previewLineB, setPreviewLineB] = useState(campaign?.previewLineB ?? '');
  const [ownBody, setOwnBody] = useState(Boolean(campaign?.abtestOn && campaign.blocksB));
  const [blocksB, setBlocksB] = useState<EditorBlock[]>(() => (campaign?.abtestOn && campaign.blocksB ? toEditorBlocks(campaign.blocksB, { openText: true }) : []));
  const [shareText, setShareText] = useState(String(campaign?.abtestShare ?? AB_SHARE.default));
  const [waitText, setWaitText] = useState(String(campaign?.abtestWaitHours ?? AB_WAIT_HOURS.default));
  // Whether the server holds A/B on for this campaign: only then does switching it off need saying.
  const storedOn = useRef(campaign?.abtestOn === true);
  // A scheduled campaign whose stored A/B test is off cannot get one here: at its hour the audience is not checked
  // for the test, so it could stay scheduled and never go out. Its schedule must be cancelled first.
  const abAddLocked = campaign !== null && campaign.state === 'scheduled' && (!storedOn.current || campaign.abtestOn !== true);
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [saving, setSaving] = useState(false);
  // Release 9, fix 4: the same as `saving`, read at once (an upload asks it before it starts).
  const savingNow = useRef(false);
  const lockForSave = (on: boolean) => {
    savingNow.current = on;
    setSaving(on);
  };
  // Release 9, fix 3: while a picture is uploading (any block, the form or a column; version A or B) «Guardar» is off
  // and `save` refuses: its answer would change the content after the request was made.
  // Release 9, fix 4: the uploads under way, one per place (`uploadPlace`: a block's key and which picture of it), with
  // the token of the newest upload of each place. Only that upload may write its answer. A newer upload to the same
  // place replaces it (the older request is cancelled), and removing the picture or its block forgets the place
  // (`forgetUploads`): an answer whose token is no longer here is dropped without a word. The places listed are the
  // fields shown busy, and their number is what holds «Guardar».
  const uploads = useRef(new Map<string, { token: number; controller: AbortController | null }>());
  const lastToken = useRef(0);
  const [uploading, setUploading] = useState<ReadonlySet<string>>(NOTHING_UPLOADING);
  const showUploads = () => setUploading(new Set(uploads.current.keys()));
  const uploadsPending = uploading.size;
  /** Forgets every upload under way at a place `gone` names (its picture or its block was removed). */
  const forgetUploads = (gone: (place: string) => boolean) => {
    let forgot = false;
    uploads.current.forEach((upload, place) => {
      if (!gone(place)) return;
      upload.controller?.abort();
      uploads.current.delete(place);
      forgot = true;
    });
    if (forgot) showUploads();
  };
  // Release 9, fix 4: the blocks as they are now, so that an upload's answer finds its block's place in the list
  // (the block may have moved meanwhile).
  const blocksNow = useRef({ A: blocks, B: blocksB });
  useEffect(() => {
    blocksNow.current = { A: blocks, B: blocksB };
  });
  const [result, setResult] = useState<Result | null>(() =>
    campaign && router?.query?.guardada === '1' ? { tone: 'success', title: 'Campaña guardada.', text: 'Ya puedes agregar imágenes y ver la vista previa.', n: 0 } : null
  );
  const counter = useRef(1);
  // Release 9, fix 3: whether the editor is still on the page, and the timers of its waits (cleared when it leaves).
  const alive = useRef(true);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  // Release 9, fix 4: the requests still running (the save and every upload), cancelled when the editor leaves, so
  // that nothing of it (a request, or the save request's own abort timer) outlives it.
  const running = useRef(new Set<AbortController>());
  useEffect(() => {
    alive.current = true;
    const own = timers.current;
    const requests = running.current;
    return () => {
      alive.current = false;
      own.forEach((timer) => clearTimeout(timer));
      own.clear();
      requests.forEach((request) => request.abort());
      requests.clear();
    };
  }, []);
  /** A controller for one request, cancelled if the editor leaves first; `done` when the request has ended. */
  const startRequest = () => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    if (controller) running.current.add(controller);
    return {
      controller,
      done: () => {
        if (controller) running.current.delete(controller);
      },
    };
  };
  /** Runs `then` after `ms`, unless the editor has left the page by then. */
  const after = (ms: number, then: () => void) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      if (alive.current) then();
    }, ms);
    timers.current.add(timer);
    return timer;
  };
  /** What `promise` gives, or `LATE` once `ms` have passed first (`promise` must not reject). */
  const waitAtMost = <T,>(promise: Promise<T>, ms: number) =>
    new Promise<T | Late>((resolve) => {
      const timer = after(ms, () => resolve(LATE));
      void promise.then((value) => {
        clearTimeout(timer);
        timers.current.delete(timer);
        resolve(value);
      });
    });
  const { confirm, confirmDialog } = useConfirm('correos-editor-confirmar');
  const show = (next: Omit<Result, 'n'>) => {
    counter.current += 1;
    setResult({ ...next, n: counter.current });
  };

  const share = readWholeIn(shareText, AB_SHARE);
  const wait = readWholeIn(waitText, AB_WAIT_HOURS);

  /** The A/B part of the request: nothing for a campaign that never had it on. */
  const abtestFields = () => {
    if (abOn) {
      return {
        abtestOn: true,
        subjectB,
        previewLineB,
        blocksB: ownBody ? toStoredBlocks(blocksB) : null,
        abtestShare: share,
        abtestWaitHours: wait,
      };
    }
    return storedOn.current ? { abtestOn: false } : {};
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    await saveNow();
  };

  /**
   * The save itself (release 10: shared by «Guardar cambios» and «Guardar y enviar prueba»). Answers whether the
   * campaign's changes were saved (200), and with which A/B setting. `quiet`: on success the save's own notice is
   * not shown (the test's message says it); every refusal shows the save's own message as always.
   */
  const saveNow = async ({ quiet = false }: { quiet?: boolean } = {}): Promise<{ saved: boolean; abOn: boolean }> => {
    const notSaved = { saved: false, abOn };
    if (readOnly) return notSaved;
    if (uploads.current.size > 0) {
      // The button is off then; this holds for any other way of sending the form too.
      show({ tone: 'warning', title: LOCK_WORDS.uploadPendingTitle, text: LOCK_WORDS.uploadPending });
      return notSaved;
    }
    setErrors(NO_ERRORS);
    setResult(null);
    if (abOn && abAddLocked) {
      // Also refused here, so that a page left open from before the schedule cannot add the test either.
      show({ tone: 'error', title: 'No se guardó.', text: AB_MESSAGES.scheduledNoAdd });
      return notSaved;
    }
    if (abOn) {
      // The form's own checks of version B: nothing is sent without its subject or with a number out of range.
      const own: FieldErrors = { general: [], blocks: {} };
      if (!subjectB.trim()) own.subjectB = AB_MESSAGES.subjectBMissing;
      if (share === null) own.share = AB_MESSAGES.shareInvalid;
      if (wait === null) own.wait = AB_MESSAGES.waitInvalid;
      if (own.subjectB || own.share || own.wait) {
        setErrors(own);
        show({ tone: 'error', title: 'No se guardó.', text: 'Revisa los campos marcados.' });
        return notSaved;
      }
    }
    // Release 9, fix 2: from here until the answer (and, for a new campaign, until its page has taken over) nothing
    // of the email can be changed: the request carries the blocks as they are now, so what was typed or moved
    // meanwhile would be lost (a new campaign's page shows only what was sent) or called saved when it was not.
    lockForSave(true);
    const sentOn = abOn;
    const body = { subject, previewLine, blocks: toStoredBlocks(blocks), listIds: campaign?.target_list_ids ?? [], ...abtestFields() };
    // Release 9, fix 3: the wait has a deadline (the request itself is cancelled a moment later, so a late answer
    // changes nothing). When it passes the editor unlocks with the draft as it is and says what is not known.
    const timeoutMs = SAVE_DEADLINE_MS + ABORT_AFTER_MS;
    // Release 9, fix 4: cancelled (with its own abort timer) if the editor leaves before the request has ended.
    const tracked = startRequest();
    const signal = tracked.controller?.signal;
    const request = campaign
      ? callApi(campaignApi(campaign.id), { method: 'PATCH', body, timeoutMs, signal })
      : callApi<{ id: string }>('/api/admin/correos/campanas', { method: 'POST', body, timeoutMs, signal });
    void request.then(tracked.done);
    const answer = await waitAtMost(request, SAVE_DEADLINE_MS);
    // Left the page meanwhile: nothing more to do here (also no move to the saved campaign's page).
    if (!alive.current) return notSaved;
    if (isLate(answer)) {
      lockForSave(false);
      // A first save may have created the campaign: saving again without looking could make a second draft.
      show(
        campaign
          ? { tone: 'warning', title: LOCK_WORDS.laterLateTitle, text: LOCK_WORDS.laterLate }
          : { tone: 'warning', title: LOCK_WORDS.firstLateTitle, text: LOCK_WORDS.firstLate }
      );
      return notSaved;
    }
    if (answer.status === 201 && answer.body && typeof (answer.body as { id?: unknown }).id === 'string') {
      openSaved(`/admin/correos/campanas/${(answer.body as { id: string }).id}?guardada=1`);
      return notSaved;
    }
    lockForSave(false);
    if (answer.status === 200) {
      storedOn.current = sentOn;
      if (quiet) setResult(null);
      else show({ tone: 'success', title: 'Cambios guardados.' });
      onSaved?.();
      return { saved: true, abOn: sentOn };
    }
    if (answer.status === 422) {
      const sorted = sortRefusals(refusalMessages(answer.body));
      setErrors(sorted);
      show({ tone: 'error', title: 'No se guardó.', text: 'Revisa los campos marcados.' });
      return notSaved;
    }
    show({ tone: 'error', title: 'No se guardó.', text: failureText(answer) });
    if (answer.status === 409) onSaved?.();
    return notSaved;
  };

  // Release 10: «Guardar y enviar prueba» (a saved, editable campaign and a known admin only).
  const testOffered = campaign !== null && !readOnly && viewer !== null;
  const testAddress = useTestAddress(viewer);
  const [testing, setTesting] = useState(false);
  const testingNow = useRef(false);
  const [testOutcome, setTestOutcome] = useState<TestOutcome | null>(null);
  const saveAndTest = async () => {
    if (!campaign || !testOffered || testingNow.current || savingNow.current) return;
    const typed = testAddress.value;
    const refused = screenCheck(typed);
    if (refused) {
      // Nothing saved and nothing sent: the address is fixed first.
      setTestOutcome(screenRefusal(refused));
      return;
    }
    testingNow.current = true;
    setTesting(true);
    setTestOutcome(null);
    const saved = await saveNow({ quiet: true });
    if (!alive.current) return;
    if (!saved.saved) {
      // The save's own message is shown; no test.
      testingNow.current = false;
      setTesting(false);
      return;
    }
    const version: Version | null = saved.abOn ? shownVersion : null;
    const body = { ...(version ? { version } : {}), ...addressPart(typed, testAddress.own) };
    const tracked = startRequest();
    const answer = await callApi<{ status?: string; to?: string }>(
      campaignApi(campaign.id, 'prueba'),
      Object.keys(body).length > 0 ? { method: 'POST', body, signal: tracked.controller?.signal } : { method: 'POST', signal: tracked.controller?.signal }
    );
    tracked.done();
    if (!alive.current) return;
    testingNow.current = false;
    setTesting(false);
    const next = describeTestAnswer(answer, { version, saved: true, typed });
    testAddress.remember(next);
    setTestOutcome(next);
  };

  /**
   * Release 9, fix 3: after a first save, the saved campaign's page takes over. Until it has, the form stays locked,
   * and it is never unlocked again: the campaign exists, and «Guardar» on this new-email form would create a second
   * one. If the move is refused or cancelled, the admin is told the campaign is saved and that its page is opening;
   * if the editor is still here when `OPEN_DEADLINE_MS` has passed (the move never settled, or was refused), that
   * page is loaded whole. When the editor leaves the page (the move worked, or the admin went elsewhere) the timer
   * is cleared and nothing more happens.
   */
  const openSaved = (address: string) => {
    const opening = () => show({ tone: 'success', title: LOCK_WORDS.openingTitle, text: LOCK_WORDS.opening });
    after(OPEN_DEADLINE_MS, () => {
      opening();
      pageLoad.to(address);
    });
    new Promise<unknown>((resolve) => resolve(router.replace(address))).then(
      (went) => {
        if (went === false && alive.current) opening();
      },
      () => {
        if (alive.current) opening();
      }
    );
  };

  /**
   * One picture to the campaign's upload route (today's route, limits and messages): `done` gets its address,
   * `fail` the plain message. Pictures need a saved campaign: without one nothing is sent.
   *
   * Release 9, fix 3: every upload counts as pending from the moment it is sent until it ends, whether it worked,
   * failed or ran out of time (`UPLOAD_DEADLINE_MS`: the request is then cancelled and its late end changes nothing).
   *
   * Release 9, fix 4: the upload belongs to `place` and answers only while it is that place's newest upload (see
   * `uploads`); otherwise neither `done` nor `fail` is called. One that is replaced, or whose picture or block is
   * removed, is cancelled then and stops being pending at once. Nothing starts while a save is on its way: a file
   * chooser opened before «Guardar» can still deliver a file then.
   */
  const uploadTo: UploadTo = async (place, file, done, fail) => {
    if (!file || !campaign) return;
    if (savingNow.current) {
      fail(LOCK_WORDS.uploadWhileSaving);
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      fail('La imagen pesa más de 2 MB. Elige una más liviana.');
      return;
    }
    // A newer upload to the same place replaces the one under way there: that request is cancelled.
    uploads.current.get(place)?.controller?.abort();
    lastToken.current += 1;
    const token = lastToken.current;
    // Release 9, fix 4: cancelled too if the editor leaves before the request has ended.
    const tracked = startRequest();
    const { controller } = tracked;
    uploads.current.set(place, { token, controller });
    showUploads();
    const form = new FormData();
    form.append('file', file);
    const sending = (async () => {
      try {
        const response = await fetch(campaignApi(campaign.id, 'imagen'), {
          method: 'POST',
          credentials: 'same-origin',
          body: form,
          ...(controller ? { signal: controller.signal } : {}),
        });
        const parsed: unknown = await response.json().catch(() => null);
        return { status: response.status, answerBody: parsed };
      } catch {
        return { status: 0, answerBody: null as unknown };
      } finally {
        tracked.done();
      }
    })();
    const ended = await waitAtMost(sending, UPLOAD_DEADLINE_MS);
    // Left the page meanwhile: nothing more to do here.
    if (!alive.current) return;
    // Replaced by a newer upload of its place, or its picture or block removed: this answer is dropped.
    if (uploads.current.get(place)?.token !== token) return;
    // Worked, failed or ran out of time: the upload is no longer pending.
    uploads.current.delete(place);
    showUploads();
    if (isLate(ended)) {
      controller?.abort();
      fail(LOCK_WORDS.uploadLate);
      return;
    }
    const { status, answerBody } = ended;
    const url = answerBody && typeof answerBody === 'object' ? (answerBody as { url?: unknown }).url : undefined;
    if (status === 201 && typeof url === 'string') {
      done(url);
      return;
    }
    fail(failureText({ status, body: answerBody }));
  };

  /**
   * A picture block's or a header picture's file: its address on the block, a refusal beside its field. Release 9,
   * fix 4: both go to the block by its key, wherever it is in the list when the answer comes.
   */
  const upload = (version: Version, block: Extract<EditorBlock, { kind: 'picture' | 'header-picture' }>, file: File | undefined) => {
    const key = version === 'A' ? 'blocks' : 'blocksB';
    const setRows = version === 'A' ? setBlocks : setBlocksB;
    const setUrlError = (message: string | null) => {
      const index = blocksNow.current[version].findIndex((item) => item.key === block.key);
      if (index < 0) return;
      setErrors((current) => {
        const rows = current[key] ?? {};
        const row = { ...(rows[index] ?? {}) };
        if (message === null) delete row.url;
        else row.url = message;
        return { ...current, [key]: { ...rows, [index]: row } };
      });
    };
    void uploadTo(
      uploadPlace(block.key, 'picture'),
      file,
      (url) => {
        setRows((current) => current.map((item) => (item.key === block.key && (item.kind === 'picture' || item.kind === 'header-picture') ? { ...item, url } : item)));
        setUrlError(null);
      },
      (message) => setUrlError(message)
    );
  };

  // «Contenido propio» starts as a copy of A's blocks as they are now; later changes to A do not reach it.
  const chooseOwnBody = () => {
    if (ownBody) return;
    setBlocksB(toEditorBlocks(toStoredBlocks(blocks), { openText: true }));
    setOwnBody(true);
  };

  // Back to «El mismo contenido»: asked once before B's own blocks are dropped.
  const chooseSameBody = async () => {
    if (!ownBody) return;
    const yes = await confirm({
      title: '¿Usar el mismo contenido que la versión A?',
      message: 'Se descartan los bloques propios de la versión B. La versión B mantiene su asunto y su línea de vista previa.',
      confirmLabel: 'Usar el mismo contenido',
      cancelLabel: 'Mantener el contenido propio',
    });
    if (!yes) return;
    // Release 9, fix 4: B's blocks go, and with them their uploads.
    const goneKeys = blocksNow.current.B.map((block) => block.key);
    forgetUploads((place) => goneKeys.some((blockKey) => placeOfBlock(place, blockKey)));
    setOwnBody(false);
    setBlocksB([]);
    setErrors((current) => ({ ...current, blocksB: {} }));
  };

  // The live email: version A, or version B when the A/B test is on and the admin chose to see it (B's subject
  // and preview line, B's own blocks or A's with «the same content»).
  const [shownVersion, setShownVersion] = useState<Version>('A');
  const showB = abOn && shownVersion === 'B';
  const livePayload = useMemo<LivePayload>(
    () =>
      showB
        ? { subject: subjectB, previewLine: previewLineB, blocks: toStoredBlocks(ownBody ? blocksB : blocks) }
        : { subject, previewLine, blocks: toStoredBlocks(blocks) },
    [showB, subjectB, previewLineB, ownBody, blocksB, blocks, subject, previewLine]
  );
  const live = useLiveEmail(livePayload);

  // Release 9: the editable picture (computer width only, never on a read-only campaign) or the real email.
  const wide = useWideScreen();
  const look = brand?.look ?? null;
  const pictureOffered = wide && !readOnly && look !== null && brand !== null;
  const [rightSide, setRightSide] = useState<'editar' | 'real'>('editar');
  const showPicture = pictureOffered && rightSide === 'editar';
  // The picture shows the version shown: version B's own blocks, or version A's (also for B with the same content).
  const pictureVersion: Version = showB && ownBody ? 'B' : 'A';
  const [selected, setSelected] = useState<{ version: Version; key: string } | null>(null);
  const selectBlock = (key: string | null) => {
    if (key === null) {
      setSelected(null);
      return;
    }
    if (selected?.key === key && selected.version === pictureVersion) return;
    setSelected({ version: pictureVersion, key });
    // The block's card (its settings) comes into view in the form; the focus stays where it is.
    const card = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>(`[data-block-key="${key}"]`);
    if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const selectedOf = (version: Version) => (showPicture && selected?.version === version ? selected.key : null);

  return (
    <EditingLock.Provider value={saving}>
    <form
      onSubmit={save}
      noValidate
      className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(24rem,1fr)_minmax(0,600px)]"
      data-testid="correos-editor"
      aria-label="Contenido de la campaña"
      aria-busy={saving || undefined}
    >
      {/* Release 9, fix 2: every field, button and handle of the form is off while a save is on its way. */}
      <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0" data-testid="correos-editor-campos">
        {readOnly && campaign ? (
          <Notice tone="neutral" title="Solo lectura." data-testid="correos-editor-solo-lectura">
            Esta campaña está «{stateWord(campaign.state, campaign.cancel_reason).toLowerCase()}» y su contenido ya no se puede cambiar.
            {STARTED.includes(campaign.state) ? (
              <span data-testid="correos-editor-ya-sale"> Ya empezó a enviarse, así que desde aquí no se envía ninguna prueba.</span>
            ) : null}
          </Notice>
        ) : null}

        {result ? (
          <ResultNotice key={result.n} tone={result.tone} title={result.title} testId="correos-editor-resultado">
            {result.text}
            {errors.general.length > 0 ? (
              <ul className="mt-2 list-disc pl-5">
                {errors.general.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : null}
          </ResultNotice>
        ) : null}

        <Card>
          <CardBody className="flex flex-col gap-4">
            <Field label="Asunto" required error={errors.subject} help="Lo que la persona ve primero en su bandeja de entrada.">
              <Input
                ref={subjectField}
                value={subject}
                maxLength={300}
                readOnly={readOnly}
                onChange={(event) => setSubject(event.currentTarget.value)}
                data-testid="correos-editor-asunto"
              />
            </Field>
            <Field
              label="Línea de vista previa"
              error={errors.previewLine}
              help="Opcional. El texto corto que algunas bandejas muestran después del asunto."
            >
              <Input
                value={previewLine}
                maxLength={300}
                readOnly={readOnly}
                onChange={(event) => setPreviewLine(event.currentTarget.value)}
                data-testid="correos-editor-vista-previa"
              />
            </Field>
          </CardBody>
        </Card>

        <BlocksEditor
          version="A"
          blocks={blocks}
          setBlocks={setBlocks}
          errors={errors.blocks}
          clearErrors={() => setErrors(NO_ERRORS)}
          readOnly={readOnly}
          canUpload={campaign !== null}
          uploading={uploading}
          onFile={(block, file) => upload('A', block, file)}
          uploadTo={uploadTo}
          forgetUploads={forgetUploads}
          brand={brand}
          selectedKey={selectedOf('A')}
        />

        {readOnly ? (
          campaign?.abtestOn ? (
            <AbtestReadOnly campaign={campaign} blocksB={blocksB} brand={brand} />
          ) : null
        ) : (
          <Card data-testid="correos-editor-ab">
            <CardBody className="flex min-w-0 flex-col gap-4">
              <Switch
                label="Prueba A/B"
                help="Envía dos versiones a una parte de las personas y, después de la espera, la que tenga más clics al resto."
                checked={abOn}
                disabled={abAddLocked && !abOn}
                aria-describedby={abAddLocked ? 'correos-editor-ab-programada' : undefined}
                onChange={(event) => setAbOn(event.currentTarget.checked)}
                data-testid="correos-editor-ab-activar"
              />
              {storedOn.current && !abOn ? (
                <Notice tone="warning" data-testid="correos-editor-ab-aviso-eliminar">
                  {AB_MESSAGES.removeB}
                </Notice>
              ) : null}
              {abAddLocked ? (
                <p id="correos-editor-ab-programada" className="text-sm text-gray-600" data-testid="correos-editor-ab-programada">
                  {AB_MESSAGES.scheduledNoAdd}
                </p>
              ) : null}
              {abOn ? (
                <div className="flex min-w-0 flex-col gap-4" data-testid="correos-editor-ab-campos">
                  <Field label="Asunto de la versión B" required error={errors.subjectB} help="Obligatorio con la prueba A/B. Lo que ven primero quienes reciben la versión B.">
                    <Input value={subjectB} maxLength={300} onChange={(event) => setSubjectB(event.currentTarget.value)} data-testid="correos-editor-asunto-b" />
                  </Field>
                  <Field label="Línea de vista previa de la versión B" error={errors.previewLineB} help="Opcional.">
                    <Input value={previewLineB} maxLength={300} onChange={(event) => setPreviewLineB(event.currentTarget.value)} data-testid="correos-editor-vista-previa-b" />
                  </Field>
                  <Field label="Contenido de la versión B" group>
                    <Radio
                      name="correos-editor-ab-contenido"
                      label="El mismo contenido que la versión A"
                      checked={!ownBody}
                      onChange={chooseSameBody}
                      data-testid="correos-editor-ab-mismo"
                    />
                    <Radio
                      name="correos-editor-ab-contenido"
                      label="Contenido propio para la versión B"
                      help="Empieza como una copia de los bloques de la versión A. Los cambios posteriores a la versión A no la cambian."
                      checked={ownBody}
                      onChange={chooseOwnBody}
                      data-testid="correos-editor-ab-propio"
                    />
                  </Field>
                  <div className="flex flex-wrap gap-4">
                    <Field label="Porcentaje de personas por versión" required error={errors.share} help={`Número entero entre ${AB_SHARE.min} y ${AB_SHARE.max}.`}>
                      <Input
                        inputMode="numeric"
                        value={shareText}
                        onChange={(event) => setShareText(event.currentTarget.value)}
                        className="w-28"
                        data-testid="correos-editor-ab-porcentaje"
                      />
                    </Field>
                    <Field label="Horas de espera antes de decidir" required error={errors.wait} help={`Número entero entre ${AB_WAIT_HOURS.min} y ${AB_WAIT_HOURS.max}.`}>
                      <Input
                        inputMode="numeric"
                        value={waitText}
                        onChange={(event) => setWaitText(event.currentTarget.value)}
                        className="w-28"
                        data-testid="correos-editor-ab-espera"
                      />
                    </Field>
                  </div>
                  <p className="text-sm text-gray-700" data-testid="correos-editor-ab-plan" aria-live="polite">
                    {share !== null && wait !== null ? abtestPlanSentence(share, wait) : 'Escribe el porcentaje y las horas para ver qué pasará.'}
                  </p>
                </div>
              ) : null}
            </CardBody>
          </Card>
        )}

        {!readOnly && abOn && ownBody ? (
          <BlocksEditor
            version="B"
            blocks={blocksB}
            setBlocks={setBlocksB}
            errors={errors.blocksB ?? {}}
            clearErrors={() => setErrors(NO_ERRORS)}
            readOnly={false}
            canUpload={campaign !== null}
            uploading={uploading}
            onFile={(block, file) => upload('B', block, file)}
            uploadTo={uploadTo}
            forgetUploads={forgetUploads}
            brand={brand}
            selectedKey={selectedOf('B')}
          />
        ) : null}

        {readOnly ? null : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              disabled={uploadsPending > 0}
              aria-describedby={uploadsPending > 0 ? 'correos-editor-guardar-por-que' : undefined}
              data-testid="correos-editor-guardar"
            >
              {campaign ? 'Guardar cambios' : 'Guardar campaña'}
            </Button>
            <span className="text-sm text-gray-600">Guardar no envía nada.</span>
            {uploadsPending > 0 ? (
              <span id="correos-editor-guardar-por-que" className="text-sm text-gray-600" data-testid="correos-editor-guardar-por-que">
                {LOCK_WORDS.uploadPending}
              </span>
            ) : null}
            {/* Release 10 fix 2 (G2): while the email has never been saved there is no test button, so this says why.
                The new-email page gives no viewer; the saved email's page does, and offers the test there. */}
            {campaign === null ? (
              <span className="text-sm text-gray-600" data-testid="correos-editor-prueba-despues">
                La prueba se puede enviar cuando la campaña esté guardada.
              </span>
            ) : null}
          </div>
        )}

        {testOffered ? (
          <div className="flex min-w-0 flex-col gap-3" data-testid="correos-editor-prueba">
            <TestAddressField
              id="correos-editor-prueba-destino"
              value={testAddress.value}
              onChange={testAddress.setValue}
              testId="correos-editor-prueba-destino"
              wrap
            >
              <Button
                type="button"
                variant="default"
                loading={testing}
                disabled={uploadsPending > 0}
                aria-describedby={uploadsPending > 0 ? 'correos-editor-guardar-por-que' : undefined}
                onClick={() => void saveAndTest()}
                className="w-full sm:w-auto"
                data-testid="correos-editor-guardar-prueba"
              >
                Guardar y enviar prueba
              </Button>
            </TestAddressField>
            {campaign?.state === 'scheduled' && campaign.scheduled_at ? (
              <p className="text-sm text-gray-700" data-testid="correos-editor-prueba-programada">
                Esta campaña está programada para el {formatChileDateTime(campaign.scheduled_at)} (hora de Chile). Guardar cambia lo que saldrá a esa
                hora; la programación se mantiene.
              </p>
            ) : null}
            {testOutcome ? <TestResult key={testOutcome.n} outcome={testOutcome} testId="correos-editor-prueba-resultado" /> : null}
          </div>
        ) : null}
      </fieldset>
      <aside className="min-w-0 xl:sticky xl:top-24 xl:self-start" aria-label="El correo como lo verán las personas">
        {pictureOffered ? (
          <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label={PICTURE_WORDS.modes} data-testid="correos-editor-modo">
            {(['editar', 'real'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={rightSide === mode}
                onClick={() => {
                  setRightSide(mode);
                  setSelected(null);
                }}
                className="rounded border border-gray-300 px-3 py-1 text-sm aria-pressed:border-brand_primary aria-pressed:bg-brand_primary aria-pressed:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                data-testid={`correos-editor-modo-${mode}`}
              >
                {mode === 'editar' ? PICTURE_WORDS.edit : PICTURE_WORDS.real}
              </button>
            ))}
          </div>
        ) : null}
        {showPicture && look && brand ? (
          <section aria-labelledby="correos-editor-en-correo-titulo" className="flex min-w-0 flex-col gap-3" data-testid="correos-editor-en-correo-panel">
            <h2 id="correos-editor-en-correo-titulo" className="text-lg font-semibold text-brand_primary">
              {LIVE_WORDS.title}
            </h2>
            {abOn ? <VersionChooser version={{ shown: shownVersion, choose: setShownVersion }} /> : null}
            {/* The live request keeps running: what is missing and the 90 KB warning show here too (I5). */}
            <LiveNotices state={live} subject={showB ? subjectB : subject} />
            <EmailPicture
              key={pictureVersion}
              look={look}
              brand={brand}
              blocks={pictureVersion === 'B' ? blocksB : blocks}
              setBlocks={pictureVersion === 'B' ? setBlocksB : setBlocks}
              onMoved={() => setErrors(NO_ERRORS)}
              selectedKey={selected?.version === pictureVersion ? selected.key : null}
              onSelect={selectBlock}
              version={pictureVersion}
            />
          </section>
        ) : (
          <LiveEmailPanel
            state={live}
            subject={showB ? subjectB : subject}
            version={abOn ? { shown: shownVersion, choose: setShownVersion } : null}
          />
        )}
      </aside>
      {confirmDialog}
    </form>
    </EditingLock.Provider>
  );
}

/** The A/B settings of a campaign that can no longer change: words only, no control. */
function AbtestReadOnly({ campaign, blocksB, brand }: { campaign: CampaignDetail; blocksB: EditorBlock[]; brand: EditorBrand | null }) {
  const share = campaign.abtestShare ?? AB_SHARE.default;
  const wait = campaign.abtestWaitHours ?? AB_WAIT_HOURS.default;
  return (
    <>
      <Card data-testid="correos-editor-ab-solo-lectura">
        <CardHeader>
          <CardTitle as="h2">Prueba A/B</CardTitle>
        </CardHeader>
        <CardBody className="flex min-w-0 flex-col gap-3">
          <dl className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="font-semibold text-gray-700">Asunto de la versión B</dt>
            <dd className="min-w-0 break-words" data-testid="correos-editor-ab-asunto-b">{campaign.subjectB || '—'}</dd>
            <dt className="font-semibold text-gray-700">Línea de vista previa de la versión B</dt>
            <dd className="min-w-0 break-words">{campaign.previewLineB || '—'}</dd>
            <dt className="font-semibold text-gray-700">Contenido de la versión B</dt>
            <dd>{campaign.blocksB ? 'Contenido propio para la versión B' : 'El mismo contenido que la versión A'}</dd>
            <dt className="font-semibold text-gray-700">Porcentaje de personas por versión</dt>
            <dd>{share} %</dd>
            <dt className="font-semibold text-gray-700">Horas de espera antes de decidir</dt>
            <dd>{wait}</dd>
          </dl>
          <p className="text-sm text-gray-700">{abtestPlanSentence(share, wait)}</p>
        </CardBody>
      </Card>
      {campaign.blocksB ? (
        <BlocksEditor
          version="B"
          blocks={blocksB}
          setBlocks={() => undefined}
          errors={{}}
          clearErrors={() => undefined}
          readOnly
          canUpload={false}
          uploading={NOTHING_UPLOADING}
          onFile={() => undefined}
          uploadTo={() => undefined}
          forgetUploads={() => undefined}
          brand={brand}
        />
      ) : null}
    </>
  );
}

/**
 * The blocks of one version: the same editor for version A and for version B's own content. Version B's fields
 * carry their own test ids and names («… de la versión B»), so both can be on the page at once.
 */
function BlocksEditor({
  version,
  blocks,
  setBlocks,
  errors,
  clearErrors,
  readOnly,
  canUpload,
  uploading,
  onFile,
  uploadTo,
  forgetUploads,
  brand,
  selectedKey = null,
}: {
  version: Version;
  blocks: EditorBlock[];
  setBlocks: React.Dispatch<React.SetStateAction<EditorBlock[]>>;
  errors: BlockErrors;
  clearErrors: () => void;
  readOnly: boolean;
  canUpload: boolean;
  /** The places whose upload is under way (release 9, fix 4: `uploadPlace`). */
  uploading: ReadonlySet<string>;
  onFile: (block: Extract<EditorBlock, { kind: 'picture' | 'header-picture' }>, file: File | undefined) => void;
  uploadTo: UploadTo;
  /** Release 9, fix 4: forgets the uploads under way at the places `gone` names (a picture or block removed). */
  forgetUploads: (gone: (place: string) => boolean) => void;
  brand: EditorBrand | null;
  /** Release 9: the block selected in the editable picture (its card is marked). */
  selectedKey?: string | null;
}) {
  const isB = version === 'B';
  // Test ids: version A keeps release 3's; version B's start with «correos-b-».
  const t = (name: string) => (isB ? `correos-b-${name.replace(/^correos-/, '')}` : name);
  const of = isB ? ' de la versión B' : '';
  const headingId = isB ? 'correos-editor-bloques-b' : 'correos-editor-bloques';
  const update = (index: number, block: EditorBlock) => setBlocks((current) => replaceBlock(current, index, block));
  /** A change to the block with this key as it is at that moment (it may have moved). */
  const updateByKey = (key: string, change: (block: EditorBlock) => EditorBlock) => setBlocks((current) => changeByKey(current, key, change));
  const add = (kind: EditorBlock['kind']) => setBlocks((current) => [...current, newBlock(kind)]);
  const whyId = isB ? 'correos-b-agregar-imagen-por-que' : 'correos-agregar-imagen-por-que';
  // Per block (by its key): the quiet line after a background change removed a colour; a column picture's upload refusal.
  const [colorNotices, setColorNotices] = useState<Record<string, string>>({});
  const [partErrors, setPartErrors] = useState<Record<string, string>>({});
  const setPartError = (key: string, message: string | null) =>
    setPartErrors((current) => {
      const next = { ...current };
      if (message === null) delete next[key];
      else next[key] = message;
      return next;
    });

  const chooseBackground = (block: EditorBlock, key: string | null) => {
    const { block: next, removed } = withBackground(block, key, brand);
    updateByKey(block.key, () => next);
    setColorNotices((current) => {
      const copy = { ...current };
      if (removed > 0) copy[block.key] = SETTINGS_WORDS.colorRemoved;
      else delete copy[block.key];
      return copy;
    });
  };

  const cards = blocks.map((block, index) => {
    const place = index + 1;
    const kindWord = BLOCK_KIND_WORDS[block.kind] ?? block.kind;
    const err = errors[index] ?? {};
    const suffix = ` del bloque ${place}${of}`;
    const background = takesBackground(block.kind) ? ((block as { background?: string | null }).background ?? null) : null;
    // Messages the block's own fields do not show (everything for a kind without fields of its own).
    const shownBeside: FieldName[] =
      block.kind === 'text'
        ? ['title', 'body']
        : block.kind === 'picture'
          ? ['url', 'description', 'link']
          : block.kind === 'header-picture'
            ? ['url', 'description']
            : block.kind === 'button'
              ? ['label', 'link']
              : block.kind === 'highlight'
                ? ['body']
                : [];
    const otherMessages = (Object.entries(err) as [FieldName, string | undefined][]).filter(([field, message]) => message && !shownBeside.includes(field));
    const isSelected = selectedKey === block.key;
    const card = (drag: BlockDragParts | null) => (
      <Card
        data-testid={t('correos-bloque')}
        data-kind={block.kind}
        data-block-key={block.key}
        data-selected={isSelected ? 'true' : undefined}
        className={isSelected ? 'relative scroll-mt-28 ring-2 ring-blue-600 ring-offset-2' : 'relative scroll-mt-28'}
      >
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            {drag ? (
              <DragHandle
                drag={drag}
                blockKey={block.key}
                label={DRAG_WORDS.handle(place, blocks.length, kindWord, of)}
                testId={t('correos-bloque-arrastrar')}
                className="-ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
              />
            ) : null}
            <CardTitle as="h3">
              Bloque {place}: {kindWord.toLowerCase()}
              {/* The mark sits on the card's top edge, out of the flow: selecting or clearing a block never changes the
                  height of the card or the place of anything below it (a press outside clears the selection on
                  mouse-down, and a control that moved before mouse-up would lose its click). */}
              {isSelected ? (
                <span
                  className="absolute -top-2.5 left-4 whitespace-nowrap rounded bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white"
                  data-testid={t('correos-bloque-seleccionado')}
                >
                  {PICTURE_WORDS.selectedCard}
                </span>
              ) : null}
            </CardTitle>
          </span>
          {readOnly ? null : (
            <span className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === 0}
                aria-label={`Subir el bloque ${place}${of}`}
                onClick={() => {
                  clearErrors();
                  setBlocks((current) => moveBlock(current, index, -1));
                }}
                data-testid={t('correos-bloque-subir')}
              >
                Subir
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={index === blocks.length - 1}
                aria-label={`Bajar el bloque ${place}${of}`}
                onClick={() => {
                  clearErrors();
                  setBlocks((current) => moveBlock(current, index, 1));
                }}
                data-testid={t('correos-bloque-bajar')}
              >
                Bajar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="quiet"
                aria-label={`Quitar el bloque ${place}${of}`}
                onClick={() => {
                  clearErrors();
                  // Release 9, fix 4: a removed block's uploads end with it (their late answers write nothing).
                  forgetUploads((place) => placeOfBlock(place, block.key));
                  setBlocks((current) => removeBlock(current, index));
                }}
                data-testid={t('correos-bloque-quitar')}
              >
                Quitar
              </Button>
            </span>
          )}
        </CardHeader>
        <CardBody className="flex min-w-0 flex-col gap-4">
          {otherMessages.length > 0 ? (
            <Notice tone="error" data-testid={t('correos-bloque-errores')}>
              {otherMessages.length === 1 ? (
                otherMessages[0][1]
              ) : (
                <ul className="list-disc pl-5">
                  {otherMessages.map(([field, message]) => (
                    <li key={field}>{message}</li>
                  ))}
                </ul>
              )}
            </Notice>
          ) : null}
          {block.kind === 'text' ? (
            <>
              <Field label="Título" help="Opcional." error={err.title}>
                <Input
                  value={block.title ?? ''}
                  readOnly={readOnly}
                  onChange={(event) => update(index, { ...block, title: event.currentTarget.value })}
                  data-testid={t('correos-bloque-titulo')}
                />
              </Field>
              <RichTextEditor
                value={block.body}
                onChange={(body) => updateByKey(block.key, (current) => (current.kind === 'text' ? { ...current, body } : current))}
                brand={brand}
                background={background}
                label="Texto"
                required
                error={err.body}
                help="Usa los botones para dar formato: negrita, títulos, tamaño, viñetas, enlaces y colores de la marca."
                readOnly={readOnly}
                testId={t('correos-bloque-texto')}
                t={t}
                nameSuffix={suffix}
              />
            </>
          ) : null}
          {block.kind === 'highlight' ? (
            <RichTextEditor
              value={block.body}
              onChange={(body) => updateByKey(block.key, (current) => (current.kind === 'highlight' ? { ...current, body } : current))}
              brand={brand}
              background={background}
              label="Texto del recuadro"
              required
              error={err.body}
              help="El recuadro destaca este texto del resto del correo."
              readOnly={readOnly}
              testId={t('correos-bloque-recuadro-texto')}
              t={t}
              nameSuffix={suffix}
            />
          ) : null}
          {block.kind === 'picture' ? (
            <PictureFields
              value={block}
              withLink
              inputId={`${isB ? 'correos-b-bloque' : 'correos-bloque'}-${index}-archivo`}
              ids={{
                file: t('correos-bloque-imagen-archivo'),
                description: t('correos-bloque-imagen-descripcion'),
                link: t('correos-bloque-imagen-enlace'),
                error: t('correos-bloque-imagen-error'),
              }}
              readOnly={readOnly}
              canUpload={canUpload}
              uploading={uploading.has(uploadPlace(block.key, 'picture'))}
              errors={err}
              onChange={(next) => update(index, { ...block, url: next.url, description: next.description, link: next.link ?? '' })}
              onFile={(file) => onFile(block, file)}
            />
          ) : null}
          {block.kind === 'header-picture' ? (
            <>
              <p className="text-sm text-gray-600">La imagen ocupa todo el ancho del correo, de borde a borde.</p>
              <PictureFields
                value={block}
                withLink={false}
                inputId={`${isB ? 'correos-b-cabecera' : 'correos-cabecera'}-${index}-archivo`}
                ids={{
                  file: t('correos-bloque-cabecera-archivo'),
                  description: t('correos-bloque-cabecera-descripcion'),
                  link: t('correos-bloque-cabecera-enlace'),
                  error: t('correos-bloque-cabecera-error'),
                }}
                readOnly={readOnly}
                canUpload={canUpload}
                uploading={uploading.has(uploadPlace(block.key, 'picture'))}
                errors={err}
                nameSuffix={suffix}
                onChange={(next) => update(index, { ...block, url: next.url, description: next.description })}
                onFile={(file) => onFile(block, file)}
              />
            </>
          ) : null}
          {block.kind === 'button' ? (
            <>
              <Field label="Texto del botón" required error={err.label}>
                <Input
                  value={block.label}
                  readOnly={readOnly}
                  onChange={(event) => update(index, { ...block, label: event.currentTarget.value })}
                  data-testid={t('correos-bloque-boton-texto')}
                />
              </Field>
              <Field label="Enlace del botón" required error={err.link} help="Empieza con https://, http:// o mailto:.">
                <Input
                  type="url"
                  value={block.link}
                  readOnly={readOnly}
                  onChange={(event) => update(index, { ...block, link: event.currentTarget.value })}
                  data-testid={t('correos-bloque-boton-enlace')}
                />
              </Field>
            </>
          ) : null}
          {block.kind === 'columns' ? (
            <ColumnsFields
              block={block}
              brand={brand}
              readOnly={readOnly}
              canUpload={canUpload}
              uploading={uploading}
              uploadTo={uploadTo}
              forgetUpload={(place) => forgetUploads((other) => other === place)}
              partErrors={partErrors}
              setPartError={setPartError}
              onChange={(change) => updateByKey(block.key, (current) => (current.kind === 'columns' ? change(current) : current))}
              t={t}
              nameSuffix={suffix}
            />
          ) : null}
          {block.kind === 'divider' ? <p className="text-sm text-gray-600">{SETTINGS_WORDS.divider}</p> : null}
          {block.kind === 'spacer' ? (
            <SpacerField
              value={block.height}
              name={`${t('correos-bloque-espacio')}-${block.key}`}
              readOnly={readOnly}
              onChoose={(height) => update(index, { ...block, height })}
              t={t}
            />
          ) : null}
          {takesBackground(block.kind) ? (
            <BackgroundField
              value={background}
              brand={brand}
              readOnly={readOnly}
              onChoose={(key) => chooseBackground(block, key)}
              t={t}
              nameSuffix={suffix}
              notice={colorNotices[block.key] ?? null}
            />
          ) : null}
        </CardBody>
      </Card>
    );
    return readOnly ? (
      <React.Fragment key={block.key}>{card(null)}</React.Fragment>
    ) : (
      <SortableBlock key={block.key} id={block.key}>
        {card}
      </SortableBlock>
    );
  });

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4" data-testid={isB ? 'correos-editor-bloques-b' : undefined}>
      <h2 id={headingId} className="text-lg font-semibold text-brand_primary">
        {isB ? 'Bloques de la versión B' : 'Bloques del correo'}
      </h2>
      {blocks.length === 0 ? (
        <Notice tone="warning" title={isB ? 'La versión B no tiene bloques.' : 'El correo no tiene bloques.'}>
          Agrega al menos un bloque de texto, imagen o botón.
        </Notice>
      ) : null}
      {readOnly ? cards : (
        <BlockSortList
          blocks={blocks}
          setBlocks={setBlocks}
          place="list"
          onEnd={(_key, moved) => {
            // The server's refusals are kept by place: after a move they would stand beside another block.
            if (moved) clearErrors();
          }}
        >
          {cards}
        </BlockSortList>
      )}



      {readOnly ? null : (
        <div className="flex min-w-0 flex-col gap-2" role="group" aria-labelledby={`${headingId}-agregar`}>
          <span id={`${headingId}-agregar`} className="text-sm font-semibold text-brand_primary">
            Agregar bloque{of}
          </span>
          <div className="flex min-w-0 flex-wrap gap-2">
            {BLOCK_KINDS.map((kind) => {
              const needsSave = PICTURE_KINDS.includes(kind) && !canUpload;
              const name = BLOCK_KIND_NAMES[kind];
              return (
                <Button
                  key={kind}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={needsSave}
                  aria-label={`Agregar ${name}${of}`}
                  aria-describedby={needsSave ? whyId : undefined}
                  onClick={() => {
                    if (!needsSave) add(kind);
                  }}
                  data-testid={t(ADD_IDS[kind])}
                >
                  {capital(name)}
                </Button>
              );
            })}
          </div>
          {!canUpload ? (
            <span id={whyId} className="text-sm text-gray-600" data-testid={t('correos-agregar-imagen-por-que')}>
              Guarda la campaña una vez para agregar imágenes.
            </span>
          ) : null}
        </div>
      )}
    </section>
  );
}
