import { and, eq, inArray, sql } from 'drizzle-orm';
import { gitHostIssue, gitHostRequest } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { referenceOf } from '../issues/reference.ts';
import { labelChanges } from './label-changes.ts';
import type { StageLabels } from './outcome.ts';
import type { Changes } from './parse.ts';
import type { LabelEvent } from './types.ts';

const CHUNK = 500;

async function inChunks<T>(
  rows: readonly T[],
  action: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += CHUNK) {
    await action(rows.slice(index, index + CHUNK));
  }
}

function dateOrNull(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

const EXCLUDED_ISSUE = {
  title: sql`excluded.title`,
  state: sql`excluded.state`,
  labels: sql`excluded.labels`,
  url: sql`excluded.url`,
  createdAt: sql`excluded.created_at`,
  closedAt: sql`excluded.closed_at`,
  updatedAt: sql`excluded.updated_at`,
  reopened: sql`excluded.reopened`,
  stateEvents: sql`excluded.state_events`,
  needsSpec: sql`excluded.needs_spec`,
  ready: sql`excluded.ready`,
  working: sql`excluded.working`,
  review: sql`excluded.review`,
  blocked: sql`excluded.blocked`,
  milestone: sql`excluded.milestone`,
  assignees: sql`excluded.assignees`,
  ignoredLabels: sql`excluded.ignored_labels`,
};

const EXCLUDED_REQUEST = {
  title: sql`excluded.title`,
  state: sql`excluded.state`,
  draft: sql`excluded.draft`,
  headBranch: sql`excluded.head_branch`,
  url: sql`excluded.url`,
  createdAt: sql`excluded.created_at`,
  mergedAt: sql`excluded.merged_at`,
  closedAt: sql`excluded.closed_at`,
  updatedAt: sql`excluded.updated_at`,
  closes: sql`excluded.closes`,
  checks: sql`excluded.checks`,
  report: sql`excluded.report`,
  reports: sql`excluded.reports`,
  reportTexts: sql`excluded.report_texts`,
};

function labelHistories(events: readonly LabelEvent[], labels: StageLabels) {
  return {
    needsSpec: labelChanges(events, labels.needs_spec),
    ready: labelChanges(events, labels.ready),
    working: labelChanges(events, labels.working),
    review: labelChanges(events, labels.review),
    blocked: labelChanges(events, labels.blocked),
  };
}

export async function saveChanges(
  tx: Transaction,
  remote: string,
  changes: Changes,
  labels: StageLabels,
): Promise<void> {
  await inChunks(changes.issues, (chunk) =>
    tx
      .insert(gitHostIssue)
      .values(
        chunk.map(({ labelEvents, ...issue }) => ({
          ...issue,
          ref: issue.number === null ? issue.ref : referenceOf(issue.number),
          ignoredLabels: issue.number === null ? issue.ignoredLabels : [],
          ...labelHistories(labelEvents, labels),
          remote,
          createdAt: new Date(issue.createdAt),
          closedAt: dateOrNull(issue.closedAt),
          updatedAt: new Date(issue.updatedAt),
        })),
      )
      .onConflictDoUpdate({
        target: [gitHostIssue.remote, gitHostIssue.ref],
        set: EXCLUDED_ISSUE,
      }),
  );
  await inChunks(changes.removedIssues ?? [], (chunk) =>
    tx
      .delete(gitHostIssue)
      .where(
        and(eq(gitHostIssue.remote, remote), inArray(gitHostIssue.ref, chunk)),
      ),
  );
  await inChunks(changes.movedMilestones ?? [], (chunk) =>
    tx.execute(
      sql`update ${gitHostIssue} set milestone = v.milestone from jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) as v(ref text, milestone integer) where ${gitHostIssue.remote} = ${remote} and ${gitHostIssue.ref} = v.ref`,
    ),
  );
  await inChunks(changes.requests, (chunk) =>
    tx
      .insert(gitHostRequest)
      .values(
        chunk.map((request) => ({
          ...request,
          remote,
          createdAt: new Date(request.createdAt),
          mergedAt: dateOrNull(request.mergedAt),
          closedAt: dateOrNull(request.closedAt),
          updatedAt: new Date(request.updatedAt),
        })),
      )
      .onConflictDoUpdate({
        target: [gitHostRequest.remote, gitHostRequest.number],
        set: EXCLUDED_REQUEST,
      }),
  );
}
