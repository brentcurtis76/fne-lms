// @vitest-environment jsdom
/**
 * Release 8, part 8b: what the type change forced on the editor until the rich editor; since part 8d2 (changed on
 * purpose, the stopgap is replaced) a rich body opens formatted in the rich editor, writable, and a save without
 * a change sends it back unchanged; an old symbol body opens formatted too and is saved in its rich form (T7).
 * Invented data.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const router = { push: vi.fn(), replace: vi.fn(), query: {} as Record<string, string>, asPath: '/' };
vi.mock('next/router', () => ({ useRouter: () => router }));

import { CampaignEditor } from '../../components/correos/CampaignEditor';
import type { CampaignDetail } from '../../components/correos/CampaignFrame';
import type { Block, RichBody } from '../../lib/correos/types';
import { stringToRich } from '../../lib/correos/rich';

const ID = '33333333-3333-4333-8333-333333333333';
const RICH: RichBody = {
  format: 'rich',
  version: 1,
  nodes: [
    { type: 'heading', level: 2, content: [{ type: 'text', text: 'Título' }] },
    { type: 'paragraph', align: 'center', content: [{ type: 'text', text: 'Hola ' }, { type: 'text', text: 'sitio', link: 'https://example.test/a', bold: true }] },
    { type: 'list', items: [[{ type: 'text', text: 'uno' }]] },
  ],
};
const BLOCKS: Block[] = [
  { kind: 'text', title: 'Rico', body: RICH },
  { kind: 'text', body: 'Un **texto** viejo' },
];

function campaignOf(): CampaignDetail {
  return {
    id: ID,
    subject: 'Campaña inventada',
    previewLine: 'Una línea',
    blocks: BLOCKS,
    target_list_ids: [],
    state: 'draft',
    editable: true,
    scheduled_at: null,
    send_started_at: null,
    completed_at: null,
    stopped_at: null,
    cancelled_at: null,
    cancel_reason: null,
    created_at: '2026-11-25T12:00:00Z',
    updated_at: '2026-11-25T12:00:00Z',
  } as CampaignDetail;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a rich body in the editor (part 8d2 replaces 8b\'s read-only stopgap)', () => {
  it('opens rich and old bodies formatted and writable, and saves the rich body unchanged and the old one in rich form', async () => {
    const calls: { method: string; url: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', url: String(url), body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );
    render(<CampaignEditor campaign={campaignOf()} />);
    const [richArea, oldArea] = screen.getAllByTestId('correos-bloque-texto');
    expect(richArea.querySelector('h2')).toHaveTextContent('Título');
    expect(richArea.querySelector('p[style*="center"]')).toHaveTextContent('Hola sitio');
    expect(richArea.querySelector('a strong, strong a, a')).toHaveAttribute('href', 'https://example.test/a');
    expect(richArea.querySelectorAll('li')).toHaveLength(1);
    expect(richArea).toHaveAttribute('contenteditable', 'true');
    expect(oldArea).toHaveTextContent('Un texto viejo');
    expect(oldArea).not.toHaveTextContent('**');
    expect(oldArea.querySelector('strong')).toHaveTextContent('texto');
    expect(oldArea).toHaveAttribute('contenteditable', 'true');

    fireEvent.click(screen.getByTestId('correos-editor-guardar'));
    await screen.findByText('Cambios guardados.');
    const saved = calls.find((call) => call.method === 'PATCH')?.body as { blocks: Block[] };
    expect(saved.blocks).toEqual([BLOCKS[0], { kind: 'text', body: stringToRich('Un **texto** viejo') }]);
  });
});
