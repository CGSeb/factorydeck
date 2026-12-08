import { describe, expect, it } from 'vitest';
import { defaultWorkItemRules } from '../roles/default-work-items.ts';
import {
  rowsOfRules,
  rowsWithNewDefaults,
  sameRuleListsOf,
} from './rules-rows.ts';
import { WORK_ITEM_RULES_KIND } from './work-item-rules-rows.ts';

const gitHost = defaultWorkItemRules(null);
const eng = defaultWorkItemRules('ENG');

describe('rows after the defaults change', () => {
  it('moves each row still equal to an old default to the new one, keeping its key', () => {
    const rows = rowsOfRules(
      WORK_ITEM_RULES_KIND,
      [
        { from: 'branch', pattern: '^feat/(\\d+)' },
        ...gitHost,
        { from: 'branch', pattern: '#(\\d+)' },
      ],
      (i) => `k${String(i)}`,
    );
    expect(
      rowsWithNewDefaults(WORK_ITEM_RULES_KIND, rows, gitHost, eng),
    ).toEqual([
      { key: 'k0', from: 'branch', pattern: '^feat/(\\d+)' },
      ...eng.map((rule, i) => ({ key: `k${String(i + 1)}`, ...rule })),
      { key: 'k4', from: 'branch', pattern: '#(\\d+)' },
    ]);
  });

  it('keeps the rows when the two default lists do not line up', () => {
    const rows = rowsOfRules(WORK_ITEM_RULES_KIND, gitHost, String);
    expect(
      rowsWithNewDefaults(WORK_ITEM_RULES_KIND, rows, gitHost, eng.slice(1)),
    ).toEqual(rows);
  });

  it('compares two default lists by order, source and pattern', () => {
    expect(
      sameRuleListsOf(WORK_ITEM_RULES_KIND, eng, defaultWorkItemRules('ENG')),
    ).toBe(true);
    expect(sameRuleListsOf(WORK_ITEM_RULES_KIND, eng, gitHost)).toBe(false);
    expect(sameRuleListsOf(WORK_ITEM_RULES_KIND, eng, eng.slice(1))).toBe(
      false,
    );
  });
});
