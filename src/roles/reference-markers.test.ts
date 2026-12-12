import { describe, expect, it } from 'vitest';
import { workItemRules } from '../test/role-rules.ts';
import { DEFAULT_RULES, workItemOf } from './config.ts';
import { DEFAULT_WORK_ITEM_RULES } from './default-work-items.ts';
import { markerOf } from './markers.ts';
import { workItemRuleFields } from './rule-fields.ts';

describe('the default marker rule', () => {
  it('reads a number or a key reference', () => {
    expect(markerOf(DEFAULT_RULES, 'Work item: #12')).toEqual({
      workItem: '12',
      role: 'main',
    });
    expect(markerOf(DEFAULT_RULES, 'Work item: ENG-123 (builder)')).toEqual({
      workItem: 'ENG-123',
      role: 'builder',
    });
    expect(markerOf(DEFAULT_RULES, 'Work item: UTF-8')).toEqual({
      workItem: 'UTF-8',
      role: 'main',
    });
  });

  it('reads no lowercase key, no bare number and no key after #', () => {
    for (const line of [
      'Work item: eng-12',
      'Work item: 12',
      'Work item: #ENG-1',
      'Work item: #012',
      'Work item: #2147483648',
      'Work item: ENG-0',
    ]) {
      expect(markerOf(DEFAULT_RULES, line)).toBeNull();
    }
  });

  it('cannot be added by a project, while the built-in description and title rules pass the rule check', () => {
    const [marker, ...others] = DEFAULT_WORK_ITEM_RULES;
    expect(
      workItemRuleFields({ rules: others.map((rule) => ({ ...rule })) }),
    ).toEqual({ ok: true, rules: others });
    expect(workItemRuleFields({ rules: [{ ...marker }] })).toEqual({
      ok: false,
      error: 'Use description, branch or title',
      field: 'from',
      rule: 0,
    });
  });
});

describe('work items as references', () => {
  it('reads no key in a title or a description by default', () => {
    expect(
      workItemOf(DEFAULT_RULES, {
        description: 'Build ENG-123',
        branch: 'eng-123-export',
        title: 'Work on ENG-123',
      }),
    ).toBeNull();
    expect(
      workItemOf(DEFAULT_RULES, { branch: '', title: 'Work on #12' }),
    ).toBe('12');
  });

  it('reads a key with a rule a manager adds', () => {
    const rules = {
      roles: [],
      workItems: workItemRules({ from: 'title', pattern: '(ENG-\\d+)' }),
    };
    expect(workItemOf(rules, { branch: '', title: 'Fix ENG-123' })).toBe(
      'ENG-123',
    );
  });

  it('keeps a capture only when it is a reference as it is', () => {
    const rules = {
      roles: [],
      workItems: workItemRules(
        { from: 'title', pattern: '(ENG-\\d+)' },
        { from: 'branch', pattern: '^[a-z]+/(\\d+)-' },
      ),
    };
    expect(workItemOf(rules, { branch: '', title: 'Fix eng-12' })).toBeNull();
    expect(workItemOf(rules, { branch: 'feat/012-x', title: '' })).toBeNull();
    expect(
      workItemOf(rules, { branch: 'feat/2147483648-x', title: '' }),
    ).toBeNull();
    expect(workItemOf(rules, { branch: 'feat/2147483647-x', title: '' })).toBe(
      '2147483647',
    );
  });
});
