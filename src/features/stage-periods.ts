import { and, eq, sql } from 'drizzle-orm';
import type { BugVersionScope } from '../bugs/detail.ts';
import type { Database } from '../db/client.ts';
import { gitHostIssue, project, projectRequest } from '../db/schema.ts';
import { mergedRequest } from '../git-host/outcome.ts';
import { outcomeRequest } from '../git-host/outcome-request.ts';
import {
  type StagePeriod,
  isMergedStage,
  stagePeriods,
} from '../git-host/stage-periods.ts';
import type { IssueDetail, IssueStage } from '../git-host/types.ts';

type IssueKey = { project: string; reference: string };

async function mergeTime(
  db: Database,
  key: IssueKey,
  bug: BugVersionScope | undefined,
): Promise<number | null> {
  const rows = await db
    .select()
    .from(projectRequest)
    .where(
      and(
        eq(projectRequest.project, key.project),
        sql`${projectRequest.closes} @> ${JSON.stringify([key.reference])}::jsonb`,
      ),
    );
  const own =
    bug === undefined
      ? rows
      : rows.filter((row) => bug.requests.includes(row.number));
  const merged = mergedRequest(own.map(outcomeRequest));
  return merged === undefined
    ? null
    : Date.parse(merged.mergedAt ?? merged.updatedAt);
}

function timeOf(value: string | null): number | null {
  return value === null ? null : Date.parse(value);
}

export async function issueStagePeriods(
  db: Database,
  key: IssueKey,
  {
    detail,
    bug,
  }: { detail: IssueDetail | null; bug: BugVersionScope | undefined },
): Promise<StagePeriod[]> {
  if (detail === null) return [];
  const stage: IssueStage = detail.outcome.stage;
  const [[issue], mergedAt] = await Promise.all([
    db
      .select({
        createdAt: gitHostIssue.createdAt,
        closedAt: gitHostIssue.closedAt,
        stateEvents: gitHostIssue.stateEvents,
        blocked: gitHostIssue.blocked,
        needsSpec: gitHostIssue.needsSpec,
        review: gitHostIssue.review,
        working: gitHostIssue.working,
        ready: gitHostIssue.ready,
      })
      .from(gitHostIssue)
      .innerJoin(project, eq(project.remote, gitHostIssue.remote))
      .where(
        and(eq(project.slug, key.project), eq(gitHostIssue.ref, key.reference)),
      ),
    isMergedStage(stage) ? mergeTime(db, key, bug) : null,
  ]);
  if (issue === undefined) return [];
  const { needsSpec, createdAt, closedAt, stateEvents, ...labels } = issue;
  return stagePeriods({
    start:
      bug === undefined
        ? createdAt.getTime()
        : Date.parse(bug.version.startedAt),
    end: bug === undefined ? null : timeOf(bug.version.reopenedAt),
    labels: { ...labels, needs_spec: needsSpec },
    stateEvents,
    mergedAt,
    stage,
    closedAt:
      bug === undefined
        ? (closedAt?.getTime() ?? null)
        : timeOf(bug.version.endedAt),
  });
}
