import { and, eq, ne } from 'drizzle-orm';
import { gitHostIssue } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { openLabelSince } from '../git-host/milestones.ts';
import type { ProjectState } from '../stats/autonomy.ts';
import { reasonStarts } from '../stats/waiting.ts';
import type { CollectedSave, FoundNotification } from './found.ts';
import { type IssueRow, closedIssue, closingRequests } from './merged.ts';
import { WAIT_REASONS, waitingKey, waitingMessage } from './waiting-message.ts';
import type { NotificationEvent } from './types.ts';

type RequestRow = Awaited<ReturnType<typeof closingRequests>>[number];

const REFUSALS: readonly NotificationEvent[] = ['merge-refused'];

function openIssues(tx: Transaction, remote: string): Promise<IssueRow[]> {
  return tx
    .select()
    .from(gitHostIssue)
    .where(
      and(eq(gitHostIssue.remote, remote), ne(gitHostIssue.state, 'closed')),
    );
}

function requestsByIssue(
  requests: readonly RequestRow[],
): Map<string, RequestRow[]> {
  const byIssue = new Map<string, RequestRow[]>();
  for (const request of [...requests].sort((a, b) => a.number - b.number)) {
    for (const ref of new Set(request.closes)) {
      byIssue.set(ref, [...(byIssue.get(ref) ?? []), request]);
    }
  }
  return byIssue;
}

function blockedSince(issue: IssueRow): number | null {
  const since = openLabelSince(issue.blocked);
  return since === null ? null : Date.parse(since);
}

export async function waitingNotifications(
  tx: Transaction,
  save: CollectedSave,
  slug: string,
  from: Date,
): Promise<FoundNotification[]> {
  const issues = await openIssues(tx, save.remote);
  const requestsOf = requestsByIssue(
    await closingRequests(
      tx,
      save.remote,
      issues.map((issue) => issue.ref),
    ),
  );
  const state: ProjectState = {
    stageLabels: save.labels,
    autoMerge: save.autoMerge,
    bugLabel: save.bugLabel,
  };
  return issues.flatMap((issue) => {
    const requests = (requestsOf.get(issue.ref) ?? []).map((request) => ({
      ...request,
      project: slug,
    }));
    const starts = reasonStarts(
      { ...issue, project: slug },
      requests,
      state,
      blockedSince(issue),
    );
    return starts.flatMap(({ reason, since, score }): FoundNotification[] => {
      if (since === null || Number.isNaN(since) || since < from.getTime()) {
        return [];
      }
      const at = new Date(since);
      const refusal = reason === 'below-threshold' || reason === 'gates-failed';
      return [
        {
          event: 'waiting',
          number: 0,
          rank: WAIT_REASONS.indexOf(reason),
          reference: issue.ref,
          key: waitingKey(issue.ref, reason, at),
          message: waitingMessage({
            slug,
            issue: closedIssue(issue, save.bugLabel),
            reason,
            since: at,
            score,
          }),
          at,
          ...(refusal ? { skipSubscribersOf: REFUSALS } : {}),
        },
      ];
    });
  });
}
