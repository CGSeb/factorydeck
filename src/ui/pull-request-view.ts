import type { FeatureDetail } from '../features/types.ts';
import type { MergeMethod } from '../git-host/pull-request-host.ts';
import type { ChecksSummary } from '../git-host/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { LivePullRequestView } from './pull-request-api.ts';

export const PULL_REQUEST_ID = 'pull-request';
export const PULL_REQUEST_HEADING = 'Pull request';
export const LOADING_PULL_REQUEST = 'Loading the pull request…';
export const READ_FAILED = 'Could not read the pull request:';
export const RELOAD = 'Reload';
export const NO_LONGER_OPEN =
  'The pull request is no longer open. The issue updates at the next collection.';
export const CONFLICTS = 'Conflicts with the base';
export const MERGE = 'Merge';
export const MERGING = 'Merging…';
export const CANCEL = 'Cancel';
export const MERGE_DELETES_BRANCH = 'The branch is deleted after the merge.';
export const MERGED = 'Merged. The issue updates at the next collection.';
export const ASK_FOR_CHANGES = 'Ask for changes';
export const WHAT_SHOULD_CHANGE = 'What should change?';
export const SEND = 'Send';
export const SENDING = 'Sending…';
export const CHANGES_POSTED =
  'Comment posted. A job will address it on the pull request.';
export const OPEN_THE_JOB = 'Open the job';
export const SEE_YOUR_COMMENT = 'See your comment ↗';

export const JOB_WORKING = 'A job is already working on this issue.';
export const IS_DRAFT = 'The pull request is a draft.';
export const CHECKS_FAILING = 'Checks are failing.';
export const CHECKS_RUNNING = 'Checks are still running.';
export const HAS_CONFLICTS = 'Conflicts with the base.';

export type Tone = 'success' | 'danger' | 'info' | 'neutral';

export const CHECKS_TEXT: Record<ChecksSummary, { text: string; tone: Tone }> =
  {
    passing: { text: 'Checks passing', tone: 'success' },
    failing: { text: 'Checks failing', tone: 'danger' },
    pending: { text: 'Checks running', tone: 'info' },
    none: { text: 'No checks', tone: 'neutral' },
  };

export const MERGE_METHOD_TEXT: Record<MergeMethod, string> = {
  squash: 'Squash and merge',
  merge: 'Merge commit',
  rebase: 'Rebase and merge',
};

export function mergeTitle(number: number): string {
  return `Merge #${String(number)}?`;
}

export function mergeBlocker(
  pullRequest: LivePullRequestView,
  job: IssueJob | null,
): string | null {
  if (job !== null) return JOB_WORKING;
  if (pullRequest.draft) return IS_DRAFT;
  if (pullRequest.checks === 'failing') return CHECKS_FAILING;
  if (pullRequest.checks === 'pending') return CHECKS_RUNNING;
  if (pullRequest.mergeable === false) return HAS_CONFLICTS;
  return null;
}

export function changesBlocker(job: IssueJob | null): string | null {
  return job === null ? null : JOB_WORKING;
}

export function openRequestNumber(feature: FeatureDetail): number | null {
  const detail = feature.detail;
  if (detail === null || detail.state !== 'open') return null;
  const open = detail.requests.filter((request) => request.state === 'open');
  const latest = open.reduce<(typeof open)[number] | null>(
    (found, request) =>
      found === null ||
      request.createdAt > found.createdAt ||
      (request.createdAt === found.createdAt && request.number > found.number)
        ? request
        : found,
    null,
  );
  return latest?.number ?? null;
}
