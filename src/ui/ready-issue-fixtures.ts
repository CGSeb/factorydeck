import type { IssueDetail, IssueMilestone } from '../git-host/types.ts';
import { githubIssue } from './git-host-fixtures.ts';

export function readyIssue(
  number: number,
  title: string,
  milestones: IssueMilestone[] = [],
  kindLabel = 'spec',
): IssueDetail {
  return {
    ...githubIssue,
    number,
    reference: String(number),
    title,
    url: `https://github.com/example-org/example-app/issues/${String(number)}`,
    labels: [
      { name: kindLabel, color: null },
      { name: 'agent:ready', color: null },
    ],
    requests: [],
    outcome: { stage: 'ready', report: null, reworked: false },
    milestones,
  };
}
