import { and, asc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { gitHostIssue, gitHostRequest } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { issueKind } from '../git-host/kind.ts';
import { type MergedIssueStage, mergedStage } from '../git-host/outcome.ts';
import { requestState } from '../git-host/outcome-request.ts';
import { compareReferences } from '../issues/reference.ts';
import type { CollectedSave, FoundNotification } from './found.ts';
import { mergedKey, mergedMessage } from './merged-message.ts';
import type { ClosedIssue } from './request-message.ts';

export type IssueRow = typeof gitHostIssue.$inferSelect;
type RequestRow = typeof gitHostRequest.$inferSelect;

function outcomeRequestOf(row: RequestRow) {
  return {
    state: requestState(row.state),
    mergedAt: row.mergedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    report: row.report,
    reports: row.reports,
  };
}

export async function closingRequests(
  tx: Transaction,
  remote: string,
  refs: readonly string[],
): Promise<RequestRow[]> {
  if (refs.length === 0) return [];
  return tx
    .select()
    .from(gitHostRequest)
    .where(
      and(
        eq(gitHostRequest.remote, remote),
        sql`${gitHostRequest.closes} ?| ${`{${refs.join(',')}}`}::text[]`,
      ),
    );
}

async function collectedIssues(
  tx: Transaction,
  remote: string,
  refs: readonly string[],
): Promise<Map<string, IssueRow>> {
  if (refs.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(gitHostIssue)
    .where(
      and(eq(gitHostIssue.remote, remote), inArray(gitHostIssue.ref, refs)),
    );
  return new Map(rows.map((row) => [row.ref, row]));
}

export async function closedIssuesOf(
  tx: Transaction,
  remote: string,
  closes: readonly (readonly string[])[],
): Promise<(refs: readonly string[]) => IssueRow[]> {
  const issues = await collectedIssues(tx, remote, [...new Set(closes.flat())]);
  return (refs) =>
    [...new Set(refs)]
      .sort(compareReferences)
      .flatMap((ref) => issues.get(ref) ?? []);
}

export function closedIssue(
  issue: IssueRow,
  bugLabel: string | null,
): ClosedIssue {
  return {
    reference: issue.ref,
    title: issue.title,
    kind: issueKind(
      issue.labels.map((label) => label.name),
      bugLabel,
    ),
  };
}

interface Fact {
  request: RequestRow;
  mergedAt: Date;
  closed: IssueRow[];
  first: IssueRow;
}

function mergedSince(
  tx: Transaction,
  remote: string,
  from: Date,
): Promise<RequestRow[]> {
  return tx
    .select()
    .from(gitHostRequest)
    .where(
      and(
        eq(gitHostRequest.remote, remote),
        eq(gitHostRequest.state, 'merged'),
        isNotNull(gitHostRequest.mergedAt),
        gte(gitHostRequest.mergedAt, from),
      ),
    )
    .orderBy(asc(gitHostRequest.mergedAt), asc(gitHostRequest.number));
}

async function factsOf(
  tx: Transaction,
  remote: string,
  merged: readonly RequestRow[],
): Promise<Fact[]> {
  const closedBy = await closedIssuesOf(
    tx,
    remote,
    merged.map((request) => request.closes),
  );
  return merged.flatMap((request) => {
    const closed = closedBy(request.closes);
    const [first] = closed;
    return first === undefined || request.mergedAt === null
      ? []
      : [{ request, mergedAt: request.mergedAt, closed, first }];
  });
}

function stageOf(
  { request, first }: Fact,
  closing: readonly RequestRow[],
  autoMerge: boolean | null,
): MergedIssueStage {
  return mergedStage(
    {
      state: first.state === 'closed' ? 'closed' : 'open',
      labels: first.labels.map((label) => label.name),
      reopened: first.reopened,
      needsSpec: first.needsSpec,
    },
    closing
      .filter((row) => row.closes.includes(first.ref))
      .map(outcomeRequestOf),
    outcomeRequestOf(request),
    autoMerge,
  );
}

export async function mergedNotifications(
  tx: Transaction,
  save: CollectedSave,
  slug: string,
  from: Date,
): Promise<FoundNotification[]> {
  const facts = await factsOf(
    tx,
    save.remote,
    await mergedSince(tx, save.remote, from),
  );
  const closing = await closingRequests(tx, save.remote, [
    ...new Set(facts.map((fact) => fact.first.ref)),
  ]);
  return facts.map((fact) => ({
    event: 'merged',
    number: fact.request.number,
    key: mergedKey(fact.request.number, fact.mergedAt),
    message: mergedMessage({
      gitHost: save.gitHost,
      slug,
      request: {
        number: fact.request.number,
        title: fact.request.title,
        url: fact.request.url,
      },
      issues: fact.closed.map((issue) => closedIssue(issue, save.bugLabel)),
      stage: stageOf(fact, closing, save.autoMerge),
    }),
    at: fact.mergedAt,
  }));
}
