import type { IssueKind } from '../git-host/kind.ts';
import type {
  IssueBlocker,
  IssueStage,
  WorkItemIssue,
} from '../git-host/types.ts';
import { displayReference } from '../issues/reference.ts';
import type { IssueJob, JobKind } from '../runners/job-types.ts';
import type { Tone } from './components/label-styles.ts';
import { type WaitingOn, waitingOn } from './components/waiting-on.ts';
import { PAUSED } from './jobs-view.ts';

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
  {
    issue,
    kind,
    job,
  }: Pick<BuildableIssue, 'kind' | 'job'> & {
    issue: Pick<WorkItemIssue, 'status'>;
  },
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

export function actionLabel(action: IssueAction, reference: string): string {
  const shown = displayReference(reference);
  return action === 'fix' ? `Fix bug ${shown}` : `Build issue ${shown}`;
}

const RUNNING: Record<JobKind, string> = {
  build: 'Building',
  fix: 'Fixing',
  answer: 'Answering',
  changes: 'Revising',
};

export function jobBadge(job: IssueJob): { label: string; tone: Tone } {
  if (job.cancelRequested) return { label: 'Cancelling…', tone: 'danger' };
  if (job.state !== 'running') return { label: 'Queued', tone: 'warning' };
  return job.pausedUntil === null
    ? { label: RUNNING[job.kind], tone: 'info' }
    : { label: PAUSED, tone: 'warning' };
}

export function jobRunning(job: IssueJob): boolean {
  return (
    !job.cancelRequested && job.state === 'running' && job.pausedUntil === null
  );
}

export function jobBadgeLabel(job: IssueJob, reference: string): string {
  return `${jobBadge(job).label} job of issue ${displayReference(reference)}`;
}
