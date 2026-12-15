import { compareReferences, numberOf } from '../issues/reference.ts';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectGitHost } from '../db/schema.ts';
import {
  type AssigneeLookup,
  foundAssignees,
  lookupAssignees,
} from '../git-host/issue-assignees.ts';
import {
  type FeatureBlockerLookup,
  foundFeatureBlockers,
  lookupFeatureBlockers,
} from './blockers.ts';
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
  type FailedJobsLookup,
  type IssueJobLookup,
  foundJob,
  lookupFailedJobs,
  lookupIssueJobs,
} from '../runners/issue-jobs.ts';
import {
  type Allocation,
  type IssueAccumulator,
  allocate,
  emptyAccumulator,
} from './allocate.ts';
import { NOT_BUG, hasListKind } from '../git-host/kind.ts';
import { allTimeOf } from './all-time.ts';
import { listedTotalsOf } from './listed-totals.ts';
import { mergedSummary } from './merged.ts';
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
} from './types.ts';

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
  collected: readonly { project: string; reference: string }[],
): IssueAccumulator[] {
  const issues = new Map(allocation.issues);
  for (const { project, reference } of collected) {
    const key = issueKey(project, reference);
    if (!issues.has(key)) {
      issues.set(key, { ...emptyAccumulator(project, reference), costUsd: 0 });
    }
  }
  return [...issues.values()];
}

const byCost = byCostDescending((row: FeatureRow) => row.project);

interface RowSources {
  outcomeOf: OutcomeLookup;
  milestoneOf: MilestoneLookup;
  assigneesOf: AssigneeLookup;
  blockersOf: FeatureBlockerLookup;
  jobOf: IssueJobLookup;
  failedJobsOf: FailedJobsLookup;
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
    jobOf,
    failedJobsOf,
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
        number: numberOf(issue.reference),
        reference: issue.reference,
        ...outcome,
        milestone: foundMilestone(milestoneOf, issue, outcome.issue),
        assignees: foundAssignees(assigneesOf, issue, outcome.issue),
        blockedBy: foundFeatureBlockers(blockersOf, issue, outcome.issue),
        ...usageOf(issue),
        lastAt: issue.lastAt,
        roles: roleShares(issue),
        allTime: allTimeOf(
          allTime.issues.get(issueKey(issue.project, issue.reference)),
        ),
        job: foundJob(jobOf, issue, outcome.issue),
        failedJobs: failedJobsOf(issue),
      };
    })
    .sort(
      (left, right) =>
        byCost(left, right) ||
        compareReferences(left.reference, right.reference),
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
    kind === undefined
      ? rows
      : rows.filter((row) => hasListKind(row.kind, kind));
  const inMilestone =
    milestone === undefined
      ? all
      : all.filter((row) => matchesMilestone(row, milestone));
  return { inMilestone, features: byKind(inMilestone), ofKind: byKind(all) };
}

async function jobLookups(
  db: Database,
  issues: readonly IssueAccumulator[],
): Promise<Pick<RowSources, 'jobOf' | 'failedJobsOf'>> {
  const [jobOf, failedJobsOf] = await Promise.all([
    lookupIssueJobs(db, issues),
    lookupFailedJobs(db, issues),
  ]);
  return { jobOf, failedJobsOf };
}

function listedTotals(
  { kind }: FeatureQuery,
  { parts }: Allocation,
  listed: readonly FeatureRow[],
): Pick<FeatureList, 'listedTotals'> {
  if (kind !== NOT_BUG) return {};
  const keys = new Set(
    listed.map((row) => issueKey(row.project, row.reference)),
  );
  return { listedTotals: listedTotalsOf(parts, keys) };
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
  const [rows, names, bugTickets, collected, lifetime] = await Promise.all([
    windowRows(db, window, markers),
    projectNames(db),
    hasBugTickets(db, query.project),
    collectedIssuesIn(db, window),
    window.startAt === null
      ? null
      : allTimeAllocation(db, config, markers, query.project),
  ]);
  const allocation = allocate(config, rows, markers);
  const issues = listedIssues(allocation, collected);
  const [outcomeOf, milestoneOf, assigneesOf, blockersOf, jobs, milestones] =
    await Promise.all([
      lookupOutcomes(db, issues),
      lookupMilestones(db, issues),
      lookupAssignees(db, issues),
      lookupFeatureBlockers(db, issues),
      jobLookups(db, issues),
      projectMilestones(db, query.project),
    ]);
  const all = featureRows(issues, {
    outcomeOf,
    milestoneOf,
    assigneesOf,
    blockersOf,
    ...jobs,
    names,
    allTime: lifetime ?? allocation,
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
    ...listedTotals(query, allocation, features),
  };
}

export {
  type DetailContext,
  featureDetail,
  versionDetailOf,
} from './detail.ts';
