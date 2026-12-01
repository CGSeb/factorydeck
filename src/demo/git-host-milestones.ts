import type { DemoIssue } from './demo-items.ts';

type Row = Record<string, unknown>;

const DAY = 86_400_000;

const GITHUB_MILESTONES = [
  { number: 1, title: '2.0', state: 'closed', dueDaysAgo: 7 },
  { number: 2, title: '2.1', state: 'open', dueDaysAgo: -14 },
];

export function githubMilestoneRows(now: Date): Row[] {
  return GITHUB_MILESTONES.map(({ dueDaysAgo, ...milestone }) => {
    const due = new Date(now.getTime() - dueDaysAgo * DAY);
    return {
      ...milestone,
      due_on: `${due.toISOString().slice(0, 10)}T07:00:00Z`,
    };
  });
}

export function githubIssueMilestone(issue: DemoIssue): Row | null {
  const found = GITHUB_MILESTONES.find(
    (milestone) => milestone.number === issue.milestone,
  );
  return found === undefined
    ? null
    : { number: found.number, title: found.title };
}
