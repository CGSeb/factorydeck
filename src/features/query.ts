import { and, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectGitHost } from '../db/schema.ts';
import {
  type AssigneeLookup,
  foundAssignees,
  lookupAssignees,
} from '../git-host/issue-assignees.ts';
import {
  type BlockerLookup,
  foundBlockers,
  lookupBlockers,
} from '../git-host/issue-blockers.ts';
import {
  type MilestoneLookup,
  foundMilestone,
  lookupMilestones,
  matchesMilestone,
  milestoneCounts,
  projectMilestones,
} from '../git-host/issue-milestones.ts';
import { type OutcomeLookup, lookupOutcomes } from '../git-host/query.ts';
import { byCostDescending, periodStart } from '../overview/query.ts';
import { withTokenCounts } from '../overview/tokens.ts';
import { type ProjectNames, projectNames } from '../projects/names.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type SessionMarkers, loadMarkers } from '../roles/markers.ts';
import {
  type Allocation,
  type IssueAccumulator,
  allocate,
  emptyAccumulator,
} from './allocate.ts';
import { allTimeOf } from './all-time.ts';
import { collectedIssuesIn } from './collected.ts';
import type { RoleAccumulator } from './shares.ts';
import { windowRows } from './usage.ts';
import { issueKey } from './values.ts';
import type {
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

interface RowSources {
  outcomeOf: OutcomeLookup;
  milestoneOf: MilestoneLookup;
  assigneesOf: AssigneeLookup;
  blockersOf: BlockerLookup;
  names: ProjectNames;
  allTime: Allocation;
}

function featureRows(
  issues: readonly IssueAccumulator[],
  {
    outcomeOf,
    milestoneOf,
    assigneesOf,
    blockersOf,
    names,
    allTime,
  }: RowSources,
): FeatureRow[] {
  return issues
    .map((issue) => {
      const outcome = outcomeOf(issue);
      return {
        project: issue.project,
        projectName: names.label(issue.project),
        number: issue.number,
        ...outcome,
        milestone: foundMilestone(milestoneOf, issue, outcome.issue),
        assignees: foundAssignees(assigneesOf, issue, outcome.issue),
        blockedBy: foundBlockers(blockersOf, issue, outcome.issue),
        ...usageOf(issue),
        lastAt: issue.lastAt,
        roles: roleShares(issue),
        allTime: allTimeOf(
          allTime.issues.get(issueKey(issue.project, issue.number)),
        ),
      };
    })
    .sort(
      byCostDescending(
        (row) => `${row.project} ${String(row.number).padStart(12, '0')}`,
      ),
    );
}

interface Filtered {
  inMilestone: FeatureRow[];
  features: FeatureRow[];
  ofKind: FeatureRow[];
}

function filtered(
  all: FeatureRow[],
  { kind, milestone }: FeatureQuery,
): Filtered {
  const byKind = (rows: FeatureRow[]): FeatureRow[] =>
    kind === undefined ? rows : rows.filter((row) => row.kind === kind);
  const inMilestone =
    milestone === undefined
      ? all
      : all.filter((row) => matchesMilestone(row, milestone));
  return { inMilestone, features: byKind(inMilestone), ofKind: byKind(all) };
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
  const [outcomeOf, milestoneOf, assigneesOf, blockersOf, milestones, allTime] =
    await Promise.all([
      lookupOutcomes(db, issues),
      lookupMilestones(db, issues),
      lookupAssignees(db, issues),
      lookupBlockers(db, issues),
      projectMilestones(db, query.project),
      window.startAt === null
        ? allocation
        : allTimeAllocation(db, config, markers, query.project),
    ]);
  const all = featureRows(issues, {
    outcomeOf,
    milestoneOf,
    assigneesOf,
    blockersOf,
    names,
    allTime,
  });
  const { inMilestone, features, ofKind } = filtered(all, query);
  return {
    rows: features,
    noWorkItem:
      allocation.noWorkItem === null ? null : usageOf(allocation.noWorkItem),
    totals: allocation.totals,
    merged: mergedSummary(features, allocation),
    projects: names.options(),
    bugTickets,
    kinds: kindCounts(inMilestone),
    milestones: milestoneCounts(milestones, ofKind),
  };
}

export {
  type DetailContext,
  featureDetail,
  versionDetailOf,
} from './detail.ts';
