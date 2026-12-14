import { closingRequests } from '../git-host/closing.ts';
import { kindOf } from '../git-host/kind.ts';
import {
  type OutcomeRequest,
  type StageLabels,
  labelStage,
  mergedRequest,
} from '../git-host/outcome.ts';
import {
  type RequestRow,
  outcomeRequest,
} from '../git-host/outcome-request.ts';
import { type IssueRow, outcomeOf } from '../git-host/query.ts';
import { compareReferences } from '../issues/reference.ts';
import type { IssueOutcome, IssueStage } from '../git-host/types.ts';
import { emptyCounts } from '../overview/tokens.ts';
import type { TokenCounts } from '../overview/types.ts';
import { bugFix } from './fix.ts';
import type { BugCounts, BugFix, BugGroup, BugRow } from './types.ts';
import {
  type Version,
  currentVersion,
  versionOfRequest,
  versionsOf,
} from './versions.ts';

export interface BugProject {
  project: string;
  name: string;
  stageLabels: StageLabels | null;
  autoMerge: boolean | null;
  bugLabel: string;
}

export interface BugUsage {
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
  lastAt: string | null;
}

export interface BugSources {
  projects: readonly BugProject[];
  issues: readonly IssueRow[];
  requests: readonly RequestRow[];
  usage: (project: string, reference: string) => BugUsage | undefined;
  startAt: string | null;
}

const OPEN_STAGES: ReadonlySet<IssueStage> = new Set([
  'open',
  'ready',
  'needs-spec',
  'blocked',
]);

const FIXING_STAGES: ReadonlySet<IssueStage> = new Set([
  'working',
  'in-review',
]);

const MERGED_STAGES: ReadonlySet<IssueStage> = new Set([
  'merged',
  'merged-by-person',
  'merged-after-person',
]);

const NO_USAGE: BugUsage = {
  tokens: 0,
  tokenCounts: emptyCounts(),
  costUsd: 0,
  lastAt: null,
};

interface Placed {
  group: BugGroup;
  row: BugRow;
  endAt: string | null;
}

function inPeriod(at: string, startAt: string | null): boolean {
  return startAt === null || Date.parse(at) >= Date.parse(startAt);
}

function openStage(
  stage: IssueStage,
  issue: IssueRow,
  project: BugProject,
): IssueStage {
  if (OPEN_STAGES.has(stage) || FIXING_STAGES.has(stage)) return stage;
  return (
    labelStage(
      issue.labels.map((label) => label.name),
      project.stageLabels,
    ) ?? 'open'
  );
}

type BaseRow = Omit<BugRow, 'stage' | 'mergedAt' | 'closedAt'>;

interface VersionOutcome {
  outcome: IssueOutcome;
  versions: readonly Version[];
  fix: BugFix | null;
}

function baseRow(
  issue: IssueRow,
  project: BugProject,
  { outcome, versions, fix }: VersionOutcome,
): Omit<BaseRow, keyof BugUsage> {
  const current = currentVersion(versions);
  return {
    project: issue.project,
    projectName: project.name,
    number: issue.number,
    reference: issue.ref,
    title: issue.title,
    url: issue.url,
    createdAt: issue.createdAt.toISOString(),
    version: {
      number: current.number,
      count: versions.length,
      startedAt: new Date(current.startedAt).toISOString(),
    },
    fix,
    score: outcome.report?.score ?? null,
    threshold: outcome.report?.threshold ?? null,
    job: null,
    failedJobs: 0,
  };
}

function endedAt(
  issue: IssueRow,
  stage: IssueStage,
  requests: readonly OutcomeRequest[],
  current: Version,
): { mergedAt: string | null; closedAt: string | null } | undefined {
  if (MERGED_STAGES.has(stage)) {
    const request = mergedRequest(requests);
    return {
      mergedAt: request?.mergedAt ?? request?.updatedAt ?? null,
      closedAt: null,
    };
  }
  if (stage !== 'closed') return undefined;
  return {
    mergedAt: null,
    closedAt: new Date(
      current.endedAt ?? (issue.closedAt ?? issue.updatedAt).getTime(),
    ).toISOString(),
  };
}

function placeBug(
  issue: IssueRow,
  project: BugProject,
  sources: BugSources,
  closingOf: (project: string, ref: string) => RequestRow[],
): Placed | undefined {
  const versions = versionsOf(issue);
  const current = currentVersion(versions);
  const closing = closingOf(issue.project, issue.ref).filter(
    (request) => versionOfRequest(versions, request) === current.number,
  );
  const outcome = outcomeOf(issue, closing, project);
  const requests = closing.map(outcomeRequest);
  const base = {
    ...baseRow(issue, project, {
      outcome,
      versions,
      fix: bugFix(closing),
    }),
    ...(sources.usage(issue.project, issue.ref) ?? NO_USAGE),
  };
  const ended = endedAt(issue, outcome.stage, requests, current);
  if (ended !== undefined) {
    const endAt = ended.mergedAt ?? ended.closedAt;
    if (endAt === null || !inPeriod(endAt, sources.startAt)) return undefined;
    return {
      group: 'fixed',
      row: { ...base, stage: outcome.stage, ...ended },
      endAt,
    };
  }
  const stage = openStage(outcome.stage, issue, project);
  return {
    group: FIXING_STAGES.has(stage) ? 'fixing' : 'open',
    row: { ...base, stage, mergedAt: null, closedAt: null },
    endAt: null,
  };
}

function timeOf(at: string | null): number | null {
  return at === null ? null : Date.parse(at);
}

function latestFirst(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return b - a;
}

function ties(left: Placed, right: Placed): number {
  return (
    compareReferences(right.row.reference, left.row.reference) ||
    left.row.project.localeCompare(right.row.project)
  );
}

const ORDERS: Record<BugGroup, (left: Placed, right: Placed) => number> = {
  open: (left, right) =>
    Date.parse(left.row.version.startedAt) -
    Date.parse(right.row.version.startedAt),
  fixing: (left, right) =>
    latestFirst(timeOf(left.row.lastAt), timeOf(right.row.lastAt)),
  fixed: (left, right) => latestFirst(timeOf(left.endAt), timeOf(right.endAt)),
};

export function bugGroups(sources: BugSources): {
  groups: Record<BugGroup, BugRow[]>;
  counts: BugCounts;
} {
  const projectOf = new Map(sources.projects.map((row) => [row.project, row]));
  const closingOf = closingRequests(sources.requests);
  const placed: Placed[] = [];
  for (const issue of sources.issues) {
    const project = projectOf.get(issue.project);
    if (project === undefined || kindOf(issue, project.bugLabel) !== 'bug') {
      continue;
    }
    const found = placeBug(issue, project, sources, closingOf);
    if (found !== undefined) placed.push(found);
  }
  const groupOf = (group: BugGroup): BugRow[] =>
    placed
      .filter((item) => item.group === group)
      .sort((left, right) => ORDERS[group](left, right) || ties(left, right))
      .map((item) => item.row);
  const groups = {
    open: groupOf('open'),
    fixing: groupOf('fixing'),
    fixed: groupOf('fixed'),
  };
  return {
    groups,
    counts: {
      open: groups.open.length + groups.fixing.length,
      fixed: groups.fixed.filter((row) => MERGED_STAGES.has(row.stage)).length,
      closed: groups.fixed.filter((row) => row.stage === 'closed').length,
    },
  };
}
