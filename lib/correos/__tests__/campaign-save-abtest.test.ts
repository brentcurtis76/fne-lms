// @vitest-environment node
/**
 * `saveCampaign` and the A/B test of a scheduled campaign (release 4): a save that would turn the A/B test on for
 * a scheduled campaign whose stored A/B is off is refused (409) and nothing changes; every other save of a draft
 * or a scheduled campaign behaves as before. The refusal is a condition of the update itself, so the tests use a
 * small in-memory table that applies the update's whole filter (eq, in and the `.or()` text) in one step.
 * Invented campaigns only; no network.
 */
import { describe, expect, it } from 'vitest';
import { CAMPAIGN_MESSAGES, saveCampaign, type CampaignInput } from '../campaigns';
import type { Block } from '../types';

type Row = Record<string, any>;
type Filter = (row: Row) => boolean;

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';
const BLOCKS: Block[] = [{ kind: 'text', title: 'Hola A', body: 'El texto **A** inventado.' }];
const BLOCKS_B: Block[] = [{ kind: 'text', title: 'Hola B', body: 'El texto **B** inventado.' }];

const BASE_ROW: Row = {
  id: CAMPAIGN_ID,
  subject: 'Asunto A inventado',
  preheader: 'Línea A',
  content: { blocks: BLOCKS },
  state: 'draft',
  target_list_ids: [LIST_ID],
  abtest_on: false,
  subject_b: null,
  preheader_b: null,
  content_b: null,
  abtest_share: 10,
  abtest_wait_hours: 4,
};
const AB_STORED: Row = { abtest_on: true, subject_b: 'Asunto B guardado', preheader_b: 'Línea B', content_b: null, abtest_share: 15, abtest_wait_hours: 6 };

const CONTENT: CampaignInput = { subject: 'Asunto A nuevo', previewLine: 'Línea A nueva', blocks: BLOCKS, listIds: [LIST_ID] };
const AB_ON: CampaignInput = { ...CONTENT, abtestOn: true, subjectB: 'Asunto B nuevo', previewLineB: 'Línea B nueva', blocksB: BLOCKS_B, abtestShare: 20, abtestWaitHours: 8 };

/** One condition of a PostgREST `.or()` text, as the kit writes it (`column.eq.value` or `column.is.true|false|null`). */
function orCondition(part: string): Filter {
  const [column, operator, ...rest] = part.split('.');
  const value = rest.join('.');
  if (operator === 'eq') return (row) => String(row[column]) === value;
  if (operator === 'is') {
    const wanted = value === 'true' ? true : value === 'false' ? false : value === 'null' ? null : undefined;
    if (wanted === undefined) throw new Error(`unsupported is value ${value}`);
    return (row) => (wanted === null ? row[column] == null : row[column] === wanted);
  }
  throw new Error(`unsupported or operator ${operator}`);
}

/**
 * The campaigns table and the lists table in memory. `afterUpdate` runs once, right after an update was applied
 * (or matched nothing): it stands for another tab or admin acting between the save and its re-read.
 */
function campaignTable(start: Row, afterUpdate?: (row: Row) => void) {
  const row: Row = { ...start };
  const updates: { patch: Row; matched: number }[] = [];
  function builder(table: string) {
    let kind: 'select' | 'update' = 'select';
    let patch: Row = {};
    const filters: Filter[] = [];
    const run = () => {
      if (table === 'email_lists') return { data: [{ id: LIST_ID, archived_at: null }], error: null };
      if (table !== 'email_campaigns') throw new Error(`unexpected table ${table}`);
      const matches = filters.every((filter) => filter(row));
      if (kind === 'update') {
        if (matches) Object.assign(row, patch);
        updates.push({ patch, matched: matches ? 1 : 0 });
        afterUpdate?.(row);
        return { data: matches ? [{ id: row.id }] : [], error: null };
      }
      return { data: matches ? [{ ...row }] : [], error: null };
    };
    const chain: any = {
      select: () => chain,
      update(values: Row) {
        kind = 'update';
        patch = values;
        return chain;
      },
      eq(column: string, value: unknown) {
        filters.push((r) => r[column] === value);
        return chain;
      },
      in(column: string, values: unknown[]) {
        filters.push((r) => values.includes(r[column]));
        return chain;
      },
      or(text: string) {
        const any = text.split(',').map(orCondition);
        filters.push((r) => any.some((condition) => condition(r)));
        return chain;
      },
      maybeSingle: () =>
        Promise.resolve().then(() => {
          const result = run();
          return { data: (result.data as Row[])[0] ?? null, error: null };
        }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  return { client: { from: (table: string) => builder(table) } as any, row, updates };
}

describe('a scheduled campaign without A/B cannot get one from a save', () => {
  it('scheduled + stored off + input on: refused with 409 and the plain sentence; the row is unchanged', async () => {
    const start = { ...BASE_ROW, state: 'scheduled' };
    const table = campaignTable(start);
    const result = await saveCampaign(table.client, CAMPAIGN_ID, AB_ON);
    expect(result).toEqual({ ok: false, status: 409, message: CAMPAIGN_MESSAGES.abtestScheduledNoAdd, code: 'abtest_scheduled' });
    expect(CAMPAIGN_MESSAGES.abtestScheduledNoAdd).toBe('Esta campaña ya está programada. Para agregar una prueba A/B, cancela primero la programación.');
    expect(table.row).toEqual(start);
    expect(table.updates).toEqual([{ patch: expect.objectContaining({ abtest_on: true }), matched: 0 }]);
  });

  it('the refusal is the update\'s own condition: scheduled between loading and saving, the save matches nothing', async () => {
    // The page loaded a draft; another tab scheduled it; then the save arrives. Then, before the re-read, the
    // schedule is cancelled again: the refusal still holds (the update itself matched nothing) and nothing changed.
    const start = { ...BASE_ROW, state: 'scheduled' };
    const table = campaignTable(start, (row) => {
      row.state = 'draft';
    });
    const result = await saveCampaign(table.client, CAMPAIGN_ID, AB_ON);
    expect(result).toMatchObject({ ok: false, status: 409, message: CAMPAIGN_MESSAGES.abtestScheduledNoAdd });
    expect(table.row).toEqual({ ...start, state: 'draft' });
  });

  it('scheduled + stored on + input on with other B fields: saved', async () => {
    const table = campaignTable({ ...BASE_ROW, ...AB_STORED, state: 'scheduled' });
    expect(await saveCampaign(table.client, CAMPAIGN_ID, AB_ON)).toEqual({ ok: true });
    expect(table.row).toMatchObject({
      state: 'scheduled',
      subject: 'Asunto A nuevo',
      abtest_on: true,
      subject_b: 'Asunto B nuevo',
      preheader_b: 'Línea B nueva',
      content_b: { blocks: BLOCKS_B },
      abtest_share: 20,
      abtest_wait_hours: 8,
    });
  });

  it('scheduled + stored on + input off: saved, every B field cleared', async () => {
    const table = campaignTable({ ...BASE_ROW, ...AB_STORED, state: 'scheduled' });
    expect(await saveCampaign(table.client, CAMPAIGN_ID, { ...CONTENT, abtestOn: false })).toEqual({ ok: true });
    expect(table.row).toMatchObject({ state: 'scheduled', abtest_on: false, subject_b: null, preheader_b: null, content_b: null, abtest_share: 10, abtest_wait_hours: 4 });
  });

  it('scheduled + no A/B either side: the content is saved as before', async () => {
    const table = campaignTable({ ...BASE_ROW, state: 'scheduled' });
    expect(await saveCampaign(table.client, CAMPAIGN_ID, CONTENT)).toEqual({ ok: true });
    expect(table.row).toMatchObject({ state: 'scheduled', subject: 'Asunto A nuevo', preheader: 'Línea A nueva', abtest_on: false });
  });

  it('draft + input on: saved', async () => {
    const table = campaignTable({ ...BASE_ROW });
    expect(await saveCampaign(table.client, CAMPAIGN_ID, AB_ON)).toEqual({ ok: true });
    expect(table.row).toMatchObject({ state: 'draft', abtest_on: true, subject_b: 'Asunto B nuevo', abtest_share: 20, abtest_wait_hours: 8 });
  });

  it('a campaign that has started keeps its own refusals (not the scheduled sentence)', async () => {
    for (const state of ['sending', 'sent', 'stopped']) {
      const start = { ...BASE_ROW, state };
      const table = campaignTable(start);
      expect(await saveCampaign(table.client, CAMPAIGN_ID, AB_ON)).toMatchObject({ ok: false, status: 409, message: CAMPAIGN_MESSAGES.abtestLocked });
      expect(table.row).toEqual(start);
    }
  });
});
