import type { DemoIssue } from './demo-items.ts';

type Row = Record<string, unknown>;

const GITHUB_ASSIGNEES: Partial<Record<number, Row[]>> = {
  12: [{ login: 'ada-dev', name: 'Ada Example' }],
  13: [
    { login: 'ada-dev', name: 'Ada Example' },
    { login: 'bob', name: null },
    { login: 'Cyd', name: 'cyd' },
    { login: 'dee', name: 'Dee Sample' },
    { login: 'eve', name: '' },
  ],
  14: [
    { login: 'bob', name: 'Bob Sample' },
    { login: 'dee', name: '' },
  ],
};

export function githubIssueAssignees(issue: DemoIssue): Row[] {
  return GITHUB_ASSIGNEES[issue.number] ?? [];
}
