import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectIssue, projectGitHost, projectRequest } from '../db/schema.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import {
  type IssueRow,
  type RequestRow,
  outcomeOf,
} from '../git-host/query.ts';
import type { IssueDetail, IssueOutcome } from '../git-host/types.ts';
import { numbered } from '../issues/numbered.ts';
import { referenceOf } from '../issues/reference.ts';
import { bugFix } from './fix.ts';
import type { BugFix, BugVersionSpan } from './types.ts';
import { currentVersion, versionOfRequest, versionsOf } from './versions.ts';

export interface BugVersionScope {
  version: BugVersionSpan;
  requests: readonly number[];
  outcome: IssueOutcome;
  fix: BugFix | null;
}

function isoOf(at: number): string {
  return new Date(at).toISOString();
}

export function versionScope(
  issue: IssueRow,
  requests: readonly RequestRow[],
  project: { stageLabels: StageLabels | null; autoMerge: boolean | null },
  requested?: number,
): BugVersionScope | undefined {
  const versions = versionsOf(issue);
  const version =
    requested === undefined
      ? currentVersion(versions)
      : versions.find((found) => found.number === requested);
  if (version === undefined) return undefined;
  const next = versions.find((found) => found.number === version.number + 1);
  const own = requests.filter(
    (request) => versionOfRequest(versions, request) === version.number,
  );
  return {
    version: {
      number: version.number,
      count: versions.length,
      startedAt: isoOf(version.startedAt),
      endedAt: version.endedAt === null ? null : isoOf(version.endedAt),
      reopenedAt: next === undefined ? null : isoOf(next.startedAt),
    },
    requests: own.map((request) => request.number),
    outcome: outcomeOf(
      {
        ...issue,
        state: next === undefined ? issue.state : 'closed',
        reopened: false,
      },
      own,
      project,
    ),
    fix: bugFix(own),
  };
}

export async function bugVersion(
  db: Database,
  { project, number }: { project: string; number: number },
  requested?: number,
): Promise<BugVersionScope | undefined> {
  const ref = referenceOf(number);
  const [[state], rows, requests] = await Promise.all([
    db
      .select({
        stageLabels: projectGitHost.stageLabels,
        autoMerge: projectGitHost.autoMerge,
      })
      .from(projectGitHost)
      .where(
        and(
          eq(projectGitHost.project, project),
          isNotNull(projectGitHost.syncedFrom),
        ),
      ),
    db
      .select()
      .from(projectIssue)
      .where(and(eq(projectIssue.project, project), eq(projectIssue.ref, ref))),
    db
      .select()
      .from(projectRequest)
      .where(
        and(
          eq(projectRequest.project, project),
          sql`${projectRequest.closes} @> ${JSON.stringify([ref])}::jsonb`,
        ),
      ),
  ]);
  const [issue] = numbered(rows);
  if (state === undefined || issue === undefined) return undefined;
  return versionScope(issue, requests, state, requested);
}

export function versionDetail(
  detail: IssueDetail | null,
  { version, requests, outcome }: BugVersionScope,
): IssueDetail | null {
  if (detail === null) return null;
  const start = Date.parse(version.startedAt);
  const end =
    version.reopenedAt === null ? Infinity : Date.parse(version.reopenedAt);
  return {
    ...detail,
    requests: detail.requests.filter((request) =>
      requests.includes(request.number),
    ),
    outcome,
    milestones: detail.milestones.filter((milestone) => {
      if (milestone.kind === 'report') {
        return requests.includes(milestone.request.number);
      }
      const at = Date.parse(milestone.at);
      return at >= start && at < end;
    }),
  };
}

export function versionWindow({ startedAt, reopenedAt }: BugVersionSpan): {
  startAt: string;
  endAt: string | null;
} {
  return { startAt: startedAt, endAt: reopenedAt };
}
