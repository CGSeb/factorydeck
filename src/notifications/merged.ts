import { and, asc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { gitHostIssue, gitHostRequest, project } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { issueKind } from '../git-host/kind.ts';
import { type MergedIssueStage, mergedStage } from '../git-host/outcome.ts';
import { requestState } from '../git-host/outcome-request.ts';
import type { GitHostName } from '../git-host/types.ts';
import { compareReferences } from '../issues/reference.ts';
import { mergedKey, mergedMessage } from './merged-message.ts';
import { queueNotification } from './queue.ts';
import type { Message } from './types.ts';

export const RUN_MARGIN_MS = 10 * 60 * 1000;
export const LOOK_BACK_MS = 7 * 24 * 60 * 60 * 1000;

export interface MergedSave {
  remote: string;
  gitHost: GitHostName;
  replace: boolean;
  startedAt: Date;
  previousSyncedFrom: Date | null;
  now: Date;
  autoMerge: boolean | null;
  bugLabel: string | null;
}

type IssueRow = typeof gitHostIssue.$inferSelect;
type RequestRow = typeof gitHostRequest.$inferSelect;

export function windowStart(
  notifySince: Date,
  previousSyncedFrom: Date | null,
  now: Date,
): Date {
  const bounds = [
    notifySince.getTime(),
    now.getTime() - LOOK_BACK_MS,
    ...(previousSyncedFrom === null
      ? []
      : [previousSyncedFrom.getTime() - RUN_MARGIN_MS]),
  ];
  return new Date(Math.max(...bounds));
}

function outcomeRequestOf(row: RequestRow) {
  return {
    state: requestState(row.state),
    mergedAt: row.mergedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    report: row.report,
    reports: row.reports,
  };
}

async function closingRequests(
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
  const issues = await collectedIssues(tx, remote, [
    ...new Set(merged.flatMap((request) => request.closes)),
  ]);
  return merged.flatMap((request) => {
    const closed = [...new Set(request.closes)]
      .sort(compareReferences)
      .flatMap((ref) => issues.get(ref) ?? []);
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

function factMessage(
  save: MergedSave,
  slug: string,
  { request, closed }: Fact,
  stage: MergedIssueStage,
): Message {
  return mergedMessage({
    gitHost: save.gitHost,
    slug,
    request: { number: request.number, title: request.title, url: request.url },
    issues: closed.map((issue) => ({
      reference: issue.ref,
      title: issue.title,
      kind: issueKind(
        issue.labels.map((label) => label.name),
        save.bugLabel,
      ),
    })),
    stage,
  });
}

export async function queueMergedFacts(
  tx: Transaction,
  save: MergedSave,
): Promise<void> {
  const [found] = await tx
    .select({
      id: project.id,
      slug: project.slug,
      notifySince: project.notifySince,
    })
    .from(project)
    .where(eq(project.remote, save.remote));
  if (found === undefined) return;
  if (save.replace || found.notifySince === null) {
    await tx
      .update(project)
      .set({ notifySince: save.startedAt })
      .where(eq(project.id, found.id));
    return;
  }
  const from = windowStart(
    found.notifySince,
    save.previousSyncedFrom,
    save.now,
  );
  const facts = await factsOf(
    tx,
    save.remote,
    await mergedSince(tx, save.remote, from),
  );
  const closing = await closingRequests(tx, save.remote, [
    ...new Set(facts.map((fact) => fact.first.ref)),
  ]);
  for (const fact of facts) {
    const stage = stageOf(fact, closing, save.autoMerge);
    await queueNotification(
      tx,
      {
        projectId: found.id,
        event: 'merged',
        key: mergedKey(fact.request.number, fact.mergedAt),
        message: factMessage(save, found.slug, fact, stage),
        at: fact.mergedAt,
      },
      save.now,
    );
  }
}
