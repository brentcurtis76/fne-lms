/**
 * Release GC4, part A (redesign, Gestor de Cambio): the invented data and small steps the eight tests of the
 * «Constructor de Registros» list (`pages/admin/assessment-builder/index.tsx`) and create page
 * (`…/create.tsx`) share. The fakes themselves (router, Supabase, fetch, toasts, frame, header, link) are
 * release 3's `__tests__/helpers/gc3bFakes.tsx`, used as they are: the tests mock their modules with them,
 * and this file only builds scenarios for them and writes the browser's question box into their log.
 *
 * Every person, template, grade and address here is invented.
 */
import React from 'react';
import { act, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { FakeHeader, fx, log, type Answer, type Row, type Scenario } from './gc3bFakes';

export const ADMIN_ID = 'admin-inventado-gc4a';

export const RULES = [
  { area: 'personalizacion', target: 'course_docente' },
  { area: 'aprendizaje', target: 'course_docente' },
  { area: 'evaluacion', target: 'course_docente' },
  { area: 'trabajo_docente', target: 'course_docente' },
  { area: 'familias', target: 'course_docente' },
  { area: 'liderazgo', target: 'school_responsible' },
  { area: 'proposito', target: 'school_responsible' },
];

export const GRADES = [
  { id: 901, name: 'Kínder Inventado', sort_order: 1, is_always_gt: true },
  { id: 902, name: 'Primero Inventado', sort_order: 2, is_always_gt: false },
];

const base = {
  version: '1.0',
  scoring_config: {},
  created_at: '2026-10-01T12:00:00Z',
  updated_at: '2026-11-02T12:00:00Z',
};

/** A draft with a grade (not GT) and a description. */
export const T_DRAFT = {
  ...base,
  id: 'tpl-borrador',
  area: 'evaluacion',
  name: 'EVA_Primero_Inventado_2026_V1',
  description: 'Plantilla inventada para las pruebas',
  status: 'draft',
  grade_id: 902,
  grade: GRADES[1],
  is_archived: false,
};

/** A published template with a GT grade. */
export const T_PUB = {
  ...base,
  id: 'tpl-publicado',
  area: 'personalizacion',
  version: '2.1',
  name: 'CRE_Kinder_Inventado_2026_V1',
  status: 'published',
  grade_id: 901,
  grade: GRADES[0],
  is_archived: false,
  updated_at: '2026-11-20T12:00:00Z',
};

/** A published template of a school-level vía: no grade. */
export const T_LID = {
  ...base,
  id: 'tpl-liderazgo',
  area: 'liderazgo',
  name: 'LID_Inventado_2026_V1',
  status: 'published',
  grade_id: null,
  grade: null,
  is_archived: false,
};

/** An archived template. */
export const T_OLD = {
  ...base,
  id: 'tpl-archivado',
  area: 'personalizacion',
  name: 'CRE_Viejo_Inventado_2025_V1',
  status: 'published',
  grade_id: 901,
  grade: GRADES[0],
  is_archived: true,
  updated_at: '2025-12-15T12:00:00Z',
};

export const COUNTS = { instances: 3, responses: 12, snapshots: 2, modules: 4 };

export function session(id = ADMIN_ID) {
  return { user: { id }, access_token: 'synthetic-token-gc4a' };
}

interface Common {
  session?: any | null | 'pending';
  roles?: string[];
  rules?: Row;
  fetch?: (key: string, init: Record<string, unknown> | undefined) => Answer | undefined;
}

function tableAnswer(roles: string[], rules: Row) {
  return (table: string): Row => {
    if (table === 'profiles') return { data: { avatar_url: null } };
    if (table === 'user_roles') return { data: roles.map((role_type) => ({ role_type })) };
    if (table === 'ab_via_assignment_rules') return rules;
    return { data: null };
  };
}

const API = '/api/admin/assessment-builder';

/** The list page: active and archived templates, grades, and the answers of every write. */
export function listaScenario(
  opts: Common & { active?: unknown[]; archived?: unknown[]; templates?: Answer; deleteProbe?: Answer } = {}
): Scenario {
  const roles = opts.roles ?? ['admin'];
  const active = opts.active ?? [T_DRAFT, T_PUB, T_LID];
  const archived = opts.archived ?? [T_OLD];
  return {
    session: opts.session === undefined ? session() : opts.session,
    pathname: '/admin/assessment-builder',
    table: tableAnswer(roles, opts.rules ?? { data: RULES }),
    fetch: (key, init) => {
      const own = opts.fetch?.(key, init);
      if (own !== undefined) return own;
      if (key === `GET ${API}/grades`) return { body: { grades: GRADES } };
      if (key.startsWith(`GET ${API}/templates?`)) {
        if (opts.templates) return opts.templates;
        return { body: { templates: key.includes('archived=true') ? archived : active } };
      }
      if (key === `DELETE ${API}/templates/${T_OLD.id}`) {
        return opts.deleteProbe ?? { body: { requiresConfirmation: true, counts: COUNTS } };
      }
      if (key.startsWith(`DELETE ${API}/templates/`)) return { body: { success: true } };
      if (key.startsWith(`POST ${API}/templates/`) && key.endsWith('/duplicate')) {
        return { body: { template: { id: 'tpl-copia' }, stats: { modules: 2, indicators: 5, expectations: 3 } } };
      }
      if (key.startsWith(`POST ${API}/templates/`)) return { body: { success: true } };
      return { status: 404, body: {} };
    },
  };
}

/** The create page: grades, the count behind the suggested name, the POST. */
export function crearScenario(
  opts: Common & { grades?: Answer; count?: number | 'pending'; post?: Answer } = {}
): Scenario {
  const roles = opts.roles ?? ['admin'];
  return {
    session: opts.session === undefined ? session() : opts.session,
    pathname: '/admin/assessment-builder/create',
    table: tableAnswer(roles, opts.rules ?? { data: RULES }),
    fetch: (key, init) => {
      const own = opts.fetch?.(key, init);
      if (own !== undefined) return own;
      if (key === `GET ${API}/grades`) return opts.grades ?? { body: { grades: GRADES } };
      if (key.startsWith(`GET ${API}/templates?`)) {
        if (opts.count === 'pending') return 'pending';
        return { body: { count: opts.count ?? 2 } };
      }
      if (key === `POST ${API}/templates`) return opts.post ?? { body: { template: { id: 'tpl-nuevo' } } };
      return { status: 404, body: {} };
    },
  };
}

/**
 * The browser's question box (`window.confirm`): each call is written into the fakes' log with its exact
 * words and answered from `answers` in turn (then «no»). Returns the spy.
 */
export function stubConfirm(answers: boolean[] = []) {
  const queue = [...answers];
  const spy = vi.fn((question?: string) => {
    log({ 'window.confirm': question });
    return queue.length > 0 ? (queue.shift() as boolean) : false;
  });
  vi.stubGlobal('confirm', spy);
  return spy;
}

/**
 * Today's header (`ResponsiveFunctionalPageHeader`) as release 3's marker, plus a bare input that types into
 * the page's search (`onSearchChange`), so a test can search in today's look.
 */
export function SearchingHeader(props: any) {
  return (
    <>
      <FakeHeader {...props} />
      {props.onSearchChange && (
        <input data-fake="search" value={props.searchValue ?? ''} onChange={(e) => props.onSearchChange(e.target.value)} />
      )}
    </>
  );
}

/** Lets every pending promise and effect run (as gc3bFakes' `settle`). */
export async function flush(rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** The row of the list that holds a template's name. */
export function rowOf(root: ParentNode, name: string): HTMLElement {
  const rows = Array.from(root.querySelectorAll('tr'));
  const row = rows.find((tr) => tr.textContent?.includes(name));
  if (!row) throw new Error(`No row holds «${name}»`);
  return row as HTMLElement;
}

/** Clicks the action with this `title` in the row of this template, then lets everything settle. */
export async function clickAction(root: ParentNode, name: string, title: string) {
  const button = rowOf(root, name).querySelector(`[title="${title}"]`);
  if (!button) throw new Error(`No «${title}» in the row of «${name}»`);
  fireEvent.click(button);
  await flush();
}

/** Clicks the button whose whole text is `text` (inside `root`). */
export async function clickText(root: ParentNode, text: string) {
  const button = Array.from(root.querySelectorAll('button, a')).find((el) => el.textContent?.trim() === text);
  if (!button) throw new Error(`No button «${text}»`);
  fireEvent.click(button);
  await flush();
}

/** The log entries that are requests, the questions asked, pushes and toasts (everything but body reads). */
export function actsText(): string {
  return fx.log
    .filter((entry) => !(typeof entry === 'string' && entry.startsWith('body read')))
    .map((entry) => (typeof entry === 'string' ? entry : JSON.stringify(entry)))
    .join('\n');
}
