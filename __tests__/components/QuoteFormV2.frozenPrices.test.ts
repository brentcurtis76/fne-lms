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
