import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostIssue, gitHostRequest } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { numbered } from '../issues/numbered.ts';
import { compareReferences, referenceOf } from '../issues/reference.ts';
import { MERGED_STAGES } from '../stats/autonomy.ts';
import {
  type DefaultRemovals,
  sameAppRemovals,
  sameDefaultRemovals,
} from '../team/effective-token.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import {
  type IssueCli,
  type IssueCliResult,
  hostMessage,
} from './issue-cli.ts';
import { removeIssueLabels } from './issue-host.ts';
import { storedRequestColumns } from './request-texts.ts';
import {
  type OutcomeIssue,
  type OutcomeRequest,
  STAGE_LABEL_KEYS,
  type StageLabels,
  issueOutcome,
  mergedRequest,
} from './outcome.ts';
import { lockedRemote } from './store.ts';
import type { IssueLabel, LabelChange, SerenityReport } from './types.ts';

export const MAX_CLEANED_ISSUES = 50;

export interface FlowLabelSettings {
  labels: StageLabels;
  specLabel: string | null;
  autoMerge: boolean | null;
}

export interface StoredIssue {
  number: number;
  state: string;
  labels: readonly IssueLabel[];
  reopened: boolean;
  needsSpec: readonly LabelChange[];
}

export interface StoredRequest {
  state: string;
  mergedAt: Date | null;
  updatedAt: Date;
  closes: readonly string[];
  report: SerenityReport | null;
  reports: readonly SerenityReport[];
}

export interface FlowLabelRemoval {
  number: number;
  labels: string[];
}

export interface CleanupTarget {
  remote: string;
  gitHost: GitHostKind;
  host: string;
  path: string;
  tokenRemovals: number;
  defaultRemovals?: DefaultRemovals | undefined;
  appRemovals?: number | undefined;
}

type Failed = Extract<IssueCliResult, { ok: false }>;

function normalised(label: string): string {
  return label.trim().toLowerCase();
}

function flowLabels(settings: FlowLabelSettings): Set<string> {
  const spec =
    settings.specLabel === null ? null : normalised(settings.specLabel);
  return new Set(
    STAGE_LABEL_KEYS.map((key) => normalised(settings.labels[key])).filter(
      (label) => label !== spec,
    ),
  );
}

function outcomeRequestOf(request: StoredRequest): OutcomeRequest {
  return {
    state:
      request.state === 'merged' || request.state === 'closed'
        ? request.state
        : 'open',
    mergedAt: request.mergedAt?.toISOString() ?? null,
    updatedAt: request.updatedAt.toISOString(),
    report: request.report,
    reports: request.reports,
  };
}

function outcomeIssueOf(issue: StoredIssue): OutcomeIssue {
  return {
    state: issue.state === 'closed' ? 'closed' : 'open',
    labels: issue.labels.map((label) => label.name),
    reopened: issue.reopened,
    needsSpec: issue.needsSpec,
  };
}

interface Candidate extends FlowLabelRemoval {
  mergedAt: number;
}

function candidateOf(
  issue: StoredIssue,
  requests: readonly OutcomeRequest[],
  settings: FlowLabelSettings,
  flow: ReadonlySet<string>,
): Candidate | undefined {
  if (issue.state !== 'closed') return undefined;
  const labels = issue.labels
    .map((label) => label.name)
    .filter((name) => flow.has(normalised(name)));
  if (labels.length === 0) return undefined;
  const { stage } = issueOutcome(outcomeIssueOf(issue), requests, settings);
  const merged = mergedRequest(requests);
  if (!MERGED_STAGES.has(stage) || merged === undefined) return undefined;
  const mergedAt = Date.parse(merged.mergedAt ?? merged.updatedAt);
  return { number: issue.number, labels, mergedAt };
}

export function flowLabelRemovals(
  issues: readonly StoredIssue[],
  requests: readonly StoredRequest[],
  settings: FlowLabelSettings,
): FlowLabelRemoval[] {
  const flow = flowLabels(settings);
  const closing = new Map<string, OutcomeRequest[]>();
  for (const request of requests) {
    const outcome = outcomeRequestOf(request);
    for (const ref of request.closes) {
      closing.set(ref, [...(closing.get(ref) ?? []), outcome]);
    }
  }
  return issues
    .flatMap(
      (issue) =>
        candidateOf(
          issue,
          closing.get(referenceOf(issue.number)) ?? [],
          settings,
          flow,
        ) ?? [],
    )
    .sort(
      (a, b) =>
        b.mergedAt - a.mergedAt ||
        compareReferences(referenceOf(b.number), referenceOf(a.number)),
    )
    .slice(0, MAX_CLEANED_ISSUES)
    .map(({ number, labels }) => ({ number, labels }));
}

async function stillCollected(
  tx: Transaction,
  target: CleanupTarget,
): Promise<boolean> {
  return (
    (await lockedRemote(tx, target.remote, target.tokenRemovals)) &&
    (await sameDefaultRemovals(tx, target.defaultRemovals)) &&
    (await sameAppRemovals(tx, target.appRemovals))
  );
}

function guarded(db: Database, target: CleanupTarget): Promise<boolean> {
  return db.transaction((tx) => stillCollected(tx, target));
}

async function storedRemovals(
  db: Database,
  remote: string,
  settings: FlowLabelSettings,
): Promise<FlowLabelRemoval[]> {
  const [issues, requests] = await Promise.all([
    db
      .select()
      .from(gitHostIssue)
      .where(
        and(eq(gitHostIssue.remote, remote), eq(gitHostIssue.state, 'closed')),
      ),
    db
      .select(storedRequestColumns)
      .from(gitHostRequest)
      .where(
        and(
          eq(gitHostRequest.remote, remote),
          eq(gitHostRequest.state, 'merged'),
        ),
      ),
  ]);
  return flowLabelRemovals(numbered(issues), requests, settings);
}

async function dropLabels(
  db: Database,
  target: CleanupTarget,
  number: number,
  removed: readonly string[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await stillCollected(tx, target))) return false;
    const where = and(
      eq(gitHostIssue.remote, target.remote),
      eq(gitHostIssue.ref, referenceOf(number)),
    );
    const [row] = await tx
      .select({ labels: gitHostIssue.labels })
      .from(gitHostIssue)
      .where(where);
    if (row === undefined) return true;
    const gone = new Set(removed);
    await tx
      .update(gitHostIssue)
      .set({ labels: row.labels.filter((label) => !gone.has(label.name)) })
      .where(where);
    return true;
  });
}

function stopsCleanup(failure: Failed): boolean {
  return (
    failure.failure === 'missing' ||
    failure.timedOut === true ||
    failure.status === undefined ||
    failure.status === 401 ||
    failure.status === 403
  );
}

export async function cleanFlowLabels(
  db: Database,
  cli: IssueCli,
  target: CleanupTarget,
  settings: FlowLabelSettings,
): Promise<string | null> {
  let message: string | null = null;
  for (const { number, labels } of await storedRemovals(
    db,
    target.remote,
    settings,
  )) {
    if (!(await guarded(db, target))) break;
    const result = await removeIssueLabels(
      cli,
      { ...target, issue: number },
      labels,
    );
    if (
      result.removed.length > 0 &&
      !(await dropLabels(db, target, number, result.removed))
    ) {
      break;
    }
    if (result.ok) continue;
    message ??= hostMessage(target, result.failure, true);
    if (stopsCleanup(result.failure)) break;
  }
  return message;
}
