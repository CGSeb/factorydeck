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

const MARKER_RULE: StoredWorkItemRule = {
  from: 'marker',
  pattern:
    '^Work item: (?:#(?=\\d)|(?=[A-Z]))(\\d+|[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8})(?: \\((?<role>[a-z][a-z0-9-]*)\\))?$',
};

export const GIT_HOST_PATTERN = '#(\\d+)';

export function threadPattern(team: string | null): string {
  if (team === null) return GIT_HOST_PATTERN;
  return `(?:#(?=\\d)|\\b(?=${team}-))(\\d+|${team}-[1-9][0-9]{0,8}(?![0-9]))`;
}

export function defaultWorkItemRules(
  team: string | null,
): StoredWorkItemRule[] {
  const pattern = threadPattern(team);
  return [
    { ...MARKER_RULE },
    { from: 'description', pattern },
    { from: 'title', pattern },
  ];
}

export const DEFAULT_WORK_ITEM_RULES: readonly StoredWorkItemRule[] =
  defaultWorkItemRules(null);

export function compiledWorkItemRule(rule: StoredWorkItemRule): WorkItemRule {
  const pattern = new RegExp(rule.pattern, 'i');
  return rule.from === 'marker'
    ? { from: rule.from, pattern, capture: markerCapture(pattern) }
    : { from: rule.from, pattern };
}
