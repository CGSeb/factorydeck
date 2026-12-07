import { compareReferences, referenceOf } from '../issues/reference.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { LabelChange } from '../git-host/types.ts';
import { priorityOf } from '../team/priority-labels.ts';
import type { JobKind } from './job-types.ts';

export const DEFAULT_MAX_RUNNING = 3;

export interface DispatchSettings {
  autoBuild: boolean;
  autoFix: boolean;
  milestoneIds: ReadonlySet<number> | null;
  priorityLabels: readonly string[];
}

export interface DispatchIssue {
  number: number;
  title: string;
  labels: readonly string[];
  kind: IssueKind;
  ready: boolean;
  waiting: boolean;
  milestone: number | null;
  enteredReady: Date;
  hasOpenJob: boolean;
  lastEnded: Date | null;
}

export interface Candidate {
  number: number;
  kind: JobKind;
}

export function enteredReady(
  ready: readonly LabelChange[],
  createdAt: Date,
): Date {
  let latest: Date | undefined;
  for (const change of ready) {
    if (!change.added) continue;
    const at = new Date(change.at);
    if (Number.isNaN(at.getTime())) continue;
    if (latest === undefined || at > latest) latest = at;
  }
  return latest ?? createdAt;
}

export function maxRunningOf(
  maxRunning: number | null,
  parallelWorkers: number | null,
): number {
  return maxRunning ?? parallelWorkers ?? DEFAULT_MAX_RUNNING;
}

function wanted(issue: DispatchIssue, settings: DispatchSettings): boolean {
  if (issue.kind === 'bug') return settings.autoFix;
  if (!settings.autoBuild) return false;
  const ids = settings.milestoneIds;
  return ids === null || (issue.milestone !== null && ids.has(issue.milestone));
}

function endedSinceReady(issue: DispatchIssue): boolean {
  return (
    issue.lastEnded !== null &&
    issue.lastEnded.getTime() > issue.enteredReady.getTime()
  );
}

function byTitle(a: DispatchIssue, b: DispatchIssue): number {
  if (a.title !== b.title) return a.title < b.title ? -1 : 1;
  return compareReferences(referenceOf(a.number), referenceOf(b.number));
}

export function dispatchCandidates(
  issues: readonly DispatchIssue[],
  settings: DispatchSettings,
): Candidate[] {
  return issues
    .filter(
      (issue) =>
        issue.ready &&
        !issue.waiting &&
        !issue.hasOpenJob &&
        !endedSinceReady(issue) &&
        wanted(issue, settings),
    )
    .map((issue) => ({
      issue,
      priority: priorityOf(issue.labels, settings.priorityLabels),
    }))
    .sort((a, b) => a.priority - b.priority || byTitle(a.issue, b.issue))
    .map(({ issue }) => ({
      number: issue.number,
      kind: issue.kind === 'bug' ? 'fix' : 'build',
    }));
}
