import type {
  CollectionFailure,
  CollectionResponse,
  MissingToken,
  IssueDetail,
} from '../git-host/types.ts';
import type { LoadCollection, RefreshCollection } from './git-host-api.ts';

const HOUR = 3_600_000;

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * HOUR).toISOString();
}

export const githubIssue: IssueDetail = {
  gitHost: 'github',
  number: 52,
  reference: '52',
  title: 'Export button',
  url: 'https://github.com/example-org/example-app/issues/52',
  state: 'open',
  labels: [
    { name: 'agent:review', color: null },
    { name: 'bug', color: null },
    { name: 'good first issue', color: null },
    { name: 'help wanted', color: null },
    { name: 'spec', color: null },
    { name: 'triage', color: null },
  ],
  requests: [
    {
      number: 58,
      title: 'feat: Export button',
      url: 'https://github.com/example-org/example-app/pull/58',
      state: 'open',
      draft: true,
      checks: 'pending',
      createdAt: hoursAgo(2),
    },
    {
      number: 55,
      title: 'feat: Export button, second try',
      url: 'https://github.com/example-org/example-app/pull/55',
      state: 'open',
      draft: false,
      checks: 'failing',
      createdAt: hoursAgo(20),
    },
    {
      number: 54,
      title: 'feat: Export button, first try',
      url: 'https://github.com/example-org/example-app/pull/54',
      state: 'closed',
      draft: false,
      checks: 'none',
      createdAt: hoursAgo(30),
    },
    {
      number: 53,
      title: 'feat: Export data model',
      url: 'https://github.com/example-org/example-app/pull/53',
      state: 'merged',
      draft: false,
      checks: 'passing',
      createdAt: hoursAgo(40),
    },
  ],
  outcome: {
    stage: 'merged',
    report: { score: 86, threshold: 80, rounds: 1 },
    reworked: true,
  },
  milestones: [],
};

export const gitlabIssue: IssueDetail = {
  gitHost: 'gitlab',
  number: 21,
  reference: '21',
  title: 'Add the refunds endpoint',
  url: 'https://gitlab.com/example-group/example-api/-/issues/21',
  state: 'closed',
  labels: [
    { name: 'backend', color: null },
    { name: 'priority::high', color: null },
  ],
  requests: [
    {
      number: 12,
      title: 'Add the refunds endpoint',
      url: 'https://gitlab.com/example-group/example-api/-/merge_requests/12',
      state: 'merged',
      draft: false,
      checks: 'passing',
      createdAt: hoursAgo(5),
    },
  ],
  outcome: { stage: 'merged', report: null, reworked: false },
  milestones: [],
};

export const appFailure: CollectionFailure = {
  project: '/home/dev/example-app',
  name: 'example-app',
  gitHost: 'github',
  tracker: null,
  reason: 'gh not found',
};

export const linearFailure: CollectionFailure = {
  project: '/home/dev/example-shop',
  name: 'example-shop',
  gitHost: 'github',
  tracker: 'linear',
  reason: "Linear refused the project's API key.",
};

export const jiraFailure: CollectionFailure = {
  project: '/home/dev/example-desk',
  name: 'example-desk',
  gitHost: 'github',
  tracker: 'jira',
  reason: "Jira refused the connection's email and API token.",
};

export const apiFailure: CollectionFailure = {
  project: '/home/dev/example-api',
  name: 'example-api',
  gitHost: 'gitlab',
  tracker: null,
  reason: 'glab: 401 Unauthorized',
};

export function collectionResponse(
  collectedAt: string | null = hoursAgo(0.05),
  failures: CollectionFailure[] = [],
  missingTokens: MissingToken[] = [],
): CollectionResponse {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    collectedAt,
    failures,
    missingTokens,
  };
}

export function collectionLoaderOf(
  response: CollectionResponse | (() => CollectionResponse),
): LoadCollection {
  return () =>
    Promise.resolve(typeof response === 'function' ? response() : response);
}

export function refresherOf(
  response: CollectionResponse | (() => CollectionResponse),
): RefreshCollection {
  return () =>
    Promise.resolve(typeof response === 'function' ? response() : response);
}

export function pendingRefresher(): RefreshCollection {
  return () => new Promise<CollectionResponse | undefined>(() => undefined);
}
