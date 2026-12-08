import React, { useEffect, useRef, useState } from 'react';
import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Button, Card, CardBody, Field, Input, Notice, Radio, useConfirm } from '../../../../../components/ui/kit';
import { callApi, failureText } from '../../../../../components/correos/api';
import { ListPicker } from '../../../../../components/correos/ListPicker';
import { CampaignFrame, campaignApi, ResultNotice, useCampaign, type CampaignDetail } from '../../../../../components/correos/CampaignFrame';
import {
  AB_MESSAGES,
  abtestGroups,
  abtestGroupsSentence,
  abtestSizeHint,
  abtestTooSmall,
  chileTimeToInstant,
  chileToday,
  countPeople,
  formatChileDateTime,
  peopleSentence,
  sendBlockedReason,
  TIME_MESSAGES,
  toEditorBlocks,
  toStoredBlocks,
  UNSCHEDULED_NOTICE,
} from '../../../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../../../lib/correos-host/page-guard';
import { GMAIL_CLIP_MESSAGES } from '../../../../../lib/correos/limits';

/**
 * Lists and sending (W4): choose one or more lists; then a confirmation step that asks the route, every time it
 * opens, how many people would get the campaign now («Se enviará a N personas»), and offers «Enviar ahora» or
 * «Programar» at a date and time typed in Chile time (the route gets the exact instant). With no list, or nobody,
 * the buttons are off and the screen says why. Sending asks once, with the number in the question. Admins only.
 *
 * The number confirmed is always that of the selection the server STORED: the picker is locked while «Continuar»
 * saves, the confirmation step counts the lists the campaign holds after the save (read back from the route), and
 * going back to the lists closes the confirmation, so any new choice needs «Continuar» again. «Enviar ahora» and
 * «Programar» carry that stored selection; the route starts or schedules only if the campaign still holds exactly
 * those lists. If they changed meanwhile (another tab, another admin), nothing is sent: the screen reads the
 * campaign again, shows the lists it holds now and goes back to the lists step.
 *
 * Release 4 (A4, A5): for an A/B campaign the confirmation also says how many people get version A, how many
 * version B and how many wait for the winner (the database's rule: each test group greatest(1, floor(N × share /
 * 100))), and warns below 1,000 people per version (a hint, it blocks nothing). An audience too small for an A/B
 * test (one person) is never sent or scheduled from here: the screen says so and offers «Enviar sin prueba A/B»,
 * which asks once, saves the campaign without A/B and comes back to the usual step. If the server still answers
 * `ab_too_small` to «Enviar ahora» (the audience changed), the same message and the same offer appear. After that
 * answer, after any other refusal of «Enviar ahora» or «Programar» (except a time to fix), and after «Enviar sin
 * prueba A/B», the old number is thrown away and the people are counted again before anything can be confirmed.
 * The screen stays locked until that campaign read has ended and the step has been set. A confirmation answered
 * after the lists or the number changed (since it was shown) sends nothing and asks to confirm again.
 *
 * Release 8 (E7): each time the confirmation opens, the screen asks the campaign's preview route for the size of
 * version A (and of version B while the A/B test is on) and, when Gmail will clip it (`tooLarge`), shows a quiet
 * warning. It refuses nothing; an answer that is not a 200 shows no warning.
 */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

type Mode = 'now' | 'later';
type Outcome = { tone: 'error' | 'warning'; title: string; text: string; n: number };

/** Said when a confirmation was answered after the number on screen changed: nothing is sent or scheduled. */
const AUDIENCE_CHANGED = 'La cantidad de personas cambió. Revisa el número y confirma de nuevo.';

function SendStep({ campaign, reload }: { campaign: CampaignDetail; reload: () => Promise<CampaignDetail | null> }) {
  const router = useRouter();
  const [listIds, setListIds] = useState<string[]>(campaign.target_list_ids);
  const [step, setStep] = useState<'lists' | 'confirm'>('lists');
  // The lists the campaign holds on the server after the last save; only these are counted and confirmed.
  const [stored, setStoredState] = useState<string[] | null>(null);
  const [people, setPeopleState] = useState<number | null>(null);
  // The same two values, current at once (a handler's closure holds those of the render it came from): a
  // confirmation that was open while they changed is compared with them before anything goes out.
  const storedNow = useRef<string[] | null>(null);
  const peopleNow = useRef<number | null>(null);
  const [mode, setMode] = useState<Mode>('now');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set the moment a send or a schedule request goes out; cleared only when it failed. After a success the screen
  // stays locked until it is left, so a slow navigation cannot let a second request out.
  const sending = useRef(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // The server answered `ab_too_small` to «Enviar ahora»: the A/B campaign is treated as too small from then on.
  const [serverTooSmall, setServerTooSmall] = useState(false);
  const counter = useRef(0);
  const { confirm, confirmDialog } = useConfirm('correos-envio-confirmar');
  // E7: whether Gmail will clip version A, or version B, as the preview route measures it.
  const [clipped, setClipped] = useState<{ A: boolean; B: boolean }>({ A: false, B: false });

  const setStored = (value: string[] | null) => {
    storedNow.current = value;
    setStoredState(value);
  };
  const setPeople = (value: number | null) => {
    peopleNow.current = value;
    setPeopleState(value);
  };

  const fail = (title: string, text: string, tone: Outcome['tone'] = 'error') => {
    counter.current += 1;
    setOutcome({ tone, title, text, n: counter.current });
  };

  // The number is asked again each time the confirmation step opens; never kept from an earlier visit.
  useEffect(() => {
    if (step !== 'confirm' || stored === null) return;
    let alive = true;
    peopleNow.current = null;
    setPeopleState(null);
    callApi<{ people: number }>('/api/admin/correos/campanas/destinatarios', { method: 'POST', body: { listIds: stored } }).then((answer) => {
      if (!alive) return;
      if (answer.status === 200 && typeof answer.body?.people === 'number') {
        peopleNow.current = answer.body.people;
        setPeopleState(answer.body.people);
      } else {
        setStep('lists');
        fail('No se pudo contar a las personas.', failureText(answer));
      }
    });
    return () => {
      alive = false;
    };
  }, [step, stored]);

  const abtestOn = campaign.abtestOn === true;
  useEffect(() => {
    if (step !== 'confirm') return;
    let alive = true;
    const preview = campaignApi(campaign.id, 'vista-previa');
    const ask = (url: string) => callApi<{ tooLarge?: unknown }>(url).then((answer) => answer.status === 200 && answer.body?.tooLarge === true);
    Promise.all([ask(preview), abtestOn ? ask(`${preview}?version=B`) : Promise.resolve(false)]).then(([a, b]) => {
      if (alive) setClipped({ A: a, B: b });
    });
    return () => {
      alive = false;
    };
  }, [step, campaign.id, abtestOn]);

  if (campaign.state !== 'draft') {
    return (
      <Notice tone="neutral" title="Esta campaña ya no es un borrador." data-testid="correos-envio-no-borrador">
        Solo un borrador se envía o se programa. <Link href={`/admin/correos/campanas/${campaign.id}/progreso`}>Ver su progreso</Link>.
      </Notice>
    );
  }

  const noListReason = listIds.length === 0 ? sendBlockedReason(listIds, 0) : null;
  const blocked = sendBlockedReason(stored ?? [], people);
  const abOn = campaign.abtestOn === true;
  const share = campaign.abtestShare ?? 10;
  const tooSmall = abOn && (serverTooSmall || abtestTooSmall(people));
  const groups = abOn && people !== null ? abtestGroups(people, share) : null;
  const clippedA = clipped.A;
  const clippedB = abOn && clipped.B;
  const clippedWhich = !abOn ? '' : clippedA && clippedB ? 'Pasa con las versiones A y B. ' : clippedA ? 'Pasa con la versión A. ' : 'Pasa con la versión B. ';

  // Any change of the choice leaves the confirmation; it opens again only through «Continuar».
  const choose = (ids: string[]) => {
    if (busy) return;
    setListIds(ids);
    setStored(null);
    setPeople(null);
    setServerTooSmall(false);
    setStep('lists');
  };

  const backToLists = () => {
    if (busy) return;
    setStored(null);
    setPeople(null);
    setServerTooSmall(false);
    setStep('lists');
  };

  const toConfirm = async () => {
    if (listIds.length === 0 || busy) return;
    const chosen = listIds;
    setBusy(true);
    setOutcome(null);
    setStored(null);
    // The state the server holds just before the save (the campaign may have been scheduled meanwhile, in another
    // tab or by another admin). A save that gives a scheduled campaign other lists takes it off the schedule
    // (database rule); comparing this state with the one read back after the save tells the screen it happened.
    const before = await callApi<{ campaign?: { state?: string } }>(campaignApi(campaign.id));
    const wasScheduled = before.status === 200 && before.body?.campaign?.state === 'scheduled';
    // The chosen lists are saved on the draft (the whole draft, as the route wants it).
    const body = {
      subject: campaign.subject,
      previewLine: campaign.previewLine,
      blocks: toStoredBlocks(toEditorBlocks(campaign.blocks)),
      listIds: chosen,
    };
    const answer = await callApi(campaignApi(campaign.id), { method: 'PATCH', body });
    if (answer.status !== 200) {
      setBusy(false);
      fail('No se guardaron las listas.', failureText(answer));
      return;
    }
    // What is confirmed is what the server holds now, read back after the save.
    const fresh = await reload();
    setBusy(false);
    if (!fresh) {
      fail('No se pudo leer la campaña guardada.', 'Vuelve a intentarlo con «Continuar».');
      return;
    }
    if (wasScheduled && fresh.state === 'draft') fail(UNSCHEDULED_NOTICE.title, UNSCHEDULED_NOTICE.text, 'warning');
    setListIds(fresh.target_list_ids);
    setStored(fresh.target_list_ids);
    setStep('confirm');
  };

  // The stored lists are no longer the confirmed ones: read the campaign again, show the lists it holds now and
  // go back to the lists step, so only «Continuar» opens the confirmation again. The picker stays locked until
  // the campaign has been read.
  const listsChanged = async (title: string, text: string) => {
    const fresh = await reload();
    if (fresh) setListIds(fresh.target_list_ids);
    setStored(null);
    setPeople(null);
    setStep('lists');
    sending.current = false;
    setBusy(false);
    fail(title, text, 'warning');
  };

  // After a refusal that may mean the audience changed (or after the A/B test was removed), the number on screen is
  // thrown away at once and the people are counted again exactly as when the step opens, so nothing can be sent or
  // scheduled until the current number is shown and confirmed. If the campaign now holds other lists than the
  // confirmed ones, the screen goes back to the lists step instead (only «Continuar» opens the confirmation).
  // The caller leaves the screen locked (busy, sending); it is unlocked here only once the campaign has been read
  // and the step set, so no other step can be opened while the read is pending.
  const countAgain = async (confirmed: string[]) => {
    setPeople(null);
    try {
      const fresh = await reload();
      const now = fresh ? fresh.target_list_ids : confirmed;
      const same = now.length === confirmed.length && now.every((listId) => confirmed.includes(listId));
      if (!same) {
        setListIds(now);
        setStored(null);
        setPeople(null);
        setServerTooSmall(false);
        setStep('lists');
        return;
      }
      // A new array, so the count of the step runs again even for the same lists.
      setPeople(null);
      setStored([...now]);
      setStep('confirm');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  // Whether the lists and the number a confirmation showed are still those of the step now.
  const stillShown = (confirmed: string[], shown: number) => storedNow.current === confirmed && peopleNow.current === shown;

  const sendNow = async () => {
    if (busy || sending.current || stored === null || people === null || people <= 0 || tooSmall) return;
    const confirmed = stored;
    const shown = people;
    const yes = await confirm({
      title: `¿Enviar ahora a ${countPeople(people)}?`,
      message: 'El envío empieza de inmediato, por partes y dentro del límite diario. Una vez que empieza, el contenido ya no se puede cambiar.',
      confirmLabel: 'Enviar ahora',
    });
    if (!yes || sending.current) return;
    if (!stillShown(confirmed, shown)) {
      fail('No se envió.', AUDIENCE_CHANGED, 'warning');
      return;
    }
    sending.current = true;
    setBusy(true);
    const answer = await callApi<{ ok?: boolean; people?: number; code?: string }>(campaignApi(campaign.id, 'enviar'), {
      method: 'POST',
      body: { listIds: confirmed },
    });
    if (answer.status === 409 && answer.body?.code === 'lists_changed') {
      await listsChanged('No se envió.', failureText(answer));
      return;
    }
    if (answer.status === 200 && answer.body?.ok) {
      // Stays locked (busy) until the progress screen replaces this one.
      router.push(`/admin/correos/campanas/${campaign.id}/progreso`);
      return;
    }
    // Still locked: countAgain unlocks once the campaign has been read again.
    if (answer.status === 422 && answer.body?.code === 'ab_too_small') {
      setServerTooSmall(true);
      fail('No se envió.', AB_MESSAGES.tooSmall, 'warning');
      await countAgain(confirmed);
      return;
    }
    fail('No se envió.', failureText(answer));
    await countAgain(confirmed);
  };

  // «Enviar sin prueba A/B»: asked once, then the campaign is saved without A/B (the whole draft, as the route
  // wants it) and the usual step comes back, which asks again before anything goes out.
  const sendWithoutAb = async () => {
    if (busy || sending.current) return;
    const yes = await confirm({
      title: '¿Enviar sin prueba A/B?',
      message: 'Se quita la prueba A/B de esta campaña: todas las personas recibirán la versión A. Todavía no se envía nada; después confirmas el envío como siempre.',
      confirmLabel: 'Quitar la prueba A/B',
      cancelLabel: 'Volver',
    });
    if (!yes) return;
    setBusy(true);
    const body = {
      subject: campaign.subject,
      previewLine: campaign.previewLine,
      blocks: toStoredBlocks(toEditorBlocks(campaign.blocks)),
      listIds: campaign.target_list_ids,
      abtestOn: false,
    };
    const answer = await callApi(campaignApi(campaign.id), { method: 'PATCH', body });
    if (answer.status !== 200) {
      setBusy(false);
      fail('No se quitó la prueba A/B.', failureText(answer));
      return;
    }
    // The old number is thrown away now: the audience may have changed since it was counted.
    setPeople(null);
    const fresh = await reload();
    setBusy(false);
    if (!fresh || fresh.abtestOn) {
      setStored(null);
      setStep('lists');
      fail('No se pudo leer la campaña guardada.', 'Vuelve a intentarlo.');
      return;
    }
    setServerTooSmall(false);
    setOutcome(null);
    // Counted again exactly as when the step opens (a new array runs the count), on the lists the server holds.
    setListIds(fresh.target_list_ids);
    setStored([...fresh.target_list_ids]);
    setStep('confirm');
  };

  const schedule = async () => {
    // A campaign too small for its A/B test is never scheduled from here: it would stay scheduled and show nowhere.
    if (busy || sending.current || stored === null || people === null || people <= 0 || tooSmall) return;
    const confirmed = stored;
    setTimeError(null);
    const at = chileTimeToInstant(date, time);
    if (at.ok === false) {
      setTimeError(at.message);
      return;
    }
    if (at.instant.getTime() <= Date.now()) {
      setTimeError(TIME_MESSAGES.past);
      return;
    }
    const when = formatChileDateTime(at.iso);
    const shown = people;
    const yes = await confirm({
      title: `¿Programar el envío para el ${when} (hora de Chile)?`,
      message: `Hoy serían ${countPeople(people)}. Quién lo recibe se fija a esa hora. Puedes cancelar la programación hasta que empiece.`,
      confirmLabel: 'Programar',
    });
    if (!yes || sending.current) return;
    if (!stillShown(confirmed, shown)) {
      fail('No se programó.', AUDIENCE_CHANGED, 'warning');
      return;
    }
    sending.current = true;
    setBusy(true);
    const answer = await callApi<{ ok?: boolean; code?: string }>(campaignApi(campaign.id, 'programar'), {
      method: 'POST',
      body: { at: at.iso, listIds: confirmed },
    });
    if (answer.status === 409 && answer.body?.code === 'lists_changed') {
      await listsChanged('No se programó.', failureText(answer));
      return;
    }
    if (answer.status === 200 && answer.body?.ok) {
      // Stays locked (busy) until the progress screen replaces this one.
      router.push(`/admin/correos/campanas/${campaign.id}/progreso`);
      return;
    }
    // Whole words only: «ahora» in the refusal for nobody left is not about the time.
    if (answer.status === 422 && /\b(fecha|hora)\b/i.test(failureText(answer))) {
      sending.current = false;
      setBusy(false);
      setTimeError(failureText(answer));
      reload();
      return;
    }
    // Any other refusal (for example nobody left on the lists) may mean the audience changed: count again (still
    // locked; countAgain unlocks once the campaign has been read again).
    fail('No se programó.', failureText(answer));
    await countAgain(confirmed);
  };

  return (
    <div className="flex flex-col gap-6">
      {outcome ? (
        <ResultNotice key={outcome.n} tone={outcome.tone} title={outcome.title} testId="correos-envio-resultado">
          {outcome.text}
        </ResultNotice>
      ) : null}

      {step === 'lists' ? (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <ListPicker value={listIds} onChange={choose} disabled={busy} idPrefix="correos-envio" help="Elige una o más. Cada persona recibe el correo una sola vez, aunque esté en varias." />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                loading={busy}
                disabled={listIds.length === 0 || busy}
                aria-describedby={noListReason ? 'correos-envio-por-que' : undefined}
                onClick={toConfirm}
                data-testid="correos-envio-continuar"
              >
                Continuar
              </Button>
              {noListReason ? (
                <span id="correos-envio-por-que" className="text-sm text-gray-600" data-testid="correos-envio-por-que">
                  {noListReason}
                </span>
              ) : null}
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <p className="text-lg font-semibold text-brand_primary" data-testid="correos-envio-numero" aria-live="polite">
              {people === null ? 'Contando a las personas…' : `${peopleSentence(people)}.`}
            </p>
            <p className="text-sm text-gray-600">
              Es el número de ahora: personas suscritas y confirmadas en las listas elegidas, cada una una sola vez, sin las bloqueadas.
            </p>

            {clippedA || clippedB ? (
              <Notice tone="warning" title={GMAIL_CLIP_MESSAGES.title} data-testid="correos-envio-gmail-cortado">
                <span data-testid="correos-envio-gmail-cortado-version" data-a={clippedA ? 'si' : 'no'} data-b={clippedB ? 'si' : 'no'}>
                  {clippedWhich}
                </span>
                {GMAIL_CLIP_MESSAGES.help}
              </Notice>
            ) : null}

            {tooSmall ? (
              <div className="flex flex-col gap-3" data-testid="correos-envio-ab-pequena">
                <Notice tone="warning" title={AB_MESSAGES.tooSmall}>
                  Una prueba A/B necesita al menos una persona para cada versión. Puedes enviar esta campaña sin prueba A/B: todas las personas
                  recibirán la versión A. No se ha enviado nada.
                </Notice>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" loading={busy} disabled={busy} onClick={sendWithoutAb} data-testid="correos-envio-sin-ab">
                    Enviar sin prueba A/B
                  </Button>
                  <Button variant="quiet" onClick={backToLists} disabled={busy} data-testid="correos-envio-volver">
                    Cambiar las listas
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {groups ? (
                  <div className="flex flex-col gap-2" data-testid="correos-envio-ab">
                    <p className="text-sm text-gray-700" data-testid="correos-envio-ab-grupos">
                      {abtestGroupsSentence(groups.perVersion, groups.rest)}
                    </p>
                    {abtestSizeHint(groups.perVersion) ? (
                      <Notice tone="warning" data-testid="correos-envio-ab-orientacion">
                        {abtestSizeHint(groups.perVersion)}
                      </Notice>
                    ) : null}
                  </div>
                ) : null}

                <Field label="Cuándo" group>
                  <Radio name="correos-envio-modo" label="Enviar ahora" checked={mode === 'now'} onChange={() => setMode('now')} data-testid="correos-envio-modo-ahora" />
                  <Radio name="correos-envio-modo" label="Programar" checked={mode === 'later'} onChange={() => setMode('later')} data-testid="correos-envio-modo-programar" />
                </Field>

                {mode === 'later' ? (
                  <div className="flex flex-wrap gap-4">
                    <Field label="Fecha" help="En hora de Chile." error={timeError ?? undefined}>
                      <Input type="date" min={chileToday()} value={date} onChange={(event) => setDate(event.currentTarget.value)} data-testid="correos-envio-fecha" />
                    </Field>
                    <Field label="Hora" help="En hora de Chile (24 horas).">
                      <Input type="time" value={time} onChange={(event) => setTime(event.currentTarget.value)} data-testid="correos-envio-hora" />
                    </Field>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={blocked !== null || busy}
                    aria-describedby={blocked ? 'correos-envio-bloqueado' : undefined}
                    onClick={mode === 'now' ? sendNow : schedule}
                    data-testid="correos-envio-enviar"
                  >
                    {mode === 'now' ? 'Enviar ahora' : 'Programar'}
                  </Button>
                  <Button variant="quiet" onClick={backToLists} disabled={busy} data-testid="correos-envio-volver">
                    Cambiar las listas
                  </Button>
                  {blocked ? (
                    <span id="correos-envio-bloqueado" className="text-sm text-gray-600" data-testid="correos-envio-bloqueado">
                      {blocked}
                    </span>
                  ) : null}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}
      {confirmDialog}
    </div>
  );
}

export default function CorreosCampanaEnvio() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const { campaign, error, reload } = useCampaign(id);
  return (
    <CampaignFrame campaign={campaign} loadError={error} current="envio" title="Listas y envío" testId="correos-campana-envio">
      {(loaded) => <SendStep key={loaded.id} campaign={loaded} reload={reload} />}
    </CampaignFrame>
  );
}
