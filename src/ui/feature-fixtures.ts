import type {
  FeatureList,
  FeatureListResponse,
  FeatureRoleShare,
  FeatureRow,
  FeatureTotals,
  FeatureUsage,
} from '../features/types.ts';
import { type ListKind, NOT_BUG, hasListKind } from '../git-host/kind.ts';
import type { IssueOutcome } from '../git-host/types.ts';
import type { LoadFeatures } from './features-api.ts';
import { nameOf, optionsOf } from './project-fixtures.ts';
import { splitTokens } from './token-fixtures.ts';

export const APP = '/home/dev/example-app';
export const LIB = '/home/dev/example-lib';

export function outcome(
  stage: IssueOutcome['stage'],
  score: number | null,
  rounds: number | null = null,
): IssueOutcome {
  return {
    stage,
    report: score === null ? null : { score, threshold: 80, rounds },
    reworked: false,
  };
}

export function found(
  project: string,
  number: number,
  title: string,
): Pick<
  FeatureRow,
  | 'project'
  | 'projectName'
  | 'number'
  | 'reference'
  | 'issue'
  | 'kind'
  | 'milestone'
  | 'assignees'
  | 'blockedBy'
  | 'allTime'
  | 'job'
  | 'failedJobs'
> {
  return {
    project,
    projectName: nameOf(project),
    number,
    reference: String(number),
    issue: {
      status: 'found',
      title,
      url: `https://github.com/example-org/example-app/issues/${String(number)}`,
    },
    kind: 'feature',
    milestone: null,
    assignees: [],
    blockedBy: [],
    allTime: { sessions: 1, lastAt: '2026-01-05T09:00:00.000Z' },
    job: null,
    failedJobs: 0,
  };
}

function builderOnly(tokens: number, costUsd: number | null) {
  const roles: FeatureRoleShare[] = [
    { role: 'builder', tokens, tokenCounts: splitTokens(tokens), costUsd },
  ];
  return { roles };
}

export const someFeatures: FeatureRow[] = [
  {
    ...found(APP, 52, 'Export button'),
    outcome: outcome('merged', 86, 1),
    lastAt: '2026-01-05T09:00:00.000Z',
    sessions: 3,
    apiCalls: 410,
    tokens: 4_200_000,
    tokenCounts: splitTokens(4_200_000),
    orchestrationCostUsd: 1.2,
    costUsd: 8.5,
    ...builderOnly(4_200_000, 8.5),
  },
  {
    ...found(APP, 28, 'Session list'),
    outcome: outcome('merged-by-person', 70, 3),
    lastAt: '2026-01-05T09:00:00.000Z',
    sessions: 2,
    apiCalls: 220,
    tokens: 2_100_000,
    tokenCounts: splitTokens(2_100_000),
    orchestrationCostUsd: 0.4,
    costUsd: 4.25,
    ...builderOnly(2_100_000, 4.25),
  },
  {
    project: LIB,
    projectName: nameOf(LIB),
    number: 28,
    reference: '28',
    issue: { status: 'not-collected' },
    job: null,
    failedJobs: 0,
    kind: null,
    milestone: null,
    assignees: [],
    blockedBy: [],
    allTime: { sessions: 1, lastAt: '2026-01-05T09:00:00.000Z' },
    outcome: null,
    lastAt: '2026-01-05T09:00:00.000Z',
    sessions: 1,
    apiCalls: 60,
    tokens: 600_000,
    tokenCounts: splitTokens(600_000),
    orchestrationCostUsd: null,
    costUsd: 1.1,
    ...builderOnly(600_000, 1.1),
  },
  {
    ...found(APP, 40, 'Dark mode'),
    outcome: outcome('working', null),
    lastAt: '2026-01-05T09:00:00.000Z',
    sessions: 1,
    apiCalls: 30,
    tokens: 300_000,
    tokenCounts: splitTokens(300_000),
    orchestrationCostUsd: null,
    costUsd: 0.6,
    ...builderOnly(300_000, 0.6),
  },
  {
    project: APP,
    projectName: nameOf(APP),
    number: 99,
    reference: '99',
    issue: { status: 'not-found' },
    job: null,
    failedJobs: 0,
    kind: null,
    milestone: null,
    assignees: [],
    blockedBy: [],
    allTime: { sessions: 1, lastAt: '2026-01-05T09:00:00.000Z' },
    outcome: null,
    lastAt: '2026-01-05T09:00:00.000Z',
    sessions: 1,
    apiCalls: 4,
    tokens: 50_000,
    tokenCounts: splitTokens(50_000),
    orchestrationCostUsd: null,
    costUsd: null,
    ...builderOnly(50_000, null),
  },
];

export function withoutCall(
  base: ReturnType<typeof found>,
  stage: IssueOutcome['stage'],
  allTime: FeatureRow['allTime'] = { sessions: 0, lastAt: null },
): FeatureRow {
  return {
    ...base,
    allTime,
    outcome: outcome(stage, null),
    lastAt: null,
    sessions: 0,
    apiCalls: 0,
    tokens: 0,
    tokenCounts: splitTokens(0),
    orchestrationCostUsd: null,
    costUsd: 0,
    roles: [],
  };
}

export const noWorkItem: FeatureUsage = {
  sessions: 2,
  apiCalls: 80,
  tokens: 900_000,
  tokenCounts: splitTokens(900_000),
  costUsd: 1.8,
  orchestrationCostUsd: null,
};

export interface KindOptions {
  bugTickets?: boolean;
  kind?: ListKind | null | undefined;
}

export function asBug(row: FeatureRow): FeatureRow {
  return { ...row, kind: 'bug' };
}

function isMergedWithCall(row: FeatureRow): boolean {
  return (
    row.apiCalls > 0 &&
    (row.outcome?.stage === 'merged' ||
      row.outcome?.stage === 'merged-by-person' ||
      row.outcome?.stage === 'merged-after-person')
  );
}

function kindsOf(rows: readonly FeatureRow[]): FeatureList['kinds'] {
  return {
    feature: rows.filter((row) => row.kind === 'feature').length,
    bug: rows.filter((row) => row.kind === 'bug').length,
  };
}

function totalsOfUsage(usage: readonly FeatureUsage[]): FeatureTotals {
  return {
    sessions: usage.reduce((sum, row) => sum + row.sessions, 0),
    apiCalls: usage.reduce((sum, row) => sum + row.apiCalls, 0),
    tokens: usage.reduce((sum, row) => sum + row.tokens, 0),
    tokenCounts: {
      input: usage.reduce((sum, row) => sum + row.tokenCounts.input, 0),
      cacheWrite: usage.reduce(
        (sum, row) => sum + row.tokenCounts.cacheWrite,
        0,
      ),
      cacheRead: usage.reduce((sum, row) => sum + row.tokenCounts.cacheRead, 0),
      output: usage.reduce((sum, row) => sum + row.tokenCounts.output, 0),
    },
    costUsd: usage.reduce((sum, row) => sum + (row.costUsd ?? 0), 0),
    unknownPriceCalls: usage
      .filter((row) => row.costUsd === null)
      .reduce((sum, row) => sum + row.apiCalls, 0),
  };
}

export function featureList(
  listed: FeatureRow[],
  unassigned: FeatureUsage | null = noWorkItem,
  { bugTickets = false, kind = null }: KindOptions = {},
): FeatureList {
  const rows =
    kind === null
      ? listed
      : listed.filter((row) => hasListKind(row.kind, kind));
  const others = unassigned === null ? [] : [unassigned];
  const merged = rows.filter(isMergedWithCall);
  const mergedCost = merged.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  return {
    rows,
    noWorkItem: unassigned,
    totals: totalsOfUsage([...listed, ...others]),
    ...(kind === NOT_BUG
      ? { listedTotals: totalsOfUsage([...rows, ...others]) }
      : {}),
    merged: {
      issues: merged.length,
      costPerIssueUsd: merged.length === 0 ? null : mergedCost / merged.length,
      tokensPerIssue:
        merged.length === 0
          ? null
          : Math.round(
              merged.reduce((sum, row) => sum + row.tokens, 0) / merged.length,
            ),
      withoutPerson:
        merged.length === 0
          ? null
          : merged.filter((row) => row.outcome?.stage === 'merged').length /
            merged.length,
      unknownPriceCalls: 0,
    },
    projects: optionsOf([APP, LIB]),
    bugTickets,
    kinds: kindsOf(listed),
    milestones: [],
  };
}

export function featuresResponse(list: FeatureList): FeatureListResponse {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    list,
  };
}

export function featuresLoaderOf(
  rows: FeatureRow[],
  bugTickets = false,
): LoadFeatures {
  return (filters, kind) => {
    const options = { bugTickets, kind };
    if (rows.length === 0) {
      return Promise.resolve(featuresResponse(featureList([], null, options)));
    }
    const scoped =
      filters.project === undefined
        ? rows
        : rows.filter((row) => row.project === filters.project);
    const unassigned = filters.project === LIB ? null : noWorkItem;
    return Promise.resolve(
      featuresResponse(
        featureList(
          filters.period === 'today' ? scoped.slice(0, 1) : scoped,
          unassigned,
          options,
        ),
      ),
    );
  };
}
