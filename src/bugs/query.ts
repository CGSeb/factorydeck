import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectIssue, projectGitHost, projectRequest } from '../db/schema.ts';
import type { IssueAccumulator } from '../features/allocate.ts';
import type { FeatureQuery } from '../features/types.ts';
import { type UsageWindow, usageInWindows } from '../features/usage.ts';
import { issueKey } from '../features/values.ts';
import { kindOf } from '../git-host/kind.ts';
import type { IssueRow } from '../git-host/query.ts';
import { numbered } from '../issues/numbered.ts';
import { periodStart } from '../overview/query.ts';
import { withTokenCounts } from '../overview/tokens.ts';
import { projectNames } from '../projects/names.ts';
import { lookupFailedJobs, lookupIssueJobs } from '../runners/issue-jobs.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type BugProject, type BugUsage, bugGroups } from './groups.ts';
import type { BugCounts, BugGroup, BugList, BugRow } from './types.ts';
import { currentVersion, versionsOf } from './versions.ts';

async function bugProjects(
  db: Database,
  project: string | undefined,
): Promise<Omit<BugProject, 'name'>[]> {
  const rows = await db
    .select({
      project: projectGitHost.project,
      stageLabels: projectGitHost.stageLabels,
      autoMerge: projectGitHost.autoMerge,
      bugLabel: projectGitHost.bugLabel,
    })
    .from(projectGitHost)
    .where(
      and(
        isNotNull(projectGitHost.bugLabel),
        isNotNull(projectGitHost.syncedFrom),
        project === undefined ? undefined : eq(projectGitHost.project, project),
      ),
    );
  return rows.flatMap(({ bugLabel, ...row }) =>
    bugLabel === null ? [] : [{ ...row, bugLabel }],
  );
}

const NO_COUNTS: BugCounts = { open: 0, fixed: 0, closed: 0 };

function bugSources(db: Database, roots: string[]) {
  return Promise.all([
    db
      .select()
      .from(projectIssue)
      .where(inArray(projectIssue.project, roots))
      .then(numbered),
    db
      .select()
      .from(projectRequest)
      .where(inArray(projectRequest.project, roots)),
  ]);
}

export async function bugCounts(
  db: Database,
  project: string | undefined,
): Promise<{ bugTickets: boolean; counts: BugCounts }> {
  const found = await bugProjects(db, project);
  if (found.length === 0) return { bugTickets: false, counts: NO_COUNTS };
  const [issues, requests] = await bugSources(
    db,
    found.map((row) => row.project),
  );
  const { counts } = bugGroups({
    projects: found.map((row) => ({ ...row, name: row.project })),
    issues,
    requests,
    usage: () => undefined,
    startAt: null,
  });
  return { bugTickets: true, counts };
}

function isBug(issue: IssueRow, bugLabels: Map<string, string>): boolean {
  const label = bugLabels.get(issue.project);
  return label !== undefined && kindOf(issue, label) === 'bug';
}

function bugUsage(issue: IssueAccumulator): BugUsage {
  const { tokens, tokenCounts } = withTokenCounts(
    { tokens: issue.tokens },
    issue.tokenCounts,
  );
  return { tokens, tokenCounts, costUsd: issue.costUsd, lastAt: issue.lastAt };
}

async function bugUsages(
  db: Database,
  config: WorkflowConfig,
  scope: UsageWindow,
  { issues, bugLabels }: { issues: IssueRow[]; bugLabels: Map<string, string> },
): Promise<Map<string, BugUsage>> {
  const accumulators = await usageInWindows(
    db,
    config,
    scope,
    issues
      .filter((issue) => isBug(issue, bugLabels))
      .map((issue) => ({
        key: issueKey(issue.project, issue.number),
        startAt: currentVersion(versionsOf(issue)).startedAt,
        endAt: null,
      })),
  );
  return new Map(
    [...accumulators].map(([key, issue]) => [key, bugUsage(issue)]),
  );
}

async function withJobs(
  db: Database,
  groups: Record<BugGroup, BugRow[]>,
): Promise<Record<BugGroup, BugRow[]>> {
  const rows = Object.values(groups).flat();
  const [jobOf, failedJobsOf] = await Promise.all([
    lookupIssueJobs(db, rows),
    lookupFailedJobs(db, rows),
  ]);
  const placed = (group: BugGroup): BugRow[] =>
    groups[group].map((row) => ({
      ...row,
      job: jobOf(row),
      failedJobs: failedJobsOf(row),
    }));
  return {
    open: placed('open'),
    fixing: placed('fixing'),
    fixed: placed('fixed'),
  };
}

export async function listBugs(
  db: Database,
  query: FeatureQuery,
  config: WorkflowConfig,
): Promise<BugList> {
  const [found, names] = await Promise.all([
    bugProjects(db, query.project),
    projectNames(db),
  ]);
  const projects = found.map((row) => ({
    ...row,
    name: names.label(row.project),
  }));
  const roots = projects.map((row) => row.project);
  if (roots.length === 0) {
    return {
      bugTickets: false,
      groups: { open: [], fixing: [], fixed: [] },
      counts: NO_COUNTS,
      projects: names.options(),
    };
  }
  const [[issues, requests], startAt] = await Promise.all([
    bugSources(db, roots),
    periodStart(db, query),
  ]);
  const usage = await bugUsages(
    db,
    config,
    { project: query.project, startAt },
    {
      issues,
      bugLabels: new Map(projects.map((row) => [row.project, row.bugLabel])),
    },
  );
  const { groups, counts } = bugGroups({
    projects,
    issues,
    requests,
    usage: (project, number) => usage.get(issueKey(project, number)),
    startAt,
  });
  return {
    bugTickets: true,
    groups: await withJobs(db, groups),
    counts,
    projects: names.options(),
  };
}
