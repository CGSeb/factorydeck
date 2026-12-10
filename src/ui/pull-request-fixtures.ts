import type { FeatureDetail } from '../features/types.ts';
import type { ClosingRequest } from '../git-host/types.ts';
import type { BuildKey } from './build-api.ts';
import type {
  ChangesOutcome,
  LivePullRequestView,
  MergeOutcome,
  PullRequestOutcome,
  PullRequestSources,
} from './pull-request-api.ts';
import { readyIssue } from './ready-issue-fixtures.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

export const PULL_REQUEST_NOW = new Date('2026-11-24T10:20:00.000Z');

export const livePullRequest: LivePullRequestView = {
  number: 84,
  url: 'https://github.com/example-org/example-app/pull/84',
  title: 'feat: Import button',
  draft: false,
  mergeable: true,
  checks: 'passing',
  headSha: 'a1b2c3d',
  mergeMethod: 'squash',
};

export const LIVE: PullRequestOutcome = {
  status: 'ok',
  pullRequest: livePullRequest,
};

export function liveWith(
  change: Partial<LivePullRequestView>,
): PullRequestOutcome {
  return { status: 'ok', pullRequest: { ...livePullRequest, ...change } };
}

export const MERGED_OUTCOME: MergeOutcome = { status: 'merged' };

export const HEAD_MOVED: MergeOutcome = {
  status: 'refused',
  message: 'The pull request changed: reload it',
  reload: true,
};

export const CHANGES_POSTED_OUTCOME: ChangesOutcome = {
  status: 'posted',
  jobId: 180,
  job: {
    id: 180,
    state: 'queued',
    cancelRequested: false,
    kind: 'changes',
    pausedUntil: null,
  },
};

export const COMMENT_URL =
  'https://github.com/example-org/example-app/pull/84#issuecomment-905';

export function closingRequest(
  number: number,
  change: Partial<ClosingRequest> = {},
): ClosingRequest {
  return {
    number,
    title: 'feat: Import button',
    url: `https://github.com/example-org/example-app/pull/${String(number)}`,
    state: 'open',
    draft: false,
    checks: 'passing',
    createdAt: '2026-11-24T08:00:00.000Z',
    ...change,
  };
}

export function reviewFeature(
  requests: ClosingRequest[] = [closingRequest(84)],
): FeatureDetail {
  return {
    ...idleFeature,
    detail: {
      ...readyIssue(71, 'Import button'),
      labels: [
        { name: 'spec', color: null },
        { name: 'agent:review', color: null },
      ],
      requests,
      outcome: { stage: 'in-review', report: null, reworked: false },
    },
  };
}

export const reviewBug: FeatureDetail = {
  ...reviewFeature(),
  kind: 'bug',
};

export interface PullRequestCalls {
  sources: PullRequestSources;
  reads: BuildKey[];
  merges: { key: BuildKey; headSha: string }[];
  asks: { key: BuildKey; comment: string }[];
}

export function pullRequestSources(
  read: () => PullRequestOutcome | Promise<PullRequestOutcome> = () => LIVE,
  merge: () => MergeOutcome | Promise<MergeOutcome> = () => MERGED_OUTCOME,
  ask: () => ChangesOutcome | Promise<ChangesOutcome> = () =>
    CHANGES_POSTED_OUTCOME,
): PullRequestCalls {
  const reads: BuildKey[] = [];
  const merges: { key: BuildKey; headSha: string }[] = [];
  const asks: { key: BuildKey; comment: string }[] = [];
  return {
    reads,
    merges,
    asks,
    sources: {
      readPullRequest: (key) => {
        reads.push(key);
        return Promise.resolve(read());
      },
      mergePullRequest: (key, headSha) => {
        merges.push({ key, headSha });
        return Promise.resolve(merge());
      },
      askForChanges: (key, comment) => {
        asks.push({ key, comment });
        return Promise.resolve(ask());
      },
    },
  };
}
