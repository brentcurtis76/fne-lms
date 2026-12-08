/**
 * Release 9, part 9c: the leftovers of release 8 in the drawing of the email (scenarios L6 and L7). Invented
 * brands and content only.
 */
import { describe, expect, it } from 'vitest';
import { contrastRatio, dividerColor, MIN_RULE_CONTRAST } from '../contrast';
import { renderEmail } from '../template';
import { AURORA, BOREAL } from './fixtures';

describe('L6: the divider block’s line stands out on the sheet', () => {
  it('both test brands get a line of 3 to 1 or better, from their own colours (the host’s brand: __tests__/correos/leftovers-r9)', () => {
    for (const brand of [AURORA, BOREAL]) {
      const line = dividerColor(brand);
      expect(contrastRatio(line, brand.sheetBackgroundColor), brand.name).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
      expect([brand.ruleColor, brand.mutedTextColor, brand.textColor]).toContain(line);
    }
  });

  it('keeps the rule colour when it already stands out; else the quieter text colour; else the text colour', () => {
    const base = { sheetBackgroundColor: '#ffffff', textColor: '#111111' };
    expect(dividerColor({ ...base, ruleColor: '#767676', mutedTextColor: '#555555' })).toBe('#767676');
    expect(dividerColor({ ...base, ruleColor: '#eeeeee', mutedTextColor: '#555555' })).toBe('#555555');
    expect(dividerColor({ ...base, ruleColor: '#eeeeee', mutedTextColor: '#dddddd' })).toBe('#111111');
  });

  it('the line is a mid colour, so it is still seen when a mail program darkens the sheet', () => {
    const line = dividerColor(AURORA);
    expect(contrastRatio(line, '#121212')).toBeGreaterThanOrEqual(MIN_RULE_CONTRAST);
  });

  it('the footer’s border keeps the brand’s rule colour', async () => {
    const brand = AURORA;
    const { html } = await renderEmail(brand, { subject: 'Asunto inventado', previewLine: '', blocks: [{ kind: 'divider' }, { kind: 'text', body: 'Hola.' }] });
    expect(html).toContain(`border-top:1px solid ${brand.ruleColor}`);
    expect(html).toContain(`bgcolor="${dividerColor(brand)}"`);
  });
});
