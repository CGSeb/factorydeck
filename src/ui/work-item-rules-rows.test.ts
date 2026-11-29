import { describe, expect, it } from 'vitest';
import { DEFAULT_WORK_ITEM_RULES } from '../roles/default-work-items.ts';
import { rowsOfRules, rulesOfRowsOf, sameRulesOf } from './rules-rows.ts';
import { WORK_ITEM_RULES_KIND } from './work-item-rules-rows.ts';

const rules = [
  { from: 'branch', pattern: '^feat/(\\d+)' },
  { from: 'title', pattern: '#(\\d+)' },
] as const;

const rows = rowsOfRules(WORK_ITEM_RULES_KIND, rules, (i) => `k${String(i)}`);

describe('work item rule rows', () => {
  it('shows each rule as its source and pattern', () => {
    expect(rows).toEqual([
      { key: 'k0', from: 'branch', pattern: '^feat/(\\d+)' },
      { key: 'k1', from: 'title', pattern: '#(\\d+)' },
    ]);
    expect(rulesOfRowsOf(WORK_ITEM_RULES_KIND, rows)).toEqual(rules);
  });

  it('sends a pattern exactly as typed, an empty one as empty', () => {
    expect(
      rulesOfRowsOf(WORK_ITEM_RULES_KIND, [
        { key: 'a', from: 'marker', pattern: ' #(\\d+) ' },
        { key: 'b', from: 'description', pattern: '' },
      ]),
    ).toEqual([
      { from: 'marker', pattern: ' #(\\d+) ' },
      { from: 'description', pattern: '' },
    ]);
  });

  it('compares rows with the rules by order, source and pattern', () => {
    expect(sameRulesOf(WORK_ITEM_RULES_KIND, rows, rules)).toBe(true);
    expect(
      sameRulesOf(
        WORK_ITEM_RULES_KIND,
        [{ ...rows[0]!, from: 'description' }, rows[1]!],
        rules,
      ),
    ).toBe(false);
    expect(sameRulesOf(WORK_ITEM_RULES_KIND, [rows[1]!, rows[0]!], rules)).toBe(
      false,
    );
  });

  it('adds a description rule with an empty pattern, focusing From', () => {
    expect(WORK_ITEM_RULES_KIND.blank).toEqual({
      from: 'description',
      pattern: '',
    });
    expect(WORK_ITEM_RULES_KIND.firstField).toBe('from');
  });

  it('resets to the default work item rules', () => {
    expect(WORK_ITEM_RULES_KIND.defaults).toBe(DEFAULT_WORK_ITEM_RULES);
  });
});
