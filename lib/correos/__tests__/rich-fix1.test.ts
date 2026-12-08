// @vitest-environment node
// Release 8, fix round 1. Invented data.
//   - Point 3 (scenario T7): an old string body whose automatic conversion the rich body's limits would refuse is
//     kept as its string (`openTextBody`), at every boundary; one that fits converts as before.
//   - Point 4: a link's ceiling holds for the normalised address that is stored, and what is about to be stored
//     passes the checks itself (a save is refused with the block's message, nothing is stored).
import { describe, expect, it } from 'vitest';
import { cleanBlocks, parseCampaignInput } from '../campaigns';
import { MAX_RICH_CHARACTERS, MAX_RICH_LINK_LENGTH, MAX_RICH_LIST_ITEMS, MAX_RICH_NODES, cleanRichBody, stringToRich } from '../rich';
import { renderEmail } from '../template';
import type { Block, RichBody } from '../types';
import { openTextBody, validateBlocks, validateContent, validateRichBody, validateTextBody } from '../validate';
import { AURORA } from './fixtures';

const paragraphs = (n: number) => Array.from({ length: n }, (_, i) => `Párrafo ${i + 1}.`).join('\n\n');
const bullets = (n: number) => Array.from({ length: n }, (_, i) => `- punto ${i + 1}`).join('\n');
const longLink = (n: number) => `https://example.org/${'ñ'.repeat(n)}`;

describe('point 3: an old string opens formatted only when the rich body would hold it', () => {
  const cases: [string, string, string][] = [
    ['characters', 'a'.repeat(MAX_RICH_CHARACTERS), 'a'.repeat(MAX_RICH_CHARACTERS + 1)],
    ['paragraphs', paragraphs(MAX_RICH_NODES), paragraphs(MAX_RICH_NODES + 1)],
    ['bullets in one list', bullets(MAX_RICH_LIST_ITEMS), bullets(MAX_RICH_LIST_ITEMS + 1)],
    ['a link address (normalised)', `[enlace](${longLink(330)})`, `[enlace](${longLink(331)})`],
  ];

  for (const [what, fits, over] of cases) {
    it(`${what}: at the limit it converts; one over, the string is kept as it is`, () => {
      expect(validateTextBody(fits, null)).toEqual([]);
      expect(validateTextBody(over, null)).toEqual([]);
      // At the limit: the rich body `stringToRich` gives, valid.
      const opened = openTextBody(fits);
      expect(opened).toEqual(stringToRich(fits));
      expect(validateRichBody(opened, null)).toEqual([]);
      // One over: the conversion would be refused, so the old string stays, byte for byte.
      expect(validateRichBody(stringToRich(over), null)).not.toEqual([]);
      expect(openTextBody(over)).toBe(over);
    });
  }

  it('a kept string is saved back unchanged and drawn exactly as the string always was', async () => {
    const over = 'a'.repeat(MAX_RICH_CHARACTERS + 1);
    const blocks: Block[] = [{ kind: 'text', body: openTextBody(over) }];
    const parsed = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks, listIds: [] }, AURORA);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.input.blocks).toEqual([{ kind: 'text', body: over }]);
    const before = await renderEmail(AURORA, { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: over }] });
    const after = await renderEmail(AURORA, { subject: 'Asunto', previewLine: '', blocks: parsed.input.blocks });
    expect(after.html).toBe(before.html);
    expect(after.text).toBe(before.text);
  });

  it('a rich body and an empty string open as before', () => {
    const body: RichBody = { format: 'rich', version: 1, nodes: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] };
    expect(openTextBody(body)).toBe(body);
    expect(openTextBody('')).toEqual(stringToRich(''));
    expect(openTextBody('**hola**')).toEqual(stringToRich('**hola**'));
  });
});

describe('point 4: the link ceiling holds for the address as it is stored', () => {
  const body = (link: string): RichBody => ({ format: 'rich', version: 1, nodes: [{ type: 'paragraph', content: [{ type: 'text', text: 'enlace', link }] }] });

  it('400 «ñ» (420 typed, 2,420 stored) is refused; at exactly the ceiling once normalised it passes', () => {
    const over = longLink(400);
    expect(over.length).toBe(420);
    expect(validateRichBody(body(over), AURORA)).toEqual(['El texto tiene un enlace de más de 2.000 caracteres.']);
    expect(validateRichBody(body(longLink(331)), AURORA)).not.toEqual([]);
    const at = longLink(330);
    expect((cleanRichBody(body(at)).nodes[0] as { content: { link: string }[] }).content[0].link).toHaveLength(MAX_RICH_LINK_LENGTH);
    expect(validateRichBody(body(at), AURORA)).toEqual([]);
    // A typed address over the ceiling is refused as before; one that is not an address too.
    expect(validateRichBody(body(`https://example.org/${'a'.repeat(MAX_RICH_LINK_LENGTH)}`), AURORA)).not.toEqual([]);
    expect(validateRichBody(body('javascript:alert(1)'), AURORA)).toEqual(['El texto tiene un enlace que no empieza con https://, http:// o mailto:.']);
  });

  it('the save refuses it with the block’s message and stores nothing (version A and version B)', () => {
    const blocks: Block[] = [{ kind: 'text', body: body(longLink(400)) }];
    const parsed = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks, listIds: [] }, AURORA);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors?.join(' ')).toMatch(/enlace de más de 2\.000 caracteres/);
    const withB = parseCampaignInput(
      { subject: 'Asunto', previewLine: '', blocks: [{ kind: 'text', body: 'Hola' }], listIds: [], abtestOn: true, subjectB: 'B', previewLineB: '', blocksB: blocks },
      AURORA
    );
    expect(withB.ok).toBe(false);
    if (withB.ok) return;
    expect(withB.errors?.join(' ')).toMatch(/enlace de más de 2\.000 caracteres/);
  });

  it('what a save stores passes the checks itself (links in every place a text body sits)', () => {
    const text = body(longLink(300));
    const blocks: Block[] = [
      { kind: 'text', body: text },
      { kind: 'highlight', body: text },
      { kind: 'columns', left: { text }, right: { button: { label: 'Ir', link: ' https://example.org/ñ ' } } },
      { kind: 'picture', url: ' https://example.org/fotó.png ', description: 'Foto', link: 'https://example.org/ñ' },
    ];
    const parsed = parseCampaignInput({ subject: 'Asunto', previewLine: '', blocks, listIds: [] }, AURORA);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(validateBlocks(parsed.input.blocks, AURORA)).toEqual([]);
    expect(validateContent({ subject: 'Asunto', previewLine: '', blocks: cleanBlocks(parsed.input.blocks) }, AURORA)).toEqual([]);
  });
});
