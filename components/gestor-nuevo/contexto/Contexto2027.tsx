import React from 'react';
import { momentText } from '../diseno/archivo';
import { Check } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  LoadingBlock,
  Notice,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui/kit';
import { cx } from '@/components/ui/kit/cx';
import { GRADE_LEVEL_LABELS, type GradeLevel } from '@/types/assessment-builder';
import type { IdsAno } from './Contexto2027Pestanas';
import {
  GRADE_ORDER,
  courseLabel,
  type CandidatesAnswer,
  type CourseLegado,
  type CourseRow,
  type PersonRef,
  type ViaRow,
  type YearAnswer,
} from '@/lib/diseno/ground/shapes';

/**
 * «Diseño 2027», release 1: the 2027 tab of «Contexto Transversal», one build for both looks (kit pieces only).
 *
 * It reads `GET /api/school/diseno-2027/year` (and, for a writer, `/candidates`) and writes only through the
 * routes of `pages/api/school/diseno-2027/`; it never calls today's write routes of the contexto transversal.
 * Choosing a person writes nothing: «Guardar» writes each changed or offered row, one request each, and
 * stops at the first refusal; «Confirmar asignación 2027» asks first, saves the same way, then confirms.
 * A reader (a consultor) sees everything without a control.
 */
export interface Contexto2027Props {
  schoolId: number;
  /**
   * The tab is not selected: the panel stays mounted and is hidden, by the `hidden` attribute (for assistive
   * technology) and by `display: none` in its style attribute, which no layout class of the panel can override.
   */
  hidden?: boolean;
  /** The kit's ids for this panel: its own (`panel`, what the tab's `aria-controls` names) and its tab's. */
  ids?: IdsAno;
  /** Tells the page whether the 2027 version is confirmed (the tab's name). */
  onConfirmadoChange?: (confirmado: boolean) => void;
}

const BASE = '/api/school/diseno-2027';
const GENERAL = 'No se pudo completar la acción. Intente nuevamente.';
const STAGES = [1, 2, 3, 4, 5];

type Answer = { ok: boolean; status: number; data: any };

async function call(method: 'GET' | 'POST' | 'PATCH', path: string, body?: Record<string, unknown>): Promise<Answer> {
  try {
    const response = await fetch(
      path,
      body === undefined
        ? undefined
        : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    );
    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

const refusal = (a: Answer) => (typeof a.data?.error === 'string' && a.data.error ? a.data.error : GENERAL);

const ETIQUETA = 'font-mont text-[0.625rem] font-bold uppercase tracking-[0.14em] text-gray-600';
const TITULO_SECCION = 'font-mont text-base font-extrabold uppercase tracking-[0.04em] text-brand_primary';

/** A quiet word beside a choice («Sigue a cargo», «Falta elegir», «Curso nuevo»). */
function Tag({ children, strong = false, testId }: { children: React.ReactNode; strong?: boolean; testId?: string }) {
  return (
    <span data-testid={testId} className={cx('text-sm', strong ? 'font-semibold text-brand_primary' : 'text-gray-600')}>
      {children}
    </span>
  );
}

/**
 * Release 2: a course's legado in the 2027 tab — «Legado cargado» or «Sin legado», and «Entregado a …» (names
 * only) where it was delivered. Nothing when the year route did not carry it for this course.
 */
function LegadoDelCurso({ legado, testId }: { legado: CourseLegado | undefined; testId: string }) {
  if (!legado) return null;
  return (
    <div className="grid gap-1" data-testid={testId}>
      <span>{legado.cargado ? <Badge tone="neutral">Legado cargado</Badge> : <Badge tone="warning">Sin legado</Badge>}</span>
      {legado.entregadoA.length > 0 && <span className="text-sm text-gray-700">{`Entregado a ${legado.entregadoA.join(', ')}`}</span>}
    </div>
  );
}

type StepState = 'done' | 'current' | 'pending';

function Pasos({ states }: { states: [StepState, StepState, StepState] }) {
  const names = ['Cursos', 'Personas a cargo', 'Confirmar'];
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Pasos para preparar 2027">
      {names.map((name, i) => {
        const state = states[i];
        return (
          <li key={name} className="flex items-center gap-2" aria-current={state === 'current' ? 'step' : undefined}>
            <span
              aria-hidden="true"
              className={cx(
                'flex h-6 w-6 flex-none items-center justify-center rounded-full border text-xs font-bold',
                state === 'done'
                  ? 'border-brand_primary bg-brand_primary text-white'
                  : state === 'current'
                    ? 'border-2 border-brand_primary text-brand_primary'
                    : 'border-gray-400 text-gray-600'
              )}
            >
              {state === 'done' ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cx(ETIQUETA, state !== 'pending' && 'text-brand_primary')}>
              <span className="sr-only">{`Paso ${i + 1}: `}</span>
              {name}
              {state === 'done' && <span className="sr-only"> (listo)</span>}
            </span>
            {i < names.length - 1 && <span aria-hidden="true" className="hidden h-px w-8 bg-gray-300 sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}

const fecha = (iso: string | null) => momentText(iso) ?? '';

export default function Contexto2027({ schoolId, hidden = false, ids, onConfirmadoChange }: Contexto2027Props) {
  const [data, setData] = React.useState<YearAnswer | null>(null);
  const [candidates, setCandidates] = React.useState<CandidatesAnswer | null>(null);
  const [loadError, setLoadError] = React.useState(false);
  const [noContext, setNoContext] = React.useState(false);
  const [choices, setChoices] = React.useState<Record<string, string>>({});
  const [stageChoice, setStageChoice] = React.useState<number | null>(null);
  const [newGrade, setNewGrade] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [asking, setAsking] = React.useState(false);
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = React.useCallback(async () => {
    const year = await call('GET', `${BASE}/year?school_id=${schoolId}`);
    if (!alive.current) return;
    if (!year.ok || !year.data) {
      setLoadError(true);
      return;
    }
    const answer = year.data as YearAnswer;
    if (answer.canWrite && answer.year) {
      const people = await call('GET', `${BASE}/candidates?school_id=${schoolId}`);
      if (!alive.current) return;
      if (!people.ok || !people.data) {
        setLoadError(true);
        return;
      }
      setCandidates(people.data as CandidatesAnswer);
    }
    setLoadError(false);
    setData(answer);
  }, [schoolId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const confirmado = data?.year?.status === 'confirmed';
  React.useEffect(() => {
    onConfirmadoChange?.(confirmado);
  }, [confirmado, onConfirmadoChange]);

  const retry = () => {
    setLoadError(false);
    setData(null);
    void load();
  };

  const panel = (children: React.ReactNode) => (
    <div
      role="tabpanel"
      id={ids?.panel}
      aria-labelledby={ids?.tab}
      aria-label={ids ? undefined : '2027'}
      hidden={hidden}
      style={hidden ? { display: 'none' } : undefined}
      data-testid="contexto-2027"
      className="grid gap-6"
    >
      {children}
    </div>
  );

  if (loadError) {
    return panel(
      <Notice tone="error" role="alert" data-testid="contexto-2027-error">
        <p className="font-semibold">No se pudo cargar 2027.</p>
        <div className="mt-2">
          <Button variant="default" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      </Notice>
    );
  }
  if (!data) {
    return panel(<LoadingBlock label="Cargando 2027…" />);
  }

  const canWrite = data.canWrite;
  const year = data.year;

  // ── Before «Preparar 2027»
  if (!year) {
    if (!data.has2026Context || noContext) {
      return panel(
        <Notice tone="neutral" data-testid="contexto-2027-sin-2026">
          <p className="font-semibold">Todavía no se puede preparar 2027</p>
          <p className="mt-1">
            Este colegio aún no tiene su contexto transversal 2026. Cuando el equipo directivo lo complete, se podrá
            preparar 2027 a partir de él.
          </p>
        </Notice>
      );
    }
    const prepare = async () => {
      setBusy('prepare');
      setMessage(null);
      const a = await call('POST', `${BASE}/prepare`, { school_id: schoolId });
      if (!alive.current) return;
      if (!a.ok) {
        setBusy(null);
        if (a.data?.code === 'no_context') {
          setNoContext(true);
          return;
        }
        setMessage({ tone: 'error', text: refusal(a) });
        return;
      }
      await load();
      if (alive.current) setBusy(null);
    };
    return panel(
      <>
        {message && (
          <Notice tone={message.tone} role={message.tone === 'error' ? 'alert' : 'status'}>
            {message.text}
          </Notice>
        )}
        <Card>
          <EmptyState
            data-testid="contexto-2027-sin-preparar"
            title="2027 aún no está en preparación"
            description={
              canWrite
                ? 'Al preparar 2027 se copian los cursos de 2026 y se propone la etapa del programa un año más arriba. Después elige quién queda a cargo de cada curso. Nada cambia en 2026 ni en sus registros.'
                : 'Cuando el equipo directivo prepare 2027, se verá aquí.'
            }
            action={
              canWrite ? (
                <Button variant="primary" loading={busy === 'prepare'} onClick={prepare} data-testid="preparar-2027">
                  Preparar 2027
                </Button>
              ) : undefined
            }
          />
        </Card>
      </>
    );
  }

  // ── The year exists
  const preparing = year.status === 'preparing';
  const courseCandidates: PersonRef[] = candidates?.courses ?? [];
  const viaCandidates: PersonRef[] = candidates?.vias ?? [];
  const courseKey = (c: CourseRow) => `c:${c.id}`;
  const viaKey = (v: ViaRow) => `v:${v.area}`;

  /** The person shown in the select: the unsaved choice, else the saved one, else the 2026 person offered. */
  const effective = (key: string, row: CourseRow | ViaRow, pool: PersonRef[]): string => {
    if (choices[key] !== undefined) return choices[key];
    if (row.assignment?.personId) return row.assignment.personId;
    if (!row.assignment && row.person2026 && pool.some((p) => p.id === row.person2026!.id)) return row.person2026.id;
    return '';
  };
  const shown = (key: string, row: CourseRow | ViaRow, pool: PersonRef[]) =>
    canWrite ? effective(key, row, pool) : row.assignment?.personId ?? '';

  const openCourses = data.courses.filter((c) => c.disposition !== 'closes');
  const withPerson = openCourses.filter((c) => shown(courseKey(c), c, courseCandidates) !== '').length;

  const pending: { key: string; body: Record<string, unknown> }[] = canWrite
    ? [
        ...openCourses
          .map((c) => ({ c, person: effective(courseKey(c), c, courseCandidates) }))
          .filter(({ c, person }) => person !== '' && person !== c.assignment?.personId)
          .map(({ c, person }) => ({
            key: courseKey(c),
            body: { school_id: schoolId, school_year_id: year.id, course_year_id: c.id, person_id: person },
          })),
        ...data.vias
          .map((v) => ({ v, person: effective(viaKey(v), v, viaCandidates) }))
          .filter(({ v, person }) => person !== '' && person !== v.assignment?.personId)
          .map(({ v, person }) => ({
            key: viaKey(v),
            body: { school_id: schoolId, school_year_id: year.id, area: v.area, person_id: person },
          })),
      ]
    : [];

  /** Writes each pending row, one request each, stopping at the first refusal. */
  const saveRows = async (): Promise<boolean> => {
    const saved: string[] = [];
    let failed: string | null = null;
    for (const row of pending) {
      // eslint-disable-next-line no-await-in-loop
      const a = await call('POST', `${BASE}/assign`, row.body);
      if (!a.ok) {
        failed = refusal(a);
        break;
      }
      saved.push(row.key);
    }
    if (!alive.current) return false;
    if (saved.length > 0) {
      setChoices((prev) => {
        const next = { ...prev };
        for (const k of saved) delete next[k];
        return next;
      });
    }
    if (failed) {
      setMessage({ tone: 'error', text: failed });
      return false;
    }
    return true;
  };

  const guardar = async () => {
    setBusy('save');
    setMessage(null);
    const ok = await saveRows();
    await load();
    if (!alive.current) return;
    if (ok) setMessage({ tone: 'success', text: 'Cambios guardados.' });
    setBusy(null);
  };

  const confirmar = async () => {
    setAsking(false);
    setBusy('confirm');
    setMessage(null);
    const ok = await saveRows();
    if (ok) {
      const a = await call('POST', `${BASE}/confirm`, { school_id: schoolId, school_year_id: year.id });
      if (alive.current) {
        setMessage(a.ok ? { tone: 'success', text: 'Asignación 2027 confirmada.' } : { tone: 'error', text: refusal(a) });
      }
    }
    await load();
    if (alive.current) setBusy(null);
  };

  const act = async (name: string, method: 'POST' | 'PATCH', path: string, body: Record<string, unknown>) => {
    setBusy(name);
    setMessage(null);
    const a = await call(method, path, body);
    if (!alive.current) return false;
    if (!a.ok) setMessage({ tone: 'error', text: refusal(a) });
    await load();
    if (alive.current) setBusy(null);
    return a.ok;
  };

  const stageValue = stageChoice ?? year.programmeStage;
  const confirmarEtapa = () =>
    act('stage', 'POST', `${BASE}/stage`, { school_id: schoolId, school_year_id: year.id, stage: stageValue }).then(
      (ok) => ok && setStageChoice(null)
    );
  const agregarCurso = () =>
    act('course', 'POST', `${BASE}/courses`, { school_id: schoolId, school_year_id: year.id, grade_level: newGrade }).then(
      (ok) => ok && setNewGrade('')
    );
  const marcar = (c: CourseRow, disposition: 'closes' | 'continues' | 'opens') =>
    act(`disp:${c.id}`, 'PATCH', `${BASE}/courses`, { school_id: schoolId, course_year_id: c.id, disposition });

  const stepStates: [StepState, StepState, StepState] = !preparing
    ? ['done', 'done', 'done']
    : year.stageConfirmed
      ? ['done', 'current', 'pending']
      : ['current', 'pending', 'pending'];

  const missing = openCourses.length - withPerson;
  // Release 2: the «Legado» column shows when the year route carried the legado of the courses.
  const conLegado = data.courses.some((c) => c.legado !== undefined);
  const working = busy !== null;

  const personSelect = (key: string, row: CourseRow | ViaRow, pool: PersonRef[], label: string) => {
    const value = effective(key, row, pool);
    const options = [...pool];
    if (row.assignment?.personId && !options.some((p) => p.id === row.assignment!.personId)) {
      options.push({ id: row.assignment.personId, name: row.assignment.personName });
    }
    return (
      <div className="min-w-[12rem] max-w-xs flex-1">
        <Select
          aria-label={label}
          value={value}
          disabled={working}
          onChange={(e) => {
            const next = e.target.value;
            setChoices((prev) => ({ ...prev, [key]: next }));
          }}
        >
          <option value="" disabled>
            Elegir persona
          </option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
    );
  };

  const tagFor = (row: CourseRow | ViaRow, value: string, testId: string) => {
    if (value === '') return <Tag strong testId={testId}>Falta elegir</Tag>;
    if (row.person2026 && value === row.person2026.id) return <Tag testId={testId}>Sigue a cargo</Tag>;
    return null;
  };

  return panel(
    <>
      <Notice tone="neutral" data-testid="contexto-2027-aviso">
        {preparing
          ? canWrite
            ? 'Estás preparando 2027 a partir de 2026. Nada cambia en 2026 ni en sus registros.'
            : '2027 se está preparando a partir de 2026. Nada cambia en 2026 ni en sus registros.'
          : `La asignación 2027 quedó confirmada el ${fecha(year.confirmedAt)}. Nada cambió en 2026 ni en sus registros.`}
      </Notice>

      <Pasos states={stepStates} />

      {message && (
        <Notice tone={message.tone} role={message.tone === 'error' ? 'alert' : 'status'} data-testid="contexto-2027-mensaje">
          {message.text}
        </Notice>
      )}

      {/* The programme stage, proposed one higher, to be confirmed */}
      <Card>
        <CardHeader>
          <CardTitle>Etapa del programa en 2027</CardTitle>
        </CardHeader>
        <CardBody className="grid gap-3">
          <p className="text-sm text-gray-700">
            {year.stage2026 !== null && `En 2026 el colegio está en el año ${year.stage2026} del programa. `}
            {year.stageConfirmed
              ? `Para 2027 quedó confirmado el año ${year.programmeStage}.`
              : `Para 2027 se propone el año ${year.programmeStage}; falta confirmarlo.`}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {year.stageConfirmed ? <Badge tone="success">Etapa confirmada</Badge> : <Badge tone="warning">Etapa sin confirmar</Badge>}
            {canWrite && preparing && (
              <>
                <div className="w-40">
                  <Select
                    aria-label="Año del programa en 2027"
                    value={String(stageValue)}
                    disabled={working}
                    onChange={(e) => setStageChoice(Number(e.target.value))}
                  >
                    {STAGES.map((n) => (
                      <option key={n} value={n}>{`Año ${n}`}</option>
                    ))}
                  </Select>
                </div>
                <Button variant="default" size="sm" loading={busy === 'stage'} disabled={working && busy !== 'stage'} onClick={confirmarEtapa}>
                  Confirmar etapa
                </Button>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      {/* The people a cargo of each course in 2027 */}
      <section className="grid gap-3" aria-labelledby="d27-personas">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="d27-personas" className={TITULO_SECCION}>
            Personas a cargo en 2027
          </h2>
          <span className="text-sm text-gray-600">{`${data.courses.length} cursos`}</span>
        </div>
        <Table stackOnPhone>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Curso</TableHeaderCell>
              <TableHeaderCell>A cargo en 2026</TableHeaderCell>
              <TableHeaderCell>A cargo en 2027</TableHeaderCell>
              {conLegado && <TableHeaderCell>Legado</TableHeaderCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {data.courses.map((c) => {
              const label = courseLabel(c.gradeLevel, c.courseName);
              const closes = c.disposition === 'closes';
              const value = shown(courseKey(c), c, courseCandidates);
              return (
                <TableRow key={c.id} data-testid={`d27-curso-${c.id}`}>
                  <TableCell primary>
                    <div className="grid gap-1">
                      <span className="font-semibold text-brand_primary">{label}</span>
                      {closes && <Badge tone="neutral">Cierra en 2027</Badge>}
                      {canWrite && preparing && (
                        <div>
                          <Button
                            variant="quiet"
                            size="sm"
                            disabled={working}
                            loading={busy === `disp:${c.id}`}
                            onClick={() => marcar(c, closes ? (c.linked ? 'continues' : 'opens') : 'closes')}
                          >
                            {closes ? 'Deshacer cierre' : 'Marcar que cierra'}
                          </Button>
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell label="A cargo en 2026">
                    {c.disposition === 'opens' ? (
                      <Tag>Curso nuevo</Tag>
                    ) : (
                      <span>{c.person2026?.name ?? 'Sin persona a cargo'}</span>
                    )}
                  </TableCell>
                  <TableCell label="A cargo en 2027">
                    {closes ? (
                      <span className="text-gray-600">No sigue en 2027</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        {canWrite
                          ? personSelect(courseKey(c), c, courseCandidates, `A cargo en 2027 de ${label}`)
                          : <span>{c.assignment?.personName ?? 'Sin elegir'}</span>}
                        {tagFor(c, value, `d27-tag-${c.id}`)}
                      </div>
                    )}
                  </TableCell>
                  {conLegado && (
                    <TableCell label="Legado">
                      <LegadoDelCurso legado={c.legado} testId={`d27-legado-${c.id}`} />
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        {canWrite && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-56">
              <Select aria-label="Nivel del curso que abre en 2027" value={newGrade} disabled={working} onChange={(e) => setNewGrade(e.target.value)}>
                <option value="" disabled>
                  Elegir nivel
                </option>
                {GRADE_ORDER.map((g) => (
                  <option key={g} value={g}>
                    {GRADE_LEVEL_LABELS[g as GradeLevel]}
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="outline" size="sm" disabled={newGrade === '' || (working && busy !== 'course')} loading={busy === 'course'} onClick={agregarCurso}>
              Agregar curso
            </Button>
            <p className="text-sm text-gray-600">Un curso que abre en 2027 toma la letra siguiente libre de su nivel.</p>
          </div>
        )}
      </section>

      {/* The school vías */}
      {data.vias.length > 0 && (
        <section className="grid gap-3" aria-labelledby="d27-vias">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="d27-vias" className={TITULO_SECCION}>
              Vías del colegio
            </h2>
            <span className="text-sm text-gray-600">{`${data.vias.length} vías`}</span>
          </div>
          <Table stackOnPhone>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Vía</TableHeaderCell>
                <TableHeaderCell>Responsable en 2027</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.vias.map((v) => {
                const value = shown(viaKey(v), v, viaCandidates);
                return (
                  <TableRow key={v.area} data-testid={`d27-via-${v.area}`}>
                    <TableCell primary>
                      <span className="font-semibold text-brand_primary">{v.label}</span>
                    </TableCell>
                    <TableCell label="Responsable en 2027">
                      <div className="flex flex-wrap items-center gap-3">
                        {canWrite
                          ? personSelect(viaKey(v), v, viaCandidates, `Responsable en 2027 de ${v.label}`)
                          : <span>{v.assignment?.personName ?? 'Sin elegir'}</span>}
                        {tagFor(v, value, `d27-tag-${v.area}`)}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      )}

      {/* The foot */}
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <p className="font-semibold text-brand_primary" data-testid="d27-cuenta">
              {`${withPerson} de ${openCourses.length} cursos con persona a cargo`}
            </p>
            <p className="text-sm text-gray-600">
              {preparing
                ? 'Al confirmar, la asignación 2027 queda registrada. Nada cambia en 2026 ni en sus registros.'
                : 'Las personas a cargo se pueden seguir cambiando: cada cambio se guarda con «Guardar».'}
            </p>
            {canWrite && preparing && !year.stageConfirmed && (
              <p className="text-sm text-gray-600">Para confirmar, primero confirme la etapa del programa.</p>
            )}
          </div>
          {canWrite && (
            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={pending.length === 0 || (working && busy !== 'save')}
                loading={busy === 'save'}
                onClick={guardar}
              >
                Guardar
              </Button>
              {preparing && (
                <Button
                  variant="primary"
                  disabled={!year.stageConfirmed || (working && busy !== 'confirm')}
                  loading={busy === 'confirm'}
                  onClick={() => setAsking(true)}
                >
                  Confirmar asignación 2027
                </Button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {canWrite && (
        <ConfirmDialog
          open={asking}
          title="Confirmar asignación 2027"
          message={
            <>
              <p>
                Se guardarán las personas elegidas y la asignación 2027 quedará confirmada. Nada cambia en 2026 ni en sus
                registros. Después podrá seguir cambiando a las personas a cargo.
              </p>
              {missing > 0 && <p className="mt-2">{`${missing} de ${openCourses.length} cursos aún no tienen persona a cargo.`}</p>}
            </>
          }
          confirmLabel="Confirmar asignación"
          data-testid="d27-confirmar"
          onConfirm={confirmar}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
