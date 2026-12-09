/**
 * Fakes for the «Panel de Resultados» tests of release GC2 (redesign, Gestor de Cambio): the router, the Supabase
 * client, `fetch`, the toasts and the frame, each writing what it is asked into one ordered log. Every account,
 * school and course here is invented.
 */
import React from 'react';
import { act } from '@testing-library/react';
import type { CourseResult, CourseResultsData, SchoolResultsData } from '@/components/directivo-results/directivoResultsTypes';

type Answer = { status?: number; body?: unknown } | 'pending' | { hold: string; status?: number; body?: unknown };

export interface Scenario {
  /** The user id of the session; `null` = signed out; 'pending' = never answers. */
  session: string | null | 'pending';
  roles: string[];
  query?: Record<string, string>;
  school?: SchoolResultsData;
  courses?: CourseResult[];
  /** Answers per `GET address`, taking over the defaults. */
  fetch?: Record<string, Answer>;
}

export const fakes = {
  scenario: null as unknown as Scenario,
  log: [] as unknown[],
  held: {} as Record<string, () => void>,
  look: 'clasico' as 'clasico' | 'nuevo',
  listeners: new Set<() => void>(),
  version: 0,
  router: {
    pathname: '/directivo/assessments/dashboard',
    asPath: '/directivo/assessments/dashboard',
    query: {} as Record<string, string>,
    isReady: true,
    push: (url: string, ...rest: unknown[]) => {
      fakes.log.push(rest.length ? { 'router.push': url, rest } : { 'router.push': url });
      if (url.startsWith('/directivo/assessments/dashboard')) fakes.go(url);
      return Promise.resolve(true);
    },
    replace: (url: string) => {
      fakes.log.push({ 'router.replace': url });
      return Promise.resolve(true);
    },
    events: { on: () => {}, off: () => {} },
  },
  go(url: string) {
    const parsed = new URL(url, 'http://local.invalid');
    fakes.router.asPath = `${parsed.pathname}${parsed.search}`;
    fakes.router.query = Object.fromEntries(parsed.searchParams.entries());
    fakes.version += 1;
    fakes.listeners.forEach((l) => l());
  },
};

export function resetFakes(scenario: Scenario, look: 'clasico' | 'nuevo' = 'clasico') {
  fakes.scenario = scenario;
  fakes.log = [];
  fakes.held = {};
  fakes.look = look;
  fakes.router.query = { ...(scenario.query ?? {}) };
  const search = new URLSearchParams(fakes.router.query).toString();
  fakes.router.asPath = `/directivo/assessments/dashboard${search ? `?${search}` : ''}`;
}

/** The router hook: renders again when the address changes, as Next's does. */
export function useFakeRouter() {
  React.useSyncExternalStore(
    (l: () => void) => {
      fakes.listeners.add(l);
      return () => fakes.listeners.delete(l);
    },
    () => fakes.version
  );
  return fakes.router;
}

function query(table: string) {
  const ops: unknown[][] = [];
  const answer = () => {
    fakes.log.push({ supabase: table, ops });
    if (table === 'user_roles') return Promise.resolve({ data: fakes.scenario.roles.map((role_type) => ({ role_type })), error: null });
    if (table === 'profiles') return Promise.resolve({ data: { avatar_url: 'https://example.invalid/avatar-inventado.png' }, error: null });
    return Promise.resolve({ data: null, error: null });
  };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order']) {
    q[m] = (...args: unknown[]) => {
      ops.push([m, ...args]);
      return q;
    };
  }
  q.single = () => answer();
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => answer().then(res, rej);
  return q;
}

export const client = {
  auth: {
    getSession: () => {
      fakes.log.push('auth.getSession');
      const s = fakes.scenario.session;
      if (s === 'pending') return new Promise(() => {});
      return Promise.resolve({ data: { session: s ? { user: { id: s } } : null }, error: null });
    },
    signOut: () => {
      fakes.log.push('auth.signOut');
      return Promise.resolve({ error: null });
    },
  },
  from: (table: string) => query(table),
};

export const toast = Object.assign((m: unknown) => fakes.log.push({ toast: m }), {
  success: (m: unknown) => fakes.log.push({ 'toast.success': m }),
  error: (m: unknown) => fakes.log.push({ 'toast.error': m }),
});

export function fakeFetch(url: string) {
  const key = `GET ${url}`;
  fakes.log.push({ fetch: key });
  const s = fakes.scenario;
  let answer: Answer | undefined = s.fetch?.[key];
  if (!answer) {
    if (url.startsWith('/api/school/transversal-context/schools')) answer = { body: { schools: SCHOOLS } };
    else if (url.startsWith('/api/directivo/assessments/school-results')) answer = { body: s.school ?? school() };
    else if (url.startsWith('/api/directivo/assessments/course-results')) answer = { body: courseResults(s.courses ?? COURSES) };
    else answer = { status: 404, body: { error: 'unexpected' } };
  }
  if (answer === 'pending') return new Promise(() => {});
  const make = (a: { status?: number; body?: unknown }) => {
    const status = a.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(a.body) };
  };
  if ('hold' in answer) {
    const a = answer;
    return new Promise((resolve) => {
      fakes.held[a.hold] = () => resolve(make(a));
    });
  }
  return Promise.resolve(make(answer));
}

export async function settle(rounds = 6) {
  for (let i = 0; i < rounds; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/** The frame: draws its children and remembers the props it was given. */
export const frames: Array<Record<string, unknown>> = [];
/** How many times the frame was mounted. */
export const frameMounts = { count: 0 };
export function FakeMainLayout(props: { children?: React.ReactNode } & Record<string, unknown>) {
  frames.push(props);
  React.useEffect(() => {
    frameMounts.count += 1;
  }, []);
  return (
    <div data-marker="MainLayout" data-breadcrumbs={JSON.stringify(props.breadcrumbs)}>
      {props.children}
    </div>
  );
}

export const requests = () => fakes.log.filter((e) => typeof e === 'object' && e !== null && ('fetch' in e || 'supabase' in e));
export const pushes = () => fakes.log.filter((e) => typeof e === 'object' && e !== null && 'router.push' in e);
export const toasts = () =>
  fakes.log.filter((e) => typeof e === 'object' && e !== null && ('toast.error' in e || 'toast.success' in e || 'toast' in e));

// ── Invented data. ──

export const SCHOOLS = [
  { id: 990101, name: 'Colegio Inventado Los Robles' },
  { id: 990102, name: 'Escuela Inventada Río Seco' },
];

export function area(key: string, label: string, avgScore: number, avgLevel: number, count: number) {
  return { area: key, label, avgScore, avgLevel, levelLabel: `nivel-servidor-${avgLevel}`, count };
}

export function school(over: Partial<SchoolResultsData> = {}, areas = AREAS3): SchoolResultsData {
  return {
    success: true,
    school: { id: 990100, name: 'Colegio Inventado Las Lomas' },
    transformationYear: 2,
    unavailableResults: 2,
    expectedLevel: { level: 1, label: 'Incipiente' },
    results: {
      byArea: Object.fromEntries(areas.map((a) => [a.area, a])),
      overall: { avgScore: 61.6, avgLevel: 2.4, levelLabel: 'En Desarrollo', totalInstances: 9, meetsExpectations: true },
    },
    ...over,
  };
}

export const AREAS3 = [
  area('personalizacion', 'Crecimiento', 72.4, 2.6, 4),
  area('aprendizaje', 'Aprendizaje', 48.5, 1.4, 3),
  area('evaluacion', 'Evaluación', 31.2, 3.6, 2),
];

export function course(id: string, summary: Partial<CourseResult['summary']>, byArea: CourseResult['byArea'] = {}, over: Partial<CourseResult> = {}): CourseResult {
  return {
    courseId: id,
    gradeLevel: '1_basico' as CourseResult['gradeLevel'],
    gradeLevelLabel: '1° Básico',
    courseName: `Curso ${id}`,
    generationType: 'GT' as CourseResult['generationType'],
    summary: { completedAssessments: 0, avgScore: 0, avgLevel: 0, avgLevelLabel: 'Por Comenzar', meetsExpectations: false, ...summary },
    byArea,
    ...over,
  };
}

const ba = (key: string, label: string, totalScore: number) => ({ area: key, label, totalScore, level: 0, levelLabel: 'x', completedAt: null });

/**
 * A: scored and meets; B: scored, 95 % but the server says level 1 and «no cumple» (no level from a score);
 * C: only unavailable results; D: no completed registro at all.
 */
export const COURSES: CourseResult[] = [
  course('A', { completedAssessments: 2, avgScore: 70.4, avgLevel: 2.6, avgLevelLabel: 'Avanzado', meetsExpectations: true }, {
    evaluacion: ba('evaluacion', 'Evaluación', 60.2),
    personalizacion: ba('personalizacion', 'Crecimiento', 80.6),
  }),
  course('B', { completedAssessments: 1, avgScore: 95, avgLevel: 1, avgLevelLabel: 'Incipiente', meetsExpectations: false }, {
    aprendizaje: ba('aprendizaje', 'Aprendizaje', 95),
  }, { generationType: 'GI' as CourseResult['generationType'], gradeLevelLabel: '2° Básico' }),
  course('C', { unavailableResults: 2 }),
  course('D', {}),
];

export function courseResults(courses: CourseResult[]): CourseResultsData {
  return { success: true, transformationYear: 2, expectedLevel: { level: 1, label: 'Incipiente' }, courses };
}
