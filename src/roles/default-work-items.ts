import type { WorkItemRule } from './config.ts';
import { markerCapture } from './work-item-pattern.ts';

export const WORK_ITEM_SOURCES = [
  'marker',
  'description',
  'branch',
  'title',
] as const;

export type WorkItemSource = (typeof WORK_ITEM_SOURCES)[number];

export interface StoredWorkItemRule {
  from: WorkItemSource;
  pattern: string;
}

export const DEFAULT_WORK_ITEM_RULES: readonly StoredWorkItemRule[] = [
  {
    from: 'marker',
    pattern:
      '^Work item: (?:#(?=\\d)|(?=[A-Z]))(\\d+|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \\((?<role>[a-z][a-z0-9-]*)\\))?$',
  },
  { from: 'description', pattern: '#(\\d+)' },
  { from: 'title', pattern: '#(\\d+)' },
];

export function compiledWorkItemRule(rule: StoredWorkItemRule): WorkItemRule {
  const pattern = new RegExp(rule.pattern, 'i');
  return rule.from === 'marker'
    ? { from: rule.from, pattern, capture: markerCapture(pattern) }
    : { from: rule.from, pattern };
}
