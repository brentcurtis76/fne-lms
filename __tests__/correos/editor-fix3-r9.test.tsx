// @vitest-environment jsdom
/**
 * Release 9, fix 3. Invented data only; every route is a fake `fetch`.
 *
 * 1. A refused colour that leaves the editor at once (fix 2) and leaves the body as it was gives out no change.
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { editorBrand } from '../../components/correos/editor-brand';
import { RichTextEditor } from '../../components/correos/RichTextEditor';
import { generaBrand } from '../../lib/correos-host/brand';
import type { RichBody, RichInline, RichNode, TextBody } from '../../lib/correos/types';

const BRAND = generaBrand('https://example.test');
const EDITOR_BRAND = editorBrand(BRAND);

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const p = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const text = (value: string, marks: Record<string, unknown> = {}): RichInline => ({ type: 'text', text: value, ...marks }) as RichInline;

type EditorLike = {
  commands: {
    setTextSelection: (range: unknown) => boolean;
    setMark: (name: string, attrs: unknown) => boolean;
    insertContent: (content: unknown) => boolean;
  };
};
const editorOf = (element: HTMLElement) => {
  const editor = (element as unknown as { editor?: EditorLike }).editor;
  if (!editor) throw new Error('not a rich text editor');
  return editor;
};

// ProseMirror asks the layout for rectangles that jsdom does not draw.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) };
  const list = Object.assign([rect], { item: () => rect });
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Range.prototype.getClientRects = () => list as unknown as DOMRectList;
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('1 (release 9, fix 3): a refused colour that leaves the body as it was gives out no change', () => {
  it('white on a white block: stripped at once and no onChange; an allowed colour and typing still give one each', () => {
    const changes: TextBody[] = [];
    render(
      <RichTextEditor
        value={rich(p(text('Hola mundo')))}
        onChange={(body) => changes.push(body)}
        brand={EDITOR_BRAND}
        background="blanco"
        label="Texto"
        testId="correos-bloque-texto"
      />
    );
    const surface = screen.getByTestId('correos-bloque-texto');
    const editor = editorOf(surface);

    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'blanco' });
    });
    expect(surface.querySelector('[data-correos-color]')).toBeNull();
    expect(changes).toEqual([]);

    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
      editor.commands.setMark('paletteColor', { key: 'azul' });
    });
    expect(changes).toEqual([rich(p(text('Hola', { color: 'azul' }), text(' mundo')))]);

    act(() => {
      editor.commands.setTextSelection(11);
      editor.commands.insertContent('!');
    });
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual(rich(p(text('Hola', { color: 'azul' }), text(' mundo!'))));
  });
});
