import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  CardBody,
  Checkbox,
  EmptyState,
  LoadingBlock,
  Notice,
  SearchInput,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useConfirm,
} from '../ui/kit';
import { formatCount, type Noun } from '../../lib/correos/labels';
import type { LegalBasis } from '../../lib/correos/reason';
import { PEOPLE_GIVEN_PARAM, type PeopleCollectAnswer, type PeopleSetupAnswer } from '../../lib/correos/people-wire';
import { AddProgress } from './AddProgress';
import { AddResult } from './AddResult';
import { ListPicker } from './ListPicker';
import { PageTickBox } from './PageTickBox';
import { Pager } from './Pager';
import { PeopleFilters } from './PeopleFilters';
import { EMPTY_REASON, ReasonFields, firstReasonControl, focusControl, reasonBody, reasonMessage, type ReasonValue } from './ReasonFields';
import { callApi, failureText } from './api';
import { useLatestRequest } from './latest';
import {
  NO_TOTALS,
  addGroup,
  isGroupAnswer,
  isSetupAnswer,
  listWord,
  peopleWord,
  sameId,
  searchParams,
  splitIntoGroups,
  stopFor,
  type AddTotals,
  type FilterChoice,
  type GroupStop,
} from './people-run';

export interface PickColumn<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  primary?: boolean;
}

/** How many pages the total makes (at least one). */
function pageCount(result: { total: number; pageSize: number }): number {
  return Math.max(1, Math.ceil(result.total / Math.max(1, result.pageSize)));
}

interface PageOf<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hidden?: number;
}

/** How long one group may take before its answer is counted as lost (the server may still have done it). */
const GROUP_TIMEOUT_MS = 120_000;

/** An add in groups: the same people, lists and reason from the first group to the last. */
interface AddRun {
  groups: string[][];
  /** The index of the next group to send (the one that stopped, after a stop). */
  next: number;
  /** People of the groups that answered. */
  done: number;
  /** Everyone ticked when the add started. */
  total: number;
  totals: AddTotals;
  /** The lists and the reason, as sent with every group. */
  body: Record<string, unknown>;
  stop: GroupStop | null;
}

/** What an add left on the screen when the admin stopped it halfway («Dejar hasta aquí»). */
interface StoppedAdd {
  totals: AddTotals;
  done: number;
  total: number;
  unknown: number;
}

/** A collecting of "everyone" that failed, kept so «Intentar de nuevo» goes on from the step that failed. */
interface CollectFailure {
  message: string;
  canRetry: boolean;
  params: string;
  after: string | null;
  ids: string[];
}

/**
 * Pick people offered by a route (search, the source's filters, 25 a page, ticks kept across pages, a box for the
 * page in view and a control for everyone found), choose lists and state the reason, then bring them in, in
 * groups, one after another. The route checks every id again and leaves out whoever may no longer be mailed.
 * The ticked people are kept as ids only (collecting everyone gives ids, never rows).
 */
export function PickPeople<T extends { id: string }>({
  api,
  idsField,
  testPrefix,
  columns,
  noun,
  searchLabel,
  emptyTitle,
  emptyDescription,
  hiddenReason,
  allowed,
  versionFromForm = true,
  basisHelp,
  rowLabel,
}: {
  api: string;
  /** The POST body field holding a group's ids: the people source's `idsField` (for example `user_ids`). */
  idsField: string;
  testPrefix: string;
  columns: PickColumn<T>[];
  noun: Noun;
  searchLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  /**
   * The host's words for why some people of a page are not offered, completing «En esta página hay N personas que
   * no se ofrecen: …» (without the final period). Left out: the sentence ends after «no se ofrecen».
   */
  hiddenReason?: string;
  allowed?: readonly LegalBasis[];
  /** false: each person's record carries its own consent (time and notice version), so only basis and note are asked. */
  versionFromForm?: boolean;
  basisHelp?: React.ReactNode;
  rowLabel: (row: T) => string;
}) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterChoice>({});
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageOf<T> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [setup, setSetup] = useState<PeopleSetupAnswer | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [collected, setCollected] = useState<number | null>(null);
  const [collectFailure, setCollectFailure] = useState<CollectFailure | null>(null);
  const [listIds, setListIds] = useState<string[]>([]);
  const [reason, setReason] = useState<ReasonValue>({ ...EMPTY_REASON });
  const [run, setRun] = useState<AddRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<AddTotals | null>(null);
  const [stopped, setStopped] = useState<StoppedAdd | null>(null);
  const [showReasonErrors, setShowReasonErrors] = useState(false);
  const { confirm, confirmDialog } = useConfirm(`${testPrefix}-confirmar`);
  const ceilingNotice = useRef<HTMLDivElement>(null);

  // The add loop stops sending when the screen goes away.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const frozen = run !== null;
  const collecting = collected !== null;
  const filterKey = searchParams('', filters).toString();

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let current = true;
    callApi<PeopleSetupAnswer>(`${api}?view=setup`).then((answer) => {
      if (!current) return;
      if (answer.status === 200 && isSetupAnswer(answer.body)) {
        setSetup(answer.body);
        setSetupError(null);
      } else setSetupError(answer.status === 200 ? 'Algo falló. Inténtalo de nuevo en un momento.' : failureText(answer));
    });
    return () => {
      current = false;
    };
  }, [api]);

  const beginRequest = useLatestRequest();
  const load = useCallback(async () => {
    const isCurrent = beginRequest();
    setResult(null);
    const params = new URLSearchParams(filterKey);
    params.set('page', String(page));
    if (query) params.set('q', query);
    const answer = await callApi<PageOf<T>>(`${api}?${params.toString()}`);
    // An answer for an earlier search, filter or page that arrives late is ignored (X1).
    if (!isCurrent()) return;
    if (answer.status === 200 && answer.body) {
      setResult(answer.body);
      setLoadError(null);
    } else setLoadError(failureText(answer));
  }, [api, page, query, filterKey, beginRequest]);

  useEffect(() => {
    load();
  }, [load]);

  // Collecting "everyone": one counter, so a step that answers after the collecting was given up is ignored.
  const beginCollect = useLatestRequest();
  const giveUpCollecting = useCallback(() => {
    beginCollect();
    setCollected(null);
    setCollectFailure(null);
  }, [beginCollect]);

  const collectEveryone = async (resume: CollectFailure | null = null) => {
    const isCurrent = beginCollect();
    const params = searchParams(query, filters).toString();
    let ids: string[] = resume && resume.params === params ? resume.ids : [];
    let after: string | null = resume && resume.params === params ? resume.after : null;
    setCollectFailure(null);
    setCollected(ids.length);
    for (;;) {
      const step = new URLSearchParams(params);
      step.set('view', 'collect');
      // Every step but the first says how many ids this collecting has given so far: the server refuses once the
      // people who may be added would pass the ceiling.
      if (after) {
        step.set('after', after);
        step.set(PEOPLE_GIVEN_PARAM, String(ids.length));
      }
      const answer = await callApi<PeopleCollectAnswer>(`${api}?${step.toString()}`);
      // Given up meanwhile (a filter, the search, a tick removed): this answer is ignored, nothing is ticked.
      if (!isCurrent()) return;
      const body = answer.body;
      const valid = answer.status === 200 && body && Array.isArray(body.ids) && (body.done || typeof body.next === 'string');
      if (!valid) {
        const overCeiling = (answer.body as { code?: unknown } | null)?.code === 'over_ceiling';
        setCollected(null);
        setCollectFailure({ message: failureText(answer), canRetry: !overCeiling, params, after, ids });
        return;
      }
      ids = ids.concat(body.ids.map(sameId));
      if (body.done) break;
      after = body.next;
      setCollected(ids.length);
    }
    setCollected(null);
    // The collected people are ADDED to those already ticked.
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) next.add(id);
      return next;
    });
  };

  const changeFilter = (key: string, choice: string) => {
    giveUpCollecting();
    setFilters((current) => {
      const next = { ...current };
      if (choice) next[key] = choice;
      else delete next[key];
      return next;
    });
    setPage(1);
  };

  const tick = (ids: string[], checked: boolean) => {
    // Unticking anyone while everyone is being collected gives the collecting up.
    if (!checked) giveUpCollecting();
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(sameId(id));
        else next.delete(sameId(id));
      }
      return next;
    });
  };

  const removeAllTicks = () => {
    giveUpCollecting();
    setPicked(new Set());
  };

  const pageIds = useMemo(() => (result ? result.items.map((row) => sameId(row.id)) : []), [result]);
  const tickedOnPage = pageIds.filter((id) => picked.has(id)).length;
  const wholePage = pageIds.length > 0 && tickedOnPage === pageIds.length;

  const ceiling = setup?.limits.ceiling ?? null;
  const overCeiling = ceiling !== null && picked.size > ceiling;
  const reasonPerPerson = !versionFromForm;

  /** Send the groups from `start.next` on, one after another; stop at the first that does not come back well. */
  const drive = async (start: AddRun) => {
    let current: AddRun = { ...start, stop: null };
    setRun(current);
    while (current.next < current.groups.length) {
      const group = current.groups[current.next];
      const answer = await callApi(api, { method: 'POST', body: { ...current.body, [idsField]: group }, timeoutMs: GROUP_TIMEOUT_MS });
      if (!alive.current) return;
      if (answer.status === 200 && isGroupAnswer(answer.body, group.length)) {
        current = { ...current, next: current.next + 1, done: current.done + group.length, totals: addGroup(current.totals, answer.body) };
        setRun(current);
        continue;
      }
      current = { ...current, stop: stopFor(answer, group.length) };
      setRun(current);
      return;
    }
    setRun(null);
    setFinished(current.totals);
    setPicked(new Set());
    // The next add's reason is chosen by hand again: nothing carries a reason over to other people.
    setReason({ ...EMPTY_REASON });
    setShowReasonErrors(false);
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (frozen) return;
    setError(null);
    if (picked.size === 0) return setError('Marca al menos una persona.');
    if (listIds.length === 0) return setError('Elige al menos una lista.');
    const missing = reasonMessage(reason, { versionFromForm });
    if (missing) {
      setShowReasonErrors(true);
      setError(missing);
      focusControl(firstReasonControl(reason, testPrefix, { versionFromForm, allowed }));
      return;
    }
    if (!setup) {
      return setError(
        setupError
          ? `No se pudo preparar el envío por grupos: ${setupError} Recarga la página.`
          : 'La pantalla todavía se está preparando. Inténtalo de nuevo en un momento.'
      );
    }
    if (overCeiling) {
      ceilingNotice.current?.focus();
      return;
    }
    if (collecting) return setError('Espera a que termine de reunir a las personas, o quita las marcas.');
    const ids = [...picked];
    const lists = listIds.length;
    if (ids.length > setup.limits.confirmAbove) {
      const yes = await confirm({
        title: `¿Agregar a ${formatCount(ids.length)} ${peopleWord(ids.length)}?`,
        message: `Vas a agregar ${formatCount(ids.length)} ${peopleWord(ids.length)} a ${formatCount(lists)} ${listWord(lists)}. Todavía no existe una pantalla para quitar personas de una lista. ¿Continuar?`,
        confirmLabel: 'Sí, agregar',
        cancelLabel: 'No, volver',
      });
      if (!yes || !alive.current) return;
    }
    setStopped(null);
    setShowReasonErrors(false);
    await drive({
      groups: splitIntoGroups(ids, setup.limits.groupSize),
      next: 0,
      done: 0,
      total: ids.length,
      totals: NO_TOTALS,
      body: { list_ids: listIds, ...reasonBody(reason) },
      stop: null,
    });
  };

  const goOn = () => {
    if (run && run.stop) drive(run);
  };

  const leaveHere = () => {
    if (!run) return;
    setStopped({ totals: run.totals, done: run.done, total: run.total, unknown: run.stop?.kind === 'lost' ? run.stop.size : 0 });
    setRun(null);
  };

  if (finished) {
    return (
      <div className="mt-6">
        <AddResult counts={finished.counts} leftOut={finished.leftOut} asked={finished.asked} noun={noun} />
        <Button className="mt-4" variant="outline" onClick={() => setFinished(null)} data-testid={`${testPrefix}-otra-vez`}>
          Agregar más personas
        </Button>
      </div>
    );
  }

  const found = result?.total ?? null;
  const addLabel =
    picked.size > 0 && listIds.length > 0
      ? `Agregar ${formatCount(picked.size)} ${peopleWord(picked.size)} a ${formatCount(listIds.length)} ${listWord(listIds.length)}`
      : 'Agregar a las listas';

  return (
    <div className="mt-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full min-w-0 max-w-md">
          <SearchInput
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            disabled={frozen}
            onChange={(event) => {
              giveUpCollecting();
              setSearch(event.currentTarget.value);
            }}
            data-testid={`${testPrefix}-buscar`}
          />
        </div>
        {setup ? (
          <PeopleFilters filters={setup.filters} value={filters} onChange={changeFilter} testPrefix={testPrefix} disabled={frozen} />
        ) : null}
      </div>
      {setupError ? (
        <Notice tone="error" title="No se pudieron cargar los filtros." data-testid={`${testPrefix}-filtros-error`}>
          {setupError}
        </Notice>
      ) : null}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={frozen || collecting || !found}
            onClick={() => collectEveryone()}
            data-testid={`${testPrefix}-todos`}
          >
            {/* The kit's button does not wrap; this label may, so it fits a phone's width. */}
            <span className="whitespace-normal">
              {found === null
                ? 'Marcar a todas las personas encontradas'
                : `Marcar a todas las personas encontradas (${formatCount(found)})`}
            </span>
          </Button>
        </div>
        <p className="text-sm text-gray-900" role="status" aria-live="polite" data-testid={`${testPrefix}-reuniendo`}>
          {collecting ? `Reuniendo a las personas… ${formatCount(collected ?? 0)} hasta ahora` : ''}
        </p>
        {collectFailure ? (
          <Notice tone="error" title="No se pudo marcar a todas las personas encontradas." data-testid={`${testPrefix}-reuniendo-error`}>
            <span className="block">{collectFailure.message} Las marcas que ya tenías siguen igual.</span>
            {collectFailure.canRetry ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2"
                disabled={frozen}
                onClick={() => collectEveryone(collectFailure)}
                data-testid={`${testPrefix}-todos-reintentar`}
              >
                Intentar de nuevo
              </Button>
            ) : null}
          </Notice>
        ) : null}
      </div>

      {loadError ? (
        <Notice tone="error" title="No se pudo cargar la lista.">
          {loadError}
        </Notice>
      ) : !result ? (
        <LoadingBlock label="Cargando" />
      ) : result.items.length === 0 ? (
        result.page > 1 || result.total > result.pageSize ? (
          // The database page held people, but none of them can be added (they are left out after the page is
          // read): the page buttons stay, so the admin can go on or back.
          <div className="overflow-hidden rounded-lg bg-white shadow nuevo:border nuevo:border-brand_primary/[0.12] nuevo:[box-shadow:none]">
            <p className="px-6 py-4 text-sm text-gray-900 nuevo:px-[14px]" data-testid={`${testPrefix}-pagina-vacia`}>
              {result.page < pageCount(result)
                ? 'Las personas de esta página no se pueden agregar. Pasa a la página siguiente para ver a las demás.'
                : 'Las personas de esta página no se pueden agregar, y no hay más páginas. Vuelve a la página anterior.'}
            </p>
            <Pager
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              onPageChange={setPage}
              noun={noun}
              data-testid={`${testPrefix}-paginas`}
            />
          </div>
        ) : (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        )
      ) : (
        <>
          {/* At phone width the kit's table hides its header row (and with it the box above): this copy, with its
              words shown, takes its place. Only one of the two is shown, and in the tab order, at any width. */}
          <div className="hidden max-[760px]:block" data-testid={`${testPrefix}-todos-pagina-movil-caja`}>
            <PageTickBox
              checked={wholePage}
              partly={tickedOnPage > 0}
              disabled={frozen}
              showLabel
              onChange={(checked) => tick(pageIds, checked)}
              data-testid={`${testPrefix}-todos-pagina-movil`}
            />
          </div>
          <Table
            stackOnPhone
            aria-label={searchLabel}
            footer={
              <Pager
                page={result.page}
                pageSize={result.pageSize}
                total={result.total}
                onPageChange={setPage}
                noun={noun}
                data-testid={`${testPrefix}-paginas`}
              />
            }
          >
            <TableHead>
              <TableRow>
                <TableHeaderCell>
                  {/* Hidden (not only visually) where the kit stacks the table, so it leaves the tab order too. */}
                  <span className="max-[760px]:hidden" data-testid={`${testPrefix}-todos-pagina-caja`}>
                    <PageTickBox
                      checked={wholePage}
                      partly={tickedOnPage > 0}
                      disabled={frozen}
                      onChange={(checked) => tick(pageIds, checked)}
                      data-testid={`${testPrefix}-todos-pagina`}
                    />
                  </span>
                </TableHeaderCell>
                {columns.map((column) => (
                  <TableHeaderCell key={column.header}>{column.header}</TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {result.items.map((row) => (
                <TableRow key={row.id} selected={picked.has(sameId(row.id))} data-testid={`${testPrefix}-fila`}>
                  <TableCell label="Elegir">
                    <Checkbox
                      label={<span className="sr-only">Elegir a {rowLabel(row)}</span>}
                      checked={picked.has(sameId(row.id))}
                      disabled={frozen}
                      onChange={(event) => tick([row.id], event.currentTarget.checked)}
                      data-testid={`${testPrefix}-elegir`}
                    />
                  </TableCell>
                  {columns.map((column) => (
                    <TableCell key={column.header} label={column.header} primary={column.primary}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      {result?.hidden ? (
        <p className="text-sm text-gray-700" data-testid={`${testPrefix}-ocultas`}>
          En esta página hay {formatCount(result.hidden)} {result.hidden === 1 ? 'persona que no se ofrece' : 'personas que no se ofrecen'}
          {hiddenReason ? `: ${hiddenReason}.` : '.'}
        </p>
      ) : null}

      {stopped ? (
        <div className="flex flex-col gap-3" data-testid={`${testPrefix}-hasta-aqui`}>
          <Notice tone="warning" title={`Se detuvo: se procesaron ${formatCount(stopped.done)} de ${formatCount(stopped.total)} ${peopleWord(stopped.total)}.`}>
            {stopped.unknown > 0
              ? `No se sabe qué pasó con un grupo de ${formatCount(stopped.unknown)} ${peopleWord(stopped.unknown)}. `
              : ''}
            Las demás no se agregaron. Puedes cambiar las marcas, las listas o el permiso y volver a agregar: quienes ya
            habían entrado aparecerán como «ya estaban en la lista».
          </Notice>
          {stopped.totals.asked > 0 ? (
            <AddResult counts={stopped.totals.counts} leftOut={stopped.totals.leftOut} asked={stopped.totals.asked} noun={noun} />
          ) : null}
        </div>
      ) : null}

      <Card>
        <CardBody>
          <form onSubmit={add} noValidate className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-gray-900" data-testid={`${testPrefix}-elegidas`}>
                  {picked.size === 0
                    ? 'Todavía no marcaste a nadie.'
                    : `Marcaste ${formatCount(picked.size)} ${peopleWord(picked.size)}.`}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={frozen || (picked.size === 0 && !collecting)}
                  onClick={removeAllTicks}
                  data-testid={`${testPrefix}-quitar-marcas`}
                >
                  Quitar todas las marcas
                </Button>
              </div>
              {overCeiling && ceiling !== null ? (
                <div ref={ceilingNotice} tabIndex={-1} className="focus:outline-none">
                  <Notice tone="warning" title="Son demasiadas personas para una vez." data-testid={`${testPrefix}-tope`}>
                    {`Marcaste ${formatCount(picked.size)} personas y el máximo por vez es ${formatCount(ceiling)}. Acota con los filtros o quita marcas.`}
                  </Notice>
                </div>
              ) : null}
            </div>
            <ListPicker idPrefix={testPrefix} value={listIds} onChange={setListIds} disabled={frozen} />
            <fieldset disabled={frozen} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
              {!reasonPerPerson && picked.size > 0 ? (
                <p className="text-sm text-gray-900" data-testid={`${testPrefix}-permiso-para`}>
                  {picked.size === 1
                    ? 'Este permiso se registrará para la persona marcada.'
                    : `Este permiso se registrará para las ${formatCount(picked.size)} personas marcadas.`}
                </p>
              ) : null}
              <ReasonFields
                idPrefix={testPrefix}
                value={reason}
                onChange={setReason}
                allowed={allowed}
                versionFromForm={versionFromForm}
                basisHelp={basisHelp}
                showErrors={showReasonErrors}
              />
            </fieldset>
            {error ? (
              <Notice tone="error" title="No se agregó a nadie." data-testid={`${testPrefix}-error`}>
                {error}
              </Notice>
            ) : null}
            {run ? <AddProgress done={run.done} total={run.total} data-testid={`${testPrefix}-progreso`} /> : null}
            {run?.stop ? (
              <div className="flex flex-col gap-3" role="status" aria-live="polite" data-testid={`${testPrefix}-detenido`}>
                <Notice tone="warning" title={`Se detuvo: se procesaron ${formatCount(run.done)} de ${formatCount(run.total)} ${peopleWord(run.total)}.`}>
                  {run.stop.kind === 'lost'
                    ? `No se sabe qué pasó con un grupo de ${formatCount(run.stop.size)} ${peopleWord(run.stop.size)}. Si continúas, quienes ya habían entrado aparecerán como "ya estaban en la lista".`
                    : `Un grupo de ${formatCount(run.stop.size)} ${peopleWord(run.stop.size)} no se agregó: ${run.stop.message} Si continúas, se vuelve a enviar ese grupo y luego los demás.`}
                </Notice>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="primary" onClick={goOn} data-testid={`${testPrefix}-continuar`}>
                    Continuar
                  </Button>
                  <Button type="button" variant="outline" onClick={leaveHere} data-testid={`${testPrefix}-dejar`}>
                    Dejar hasta aquí
                  </Button>
                </div>
              </div>
            ) : null}
            <div>
              <Button type="submit" variant="primary" loading={frozen && !run?.stop} disabled={frozen} data-testid={`${testPrefix}-agregar`}>
                <span className="whitespace-normal">{addLabel}</span>
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
      {confirmDialog}
    </div>
  );
}
