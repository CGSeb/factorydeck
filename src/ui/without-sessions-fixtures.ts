import type { BugVersionSpan } from '../bugs/types.ts';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueMilestone } from '../git-host/types.ts';
import { versionedBugLoader } from './bug-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import {
  exportFeature,
  featureResponse,
  orchestrationFeature,
  uncollectedFeature,
} from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { nameOf } from './project-fixtures.ts';
import { readyIssue } from './ready-issue-fixtures.ts';

const NEEDS_SPEC_EPISODE: IssueMilestone = {
  kind: 'needs-spec',
  at: '2026-11-20T10:00:00.000Z',
  removedAt: '2026-11-21T10:00:00.000Z',
};

function issueOf(number: number, title: string): FeatureDetail['issue'] {
  return {
    status: 'found',
    title,
    url: `https://github.com/example-org/example-app/issues/${String(number)}`,
  };
}

export const idleFeature: FeatureDetail = {
  ...orchestrationFeature,
  number: 71,
  reference: '71',
  issue: {
    status: 'found',
    title: 'Import button',
    url: 'https://github.com/example-org/example-app/issues/71',
  },
  detail: readyIssue(71, 'Import button'),
  orchestration: null,
  sessions: [],
  allTime: { sessions: 2, lastAt: '2026-11-22T11:00:00.000Z' },
};

export const unstartedFeature: FeatureDetail = {
  ...uncollectedFeature,
  project: APP,
  projectName: nameOf(APP),
  number: 72,
  reference: '72',
  issue: issueOf(72, 'CSV import'),
  kind: 'feature',
  detail: readyIssue(72, 'CSV import'),
  allTime: { sessions: 0, lastAt: null },
};

export const unstartedSharedFeature: FeatureDetail = {
  ...unstartedFeature,
  number: 73,
  reference: '73',
  issue: issueOf(73, 'Dark mode'),
  detail: readyIssue(73, 'Dark mode', [NEEDS_SPEC_EPISODE]),
  orchestration: exportFeature.orchestration,
};

function unstartedBugOf(
  number: number,
  title: string,
  version: BugVersionSpan,
  milestones: IssueMilestone[] = [],
): FeatureDetail {
  return {
    ...unstartedFeature,
    number,
    reference: String(number),
    issue: issueOf(number, title),
    kind: 'bug',
    version,
    detail: readyIssue(number, title, milestones, 'bug'),
  };
}

const unstartedBug = unstartedBugOf(77, 'Crash on an empty file', {
  number: 1,
  count: 1,
  startedAt: '2026-11-17T09:00:00.000Z',
  endedAt: null,
  reopenedAt: null,
});

const unstartedReopenedBug = unstartedBugOf(
  78,
  'Focus lost after save',
  {
    number: 2,
    count: 2,
    startedAt: '2026-11-19T09:00:00.000Z',
    endedAt: null,
    reopenedAt: null,
  },
  [NEEDS_SPEC_EPISODE],
);

const IDLE_NUMBER = 79;

const IDLE_TITLE = 'Wrong total after a refund';

function idleVersionOf(
  version: BugVersionSpan,
  threads: FeatureDetail['threads'],
): FeatureDetail {
  const active = threads.length > 0;
  return {
    ...exportFeature,
    number: IDLE_NUMBER,
    reference: String(IDLE_NUMBER),
    issue: issueOf(IDLE_NUMBER, IDLE_TITLE),
    kind: 'bug',
    fix: null,
    version,
    detail: readyIssue(IDLE_NUMBER, IDLE_TITLE, [], 'bug'),
    roles: active ? exportFeature.roles.slice(0, 1) : [],
    orchestration: null,
    sessions: active ? exportFeature.sessions : [],
    threads,
    allTime: { sessions: 2, lastAt: '2026-11-15T11:00:00.000Z' },
  };
}

const idleVersionBug: readonly FeatureDetail[] = [
  idleVersionOf(
    {
      number: 1,
      count: 3,
      startedAt: '2026-11-10T09:00:00.000Z',
      endedAt: '2026-11-12T09:00:00.000Z',
      reopenedAt: '2026-11-14T09:00:00.000Z',
    },
    [],
  ),
  idleVersionOf(
    {
      number: 2,
      count: 3,
      startedAt: '2026-11-14T09:00:00.000Z',
      endedAt: '2026-11-16T09:00:00.000Z',
      reopenedAt: '2026-11-17T09:00:00.000Z',
    },
    exportFeature.threads.slice(0, 2),
  ),
  idleVersionOf(
    {
      number: 3,
      count: 3,
      startedAt: '2026-11-17T09:00:00.000Z',
      endedAt: null,
      reopenedAt: null,
    },
    [],
  ),
];

const UNSTARTED: readonly FeatureDetail[] = [
  idleFeature,
  unstartedFeature,
  unstartedSharedFeature,
  unstartedBug,
  unstartedReopenedBug,
];

export function withoutSessionsLoader(): LoadFeature {
  const others = versionedBugLoader();
  return (key, filters, version) => {
    const found =
      key.reference === String(IDLE_NUMBER)
        ? idleVersionBug[(version ?? idleVersionBug.length) - 1]
        : UNSTARTED.find((feature) => feature.reference === key.reference);
    return found === undefined
      ? others(key, filters, version)
      : Promise.resolve(featureResponse(found));
  };
}
