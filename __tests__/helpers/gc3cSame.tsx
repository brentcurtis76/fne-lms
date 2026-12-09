/**
 * The same-requests cases of release GC3, part C (gc3.md Part 3, `X.sameRequests`): one flow of actions, run once
 * on today's look and once on the new one, must leave the SAME ordered log (`gc3cFakes.tsx`: session, Supabase,
 * fetch with method and body, body reads, router, storage, toasts, the page's error lines); and a look that changes
 * after the page has settled asks nothing again and keeps the frame mounted. The calling file mocks the look with
 * `useFakeLook` and the rest with `gc3cFakes.tsx`. The frame's own reads never happen (the frame is a marker): they
 * are the frame's, named apart (D7).
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { g, reset, setLook, settle, type Scenario } from './gc3cFakes';

export interface Flow {
  name: string;
  scenario: () => Scenario;
  /** The actions after the page has settled; they find things by today's texts and titles, present in both views. */
  act?: () => Promise<void>;
  /** In place of the suite's `prepare` for this flow (its own storage). */
  prepare?: () => void;
}

export interface SameSuite {
  Page: React.ComponentType;
  route: { pathname: string; query?: Record<string, string> };
  prepare?: () => void;
  flows: Flow[];
}

export const byText = (text: string, selector = 'button, a') =>
  [...document.querySelectorAll(selector)].find((b) => b.textContent?.trim() === text) as HTMLElement | undefined;
export const byTitle = (title: string, n = 0) => document.querySelectorAll(`[title="${title}"]`)[n] as HTMLElement | undefined;
export async function click(el: Element | null | undefined) {
  if (!el) throw new Error('nothing to click');
  fireEvent.click(el);
  await settle();
}
export async function change(el: Element | null | undefined, value: string) {
  if (!el) throw new Error('nothing to change');
  fireEvent.change(el, { target: { value } });
  await settle();
}

export function sameRequestsSuite({ Page, route, prepare, flows }: SameSuite) {
  async function run(flow: Flow, look: 'clasico' | 'nuevo'): Promise<unknown[]> {
    cleanup();
    reset(flow.scenario(), route);
    (flow.prepare ?? prepare)?.();
    g.look = look;
    render(<Page />);
    await settle();
    await flow.act?.();
    await settle();
    return [...g.log];
  }

  for (const flow of flows) {
    it(`${flow.name}: the same log in both looks`, async () => {
      const clasico = await run(flow, 'clasico');
      const nuevo = await run(flow, 'nuevo');
      expect(clasico.length).toBeGreaterThan(0);
      expect(nuevo).toEqual(clasico);
    });
  }

  it('a late look (today’s, then the new one, then today’s again): nothing asked again, the frame mounted once', async () => {
    cleanup();
    reset(flows[0].scenario(), route);
    (flows[0].prepare ?? prepare)?.();
    render(<Page />);
    await settle();
    const before = JSON.stringify(g.log);
    const mounts = g.layoutMounts;
    await setLook('nuevo');
    await settle();
    await setLook('clasico');
    await settle();
    expect(JSON.stringify(g.log)).toBe(before);
    expect(g.layoutMounts).toBe(mounts);
  });
}
