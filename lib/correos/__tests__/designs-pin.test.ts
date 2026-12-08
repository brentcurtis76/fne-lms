// @vitest-environment node
/**
 * Release 8, a pin of the starting designs' exact output. `designs-pin-values.ts` beside this file was generated from
 * `lib/correos/designs.ts` at commit 88a19976b (before the file was reshaped for the hours-ledger inventory test)
 * and must not be regenerated to make this test pass: every design must build exactly the same content, so the
 * picker, the editor and the emails draw the same. Invented addresses only.
 */
import { describe, expect, it } from 'vitest';
import { STARTING_DESIGNS, STARTING_DESIGN_KEYS, findStartingDesign } from '../designs';
import type { StartingDesignOptions } from '../designs';
import { DESIGNS_PIN } from './designs-pin-values';

/** One option set with a header picture, three item pictures and trailing slashes; one with no item picture. */
const OPTION_SETS: Record<string, StartingDesignOptions> = {
  'with-pictures': {
    baseUrl: 'https://correo.example.test/sitio//',
    pictures: {
      header: 'https://correo.example.test/p/cabecera.png',
      items: ['https://correo.example.test/p/uno.png', 'https://correo.example.test/p/dos.png', 'https://correo.example.test/p/tres.png'],
    },
  },
  'no-items': {
    baseUrl: 'https://correo.example.test',
    pictures: { header: 'https://correo.example.test/p/cabecera.png', items: [] },
  },
};

interface PinnedDesign {
  key: string;
  name: string;
  description: string;
  hasPictures: boolean;
  builds: Record<string, unknown>;
}

interface Pinned {
  optionSets: Record<string, StartingDesignOptions>;
  keys: string[];
  find: { boletin: string | null; unknown: null; nonString: null };
  designs: PinnedDesign[];
}

const PINNED: Pinned = DESIGNS_PIN;

describe('the starting designs build exactly what they built at 88a19976b', () => {
  it('the pin was made with the option sets this test uses', () => {
    expect(PINNED.optionSets).toEqual(OPTION_SETS);
  });

  it('holds the same designs, in the same order, with the same key, name, description and pictures flag', () => {
    expect(
      STARTING_DESIGNS.map(({ key, name, description, hasPictures }) => ({ key, name, description, hasPictures }))
    ).toEqual(PINNED.designs.map(({ key, name, description, hasPictures }) => ({ key, name, description, hasPictures })));
  });

  for (const pinned of PINNED.designs) {
    for (const label of Object.keys(OPTION_SETS)) {
      it(`«${pinned.name}» with the "${label}" options builds the same content, byte for byte`, () => {
        const design = findStartingDesign(pinned.key);
        expect(design).not.toBeNull();
        expect(JSON.stringify(design?.build(OPTION_SETS[label]), null, 2)).toBe(
          JSON.stringify(pinned.builds[label], null, 2)
        );
      });
    }
  }

  it('keeps the same keys and finds a design only by its key', () => {
    expect(STARTING_DESIGN_KEYS).toEqual(PINNED.keys);
    expect(findStartingDesign('boletin')?.key ?? null).toBe(PINNED.find.boletin);
    expect(findStartingDesign('boletin')).toBe(STARTING_DESIGNS[0]);
    expect(findStartingDesign('noticias')).toBe(PINNED.find.unknown);
    expect(findStartingDesign(3)).toBe(PINNED.find.nonString);
    expect(findStartingDesign(undefined)).toBeNull();
  });
});
