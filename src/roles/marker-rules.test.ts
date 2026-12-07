import { describe, expect, it } from 'vitest';
import { workItemRules } from '../test/role-rules.ts';
import {
  DEFAULT_CONFIG,
  DEFAULT_RULES,
  type WorkflowRules,
  workItemOf,
} from './config.ts';
import { markerAt, markerOf, markersOf } from './markers.ts';

function markerRules(pattern: string): WorkflowRules {
  return { roles: [], workItems: workItemRules({ from: 'marker', pattern }) };
}

describe('marker rules', () => {
  it('lists the marker rule first among the defaults', () => {
    expect(DEFAULT_RULES.workItems.map((rule) => rule.from)).toEqual([
      'marker',
      'description',
      'title',
    ]);
  });

  it('reads the default markers, with and without a role', () => {
    expect(markerOf(DEFAULT_RULES, 'Work item: #88')).toEqual({
      workItem: '88',
      role: 'main',
    });
    expect(markerOf(DEFAULT_RULES, 'Work item: #88 (spec-writer)')).toEqual({
      workItem: '88',
      role: 'spec-writer',
    });
    expect(markerOf(DEFAULT_RULES, 'work item: #12 (Spec-Writer)')).toEqual({
      workItem: '12',
      role: 'spec-writer',
    });
    expect(markerOf(DEFAULT_RULES, 'Work item: #88 (unassigned)')?.role).toBe(
      'main',
    );
    expect(markerOf(DEFAULT_RULES, 'Work item: #88 (main)')?.role).toBe('main');
  });

  it('is not a marker without a positive whole number or a full match', () => {
    for (const line of [
      'Work item: #0',
      'Work item: #99999999999999999999',
      'See Work item: #4',
      'Work item: #4 (spec writer)',
      'Work item: #4.',
    ]) {
      expect(markerOf(DEFAULT_RULES, line)).toBeNull();
    }
  });

  it('is never read by the other sources', () => {
    expect(
      workItemOf(
        { roles: [], workItems: [DEFAULT_RULES.workItems[0]!] },
        { branch: 'Work item: #3', title: 'Work item: #3' },
      ),
    ).toBeNull();
  });

  it('takes the unnamed group as the issue, wherever the role group is', () => {
    const rules = markerRules('^\\[(?<role>[a-z-]+)\\] (?:issue )?#(\\d+)$');
    expect(rules.workItems[0]?.capture).toBe(2);
    expect(markerOf(rules, '[spec-writer] issue #31')).toEqual({
      workItem: '31',
      role: 'spec-writer',
    });
    expect(markerOf(rules, '[x] #(3)')).toBeNull();
  });

  it('reads no marker for a project whose list has no marker rule', () => {
    const rules = {
      roles: [],
      workItems: workItemRules({ from: 'title', pattern: '#(\\d+)' }),
    };
    expect(markerOf(rules, 'Work item: #88')).toBeNull();
  });
});

describe('markersOf', () => {
  const row = (at: string, line: string) => ({
    session_id: 's',
    project: '/work/app',
    at: new Date(at),
    line,
  });

  it('keeps the later of two markers with the same time', () => {
    const markers = markersOf(DEFAULT_CONFIG, [
      row('2026-01-01T10:00:00Z', 'Work item: #1'),
      row('2026-01-01T10:00:00Z', 'Work item: #2 (spec-writer)'),
      row('2026-01-01T10:05:00Z', 'Nothing to see #4'),
      row('2026-01-01T11:00:00Z', 'Work item: #3'),
    ]).get('s');
    expect(markers?.map((marker) => marker.workItem)).toEqual(['2', '3']);
    expect(markerAt(markers, '2026-01-01T09:00:00Z')?.workItem).toBe('2');
    expect(markerAt(markers, '2026-01-01T10:00:00Z')?.workItem).toBe('2');
    expect(markerAt(markers, '2026-01-01T10:30:00Z')?.workItem).toBe('3');
    expect(markerAt(markers, '2026-01-01T12:00:00Z')?.workItem).toBe('3');
    expect(markerAt(undefined, '2026-01-01T12:00:00Z')).toBeUndefined();
  });
});
