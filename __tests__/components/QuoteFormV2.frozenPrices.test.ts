/**
 * F23b (GES-3.18) — the quote editor uses the prices a sent quote was sent with.
 * frozenProgramsOf reads the frozen rows the edit page passes (the full view of
 * GET /api/quotes/[id]); withFrozenPrices lets them win over today's list and
 * keeps a frozen programme that was switched off. A draft changes nothing.
 * Synthetic data only.
 */
import { describe, it, expect } from 'vitest';
import { frozenProgramsOf, withFrozenPrices } from '../../components/quotes/QuoteFormV2';

const LIVE = [
  { id: 'p-1', name: 'Programa Uno', description: 'Uno', price: 1300000, pdf_url: null, display_order: 1 },
  { id: 'p-2', name: 'Programa Dos', description: 'Dos', price: 400000, pdf_url: null, display_order: 3 },
];
const FROZEN = [
  { id: 'p-1', name: 'Programa Uno', description: 'Uno', price: 1000000, pdf_url: null, display_order: 1 },
  { id: 'p-off', name: 'Programa apagado', description: 'Ya no se ofrece', price: 700000, pdf_url: null, display_order: 2 },
];

describe('frozenProgramsOf', () => {
  it('returns the programmes of a quote that is not a draft', () => {
    expect(frozenProgramsOf({ status: 'sent', programs: FROZEN })).toEqual(FROZEN);
    expect(frozenProgramsOf({ status: 'viewed', programs: FROZEN })).toEqual(FROZEN);
  });

  it('returns nothing for a draft, a new quote or a quote without programmes', () => {
    expect(frozenProgramsOf({ status: 'draft', programs: FROZEN })).toEqual([]);
    expect(frozenProgramsOf(undefined)).toEqual([]);
    expect(frozenProgramsOf({ status: 'sent' })).toEqual([]);
  });
});

describe('send-back 1: a frozen programme taken off at an earlier save', () => {
  it('is selectable at its frozen price, even when it is switched off in today\'s list', () => {
    const quote = {
      status: 'sent',
      programs: [FROZEN[0]],
      frozen_programs: [{ id: 'p-gone', name: 'Programa quitado', description: 'Quitado y apagado', price: 650000, pdf_url: null, display_order: 4 }],
    };
    const list = withFrozenPrices(LIVE, frozenProgramsOf(quote));
    expect(list.map((p) => [p.id, p.price])).toEqual([
      ['p-1', 1000000],
      ['p-2', 400000],
      ['p-gone', 650000],
    ]);
  });

  it('wins over today\'s price for an active programme taken off earlier', () => {
    const quote = { status: 'sent', programs: [], frozen_programs: [{ ...LIVE[1], price: 350000 }] };
    expect(withFrozenPrices(LIVE, frozenProgramsOf(quote)).find((p) => p.id === 'p-2')?.price).toBe(350000);
  });

  it('a draft ignores frozen_programs', () => {
    expect(frozenProgramsOf({ status: 'draft', programs: FROZEN, frozen_programs: FROZEN })).toEqual([]);
  });
});

describe('withFrozenPrices', () => {
  it('lets the frozen price win and keeps a switched-off frozen programme, in display order', () => {
    expect(withFrozenPrices(LIVE, FROZEN).map((p) => [p.id, p.price])).toEqual([
      ['p-1', 1000000],
      ['p-off', 700000],
      ['p-2', 400000],
    ]);
  });

  it('leaves today\'s list as it is when there is nothing frozen (a draft)', () => {
    expect(withFrozenPrices(LIVE, [])).toBe(LIVE);
  });
});
