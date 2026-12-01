import { and, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectGitHost } from '../db/schema.ts';
import { lookupOutcomes } from '../git-host/query.ts';
import { byCostDescending, periodStart } from '../overview/query.ts';
import { withTokenCounts } from '../overview/tokens.ts';
import { projectNames } from '../projects/names.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type SessionMarkers, loadMarkers } from '../roles/markers.ts';
import {
  type Allocation,
  type IssueAccumulator,
  allocate,
  emptyAccumulator,
} from './allocate.ts';
import { collectedIssuesIn } from './collected.ts';
import type { RoleAccumulator } from './shares.ts';
import { windowRows } from './usage.ts';
import { issueKey } from './values.ts';
import type {
  FeatureAllTime,
  FeatureList,
  FeatureQuery,
  FeatureRoleShare,
  FeatureRow,
  FeatureUsage,
  KindCounts,
  MergedSummary,
} from './types.ts';

const MERGED_STAGES: ReadonlySet<string> = new Set([
  'merged',
  'merged-by-person',
  'merged-after-person',
]);

function usageOf(issue: IssueAccumulator): FeatureUsage {
  return withTokenCounts(
    {
      sessions: issue.sessions.size,
      apiCalls: issue.apiCalls,
      tokens: issue.tokens,
      costUsd: issue.costUsd,
      orchestrationCostUsd: issue.orchestrationCostUsd,
    },
    issue.tokenCounts,
  );
}

function shareOf({
  role,
  tokens,
  tokenCounts,
  costUsd,
}: RoleAccumulator): FeatureRoleShare {
  return withTokenCounts({ role, tokens, costUsd }, tokenCounts);
}

function roleShares(issue: IssueAccumulator): FeatureRoleShare[] {
  const roles = [...issue.roles.values()]
    .map(shareOf)
    .sort(
      (left, right) =>
        right.tokens - left.tokens || left.role.localeCompare(right.role),
    );
  return issue.orchestration === null
    ? roles
    : [...roles, shareOf(issue.orchestration)];
}

function mergedUnknownPriceCalls(
  keys: Set<string>,
  allocation: Allocation,
): number {
  let calls = 0;
  for (const key of keys) {
    calls += allocation.issues.get(key)?.unknownPriceCalls ?? 0;
  }
  for (const pool of allocation.pools) {
    if (pool.keys.some((key) => keys.has(key))) calls += pool.unknownPriceCalls;
  }
  return calls;
}

function mergedSummary(
  rows: FeatureRow[],
  allocation: Allocation,
): MergedSummary {
  const merged = rows.filter(
    (row) =>
      row.outcome !== null &&
      MERGED_STAGES.has(row.outcome.stage) &&
      allocation.issues.has(issueKey(row.project, row.number)),
  );
  const keys = new Set(merged.map((row) => issueKey(row.project, row.number)));
  const unknownPriceCalls = mergedUnknownPriceCalls(keys, allocation);
  if (merged.length === 0) {
    return {
      issues: 0,
      costPerIssueUsd: null,
      tokensPerIssue: null,
      withoutPerson: null,
      unknownPriceCalls,
    };
  }
  const cost = merged.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  const tokens = merged.reduce((sum, row) => sum + row.tokens, 0);
  const withoutPerson = merged.filter(
    (row) => row.outcome?.stage === 'merged',
  ).length;
  return {
    issues: merged.length,
    costPerIssueUsd: cost / merged.length,
    tokensPerIssue: Math.round(tokens / merged.length),
    withoutPerson: withoutPerson / merged.length,
    unknownPriceCalls,
  };
}

async function hasBugTickets(
  db: Database,
  project: string | undefined,
): Promise<boolean> {
  const rows = await db
    .select({ project: projectGitHost.project })
    .from(projectGitHost)
    .where(
      and(
        isNotNull(projectGitHost.bugLabel),
        project === undefined ? undefined : eq(projectGitHost.project, project),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

function kindCounts(rows: readonly FeatureRow[]): KindCounts {
  return {
    feature: rows.filter((row) => row.kind === 'feature').length,
    bug: rows.filter((row) => row.kind === 'bug').length,
  };
}

export function allTimeOf(issue: IssueAccumulator | undefined): FeatureAllTime {
  if (issue === undefined) return { sessions: 0, lastAt: null };
  const sessions = new Set(
    [...issue.threads.values()].map((thread) => thread.sessionId),
  );
  return { sessions: sessions.size, lastAt: issue.lastAt };
}

async function allTimeAllocation(
  db: Database,
  config: WorkflowConfig,
  markers: SessionMarkers,
  project: string | undefined,
): Promise<Allocation> {
  return allocate(
    config,
    await windowRows(db, { project, startAt: null }, markers),
    markers,
  );
}

function listedIssues(
  allocation: Allocation,
  collected: readonly { project: string; number: number }[],
): IssueAccumulator[] {
  const issues = new Map(allocation.issues);
  for (const { project, number } of collected) {
    const key = issueKey(project, number);
    if (!issues.has(key)) {
      issues.set(key, { ...emptyAccumulator(project, number), costUsd: 0 });
    }
  }
  return [...issues.values()];
}

export async function listFeatures(
  db: Database,
  query: FeatureQuery,
  config: WorkflowConfig,
): Promise<FeatureList> {
  const markers = await loadMarkers(db, config, { project: query.project });
  const window = {
    project: query.project,
    startAt: await periodStart(db, query),
  };
  const [rows, names, bugTickets, collected] = await Promise.all([
    windowRows(db, window, markers),
    projectNames(db),
    hasBugTickets(db, query.project),
    collectedIssuesIn(db, window),
  ]);
  const allocation = allocate(config, rows, markers);
  const issues = listedIssues(allocation, collected);
  const [outcomeOf, allTime] = await Promise.all([
    lookupOutcomes(db, issues),
    window.startAt === null
      ? allocation
      : allTimeAllocation(db, config, markers, query.project),
  ]);
  const all: FeatureRow[] = issues
    .map((issue) => ({
      project: issue.project,
      projectName: names.label(issue.project),
      number: issue.number,
      ...outcomeOf(issue),
      ...usageOf(issue),
      lastAt: issue.lastAt,
      roles: roleShares(issue),
      allTime: allTimeOf(
        allTime.issues.get(issueKey(issue.project, issue.number)),
      ),
    }))
    .sort(
      byCostDescending(
        (row) => `${row.project} ${String(row.number).padStart(12, '0')}`,
      ),
    );
  const features =
    query.kind === undefined
      ? all
      : all.filter((row) => row.kind === query.kind);
  return {
    rows: features,
    noWorkItem:
      allocation.noWorkItem === null ? null : usageOf(allocation.noWorkItem),
    totals: allocation.totals,
    merged: mergedSummary(features, allocation),
    projects: names.options(),
    bugTickets,
    kinds: kindCounts(all),
  };
}

export {
  type DetailContext,
  featureDetail,
  versionDetailOf,
} from './detail.ts';
