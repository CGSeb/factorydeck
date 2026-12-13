import type { projectIssue } from '../db/schema.ts';
import { type StageLabels, issueOutcome } from './outcome.ts';
import { type RequestRow, outcomeRequest } from './outcome-request.ts';
import type { IssueOutcome, IssueState } from './types.ts';

export type IssueRow = typeof projectIssue.$inferSelect;

export function issueState(value: string): IssueState {
  return value === 'closed' ? 'closed' : 'open';
}

export function outcomeOf(
  issue: IssueRow,
  requests: RequestRow[],
  state: { stageLabels: StageLabels | null; autoMerge: boolean | null },
): IssueOutcome {
  return issueOutcome(
    {
      state: issueState(issue.state),
      labels: issue.labels.map((label) => label.name),
      reopened: issue.reopened,
      needsSpec: issue.needsSpec,
    },
    requests.map(outcomeRequest),
    { labels: state.stageLabels, autoMerge: state.autoMerge },
  );
}
