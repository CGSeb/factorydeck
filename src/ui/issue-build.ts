import type { IssueKind } from '../git-host/kind.ts';
import type {
  IssueBlocker,
  IssueStage,
  WorkItemIssue,
} from '../git-host/types.ts';
import type { IssueJob, JobKind } from '../runners/job-types.ts';
import type { Tone } from './components/label-styles.ts';
import { type WaitingOn, waitingOn } from './components/waiting-on.ts';

export const BUILD = 'Build';

export const FIX = 'Fix';

export type IssueAction = 'build' | 'fix';

export interface BuildableIssue {
  issue: WorkItemIssue;
  kind: IssueKind | null;
  blockedBy: readonly IssueBlocker[];
  job: IssueJob | null;
}

export function issueAction(
  { issue, kind, job }: BuildableIssue,
  stage: IssueStage | null | undefined,
): IssueAction | null {
  const ready = issue.status === 'found' && stage === 'ready' && job === null;
  if (!ready) return null;
  return kind === 'bug' ? 'fix' : 'build';
}

export function actionWaiting(
  { blockedBy }: Pick<BuildableIssue, 'blockedBy'>,
  stage: IssueStage | null | undefined,
): WaitingOn | null {
  return waitingOn(stage, blockedBy);
}

export function actionText(action: IssueAction): string {
  return action === 'fix' ? FIX : BUILD;
}

export function actionLabel(action: IssueAction, number: number): string {
  return action === 'fix'
    ? `Fix bug #${String(number)}`
    : `Build issue #${String(number)}`;
}

const RUNNING: Record<JobKind, string> = {
  build: 'Building',
  fix: 'Fixing',
  answer: 'Answering',
  changes: 'Revising',
};

export function jobBadge(job: IssueJob): { label: string; tone: Tone } {
  if (job.cancelRequested) return { label: 'Cancelling…', tone: 'warning' };
  return job.state === 'running'
    ? { label: RUNNING[job.kind], tone: 'info' }
    : { label: 'Queued', tone: 'neutral' };
}

export function jobBadgeLabel(job: IssueJob, number: number): string {
  return `${jobBadge(job).label} job of issue #${String(number)}`;
}
